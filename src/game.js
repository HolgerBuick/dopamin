// One run of the game: pure simulation, no DOM or audio. input.js feeds input, feedback.js reads `run.out`
// (events for sound, banners and vibration); render.js draws the run.
// This file creates a run and drives one step of it; the rules it calls live in src/rules/. Everything the rest
// of the game needs is exported here, so only this file has to be imported.
import { TUNE } from './config.js';
import { openRamp } from './content/hazards.js';
import { MUTATOR_BY_ID } from './content/mutators.js';
import { starsOf } from './content/journey.js';
import { MODES, modeOf } from './content/modes.js';
import { makeRng } from './rng.js';
import { newFx, updateFx, burst, ring as fxRing } from './fx.js';
import { clamp } from './util.js';
import { xpFor, checkMissions } from './rules/score.js';
import { emit, waitsForPick, draw } from './rules/core.js';
import { addSpark, updateSpark, spawnPickup, updatePickup } from './rules/rewards.js';
import { spawnHazard, startEvent, updateHazard, updateOrbs, isQuiet, nextZone } from './rules/hazards.js';
import { spawnBoss, updateBoss } from './rules/boss.js';
import { recompute } from './rules/powers.js';
import { win, timeUp } from './rules/end.js';

export { spawnBoss } from './rules/boss.js';
export { ghostAt, paceAt, waitsForPick } from './rules/core.js';
export { giveUp } from './rules/end.js';
export { nextZone, spawnHazard, startEvent } from './rules/hazards.js';
export { pickPerk, recompute, reroll, rollChoices } from './rules/powers.js';
export { addSpark, spawnPickup } from './rules/rewards.js';
export { MILESTONES, crystalParts, crystalsFor, multiplier, perksLeft, scoreLog, xpFor } from './rules/score.js';

// missions: today's missions not yet done ({ id, target, ... }); they are checked during the run.
// mutators: ids from content/mutators.js chosen for this run.
// mode: a row of content/modes.js; 'journey' comes with `stage` (content/journey.js: a goal with three stars;
// reaching the third ends the run as won).
// prestige: how often the player ascended (content/meta.js ascend): more crystals per run
export function createRun({ W = 390, H = 800, seed = Date.now(), meta = {}, demo = false, missions = [], mutators = [], mode = 'normal', stage = null, prestige = 0 } = {}) {
  const run = {
    W, H, demo, meta, seed, rng: makeRng(seed), drawn: {}, t: 0,
    score: 0, combo: 0, comboT: 0, maxCombo: 0, lastMs: 0, near: 0, smashed: 0, sparksGot: 0,
    goldGot: 0, bounties: 0, odCount: 0, dashNear: 0, bossKills: 0, bossN: 0, boss: null, bossT: TUNE.bossFirst,
    prestige, missions: missions.map((m) => ({ ...m, done: false })), mutators: mutators.filter((id) => MUTATOR_BY_ID[id]), legendTaken: 0,
    pace: [0], paceT: TUNE.paceStep, track: [], trackT: 0,
    zone: 0, zone0: 0, zoneT: TUNE.zoneEvery, zoneStart: -10, pickups: [], powT: TUNE.powerFirst, buffs: {}, powerGot: 0,
    xp: 0, level: 1, xpNext: xpFor(1), pendingLevels: 0, rerolls: meta.reroll || 0,
    // meta 'starter': a free power right at the start; meta 'phoenix': one revival
    startPicks: demo ? 0 : meta.starter || 0, revives: demo ? 0 : meta.phoenix || 0, revived: 0,
    adren: 0, od: 0, odRest: 0, overtime: 0, slow: 0, hitstop: 0, intensity: 1, speedF: 1,
    perks: {}, mods: null, keys: { x: 0, y: 0 },
    hazards: [], sparks: [], queue: [], out: [], fx: newFx(),
    hzT: demo ? 0.4 : 2.2, spT: 0.2, evT: TUNE.firstEvent, shieldT: 0, dashCd: 0, mode, bossPerks: 0,
    over: false, result: null,
    player: { x: W / 2, y: H * 0.62, tx: W / 2, ty: H * 0.62, r: TUNE.playerR, inv: 0, shield: 0, lives: 1, trail: [], dir: { x: 0, y: -1 }, dashT: 0, dashGrace: 0 },
  };
  recompute(run);
  run.pendingLevels = run.startPicks;
  run.bossT = TUNE.bossFirst / run.mods.bossRate;
  (MODES[mode] || MODES.normal).setup(run);
  if (stage) {
    // a journey stage: its own pace, zone, hazards and bosses; it stays in its zone
    run.stage = stage; run.stars = 0;
    run.t = run.t0 = stage.t0 || 0; run.paceT = run.t + TUNE.paceStep; run.trackT = run.t;
    run.zone = run.zone0 = stage.zone || 0; run.zoneT = Infinity; run.zoneStart = -10;
    run.only = stage.only || null;
    run.limit = stage.limit || 0;
    run.bossT = stage.bossAt ?? Infinity;
    if (stage.events === false) run.evT = Infinity;
    if (stage.bountyEvery) run.bountyT = 2.5; // the first bounty comes quickly
    for (const id of stage.perks || []) run.perks[id] = (run.perks[id] || 0) + 1; // powers the stage gives
    if (stage.perks) recompute(run);
  }
  run.player.shield = run.mods.shieldMax;
  run.player.lives = run.mods.lives;
  if (!demo) for (let i = 0; i < 6; i++) addSpark(run, run.rng.range(40, W - 40), run.rng.range(H * 0.3, H * 0.85), false); // before anything the player does
  return run;
}

export function step(run, dt) {
  updateFx(run.fx, dt);
  if (run.over || waitsForPick(run)) return;
  if (run.hitstop > 0) { run.hitstop -= dt; return; }
  const p = run.player, m = run.mods;

  // Close calls slow the world for a moment; overdrive slows it too. The player always moves at full speed.
  if (run.slow > 0) run.slow -= dt;
  const wdt = dt * (run.slow > 0 ? TUNE.slowScale : 1) * (run.od > 0 ? TUNE.odScale : 1) * m.worldSpeed * (run.buffs.slow > 0 ? 0.55 : 1);
  for (const id in run.buffs) if (run.buffs[id] > 0) { run.buffs[id] -= dt; if (run.buffs[id] <= 0) { delete run.buffs[id]; emit(run, 'powerEnd', { id }); } }
  run.t += wdt;
  run.intensity = 1 + run.t * TUNE.intensityPerSec;
  run.speedF = Math.min(2.3, 0.85 + run.t / 80);
  // overtime: 0 until TUNE.overtimeAt, then +1 per minute (see config.js)
  if (modeOf(run).overtime && !run.demo && run.t >= TUNE.overtimeAt) {
    if (!run.overtime) emit(run, 'overtime');
    run.overtime = Math.max(0.001, (run.t - TUNE.overtimeAt) / 60);
    run.speedF = Math.min(2.7, run.speedF + 0.1 * run.overtime);
  }

  movePlayer(run, dt);
  record(run);

  if (p.inv > 0) p.inv -= dt;
  if (run.dashCd > 0) run.dashCd -= dt;
  if (p.dashGrace > 0) p.dashGrace -= dt;
  if (run.od > 0) { run.od -= dt; if (run.od <= 0) { run.od = 0; run.odRest = TUNE.odRest; emit(run, 'odEnd'); } }
  if (run.odRest > 0) run.odRest -= dt;
  if (run.combo > 0) {
    run.comboT -= wdt;
    if (run.comboT <= 0) {
      if (run.combo >= 10) emit(run, 'comboLost', { combo: run.combo });
      // legendary 'unbroken': the combo is only halved
      if (m.comboKeep && run.combo >= 4) { run.combo = Math.floor(run.combo * m.comboKeep); run.comboT = m.comboWin; }
      else { run.combo = 0; run.lastMs = 0; }
    }
  }
  if (p.shield < m.shieldMax) {
    run.shieldT += dt;
    if (run.shieldT >= m.shieldRegen * (1 + 0.5 * run.overtime)) { run.shieldT = 0; p.shield++; emit(run, 'shieldUp'); fxRing(run.fx, p.x, p.y, '125,249,255', 40, 0.4, 3); }
  } else run.shieldT = 0;

  // spawning (the timers carry their overshoot: fast and slow phones keep the same timetable)
  run.hzT -= wdt;
  if (run.hzT <= 0) {
    const r = draw(run, 'hazard');
    run.hzT += (Math.max(TUNE.minHazardEvery, TUNE.hazardEvery / Math.pow(run.intensity, 0.9)) * r.range(0.7, 1.3)) / m.hazardRate / (1 + 0.2 * run.overtime) * (2 - openRamp(run)); // the calm start: half as often
    if (run.hazards.length < 60 + Math.min(60, 15 * run.overtime) && (!run.boss || r() < 0.3)) spawnHazard(run, undefined, r); // calmer during a boss
  }
  run.spT -= wdt;
  if (run.spT <= 0) {
    const r = draw(run, 'spark');
    run.spT += TUNE.sparkEvery * r.range(0.6, 1.4) * modeOf(run).sparkEvery;
    if (run.sparks.length < TUNE.maxSparks) addSpark(run, r.range(30, run.W - 30), r.range(110, run.H - 60), undefined, r);
  }
  if (!run.demo && !run.boss) {
    run.evT -= wdt;
    if (run.evT <= 0) { run.evT += TUNE.eventEvery; startEvent(run); }
    run.bossT -= wdt;
    if (run.bossT <= 0) spawnBoss(run);
  }
  if (!run.demo) {
    run.zoneT -= wdt;
    // a boss fight is finished first; no new zone in the last second of a timed run (it would only be rounding luck)
    if (run.zoneT <= 0 && !run.boss && !(run.limit && run.limit - (run.t - run.t0) < 1)) nextZone(run);
    run.powT -= wdt;
    if (run.powT <= 0) {
      const r = draw(run, 'pickup');
      run.powT += (TUNE.powerEvery * r.range(0.75, 1.25) * modeOf(run).powerEvery) / m.powerRate;
      spawnPickup(run, undefined, r);
    }
    // journey stages with bounties: one every few seconds
    // ... and with the perk 'hunter'
    const huntEvery = run.stage?.bountyEvery || modeOf(run).bountyEvery || (m.hunter ? TUNE.huntEvery : 0);
    if (huntEvery) { run.bountyT ??= 6; if ((run.bountyT -= wdt) <= 0) { run.bountyT = huntEvery; startEvent(run, 'bounty'); } }
    for (const q of run.pickups) updatePickup(run, q, dt, wdt);
    run.pickups = run.pickups.filter((q) => !q.dead);
  }
  for (let i = run.queue.length - 1; i >= 0; i--) {
    if (run.queue[i].at > run.t) continue;
    const q = run.queue.splice(i, 1)[0];
    // a wave a boss was still firing ends with it
    if (!q.boss || (run.boss === q.boss && q.boss.phase !== 'leave')) q.fn(run);
  }

  // perk 'slowfield': moving things near the player are slowed down
  for (const h of run.hazards) {
    if (h.dead) continue; // destroyed a moment ago (a blast earlier in this step)
    if (run.over) break; // the last hit: nothing happens after it
    // a snake or a pair of orbiters is slowed as one, so it does not come apart
    const slowed = m.fieldSlow && h.kind === 'body' && (h.group || [h]).some((g) => !g.dead && Math.hypot(g.x - p.x, g.y - p.y) < m.fieldR);
    updateHazard(run, h, slowed ? wdt * (1 - m.fieldSlow) : wdt);
  }
  if (m.orbits && !run.over) updateOrbs(run, dt);
  run.hazards = run.hazards.filter((h) => !h.dead);
  if (run.over) return;
  if (run.boss) updateBoss(run, run.boss, wdt);
  if (run.over) return; // the boss's touch, or its escape in the boss rush
  run.quiet = isQuiet(run) ? (run.quiet || 0) + dt : 0;
  for (const s of run.sparks) updateSpark(run, s, dt, wdt);
  run.sparks = run.sparks.filter((s) => !s.dead);
  checkMissions(run);
  if (run.stage && !run.over) checkStage(run);
  // a run with a time limit (blitz, some journey stages) ends when the time is up; stars reached so far count
  if (run.limit && !run.over && run.t - run.t0 >= run.limit) timeUp(run);
}

// journey: a star for each target reached; the third one wins the stage
function checkStage(run) {
  const n = starsOf(run.stage, run);
  if (n > run.stars) {
    run.stars = n;
    emit(run, 'star', { n });
    const p = run.player;
    fxRing(run.fx, p.x, p.y, '255,210,63', 160, 0.6, 8);
    burst(run.fx, p.x, p.y, '255,210,63', 30, 320, 3);
    if (n >= 3) win(run);
  }
}

function record(run) {
  while (run.t >= run.paceT) { run.pace.push(Math.round(run.score)); run.paceT += TUNE.paceStep; }
  while (run.t >= run.trackT && run.trackT <= TUNE.trackMax) {
    const p = run.player;
    run.track.push(Math.round((p.x / run.W) * 1000), Math.round((p.y / run.H) * 1000));
    run.trackT += TUNE.trackStep;
  }
}

function movePlayer(run, dt) {
  const p = run.player, k = run.keys;
  if (p.dashT > 0) {
    p.dashT -= dt;
    p.x = clamp(p.x + p.dir.x * TUNE.dashSpeed * dt, 12, run.W - 12);
    p.y = clamp(p.y + p.dir.y * TUNE.dashSpeed * dt, 12, run.H - 12);
    p.tx = p.x; p.ty = p.y;
    p.trail.push(p.x, p.y);
    if (p.trail.length > 28) p.trail.splice(0, 2);
    return;
  }
  if (k.x || k.y) { p.tx += k.x * (run.mods.mirror ? -1 : 1) * 520 * dt; p.ty += k.y * 520 * dt; }
  p.tx = clamp(p.tx, 12, run.W - 12);
  p.ty = clamp(p.ty, 12, run.H - 12);
  const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy), max = run.mods.speed * dt;
  if (d > max) { p.x += (dx / d) * max; p.y += (dy / d) * max; } else { p.x = p.tx; p.y = p.ty; }
  if (d > 2) { p.dir.x = dx / d; p.dir.y = dy / d; } // the dash goes where the player last moved
  p.trail.push(p.x, p.y);
  if (p.trail.length > 28) p.trail.splice(0, 2);
}

// A short burst of speed in the direction of movement. Hazards touched during it are passed through,
// and that counts as a close call.
export function dash(run) {
  const p = run.player;
  if (run.over || waitsForPick(run) || run.dashCd > 0 || run.demo || run.mods.noDash) return false;
  run.dashCd = run.mods.dashCd;
  run.dashes = (run.dashes || 0) + 1;
  p.dashT = TUNE.dashTime;
  p.dashGrace = TUNE.dashTime + TUNE.dashGrace;
  emit(run, 'dash');
  burst(run.fx, p.x, p.y, '125,249,255', 14, 180, 3);
  fxRing(run.fx, p.x, p.y, '125,249,255', 36, 0.25, 3);
  return true;
}
