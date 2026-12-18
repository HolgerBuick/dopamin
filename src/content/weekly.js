import { MUTATORS, mutatorBonus } from './mutators.js';
import { makeRng } from '../rng.js';
import { daySeed } from '../util.js';

// The weekly challenge: the same for everybody from Monday to Sunday (UTC) – two mutators, the same world
// (seed) and a score to reach. Reaching it once a week pays WEEKLY_REWARD crystals and a full chest.
export const WEEKLY_REWARD = 150;

// ISO week, e.g. '2026-W51' (weeks start on Monday)
export function weekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); // the Thursday of this week decides the year
  const y = d.getUTCFullYear(), w = Math.ceil(((d - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}
const NOT_WEEKLY = ['mirror', 'fleeting'];
export const WEEK = /^\d{4}-W\d{2}$/;

export function weeklyChallenge(week) {
  const seed = daySeed('week|' + week), rng = makeRng(seed);
  // mirror and fleeting stay out: adding them would change the weeks already shared in links (and mirror is too mean)
  const pool = MUTATORS.filter((m) => !NOT_WEEKLY.includes(m.id)), mutators = [];
  for (let i = 0; i < 2; i++) mutators.push(pool.splice(Math.floor(rng() * pool.length), 1)[0].id);
  // harder mutators, lower target
  const target = Math.round(14000 / (1 + mutatorBonus(mutators)) / 500) * 500;
  return { week, seed, mutators, target };
}
