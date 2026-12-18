import { daySeed } from '../util.js';
import { CHEST_GOAL } from './chest.js';

// The journey: stages in chapters, each with one goal measured during the run (`metric`) and three targets
// (`goals`): reaching each one is a star, reaching the third ends the stage at once. A stage always has the same
// world (seed), may allow only some hazards (`only`), start later in the pace (`t0`, seconds: more and faster
// hazards), bring bosses (`bossAt`, `bossEvery`), mutators, powers taken from the start (`perks`) and no events
// (`events: false`), a time limit in seconds (`limit`: the run ends then, the stars so far count) and bounties
// every few seconds (`bountyEvery`). The targets were checked with tools/bot.js (a test makes sure the bot gets a star).
// A chapter opens with enough stars (`need`). Text: journey.chapters.<id>, journey.goal.<metric> with {n}.
export const METRICS = {
  time: (r) => r.t - (r.t0 || 0), score: (r) => r.score, sparks: (r) => r.sparksGot, gold: (r) => r.goldGot,
  near: (r) => r.near, combo: (r) => r.maxCombo, smash: (r) => r.smashed, dash: (r) => r.dashNear, od: (r) => r.odCount,
  boss: (r) => r.bossKills, power: (r) => r.powerGot, bounty: (r) => r.bounties,
};
export const METRIC_ICON = { time: '⏱️', score: '🎯', sparks: '✨', gold: '🌟', near: '😬', combo: '⛓️', smash: '💥', dash: '💨', od: '⚡', boss: '👾', power: '🔋', bounty: '💰' };

const S = (metric, goals, extra = {}) => ({ metric, goals, ...extra });
export const CHAPTERS = [
  { id: 'neon', need: 0, zone: 0, t0: 0, stages: [
    S('time', [15, 25, 40], { only: ['drifter'], events: false }),
    S('sparks', [25, 45, 70]),
    S('near', [4, 8, 14], { only: ['drifter'], events: false }),
    S('score', [1500, 3000, 5000]),
    S('gold', [3, 6, 10]),
    S('combo', [15, 30, 50]),
    S('time', [20, 30, 45], { mutators: ['horde'] }),
    S('smash', [4, 10, 18]),
    S('dash', [2, 4, 7]),
    S('score', [3000, 6000, 10000], { bossAt: 8 }),
  ] },
  { id: 'inferno', need: 15, zone: 1, t0: 40, stages: [
    S('time', [20, 35, 50], { only: ['chaser', 'drifter'] }),
    S('near', [6, 12, 20], { only: ['laser', 'ring'], events: false }),
    S('score', [4000, 8000, 13000], { mutators: ['turbo'] }),
    S('gold', [5, 10, 16], { mutators: ['nomagnet'] }),
    S('smash', [8, 16, 28]),
    S('time', [20, 35, 50], { mutators: ['dark'] }),
    S('combo', [30, 60, 100]),
    S('dash', [2, 5, 8], { only: ['bouncer', 'drifter'] }),
    S('od', [1, 2, 4]),
    S('boss', [1, 2, 3], { bossAt: 6, bossEvery: 8, t0: 60, events: false }),
  ] },
  { id: 'abyss', need: 40, zone: 2, t0: 80, stages: [
    S('time', [25, 40, 60], { only: ['mine'] }),
    S('near', [20, 40, 70], { only: ['snake', 'orbiter'] }),
    S('score', [6000, 12000, 20000], { mutators: ['glass'] }),
    S('time', [15, 25, 40], { only: ['laser', 'ring'], mutators: ['turbo'] }),
    S('gold', [6, 12, 18], { mutators: ['horde'] }),
    S('combo', [50, 100, 180], { mutators: ['giants'] }),
    S('smash', [20, 40, 70]),
    S('dash', [4, 8, 13], { mutators: ['dark'] }),
    S('time', [30, 50, 75], { mutators: ['horde', 'turbo'] }),
    S('boss', [1, 2, 3], { bossAt: 5, bossEvery: 6, t0: 120, events: false }),
  ] },
  { id: 'toxic', need: 70, zone: 3, t0: 100, stages: [
    S('time', [30, 55, 85], { only: ['snake', 'orbiter'] }),
    S('power', [3, 5, 7], { perks: ['lucky', 'lucky'] }),
    S('smash', [30, 60, 110], { perks: ['orbit'] }),
    S('near', [25, 50, 90], { mutators: ['giants'] }),
    S('score', [25000, 60000, 120000], { perks: ['slowfield'] }),
    S('gold', [8, 15, 25], { mutators: ['nomagnet', 'turbo'] }),
    S('combo', [80, 160, 280], { only: ['mine', 'drifter'] }),
    S('od', [3, 6, 10], { perks: ['adren', 'adren'] }),
    S('time', [30, 55, 85], { mutators: ['dark', 'horde'] }),
    S('boss', [1, 2, 3], { bossAt: 5, bossEvery: 6, t0: 140, mutators: ['giants'], events: false }),
  ] },
  { id: 'void', need: 105, zone: 4, t0: 130, stages: [
    S('time', [15, 30, 50], { mutators: ['glass'] }),
    S('near', [30, 60, 100], { only: ['bouncer', 'orbiter', 'snake'] }),
    S('score', [30000, 80000, 150000], { mutators: ['turbo', 'horde'] }),
    S('power', [3, 5, 8], { perks: ['lucky', 'lucky'], mutators: ['dark'] }),
    S('smash', [30, 70, 120], { perks: ['orbit', 'shield'] }),
    S('dash', [4, 7, 11], { mutators: ['giants'] }),
    S('gold', [10, 18, 26], { mutators: ['nomagnet'] }),
    S('combo', [40, 90, 160], { mutators: ['glass'] }),
    S('time', [35, 60, 95], { mutators: ['turbo', 'horde', 'dark'] }),
    S('boss', [2, 3, 5], { bossAt: 4, bossEvery: 5, t0: 180, events: false }),
  ] },
  { id: 'storm', need: 140, zone: 5, t0: 110, stages: [
    S('score', [15000, 35000, 60000], { limit: 60 }),
    S('bounty', [3, 6, 8], { bountyEvery: 9, limit: 90 }),
    S('boss', [1, 2, 3], { bossAt: 1, bossEvery: 4, events: false }),
    S('gold', [6, 10, 15], { limit: 60, mutators: ['fleeting'] }),
    S('near', [20, 40, 70], { mutators: ['mirror'] }),
    S('smash', [30, 55, 85], { limit: 75, perks: ['orbit'] }),
    S('bounty', [4, 8, 12], { bountyEvery: 7, mutators: ['turbo'] }),
    S('time', [15, 30, 50], { only: ['laser', 'bouncer', 'chaser'], mutators: ['glass'] }),
    S('combo', [80, 160, 260], { limit: 90, mutators: ['dark', 'fleeting'] }),
    S('boss', [2, 3, 5], { bossAt: 1, bossEvery: 3, t0: 200, events: false, mutators: ['giants'] }),
  ] },
];
export const STAGE_STAR_REWARD = 15; // crystals per new star, times the chapter's number

// every stage with its place: id 'c-s' (1-based), chapter index, stage index; zone/t0 from the chapter if not set
export const STAGES = CHAPTERS.flatMap((c, ci) => c.stages.map((s, si) => ({
  ...s, id: `${ci + 1}-${si + 1}`, chapter: ci, index: si, zone: s.zone ?? c.zone, t0: s.t0 ?? c.t0, seed: daySeed('stage|' + ci + '|' + si),
})));
export const STAGE_BY_ID = Object.fromEntries(STAGES.map((s) => [s.id, s]));
export const MAX_STARS = STAGES.length * 3;

export const metricOf = (stage, run) => METRICS[stage.metric](run);
export const starsOf = (stage, run) => stage.goals.filter((g) => metricOf(stage, run) >= g).length;
export const totalStars = (save) => Object.values(save.journey.stars).reduce((a, n) => a + n, 0);
export const chapterOpen = (save, ci) => totalStars(save) >= CHAPTERS[ci].need;
// a stage is open when its chapter is open and the stage before it has a star
export function stageOpen(save, stage) {
  if (!chapterOpen(save, stage.chapter)) return false;
  if (stage.index === 0) return true;
  return (save.journey.stars[`${stage.chapter + 1}-${stage.index}`] || 0) > 0;
}
export const nextStage = (stage) => STAGES[STAGES.indexOf(stage) + 1] || null;
// all stages of the chapter have at least one star
export const chapterDone = (save, ci) => CHAPTERS[ci].stages.every((_, si) => (save.journey.stars[`${ci + 1}-${si + 1}`] || 0) > 0);

// After a stage: stores the stars, pays new ones and a full chest for a chapter finished the first time.
// Returns { stars, fresh (new stars), crystals, chest (bool) }.
export function recordStage(save, stage, stars) {
  const before = save.journey.stars[stage.id] || 0, fresh = Math.max(0, stars - before);
  const crystals = fresh * STAGE_STAR_REWARD * (stage.chapter + 1);
  if (fresh) save.journey.stars[stage.id] = stars;
  save.crystals += crystals;
  let chest = false;
  if (chapterDone(save, stage.chapter) && !save.journey.chapters.includes(stage.chapter)) {
    save.journey.chapters.push(stage.chapter);
    save.chest += CHEST_GOAL;
    chest = true;
  }
  return { stars, fresh, crystals, chest };
}
