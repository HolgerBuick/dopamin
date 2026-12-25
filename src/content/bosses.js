import { laser, mine, snake, meteor } from './hazards.js';

// Bosses appear every few minutes (TUNE.bossFirst / bossEvery). They fire patterns in turn; you hurt them by
// dashing into them (1 damage) or ramming them in overdrive (2). Text: bosses.<id> in i18n.js.
// hp grows with every boss of the run (see spawnBoss in game.js).
export const BOSSES = [
  { id: 'warden', color: '200,70,255', hp: 6, patterns: ['ring', 'aimed', 'ring', 'aimed'] },
  { id: 'spinner', color: '255,70,160', hp: 7, patterns: ['spiral', 'ring', 'aimed', 'spiral'] },
  { id: 'hydra', color: '255,130,40', hp: 8, patterns: ['aimed', 'lasers', 'ring', 'spiral'] },
  { id: 'weaver', color: '60,230,255', hp: 9, patterns: ['seekers', 'curtain', 'aimed', 'seekers', 'curtain', 'spiral'] },
  { id: 'prism', color: '255,235,110', hp: 10, patterns: ['sweep', 'swarm', 'aimed', 'sweep', 'ring', 'swarm'] },
  { id: 'queen', color: '150,255,90', hp: 11, patterns: ['brood', 'serpent', 'aimed', 'brood', 'ring', 'serpent'] },
  { id: 'tempest', color: '190,215,255', hp: 12, patterns: ['charge', 'rain', 'aimed', 'charge', 'spiral', 'rain'] },
  { id: 'eclipse', color: '180,140,255', hp: 13, patterns: ['blink', 'bloom', 'aimed', 'blink', 'seekers', 'bloom'] },
];

const TAU = Math.PI * 2;

// api.bullet(x, y, angle, speed), api.add(hazard), api.later(seconds, fn)
export const PATTERNS = {
  // a ring of bullets with a gap to slip through
  ring(run, b, rng, api) {
    const n = 16, gap = rng.int(0, n - 1), off = rng() * TAU;
    for (let i = 0; i < n; i++) if (i !== gap && i !== (gap + 1) % n) api.bullet(b.x, b.y, off + (i * TAU) / n, 150 * run.speedF);
  },
  // three quick fans of three bullets at the player
  aimed(run, b, rng, api) {
    for (let k = 0; k < 3; k++) api.later(k * 0.28, () => {
      const p = run.player, a = Math.atan2(p.y - b.y, p.x - b.x);
      for (const s of [-0.22, 0, 0.22]) api.bullet(b.x, b.y, a + s, 230 * run.speedF);
    });
  },
  // two arms turning around the boss
  spiral(run, b, rng, api) {
    const dir = rng() < 0.5 ? 1 : -1, start = rng() * TAU;
    for (let k = 0; k < 22; k++) api.later(k * 0.09, () => {
      const a = start + dir * k * 0.42;
      api.bullet(b.x, b.y, a, 165 * run.speedF);
      api.bullet(b.x, b.y, a + Math.PI, 165 * run.speedF);
    });
  },
  // five slow bullets that curve after the player for a moment, then fly straight on
  seekers(run, b, rng, api) {
    const a0 = Math.atan2(run.player.y - b.y, run.player.x - b.x);
    for (let i = 0; i < 5; i++) api.bullet(b.x, b.y, a0 + (i - 2) * 0.7, 125 * run.speedF, { type: 'seeker', r: 9, steer: 2.4, life: 1.7 });
  },
  // two falling walls of bullets, each with a gap somewhere else
  curtain(run, b, rng, api) {
    const n = Math.ceil(run.W / 34) + 1;
    for (let k = 0; k < 2; k++) api.later(k * 0.9, () => {
      const gap = rng.int(1, n - 4);
      for (let i = 0; i < n; i++) if (i < gap || i > gap + 2) api.bullet(i * 34, b.y + 20, Math.PI / 2, 120 * run.speedF);
    });
  },
  // two beams from the boss that show where they start, then sweep round like a lighthouse (game.js turns them)
  sweep(run, b, rng, api) {
    const a = Math.atan2(run.player.y - b.y, run.player.x - b.x) + rng.pick([1, -1]) * rng.range(0.9, 1.4);
    const rot = rng.pick([1, -1]) * 1.05 * Math.min(1.3, run.speedF);
    for (const off of [0, Math.PI]) {
      const h = { kind: 'laser', type: 'laser', t: 0, warn: 0.9, on: 2.2, w: 14, pivot: b, a: a + off, rot, len: run.W + run.H };
      h.x1 = b.x; h.y1 = b.y; h.x2 = b.x + Math.cos(h.a) * h.len; h.y2 = b.y + Math.sin(h.a) * h.len;
      api.add(h);
    }
  },
  // a ring of slow seekers that home in for a while
  swarm(run, b, rng, api) {
    const off = rng() * TAU;
    for (let i = 0; i < 8; i++) api.bullet(b.x, b.y, off + (i * TAU) / 8, 110 * run.speedF, { type: 'seeker', r: 8, steer: 1.7, life: 2.2 });
  },
  // four mines around the player, not too close (they go when the boss is beaten)
  brood(run, b, rng, api) {
    const p = run.player, a0 = rng() * TAU;
    for (let i = 0; i < 4; i++) {
      const a = a0 + (i * TAU) / 4, R = rng.range(115, 160);
      const x = Math.min(run.W - 30, Math.max(30, p.x + Math.cos(a) * R)), y = Math.min(run.H - 30, Math.max(120, p.y + Math.sin(a) * R));
      api.add({ ...mine(run, rng), x, y, type: 'mine', fromBoss: true });
    }
  },
  // a snake crawls out of the boss towards the player
  serpent(run, b, rng, api) {
    const angle = Math.atan2(run.player.y - b.y, run.player.x - b.x);
    const made = snake(run, rng, { x: b.x, y: b.y, angle }).map((h) => ({ ...h, type: 'snake', fromBoss: true }));
      for (const h of made) { h.group = made; api.add(h); }
  },
  // the boss marks where the player is, waits a moment and then rams that spot (updateBoss in game.js moves it)
  charge(run, b) {
    const p = run.player;
    b.charge = { sx: b.x, sy: b.y, tx: Math.min(run.W - 40, Math.max(40, p.x)), ty: Math.min(run.H - 60, Math.max(130, p.y)), t: 0, warn: 0.8 };
  },
  // meteors fall in a row around the player
  rain(run, b, rng, api) {
    const x0 = run.player.x;
    for (let i = 0; i < 5; i++) api.later(i * 0.22, () => {
      const x = Math.min(run.W - 20, Math.max(20, x0 + (i - 2) * 62 + rng.range(-10, 10)));
      api.add({ ...meteor(run, rng, x), type: 'meteor', fromBoss: true });
    });
  },
  // the boss fades out, shows where it will appear (never right next to the player), then appears there with a
  // burst of bullets and stays a moment – the best chance to dash into it (updateBoss in game.js moves it)
  blink(run, b, rng) {
    const p = run.player;
    let tx = b.x, ty = b.y;
    for (let i = 0; i < 12; i++) {
      tx = rng.range(60, run.W - 60); ty = rng.range(140, run.H * 0.7);
      if (Math.hypot(tx - p.x, ty - p.y) > 170) break;
    }
    b.blink = { sx: b.x, sy: b.y, tx, ty, t: 0, warn: 0.75, stay: 1.5, off: rng() * TAU };
  },
  // three rings, each turned half a step, so the gaps move: a flower opening
  bloom(run, b, rng, api) {
    const n = 11, off = rng() * TAU;
    for (let k = 0; k < 3; k++) api.later(k * 0.4, () => {
      for (let i = 0; i < n; i++) api.bullet(b.x, b.y, off + ((i + k * 0.5) * TAU) / n, 125 * run.speedF);
    });
  },
  lasers(run, b, rng, api) {
    for (let k = 0; k < 3; k++) api.later(k * 0.6, () => api.add({ ...laser(run, rng), type: 'laser' }));
  },
};
