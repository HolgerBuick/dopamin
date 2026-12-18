// Progress between runs, kept in the browser (localStorage). Add new fields to newSave(); loadSave()
// fills them in for old saves, so old progress keeps working.
const KEY = 'dopamin.v2';

export const newSave = () => ({
  v: 2, crystals: 0, meta: {}, runs: 0,
  best: { score: 0, combo: 0, time: 0, level: 0, bosses: 0, pace: [], zone: 0 }, // pace: score every 2 s of the record run
  sound: true, music: true, vibrate: true,
  daily: { day: '', best: 0, ghost: null },   // ghost: { track, pace } of today's best daily run
  missions: { day: '', list: [] },        // today's missions (content/missions.js) and which are done
  streak: { last: '', n: 0 },             // daily reward: last day collected, days in a row
  skin: 'classic', skins: ['classic'],
  trail: 'glow', trails: ['glow'],
  chest: 0,                               // crystals towards the next chest (content/chest.js)
  stats: { near: 0, sparks: 0, gold: 0, smashed: 0, bosses: 0, dashNear: 0, od: 0, time: 0, missions: 0, legend: 0, mutantBest: 0, chests: 0, ghosts: 0, powerups: 0, shares: 0 },
  ach: [],                                // ids of unlocked achievements (content/achievements.js)
  mutators: [],                           // mutators chosen for the next runs (content/mutators.js)
  calm: false,                            // fewer flashes and less shaking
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
  // fields of the removed online version (name, playerId, duels) are dropped
  const { name, playerId, duels, ...rest } = s;
  return {
    ...base, ...rest,
    best: { ...base.best, ...s.best }, meta: { ...s.meta }, daily: { ...base.daily, ...s.daily },
    missions: { ...base.missions, ...s.missions }, streak: { ...base.streak, ...s.streak },
    skins: Array.isArray(s.skins) && s.skins.length ? s.skins : base.skins,
    trails: Array.isArray(s.trails) && s.trails.length ? s.trails : base.trails,
    stats: { ...base.stats, ...s.stats }, ach: Array.isArray(s.ach) ? s.ach : [], mutators: Array.isArray(s.mutators) ? s.mutators : [],
  };
}

export function writeSave(s, store = globalThis.localStorage) {
  try { store?.setItem(KEY, JSON.stringify(s)); } catch {}
}
