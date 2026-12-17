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
  shieldMax: 0,     // shield charges that recharge over time
  shieldRegen: 18,  // seconds per recharged shield
  xp: 1,
  lives: 1,
  nova: 0, chain: 0, warp: 0, split: 0,  // epic perk switches
};

// Pace and feel of a run.
export const TUNE = {
  playerR: 10,
  intensityPerSec: 1 / 40,   // intensity = 1 + t/40: more and faster hazards over time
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
  xpBase: 10, xpStep: 7,
};
