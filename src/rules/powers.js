// The powers (perks) taken on level-ups, and the numbers of a run they change.
import { BASE } from '../config.js';
import { PERKS, PERK_BY_ID, RARITY_WEIGHT } from '../content/perks.js';
import { MUTATOR_BY_ID } from '../content/mutators.js';
import { META } from '../content/meta.js';
import { burst, ring as fxRing } from '../fx.js';

// run.mods = BASE changed by meta upgrades, then by the perks taken this run.
export function recompute(run) {
  const m = { ...BASE };
  for (const u of META) { const l = Math.min(run.meta[u.id] || 0, u.max); if (l > 0) u.mod(m, l); }
  for (const id of run.mutators) MUTATOR_BY_ID[id].mod(m);
  for (const [id, n] of Object.entries(run.perks)) for (let i = 0; i < n; i++) PERK_BY_ID[id].mod(m);
  run.mods = m;
}

// 'no magnet' and 'no dash' leave nothing for the powers that build on them
export const usable = (run, p) => !(p.id === 'magnet' && run.mods.magnet === 0) && !(p.id === 'dash' && run.mods.noDash);

// Three different perks for a level-up; rarer ones get likelier with the meta upgrade 'luck'.
export function rollChoices(run, n = 3) {
  const luck = run.meta.luck || 0;
  const w = { common: RARITY_WEIGHT.common, rare: RARITY_WEIGHT.rare + luck * 3, epic: RARITY_WEIGHT.epic + luck * 3 };
  const open = (p) => (run.perks[p.id] || 0) < p.max && usable(run, p);
  const pool = PERKS.filter((p) => open(p) && p.rarity !== 'legendary');
  // a legendary perk whose two parts are taken is always offered
  const out = PERKS.filter((p) => p.rarity === 'legendary' && open(p) && p.needs.every((id) => run.perks[id])).slice(0, 1).map((p) => p.id);
  while (out.length < n && pool.length) {
    const p = run.rng.weighted(pool, (x) => w[x.rarity]);
    out.push(p.id);
    pool.splice(pool.indexOf(p), 1);
  }
  return out;
}

export function pickPerk(run, id) {
  const def = PERK_BY_ID[id];
  if (!def || (run.perks[id] || 0) >= def.max || run.pendingLevels <= 0) return false;
  run.perks[id] = (run.perks[id] || 0) + 1;
  if (def.rarity === 'legendary') run.legendTaken++;
  if (run.startPicks > 0) run.startPicks--; // the free start power first,
  else if (run.bossPerks > 0) run.bossPerks--; // then a boss rush reward
  recompute(run);
  def.gain?.(run);
  run.pendingLevels--;
  const p = run.player;
  p.inv = Math.max(p.inv, 1);
  fxRing(run.fx, p.x, p.y, '255,210,63', 120, 0.6, 8);
  burst(run.fx, p.x, p.y, '255,210,63', 30, 320, 3);
  return true;
}

export function reroll(run) {
  if (run.rerolls <= 0) return null;
  run.rerolls--;
  return rollChoices(run);
}
