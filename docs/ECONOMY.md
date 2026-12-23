# Economy (crystals, chests, XP)

The numbers behind the balance, so that prices, rewards and levels stay plausible. Checked with the balance bot
(`tools/bot.js`), which plays better than most people: a person earns about half of what it earns.

## What there is to buy (total ≈ 26 000 💎)

| What | Total |
|---|---|
| Upgrades (11 kinds, all levels) | 11 778 |
| Skins (with a price) | 7 100 |
| Trails | 4 750 |
| Final bursts | 2 350 |

Level looks (levels 5, 10, 15, 20, 30) cannot be bought.

## What a run pays

`crystalsFor` (game.js): `6 × log2(1 + score / 2000) + seconds / 6 + run level + 12 × bosses`, plus the mutator bonus.
Points multiply fast (combo, overdrive, value), so they only count by their logarithm.

| Run | Bot | A person (about) |
|---|---|---|
| 1 minute | 40 | 25–35 |
| 2–3 minutes, 1–2 bosses | 75–120 | 50–80 |
| 6–8 minutes, strong build | 180–240 | 120–180 |

The over screen lists the parts (points · time · level · bosses · mutators).

Before economy 2 a run paid `score / 150`: 500–2 000 for two minutes and 40 000–200 000 for a long run.

## Other income

- Daily missions: 3 a day, 20 / 40 / 80 each (≈ 140 a day).
- Daily reward: 10 … 70, day 7 a full chest (≈ 280 a week).
- Weekly challenge: 150 and a chest.
- Once only: trophies 4 890, journey stars 9 450 (all 180), level rewards 2 530 up to level 30.

## The chest

It fills with the crystals of runs (at most one chest per run: `RUN_CHEST_MAX`) and holds `CHEST_GOAL` = 300.
Inside: 22 % a look the player does not own, else 40–160 crystals (7 % jackpot 400): about 100 on average, so the
chest adds about a third to what runs pay. Full chests also come every 5th level, on day 7 of the gift calendar,
from the weekly challenge and from finished chapters. Several full chests open one after another.

Pace: someone playing ten runs a day gets about 800 crystals a day and can buy everything in about a month
(sooner with trophies and stars).

## The ascent (prestige)

When every upgrade is at the top, the shop offers the **ascent** (`ascend` in content/meta.js): all upgrades are
given up and must be bought again (about 11 800 💎 – the crystals have a use again), and every ascent adds 10 %
to the crystals and XP of every run, for ever (`ASCENT_BONUS`, applied in `crystalsFor` and in main.js for XP).
Crystals, looks, stars, trophies and records are kept. The title shows the number of ascents next to the level.

## Player level

`runXp` (ranks.js): `20 × log2(1 + score / 2000) + seconds + close calls + 40 × bosses + 25 × zones`:
about 150 XP for a minute, 500–1 500 for a long run. `levelXp` grows with the level: level 10 after about
7 000 XP (30–40 runs), level 30 after about 97 000 (300+ runs).

## Why runs end

- **Overdrive** must not last: one close call or spark fills at most 30 % of the bar (`TUNE.adrenMaxGain`), and
  the bar rests 4 s after an overdrive (`TUNE.odRest`). Before, strong builds were in overdrive 60–80 % of the time
  and could not be hit.
- **Overtime** from 4:00 (`TUNE.overtimeAt`, normal / daily / weekly / boss rush): every minute hazards come 20 %
  more often (and more at once), shields recharge 50 % slower, adrenaline fills 50 % slower and overdrive is
  25 % shorter. The bot with all upgrades now lasts 5–12 minutes; before, it did not die in 15.
