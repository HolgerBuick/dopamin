// One run of the game: pure simulation, no DOM or audio. main.js feeds input and reads `run.out`
// (events for sound, banners and vibration); render.js draws the run.
import { BASE, TUNE } from './config.js';
import { PERKS, PERK_BY_ID, RARITY_WEIGHT } from './content/perks.js';
import { HAZARDS, HAZARD_BY_ID, body, openRamp } from './content/hazards.js';
import { EVENTS } from './content/events.js';
import { BOSSES, PATTERNS } from './content/bosses.js';
import { MISSION_BY_ID } from './content/missions.js';
import { MUTATOR_BY_ID, mutatorBonus } from './content/mutators.js';
import { META, ASCENT_BONUS } from './content/meta.js';
import { zoneOf } from './content/zones.js';
import { DEATH_BY_ID } from './content/deaths.js';
import { lexOf } from './content/lexicon.js';
import { starsOf } from './content/journey.js';
import { POWERUPS, POWER_BY_ID } from './content/powerups.js';
import { makeRng } from './rng.js';
import { newFx, updateFx, burst, text, ring as fxRing, flash } from './fx.js';
import { clamp } from './util.js';

export const MILESTONES = [10, 25, 50, 100, 200];
export const xpFor = (l) => Math.round(TUNE.xpBase + TUNE.xpStep * (l - 1) + 0.8 * (l - 1) ** 2);
// Replays: `pace` is the score every TUNE.paceStep seconds, `track` the path as x,y pairs (0..1000 of the screen)
// every TUNE.trackStep seconds. These read them at any time t, in between by straight lines.
function lerpAt(arr, i, stride, k) {
  const a = Math.min(Math.floor(i), arr.length / stride - 1), b = Math.min(a + 1, arr.length / stride - 1), f = Math.min(1, i - a);
  return arr[a * stride + k] + (arr[b * stride + k] - arr[a * stride + k]) * f;
}
export const paceAt = (pace, t) => (pace?.length ? lerpAt(pace, t / TUNE.paceStep, 1, 0) : 0);
export function ghostAt(track, t, W, H) {
  if (!track?.length || t / TUNE.trackStep > track.length / 2 - 1) return null; // the ghost's run ended
  const i = t / TUNE.trackStep;
  return { x: (lerpAt(track, i, 2, 0) / 1000) * W, y: (lerpAt(track, i, 2, 1) / 1000) * H };
}

export const multiplier = (run) => (1 + Math.min(run.combo, 180) * 0.05) * (run.od > 0 ? 2 : 1) * run.mods.scoreMult * (run.buffs?.double > 0 ? 2 : 1);
// Crystals for a run. Points grow very fast (combo, overdrive and value multiply), so they only count by their
// logarithm: a run of a minute brings about 30, a strong run of four minutes about 100, ten minutes about 250.
// Mutators add their bonus on top.
export const scoreLog = (score) => Math.log2(1 + Math.max(0, score) / 2000);
export const crystalParts = (run) => ({
  score: Math.round(6 * scoreLog(run.score)), time: Math.round((run.t - (run.t0 || 0)) / 6), level: run.level, boss: run.bossKills * 12,
});
export const crystalsFor = (run) => {
  const c = crystalParts(run);
  return Math.round((c.score + c.time + c.level + c.boss) * (1 + mutatorBonus(run.mutators)) * (1 + ASCENT_BONUS * (run.prestige || 0)));
};

const emit = (run, type, data = {}) => run.out.push({ type, ...data });
const OVERTIME_MODES = ['normal', 'daily', 'weekly', 'rush'];
// Does the run stand still for a choice of powers? A level-up never stops it by itself: the power waits until the
// player opens the cards (main.js: the ⚡ button, a natural break). While the cards are open (run.choosing) it stands
// still, and so it does for the free start power and a boss rush reward, which are chosen at once.
export const waitsForPick = (run) => run.pendingLevels > 0 && (run.choosing || run.startPicks > 0 || run.bossPerks > 0);

// missions: today's missions not yet done ({ id, target, ... }); they are checked during the run.
// mutators: ids from content/mutators.js chosen for this run.
// mode: 'normal', 'daily' (same as normal, the seed makes it the same for everybody) or 'rush' (boss rush: one boss
// after another, a free power after each one, no zones or events; a boss that escapes hurts), 'weekly', 'tutorial'
// 'blitz' (60 s score attack: more sparks and power-ups, a zone every 20 s, bounties; it ends when the time is up)
// or 'journey' with `stage` (content/journey.js: a goal with three stars; reaching the third ends the run as won).
// prestige: how often the player ascended (content/meta.js ascend): more crystals per run
export function createRun({ W = 390, H = 800, seed = Date.now(), meta = {}, demo = false, missions = [], mutators = [], mode = 'normal', stage = null, prestige = 0 } = {}) {
  const run = {
    W, H, demo, meta, rng: makeRng(seed), t: 0,
    score: 0, combo: 0, comboT: 0, maxCombo: 0, lastMs: 0, near: 0, smashed: 0, sparksGot: 0,
    goldGot: 0, bounties: 0, odCount: 0, dashNear: 0, bossKills: 0, bossN: 0, boss: null, bossT: TUNE.bossFirst,
    prestige, missions: missions.map((m) => ({ ...m, done: false })), mutators: mutators.filter((id) => MUTATOR_BY_ID[id]), legendTaken: 0,
    pace: [0], paceT: TUNE.paceStep, track: [], trackT: 0,
    zone: 0, zoneT: TUNE.zoneEvery, zoneStart: -10, pickups: [], powT: TUNE.powerFirst, buffs: {}, powerGot: 0,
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
  run.bossT = mode === 'rush' ? TUNE.rushFirst : TUNE.bossFirst / run.mods.bossRate;
  if (mode === 'rush') { run.evT = Infinity; run.zoneT = Infinity; }
  if (mode === 'blitz') {
    run.limit = TUNE.blitzTime; run.t = run.t0 = TUNE.blitzT0; run.paceT = run.t + TUNE.paceStep; run.trackT = run.t;
    run.zoneT = TUNE.blitzZone; run.bossT = Infinity; run.powT = 2; run.evT = 8; run.bountyT = 5;
  }
  if (stage) {
    // a journey stage: its own pace, zone, hazards and bosses; it stays in its zone
    run.stage = stage; run.stars = 0;
    run.t = run.t0 = stage.t0 || 0; run.paceT = run.t + TUNE.paceStep; run.trackT = run.t;
    run.zone = stage.zone || 0; run.zoneT = Infinity; run.zoneStart = -10;
    run.only = stage.only || null;
    run.limit = stage.limit || 0;
    run.bossT = stage.bossAt ?? Infinity;
    if (stage.events === false) run.evT = Infinity;
    if (stage.bountyEvery) run.bountyT = 2.5; // the first bounty comes quickly
    for (const id of stage.perks || []) run.perks[id] = (run.perks[id] || 0) + 1; // powers the stage gives
    if (stage.perks) recompute(run);
  }
  // the training (content/tutorial.js) sends everything itself: nothing comes on its own, no levels
  if (mode === 'tutorial') { run.pendingLevels = run.startPicks = run.revives = 0; run.evT = run.zoneT = run.bossT = run.powT = run.hzT = Infinity; run.xpNext = Infinity; run.missions = []; }
  run.player.shield = run.mods.shieldMax;
  run.player.lives = run.mods.lives;
  if (!demo) for (let i = 0; i < 6; i++) addSpark(run, run.rng.range(40, W - 40), run.rng.range(H * 0.3, H * 0.85), false);
  return run;
}

// run.mods = BASE changed by meta upgrades, then by the perks taken this run.
export function recompute(run) {
  const m = { ...BASE };
  for (const u of META) { const l = Math.min(run.meta[u.id] || 0, u.max); if (l > 0) u.mod(m, l); }
  for (const id of run.mutators) MUTATOR_BY_ID[id].mod(m);
  for (const [id, n] of Object.entries(run.perks)) for (let i = 0; i < n; i++) PERK_BY_ID[id].mod(m);
  run.mods = m;
}

export function step(run, dt) {
  updateFx(run.fx, dt);
  if (run.over || waitsForPick(run)) return;
  if (run.hitstop > 0) { run.hitstop -= dt; return; }
  const p = run.player, m = run.mods, rng = run.rng;

  // Close calls slow the world for a moment; overdrive slows it too. The player always moves at full speed.
  if (run.slow > 0) run.slow -= dt;
  const wdt = dt * (run.slow > 0 ? TUNE.slowScale : 1) * (run.od > 0 ? TUNE.odScale : 1) * m.worldSpeed * (run.buffs.slow > 0 ? 0.55 : 1);
  for (const id in run.buffs) if (run.buffs[id] > 0) { run.buffs[id] -= dt; if (run.buffs[id] <= 0) { delete run.buffs[id]; emit(run, 'powerEnd', { id }); } }
  run.t += wdt;
  run.intensity = 1 + run.t * TUNE.intensityPerSec;
  run.speedF = Math.min(2.3, 0.85 + run.t / 80);
  // overtime: 0 until TUNE.overtimeAt, then +1 per minute (see config.js)
  if (OVERTIME_MODES.includes(run.mode) && !run.demo && run.t >= TUNE.overtimeAt) {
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

  // spawning
  run.hzT -= wdt;
  if (run.hzT <= 0) {
    run.hzT = (Math.max(TUNE.minHazardEvery, TUNE.hazardEvery / Math.pow(run.intensity, 0.9)) * rng.range(0.7, 1.3)) / m.hazardRate / (1 + 0.2 * run.overtime) * (2 - openRamp(run)); // the calm start: half as often
    if (run.hazards.length < 60 + Math.min(60, 15 * run.overtime) && (!run.boss || rng() < 0.3)) spawnHazard(run); // calmer during a boss
  }
  run.spT -= wdt;
  if (run.spT <= 0) {
    run.spT = TUNE.sparkEvery * rng.range(0.6, 1.4) * (run.mode === 'blitz' ? 0.55 : 1);
    if (run.sparks.length < TUNE.maxSparks) addSpark(run, rng.range(30, run.W - 30), rng.range(110, run.H - 60));
  }
  if (!run.demo && !run.boss) {
    run.evT -= wdt;
    if (run.evT <= 0) { run.evT = TUNE.eventEvery; startEvent(run); }
    run.bossT -= wdt;
    if (run.bossT <= 0) spawnBoss(run);
  }
  if (!run.demo) {
    run.zoneT -= wdt;
    if (run.zoneT <= 0 && !run.boss) nextZone(run); // a boss fight is finished first
    run.powT -= wdt;
    if (run.powT <= 0) { run.powT = (TUNE.powerEvery * rng.range(0.75, 1.25) * (run.mode === 'blitz' ? 0.4 : 1)) / m.powerRate; spawnPickup(run); }
    // journey stages with bounties: one every few seconds
    // ... and with the perk 'hunter'
    const huntEvery = run.stage?.bountyEvery || (run.mode === 'blitz' ? TUNE.blitzBounty : 0) || (m.hunter ? TUNE.huntEvery : 0);
    if (huntEvery) { run.bountyT ??= 6; if ((run.bountyT -= wdt) <= 0) { run.bountyT = huntEvery; startEvent(run, 'bounty'); } }
    for (const q of run.pickups) updatePickup(run, q, dt, wdt);
    run.pickups = run.pickups.filter((q) => !q.dead);
  }
  for (let i = run.queue.length - 1; i >= 0; i--) {
    if (run.queue[i].at <= run.t) run.queue.splice(i, 1)[0].fn(run);
  }

  // perk 'slowfield': moving things near the player are slowed down
  for (const h of run.hazards) {
    if (h.dead) continue; // destroyed a moment ago (a blast earlier in this step)
    if (run.over) break; // the last hit: nothing happens after it
    const slowed = m.fieldSlow && h.kind === 'body' && Math.hypot(h.x - p.x, h.y - p.y) < m.fieldR;
    updateHazard(run, h, slowed ? wdt * (1 - m.fieldSlow) : wdt);
  }
  if (m.orbits) updateOrbs(run, dt);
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

// A quiet moment: nothing dangerous near the player, no laser or shock wave on the field, no boss, no overdrive.
// main.js opens waiting power cards in one (run.quiet: seconds it has lasted), so a choice never comes in a rush.
const QUIET_R = 120;
function isQuiet(run) {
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

// perk 'orbit': satellites circle the player and smash what they touch, then recharge for a moment
function updateOrbs(run, dt) {
  const p = run.player, n = run.mods.orbits;
  if (run.orbs?.length !== n) run.orbs = Array.from({ length: n }, () => ({ x: p.x, y: p.y, cd: 0 }));
  run.orbA = (run.orbA || 0) + dt * 3.4;
  run.orbs.forEach((o, k) => {
    const a = run.orbA + (k * Math.PI * 2) / n;
    o.x = p.x + Math.cos(a) * 48; o.y = p.y + Math.sin(a) * 48;
    if (o.cd > 0) { o.cd -= dt; return; }
    const h = run.hazards.find((x) => !x.dead && x.kind === 'body' && Math.hypot(x.x - o.x, x.y - o.y) < x.r + 7);
    if (!h) return;
    h.nearDone = true;
    smash(run, h);
    o.cd = run.mods.orbitCd;
    run.orbSmashed = (run.orbSmashed || 0) + 1;
  });
}

function record(run) {
  while (run.t >= run.paceT) { run.pace.push(Math.round(run.score)); run.paceT += TUNE.paceStep; }
  while (run.t >= run.trackT && run.trackT <= TUNE.trackMax) {
    const p = run.player;
    run.track.push(Math.round((p.x / run.W) * 1000), Math.round((p.y / run.H) * 1000));
    run.trackT += TUNE.trackStep;
  }
}

function checkMissions(run) {
  for (const m of run.missions) {
    if (!m.done && MISSION_BY_ID[m.id].stat(run) >= m.target) { m.done = true; emit(run, 'mission', { mission: m }); }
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

// The zone changes how often each hazard comes (zones.js weights). A builder may return several hazards.
export function spawnHazard(run, id) {
  const pool = HAZARDS.filter((h) => (run.only ? run.only.includes(h.id) : run.t >= h.from) && (!run.demo || h.demo)), zw = zoneOf(run.zone).weights;
  const def = id ? HAZARD_BY_ID[id] : run.rng.weighted(pool, (h) => h.weight * (zw[h.id] ?? 1));
  const made = [].concat(def.spawn(run, run.rng)).map((h) => ({ ...h, type: def.id }));
  for (const h of made) addHazard(run, h);
  return made[0];
}

// ---------- zones ----------
// The next zone: everything on the screen bursts into points, then new colours, music and hazard mix.
export function nextZone(run) {
  run.zone++;
  run.zoneT = run.mode === 'blitz' ? TUNE.blitzZone : TUNE.zoneEvery;
  run.zoneStart = run.t;
  let n = 0;
  for (const h of run.hazards) {
    if (h.kind === 'body') { burst(run.fx, h.x, h.y, '255,255,255', 8, 220, 3); n++; }
    h.dead = true; h.nearDone = true;
  }
  run.hazards = [];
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
const fmtPts = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// ---------- power-ups ----------
export function spawnPickup(run, id) {
  const rng = run.rng, p = run.player;
  const def = id ? POWER_BY_ID[id] : rng.weighted(POWERUPS, (x) => x.weight);
  let x, y, tries = 0;
  do { x = rng.range(40, run.W - 40); y = rng.range(150, run.H - 70); } while (Math.hypot(x - p.x, y - p.y) < 130 && ++tries < 10);
  const q = { id: def.id, x, y, life: TUNE.powerLife, max: TUNE.powerLife, born: 0 };
  run.pickups.push(q);
  emit(run, 'powerSpawn', { id: def.id });
  return q;
}

function updatePickup(run, q, dt, wdt) {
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

function addHazard(run, h) {
  const k = run.mods.hazardSize; // mutator 'giants' (boss bullets stay as they are)
  if (k !== 1 && h.type !== 'bullet' && h.type !== 'seeker') { if (h.kind === 'body') h.r *= k; else h.w *= k; }
  run.hazards.push(h);
  if (h.kind !== 'body' && !run.demo) emit(run, 'warn');
}

const eventApi = (run) => ({
  bullet: (x, y, a, speed, extra) => addHazard(run, { kind: 'body', type: 'bullet', x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r: 7, ttl: 9, entered: true, ...extra }),
  add: (h) => addHazard(run, h),
  spark: (x, y, gold) => addSpark(run, x, y, gold),
  later: (s, fn) => run.queue.push({ at: run.t + s, fn }),
});

// `id` starts a certain event; without it one is chosen at random.
export function startEvent(run, id) {
  const pool = EVENTS.filter((e) => run.t >= e.from);
  const ev = id ? EVENTS.find((e) => e.id === id) : pool.length && run.rng.weighted(pool, (e) => e.weight);
  if (!ev || run.over) return;
  emit(run, 'event', { id: ev.id });
  ev.run(run, run.rng, eventApi(run));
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

// The splitter bursts: six shards fly outwards from where it was – step between two of them
function splitBurst(run, h) {
  h.dead = true;
  finishClose(run, h);
  const off = run.rng() * Math.PI * 2, sp = 170 * run.speedF;
  for (let i = 0; i < 6; i++) {
    const a = off + (i * Math.PI * 2) / 6;
    addHazard(run, body(h.x, h.y, Math.cos(a) * sp, Math.sin(a) * sp, 7, { type: 'splitter', shard: true, entered: true, ttl: 6 }));
  }
  burst(run.fx, h.x, h.y, '255,70,110', 16, 240, 3);
  fxRing(run.fx, h.x, h.y, '255,70,110', 50, 0.3, 4);
  emit(run, 'split');
}

function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function updateHazard(run, h, dt) {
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
        addHazard(run, { kind: 'ring', type: 'ring', x: h.x, y: h.y, t: 0, warn: 0, R: 8, maxR: h.blast, speed: 420, w: 14 });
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
      inside = h.x > -h.r && h.x < run.W + h.r && h.y > -h.r && h.y < run.H + h.r;
      if (inside) h.entered = true;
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

// A close call counts when a hazard was near and is gone again without touching.
function finishClose(run, h) {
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

function bumpCombo(run, n) {
  run.combo += n;
  run.comboT = run.mods.comboWin;
  if (run.combo > run.maxCombo) run.maxCombo = run.combo;
  for (const ms of MILESTONES) {
    if (run.lastMs < ms && run.combo >= ms) {
      run.lastMs = ms;
      // the first time in a run a combo reaches this mark is a big moment; the same mark again is a small one
      const first = ms > (run.msTop || 0);
      if (first) run.msTop = ms;
      emit(run, 'milestone', { n: ms, first });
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
  text(run.fx, p.x, p.y - 8, '+' + pts, '#ffffff', 15);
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

function contact(run, h) {
  const p = run.player, fx = run.fx;
  if (h.bounty) { if (!(h.safe > 0)) catchBounty(run, h); return; } // the small ones fly off a moment before they count
  if (p.dashGrace > 0 && run.od <= 0) { h.close = true; h.dashed = true; return; }
  if (run.buffs.ghost > 0 && run.od <= 0) { h.close = true; return; } // power-up 'ghost': through everything
  h.hit = true; h.close = false;
  if (run.od > 0) { if (h.kind === 'body') smash(run, h); return; }
  if (p.inv > 0) return;
  if (h.kind === 'body') { h.dead = true; burst(fx, h.x, h.y, '255,55,85', 20, 300, 3); }
  run.lastHit = lexOf(h); // shown on the over screen when it was the last hit
  hurtPlayer(run);
}

// The player is hit: the shield takes it, else a life.
function hurtPlayer(run) {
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

function smash(run, h) {
  if (h.bounty) { catchBounty(run, h); return; }
  h.dead = true;
  run.smashed++;
  bumpCombo(run, 1);
  const pts = Math.round(25 * run.mods.value * multiplier(run));
  run.score += pts;
  burst(run.fx, h.x, h.y, '130,180,255', 24, 380, 4);
  burst(run.fx, h.x, h.y, '255,255,255', 8, 250, 2);
  text(run.fx, h.x, h.y, '+' + pts, '#ffd23f', 22);
  run.fx.shake = Math.max(run.fx.shake, 7);
  run.hitstop = Math.max(run.hitstop, 0.025);
  emit(run, 'smash');
  if (run.mods.goldenTouch) addSpark(run, h.x, h.y, true);
  else if (run.rng() < 0.5) addSpark(run, h.x, h.y, run.rng() < 0.15);
  // legendary 'meltdown': in overdrive a smashed hazard blows up its neighbours (one step, no endless chain)
  if (run.mods.odBlast && run.od > 0 && !h.blasted) {
    fxRing(run.fx, h.x, h.y, '255,120,40', 90, 0.35, 6);
    for (const o of run.hazards) if (!o.dead && o.kind === 'body' && !o.bounty && Math.hypot(o.x - h.x, o.y - h.y) < 90) { o.blasted = true; smash(run, o); }
  }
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
    h.vx += run.rng.range(-1, 1) * 400 * dt; h.vy += run.rng.range(-1, 1) * 400 * dt; // a little jinking
    const sp = Math.hypot(h.vx, h.vy) || 1, want = clamp(sp, h.small ? 280 : 200, h.small ? 420 : 330);
    h.vx *= want / sp; h.vy *= want / sp;
    if (h.entered) {
      const m = h.r + 6;
      if ((h.x < m && h.vx < 0) || (h.x > run.W - m && h.vx > 0)) h.vx = -h.vx;
      if ((h.y < 130 && h.vy < 0) || (h.y > run.H - m && h.vy > 0)) h.vy = -h.vy;
    }
  }
}

// Caught: points, a combo boost and a shower of golden sparks.
function catchBounty(run, h) {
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
      stay: 5, stay0: 5, ttl: 12, entered: true, nearDone: true, safe: 0.35 });
  }
}

// Blast everything near the player away (epic perk).
function nova(run) {
  const p = run.player;
  for (const h of run.hazards) {
    if (h.dead) continue;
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

function makeResult(run) {
  return {
    score: run.score, time: run.t - (run.t0 || 0), level: run.level, maxCombo: run.maxCombo, near: run.near, smashed: run.smashed, bossKills: run.bossKills,
    sparks: run.sparksGot, gold: run.goldGot, dashNear: run.dashNear, od: run.odCount, legend: run.legendTaken,
    mutators: run.mutators.length, bonus: mutatorBonus(run.mutators), prestige: run.prestige, crystals: crystalsFor(run), why: crystalParts(run), overtime: Math.ceil(run.overtime), mode: run.mode, revived: run.revived,
    pace: [...run.pace, Math.round(run.score)], track: run.track, zone: run.zone + 1, powerups: run.powerGot,
    stars: run.stars || 0, won: !!run.won, bounties: run.bounties, timeUp: !!run.timeUp, gaveUp: !!run.gaveUp,
    killer: run.won || run.timeUp || run.gaveUp ? null : run.lastHit || null,
  };
}

// a journey stage with all three stars: the run ends as a win
function win(run) {
  const p = run.player;
  run.over = true; run.won = true;
  checkMissions(run);
  run.result = makeResult(run);
  for (const h of run.hazards) { if (h.kind === 'body') burst(run.fx, h.x, h.y, '255,255,255', 6, 200, 3); h.dead = true; }
  run.hazards = [];
  burst(run.fx, p.x, p.y, '255,210,63', 90, 520, 5);
  burst(run.fx, p.x, p.y, '255,255,255', 50, 340, 3);
  fxRing(run.fx, p.x, p.y, '255,210,63', 480, 1.1, 18);
  flash(run.fx, '255,210,63', 0.7);
  run.fx.shake = 16;
  emit(run, 'win');
}

// a journey stage's time limit is reached: the run ends calmly, the stars so far are kept
function timeUp(run) {
  run.over = true; run.timeUp = true;
  checkMissions(run);
  run.result = makeResult(run);
  for (const h of run.hazards) { if (h.kind === 'body') burst(run.fx, h.x, h.y, '255,255,255', 5, 180, 3); h.dead = true; }
  run.hazards = [];
  fxRing(run.fx, run.player.x, run.player.y, '125,249,255', 300, 0.8, 10);
  emit(run, 'timeUp');
}

// The player ends the run from the pause screen: it counts like any other end (what it earned is kept – losing a
// run's crystals for leaving would punish stopping, and stopping should always be fine).
export function giveUp(run) {
  if (run.over) return;
  run.over = true; run.gaveUp = true;
  checkMissions(run);
  run.result = makeResult(run);
  for (const h of run.hazards) h.dead = true;
  fxRing(run.fx, run.player.x, run.player.y, '125,249,255', 260, 0.7, 8);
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

// ---------- bosses ----------
const nextBossIn = (run) => (run.mode === 'rush' ? TUNE.rushBreak : run.stage ? run.stage.bossEvery ?? Infinity : TUNE.bossEvery / run.mods.bossRate);

export function spawnBoss(run) {
  const def = BOSSES[run.bossN % BOSSES.length], n = run.bossN++;
  const hp = def.hp + n * 3;
  run.boss = { def, x: run.W / 2, y: -60, r: 42, hp, maxHp: hp, t: 0, patT: 2, pi: 0, inv: 0, hurt: 0, spin: 0, phase: 'enter', life: TUNE.bossTime };
  emit(run, 'boss', { id: def.id });
  flash(run.fx, def.color, 0.4);
  run.fx.shake = Math.max(run.fx.shake, 12);
  return run.boss;
}

function updateBoss(run, b, dt) {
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
    if (run.mode === 'rush' && !run.over) { p.inv = 0; run.lastHit = 'escape'; hurtPlayer(run); } // in the rush an escape costs a shield or a life
    return;
  }
  b.patT -= dt;
  if (b.patT <= 0) {
    PATTERNS[b.def.patterns[b.pi % b.def.patterns.length]](run, b, run.rng, eventApi(run));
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
  if (run.mode === 'rush') { if (perksLeft(run)) { run.bossPerks++; run.pendingLevels++; } else maxedBonus(run); emit(run, 'bossPerk'); }
}

export function addSpark(run, x, y, gold) {
  const rng = run.rng;
  run.sparks.push({
    x: clamp(x, 16, run.W - 16), y: clamp(y, 16, run.H - 16), vx: rng.range(-20, 20), vy: rng.range(-20, 20),
    gold: gold ?? rng() < run.mods.gold, life: TUNE.sparkLife * run.mods.sparkLife, rot: rng() * 6, born: 0,
  });
}

function updateSpark(run, s, dt, wdt) {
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
  text(fx, s.x, s.y - 10, '+' + pts, s.gold ? '#ffd23f' : '#ffffff', s.gold ? 26 : 15 + Math.min(run.combo / 5, 10));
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

// Is there still a power to choose? (rollChoices would offer nothing when every power is at its maximum)
export const perksLeft = (run) => PERKS.some((p) => (run.perks[p.id] || 0) < p.max && (p.rarity !== 'legendary' || p.needs.every((id) => run.perks[id])));
function maxedBonus(run) {
  const p = run.player, pts = Math.round(500 * run.level * run.mods.value);
  run.score += pts;
  if (p.shield < run.mods.shieldMax) p.shield++;
  text(run.fx, p.x, p.y - 40, '+' + pts, '#ffd23f', 26);
}

// Three different perks for a level-up; rarer ones get likelier with the meta upgrade 'luck'.
export function rollChoices(run, n = 3) {
  const luck = run.meta.luck || 0;
  const w = { common: RARITY_WEIGHT.common, rare: RARITY_WEIGHT.rare + luck * 3, epic: RARITY_WEIGHT.epic + luck * 3 };
  const open = (p) => (run.perks[p.id] || 0) < p.max;
  const pool = PERKS.filter((p) => open(p) && p.rarity !== 'legendary');
  // a legendary perk whose two parts are taken is always offered
  const out = PERKS.filter((p) => p.rarity === 'legendary' && open(p) && p.needs.every((id) => run.perks[id])).slice(0, 1).map((p) => p.id);
  while (out.length < n && pool.length) {
    const p = run.rng.weighted(pool, (x) => w[x.rarity]);
    out.push(p.id);
    pool.splice(pool.indexOf(p), 1);
  }
  return out;
}

export function pickPerk(run, id) {
  const def = PERK_BY_ID[id];
  if (!def || (run.perks[id] || 0) >= def.max || run.pendingLevels <= 0) return false;
  run.perks[id] = (run.perks[id] || 0) + 1;
  if (def.rarity === 'legendary') run.legendTaken++;
  if (run.startPicks > 0) run.startPicks--; // the free start power first,
  else if (run.bossPerks > 0) run.bossPerks--; // then a boss rush reward
  recompute(run);
  def.gain?.(run);
  run.pendingLevels--;
  const p = run.player;
  p.inv = Math.max(p.inv, 1);
  fxRing(run.fx, p.x, p.y, '255,210,63', 120, 0.6, 8);
  burst(run.fx, p.x, p.y, '255,210,63', 30, 320, 3);
  return true;
}

export function reroll(run) {
  if (run.rerolls <= 0) return null;
  run.rerolls--;
  return rollChoices(run);
}
