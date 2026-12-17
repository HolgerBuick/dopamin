# Architecture

Plain ES modules in the browser, no build step, no dependencies.

| File | What it is |
|---|---|
| `index.html`, `styles.css` | Page and the DOM screens (title, level-up cards, pause, game over, shop) |
| `src/main.js` | Glue: screens, input (relative drag on touch, mouse follow, keys), frame loop, game events → sound/vibration/banners, saving |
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
| `sw.js`, `manifest.webmanifest`, `icon.svg` | PWA: install + offline |
| `deploy/serve.js` | Small static server for local play and the e2e test |

## The loop of a run

`step()` moves the world with `wdt` (world time: slowed during close-call bullet-time and overdrive) and the
player with real `dt`. Hazards report a *gap* to the player each frame: below 0 is a hit, below `mods.near` marks
the hazard as *close*; when a close hazard leaves (or ends) without hitting, it's a close call. Everything that
happens is pushed to `run.out` (`spark`, `near`, `od`, `levelup`, `death` …) for `main.js` to react to.

## How to add …

- **a power (perk):** add a row to `PERKS` (`mod` changes numbers in `run.mods`; new numbers go into `BASE` in
  `config.js` and are read in `game.js`), then `perks.<id>` in both languages in `i18n.js`.
- **a permanent upgrade:** a row in `META` + `meta.<id>` texts.
- **a hazard:** a row in `HAZARDS` with `from`/`weight`/`spawn`. Reuse a `kind` (`body`, `laser`, `ring`); a new
  kind needs movement + gap in `updateHazard` (game.js) and drawing in `hazardGlow`/`hazardShape` (render.js).
  Give it a colour in `COL` (render.js) by its `type`.
- **an event:** a row in `EVENTS` + `events.<id>` texts. Use `api.later(seconds, fn)` for waves.
- **a sound:** a function in `fx` in `audio.js`, called from `handleEvents` in `main.js`.
- **a text:** both dictionaries in `i18n.js`.

Tests: `tests/game.test.js` (rules in node, deterministic via seed) and `tests/e2e.mjs` (browser). The browser
test reaches into the game through `window.__dopamin` to set up situations quickly.
