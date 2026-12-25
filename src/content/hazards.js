// Dangers. Builders return plain objects; game.js moves them and checks hits by `kind`:
//   body  – a moving round thing (x, y, vx, vy, r); during overdrive it can be smashed
//   laser – a line that warns for `warn` seconds, then burns for `on` seconds
//   ring  – a shockwave that warns, then grows from (x, y) up to maxR
// `from` is the run time (seconds) from which a hazard appears, `weight` how often.

import { TUNE } from '../config.js';
import { modeOf } from './modes.js';

// The calm start: 0 at the start of a run, 1 after TUNE.openTime seconds (in the modes with `calmStart`; the
// others set their own pace). Hazards come less often and aim at the player less.
export const openRamp = (run) => (modeOf(run).calmStart && !run.demo && run.t < TUNE.openTime ? Math.max(0, run.t) / TUNE.openTime : 1);

export function body(x, y, vx, vy, r, extra = {}) {
  return { kind: 'body', x, y, vx, vy, r, ttl: 20, ...extra };
}

// Enters from a screen edge and flies at the player (chance `aim`) or across the screen.
// The bounty: a golden target that comes in, runs from the player for a few seconds and then leaves. It does no
// harm – touching it catches it (game.js catchBounty) and pays a lot. Now and then a bigger one comes that bursts
// into three small, quick ones when caught (`split`).
export function bounty(run, rng) {
  const split = rng() < 0.25, h = fromEdge(run, rng, { r: split ? 17 : 13, speed: 260, aim: 0 });
  const stay = run.mods.hunter ? 12 : 8;
  return { ...h, bounty: true, split, stay, stay0: stay, ttl: 20, nearDone: true, off: rng() * Math.PI * 2 };
}

export function fromEdge(run, rng, { r, speed, aim = 0.5, edge }) {
  const { W, H, player: p } = run;
  const e = edge ?? rng.int(0, 3);
  let x, y;
  if (e === 0) { x = rng.range(0, W); y = -r - 10; }
  else if (e === 1) { x = W + r + 10; y = rng.range(0, H); }
  else if (e === 2) { x = rng.range(0, W); y = H + r + 10; }
  else { x = -r - 10; y = rng.range(0, H); }
  const aimed = !run.demo && rng() < aim * (0.4 + 0.6 * openRamp(run));
  const tx = aimed ? p.x + rng.range(-40, 40) : rng.range(W * 0.2, W * 0.8);
  const ty = aimed ? p.y + rng.range(-40, 40) : rng.range(H * 0.2, H * 0.8);
  const d = Math.hypot(tx - x, ty - y) || 1;
  return body(x, y, ((tx - x) / d) * speed, ((ty - y) / d) * speed, r);
}

export function laser(run, rng, { dir, offset } = {}) {
  const { W, H, player: p } = run;
  const d = dir ?? rng.pick(['h', 'v', 'd']);
  const base = { kind: 'laser', t: 0, warn: Math.max(0.55, 1.05 - run.t / 300), on: 0.35, w: 16 };
  if (d === 'h') { const y = p.y + (offset ?? rng.range(-50, 50)); return { ...base, x1: -20, y1: y, x2: W + 20, y2: y }; }
  if (d === 'v') { const x = p.x + (offset ?? rng.range(-50, 50)); return { ...base, x1: x, y1: -20, x2: x, y2: H + 20 }; }
  const cx = p.x + rng.range(-50, 50), cy = p.y + rng.range(-50, 50);
  const a = rng.pick([1, -1]) * rng.range(0.5, 1.0), L = W + H;
  return { ...base, x1: cx - Math.cos(a) * L, y1: cy - Math.sin(a) * L, x2: cx + Math.cos(a) * L, y2: cy + Math.sin(a) * L };
}

// The warning shows the full danger zone: get out before the wave reaches you.
export function ring(run, rng, { x, y } = {}) {
  const p = run.player;
  return { kind: 'ring', x: x ?? p.x + rng.range(-60, 60), y: y ?? p.y + rng.range(-60, 60), t: 0, warn: 0.95, R: 0, maxR: rng.range(120, 170), speed: 300, w: 12 };
}

export function orbiter(run, rng) {
  const { W, H } = run, edge = rng.int(0, 3), sp = 75 * run.speedF, R = 48;
  const cx = edge === 1 ? W + R + 20 : edge === 3 ? -R - 20 : rng.range(W * 0.25, W * 0.75);
  const cy = edge === 0 ? -R - 20 : edge === 2 ? H + R + 20 : rng.range(H * 0.3, H * 0.7);
  const tx = rng.range(W * 0.3, W * 0.7), ty = rng.range(H * 0.35, H * 0.65), d = Math.hypot(tx - cx, ty - cy) || 1;
  const w = rng.pick([1, -1]) * 2.4, a = rng() * Math.PI * 2;
  return [0, Math.PI].map((off) => body(cx, cy, 0, 0, 11, { orbit: { cx, cy, vx: ((tx - cx) / d) * sp, vy: ((ty - cy) / d) * sp, R, w, a: a + off }, ttl: 22 }));
}

// A mine appears somewhere away from the player, blinks for `fuse` seconds, then bursts into a shock wave of
// radius `blast` (game.js). Touching it hurts; in overdrive it can be smashed before it goes off.
export function mine(run, rng) {
  const { W, H, player: p } = run;
  let x, y, tries = 0;
  do { x = rng.range(40, W - 40); y = rng.range(130, H - 50); } while (Math.hypot(x - p.x, y - p.y) < 140 && ++tries < 12);
  return body(x, y, 0, 0, 10, { fuse: 2.4, maxFuse: 2.4, blast: 105, entered: true, ttl: 5 });
}

// A snake: segments that follow one line across the screen, wiggling one after another. Without `from` it
// comes in from the left or right edge; with from = { x, y, angle } it starts there (the queen boss).
export function snake(run, rng, from) {
  const { W, H } = run, n = 7, gap = 24, sp = 125 * run.speedF;
  let x0, y0, a;
  if (from) ({ x: x0, y: y0, angle: a } = from);
  else {
    const dir = rng.pick([1, -1]);
    x0 = dir > 0 ? -30 : W + 30; y0 = rng.range(H * 0.25, H * 0.75);
    a = (dir > 0 ? 0 : Math.PI) + dir * rng.range(-0.25, 0.25);
  }
  const ux = Math.cos(a), uy = Math.sin(a), vx = ux * sp, vy = uy * sp;
  return Array.from({ length: n }, (_, i) => body(x0 - ux * i * gap, y0 - uy * i * gap, vx, vy, i ? 9 : 12, {
    snake: { bx: x0 - ux * i * gap, by: y0 - uy * i * gap, vx, vy, px: -uy, py: ux, t: 0, amp: 38, f: 3.6, ph: i * 0.55 }, head: i === 0, ttl: 22,
  }));
}

// A zigzag: one ball that swings from side to side on its way (it moves like a snake of one). Dotted ahead of it
// is where it will go (render.js), so it asks to be read, not only fled.
export function zigzag(run, rng) {
  const h = fromEdge(run, rng, { r: 11, speed: 115 * run.speedF, aim: 0.6 }), d = Math.hypot(h.vx, h.vy) || 1;
  return { ...h, snake: { bx: h.x, by: h.y, vx: h.vx, vy: h.vy, px: -h.vy / d, py: h.vx / d, t: 0, amp: 42, f: 4.2, ph: 0 } };
}

// A meteor: first a dashed line shows where it will fall (for `arm` seconds), then it drops fast from the top.
export function meteor(run, rng, x) {
  return body(x ?? rng.range(30, run.W - 30), -30, 0, 520 * Math.min(1.4, run.speedF), 16, { arm: 0.9, ttl: 6 });
}

// A wall: a row of blocks with one gap that slides across the screen (from the top or from a side).
export function wall(run, rng) {
  const sp = 105 * Math.min(1.6, run.speedF), step = 30, side = rng() < 0.35;
  const len = side ? run.H - 120 : run.W, n = Math.ceil(len / step), gap = rng.int(1, n - 5), dir = rng() < 0.5 ? 1 : -1;
  const out = [];
  for (let i = 0; i < n; i++) {
    if (i >= gap && i < gap + 4) continue; // the gap: four blocks wide
    const a = i * step + step / 2;
    out.push(side ? body(dir > 0 ? -14 : run.W + 14, 120 + a, sp * dir, 0, 11, { ttl: 14 }) : body(a, -14, 0, sp, 11, { ttl: 14 }));
  }
  return out;
}

export const HAZARDS = [
  { id: 'drifter', from: 0, weight: 3, demo: true,
    spawn: (run, rng) => fromEdge(run, rng, { r: rng.range(11, 18), speed: rng.range(110, 180) * run.speedF, aim: 0.55 }) },
  { id: 'zigzag', from: 12, weight: 0.9, spawn: zigzag },
  { id: 'chaser', from: 18, weight: 1.2,
    spawn: (run, rng) => ({ ...fromEdge(run, rng, { r: 10, speed: 160 * run.speedF, aim: 1 }), steer: 2.4, life: 5 }) },
  { id: 'laser', from: 25, weight: 1, spawn: (run, rng) => laser(run, rng) },
  { id: 'ring', from: 40, weight: 0.7, spawn: (run, rng) => ring(run, rng) },
  // bounces off the screen edges a few times before it leaves
  { id: 'bouncer', from: 32, weight: 0.8,
    spawn: (run, rng) => ({ ...fromEdge(run, rng, { r: 13, speed: rng.range(170, 220) * run.speedF, aim: 0.6 }), bounces: 3, ttl: 14 }) },
  // two balls circling a centre that drifts across the screen (a builder may return several hazards)
  { id: 'orbiter', from: 80, weight: 0.6, spawn: orbiter },
  { id: 'mine', from: 20, weight: 0.6, spawn: mine },
  { id: 'snake', from: 95, weight: 0.45, spawn: snake },
  { id: 'wall', from: 70, weight: 0.45, spawn: wall },
  // a core that blinks once it is on the screen and then bursts into six shards flying outwards (game.js)
  { id: 'splitter', from: 65, weight: 0.5,
    spawn: (run, rng) => ({ ...fromEdge(run, rng, { r: 16, speed: 95 * run.speedF, aim: 0.7 }), burstIn: rng.range(1.1, 1.8), burst0: 1.5, off: rng() * Math.PI * 2 }) },
  { id: 'giant', from: 60, weight: 0.5,
    spawn: (run, rng) => fromEdge(run, rng, { r: 34, speed: 90 * run.speedF, aim: 0.8 }) },
];

export const HAZARD_BY_ID = Object.fromEntries(HAZARDS.map((h) => [h.id, h]));
