---
name: publish-production
description: "Publish the current repository to the production environment for this project. Use when the user asks to 发布生产, 发布 PRD, 发布, 重新部署正式环境, or refresh the live service on the current mac host. This skill is repo-specific: deploy to the current mac machine, use launchd, bind port 10002, run the deploy:prd script, and verify health, launchctl state, listener state, and logs."
---

# Publish Production

Use this skill for this repository's real PRD deployment flow.

## Scope

This skill is specific to this repo and current host:

- Target host: current mac machine
- Service manager: `launchd`
- Default PRD port: `10002`
- Default entry: `http://127.0.0.1:10002/remote/`
- Deploy command: `npm run deploy:prd`

If the user says only “发布” or “发布 PRD”, treat it as this exact flow unless they explicitly override it.

## Read First

Before publishing, quickly confirm:

1. `AGENTS.md`
2. `docs/deployment-macos.md`
3. `package.json`
4. `scripts/install_macos_service.sh`

## Preflight

1. Check the working tree and understand what is about to be deployed.
2. If the repo contains uncommitted changes, do not silently discard them. Publishing uses the current workspace contents.
3. Prefer a quick syntax/test pass before deploy when code changed:
   - `node --test`
   - targeted `node --check ...` for touched runtime files when useful
4. Check whether a PRD service already exists:
   - `launchctl list | rg 'com\\.remote\\.devassistant' || true`
   - `lsof -nP -iTCP:10002 -sTCP:LISTEN || true`

## Publish

Run:

```bash
npm run deploy:prd
```

Expected effect:

- Copies the current repo snapshot into `~/.remote-dev-assistant/current`
- Reuses runtime data in `~/.remote-dev-assistant/runtime`
- Regenerates `~/Library/LaunchAgents/com.remote.devassistant.plist`
- Reloads the `launchd` agent

## Verify

After deploy, verify all of these:

```bash
curl -sS http://127.0.0.1:10002/healthz
curl -sS http://127.0.0.1:10002/readyz
curl -I -sS http://127.0.0.1:10002/remote/ | sed -n '1,20p'
launchctl list | rg 'com\\.remote\\.devassistant' || true
lsof -nP -iTCP:10002 -sTCP:LISTEN || true
```

Successful publish should show:

- `healthz` returns `{"ok":true}`
- `readyz` returns `{"ok":true,...}`
- `/remote/` returns `200 OK`
- `launchd` contains `com.remote.devassistant`
- port `10002` has a listening `node` process

## Troubleshooting

If publish fails or health checks do not pass, inspect:

```bash
tail -n 80 ~/.remote-dev-assistant/runtime/logs/wrapper.log
tail -n 80 ~/.remote-dev-assistant/runtime/logs/launchd.stdout.log
tail -n 80 ~/.remote-dev-assistant/runtime/logs/launchd.stderr.log
```

Also check:

- `tmux` availability
- plist environment values
- port conflicts on `10002`
- runtime DB path and socket path under `~/.remote-dev-assistant/runtime`

## Report Back

Final report should include only the high-signal facts:

- whether publish succeeded
- exact PRD URL
- health/ready result
- `launchd` label and listener PID if available
- any known caveat

## Known Repo-Specific Caveats

- Deploying copies the current working tree, not only committed git state.
- Runtime changes that affect newly created shells or sessions may require users to reopen or recreate old terminal sessions.
- PRD and dev instances are separate; publishing to `10002` does not imply changes to local dev ports like `3001`.
