export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function fmt(n) {
  n = Math.floor(n);
  if (n < 10000) return String(n);
  const units = ['k', 'M', 'B', 'T'];
  let i = -1;
  while (n >= 1000 && i < units.length - 1) { n /= 1000; i++; }
  return (n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : Math.floor(n)) + units[i];
}

export const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
