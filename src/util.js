export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function fmt(n) {
  n = Math.floor(n);
  if (n < 10000) return String(n);
  const units = ['k', 'M', 'B', 'T'];
  let i = -1;
  while (n >= 1000 && i < units.length - 1) { n /= 1000; i++; }
  // 40.0k → 40k, 1.20M → 1.2M
  return String(parseFloat(n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : String(Math.floor(n)))) + units[i];
}

export const fmtTime = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);

// The daily run: one world per day (UTC), the same on every device.
export const dayKey = (date = new Date()) => date.toISOString().slice(0, 10);
export function daySeed(day) {
  let h = 2166136261;
  for (const c of 'dopamin|' + day) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
export const prevDay = (day) => dayKey(new Date(Date.parse(day) - 864e5));
