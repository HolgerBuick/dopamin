# Architecture

The flow of the screens and the reasons behind it are in [UX.md](UX.md).

Plain ES modules in the browser, no build step, no dependencies, no server.

| File | What it is |
|---|---|
| `index.html`, `styles.css` | Page and the DOM screens (title, level-up cards, pause, game over, shop, trophies) |
| `src/main.js` | Glue: holds the screen and the run; frame loop, starting and ending runs, missions done, live record, the training |
| `src/input.js` | Relative drag, double-tap / second finger = dash, mouse, keys, the phone's back button |
| `src/feedback.js` | What the rules report (`run.out`) → sound, vibration, banners (one handler per event) |
| `src/banners.js` | The banner queue (pure, also used by the play test); `ui/banner.js` shows it: big in a run, a note at the top elsewhere |
| `src/update.js` | The update check and the service worker (which is told every file, for offline play) |
| `src/ui/*.js` | Screens with their own state, each made by `createX(ui)` with what it needs from main.js (`ui`: save, tr, audio, vib, setScreen, banner, getters for run/demo/screen …): `home.js` (the hub: play screen, today tab, settings, tab bar and its dots, the unlock steps, the gift, missions, weekly challenge, challenge links, install), `over.js` (`settle(run)` writes a run into the save, `show()` the over screen with its story), `shop.js` (upgrades, looks, try-on preview), `records.js` (trophies, codex, encounters, last runs, statistics), `journey.js` (chapters, stages, stars on the over screen), `chest.js`, `sharing.js` (share screen), `levelup.js` (power cards, ⚡ button), `pause.js`, `meet.js` (first meetings), `banner.js`; `dom.js` has `$`, `el`, `show` |
| `src/files.js` | `APP_FILES`: every file of the game, for the update check |
| `tools/playtest.js` | Play test with a human-like bot (reaction time, misses): run length, hits and their warning, banners, rewards – see docs/PLAYTEST.md |
| `src/game.js` | **The rules**, the entry: `createRun`, `step(run, dt)`, the player's movement and dash; exports all the rules. Pure – no DOM |
| `src/rules/*.js` | `rewards` (close calls, combo, overdrive, sparks, level-ups, power-ups, bounties), `damage` (hits, shields, smashing, death), `hazards` (spawning, movement, events, zones), `boss`, `powers` (perks), `score` (multiplier, crystals, missions, result), `end` (won, time up, ended), `core` |
| `src/config.js` | `BASE` numbers of a run (changed by perks/upgrades into `run.mods`) and `TUNE` (pace) |
| `src/content/perks.js` | Powers offered on level-up (rarity, max level, `mod`, `gain`; legendary ones have `needs`) |
| `src/content/meta.js` | Permanent upgrades bought with crystals |
| `src/content/hazards.js` | Hazard builders (`body`, `laser`, `ring`) and the spawn table |
| `src/content/events.js` | Timed events with a banner (swarm, laser storm, gold rush …) |
| `src/content/bosses.js` | Bosses (hp, colour, order of attack patterns) and the patterns themselves |
| `src/content/missions.js` | Daily missions: what they count, targets per tier, rewards; `dailyMissions(day)` |
| `src/content/skins.js` | Looks for the player's core (colours, rainbow, sparkle) |
| `src/content/zones.js` | Zones of a run: colours and hazard weights, every `TUNE.zoneEvery` seconds |
| `src/content/powerups.js` | Power-ups on the field (timed ones live in `run.buffs`) |
| `src/content/trails.js` | Trails behind the player (drawn by `style` in render.js `playerGlow`) |
| `src/content/chest.js` | The chest: filled by earned crystals (at most one chest per run), `openChest(save)` picks the reward |
| `src/content/modes.js` | The game modes: what differs between them (overtime, calm start, record field, banner, share text, run setup …) |
| `src/content/mutators.js` | Optional challenges before a run: `mod` + crystal `bonus` |
| `src/content/ranks.js` | Player level: `levelXp`, `runXp(result)`, ranks, `LEVEL_ITEMS`, `addXp(save, xp)` pays rewards |
| `src/content/deaths.js` | Final bursts (death effects): `play(fx, x, y, color)` per look |
| `src/content/weekly.js` | The weekly challenge: `weekKey()` (ISO week), `weeklyChallenge(week)` → mutators, seed, target |
| `src/content/tutorial.js` | The training: steps with `start`/`tick`/`progress`/`goal`, driven by `tutorialStep` (run mode `'tutorial'`) |
| `docs/ECONOMY.md` | What things cost, what a run pays, how fast levels come – the numbers behind the balance |
| `src/content/streak.js` | The daily reward calendar (7 days, day 7 fills the chest) |
| `src/content/lexicon.js` | Everything met in runs (hazards, bosses, power-ups) with icon and tip: the first-meeting card, the encounters list on the trophy screen and "what got you" after a run |
| `src/content/journey.js` | The journey: chapters and stages (`metric`, three `goals`, `only`, `t0`, bosses, mutators), stars and rewards |
| `src/content/achievements.js` | Lifetime trophies: `stat(save)`, `goal`, `reward`; `unlockAchievements(save)` |
| `src/qr.js` | QR code generator (byte mode, level M, versions 1–10) and `drawQR` |
| `src/share.js` | Challenge links (`challengeLink` / `parseChallenge`) and the share picture (`drawCard`) |
| `src/render.js` | Canvas drawing and the in-game HUD |
| `src/audio.js` | WebAudio sound effects and the step-sequencer music (tempo follows intensity) |
| `src/fx.js` | Particles, floating texts, rings, shake, flash (visual only, kept in `run.fx`) |
| `src/i18n.js` | English + German texts |
| `src/save.js` | localStorage progress (crystals, upgrades, records, lifetime stats, trophies, mutators, missions, streak, skins, trails, final bursts, weekly challenge, player level, codex, options); `exportSave` / `importSave` turn it into a backup code and back |
| `sw.js`, `manifest.webmanifest`, `icons/`, `icon.svg` | PWA: install + offline (`tools/make-icons.mjs` draws the PNGs) |
| `tools/serve.js` | Static file server for local play and the browser test |
| `tools/bot.js` | A computer player for balance checks: `node tools/bot.js` prints the stars it gets on every journey stage; `tests/bot.test.js` makes sure every stage can be won |

## The loop of a run

`step()` moves the world with `wdt` (world time: slowed during close-call bullet-time and overdrive) and the
player with real `dt`. Hazards report a *gap* to the player each frame: below 0 is a hit, below `mods.near` marks
the hazard as *close*; when a close hazard leaves (or ends) without hitting, it's a close call. Everything that
happens is pushed to `run.out` (`spark`, `near`, `od`, `levelup`, `death` …) for `feedback.js` to react to.

A level-up adds to `run.pendingLevels`. The run stands still for the choice only when `waitsForPick(run)` (the
cards are open, or a start power / boss rush reward waits); otherwise it goes on, and ui/levelup.js shows
the ⚡ button and opens the cards at a natural break. game.js keeps `run.quiet` (seconds with nothing dangerous
near the player); in a quiet moment the ⚡ button lights up, and in a player's first runs the cards open there. The start power and boss rush rewards always stop the run.
Cards that may wait have a "later" button (and the back button) that returns to the run. `slowMo(dur, k)` in
main.js runs the world at speed k for a moment and eases back to normal (frame loop): after every return to the
run (`resume()`), and for big moments (boss beaten, a hit, a second life). game.js knows nothing of it.

## Bosses

`bossT` counts down during a run (`TUNE.bossFirst`, then `bossEvery` after a boss is gone). While a boss is there,
normal hazards come less often and no events start. The boss fires its patterns in turn (`PATTERNS` in
bosses.js, bullets are `body` hazards of type `bullet`, so close calls on them count). Dash or overdrive into it
to hurt it (the player bounces off); touching it otherwise hurts the player. After `TUNE.bossTime` it escapes.

## Missions

Three per day from `dailyMissions(day)` (seeded by the date). `createRun({ missions })` gets the ones not done yet;
`checkMissions` in game.js emits `mission` as soon as `stat(run)` reaches the target, and main.js pays the reward
at once and marks it done in the save.

## Zones and power-ups

`zoneT` counts down; `nextZone` (not during a boss) sweeps all hazards into points, raises `run.zone` and emits
`zone`. `spawnHazard` multiplies each hazard's weight with the zone's `weights`; render.js blends the zone colours.
Power-ups are `run.pickups` (spawned every `TUNE.powerEvery / mods.powerRate` s). Taking one either starts a timer
in `run.buffs` (read where it matters: `multiplier`, world speed in `step`, magnet in `updateSpark`) or acts at once.

## Record chase and ghost

Every run notes its score every `TUNE.paceStep` s (`run.pace`) and its path every `TUNE.trackStep` s
(`run.track`, 0..1000 of the screen, so it fits any screen size). The record run's pace is kept in
`save.best.pace`; today's best daily run as `save.daily.ghost = { track, pace }`. main.js gives the run
`run.ghost` and `run.recordTarget`: the HUD shows ▲/▼ against the pace (`paceAt`), the daily run draws the
ghost (`ghostAt`), and passing the target gives a banner during the run (`checkLiveRecord`).

## Sharing and challenges

The share screen (`src/ui/sharing.js`) shows a QR code of a link and offers the phone's share sheet (with the
picture from `drawCard` where files can be shared), copy, picture download, WhatsApp, Telegram, e-mail and SMS.
After a run the link is a challenge: `?c=<score>&m=n|d&d=<day>` – no personal data. Opening it shows the
challenge on the title screen; the run then has `run.challenge` and `recordTarget` = that score (a daily run of
today is played in the same world). The address bar is cleaned so a reload starts normally.

## Automatic updates

`sw.js` is network-first with `cache: 'no-store'`, so every load gets the newest files. For an app that stays
open, update.js fingerprints all game files (`APP_FILES` in src/files.js; a test checks the list is complete) when it returns to
the foreground and reloads on the title screen if they changed - never during a run. A new file in `src/` must be
added to `APP_FILES`. If the page itself gets no answer within 4 s,
the whole load comes from the cache (old and new files are not mixed).

## Legendary perks

A legendary perk has `needs: [a, b]`. It never comes from the random pool (weight 0); as soon as both parts are
taken, `rollChoices` offers it as the first card until it is taken. Their effects are flags in `BASE`
(`superNova`, `goldenTouch`, `phantom`, `comboKeep`) read in game.js.

## Mutators, trophies, statistics

`createRun({ mutators })` applies each mutator's `mod` after the upgrades; the score multiplier and
`crystalsFor` include the bonus. The daily run never uses mutators, and they unlock after `UNLOCK_RUNS` runs.
At the end of a run `over.settle()` adds the run's numbers to `save.stats` and calls `unlockAchievements(save)` (also
after the daily reward and buying a skin). "Calm effects" (`save.calm`) tones down shake and flashes in render.js.

## How to add …

- **a power (perk):** add a row to `PERKS` (`mod` changes numbers in `run.mods`; new numbers go into `BASE` in
  `config.js` and are read in `game.js`), then `perks.<id>` in both languages in `i18n.js`.
- **a permanent upgrade:** a row in `META` + `meta.<id>` texts.
- **a hazard:** a row in `HAZARDS` with `from`/`weight`/`spawn` (see `mine` and `snake` for hazards with their
  own movement or a fuse). Reuse a `kind` (`body`, `laser`, `ring`); a new
  kind needs movement + gap in `updateHazard` (game.js) and drawing in `hazardGlow`/`hazardShape` (render.js).
  Give it a colour in `COL` (render.js) by its `type`.
- **an event:** a row in `EVENTS` + `events.<id>` texts. Use `api.later(seconds, fn)` for waves.
- **a boss:** a row in `BOSSES` (+ `bosses.<id>` text); new attack patterns go into `PATTERNS`.
- **a mission:** a row in `MISSIONS` with `stat(run)` and three targets (+ `missions.<id>` text with `{n}`). If it
  needs a new number, count it in the run in game.js.
- **a skin:** a row in `SKINS` (+ `skins.<id>` text).
- **a legendary perk:** a row in `PERKS` with `rarity: 'legendary'`, `max: 1` and `needs` (+ `perks.<id>` text).
- **a zone:** a row in `ZONES` (+ `zones.<id>`).
- **a power-up:** a row in `POWERUPS` (+ `powerups.<id>` banner text); a timed one is read via `run.buffs.<id>`,
  an instant one in `takePower` (game.js).
- **a trail:** a row in `TRAILS` (+ `trails.<id>`), and its drawing as a `style` branch in `playerGlow`.
- **a final burst:** a row in `DEATHS` with `play` (+ `deaths.<id>`). Particles may use `g`, `drag`, `delay` (fx.js).
- **a mutator:** a row in `MUTATORS` (+ `mutators.<id>: [name, description]`).
- **a trophy:** a row in `ACHIEVEMENTS` (+ `ach.<id>: [name, description with {n}]`). A new lifetime number goes
  into `save.stats` (newSave + it is merged on load) and is added up in `startDying` in main.js.
- **a level reward look:** a row in `SKINS`/`TRAILS` with `level` instead of `cost` (the shop shows it locked, the
  chest never gives it) and an entry in `LEVEL_ITEMS` (ranks.js).
- **a game mode:** a row in `MODES` (content/modes.js) with its texts; home.js gives it a button (a new record field goes
  into `save.best` in newSave).
- **a journey stage:** a row in a chapter's `stages` in journey.js (`S(metric, [3 targets], options)`; options: `only`,
  `mutators`, `perks` given at the start, `t0`, `bossAt`/`bossEvery`, `events: false`,
  `limit` seconds, `bountyEvery`); check the targets with
  `node tools/bot.js` – a person needs more slack than the bot. A new metric needs a function in `METRICS`, an icon and `goals.<metric>` texts.
- **a rank:** a row in `RANKS` (+ `ranks.<id>`).
- **a sound:** a function in `fx` in `audio.js`, called from `feedback.js`.
- **a text:** both dictionaries in `i18n.js`.
- **new hazards, bosses and power-ups** also get a row in `LEXICON` (lexicon.js) and `lex.<id>: [name, tip]` texts; a
  hazard's entry is its `type` (`lexOf`).

Tests: `tests/game.test.js` (rules in node, deterministic via seed) and `tests/e2e.mjs` (browser). The browser
test reaches into the game through `window.__dopamin` to set up situations quickly.

## Randomness

`run.rng` is for what the player causes (cards, loot, scattered sparks). What makes the world – hazard spawns,
events, spark and power-up timing, boss patterns – draws from a seeded stream of its own for every single spawn
(`draw(run, kind)` in `rules/core.js`). So the daily run, the weekly challenge and the stages are the same for
everybody, whatever they do and however fast the phone is. New world randomness must use `draw`, never `run.rng`;
timers add their interval (`+=`) so frame rates keep one timetable. A test compares 60 and 120 Hz.

