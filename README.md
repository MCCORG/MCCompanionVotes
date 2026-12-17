# MCCompanion Votes for Bedrock Dedicated Server

Gives players their reward when they vote for your server on mccompanion.net.

## Install

1. In your MCCompanion owner panel, open your server, go to vote rewards and press **Make an addon key**. Copy it, it is shown once.
2. Copy `behavior_pack` into `behavior_packs/MCCompanionVotes` on your server.
3. Add the pack to `worlds/<your world>/world_behavior_packs.json`:

   ```json
   [{ "pack_id": "45e32cd6-c53a-4677-b9dd-f3f8d38af173", "version": [1, 0, 0] }]
   ```

4. Copy `config/7e08f199-c311-4e40-ba42-4198d7c3a566` into your server's `config` folder, so you get `config/7e08f199-c311-4e40-ba42-4198d7c3a566/variables.json` and `config/7e08f199-c311-4e40-ba42-4198d7c3a566/secrets.json`.
5. Put your key in `secrets.json`, and your rewards in `variables.json`.
6. Make sure `config/default/permissions.json` lists `@minecraft/server-net` and `@minecraft/server-admin` under `allowed_modules`.
7. Restart the server. The console shows `[MCCompanion Votes] Running`.

## Settings (variables.json)

| Setting | What it does |
|---|---|
| `reward_commands` | Commands run for each vote. `{player}` becomes the player's name. Keep the quotes around it. |
| `player_message` | Sent to the voter. Leave empty for none. |
| `broadcast_message` | Sent to everyone. Leave empty for none. |
| `vote_url` | Shown to players when they join. Leave empty to skip. |
| `poll_seconds` | How often it checks for votes, 15 to 600. Default 30. |

## How it works

- Votes stay on MCCompanion until the player is online. When they join, the reward is given within a few seconds.
- A vote is only marked as done after the reward ran, so a crash or restart never loses one.
- The same vote is never rewarded twice, also not when the network fails halfway.
- Votes not picked up within 7 days expire.
- The key lives in `secrets.json`, which other packs cannot read. If it leaks, make a new one in the panel; the old one stops working right away.
