// Permanent upgrades bought with crystals between runs. `mod(m, level)` changes the run's starting numbers.
// Texts: meta.<id> in i18n.js. 'luck' and 'reroll' are read directly by game.js.
export const META = [
  // every run starts with one shield (config.js BASE); the upgrade adds a second one
  { id: 'shield', icon: '🛡️', base: 120, growth: 2.4, max: 1, mod: (m, l) => { m.shieldMax += l; } },
  { id: 'magnet', icon: '🧲', base: 25, growth: 1.6, max: 5, mod: (m, l) => { m.magnet *= 1 + 0.15 * l; } },
  { id: 'value', icon: '💎', base: 30, growth: 1.5, max: 10, mod: (m, l) => { m.value *= 1 + 0.12 * l; } },
  { id: 'adren', icon: '💉', base: 40, growth: 1.7, max: 5, mod: (m, l) => { m.adren *= 1 + 0.1 * l; } },
  { id: 'luck', icon: '🍀', base: 80, growth: 1.9, max: 5, mod: () => {} },
  { id: 'reroll', icon: '🎲', base: 100, growth: 2.5, max: 3, mod: () => {} },
  { id: 'power', icon: '🔋', base: 70, growth: 1.8, max: 5, mod: (m, l) => { m.powerTime *= 1 + 0.15 * l; m.powerRate *= 1 + 0.12 * l; } },
  { id: 'heart', icon: '❤️', base: 400, growth: 1, max: 1, mod: (m, l) => { m.lives += l; } },
  { id: 'dash', icon: '💨', base: 90, growth: 1.8, max: 4, mod: (m, l) => { m.dashCd *= 1 - 0.08 * l; } },
  // read by game.js: a free power at the start of every run / one revival per run
  { id: 'starter', icon: '🎁', base: 300, growth: 1, max: 1, mod: () => {} },
  { id: 'phoenix', icon: '🔥', base: 700, growth: 1, max: 1, mod: () => {} },
];

export const META_BY_ID = Object.fromEntries(META.map((u) => [u.id, u]));

export function metaCost(id, level) {
  const u = META_BY_ID[id];
  return Math.floor(u.base * Math.pow(u.growth, level));
}

export function canBuyMeta(save, id) {
  const l = save.meta[id] || 0;
  return l < META_BY_ID[id].max && save.crystals >= metaCost(id, l);
}

export function buyMeta(save, id) {
  if (!canBuyMeta(save, id)) return false;
  const l = save.meta[id] || 0;
  save.crystals -= metaCost(id, l);
  save.meta[id] = l + 1;
  return true;
}

// The ascent (prestige): once every upgrade is bought to the top, the player can give them all up for good:
// upgrades start again from nothing (and the crystals have a use again), and every ascent adds ASCENT_BONUS to the
// crystals and XP of every run, for ever. Looks, stars, trophies and records are kept.
export const ASCENT_BONUS = 0.1;
export const canAscend = (save) => META.every((u) => (save.meta[u.id] || 0) >= u.max);
export function ascend(save) {
  if (!canAscend(save)) return false;
  save.meta = {};
  save.prestige = (save.prestige || 0) + 1;
  return true;
}
