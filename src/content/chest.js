import { SKINS } from './skins.js';
import { TRAILS } from './trails.js';
import { DEATHS } from './deaths.js';

// The chest: the crystals earned in runs also fill it; when it holds CHEST_GOAL it can be opened for a surprise.
// Usually crystals (sometimes a jackpot), sometimes a skin or trail the player does not own yet.
export const CHEST_GOAL = 120;

// rng() gives 0..1 (Math.random in the game, a fixed one in tests). Changes the save; returns the reward.
export function openChest(save, rng = Math.random) {
  if (save.chest < CHEST_GOAL) return null;
  save.chest -= CHEST_GOAL;
  save.stats.chests++;
  // level rewards (no price) never come from a chest
  const looks = [...SKINS.filter((s) => s.cost != null && !save.skins.includes(s.id)).map((s) => ({ type: 'skin', id: s.id })),
    ...TRAILS.filter((t) => t.cost != null && !save.trails.includes(t.id)).map((t) => ({ type: 'trail', id: t.id })),
    ...DEATHS.filter((d) => d.cost != null && !save.deaths.includes(d.id)).map((d) => ({ type: 'death', id: d.id }))];
  const r = rng();
  let reward;
  if (r < 0.22 && looks.length) {
    reward = looks[Math.floor(rng() * looks.length)];
    save[reward.type + 's'].push(reward.id);
  } else {
    const n = r > 0.93 ? 400 : 40 + Math.round(rng() * 12) * 10; // 40…160, or the jackpot
    reward = { type: 'crystals', n, jackpot: n === 400 };
    save.crystals += n;
  }
  return reward;
}
