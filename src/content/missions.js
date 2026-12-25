import { makeRng } from '../rng.js';
import { daySeed } from '../util.js';

// Daily missions: every day three (easy, medium, hard), the same on every device. Each is about one run.
// `stat(run)` reads the run; `tiers` are the targets for easy/medium/hard (null = not offered at that tier).
// Text: missions.<id> in i18n.js with {n} for the target.
export const MISSIONS = [
  { id: 'near', stat: (r) => r.near, tiers: [8, 15, 25] },
  { id: 'combo', stat: (r) => r.maxCombo, tiers: [20, 40, 80] },
  { id: 'level', stat: (r) => r.level, tiers: [5, 8, 12] },
  { id: 'time', stat: (r) => Math.floor(r.t - (r.t0 || 0)), // from where the run started (blitz, journey)
    tiers: [45, 90, 150] },
  { id: 'smash', stat: (r) => r.smashed, tiers: [5, 12, 25] },
  { id: 'gold', stat: (r) => r.goldGot, tiers: [3, 6, 10] },
  { id: 'od', stat: (r) => r.odCount, tiers: [2, 3, 5] },
  { id: 'dash', stat: (r) => r.dashNear, tiers: [3, 6, 10] },
  { id: 'boss', stat: (r) => r.bossKills, tiers: [null, 1, 2] },
  { id: 'score', stat: (r) => r.score, tiers: [8000, 25000, 60000] },
  { id: 'power', stat: (r) => r.powerGot, tiers: [2, 4, 7] },
  { id: 'zone', stat: (r) => r.zone - (r.zone0 || 0) + 1, tiers: [null, 2, 3] },
  { id: 'bounty', stat: (r) => r.bounties, tiers: [1, 2, 4] },
  { id: 'blitz', stat: (r) => (r.mode === 'blitz' ? r.score : 0), tiers: [15000, 40000, 90000] },
  { id: 'stars', stat: (r) => r.stars || 0, tiers: [1, 2, 3] },
];
export const MISSION_BY_ID = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));
export const REWARDS = [20, 40, 80];

// Once a day a mission that is not done yet can be swapped for another one of the same tier.
export function swapMission(list, i, rnd = Math.random) {
  const old = list[i];
  const pool = MISSIONS.filter((m) => m.tiers[old.tier] != null && !list.some((o) => o.id === m.id));
  const m = pool[Math.floor(rnd() * pool.length)];
  return list.map((o, k) => (k === i ? { id: m.id, tier: old.tier, target: m.tiers[old.tier], reward: old.reward, done: false } : o));
}

export function dailyMissions(day) {
  const rng = makeRng(daySeed('missions|' + day)), out = [];
  for (let tier = 0; tier < 3; tier++) {
    const pool = MISSIONS.filter((m) => m.tiers[tier] != null && !out.some((o) => o.id === m.id));
    const m = rng.pick(pool);
    out.push({ id: m.id, tier, target: m.tiers[tier], reward: REWARDS[tier], done: false });
  }
  return out;
}
