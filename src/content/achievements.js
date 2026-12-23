// Lifetime goals. `stat(save)` reads the save (totals in save.stats, records in save.best); reaching `goal`
// unlocks the achievement once and pays `reward` crystals. Text: ach.<id> = [name, description with {n}].
import { PERKS } from './perks.js';
import { totalStars, MAX_STARS } from './journey.js';
import { LEXICON } from './lexicon.js';

const NORMAL_PERKS = PERKS.filter((p) => p.rarity !== 'legendary').map((p) => p.id);

export const ACHIEVEMENTS = [
  { id: 'first', icon: '🎮', stat: (s) => s.runs, goal: 1, reward: 10 },
  { id: 'runs25', icon: '🔁', stat: (s) => s.runs, goal: 25, reward: 50 },
  { id: 'runs100', icon: '♾️', stat: (s) => s.runs, goal: 100, reward: 200 },
  { id: 'near100', icon: '😬', stat: (s) => s.stats.near, goal: 100, reward: 40 },
  { id: 'near1000', icon: '😱', stat: (s) => s.stats.near, goal: 1000, reward: 150 },
  { id: 'sparks1000', icon: '✨', stat: (s) => s.stats.sparks, goal: 1000, reward: 50 },
  { id: 'gold100', icon: '🌟', stat: (s) => s.stats.gold, goal: 100, reward: 60 },
  { id: 'smash100', icon: '💥', stat: (s) => s.stats.smashed, goal: 100, reward: 60 },
  { id: 'dash50', icon: '💨', stat: (s) => s.stats.dashNear, goal: 50, reward: 60 },
  { id: 'boss1', icon: '👾', stat: (s) => s.stats.bosses, goal: 1, reward: 50 },
  { id: 'boss10', icon: '👑', stat: (s) => s.stats.bosses, goal: 10, reward: 200 },
  { id: 'combo100', icon: '⛓️', stat: (s) => s.best.combo, goal: 100, reward: 100 },
  { id: 'level15', icon: '📈', stat: (s) => s.best.level, goal: 15, reward: 100 },
  { id: 'time180', icon: '⏱️', stat: (s) => Math.floor(s.best.time), goal: 180, reward: 100 },
  { id: 'score10k', icon: '🎯', stat: (s) => s.best.score, goal: 10000, reward: 60 },
  { id: 'score50k', icon: '🚀', stat: (s) => s.best.score, goal: 50000, reward: 200 },
  { id: 'legend', icon: '🌈', stat: (s) => s.stats.legend, goal: 1, reward: 80 },
  { id: 'missions10', icon: '✅', stat: (s) => s.stats.missions, goal: 10, reward: 80 },
  { id: 'streak7', icon: '🔥', stat: (s) => s.streak.n, goal: 7, reward: 100 },
  { id: 'skins3', icon: '🎨', stat: (s) => s.skins.length, goal: 3, reward: 50 },
  { id: 'mutant', icon: '🧪', stat: (s) => s.stats.mutantBest, goal: 3, reward: 120 },
  { id: 'chest5', icon: '🎁', stat: (s) => s.stats.chests, goal: 5, reward: 80 },
  { id: 'trails3', icon: '☄️', stat: (s) => s.trails.length, goal: 3, reward: 60 },
  { id: 'ghost', icon: '👻', stat: (s) => s.stats.ghosts, goal: 1, reward: 50 },
  { id: 'zone3', icon: '🌋', stat: (s) => s.best.zone, goal: 3, reward: 60 },
  { id: 'zone5', icon: '🌌', stat: (s) => s.best.zone, goal: 5, reward: 150 },
  { id: 'power50', icon: '🔋', stat: (s) => s.stats.powerups, goal: 50, reward: 80 },
  { id: 'share1', icon: '📤', stat: (s) => s.stats.shares, goal: 1, reward: 30 },
  { id: 'rank10', icon: '🥈', stat: (s) => s.plevel, goal: 10, reward: 100 },
  { id: 'rank30', icon: '💎', stat: (s) => s.plevel, goal: 30, reward: 300 },
  { id: 'rush3', icon: '⚔️', stat: (s) => s.best.rushBosses, goal: 3, reward: 100 },
  { id: 'rush5', icon: '🔆', stat: (s) => s.best.rushBosses, goal: 5, reward: 250 },
  { id: 'weekly1', icon: '🗓️', stat: (s) => s.stats.weeklies, goal: 1, reward: 80 },
  { id: 'weekly4', icon: '📆', stat: (s) => s.stats.weeklies, goal: 4, reward: 250 },
  { id: 'revive', icon: '🔥', stat: (s) => s.stats.revives, goal: 1, reward: 60 },
  { id: 'blitz25k', icon: '⚡', stat: (s) => s.best.blitz, goal: 25000, reward: 100 },
  { id: 'metAll', icon: '📖', stat: (s) => s.met.length, goal: LEXICON.length, reward: 250 },
  { id: 'overtime1', icon: '⏱️', stat: (s) => s.best.overtime, goal: 1, reward: 100 },
  { id: 'overtime3', icon: '🕰️', stat: (s) => s.best.overtime, goal: 3, reward: 250 },
  { id: 'bounty10', icon: '💰', stat: (s) => s.stats.bounties, goal: 10, reward: 100 },
  { id: 'stars30', icon: '⭐', stat: totalStars, goal: 30, reward: 120 },
  { id: 'starsAll', icon: '🌠', stat: totalStars, goal: MAX_STARS, reward: 600 },
  { id: 'codex', icon: '📖', stat: (s) => NORMAL_PERKS.filter((id) => s.seen.includes(id)).length, goal: NORMAL_PERKS.length, reward: 150 },
  { id: 'ascend1', icon: '🌟', stat: (s) => s.prestige || 0, goal: 1, reward: 300 },
];

// Unlocks what is reached and not yet unlocked; pays the rewards. Returns the new ones.
export function unlockAchievements(save) {
  const fresh = ACHIEVEMENTS.filter((a) => !save.ach.includes(a.id) && a.stat(save) >= a.goal);
  for (const a of fresh) { save.ach.push(a.id); save.crystals += a.reward; }
  return fresh;
}
