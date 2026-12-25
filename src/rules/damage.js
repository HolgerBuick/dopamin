// Hits and their answers: contact, shields and lives, smashing, the blast, the second life, death.
import { DEATH_BY_ID } from '../content/deaths.js';
import { lexOf } from '../content/lexicon.js';
import { burst, text, points, ring as fxRing, flash } from '../fx.js';
import { multiplier, makeResult, checkMissions } from './score.js';
import { emit } from './core.js';
import { bumpCombo, addSpark, catchBounty } from './rewards.js';

export function contact(run, h) {
  const p = run.player, fx = run.fx;
  if (h.bounty) { if (!(h.safe > 0)) catchBounty(run, h); return; } // the small ones fly off a moment before they count
  if (p.dashGrace > 0 && run.od <= 0) { h.close = true; h.dashed = true; return; }
  if (run.buffs.ghost > 0 && run.od <= 0) { h.close = true; return; } // power-up 'ghost': through everything
  h.hit = true; h.close = false;
  if (run.od > 0) { if (h.kind === 'body') smash(run, h); return; }
  if (p.inv > 0) { if (h.pivot) { h.hit = false; h.nearDone = true; } return; }
  if (h.kind === 'body') { h.dead = true; burst(fx, h.x, h.y, '255,55,85', 20, 300, 3); }
  run.lastHit = lexOf(h); // shown on the over screen when it was the last hit
  hurtPlayer(run);
}

// The player is hit: the shield takes it, else a life.
export function hurtPlayer(run) {
  const p = run.player, fx = run.fx;
  run.hitstop = 0.09;
  if (p.shield > 0) {
    p.shield--;
    p.inv = 1.2;
    emit(run, 'shield');
    text(fx, p.x, p.y - 30, { key: 'shield' }, '#7df9ff', 22);
    fxRing(fx, p.x, p.y, '125,249,255', 90, 0.45, 8);
    flash(fx, '125,249,255', 0.35);
    fx.shake = Math.max(fx.shake, 12);
  } else {
    p.lives--;
    run.combo = 0; run.lastMs = 0;
    if (p.lives <= 0 && run.revives > 0) { revive(run); return; }
    if (p.lives <= 0) { die(run); return; }
    p.inv = 2;
    emit(run, 'hit');
    flash(fx, '255,30,60', 0.6);
    fx.shake = Math.max(fx.shake, 22);
    burst(fx, p.x, p.y, '255,255,255', 30, 350, 3);
  }
  if (run.mods.nova) nova(run);
}

export function smash(run, h) {
  if (h.bounty) { catchBounty(run, h); return; }
  h.dead = true;
  run.smashed++;
  bumpCombo(run, 1);
  const pts = Math.round(25 * run.mods.value * multiplier(run));
  run.score += pts;
  burst(run.fx, h.x, h.y, '130,180,255', 24, 380, 4);
  burst(run.fx, h.x, h.y, '255,255,255', 8, 250, 2);
  points(run.fx, h.x, h.y, pts, '#ffd23f', 22);
  run.fx.shake = Math.max(run.fx.shake, 7);
  run.hitstop = Math.max(run.hitstop, 0.025);
  emit(run, 'smash');
  if (run.mods.goldenTouch) addSpark(run, h.x, h.y, true);
  else if (run.rng() < 0.5) addSpark(run, h.x, h.y, run.rng() < 0.15);
  // legendary 'meltdown': in overdrive a smashed hazard blows up its neighbours (one step, no endless chain)
  if (run.mods.odBlast && run.od > 0 && !h.blasted) {
    fxRing(run.fx, h.x, h.y, '255,120,40', 90, 0.35, 6);
    for (const o of run.hazards) if (!o.dead && o.kind === 'body' && !o.bounty && !(o.safe > 0) && Math.hypot(o.x - h.x, o.y - h.y) < 90) { o.blasted = true; smash(run, o); }
  }
}

// Blast everything near the player away (epic perk).
export function nova(run) {
  const p = run.player;
  for (const h of run.hazards) {
    if (h.dead || h.safe > 0) continue; // a small bounty just flying off
    if (h.kind === 'body') { if (Math.hypot(h.x - p.x, h.y - p.y) < 240) smash(run, h); }
    else h.dead = true;
  }
  fxRing(run.fx, p.x, p.y, '255,255,255', 240, 0.6, 14);
  flash(run.fx, '255,255,255', 0.5);
  emit(run, 'nova');
}

// meta 'phoenix': instead of dying, the player rises again once – with a blast and a moment of safety
function revive(run) {
  const p = run.player;
  run.revives--; run.revived++;
  p.lives = 1; p.inv = 2.5;
  nova(run);
  for (const h of run.hazards) if (h.kind !== 'body') h.dead = true;
  burst(run.fx, p.x, p.y, '255,150,40', 70, 480, 4);
  burst(run.fx, p.x, p.y, '255,230,120', 40, 300, 3);
  fxRing(run.fx, p.x, p.y, '255,150,40', 320, 0.9, 14);
  flash(run.fx, '255,150,40', 0.8);
  run.fx.shake = 24;
  run.hitstop = 0.25;
  emit(run, 'revive');
}

function die(run) {
  const p = run.player;
  run.over = true;
  checkMissions(run);
  run.result = makeResult(run);
  // the look of the death is the player's choice (run.death, run.skin set by main.js)
  (DEATH_BY_ID[run.death] || DEATH_BY_ID.classic).play(run.fx, p.x, p.y, run.skin?.glow || '125,249,255');
  run.fx.shake = 30;
  emit(run, 'death');
}
