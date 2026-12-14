# Janitorr to Maintainerr Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Janitorr with Maintainerr for automatic cleanup, and show "Leaving soon" (date badge, page, Keep, Postpone) in Jellyfin through the Jellyfin Enhanced plugin.

**Architecture:** Maintainerr runs as a compose service next to Seerr and Jellystat. It reads watch data from Jellyfin, keeps a Jellyfin collection per rule, and after a grace period deletes through Radarr and Sonarr. Jellyfin Enhanced (already installed, Jellyfin 12.4.0, host network) reads Maintainerr's collections over `http://localhost:6246`. Admins reach the Maintainerr UI through the hub (`hub.tristanschwenk.fr/maintainerr`, tailnet only) and the LAN port, like the other tools.

**Tech Stack:** Docker Compose, `ghcr.io/maintainerr/maintainerr` v3.34.x, Caddy routes, Nuxt hub (vitest), Jellyfin Enhanced 12.19.

**Spec:** No separate spec. Decisions were made in conversation on 2026-12-14 and are listed below. Sources: https://docs.maintainerr.info/ (v3.34.0) and https://n00bcodr.github.io/Jellyfin-Enhanced/latest/enhanced/enhanced-features/ (Leaving Soon).

## Decisions

- Same policy as Janitorr: a movie or a TV **season** nobody has watched for **90 days** goes. Warning period: **14 days** in "Leaving soon".
  - Rule threshold is **76 days**, grace period ("Media deleted after days") is **14**, so deletion lands at 90 days. A watch during the grace period makes the rule stop matching, and the next rule run evicts the item.
  - Never-watched items count from their Jellyfin add date.
- Keep tag: rename `janitorr_keep` to **`keep`** in Radarr and Sonarr (Settings > Tags, edit the label: the tag ID and every assignment stay). Maintainerr docs say *arr tag labels allow only lowercase letters, numbers and hyphens, so the underscore name is a risk.
- Deletion action: Radarr **Delete** (entry and files), Sonarr season action that unmonitors the season and deletes its files. **Force reset Seerr record** on, so users can request again (Janitorr did the same).
- Only media managed by Radarr/Sonarr is handled. Items Maintainerr cannot match in an *arr are deleted through Jellyfin directly, so each rule needs a condition that the item exists in Radarr/Sonarr.
- **No download client in Maintainerr.** Its Transmission cleanup removes torrents after a fallback ratio or 14 days, which breaks C411 seeding (account must stay above ratio 0.8). Torrents stay managed as today: C411 seeds forever, public trackers ratio 1.
- `TELEMETRY=off`. No login exists in Maintainerr: never publish its port on the router, reach it only on LAN/tailnet.

## Global Constraints

- Compose project folder name stays `docker-streaming-manager`.
- Secrets live in `.env` only. Maintainerr stores its service API keys in its own DB (`docker-config/maintainerr`, gitignored): do not put them in compose or docs.
- Jellyfin runs with `network_mode: host`: from Jellyfin, other services are `http://localhost:<host port>`, never a compose service name.
- Server: repo at `/media/raid/storage/docker-streaming-manager` on `casaoslocal`. Recreating services must not recreate `vpn` (use `--no-deps`).
- Hub commands run under `.nvmrc` (Node 24): `source ~/.nvm/nvm.sh && nvm use`.

## Review Focus

1. C411 torrents: deleting a movie must leave its torrent seeding in Transmission (hardlink in `data/torrents/`). Check in Task 4 that no download client is configured in Maintainerr.
2. Media outside Radarr/Sonarr (old RAID libraries) must never be deleted through Jellyfin. Task 4 checks Test Media on an unmanaged item.
3. An item watched during its 14 grace days must leave the collection at the next rule run and not be deleted. Task 4 checks the rule logic in Test Media.
4. `BASE_PATH=/maintainerr`: the UI, API and health check must all work under the path, both through Caddy and from Jellyfin on `localhost:6246`. Tasks 2, 3 and 5 check it.
5. A title tagged `keep` must never match. Task 4 checks a tagged movie in Test Media.

---

### Task 1: Compose service, remove Janitorr from the repo, docs

**Files:**
- Modify: `docker-compose.yaml` (remove `janitorr` service at lines 258-290; add `maintainerr` service in its place; update the Jellyfin mount comment at line 129)
- Delete: `janitorr/application.yml` (and the `janitorr/` folder)
- Modify: `.env.example` (remove the Janitorr block, lines 30-41; keep `RADARR_API_KEY`/`SONARR_API_KEY`, Recyclarr uses them)
- Modify: `README.md` (services table line 96, storage tree line 115, secrets line 171, replace the section "Automatic cleanup (Janitorr)" lines 234-285)

**Interfaces:**
- Produces: compose service `maintainerr`, container name `maintainerr`, host port `6246`, base path `/maintainerr`, health URL `http://localhost:6246/maintainerr/api/health/ready`.

- [ ] **Step 1: Add the service**

`maintainerr` service: image `ghcr.io/maintainerr/maintainerr:3.34.0` (pinned, no Watchtower label, like Janitorr was), `container_name: maintainerr`, `user: "1000:1000"`, `ports: ["6246:6246"]`, volume `./docker-config/maintainerr:/opt/data`, env `TZ=Europe/Paris`, `BASE_PATH=/maintainerr`, `TELEMETRY=off`, `restart: always`, `depends_on: [seerr]` (Radarr/Sonarr are reached through `vpn`). The image has its own HEALTHCHECK: add none. Comment above it: what it does, "no login: LAN/tailnet only, never forward 6246", "no download client: C411 seeding".

It reaches Radarr at `http://vpn:7878/radarr`, Sonarr at `http://vpn:8989/sonarr`, Seerr at `http://seerr:5055`, Jellyfin at `http://host.docker.internal:8096` (add `extra_hosts: ["host.docker.internal:host-gateway"]`). Put those four URLs in the comment: Task 4 types them in the UI.

- [ ] **Step 2: Remove Janitorr** (service, `janitorr/` folder, `.env.example` block). Change the Jellyfin comment at line 129 to say `./data` is mounted at `/data` so library paths match Radarr/Sonarr (the mount stays).

- [ ] **Step 3: Validate compose**

Run: `docker compose config -q && docker compose config --services | grep -c -x -e maintainerr -e janitorr`
Expected: exit 0, prints `1` (only maintainerr). `.env` must exist locally; if not, run with a temporary copy of `.env.example` filled with dummy values and delete it after.

- [ ] **Step 4: README** — replace the Janitorr section with "Automatic cleanup (Maintainerr)": the policy (Decisions above), keep a title (tag `keep`, or Keep/Postpone in Jellyfin), seeding note (no download client, why), where the UI is, first setup = pointer to Task 4 steps in short form. Update the table row, the storage tree (drop `leaving-soon/`), and the secrets line (no Janitorr keys).

- [ ] **Step 5: Check no Janitorr leftovers**

Run: `grep -rniI "janitorr" --exclude-dir=node_modules --exclude-dir=docs --exclude-dir=.git .`
Expected: only the README line that explains the `keep` tag replaced `janitorr_keep` (or no match).

- [ ] **Step 6: Commit** — `feat(cleanup): replace Janitorr with Maintainerr`

### Task 2: Caddy route `/maintainerr`

**Files:**
- Modify: `caddy/routes.caddy` (new `handle /maintainerr*` before the hub fallback)
- Test: `bin/test-caddy.sh` (fake upstream `maintainerr` on port 6246, new checks)

**Interfaces:**
- Consumes: service `maintainerr:6246`, base path `/maintainerr` (Task 1).

- [ ] **Step 1: Write the failing checks** in `bin/test-caddy.sh`: add `maintainerr` to the fake upstreams and to `cleanup`, answering `maintainerr` on `:6246`. Checks: `check GET /maintainerr/ 200 maintainerr`, `check GET /maintainerr/api/health/ready 200 maintainerr`, and `check GET /settings 200 hub` (the hub fallback still works).
- [ ] **Step 2: Run** `bash bin/test-caddy.sh` — Expected: FAIL on the `/maintainerr` checks (got `hub`).
- [ ] **Step 3: Add the route** `handle /maintainerr* { reverse_proxy maintainerr:6246 }`. No path strip: Maintainerr serves under `BASE_PATH`. If the real app answers bare `/maintainerr` with an absolute redirect (as Bazarr and Jellystat did), add `redir /maintainerr /maintainerr/ 308` and a `check_redirect` for it; find out in Task 3.
- [ ] **Step 4: Run** `bash bin/test-caddy.sh` — Expected: all `ok`, exit 0.
- [ ] **Step 5: Commit** — `feat(caddy): route /maintainerr to Maintainerr`

### Task 3: Hub module, deploy

**Files:**
- Modify: `hub/utils/modules.ts` (new default module)
- Modify: `hub/components/AppIcon.vue` (icon `maintainerr`, a broom or trash-clock outline, same stroke style as `jellystat`)
- Test: `hub/tests/modules.test.ts`

**Interfaces:**
- Consumes: route `/maintainerr/` (Task 2).
- Produces: module `{ id: 'maintainerr', name: 'Maintainerr', url: '/maintainerr/', active: true, description: 'Library cleanup & leaving soon', defaultPort: 6246, port: 6246, useCustomUrl: false, customUrl: '', openInNewTab: false }`, placed after `jellystat`.

- [ ] **Step 1: Failing test** `stored list without maintainerr -> appended from defaults as iframe module at /maintainerr/`: migrate a stored list with only `radarr`, expect `find(result, 'maintainerr')` to have `url === '/maintainerr/'`, `openInNewTab === false`, `active === true`.
- [ ] **Step 2: Run** `cd hub && npm test` — Expected: FAIL (`maintainerr` undefined).
- [ ] **Step 3: Add the module and icon.**
- [ ] **Step 4: Run** `npm test && npm run build` — Expected: tests pass, build completes.
- [ ] **Step 5: Commit** — `feat(hub): add Maintainerr module`, then push.
- [ ] **Step 6: Deploy** on `casaoslocal` in the repo folder: `git pull --ff-only`, then `docker compose stop janitorr && docker compose rm -f janitorr` (if the container still exists, check with `docker ps -a --filter name=janitorr`), then `docker compose up -d --no-deps maintainerr` and `docker compose up -d --build --no-deps hub caddy`. Caddy is a custom build: 10-20 min on this board.
- [ ] **Step 7: Verify**
  - `docker inspect maintainerr --format '{{.State.Health.Status}}'` → `healthy`
  - `curl -s -o /dev/null -w '%{http_code}' http://localhost:6246/maintainerr/api/health/ready` on the server → `200`
  - From a tailnet device, `https://hub.tristanschwenk.fr/maintainerr/` loads the UI, and the hub tile opens it in the iframe. Use Orca's browser.
  - `curl -s -o /dev/null -w '%{http_code} %{redirect_url}' https://hub.tristanschwenk.fr/maintainerr` → `200` or a relative-path redirect. An `http://` absolute redirect means Task 2 Step 3's `redir` is needed.

### Task 4: Configure Maintainerr (UI, done with the owner)

No repo files. The owner enters API keys in the UI: never paste them in chat or commit them.

- [ ] **Step 1: Rename the tag** in Radarr and Sonarr: Settings > Tags, edit `janitorr_keep` → `keep`. Check one tagged movie still shows `keep`.
- [ ] **Step 2: Services** (Settings): Jellyfin `http://host.docker.internal:8096` + a new Jellyfin API key named `maintainerr` + admin user; Radarr `http://vpn:7878`, base path `/radarr`; Sonarr `http://vpn:8989`, base path `/sonarr`; Seerr `http://seerr:5055`. Each "Test" must succeed. **Download clients: leave empty.**
- [ ] **Step 3: Rule "Movies – unwatched 90 days"**, media type movies, Radarr target, action Delete, Force reset Seerr record on, **Media deleted after days = 36500** (safety until reviewed), collection title `Leaving soon – Movies`. Conditions:
  - `Radarr.addDate` exists (managed by Radarr)
  - AND `Radarr.tags` not contains `keep`
  - AND ( `Jellyfin.lastViewedAt` before 76 days OR ( `Jellyfin.lastViewedAt` not exists AND `Jellyfin.addDate` before 76 days ) )
- [ ] **Step 4: Rule "Seasons – unwatched 90 days"**, media type seasons, Sonarr target, action that unmonitors the season and deletes its existing episodes, Force reset Seerr record on, 36500 days, collection `Leaving soon – Shows`. Same conditions with `Sonarr.addDate` exists and `Sonarr.tags` not contains `keep`.
- [ ] **Step 5: Test Media** for each rule, expected results:
  - a movie tagged `keep` → no match
  - a movie watched last week → no match
  - a movie on the old RAID library not in Radarr → no match
  - a never-watched movie added over 76 days ago → match
- [ ] **Step 6: Run Rules**, then read both collections in Maintainerr and in Jellyfin (Collections). Owner reviews the list; exclude anything wrongly listed.
- [ ] **Step 7: Go live** only when the owner approves the list: set "Media deleted after days" to **14** on both rules. Turn on the Recycling Bin in Radarr and Sonarr first (Settings > Media Management) if not on.

### Task 5: Jellyfin Enhanced Leaving Soon

- [ ] **Step 1:** Jellyfin > Dashboard > Plugins > Jellyfin Enhanced > Leaving soon / Maintainerr card: URL `http://localhost:6246/maintainerr`, API key empty (Maintainerr checks none from outside), turn the Maintainerr source on, refresh 6 h. Save.
- [ ] **Step 2: Verify** the plugin fetched the list: `docker logs --since 10m jellyfin 2>&1 | grep -i maintainerr` shows no error, and the admin "Leaving Soon" page lists the collection items with "Leaves in Nd" chips. If the plugin fails with `BASE_PATH`, check `curl http://localhost:6246/maintainerr/api/collections` on the server returns JSON.
- [ ] **Step 3:** Enable the Leaving Soon page (place it as a native Home tab) and the "Leaving soon" status badge default for users. Check in the iPhone Jellyfin app: badge on a listed poster, page reachable.
- [ ] **Step 4:** As admin on one listed item: Postpone +7 → date moves in Maintainerr; Keep → item leaves the collection and gets an exclusion.

### Task 6: Remove Janitorr leftovers on the server

- [ ] **Step 1:** Jellyfin > Dashboard > Libraries: delete the libraries `Movies (Leaving Soon)` and `Shows (Leaving Soon)` (library only, not media).
- [ ] **Step 2:** On the server, list then remove the symlink folder: `find data/media/leaving-soon -type f ! -type l | head` must print nothing (only symlinks), then `rm -r data/media/leaving-soon`. Remove `docker-config/janitorr`.
- [ ] **Step 3:** Jellyfin: delete user `janitorr` and its API key. Seerr and Jellystat: delete the API keys made for Janitorr. Remove the now unused `JANITORR_*`, `JELLYFIN_API_KEY`, `SEERR_API_KEY`, `JELLYSTAT_API_KEY` lines from the server `.env` (check `grep` in compose first: none may still reference them).
- [ ] **Step 4: Verify** `docker compose config -q` passes on the server and `docker ps -a --filter name=janitorr` is empty.
