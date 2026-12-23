// Optional challenges chosen before a run (not in the daily run). Each makes the run harder and pays more
// crystals: the bonuses add up. `mod(m)` changes the run's numbers (applied after upgrades, before perks).
// Text: mutators.<id> in i18n.js. They unlock after a few runs (UNLOCK_RUNS).
export const MUTATORS = [
  { id: 'turbo', icon: '⚡', bonus: 0.4, mod: (m) => { m.worldSpeed *= 1.3; } },
  { id: 'horde', icon: '👾', bonus: 0.5, mod: (m) => { m.hazardRate *= 1.4; } },
  { id: 'glass', icon: '💀', bonus: 0.6, mod: (m) => { m.lives = 1; m.shieldMax = 0; m.scoreMult *= 1.5; } },
  { id: 'dark', icon: '🌑', bonus: 0.5, mod: (m) => { m.dark = 1; } },
  { id: 'nodash', icon: '🚫', bonus: 0.3, mod: (m) => { m.noDash = 1; } },
  { id: 'giants', icon: '🐘', bonus: 0.4, mod: (m) => { m.hazardSize = 1.35; } },
  { id: 'nomagnet', icon: '🧲', bonus: 0.4, mod: (m) => { m.magnet = 0; } },
  { id: 'bossy', icon: '👹', bonus: 0.5, mod: (m) => { m.bossRate = 2; } },
  { id: 'mirror', icon: '🪞', bonus: 0.5, mod: (m) => { m.mirror = 1; } },
  { id: 'fleeting', icon: '🍂', bonus: 0.3, mod: (m) => { m.sparkLife *= 0.4; } },
  // a gamble: a quarter of the sparks are golden (points, XP, powers), but the gold draws a crowd
  { id: 'goldrush', icon: '💰', bonus: 0.2, mod: (m) => { m.gold += 0.2; m.hazardRate *= 1.3; } },
];
export const MUTATOR_BY_ID = Object.fromEntries(MUTATORS.map((x) => [x.id, x]));
export const UNLOCK_RUNS = 3;
export const mutatorBonus = (ids) => ids.reduce((a, id) => a + (MUTATOR_BY_ID[id]?.bonus || 0), 0);
