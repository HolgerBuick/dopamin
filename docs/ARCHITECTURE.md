# Architecture

Plain ES modules in the browser, no build step. The server is plain Node with one dependency (`ws`).

| File | What it is |
|---|---|
| `index.html`, `styles.css` | Page and the DOM screens (title, level-up cards, pause, game over, shop) |
| `src/main.js` | Glue: screens, input (relative drag, double-tap/second finger = dash, mouse, keys), frame loop, game events → sound/vibration/banners, saving, install button, leaderboard/daily/duel flows |
| `src/online.js` | Finds the game server (`ONLINE_URL` or the page's own origin), REST calls and the duel WebSocket |
| `shared.js` | Used by game and server: name cleaning, daily seed, attack list |
| `server/index.js` | HTTP server: game files, `/api/health`, `/api/top`, `/api/score`, WebSocket `/ws` |
| `server/scores.js` | Leaderboards in `scores.json` (best per player; all-time and per day) |
| `server/duel.js` | Matchmaking (quick or room code), relays positions/attacks, decides the winner |
| `src/game.js` | **The rules.** `createRun`, `step(run, dt)`, close calls, hits, overdrive, sparks, XP, level-up choices. Pure – no DOM |
| `src/config.js` | `BASE` numbers of a run (changed by perks/upgrades into `run.mods`) and `TUNE` (pace) |
| `src/content/perks.js` | Powers offered on level-up (rarity, max level, `mod`, `gain`) |
| `src/content/meta.js` | Permanent upgrades bought with crystals |
| `src/content/hazards.js` | Hazard builders (`body`, `laser`, `ring`) and the spawn table |
| `src/content/events.js` | Timed events with a banner (swarm, laser storm, gold rush …) |
| `src/render.js` | Canvas drawing and the in-game HUD |
| `src/audio.js` | WebAudio sound effects and the step-sequencer music (tempo follows intensity) |
| `src/fx.js` | Particles, floating texts, rings, shake, flash (visual only, kept in `run.fx`) |
| `src/i18n.js` | English + German texts |
| `src/save.js` | localStorage progress |
| `sw.js`, `manifest.webmanifest`, `icons/`, `icon.svg` | PWA: install + offline (`tools/make-icons.mjs` draws the PNGs) |
| `Dockerfile`, `docker-compose.yml`, `Caddyfile`, `deploy/` | Server deployment (see OPERATIONS.md) |

## The loop of a run

`step()` moves the world with `wdt` (world time: slowed during close-call bullet-time and overdrive) and the
player with real `dt`. Hazards report a *gap* to the player each frame: below 0 is a hit, below `mods.near` marks
the hazard as *close*; when a close hazard leaves (or ends) without hitting, it's a close call. Everything that
happens is pushed to `run.out` (`spark`, `near`, `od`, `levelup`, `death` …) for `main.js` to react to.

## Duels

Both players get the same seed from the server and play their own run; ten times a second each sends its
position and score (drawn as the opponent's "ghost"). Overdrive, combo milestones and every 6th close call send an
attack (`ATTACK_FOR` in main.js, allowed ids in `shared.js`); the receiver starts that event with
`startEvent(run, id, true)`. The first `dead` decides the match; leaving counts as losing. No pause in duels.

## How to add …

- **a power (perk):** add a row to `PERKS` (`mod` changes numbers in `run.mods`; new numbers go into `BASE` in
  `config.js` and are read in `game.js`), then `perks.<id>` in both languages in `i18n.js`.
- **a permanent upgrade:** a row in `META` + `meta.<id>` texts.
- **a hazard:** a row in `HAZARDS` with `from`/`weight`/`spawn`. Reuse a `kind` (`body`, `laser`, `ring`); a new
  kind needs movement + gap in `updateHazard` (game.js) and drawing in `hazardGlow`/`hazardShape` (render.js).
  Give it a colour in `COL` (render.js) by its `type`.
- **an event:** a row in `EVENTS` + `events.<id>` texts. Use `api.later(seconds, fn)` for waves. To make it a duel
  attack, add its id to `ATTACKS` in `shared.js` and a trigger in `ATTACK_FOR` (main.js).
- **an API route or duel message:** `server/index.js` / `server/duel.js` + a test in `tests/server.test.js`;
  validate everything the client sends.
- **a sound:** a function in `fx` in `audio.js`, called from `handleEvents` in `main.js`.
- **a text:** both dictionaries in `i18n.js`.

Tests: `tests/game.test.js` (rules in node, deterministic via seed), `tests/server.test.js` (API and duels with
real WebSocket clients) and `tests/e2e.mjs` (browsers against a real server, including a duel between two
pages). The browser test reaches into the game through `window.__dopamin` to set up situations quickly.
