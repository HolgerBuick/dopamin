// The numbers a run starts with. Perks and meta upgrades change a copy of BASE (run.mods).
export const BASE = {
  speed: 1150,      // max player speed, px/s
  magnet: 70,       // sparks within this distance fly to the player
  value: 1,         // spark/score value factor
  near: 24,         // gap (px) that still counts as a close call
  odTime: 5,        // overdrive length in seconds
  adren: 1,         // adrenaline gain factor
  comboWin: 2.2,    // seconds until the combo breaks
  gold: 0.05,       // chance of a golden spark
  goldMult: 10,     // golden spark value factor
  shieldMax: 1,     // shield charges that recharge over time
  shieldRegen: 18,  // seconds per recharged shield
  xp: 1,
  lives: 1,
  dashCd: 2.4,      // seconds between dashes
  scoreMult: 1,     // factor on all points
  worldSpeed: 1,    // factor on world time (mutator 'turbo')
  hazardRate: 1,    // factor on how often hazards come (mutator 'horde')
  dark: 0, noDash: 0, mirror: 0,         // mutator switches ('mirror': left and right are swapped)
  sparkLife: 1,     // factor on how long sparks stay (mutator 'fleeting')
  hazardSize: 1,    // factor on the size of hazards (mutator 'giants')
  bossRate: 1,      // factor on how often bosses come (mutator 'bossy')
  superNova: 0, goldenTouch: 0, phantom: 0, comboKeep: 0, powerTime: 1, powerRate: 1,  // legendary perk switches
  nova: 0, chain: 0, warp: 0, split: 0,  // epic perk switches
  cascade: 0,                            // legendary 'cascade': sparks split twice as often, some of them golden
  orbits: 0, orbitCd: 2.5,  // satellites circling the player that smash what they touch, and their recharge (s)
  fieldSlow: 0, fieldR: 0,  // hazards within fieldR of the player move this much slower
  jackpot: 0,               // every power-up also drops golden sparks
  dashRefund: 0,            // legendary 'slipstream': dashing through a hazard makes the dash ready again
  odBlast: 0,               // legendary 'meltdown': what you smash in overdrive blows up what is near it
  hunter: 0, heist: 0,      // a bounty every HUNT_EVERY seconds (and it stays longer); bounties pay three times as much
};

// Pace and feel of a run.
export const TUNE = {
  huntEvery: 22,
  blitzTime: 60, blitzT0: 20, blitzZone: 20, blitzBounty: 15, // blitz: length, starting heat, seconds per zone and per bounty             // seconds between bounties with the perk 'hunter'
  playerR: 10,
  // Overdrive must stay a reward, not a state: one close call or spark fills at most this much adrenaline, and after
  // an overdrive the bar rests this long before it fills again.
  adrenMaxGain: 0.3, odRest: 4,
  // Overtime: from this run time on (normal, daily, weekly, boss rush) every minute makes the run harder – hazards
  // come more often, shields recharge and adrenaline fills more slowly – so even the strongest build ends some time.
  overtimeAt: 240,
  paceStep: 2,               // the score is noted every 2 s of run time (compared with the record run)
  trackStep: 0.2,            // the player's path is noted every 0.2 s (the ghost in the daily run)
  trackMax: 600,             // seconds of path kept at most
  intensityPerSec: 1 / 40,   // intensity = 1 + t/40: more and faster hazards over time
  quietPick: 0.6, quietEvery: 8, // waiting power cards open after this long without danger near (and at most this often)
  openTime: 30,              // the calm start: hazards come half as often at first, normal after this many seconds
  hazardEvery: 1.3,          // seconds between hazards at intensity 1
  minHazardEvery: 0.26,
  sparkEvery: 0.5,
  maxSparks: 30,
  sparkLife: 7,
  firstEvent: 16,
  eventEvery: 21,
  nearSlowmo: 0.14,          // bullet-time after a close call (seconds)
  slowScale: 0.3,
  odScale: 0.6,              // world speed during overdrive
  xpBase: 14, xpStep: 9,     // XP for the next level: about a level every 12 s at first
  bigMilestone: 50,          // combo marks from here on get a big banner (the first time in a run)
  dashTime: 0.13,            // a dash moves fast for this long ...
  dashSpeed: 1100,           // ... at this speed (≈ 140 px)
  dashGrace: 0.1,            // after the dash, hazards still pass through for this long
  bossFirst: 70,             // run time of the first boss ...
  bossEvery: 95,             // ... and between bosses (counted after one is gone)
  bossTime: 45,              // a boss that is not beaten in this time escapes
  rushFirst: 3,              // boss rush: the first boss comes at once ...
  rushBreak: 5,              // ... and the next one after this short break
  zoneEvery: 45,             // seconds per zone (content/zones.js)
  powerFirst: 18,            // the first power-up ...
  powerEvery: 22,            // ... and then about this often (faster with the upgrade 'power')
  powerLife: 9,              // seconds a power-up waits on the field
};

