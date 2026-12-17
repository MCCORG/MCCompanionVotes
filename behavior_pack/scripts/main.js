import { system, world } from "@minecraft/server";
import { http, HttpHeader, HttpRequest, HttpRequestMethod } from "@minecraft/server-net";
import { secrets, variables } from "@minecraft/server-admin";

const TAG = "[MCCompanion Votes]";
const REWARDED_KEY = "mcc_votes:rewarded";
const REWARDED_LIMIT = 500;
const MAX_BACKOFF_SECONDS = 600;

function readConfig() {
  const num = (name, fallback, min, max) => {
    const value = Number(variables.get(name));
    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  };
  const list = name => {
    const value = variables.get(name);
    return Array.isArray(value) ? value.filter(v => typeof v === "string" && v.trim()) : [];
  };
  const str = (name, fallback) => {
    const value = variables.get(name);
    return typeof value === "string" ? value : fallback;
  };
  return {
    apiBase: str("api_base", "https://api.mccompanion.net").replace(/\/+$/, ""),
    pollSeconds: num("poll_seconds", 30, 15, 600),
    rewardCommands: list("reward_commands"),
    playerMessage: str("player_message", "§aThanks for voting on MCCompanion!"),
    broadcastMessage: str("broadcast_message", "§e{player} §7voted on §bMCCompanion§7!"),
    voteUrl: str("vote_url", ""),
  };
}

let config = null;
let key = undefined;

let busy = false;
let failures = 0;
let nextPollAt = 0;
let warnedKey = false;

function loadRewarded() {
  try {
    const raw = world.getDynamicProperty(REWARDED_KEY);
    const ids = typeof raw === "string" ? JSON.parse(raw) : [];
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

function saveRewarded(ids) {
  world.setDynamicProperty(REWARDED_KEY, JSON.stringify(ids.slice(-REWARDED_LIMIT)));
}

function onlinePlayers() {
  const byName = new Map();
  for (const player of world.getPlayers()) byName.set(player.name.toLowerCase(), player);
  return byName;
}

function fill(template, playerName) {
  return template.replaceAll("{player}", playerName);
}

function request(method, path, body) {
  const req = new HttpRequest(config.apiBase + path);
  req.setMethod(method);
  req.setTimeout(10);
  req.setHeaders([
    new HttpHeader("Authorization", key),
    new HttpHeader("Content-Type", "application/json"),
    new HttpHeader("Accept", "application/json"),
  ]);
  if (body !== undefined) req.setBody(JSON.stringify(body));
  return http.request(req);
}

function parse(response) {
  try {
    return JSON.parse(response.body);
  } catch {
    return null;
  }
}

function reward(player) {
  const name = player.name;
  for (const command of config.rewardCommands) {
    try {
      world.getDimension("overworld").runCommand(fill(command, name));
    } catch (err) {
      console.warn(`${TAG} Reward command failed for ${name}: ${command} (${err})`);
    }
  }
  if (config.playerMessage) player.sendMessage(fill(config.playerMessage, name));
  if (config.broadcastMessage) world.sendMessage(fill(config.broadcastMessage, name));
}

async function acknowledge(ids) {
  if (!ids.length) return true;
  const response = await request(HttpRequestMethod.Post, "/api/addon/votes/ack", { ids });
  return response.status === 200;
}

async function poll() {
  const players = onlinePlayers();
  if (players.size === 0) return;

  const response = await request(HttpRequestMethod.Post, "/api/addon/votes/pending", {
    players: [...players.values()].map(p => p.name),
  });

  if (response.status === 401) {
    if (!warnedKey) console.error(`${TAG} The vote key was refused. Make a new one in your MCCompanion owner panel.`);
    warnedKey = true;
    throw new Error("invalid key");
  }
  if (response.status !== 200) throw new Error(`HTTP ${response.status}`);
  warnedKey = false;

  const votes = parse(response)?.votes;
  if (!Array.isArray(votes) || votes.length === 0) return;

  const rewarded = loadRewarded();
  const done = new Set(rewarded);
  const toAck = [];

  await new Promise(resolve => system.run(() => {
    const current = onlinePlayers();
    for (const vote of votes) {
      if (typeof vote?.id !== "string" || typeof vote?.username !== "string") continue;
      if (done.has(vote.id)) {
        toAck.push(vote.id);
        continue;
      }
      const player = current.get(vote.username.toLowerCase());
      if (!player) continue;
      reward(player);
      done.add(vote.id);
      rewarded.push(vote.id);
      toAck.push(vote.id);
    }
    saveRewarded(rewarded);
    resolve(undefined);
  }));

  for (let i = 0; i < toAck.length; i += 100) {
    if (!await acknowledge(toAck.slice(i, i + 100))) throw new Error("acknowledge failed");
  }
}

async function tick() {
  if (busy || Date.now() < nextPollAt) return;
  busy = true;
  try {
    await poll();
    failures = 0;
    nextPollAt = Date.now() + config.pollSeconds * 1000;
  } catch (err) {
    failures++;
    const wait = Math.min(MAX_BACKOFF_SECONDS, config.pollSeconds * 2 ** Math.min(failures, 5));
    nextPollAt = Date.now() + wait * 1000;
    if (failures === 1 || failures % 10 === 0) console.warn(`${TAG} Poll failed (${err}), retrying in ${wait}s.`);
  } finally {
    busy = false;
  }
}

world.afterEvents.worldLoad.subscribe(() => {
  config = readConfig();
  key = secrets.get("vote_key");
  if (!key) {
    console.error(`${TAG} No vote_key in secrets.json. Votes are not picked up until it is set.`);
    return;
  }
  console.info(`${TAG} Running, checking for votes every ${config.pollSeconds}s.`);
  system.runInterval(() => { tick(); }, 20);
});

world.afterEvents.playerSpawn.subscribe(event => {
  if (!event.initialSpawn || !key || !config) return;
  if (config.voteUrl) event.player.sendMessage(`§7Vote for us: §b${config.voteUrl}`);
  system.runTimeout(() => {
    if (!busy) nextPollAt = 0;
  }, 100);
});
