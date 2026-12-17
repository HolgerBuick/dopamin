# Operations

The game runs in two places:

- **GitHub Pages** serves the `main` branch as it is: the game, playable offline. No server needed.
- **The game server** (Hetzner, Docker) adds the online parts: leaderboard, daily ranking and live duels. It also
  serves the game itself, so the game is complete at the server's address too.

The copy on GitHub Pages uses the server once `ONLINE_URL` in `src/config.js` holds the server's address
(`https://…`). Until then it plays offline, and online buttons say "no connection".

## Install as an app

The game is a Progressive Web App (`manifest.webmanifest`, `sw.js`, icons in `icons/`, made by
`tools/make-icons.mjs`). Android/Chrome: the title screen shows "📲 App installieren" (or browser menu → "Install
app"). iPhone/iPad (Safari): the button explains "Share → Add to Home Screen". The installed app starts full
screen from its own icon and works offline; updates arrive at the next start with a connection.

## Set up the server

The server needs a domain name with HTTPS (the game page is HTTPS, so the connection must be too). No own
domain? `<IP-address>.sslip.io` (e.g. `203-0-113-7.sslip.io`) points to the server and works with Caddy's
automatic certificates.

**A) The machine runs only Dopamin**

```bash
curl -fsSL https://get.docker.com | sh                  # if Docker is not installed yet
git clone https://github.com/HolgerBuick/dopamin /opt/dopamin && cd /opt/dopamin
cp .env.example .env && nano .env                       # DOMAIN=<your domain>
docker compose up -d --build
bash deploy/install-autoupdate.sh                       # pulls and rebuilds every 5 minutes
```

**B) The machine already runs another game with its own Caddy on ports 80/443** (e.g. the island game)

Start only the game service; it listens on `127.0.0.1:3100` (`GAME_PORT` in `.env` to change):

```bash
git clone https://github.com/HolgerBuick/dopamin /opt/dopamin && cd /opt/dopamin
docker compose up -d --build game
SERVICES=game bash deploy/install-autoupdate.sh
```

Then the existing Caddy must forward a second (sub)domain to it. Its Caddyfile gets a block like

```
dopamin.<your domain> {
	reverse_proxy host.docker.internal:3100
}
```

and its Caddy service in docker-compose needs `extra_hosts: ["host.docker.internal:host-gateway"]`.
Restart that Caddy (`docker compose up -d caddy` in its folder).

Check: `https://<domain>/api/health` shows `{"ok":true,…}`. Then put that address into `ONLINE_URL`
(`src/config.js`) and push: the GitHub Pages copy is online too.

Update at once: `bash deploy/update.sh`. Log of automatic updates: `/var/log/dopamin-update.log`.
Open only ports 22, 80 and 443 in the firewall.

## Data and backups

Leaderboards are one file, `scores.json`, in the `data` Docker volume (written 1.5 s after a change, atomically).
Players' progress (crystals, upgrades) stays in their browser. Copy the scores off the server now and then:

```bash
cd /opt/dopamin && docker run --rm -v dopamin_data:/d -v $PWD:/b alpine cp /d/scores.json /b/scores-backup.json
```

## Server API (for reference)

| | |
|---|---|
| `GET /api/health` | `{ ok, online, day }` |
| `GET /api/top?board=day\|all&id=<player>` | top 50 and the player's own rank |
| `POST /api/score` | `{ id, name, score, time, level, daily, day }` → `{ rank: { all, day } }` (20 per minute per address) |
| `WS /ws` | duels: `hello`, `quick`, `create`, `join`, `cancel`, `state`, `attack`, `dead` → `welcome`, `waiting`, `room`, `start`, `opp`, `attack`, `end`, `oppGone`, `error` |
