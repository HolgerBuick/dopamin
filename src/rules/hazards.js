// Everything that moves against the player: spawning, events, movement and the gap to the player, the
// satellites, quiet moments and the next zone.
import { HAZARDS, HAZARD_BY_ID, body } from '../content/hazards.js';
import { EVENTS } from '../content/events.js';
import { zoneOf } from '../content/zones.js';
import { modeOf } from '../content/modes.js';
import { burst, text, ring as fxRing, flash } from '../fx.js';
import { clamp } from '../util.js';
import { multiplier } from './score.js';
import { emit, segDist, fmtPts, draw } from './core.js';
import { finishClose, addSpark } from './rewards.js';
import { contact, smash } from './damage.js';

// A quiet moment: nothing dangerous near the player, no laser or shock wave on the field, no boss, no overdrive.
// main.js opens waiting power cards in one (run.quiet: seconds it has lasted), so a choice never comes in a rush.
const QUIET_R = 120;

export function isQuiet(run) {
  if (run.boss || run.od > 0) return false;
  const p = run.player;
  for (const h of run.hazards) {
    if (h.dead || h.bounty) continue;
    const gap = h.kind === 'laser' ? segDist(p.x, p.y, h.x1, h.y1, h.x2, h.y2) - h.w
      : h.kind === 'ring' ? Math.hypot(h.x - p.x, h.y - p.y) - h.maxR
      : Math.hypot(h.x - p.x, h.y - p.y) - (h.r || 0);
    if (gap < QUIET_R) return false;
  }
  return true;
}

// perk 'orbit': satellites circle the player and smash what they touch, then recharge for a moment
export function updateOrbs(run, dt) {
  const p = run.player, n = run.mods.orbits;
  if (run.orbs?.length !== n) run.orbs = Array.from({ length: n }, () => ({ x: p.x, y: p.y, cd: 0 }));
  run.orbA = (run.orbA || 0) + dt * 3.4;
  run.orbs.forEach((o, k) => {
    const a = run.orbA + (k * Math.PI * 2) / n;
    o.x = p.x + Math.cos(a) * 48; o.y = p.y + Math.sin(a) * 48;
    if (o.cd > 0) { o.cd -= dt; return; }
    const h = run.hazards.find((x) => !x.dead && !(x.safe > 0) && x.kind === 'body' && Math.hypot(x.x - o.x, x.y - o.y) < x.r + 7);
    if (!h) return;
    h.nearDone = true;
    smash(run, h);
    o.cd = run.mods.orbitCd;
    run.orbSmashed = (run.orbSmashed || 0) + 1;
  });
}

// The zone changes how often each hazard comes (zones.js weights). A builder may return several hazards.
export function spawnHazard(run, id, rng = draw(run, 'hazard')) {
  const pool = HAZARDS.filter((h) => (run.only ? run.only.includes(h.id) : run.t >= h.from) && (!run.demo || h.demo)), zw = zoneOf(run.zone).weights;
  const def = id ? HAZARD_BY_ID[id] : rng.weighted(pool, (h) => h.weight * (zw[h.id] ?? 1));
  const made = [].concat(def.spawn(run, rng)).map((h) => ({ ...h, type: def.id }));
  if (made.length > 1) for (const h of made) if (h.snake || h.orbit) h.group = made; // slowed as one (game.js)
  for (const h of made) addHazard(run, h);
  return made[0];
}

// ---------- zones ----------
// The next zone: everything on the screen bursts into points, then new colours, music and hazard mix.
export function nextZone(run) {
  run.zone++;
  run.zoneT = modeOf(run).zoneEvery;
  run.zoneStart = run.t;
  let n = 0;
  for (const h of run.hazards) {
    if (h.kind === 'body') { burst(run.fx, h.x, h.y, '255,255,255', 8, 220, 3); n++; }
    h.dead = true; h.nearDone = true;
  }
  run.hazards = [];
  run.queue = run.queue.filter((q) => !q.wave); // the rest of an event's waves too: a moment to breathe
  const pts = Math.round((300 * run.zone + n * 20) * run.mods.value * multiplier(run));
  run.score += pts;
  run.hzT = 1.6; // a moment to breathe
  const p = run.player, z = zoneOf(run.zone);
  text(run.fx, run.W / 2, run.H * 0.42, '+' + fmtPts(pts), '#ffd23f', 34);
  fxRing(run.fx, p.x, p.y, z.grid, Math.max(run.W, run.H), 0.9, 18);
  flash(run.fx, z.grid, 0.5);
  run.fx.shake = Math.max(run.fx.shake, 14);
  emit(run, 'zone', { zone: run.zone, id: z.id, pts });
}

export function addHazard(run, h) {
  const k = run.mods.hazardSize; // mutator 'giants' (boss bullets stay as they are)
  if (k !== 1 && h.type !== 'bullet' && h.type !== 'seeker') { if (h.kind === 'body') h.r *= k; else h.w *= k; }
  run.hazards.push(h);
  if (h.kind !== 'body' && !run.demo) emit(run, 'warn');
}

// wave: what an event adds later (swept away with a zone); boss: what a boss is still firing (ends with it)
export const eventApi = (run, { boss, wave, rng } = {}) => ({
  bullet: (x, y, a, speed, extra) => addHazard(run, { kind: 'body', type: 'bullet', x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r: 7, ttl: 9, entered: true, ...extra }),
  add: (h) => addHazard(run, h),
  spark: (x, y, gold) => addSpark(run, x, y, gold, rng),
  later: (s, fn) => run.queue.push({ at: run.t + s, fn, boss, wave }),
});

// `id` starts a certain event; without it one is chosen at random.
export function startEvent(run, id) {
  // a journey stage with certain hazards only gets events made of those
  const pool = EVENTS.filter((e) => run.t >= e.from && (!run.only || e.types.every((t) => run.only.includes(t))));
  // asked for by name (bounties of a stage or perk): a stream of its own, so it does not shift the others
  const rng = draw(run, id ? 'asked' : 'event');
  const ev = id ? EVENTS.find((e) => e.id === id) : pool.length && rng.weighted(pool, (e) => e.weight);
  if (!ev || run.over) return;
  emit(run, 'event', { id: ev.id });
  ev.run(run, rng, eventApi(run, { wave: ev.types.length > 0, rng }));
}

// The splitter bursts: six shards fly outwards from where it was – step between two of them
function splitBurst(run, h) {
  h.dead = true;
  finishClose(run, h);
  const off = h.off ?? 0, sp = 170 * run.speedF; // drawn when it came
  for (let i = 0; i < 6; i++) {
    const a = off + (i * Math.PI * 2) / 6;
    addHazard(run, body(h.x, h.y, Math.cos(a) * sp, Math.sin(a) * sp, 7, { type: 'splitter', shard: true, entered: true, ttl: 6 }));
  }
  burst(run.fx, h.x, h.y, '255,70,110', 16, 240, 3);
  fxRing(run.fx, h.x, h.y, '255,70,110', 50, 0.3, 4);
  emit(run, 'split');
}

export function updateHazard(run, h, dt) {
  const p = run.player;
  let gap; // distance between the edges; below 0 means touching
  if (h.kind === 'body') {
    // a meteor waits (its line is shown) before it falls; harmless until then
    if (h.arm > 0) { h.arm -= dt; return; }
    // a mine: when its fuse is out it bursts into a shock wave
    if (h.fuse != null) {
      h.fuse -= dt;
      if (h.fuse <= 0) {
        h.dead = true;
        finishClose(run, h);
        addHazard(run, { kind: 'ring', type: 'ring', x: h.x, y: h.y, t: 0, warn: 0, R: 8, maxR: h.blast, speed: 420, w: 14, of: h }); // of: the mine it comes from
        burst(run.fx, h.x, h.y, '255,120,60', 18, 260, 3);
        return;
      }
    }
    if (h.steer) {
      const want = Math.atan2(p.y - h.y, p.x - h.x), cur = Math.atan2(h.vy, h.vx);
      const diff = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
      const a = cur + clamp(diff, -h.steer * dt, h.steer * dt), sp = Math.hypot(h.vx, h.vy);
      h.vx = Math.cos(a) * sp; h.vy = Math.sin(a) * sp;
      h.life -= dt;
      if (h.life <= 0) h.steer = 0; // gives up and flies off
    }
    let inside;
    if (h.orbit) {
      // orbiter: the ball turns around a moving centre; it is gone when the centre has left the screen
      const o = h.orbit, M = o.R + h.r + 30;
      o.cx += o.vx * dt; o.cy += o.vy * dt; o.a += o.w * dt;
      h.x = o.cx + Math.cos(o.a) * o.R; h.y = o.cy + Math.sin(o.a) * o.R;
      h.vx = -Math.sin(o.a) * o.w * o.R + o.vx; h.vy = Math.cos(o.a) * o.w * o.R + o.vy;
      if (o.cx > 0 && o.cx < run.W && o.cy > 0 && o.cy < run.H) h.entered = true;
      inside = o.cx > -M && o.cx < run.W + M && o.cy > -M && o.cy < run.H + M;
    } else if (h.snake) {
      // snake segment: moves along the snake's line, wiggling a little later than the one in front
      const s = h.snake;
      s.bx += s.vx * dt; s.by += s.vy * dt; s.t += dt;
      const w = Math.sin(s.t * s.f - s.ph) * s.amp;
      h.x = s.bx + s.px * w; h.y = s.by + s.py * w;
      if (h.x > -h.r && h.x < run.W + h.r && h.y > -h.r && h.y < run.H + h.r) h.entered = true;
      // gone when its path has left: the swing alone may carry it over the edge and back
      const m = h.r + s.amp;
      inside = s.bx > -m && s.bx < run.W + m && s.by > -m && s.by < run.H + m;
    } else {
      if (h.bounty) flee(run, h, dt);
      h.x += h.vx * dt; h.y += h.vy * dt;
      // bouncer: turns back at the screen edges while it has bounces left
      if (h.bounces > 0 && h.entered) {
        let b = false;
        if ((h.x < h.r && h.vx < 0) || (h.x > run.W - h.r && h.vx > 0)) { h.vx = -h.vx; b = true; }
        if ((h.y < h.r && h.vy < 0) || (h.y > run.H - h.r && h.vy > 0)) { h.vy = -h.vy; b = true; }
        if (b) { h.bounces--; burst(run.fx, h.x, h.y, '255,170,40', 8, 160, 2); }
      }
      inside = h.x > -h.r && h.x < run.W + h.r && h.y > -h.r && h.y < run.H + h.r;
      if (inside) h.entered = true;
      // splitter: once it is well on the screen its fuse burns down, then it bursts into shards
      if (h.burstIn != null && h.entered && h.x > 20 && h.x < run.W - 20 && h.y > 20 && h.y < run.H - 20) {
        h.burstIn -= dt;
        if (h.burstIn <= 0) { splitBurst(run, h); return; }
      }
    }
    h.spin = (h.spin || 0) + dt * 3;
    h.ttl -= dt;
    if ((h.entered && !inside) || h.ttl <= 0) { h.dead = true; finishClose(run, h); return; }
    gap = Math.hypot(h.x - p.x, h.y - p.y) - h.r - p.r;
  } else if (h.kind === 'laser') {
    h.t += dt;
    if (h.pivot) {
      // a sweeping beam turns around its boss (slowly while it warns, to show the direction); gone with the boss
      if (run.boss !== h.pivot || h.pivot.phase === 'leave') { h.dead = true; return; }
      h.a += h.rot * dt * (h.t < h.warn ? 0.25 : 1);
      h.x1 = h.pivot.x; h.y1 = h.pivot.y; h.x2 = h.x1 + Math.cos(h.a) * h.len; h.y2 = h.y1 + Math.sin(h.a) * h.len;
    }
    if (h.t < h.warn) return;
    if (h.t > h.warn + h.on) { h.dead = true; finishClose(run, h); return; }
    if (!h.fired) { h.fired = true; emit(run, 'laser'); run.fx.shake = Math.max(run.fx.shake, 4); }
    gap = segDist(p.x, p.y, h.x1, h.y1, h.x2, h.y2) - h.w / 2 - p.r;
  } else if (h.kind === 'ring') {
    h.t += dt;
    if (h.t < h.warn) return;
    if (!h.fired) { h.fired = true; emit(run, 'boom'); run.fx.shake = Math.max(run.fx.shake, 6); }
    h.R += h.speed * dt;
    if (h.R > h.maxR) { h.dead = true; finishClose(run, h); return; }
    gap = Math.abs(Math.hypot(p.x - h.x, p.y - h.y) - h.R) - h.w / 2 - p.r;
  }
  if (run.demo) return;
  if (gap < 0) { if (!h.hit) contact(run, h); }
  else if (gap < run.mods.near) { if (!h.hit) h.close = true; }
  else finishClose(run, h);
}

// The bounty runs from the player and stays on the screen while `stay` lasts; then it gives up and leaves.
function flee(run, h, dt) {
  const p = run.player;
  if (h.safe > 0) h.safe -= dt;
  if (h.stay > 0) {
    h.stay -= dt;
    if (h.stay <= 0) { emit(run, 'bountyGone'); return; }
    const dx = h.x - p.x, dy = h.y - p.y, d = Math.hypot(dx, dy) || 1;
    if (d < 230) { const k = (1 - d / 230) * 1400 * dt; h.vx += (dx / d) * k; h.vy += (dy / d) * k; }
    // a little jinking, by its own clock (the same at any frame rate)
    h.age = (h.age || 0) + dt;
    h.vx += Math.sin(h.age * 5.3 + (h.off || 0)) * 260 * dt; h.vy += Math.cos(h.age * 4.1 + (h.off || 0) * 2) * 260 * dt;
    const sp = Math.hypot(h.vx, h.vy) || 1, want = clamp(sp, h.small ? 280 : 200, h.small ? 420 : 330);
    h.vx *= want / sp; h.vy *= want / sp;
    if (h.entered) {
      const m = h.r + 6;
      if ((h.x < m && h.vx < 0) || (h.x > run.W - m && h.vx > 0)) h.vx = -h.vx;
      if ((h.y < 130 && h.vy < 0) || (h.y > run.H - m && h.vy > 0)) h.vy = -h.vy;
    }
  }
}
