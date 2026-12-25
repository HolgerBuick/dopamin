// Bosses: coming, patterns, touching, falling.
import { TUNE } from '../config.js';
import { BOSSES, PATTERNS } from '../content/bosses.js';
import { modeOf } from '../content/modes.js';
import { burst, text, ring as fxRing, flash } from '../fx.js';
import { clamp } from '../util.js';
import { multiplier, perksLeft } from './score.js';
import { emit, draw } from './core.js';
import { bumpCombo, maxedBonus, addSpark } from './rewards.js';
import { hurtPlayer } from './damage.js';
import { eventApi } from './hazards.js';

// ---------- bosses ----------
const nextBossIn = (run) => (modeOf(run).bossRush ? TUNE.rushBreak : run.stage ? run.stage.bossEvery ?? Infinity : TUNE.bossEvery / run.mods.bossRate);

export function spawnBoss(run) {
  const def = BOSSES[run.bossN % BOSSES.length], n = run.bossN++;
  const hp = def.hp + n * 3;
  run.boss = { def, x: run.W / 2, y: -60, r: 42, hp, maxHp: hp, t: 0, patT: 2, pi: 0, inv: 0, hurt: 0, spin: 0, phase: 'enter', life: TUNE.bossTime };
  emit(run, 'boss', { id: def.id });
  flash(run.fx, def.color, 0.4);
  run.fx.shake = Math.max(run.fx.shake, 12);
  return run.boss;
}

export function updateBoss(run, b, dt) {
  const p = run.player;
  b.t += dt; b.spin += dt * 1.5;
  if (b.inv > 0) b.inv -= dt;
  if (b.hurt > 0) b.hurt -= dt;
  if (b.phase === 'enter') {
    b.y += (run.H * 0.22 - b.y) * Math.min(1, dt * 2.5);
    if (b.t > 1.6) { b.phase = 'fight'; b.t = 0; }
    return;
  }
  if (b.phase === 'leave') {
    b.y -= 260 * dt;
    if (b.y < -80) { run.boss = null; run.bossT = nextBossIn(run); }
    return;
  }
  const px = run.W / 2 + Math.sin(b.t * 0.6) * run.W * 0.28, py = run.H * 0.22 + Math.sin(b.t * 1.1) * 30;
  const c = b.charge, bl = b.blink; // pattern 'charge': wait (the spot is marked), ram it, then glide back
  if (bl) {
    // pattern 'blink': fade out, appear at the marked spot with a ring of bullets, stay, then glide back
    bl.t += dt;
    if (bl.t < bl.warn) { b.x = bl.sx; b.y = bl.sy; }
    else if (bl.t < bl.warn + bl.stay) {
      b.x = bl.tx; b.y = bl.ty;
      if (!bl.went) {
        bl.went = true;
        emit(run, 'bossBlink');
        fxRing(run.fx, b.x, b.y, b.def.color, 120, 0.4, 6);
        const api = eventApi(run), off = run.rng() * Math.PI * 2;
        for (let i = 0; i < 12; i++) if (i % 4) api.bullet(b.x, b.y, off + (i * Math.PI * 2) / 12, 140 * run.speedF); // three gaps
      }
    } else if (bl.t < bl.warn + bl.stay + 0.8) { const k = (bl.t - bl.warn - bl.stay) / 0.8; b.x = bl.tx + (px - bl.tx) * k; b.y = bl.ty + (py - bl.ty) * k; }
    else { b.blink = null; b.x = px; b.y = py; }
  } else if (!c) { b.x = px; b.y = py; }
  else {
    c.t += dt;
    if (c.t < c.warn) { b.x = c.sx; b.y = c.sy; }
    else if (c.t < c.warn + 0.4) {
      const k = (c.t - c.warn) / 0.4, e = 1 - (1 - k) ** 3;
      b.x = c.sx + (c.tx - c.sx) * e; b.y = c.sy + (c.ty - c.sy) * e;
      if (!c.went) { c.went = true; emit(run, 'bossCharge'); run.fx.shake = Math.max(run.fx.shake, 10); }
    } else if (c.t < c.warn + 1.2) { const k = (c.t - c.warn - 0.4) / 0.8; b.x = c.tx + (px - c.tx) * k; b.y = c.ty + (py - c.ty) * k; }
    else { b.charge = null; b.x = px; b.y = py; }
  }
  b.life -= dt;
  if (b.life <= 0) {
    b.phase = 'leave';
    emit(run, 'bossGone');
    if (modeOf(run).bossRush && !run.over) { p.inv = 0; run.lastHit = 'escape'; hurtPlayer(run); } // in the rush an escape costs a shield or a life
    return;
  }
  b.patT -= dt;
  if (b.patT <= 0) {
    PATTERNS[b.def.patterns[b.pi % b.def.patterns.length]](run, b, draw(run, 'boss'), eventApi(run, { boss: b }));
    b.pi++;
    b.patT = Math.max(1.4, 2.4 - b.pi * 0.05);
  }
  // touching the boss: dash or overdrive hurts it and bounces the player off; otherwise it hurts the player
  const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1;
  if (d - b.r - p.r >= 0 || run.over) return;
  const attacking = run.od > 0 || p.dashGrace > 0;
  if (attacking && b.inv <= 0) bossHurt(run, b, run.od > 0 ? 2 : 1);
  else if (!attacking && p.inv <= 0 && !(run.buffs.ghost > 0)) { run.lastHit = b.def.id; hurtPlayer(run); }
  if (run.over) return;
  const push = b.r + p.r + 26;
  p.x = clamp(b.x + (dx / d) * push, 12, run.W - 12);
  p.y = clamp(b.y + (dy / d) * push, 12, run.H - 12);
  p.tx = p.x; p.ty = p.y; p.dashT = 0;
  p.inv = Math.max(p.inv, 0.4);
}

function bossHurt(run, b, dmg) {
  b.hp -= dmg; b.inv = 0.45; b.hurt = 0.25;
  run.hitstop = 0.08;
  run.fx.shake = Math.max(run.fx.shake, 16);
  burst(run.fx, b.x, b.y, b.def.color, 30, 420, 4);
  text(run.fx, b.x, b.y - b.r - 10, '-' + dmg, '#ffffff', 26);
  bumpCombo(run, 3);
  emit(run, 'bossHit');
  if (b.hp <= 0) bossDown(run, b);
}

function bossDown(run, b) {
  const rng = run.rng;
  run.bossKills++;
  const pts = Math.round(400 * run.bossN * run.mods.value * multiplier(run));
  run.score += pts;
  text(run.fx, b.x, b.y, '+' + pts, '#ffd23f', 34);
  burst(run.fx, b.x, b.y, '255,255,255', 80, 600, 5);
  burst(run.fx, b.x, b.y, b.def.color, 80, 400, 4);
  fxRing(run.fx, b.x, b.y, '255,210,63', 420, 1, 18);
  flash(run.fx, '255,210,63', 0.8);
  run.fx.shake = 34;
  run.hitstop = 0.2;
  for (const h of run.hazards) if (h.type === 'bullet' || h.type === 'seeker' || h.fromBoss) { h.dead = true; burst(run.fx, h.x, h.y, '255,90,200', 4, 120, 2); }
  for (let i = 0; i < 18; i++) addSpark(run, b.x + rng.range(-120, 120), b.y + rng.range(-60, 160), rng() < 0.5);
  run.boss = null;
  run.bossT = nextBossIn(run);
  emit(run, 'bossDown', { pts });
  // boss rush: every beaten boss gives a free power
  if (modeOf(run).bossRush) { if (perksLeft(run)) { run.bossPerks++; run.pendingLevels++; } else maxedBonus(run); emit(run, 'bossPerk'); }
}
