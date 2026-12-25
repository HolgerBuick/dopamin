// Score, crystals, XP thresholds, missions and the result of a run.
import { usable } from './powers.js';
import { TUNE } from '../config.js';
import { emit } from './core.js';
import { MISSION_BY_ID } from '../content/missions.js';
import { PERKS } from '../content/perks.js';
import { mutatorBonus } from '../content/mutators.js';
import { ASCENT_BONUS } from '../content/meta.js';

export const MILESTONES = [10, 25, 50, 100, 200];

export const xpFor = (l) => Math.round(TUNE.xpBase + TUNE.xpStep * (l - 1) + 0.8 * (l - 1) ** 2);

export const multiplier = (run) => (1 + Math.min(run.combo, 180) * 0.05) * (run.od > 0 ? 2 : 1) * run.mods.scoreMult * (run.buffs?.double > 0 ? 2 : 1);

// Crystals for a run. Points grow very fast (combo, overdrive and value multiply), so they only count by their
// logarithm: a run of a minute brings about 30, a strong run of four minutes about 100, ten minutes about 250.
// Mutators add their bonus on top.
export const scoreLog = (score) => Math.log2(1 + Math.max(0, score) / 2000);

export const crystalParts = (run) => ({
  score: Math.round(6 * scoreLog(run.score)), time: Math.round((run.t - (run.t0 || 0)) / 6), level: run.level, boss: run.bossKills * 12,
});

export const crystalsFor = (run) => {
  const c = crystalParts(run);
  return Math.round((c.score + c.time + c.level + c.boss) * (1 + mutatorBonus(run.mutators)) * (1 + ASCENT_BONUS * (run.prestige || 0)));
};

export function makeResult(run) {
  return {
    score: run.score, time: run.t - (run.t0 || 0), level: run.level, maxCombo: run.maxCombo, near: run.near, smashed: run.smashed, bossKills: run.bossKills,
    sparks: run.sparksGot, gold: run.goldGot, dashNear: run.dashNear, od: run.odCount, legend: run.legendTaken,
    mutators: run.mutators.length, bonus: mutatorBonus(run.mutators), prestige: run.prestige, crystals: crystalsFor(run), why: crystalParts(run), overtime: Math.ceil(run.overtime), mode: run.mode, revived: run.revived,
    pace: [...run.pace, Math.round(run.score)], track: run.track, zone: run.zone + 1, zones: run.zone - run.zone0 + 1, powerups: run.powerGot,
    stars: run.stars || 0, won: !!run.won, bounties: run.bounties, timeUp: !!run.timeUp, gaveUp: !!run.gaveUp,
    killer: run.won || run.timeUp || run.gaveUp ? null : run.lastHit || null,
  };
}

// Is there still a power to choose? (rollChoices would offer nothing when every power is at its maximum)
export const perksLeft = (run) => PERKS.some((p) => (run.perks[p.id] || 0) < p.max && usable(run, p) && (p.rarity !== 'legendary' || p.needs.every((id) => run.perks[id])));

export function checkMissions(run) {
  for (const m of run.missions) {
    if (!m.done && MISSION_BY_ID[m.id].stat(run) >= m.target) { m.done = true; emit(run, 'mission', { mission: m }); }
  }
}
