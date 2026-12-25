# Play test: what makes a run feel good

`node tools/playtest.js [runs] [novice|normal|good]` plays runs with a human-like player: the bot from
`tools/bot.js`, but it decides only every 0.1–0.22 s, sees a hazard only 0.16–0.3 s after it came on the screen
and finds the dash in time only 30–80 % of the time. It has no upgrades (a new player). It prints how long runs
last, what hits the player and how much warning there was, how often banners and level-ups come, and how long the
player waits for a reward.

## The yardsticks

What players of short action games generally like, and how Dopamin is checked against it:

| Principle | Measured by | Target |
|---|---|---|
| The first runs teach before they punish | run length of a new player | 30–60 s, not 10–20 |
| A death is your own fault | warning before a hit (time since the hazard came on the screen) | median ≥ 1 s, few under 0.5 s |
| Something good happens all the time | longest wait for a reward moment (level-up, overdrive, power-up, combo mark, golden spark, boss, bounty) | under 15 s |
| The screen stays readable | big banners per minute, banners left out because the screen was busy | few; none cut off (src/banners.js) |
| One obvious thing to do | what the title screen shows a new player | play, the journey, the shop, missions |
| Quick to try again | taps and seconds from death to the next run | one tap, about 2 s |

## December 2026

Before: a new player had one life and no shield, and hazards came at full rate from the first second, half of them
aimed at the player. Human-like players died after **15–20 s** (median), at their first hit (the perfect bot:
about 2 minutes). Combo marks ("Nice!", "On fire!") showed as big banners every time a combo reached them again, about
6 a minute; one banner in four was cut off by the next.

Changes:

- **Every run starts with one shield** (`BASE.shieldMax = 1`); the shield upgrade adds a second one (it had two
  levels; old saves get the second level paid back).
- **The calm start** (`TUNE.openTime`, `openRamp` in hazards.js): in normal, daily and weekly runs hazards come
  half as often at first and aim at the player less, rising to normal over 30 s.
- **Banners**: a combo mark is a big banner only the first time in a run, afterwards a small text at the figure.
  A banner that is still being read is never cut off: an important one waits for its turn, a minor one is left out.
- **Step by step**: the daily run and the blitz open after two runs, mutators and the weekly challenge after
  three, each announced once; the mutators fold away behind one line on the title screen.

After: human-like players last **about 40 s** (novice 39, normal 41, good 36 median), the first hit comes after
about 20 s; warnings before a hit stay at about 1 s (median). Journey stars of the perfect bot (three seeds, no
upgrades) went from 201 to 322 of 450 – chapter 1 is now nearly always cleared, chapters 3–5 stay hard (about 40 of
90 each). With all upgrades the perfect bot lasts 5–16 minutes; overtime still ends every run.

### Powers that were never chosen

With level-ups waiting on the ⚡ button, the cards opened by themselves only at a new zone (45 s) or a beaten boss.
A new player's runs end at about 40 s: in 23 of 30 play-test runs no natural break came, and two thirds of all
level-ups would have stayed unused unless the player found the button. Now game.js keeps `run.quiet` (seconds with
nothing dangerous within 120 px, no boss, no overdrive). A quiet moment of 0.6 s comes a median 1.9 s after a
level-up (90 %: 12 s). In the first five runs the cards open there by themselves (at most every 8 s); after that the
⚡ button only lights up and throbs then – it stays calm otherwise – so the run is never interrupted unasked.

## Player emotions (December 2026)

How a session feels matters as much as the numbers. What the game does about it:

- **Peak-end rule** – a run is remembered by its best moment and its end. The over screen leads with the best
  thing: "RECORD RUN!" or "STRONG RUN!" as the headline, a personal best (combo, time, level, zone, bosses; not in
  the first three runs), "getting better" when the last five runs of a mode beat the five before by 15 % (at most
  every fifth run), "so close" near the record. Slow motion and a hit-stop make the big moments of a run land.
- **Frustration** – three very short runs in a row (under 25 s) bring a tip on the over screen, one of six in
  turn, besides "what got you". The calm start and the first shield give new players time to learn.
- **Tension and relief** – on the last life without a shield the screen beats like a heart; when the shield comes
  back, "HELD ON!" closes the stretch.
- **Open goals** – a daily mission that was at least half done in the run shows "nearly (13/15)" on the over screen.
- **No guilt, no fear of missing out** – one missed day keeps the daily streak ("your streak waited"); someone
  back after longer is welcomed ("good to see you again") instead of being shown what was lost.
- **Fair luck** – the chest brings a look at the latest after four chests of plain crystals (`PITY`).
- **Autonomy** – power cards never open unasked after the first five runs; "later" closes them; the ⚡ button only
  asks for attention in a quiet moment.

### The hub and the over screen (December 2026)

A crowded title screen (about 20 buttons and cards, twice the screen's height, the daily gift above "play") and an
over screen of about 20 lines made the important things hard to see. The game now has a hub with a tab bar (play,
today, shop, trophies), settings behind ⚙️, a first launch with only the play button and a training that leads
straight into the first run; the over screen shows a story of at most two lines and folds the numbers away. Both
fit a 390×800 screen without scrolling. The setting for how powers are chosen is gone: one behaviour for
everybody. The reasons are in docs/UX.md.

### Readability (December 2026, second review)

- **Numbers on the player**: every spark and close call made its own "+n", and several stacked on the figure.
  Points that come quickly at about the same place are now one number (`points` in fx.js).
- **Banners over menus**: "New: journey, today …" and "Level 2!" covered the title and the over screen; away from a
  run a banner is now a small note at the top.
- **Waiting banners**: only the newest one waited, so "Mission done!" could be lost to a zone banner; now two wait
  in order.


### Calmer, and more variety early (December 2026)

200 runs per skill, before → after (normal player): big banners 10.4 → 7.6 a minute, level-ups 6.4 → 5.4 a minute,
run length unchanged (median 39 → 37 s), warning before a hit unchanged.

- Combo marks are a big banner only from 50 on (`TUNE.bigMilestone`); the first two are words at the figure.
- A level needs more sparks (`xpBase` 14, `xpStep` 9): a choice every 10 s left no time to feel a power.
- Mines come from 20 s on (were 55), bouncers from 32 s (were 50), chasers a little later (18 s): a new player's
  whole run had only drifters, chasers and lasers. Drifters and chasers are still most of the hits.
- The play test counts a mine's blast from when the mine showed, and the bot leaves the circle it shows.
- A new hazard from 12 s, the **zigzag** (swings from side to side, its next half second dotted): a fourth kind in the
  first minute. Normal player, 200 runs: 63 of about 700 hits, run length and warning before a hit unchanged.
