// Small helpers used by both the browser game and the server.

// Player names: 2–16 letters, digits, spaces and a few signs; anything else is removed.
export function cleanName(s) {
  const n = String(s ?? '').normalize('NFC').replace(/[^\p{L}\p{N} _.\-!?]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return n.length >= 2 ? n : '';
}

// The daily run: one world per UTC day, the same for everybody.
export const dayKey = (date = new Date()) => date.toISOString().slice(0, 10);
export function daySeed(day) {
  let h = 2166136261;
  for (const c of 'dopamin|' + day) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

// What a player can send to the opponent in a duel (ids of EVENTS in src/content/events.js).
export const ATTACKS = ['swarm', 'lasers', 'rings', 'cage'];
