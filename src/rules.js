// Pure game rules (no browser APIs) so they can be unit-tested with plain node.

export const UPGRADES = [
  { id: 'finger', base: 15, growth: 1.35, max: 50 },   // more points per pop
  { id: 'rate', base: 40, growth: 1.45, max: 20 },     // orbs appear faster
  { id: 'auto', base: 120, growth: 1.5, max: 30 },     // helper pops orbs on its own
  { id: 'combo', base: 80, growth: 1.5, max: 20 },     // each combo step is worth more
  { id: 'gold', base: 200, growth: 1.6, max: 15 },     // more golden orbs
  { id: 'meter', base: 150, growth: 1.55, max: 15 },   // the rush meter fills faster
];

export function upgradeCost(id, level) {
  const u = UPGRADES.find((x) => x.id === id);
  return Math.floor(u.base * Math.pow(u.growth, level));
}

export function canBuy(state, id) {
  const u = UPGRADES.find((x) => x.id === id);
  const lvl = state.up[id] || 0;
  return lvl < u.max && state.points >= upgradeCost(id, lvl);
}

export function buy(state, id) {
  if (!canBuy(state, id)) return false;
  state.points -= upgradeCost(id, state.up[id] || 0);
  state.up[id] = (state.up[id] || 0) + 1;
  return true;
}

export const lvl = (state, id) => state.up[id] || 0;

// Combo makes every further pop worth more; the Rush doubles it again.
export function comboFactor(state) {
  return 1 + state.combo * (0.1 + 0.03 * lvl(state, 'combo'));
}

export function popValue(state, golden) {
  const base = 1 + lvl(state, 'finger');
  let v = base * comboFactor(state);
  if (state.rush > 0) v *= 3;
  if (golden) v *= 25;
  return Math.max(1, Math.round(v));
}

export const spawnInterval = (state) => 650 * Math.pow(0.9, lvl(state, 'rate')) * (state.rush > 0 ? 0.5 : 1);
export const goldenChance = (state) => 0.03 + 0.012 * lvl(state, 'gold');
export const meterGain = (state) => 0.012 * (1 + 0.25 * lvl(state, 'meter'));
export const autoPerSecond = (state) => 0.35 * lvl(state, 'auto');

// 0..1 pentatonic note index for the pop sound: climbs with the combo, which is the "reward feeling".
export const PENTATONIC = [0, 2, 4, 7, 9];
export function noteFor(combo) {
  const i = Math.min(combo, 30);
  const octave = Math.floor(i / 5);
  return PENTATONIC[i % 5] + 12 * Math.min(octave, 3);
}

export function fmt(n) {
  if (n < 1000) return String(Math.floor(n));
  const units = ['k', 'M', 'B', 'T'];
  let i = -1;
  while (n >= 1000 && i < units.length - 1) { n /= 1000; i++; }
  return (n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : Math.floor(n)) + units[i];
}

export const newState = () => ({ v: 1, points: 0, total: 0, best: 0, pops: 0, combo: 0, rush: 0, meter: 0, up: {} });
