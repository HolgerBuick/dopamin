// Small seeded random generator (mulberry32): runs can be replayed in tests with the same seed.
export function makeRng(seed = Date.now()) {
  let a = seed >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (lo, hi) => lo + r() * (hi - lo);
  r.int = (lo, hi) => Math.floor(lo + r() * (hi - lo + 1));
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.weighted = (items, weight) => {
    let sum = 0;
    for (const it of items) sum += weight(it);
    let x = r() * sum;
    for (const it of items) { x -= weight(it); if (x <= 0) return it; }
    return items[items.length - 1];
  };
  return r;
}
