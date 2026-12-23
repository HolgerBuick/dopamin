// Progress between runs, kept in the browser (localStorage). Add new fields to newSave(); loadSave()
// fills them in for old saves, so old progress keeps working.
import { META, metaCost } from './content/meta.js';

const KEY = 'dopamin.v2';

export const HISTORY = 30; // runs kept in save.history
export const newSave = () => ({
  // unlockSeen: the highest step of the mode unlocks announced (main.js UNLOCKS); prestige: ascents (content/meta.js)
  v: 2, crystals: 0, meta: {}, runs: 0, unlockSeen: 0, prestige: 0, trendAt: 0, // trendAt: run when 'getting better' was last said
  best: { score: 0, combo: 0, time: 0, level: 0, bosses: 0, pace: [], zone: 0, rush: 0, rushBosses: 0, blitz: 0, overtime: 0 }, // pace: score every 2 s of the record run; rush: boss rush record
  sound: true, music: true, vibrate: true,
  daily: { day: '', best: 0, ghost: null },   // ghost: { track, pace } of today's best daily run
  missions: { day: '', list: [] },        // today's missions (content/missions.js) and which are done
  streak: { last: '', n: 0 },             // daily reward: last day collected, days in a row
  skin: 'classic', skins: ['classic'],
  trail: 'glow', trails: ['glow'],
  death: 'classic', deaths: ['classic'],       // how the core bursts at the end (content/deaths.js)
  weekly: { week: '', best: 0, done: false },  // this week's challenge (content/weekly.js)
  chest: 0,                               // crystals towards the next chest (content/chest.js)
  eco: 2,                                 // the economy this save is on (see loadSave)
  plevel: 1, pxp: 0,                      // player level and XP towards the next (content/ranks.js)
  seen: [],                               // perks ever taken (the codex)
  met: [],                                // hazards, bosses and power-ups met (content/lexicon.js)
  sens: 1.35,                             // touch control: how far the figure moves per finger movement
  picks: 'calm',                          // when powers are chosen: 'calm' (⚡ button or a natural break), 'now', 'auto'
  stats: { near: 0, sparks: 0, gold: 0, smashed: 0, bosses: 0, dashNear: 0, od: 0, time: 0, missions: 0, legend: 0, mutantBest: 0, chests: 0, ghosts: 0, powerups: 0, shares: 0, weeklies: 0, revives: 0, bounties: 0 },
  xpBacklog: 0,                           // XP for runs played before player levels existed, paid once at start
  ach: [],                                // ids of unlocked achievements (content/achievements.js)
  mutators: [],                           // mutators chosen for the next runs (content/mutators.js)
  calm: !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches, // fewer flashes when the phone asks for less motion
  journey: { stars: {}, chapters: [] },  // stars per stage id ('1-3'), chapters finished (content/journey.js)
  history: [],                            // the last runs: { s: score, m: mode, t: seconds, d: day } (newest last)
  tutorial: false,                        // the training was played or skipped
  lang: '',                               // '' = the phone's language, else 'de' / 'en'                            // fewer flashes and less shaking
});

export function loadSave(store = globalThis.localStorage) {
  let s = null;
  try { s = JSON.parse(store?.getItem(KEY) || 'null'); } catch {}
  if (!s || s.v !== 2) {
    s = newSave();
    // players of the very first version get a few crystals for their points
    try { const old = JSON.parse(store?.getItem('dopamin.save') || 'null'); if (old?.total) s.crystals = Math.min(300, Math.floor(old.total / 100)); } catch {}
  }
  const base = newSave();
  // Economy 2 (December 2026): before it a long run paid thousands of crystals and dozens of chests. Saves from
  // then keep everything they bought; the crystals left are cut to 2000 and the chests waiting to two.
  if (s.eco !== 2) { s.crystals = Math.min(s.crystals || 0, 2000); s.chest = Math.min(s.chest || 0, 600); }
  // an upgrade with fewer levels than before (the shield, when every run got one shield of its own): the levels
  // over the new maximum are paid back
  const meta = { ...s.meta };
  for (const u of META) for (; (meta[u.id] || 0) > u.max; meta[u.id]--) s.crystals = (s.crystals || 0) + metaCost(u.id, meta[u.id] - 1);
  // fields of the removed online version (name, playerId, duels) are dropped
  const { name, playerId, duels, ...rest } = s;
  return {
    ...base, ...rest,
    best: { ...base.best, ...s.best }, meta, daily: { ...base.daily, ...s.daily },
    missions: { ...base.missions, ...s.missions }, streak: { ...base.streak, ...s.streak },
    skins: Array.isArray(s.skins) && s.skins.length ? s.skins : base.skins,
    trails: Array.isArray(s.trails) && s.trails.length ? s.trails : base.trails,
    deaths: Array.isArray(s.deaths) && s.deaths.length ? s.deaths : base.deaths,
    weekly: { ...base.weekly, ...s.weekly },
    seen: Array.isArray(s.seen) ? s.seen : [],
    met: Array.isArray(s.met) ? s.met : [],
    // players from before player levels get XP for the runs they already played
    xpBacklog: s.plevel == null ? Math.round((s.runs || 0) * 90 + (s.stats?.bosses || 0) * 60) : s.xpBacklog || 0,
    journey: { stars: { ...s.journey?.stars }, chapters: Array.isArray(s.journey?.chapters) ? s.journey.chapters : [] },
    history: Array.isArray(s.history) ? s.history.slice(-HISTORY) : [],
    unlockSeen: s.unlockSeen ?? Math.min(s.runs || 0, 3), // players from before the step-by-step unlocks saw them all
    tutorial: s.tutorial ?? (s.runs || 0) > 0, // players from before the training don't need it
    stats: { ...base.stats, ...s.stats }, ach: Array.isArray(s.ach) ? s.ach : [], mutators: Array.isArray(s.mutators) ? s.mutators : [],
  };
}

export function writeSave(s, store = globalThis.localStorage) {
  try { store?.setItem(KEY, JSON.stringify(s)); } catch {}
}
