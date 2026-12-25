// What the player earns in a run: close calls, combo, adrenaline and overdrive, sparks and level-ups,
// power-ups and bounties.
import { TUNE } from '../config.js';
import { POWERUPS, POWER_BY_ID } from '../content/powerups.js';
import { burst, text, points, ring as fxRing, flash } from '../fx.js';
import { clamp } from '../util.js';
import { MILESTONES, xpFor, multiplier, perksLeft } from './score.js';
import { emit } from './core.js';
import { nova } from './damage.js';
import { addHazard } from './hazards.js';

// ---------- power-ups ----------
export function spawnPickup(run, id, rng = run.rng) {
  const p = run.player;
  const def = id ? POWER_BY_ID[id] : rng.weighted(POWERUPS, (x) => x.weight);
  let x, y, tries = 0;
  do { x = rng.range(40, run.W - 40); y = rng.range(150, run.H - 70); } while (Math.hypot(x - p.x, y - p.y) < 130 && ++tries < 10);
  const q = { id: def.id, x, y, life: TUNE.powerLife, max: TUNE.powerLife, born: 0 };
  run.pickups.push(q);
  emit(run, 'powerSpawn', { id: def.id });
  return q;
}

export function updatePickup(run, q, dt, wdt) {
  const p = run.player;
  q.life -= wdt; q.born += dt;
  if (q.life <= 0) { q.dead = true; return; }
  const d = Math.hypot(p.x - q.x, p.y - q.y);
  if (d < run.mods.magnet * 0.6 && d > 1) { const k = Math.min(1, 6 * dt); q.x += (p.x - q.x) * k; q.y += (p.y - q.y) * k; }
  if (d < p.r + 20) takePower(run, q);
}

function takePower(run, q) {
  const def = POWER_BY_ID[q.id], p = run.player;
  q.dead = true;
  run.powerGot++;
  if (def.time) run.buffs[def.id] = def.time * run.mods.powerTime;
  else if (def.id === 'bubble') { p.shield++; fxRing(run.fx, p.x, p.y, '125,249,255', 60, 0.5, 6); }
  else if (def.id === 'bomb') nova(run);
  else if (def.id === 'rain') for (let i = 0; i < 14; i++) run.queue.push({ at: run.t + i * 0.07, fn: (r) => addSpark(r, r.rng.range(30, r.W - 30), r.rng.range(130, r.H - 80), true) });
  if (run.mods.jackpot) for (let i = 0; i < 6; i++) addSpark(run, q.x + run.rng.range(-70, 70), q.y + run.rng.range(-70, 70), true);
  burst(run.fx, q.x, q.y, def.color, 34, 360, 4);
  fxRing(run.fx, q.x, q.y, def.color, 110, 0.5, 8);
  flash(run.fx, def.color, 0.25);
  run.hitstop = Math.max(run.hitstop, 0.04);
  emit(run, 'power', { id: def.id });
}

// A close call counts when a hazard was near and is gone again without touching.
export function finishClose(run, h) {
  if (h.close && !h.hit && !h.nearDone && !run.over && !run.demo) {
    h.nearDone = true;
    if (h.dashed) {
      run.dashNear++;
      if (run.mods.dashRefund && run.dashCd > 0) { run.dashCd = 0; emit(run, 'dashRefund'); fxRing(run.fx, run.player.x, run.player.y, '125,249,255', 50, 0.3, 4); }
    }
    nearMiss(run, h);
  }
  h.close = false;
}

export function bumpCombo(run, n) {
  run.combo += n;
  run.comboT = run.mods.comboWin;
  if (run.combo > run.maxCombo) run.maxCombo = run.combo;
  for (const ms of MILESTONES) {
    if (run.lastMs < ms && run.combo >= ms) {
      run.lastMs = ms;
      // the first time in a run a combo reaches this mark is a big moment; the same mark again is a small one
      const first = ms > (run.msTop || 0);
      if (first) run.msTop = ms;
      // only the rare marks get a big banner: the small ones come several times a minute
      emit(run, 'milestone', { n: ms, first, big: first && ms >= TUNE.bigMilestone });
      flash(run.fx, '255,210,63', first ? 0.35 : 0.1);
      run.fx.shake = Math.max(run.fx.shake, first ? 10 : 3);
    }
  }
}

function nearMiss(run, h) {
  const p = run.player, m = run.mods, rng = run.rng;
  run.near++;
  bumpCombo(run, m.chain ? 3 : 1);
  const pts = Math.round(10 * m.value * multiplier(run));
  run.score += pts;
  gainAdren(run, 0.13 * m.adren * (m.chain ? 2 : 1) * (m.phantom && h?.dashed ? 2 : 1));
  run.slow = TUNE.nearSlowmo * (m.warp ? 2.2 : 1);
  text(run.fx, p.x, p.y - 30, { key: 'near' }, '#7df9ff', 22);
  points(run.fx, p.x, p.y - 8, pts, '#ffffff', 15);
  burst(run.fx, p.x, p.y, '125,249,255', 10, 200, 3);
  fxRing(run.fx, p.x, p.y, '125,249,255', 55, 0.35, 3);
  emit(run, 'near', { combo: run.combo });
  for (let i = 0; i < 2; i++) addSpark(run, p.x + rng.range(-70, 70), p.y + rng.range(-70, 70), false);
  checkOverdrive(run);
}

// Adrenaline from a close call or a spark: capped per gain, resting after an overdrive, slower in overtime.
function gainAdren(run, n) {
  if (run.od > 0 || run.odRest > 0) return;
  run.adren = Math.min(1, run.adren + Math.min(TUNE.adrenMaxGain, n) / (1 + 0.5 * run.overtime));
}

function checkOverdrive(run) {
  if (run.adren < 1 || run.od > 0) return;
  const p = run.player;
  run.adren = 0;
  run.od = run.odLen = run.mods.odTime / (1 + 0.25 * run.overtime); // shorter in overtime
  run.odCount++;
  if (run.mods.superNova) nova(run);
  emit(run, 'od');
  flash(run.fx, '255,214,120', 0.7);
  run.fx.shake = Math.max(run.fx.shake, 14);
  fxRing(run.fx, p.x, p.y, '255,214,120', 300, 0.7, 10);
  burst(run.fx, p.x, p.y, '255,214,120', 40, 420, 4);
}

// Caught: points, a combo boost and a shower of golden sparks.
export function catchBounty(run, h) {
  const fx = run.fx;
  h.dead = true; h.hit = true;
  run.bounties++;
  bumpCombo(run, 5);
  const heist = run.mods.heist ? 3 : 1, n = run.mods.heist ? 12 : 6; // legendary 'heist'
  const pts = Math.round(250 * heist * run.mods.value * multiplier(run));
  run.score += pts;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; addSpark(run, h.x + Math.cos(a) * 50, h.y + Math.sin(a) * 50, true); }
  burst(fx, h.x, h.y, '255,210,63', 50, 420, 4);
  fxRing(fx, h.x, h.y, '255,210,63', 140, 0.5, 8);
  flash(fx, '255,210,63', 0.35);
  text(fx, h.x, h.y - 20, '+' + pts, '#ffd23f', 30);
  fx.shake = Math.max(fx.shake, 10);
  run.hitstop = Math.max(run.hitstop, 0.06);
  emit(run, 'bountyCaught', { pts });
  // the big one bursts into three small, quick ones
  if (h.split) for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + run.rng() * 2;
    addHazard(run, { kind: 'body', type: 'bounty', x: h.x, y: h.y, vx: Math.cos(a) * 340, vy: Math.sin(a) * 340, r: 9, bounty: true, small: true,
      off: (i + 1) * 2.1, stay: 5, stay0: 5, ttl: 12, entered: true, nearDone: true, safe: 0.35 });
  }
}

// rng: the world's stream for sparks the world brings (timed ones, events); run.rng for what the player causes
export function addSpark(run, x, y, gold, rng = run.rng) {
  run.sparks.push({
    x: clamp(x, 16, run.W - 16), y: clamp(y, 16, run.H - 16), vx: rng.range(-20, 20), vy: rng.range(-20, 20),
    gold: gold ?? rng() < run.mods.gold, life: TUNE.sparkLife * run.mods.sparkLife, rot: rng() * 6, born: 0,
  });
}

export function updateSpark(run, s, dt, wdt) {
  const p = run.player;
  s.life -= wdt; s.born += dt; s.rot += dt * 3;
  if (s.life <= 0) { s.dead = true; return; }
  const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy) || 1;
  const mag = run.buffs?.magnet > 0 ? 9999 : run.mods.magnet * (run.od > 0 ? 2.5 : 1);
  if (!run.demo && d < mag) {
    const pull = 1400 * (1 - d / mag) + 300;
    s.vx = s.vx * (1 - 4 * dt) + (dx / d) * pull * dt;
    s.vy = s.vy * (1 - 4 * dt) + (dy / d) * pull * dt;
  }
  s.x += s.vx * dt; s.y += s.vy * dt;
  if (!run.demo && d < p.r + 12) collect(run, s);
}

function collect(run, s) {
  const m = run.mods, fx = run.fx;
  s.dead = true;
  run.sparksGot++;
  if (s.gold) run.goldGot++;
  bumpCombo(run, 1);
  const pts = Math.round((s.gold ? m.goldMult : 1) * 5 * m.value * multiplier(run));
  run.score += pts;
  run.xp += (s.gold ? 5 : 1) * m.xp;
  gainAdren(run, 0.012 * m.adren * (s.gold ? 4 : 1));
  points(fx, s.x, s.y - 10, pts, s.gold ? '#ffd23f' : '#ffffff', s.gold ? 26 : 15 + Math.min(run.combo / 5, 10));
  burst(fx, s.x, s.y, s.gold ? '255,210,63' : '80,255,200', s.gold ? 24 : 8, s.gold ? 320 : 160, 3);
  if (s.gold) { fxRing(fx, s.x, s.y, '255,210,63', 70, 0.4, 5); flash(fx, '255,210,63', 0.2); fx.shake = Math.max(fx.shake, 5); }
  emit(run, 'spark', { combo: run.combo, gold: s.gold });
  if (m.split && run.rng() < (m.cascade ? 0.6 : 0.3)) addSpark(run, s.x + run.rng.range(-60, 60), s.y + run.rng.range(-60, 60), m.cascade > 0 && run.rng() < 0.15);
  checkOverdrive(run);
  while (run.xp >= run.xpNext) {
    run.xp -= run.xpNext;
    run.level++;
    run.xpNext = xpFor(run.level);
    if (perksLeft(run)) run.pendingLevels++;
    else maxedBonus(run); // every power is taken: points instead of an empty choice
    emit(run, 'levelup', { level: run.level });
  }
}

export function maxedBonus(run) {
  const p = run.player, pts = Math.round(500 * run.level * run.mods.value);
  run.score += pts;
  if (p.shield < run.mods.shieldMax) p.shield++;
  text(run.fx, p.x, p.y - 40, '+' + pts, '#ffd23f', 26);
}
