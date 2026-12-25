// Progress between runs, kept in the browser (localStorage). Every field is in newSave(); loadSave() takes from a
// stored save only the fields newSave() knows (missing ones come from newSave(), dropped ones disappear), so new
// fields need no conversion and nothing old piles up.
import { META, metaCost } from './content/meta.js';

export const KEY = 'dopamin.v2';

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
  chestDry: 0,                            // chests in a row without a look (the guarantee)
  plevel: 1, pxp: 0,                      // player level and XP towards the next (content/ranks.js)
  seen: [],                               // perks ever taken (the codex)
  met: [],                                // hazards, bosses and power-ups met (content/lexicon.js)
  sens: 1.35,                             // touch control: how far the figure moves per finger movement
  stats: { near: 0, sparks: 0, gold: 0, smashed: 0, bosses: 0, dashNear: 0, od: 0, time: 0, missions: 0, legend: 0, mutantBest: 0, chests: 0, ghosts: 0, powerups: 0, shares: 0, weeklies: 0, revives: 0, bounties: 0 },
  ach: [],                                // ids of unlocked achievements (content/achievements.js)
  achSeen: 0,                             // trophies the player has looked at (a dot on the trophy tab until then)
  mutators: [],                           // mutators chosen for the next runs (content/mutators.js)
  calm: !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches, // fewer flashes when the phone asks for less motion
  journey: { stars: {}, chapters: [] },  // stars per stage id ('1-3'), chapters finished (content/journey.js)
  history: [],                            // the last runs: { s: score, m: mode, t: seconds, d: day } (newest last)
  tutorial: false,                        // the training was played or skipped
  lang: '',                               // '' = the phone's language, else 'de' / 'en'
});

// A save as a code to keep or carry to another phone (settings: back up / restore). Progress lives only in this
// browser, and a browser may clear it (iPhones do after weeks without a visit): the code is the way back.
const CODE = 'DOPAMIN1:';
export function exportSave(s) {
  const bytes = new TextEncoder().encode(JSON.stringify(s));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return CODE + btoa(bin);
}
// the save in a code, read like a stored one (unknown fields dropped, missing ones filled in) – or null
export function importSave(code) {
  try {
    // the code may come with the note it was shared with, and broken over lines
    const text = String(code), at = text.indexOf(CODE);
    if (at < 0) return null;
    // broken over lines, or with more text behind it: take on piece by piece until it reads
    let b64 = '';
    for (const piece of text.slice(at + CODE.length).trim().split(/\s+/)) {
      b64 += piece;
      try {
        const json = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
        const s = JSON.parse(json);
        return s && s.v === 2 ? loadSave({ getItem: () => json }) : null;
      } catch { /* not the whole code yet */ }
    }
    return null;
  } catch { return null; }
}

export function loadSave(store = globalThis.localStorage) {
  let s = null;
  try { s = JSON.parse(store?.getItem(KEY) || 'null'); } catch {}
  const base = newSave();
  if (!s || s.v !== 2) return base;
  const out = {};
  for (const k of Object.keys(base)) {
    const b = base[k], v = s[k];
    // a field of the wrong kind (broken or very old) falls back to the new save's
    out[k] = v == null || Array.isArray(b) !== Array.isArray(v) || typeof b !== typeof v ? b
      : b && typeof b === 'object' && !Array.isArray(b) ? { ...b, ...v } : v;
  }
  for (const k of ['skins', 'trails', 'deaths']) if (!out[k].length) out[k] = base[k];
  out.history = out.history.slice(-HISTORY);
  // an upgrade with fewer levels than before: the levels over the new maximum are paid back
  for (const u of META) for (; (out.meta[u.id] || 0) > u.max; out.meta[u.id]--) out.crystals += metaCost(u.id, out.meta[u.id] - 1);
  return out;
}

export function writeSave(s, store = globalThis.localStorage) {
  try { store?.setItem(KEY, JSON.stringify(s)); } catch {}
}
