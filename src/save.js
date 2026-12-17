// Progress between runs, kept in the browser (localStorage). Add new fields to newSave(); loadSave()
// fills them in for old saves, so old progress keeps working.
const KEY = 'dopamin.v2';

export const newSave = () => ({
  v: 2, crystals: 0, meta: {}, runs: 0,
  best: { score: 0, combo: 0, time: 0, level: 0 },
  sound: true, music: true, vibrate: true,
  playerId: '', name: '', daily: { day: '', best: 0 }, duels: { won: 0, played: 0 },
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
  return { ...base, ...s, best: { ...base.best, ...s.best }, meta: { ...s.meta }, daily: { ...base.daily, ...s.daily }, duels: { ...base.duels, ...s.duels } };
}

export function writeSave(s, store = globalThis.localStorage) {
  try { store?.setItem(KEY, JSON.stringify(s)); } catch {}
}
