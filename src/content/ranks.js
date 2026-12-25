import { CHEST_GOAL } from './chest.js';

// The player level across all runs: every run gives XP (runXp), every level a reward – crystals, every fifth
// level a chest, and at some levels a look you cannot buy (`level` in skins.js / trails.js).
// Ranks are names for level bands. Text: ranks.<id> in i18n.js.
export const RANKS = [
  { id: 'rookie', from: 1, icon: '🐣' }, { id: 'bronze', from: 5, icon: '🥉' }, { id: 'silver', from: 10, icon: '🥈' },
  { id: 'gold', from: 15, icon: '🥇' }, { id: 'platinum', from: 20, icon: '💠' }, { id: 'diamond', from: 30, icon: '💎' },
  { id: 'legend', from: 40, icon: '👑' },
];
export const rankOf = (level) => RANKS.filter((r) => level >= r.from).pop();

// the boss rush opens at this player level
export const RUSH_LEVEL = 3;

// XP needed to go from `level` to the next one
export const levelXp = (level) => Math.round(220 + 110 * (level - 1) + 6 * (level - 1) ** 2);

// what a finished run is worth (r = run.result)
// (points count by their logarithm like the crystals: about 150 XP for a minute, 600 for a strong four minutes)
export const runXp = (r) => Math.round(20 * Math.log2(1 + Math.max(0, r.score) / 2000) + r.time + r.near + r.bossKills * 40 + Math.max(0, (r.zones ?? r.zone ?? 1) - 1) * 25);

// Looks you get at certain levels (they are also in SKINS / TRAILS with `level` and no price).
export const LEVEL_ITEMS = { 5: { type: 'trail', id: 'flame' }, 10: { type: 'skin', id: 'nova' }, 15: { type: 'death', id: 'supernova' }, 20: { type: 'skin', id: 'plasma' }, 30: { type: 'skin', id: 'legend' } };

export function rewardFor(level) {
  const item = LEVEL_ITEMS[level] || null;
  return { level, crystals: Math.min(120, 15 + 5 * level), item, chest: !item && level % 5 === 0 };
}

// Adds XP to the save, pays every level reached. Returns { from: { level, xp }, ups: [reward, …] }.
export function addXp(save, xp) {
  const from = { level: save.plevel, xp: save.pxp };
  const ups = [];
  save.pxp += Math.max(0, Math.round(xp));
  while (save.pxp >= levelXp(save.plevel)) {
    save.pxp -= levelXp(save.plevel);
    save.plevel++;
    const rw = rewardFor(save.plevel);
    save.crystals += rw.crystals;
    if (rw.chest) save.chest += CHEST_GOAL;
    if (rw.item) {
      const list = save[rw.item.type + 's']; // skins, trails, deaths
      if (!list.includes(rw.item.id)) list.push(rw.item.id);
    }
    ups.push(rw);
  }
  return { from, ups };
}
