# ⚡ Synarr

<p align="center">
  <strong>The Turnkey, VPN-Secured <code>*arr</code> & Media Streaming Suite with Unified Authentication Hub</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?style=flat&logo=docker&logoColor=white" alt="Docker" />
  <img src="https://img.shields.io/badge/Nuxt_3-Hub-00DC82?style=flat&logo=nuxtdotjs&logoColor=white" alt="Nuxt 3" />
  <img src="https://img.shields.io/badge/Gluetun-VPN_Sidecar-009688?style=flat&logo=wireguard&logoColor=white" alt="VPN" />
  <img src="https://img.shields.io/badge/Cloudflare-Tunnel-F38020?style=flat&logo=cloudflare&logoColor=white" alt="Cloudflare" />
  <img src="https://img.shields.io/badge/Jellyfin-Streaming-00A4DC?style=flat&logo=jellyfin&logoColor=white" alt="Jellyfin" />
</p>

---

**Synarr** is a production-ready, fully automated, self-hosted media center. It brings together the complete **Servarr** ecosystem (`Radarr`, `Sonarr`, `Prowlarr`, `Bazarr`, `Overseerr/Seerr`), a torrent client (`Transmission`), an analytics engine (`Jellystat`), and a streaming server (`Jellyfin`), with Jellyfin and Seerr public through a **Cloudflare Tunnel** (no router port), the hub and admin tools reachable only over **Tailscale**, a Nuxt PWA hub, and secured via a **Gluetun VPN Sidecar**.

---

## 🏗️ Architecture

```mermaid
flowchart TB
    subgraph WAN [Internet / External]
        Client[User Browser / App]
        Owner[Owner device on the tailnet]
        CF[Cloudflare Edge]
        Trackers[Trackers & Indexers]
        Peers[Torrent Swarm]
    end

    subgraph SynarrHost [Synarr Server]
        Tunnel[cloudflared]
        Proxy[Caddy path router :443]
        Hub[Synarr Nuxt Hub PWA :3000]

        subgraph VPNSidecar [Gluetun VPN Gateway Container]
            VPN[Gluetun WireGuard/OpenVPN]
            Transmission[Transmission]
            Prowlarr[Prowlarr]
            Radarr[Radarr]
            Sonarr[Sonarr]
            Bazarr[Bazarr]
        end

        subgraph LocalNetwork [Direct Host Network]
            Jellyfin[Jellyfin Media Server]
            Seerr[Jellyseerr / Seerr]
            Jellystat[Jellystat Analytics]
        end

        Storage[(Root Dataset: /data)]
    end

    Client --> CF
    CF -->|outbound tunnel| Tunnel
    Tunnel -->|jellyfin. public| Jellyfin
    Tunnel -->|seerr. public| Seerr
    Owner -->|hub. over Tailscale| Proxy
    Proxy --> Hub
    Proxy --> VPNSidecar
    Proxy --> Jellystat

    Transmission -.-> Storage
    Radarr -.-> Storage
    Sonarr -.-> Storage
    Jellyfin -.-> Storage

    VPNSidecar -->|Encrypted Tunnel| Trackers
    VPNSidecar -->|Encrypted Tunnel| Peers
```

### Key Highlights

* 🛡️ **Sidecar VPN Gateway**: All acquisition and indexer containers share the network stack of Gluetun (`network_mode: "container:vpn"`). If the VPN drops, all torrent/search traffic immediately halts (built-in killswitch).
* 🔐 **No open port**: A Cloudflare Tunnel is the only way in from the internet, and it carries only Jellyfin and Seerr (public, with their own Jellyfin accounts, so the TV and phone apps work). `hub.<domain>` (hub and every admin tool) resolves to the server's Tailscale IP, so only the owner's tailnet devices reach it.
* ⚡ **Atomic Hardlinks**: A unified single-root dataset (`/data`) allows instant, zero-duplicate moves between downloading (`torrents/`) and your organized streaming library (`media/`).
* 📱 **Progressive Web App (PWA)**: Access and switch between all services on desktop or mobile through the unified Synarr interface.

---

## 🧩 Included Services

| Service | Role | Network Mode |
| :--- | :--- | :--- |
| **Gluetun** | VPN gateway & encrypted killswitch tunnel | Direct (Exposes web ports) |
| **Transmission** | BitTorrent downloader | Routed via VPN sidecar |
| **Prowlarr** | Torrent indexer & tracker manager | Routed via VPN sidecar |
| **Radarr** | Movie library automation & manager | Routed via VPN sidecar |
| **Sonarr** | TV show series automation & manager | Routed via VPN sidecar |
| **Bazarr** | Subtitle downloader & manager | Routed via VPN sidecar |
| **Seerr** | Media discovery & request manager | Host / Direct |
| **Jellyfin** | Personal media player & streaming server | Host / Direct |
| **Jellystat** | Jellyfin analytics & watch statistics | Host / Direct |
| **Janitorr** | Deletes media nobody watched for 90 days, unless tagged `janitorr_keep` | Compose network |
| **Synarr Hub** | Dashboard and module launcher (PWA) | Behind Caddy |
| **Caddy** | Path router and HTTPS for `hub.<domain>` (Cloudflare DNS plugin) | Host port 443, tailnet only |
| **cloudflared** | Cloudflare Tunnel connector (outbound only) | Compose network |

---

## 📂 Storage Structure & Hardlinks

To avoid wasting disk space and eliminate slow file copies across filesystems, Synarr uses a **Single Root Dataset** (`/data`):

```text
data/
├── torrents/                  # In-progress & seeding files
│   ├── movies/
│   └── tv/
└── media/                     # Formatted library (Jellyfin source)
    ├── movies/
    ├── tv/
    └── leaving-soon/          # Janitorr symlinks for the "Leaving Soon" collections
docker-config/                 # Persistent service configurations
    ├── vpn/
    ├── transmission/
    ├── radarr/
    ├── sonarr/
    ├── prowlarr/
    ├── bazarr/
    ├── seerr/
    └── hub/
```

> [!TIP]
> Because `./data` is mounted to `/data` across all containers, Radarr and Sonarr create **hardlinks** from `torrents/` to `media/`. Files remain seeding without taking twice the disk space.

---

## 🚀 Quick Start

### 1. Clone the repository

```bash
git clone https://github.com/<your-username>/synarr.git
cd synarr
```

### 2. Prepare directories

Create required persistent data and configuration directories:

```bash
chmod +x ./bin/create-folder-structure.sh
./bin/create-folder-structure.sh
```

### 3. Configure your VPN

Gluetun connects to **Proton VPN** (Plus plan or higher) over WireGuard, with port forwarding, so other peers can connect to Transmission. That keeps the upload ratio up on private trackers.

1. In the Proton account, open **Downloads → WireGuard configuration**.
2. Choose platform **Router** (or GNU/Linux), turn on **NAT-PMP (Port Forwarding)**, pick any P2P server and create the config.
3. Copy the `PrivateKey = ...` value from that config into `WIREGUARD_PRIVATE_KEY` in `.env`. Gluetun picks the server itself, so the rest of the file is not needed.
4. Optional: set `VPN_SERVER_COUNTRIES` (default `Netherlands,Switzerland`).

Gluetun only uses P2P servers (`PORT_FORWARD_ONLY=on`). Proton gives a new forwarded port on each connection. Gluetun opens it in its firewall and runs `vpn/transmission-port.sh`, which sets it as Transmission's peer port. Check it with:

```bash
docker logs vpn 2>&1 | grep -iE 'port forward|transmission-port'
```

Transmission → Preferences → Network should then show the port as **Open**.

*(Other providers: see the [Gluetun wiki](https://github.com/qdm12/gluetun-wiki) and change the `vpn` environment in `docker-compose.yaml`.)*

### 4. Set secrets

Secrets (VPN credentials, database password, Jellystat JWT secret, Cloudflare tunnel token, Cloudflare API token, the API keys and Jellyfin login Janitorr uses) live in a gitignored `.env` file, not in `docker-compose.yaml`:

```bash
cp .env.example .env
# fill in every value; generate secrets with: openssl rand -hex 32
```

`docker compose` refuses to start if a required variable is missing.

### 5. Deploy

```bash
docker compose up -d
```

---

## 📡 Accessing Services

| Address | Who | Login |
| :--- | :--- | :--- |
| `https://hub.tristanschwenk.fr` | Owner only | None: reachable only from the owner's tailnet |
| `https://jellyfin.tristanschwenk.fr` | Family and friends | Jellyfin account |
| `https://seerr.tristanschwenk.fr` | Family and friends | Jellyfin account |

Admin tools under `hub.`: `/radarr`, `/sonarr`, `/prowlarr`, `/bazarr`, `/transmission`, `/jellystat`.

On the home network and the owner's tailnet, the tools stay reachable **without a login** at `http://<server-ip>:7878/radarr`, `:8989/sonarr`, `:9696/prowlarr`, `:6767/bazarr`, `:9091/transmission/web/`, `:3001/jellystat/` (Jellystat), `:5055` (Seerr). This is deliberate. Never forward these ports on the router.

---

## ☁️ Remote access

Jellyfin and Seerr go through a Cloudflare Tunnel. The hub and admin tools (`hub.`) are reachable only over Tailscale. The domain must be on Cloudflare.

1. **Tunnel** (Zero Trust > Networks > Tunnels > Create a tunnel > Cloudflared). Copy the token from the install command into `.env` as `CLOUDFLARE_TUNNEL_TOKEN` (never commit it), then start the connector so the dashboard sees it: `docker compose up -d --no-deps cloudflared`. Add routes of type **Published application**:
   * `jellyfin.tristanschwenk.fr` → `http://host.docker.internal:8096` (Jellyfin is on the host network; `localhost` would be the cloudflared container itself)
   * `seerr.tristanschwenk.fr` → `http://seerr:5055`
   * Never add `hub.` to the tunnel.
2. **Access applications** (Zero Trust > Access > Applications > Add > Self-hosted). One-time PIN is the login method; it has no settings.
   * `jellyfin.tristanschwenk.fr`: policy action **Bypass**, include **Everyone**.
   * `seerr.tristanschwenk.fr`: **Bypass**, **Everyone**.
   * `*.tristanschwenk.fr`: **Allow**, include **Emails** = the owner's email. Safety net: any tunnel hostname added later is locked by default.
   * Check in a private window: `jellyfin.` and `seerr.` open without a PIN.
3. **`hub.` DNS record** (DNS > Records): `A hub 100.82.243.124` (the server's `tailscale ip -4`), **DNS only** (grey cloud). Only tailnet devices can reach that address.
4. **Cloudflare API token** for Caddy's certificate (Let's Encrypt cannot reach a Tailscale IP, so Caddy uses the DNS challenge): My Profile > API Tokens > Create Token > **Edit zone DNS**, zone `tristanschwenk.fr` only. Put it in `.env` as `CLOUDFLARE_API_TOKEN`. Anyone with this token can edit the zone's DNS, email records included: keep it only in `.env`.
5. **Tailscale Funnel off**: it holds port 443 on the Tailscale IP. `tailscale funnel status`, then `tailscale funnel reset`.
6. **Jellyfin** (Dashboard > Networking): Published server URIs `all=https://jellyfin.tristanschwenk.fr`. Known proxies: `172.17.0.1` and the compose network gateway (`docker network inspect docker-streaming-manager_default -f '{{(index .IPAM.Config 0).Gateway}}'`). Only the owner's account is admin.
7. **Seerr**: Settings > General > Application URL `https://seerr.tristanschwenk.fr`, and turn on **Enable Proxy Support**. Settings > Users: turn off local sign-in, keep Jellyfin sign-in.
8. **URL bases**: stop the tools, run the settings script, start them again:
   ```bash
   docker compose stop radarr sonarr prowlarr bazarr seerr
   python3 bin/configure-apps.py
   docker compose up -d radarr sonarr prowlarr bazarr seerr
   ```
   It sets `/radarr`, `/sonarr`, `/prowlarr`, `/bazarr` and points Bazarr and Seerr at the new Radarr and Sonarr paths.
9. **Prowlarr** (Settings > Apps > Radarr and Sonarr): Prowlarr Server `http://localhost:9696/prowlarr`, Radarr Server `http://localhost:7878/radarr`, Sonarr Server `http://localhost:8989/sonarr`. Set **Sync Level = Full Sync** (otherwise the indexers already inside Radarr and Sonarr keep the old Prowlarr URL), Test, Save, then System > Tasks > Application Indexer Sync. Check with Settings > Indexers > Test All in Radarr and in Sonarr.
10. **Hub and Caddy**: `docker compose up -d --build hub caddy`. From a tailnet device, open `https://hub.tristanschwenk.fr`: the certificate must be valid. Host port 80 is not used (another service holds it), so always use `https://`.

Tests for the proxy rules: `bash bin/test-caddy.sh` (needs Docker).

---

## 🧹 Automatic cleanup (Janitorr)

[Janitorr](https://github.com/Schaka/janitorr) frees disk space by deleting movies and TV seasons that nobody has watched for 90 days. Config: `janitorr/application.yml`. It contains no secrets: the API keys come from `.env`.

### How it decides

* **Age** of a movie or a season = its last watch in Jellystat. If nobody ever watched it, the grab date in Radarr/Sonarr counts instead.
* An item older than **90 days** is deleted, whatever the free disk space.
* TV shows are judged **season by season**: watching season 3 does not protect season 1. When a show has no seasons left, Janitorr removes it from Sonarr. To judge whole shows instead, set `whole-tv-show: true` in `application.yml` and under `clients.jellystat`.
* **14 days before** deletion, the item shows in the Jellyfin collections **Movies (Leaving Soon)** and **Shows (Leaving Soon)**.
* Deletion goes through Radarr/Sonarr (files and entries), then Jellyfin (metadata), then Seerr (the request is cleared, so it can be requested again).
* Only media downloaded by Radarr/Sonarr is handled. Items imported into the old RAID libraries (`old-movies`, `old-seriesa`) count too if Radarr/Sonarr manage them.

### Keep something forever

Add the tag **`janitorr_keep`** to it: in Radarr for a movie, in Sonarr for a series (Edit > Tags). Create the tag once under Settings > Tags. Remove the tag to make it eligible again. Use the bulk editor (Movies/Series > Select) to tag many items at once.

### Seeding

`validate-seeding: true` makes Janitorr skip an item while its torrent file still exists in `data/torrents/`. Deleting it then would free nothing, because the library file is a hardlink of the seeding file. If Transmission seeds forever, almost nothing gets deleted: set a seed limit (ratio or idle time) in Transmission and let it remove finished torrents.

### First setup

1. **Jellyfin**: Dashboard > Users > add a user `janitorr`, with **Allow media deletion from all libraries**. Dashboard > API Keys > add one.
2. **Seerr**: Settings > General > API Key. **Jellystat**: Settings > API Keys > add one.
3. Fill `JELLYFIN_API_KEY`, `JANITORR_JELLYFIN_USER`, `JANITORR_JELLYFIN_PASSWORD`, `SEERR_API_KEY`, `JELLYSTAT_API_KEY` in `.env`.
4. Create the `janitorr_keep` tag in Radarr and Sonarr and tag what you want to keep.
5. Start it. Jellyfin is recreated too, because it mounts `./data` and the RAID folders at `/data` so the Leaving Soon symlinks resolve (streams cut for a few seconds):
   ```bash
   docker compose up -d jellyfin janitorr
   ```

### Dry run, then go live

`application.yml` ships with `dry-run: true`: Janitorr only logs what it would delete. The Leaving Soon collections are created even in dry-run, so they are a free preview.

```bash
docker logs -f janitorr                       # or docker-config/janitorr/logs/janitorr.log
```

When the list looks right, set `dry-run: false` in `janitorr/application.yml`, then `docker restart janitorr`. To be extra safe, turn on the Recycle Bin in Radarr and Sonarr (Settings > Media Management > Recycling Bin): their deletions then land there first.

### Change the rules

| Want | Edit in `application.yml` |
| :--- | :--- |
| Other delay | `movie-expiration` / `season-expiration`, e.g. `100: 60d` |
| Delete only when the disk fills up | Replace the `100:` key with a free-space percent, e.g. `15: 90d` (applies only below 15% free, measured on `/data`) |
| Longer warning | `leaving-soon: 30d` |
| Jellyfin favorites protect items too | `exclude-favorited: true` under `clients.jellyfin` |

Restart after each change: `docker restart janitorr`.

---

## 🛡️ Killswitch Verification

To ensure your downloader traffic is fully routed through the VPN tunnel and not leaking your real ISP address:

```bash
docker exec transmission curl https://ifconfig.me
```

*The returned IP address must match your VPN provider's exit node, not your home IP.*

---

## 📜 License

Distributed under the [MIT License](LICENSE).
