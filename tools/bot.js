// A simple computer player for balance checks (node only, not part of the game): it steers away from what is
// coming, collects sparks, dashes through things that are about to hit it, rams in overdrive and fights bosses.
// `playStage(stage)` plays one journey stage and returns its result; `node tools/bot.js` prints a table.
import { fileURLToPath } from 'node:url';
import { createRun, step, rollChoices, pickPerk, dash } from '../src/game.js';

const segDist = (px, py, x1, y1, x2, y2) => {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
};

export function botStep(run) {
  const p = run.player, ram = run.od > 0;
  let fx = 0, fy = 0, danger = null, dangerT = 9;
  for (const h of run.hazards) {
    if (h.kind === 'body' && h.bounty) {
      // a bounty does no harm: chase it
      const d = Math.hypot(h.x - p.x, h.y - p.y) || 1;
      if (h.stay > 0) { fx += ((h.x - p.x) / d) * 2.5; fy += ((h.y - p.y) / d) * 2.5; }
      continue;
    }
    if (h.kind === 'body') {
      if (h.arm > 0) { if (Math.abs(p.x - h.x) < 70) fx += Math.sign(p.x - h.x || 1) * 3; continue; }
      // a mine about to burst: get out of the circle it shows
      if (h.fuse != null && h.fuse < 1.2 && !ram) {
        const d = Math.hypot(p.x - h.x, p.y - h.y) || 1;
        if (d < h.blast + 25) { fx += ((p.x - h.x) / d) * 4; fy += ((p.y - h.y) / d) * 4; }
      }
      // where it will be in a moment
      for (const t of [0, 0.15, 0.3, 0.5]) {
        const x = h.x + h.vx * t, y = h.y + h.vy * t, d = Math.hypot(p.x - x, p.y - y) - h.r - p.r;
        if (ram) continue;
        if (d < 70) { const k = (70 - d) / 70 / (1 + t * 2); fx += ((p.x - x) / (d + h.r + p.r)) * k * 4; fy += ((p.y - y) / (d + h.r + p.r)) * k * 4; }
        if (d < 4 && t < dangerT) { dangerT = t; danger = h; }
      }
      if (ram) { const d = Math.hypot(h.x - p.x, h.y - p.y); if (d < 260) { fx += ((h.x - p.x) / d) * 1.5; fy += ((h.y - p.y) / d) * 1.5; } }
    } else if (h.kind === 'laser') {
      const d = segDist(p.x, p.y, h.x1, h.y1, h.x2, h.y2);
      if (d < h.w + 50) {
        // step sideways off the line
        const lx = h.x2 - h.x1, ly = h.y2 - h.y1, l = Math.hypot(lx, ly) || 1, nx = -ly / l, ny = lx / l;
        const side = Math.sign((p.x - h.x1) * nx + (p.y - h.y1) * ny) || 1;
        fx += nx * side * 4; fy += ny * side * 4;
      }
    } else if (h.kind === 'ring') {
      const d = Math.hypot(p.x - h.x, p.y - h.y) || 1;
      if (h.t < h.warn || d > h.R) { if (d < h.maxR + 30) { fx += ((p.x - h.x) / d) * 4; fy += ((p.y - h.y) / d) * 4; } }
    }
  }
  // walls: head for the gap of a wall that is coming (blocks in one row move the same way)
  const rows = new Map();
  for (const h of run.hazards) if (h.type === 'wall' && !h.dead) {
    const vert = Math.abs(h.vy) > Math.abs(h.vx), k = `${vert ? 'v' : 'h'}${Math.round(vert ? h.y : h.x)}`;
    if (!rows.has(k)) rows.set(k, { vert, pos: vert ? h.y : h.x, dir: Math.sign(vert ? h.vy : h.vx), along: [] });
    rows.get(k).along.push(vert ? h.x : h.y);
  }
  for (const w of rows.values()) {
    const me = w.vert ? p.y : p.x, ahead = (me - w.pos) * w.dir; // > 0: the wall is still coming
    if (ahead < -20 || ahead > 260 || w.along.length < 2) continue;
    const a = w.along.sort((x, y) => x - y);
    let gap = a[0], best = 0;
    for (let i = 1; i < a.length; i++) if (a[i] - a[i - 1] > best) { best = a[i] - a[i - 1]; gap = (a[i] + a[i - 1]) / 2; }
    const cur = w.vert ? p.x : p.y, pull = Math.max(-1, Math.min(1, (gap - cur) / 40)) * 6;
    if (w.vert) fx += pull; else fy += pull;
  }
  const b = run.boss;
  if (b && b.phase === 'fight') {
    const d = Math.hypot(b.x - p.x, b.y - p.y) || 1;
    if (ram || run.dashCd <= 0) { fx += ((b.x - p.x) / d) * 3; fy += ((b.y - p.y) / d) * 3; if (d < 170 && !ram) { p.dir = { x: (b.x - p.x) / d, y: (b.y - p.y) / d }; dash(run); } }
    else if (d < 200) { fx -= ((b.x - p.x) / d) * 2; fy -= ((b.y - p.y) / d) * 2; }
  }
  // the nearest spark (gold first) pulls a little; power-ups too
  let best = null, bd = 1e9;
  for (const s of [...run.sparks, ...run.pickups]) { const d = Math.hypot(s.x - p.x, s.y - p.y) / (s.gold || s.id ? 2 : 1); if (d < bd) { bd = d; best = s; } }
  if (best) { const d = Math.hypot(best.x - p.x, best.y - p.y) || 1; fx += ((best.x - p.x) / d) * 1.2; fy += ((best.y - p.y) / d) * 1.2; }
  // stay away from the edges
  fx += (p.x < 60 ? 1 : 0) - (p.x > run.W - 60 ? 1 : 0);
  fy += (p.y < 150 ? 1 : 0) - (p.y > run.H - 60 ? 1 : 0);
  const f = Math.hypot(fx, fy);
  if (f > 0.05) { p.tx = p.x + (fx / f) * 90; p.ty = p.y + (fy / f) * 90; }
  if (danger && !ram && run.dashCd <= 0) { const d = Math.hypot(fx, fy) || 1; p.dir = { x: fx / d || 0, y: fy / d || -1 }; dash(run); }
  if (run.pendingLevels > 0) pickPerk(run, rollChoices(run)[0]);
}

export function playStage(stage, { seed = stage.seed, maxTime = 240, meta = {} } = {}) {
  const run = createRun({ seed, mode: 'journey', stage, mutators: stage.mutators || [], meta });
  for (let i = 0; i < maxTime * 60 && !run.over; i++) { botStep(run); step(run, 1 / 60); }
  return { stars: run.stars, value: Math.round((run.result || run).time ?? 0), over: run.over, run };
}

// node tools/bot.js – stars the bot gets on every stage (seed: the stage's own and two more)
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { STAGES, metricOf } = await import('../src/content/journey.js');
  for (const s of STAGES) {
    const res = [s.seed, s.seed + 1, s.seed + 2].map((seed) => playStage(s, { seed }));
    console.log(`${s.id.padEnd(5)} ${s.metric.padEnd(6)} ${JSON.stringify(s.goals).padEnd(18)} stars ${res.map((r) => r.stars).join(' ')}  reached ${res.map((r) => Math.floor(metricOf(s, r.run))).join(' / ')}`);
  }
}
