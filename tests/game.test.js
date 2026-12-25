import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRun, step, rollChoices, pickPerk, reroll, xpFor, multiplier, recompute, spawnBoss } from '../src/game.js';
import { PERKS } from '../src/content/perks.js';
import { META, metaCost, buyMeta } from '../src/content/meta.js';
import { EVENTS } from '../src/content/events.js';
import { HAZARDS } from '../src/content/hazards.js';
import { en, de } from '../src/i18n.js';
import { loadSave, writeSave, newSave } from '../src/save.js';

// A run with nothing spawning on its own, so a test can place exactly what it needs.
function quietRun(opts = {}) {
  const run = createRun({ seed: 7, ...opts });
  run.sparks = [];
  run.hzT = run.spT = run.evT = 1e9;
  // most tests want a hit to count at once: no shield (every run has one of its own) unless the test keeps it
  if (!opts.keepShield) { run.player.shield = 0; run.mods.shieldMax = 0; }
  return run;
}
import { TUNE } from '../src/config.js';
const TUNE_OVERTIME = TUNE.overtimeAt;
const tick = (run, seconds) => { for (let i = 0; i < seconds * 60; i++) step(run, 1 / 60); };

test('a long run with a moving bot stays sane and reaches every hazard type', () => {
  const run = createRun({ seed: 42 });
  run.player.lives = 999; // a bot cannot dodge; we want to see the late game
  const seen = new Set();
  for (let i = 0; i < 60 * 200; i++) {
    const t = i / 60;
    run.player.tx = run.W / 2 + Math.cos(t * 1.3) * 150;
    run.player.ty = run.H / 2 + Math.sin(t * 0.9) * 250;
    step(run, 1 / 60);
    if (run.pendingLevels) pickPerk(run, rollChoices(run)[0]);
    for (const h of run.hazards) seen.add(h.type);
    run.out.length = 0;
    assert.ok(Number.isFinite(run.player.x) && Number.isFinite(run.score));
  }
  assert.ok(run.t > 100, 'time passes');
  for (const h of HAZARDS) assert.ok(seen.has(h.id), 'saw ' + h.id);
  assert.ok(run.level > 3, 'levelled up');
  assert.ok(run.hazards.length <= 60);
});

test('standing still gets you killed and gives a result', () => {
  const run = createRun({ seed: 3 });
  for (let i = 0; i < 60 * 300 && !run.over; i++) step(run, 1 / 60);
  assert.ok(run.over);
  assert.ok(run.result.crystals >= 2);
  assert.ok(run.out.some((e) => e.type === 'death'));
});

test('a hazard passing close is a close call: combo, adrenaline, slow motion', () => {
  const run = quietRun();
  const p = run.player;
  run.hazards.push({ kind: 'body', type: 'drifter', x: p.x - 150, y: p.y + 32, vx: 300, vy: 0, r: 12, ttl: 5 });
  let slowSeen = false;
  for (let i = 0; i < 120; i++) { step(run, 1 / 60); if (run.slow > 0) slowSeen = true; }
  assert.equal(run.near, 1);
  assert.ok(run.adren > 0.1);
  assert.ok(run.combo >= 1);
  assert.ok(slowSeen);
  assert.equal(p.lives, 1);
});

test('a hit takes the shield first, then the life', () => {
  assert.equal(createRun({ seed: 1 }).player.shield, 1, 'every run starts with one shield');
  assert.equal(createRun({ seed: 1, meta: { shield: 1 } }).player.shield, 2, 'the upgrade adds a second');
  assert.equal(createRun({ seed: 1, meta: { shield: 5 } }).player.shield, 2, 'levels over the maximum do not count');
  const run = quietRun({ keepShield: true });
  const p = run.player;
  assert.equal(p.shield, 1);
  run.hazards.push({ kind: 'body', type: 'drifter', x: p.x, y: p.y, vx: 0, vy: 0, r: 12, ttl: 5 });
  tick(run, 0.2);
  assert.equal(p.shield, 0);
  assert.equal(p.lives, 1);
  tick(run, 1.5);
  run.mods.shieldRegen = 1e9;
  run.hazards.push({ kind: 'body', type: 'drifter', x: p.x, y: p.y, vx: 0, vy: 0, r: 12, ttl: 5 });
  tick(run, 0.2);
  assert.ok(run.over);
});

test('overdrive starts when adrenaline is full and smashes hazards', () => {
  const run = quietRun();
  const p = run.player;
  run.adren = 0.95;
  run.hazards.push({ kind: 'body', type: 'drifter', x: p.x - 150, y: p.y + 32, vx: 300, vy: 0, r: 12, ttl: 5 });
  tick(run, 1);
  assert.ok(run.od > 0, 'overdrive on');
  assert.equal(run.adren, 0);
  run.hazards.push({ kind: 'body', type: 'drifter', x: p.x, y: p.y, vx: 0, vy: 0, r: 12, ttl: 5 });
  tick(run, 0.2);
  assert.equal(run.smashed, 1);
  assert.equal(p.lives, 1);
  assert.ok(multiplier(run) >= 2);
});

test('lasers and rings warn first and hurt only when active', () => {
  const run = quietRun();
  const p = run.player;
  run.hazards.push({ kind: 'laser', type: 'laser', t: 0, warn: 0.5, on: 0.3, w: 16, x1: 0, y1: p.y, x2: run.W, y2: p.y });
  tick(run, 0.4);
  assert.equal(p.lives, 1, 'warning does not hurt');
  tick(run, 0.3);
  assert.ok(run.over, 'active beam does');

  const run2 = quietRun();
  const q = run2.player;
  run2.hazards.push({ kind: 'ring', type: 'ring', x: q.x, y: q.y + 60, t: 0, warn: 0.3, R: 0, maxR: 150, speed: 300, w: 12 });
  q.ty = q.y - 250; // run away from the shock wave
  tick(run2, 1.5);
  assert.ok(!run2.over);
});

test('collecting sparks levels up, the power waits for a choice; perks apply', () => {
  const run = quietRun();
  run.xp = xpFor(1) - 1;
  run.sparks.push({ x: run.player.x, y: run.player.y, vx: 0, vy: 0, gold: false, life: 5, rot: 0, born: 1 });
  step(run, 1 / 60);
  assert.equal(run.level, 2);
  assert.equal(run.pendingLevels, 1);
  run.choosing = true;
  const t = run.t;
  step(run, 1 / 60);
  assert.equal(run.t, t, 'paused while choosing');
  run.choosing = false;
  const magnet = run.mods.magnet;
  assert.ok(pickPerk(run, 'magnet'));
  assert.ok(run.mods.magnet > magnet);
  assert.equal(run.pendingLevels, 0);
  assert.equal(pickPerk(run, 'magnet'), false, 'no pick without a level-up');
});

test('choices are different, respect max levels, and reroll needs the meta upgrade', () => {
  const run = quietRun({ meta: { reroll: 1 } });
  for (let i = 0; i < 50; i++) {
    const c = rollChoices(run);
    assert.equal(new Set(c).size, c.length);
  }
  for (const p of PERKS) run.perks[p.id] = p.max;
  run.perks.value = 0;
  assert.deepEqual(rollChoices(run), ['value']);
  assert.ok(reroll(run));
  assert.equal(reroll(run), null);
});

test('every event can start', () => {
  for (const ev of EVENTS) {
    const run = quietRun();
    run.t = 100;
    ev.run(run, run.rng, { add: (h) => run.hazards.push(h), spark: () => {}, later: (s, fn) => fn() });
    tick(run, 3);
  }
});

test('meta upgrades cost crystals and change the start', () => {
  const save = newSave();
  assert.equal(buyMeta(save, 'magnet'), false);
  save.crystals = 1000;
  assert.ok(buyMeta(save, 'magnet'));
  assert.equal(save.crystals, 1000 - metaCost('magnet', 0));
  assert.ok(metaCost('magnet', 3) > metaCost('magnet', 1));
  const plain = createRun({ seed: 1 }), boosted = createRun({ seed: 1, meta: save.meta });
  assert.ok(boosted.mods.magnet > plain.mods.magnet);
  assert.equal(createRun({ meta: { heart: 1 } }).player.lives, 2);
});

test('old online saves lose their online fields; skins and missions are filled in', () => {
  const mem = new Map([['dopamin.v2', JSON.stringify({ v: 2, crystals: 7, name: 'X', playerId: 'abc', duels: { won: 1 } })]]);
  const s = loadSave({ getItem: (k) => mem.get(k) ?? null });
  assert.equal(s.crystals, 7);
  assert.equal(s.name, undefined);
  assert.equal(s.playerId, undefined);
  assert.deepEqual(s.skins, ['classic']);
  assert.equal(s.skin, 'classic');
  assert.deepEqual(s.streak, { last: '', n: 0 });
});

test('every skin has a colour and a text, and the first one is free', async () => {
  const { SKINS } = await import('../src/content/skins.js');
  assert.equal(SKINS[0].cost, 0);
  for (const sk of SKINS) { assert.match(sk.glow, /^\d+,\d+,\d+$/); assert.ok(en.skins[sk.id] && de.skins[sk.id]); }
});

test('saves load, fill in new fields and survive garbage', () => {
  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(loadSave(store).crystals, 0);
  mem.set('dopamin.v2', JSON.stringify({ v: 2, crystals: 5, meta: { luck: 1 }, best: { score: 9 } }));
  const s = loadSave(store);
  assert.equal(s.crystals, 5);
  assert.equal(s.best.combo, 0);
  assert.equal(s.sound, true);
  writeSave(s, store);
  mem.set('dopamin.v2', '{broken');
  assert.equal(loadSave(store).crystals, 0);
});

test('English and German have the same texts, and every perk, upgrade, event, boss and mission has one', async () => {
  const keys = (o, pre = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? keys(v, pre + k + '.') : [pre + k])).sort();
  assert.deepEqual(keys(de), keys(en));
  for (const p of PERKS) assert.ok(en.perks[p.id], p.id);
  for (const u of META) assert.ok(en.meta[u.id], u.id);
  for (const e of EVENTS) assert.ok(en.events[e.id], e.id);
  const { BOSSES } = await import('../src/content/bosses.js');
  const { MISSIONS } = await import('../src/content/missions.js');
  for (const b of BOSSES) assert.ok(en.bosses[b.id], b.id);
  for (const m of MISSIONS) assert.ok(en.missions[m.id].includes('{n}'), m.id);
});

test('all source files parse', () => {
  const files = ['src', 'src/content', 'src/rules', 'src/ui'].flatMap((d) => readdirSync(new URL('../' + d, import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => d + '/' + f));
  for (const f of files) {
    const r = spawnSync(process.execPath, ['--check', f], { cwd: new URL('..', import.meta.url) });
    assert.equal(r.status, 0, f + ': ' + r.stderr);
  }
});

test('a dash passes through a hazard and counts as a close call; it has a cooldown', async () => {
  const { dash } = await import('../src/game.js');
  const run = quietRun();
  const p = run.player;
  p.dir = { x: 1, y: 0 };
  run.hazards.push({ kind: 'body', type: 'drifter', x: p.x + 60, y: p.y, vx: 0, vy: 0, r: 14, ttl: 5 });
  assert.ok(dash(run));
  assert.equal(dash(run), false, 'cooldown');
  tick(run, 0.5);
  assert.equal(p.lives, 1);
  assert.ok(!run.over);
  assert.ok(p.x > run.W / 2 + 100, 'moved through');
  assert.equal(run.near, 1);
  assert.ok(run.out.some((e) => e.type === 'dash'));
});

test('an event can be started on purpose', async () => {
  const { startEvent } = await import('../src/game.js');
  const run = quietRun();
  startEvent(run, 'cage');
  assert.equal(run.hazards.length, 4);
  assert.ok(run.out.some((e) => e.type === 'event' && e.id === 'cage'));
});

test('a boss comes, fires, can be beaten by dashing into it and pays out', async () => {
  const { spawnBoss, dash } = await import('../src/game.js');
  const run = quietRun();
  run.player.lives = 99;
  const b = spawnBoss(run);
  assert.ok(run.out.some((e) => e.type === 'boss'));
  tick(run, 2);
  assert.equal(b.phase, 'fight');
  tick(run, 2.5);
  assert.ok(run.hazards.some((h) => h.type === 'bullet'), 'it shoots');
  const hp = b.hp;
  // dash into it
  const p = run.player;
  run.hazards = [];
  p.x = p.tx = b.x; p.y = p.ty = b.y + 70; p.dir = { x: 0, y: -1 }; p.inv = 0;
  assert.ok(dash(run));
  tick(run, 0.3);
  assert.equal(b.hp, hp - 1, 'dash hurts the boss');
  assert.equal(run.player.lives, 99, 'and not the player');
  assert.ok(Math.hypot(p.x - b.x, p.y - b.y) > b.r + p.r, 'bounced off');
  // overdrive ramming does the rest (the run goes on after the boss is down: count sparks lying and taken)
  const got0 = run.sparksGot;
  for (let i = 0; i < 50 && run.boss; i++) {
    run.od = 3; run.hazards = [];
    p.x = p.tx = run.boss.x; p.y = p.ty = run.boss.y + 40;
    tick(run, 0.6);
  }
  assert.equal(run.boss, null);
  assert.equal(run.bossKills, 1);
  assert.ok(run.out.some((e) => e.type === 'bossDown'));
  assert.ok(run.sparks.length + run.sparksGot - got0 >= 10, 'drops sparks');
});

test('touching a boss without dash or overdrive hurts; an unbeaten boss escapes', async () => {
  const { spawnBoss } = await import('../src/game.js');
  const run = quietRun();
  run.player.lives = 5;
  const b = spawnBoss(run);
  tick(run, 2);
  run.hazards = [];
  const p = run.player;
  p.x = p.tx = b.x; p.y = p.ty = b.y;
  step(run, 1 / 60);
  assert.equal(p.lives, 4);
  b.life = 0.1;
  tick(run, 2);
  assert.equal(run.boss, null);
  assert.ok(run.out.some((e) => e.type === 'bossGone'));
  assert.equal(run.bossKills, 0);
});

test('daily missions: three per day, same for everyone, checked during the run', async () => {
  const { dailyMissions, MISSION_BY_ID } = await import('../src/content/missions.js');
  const a = dailyMissions('2026-12-17');
  assert.equal(a.length, 3);
  assert.deepEqual(a, dailyMissions('2026-12-17'));
  assert.equal(new Set(a.map((m) => m.id)).size, 3);
  assert.deepEqual(a.map((m) => m.tier), [0, 1, 2]);
  for (const m of a) assert.ok(MISSION_BY_ID[m.id].tiers[m.tier] === m.target);
  const days = new Set(Array.from({ length: 10 }, (_, i) => dailyMissions(`2026-12-${10 + i}`).map((m) => m.id).join()));
  assert.ok(days.size > 5, 'they change from day to day');
  const run = quietRun({ missions: [{ id: 'near', target: 1, index: 0 }, { id: 'score', target: 1e9, index: 1 }] });
  const p = run.player;
  run.hazards.push({ kind: 'body', type: 'drifter', x: p.x - 150, y: p.y + 32, vx: 300, vy: 0, r: 12, ttl: 5 });
  tick(run, 2);
  const ev = run.out.filter((e) => e.type === 'mission');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].mission.index, 0);
});

test('the stats missions read are counted', async () => {
  const { dash } = await import('../src/game.js');
  const run = quietRun();
  const p = run.player;
  run.sparks.push({ x: p.x, y: p.y, vx: 0, vy: 0, gold: true, life: 5, rot: 0, born: 1 });
  p.dir = { x: 1, y: 0 };
  run.hazards.push({ kind: 'body', type: 'drifter', x: p.x + 60, y: p.y, vx: 0, vy: 0, r: 14, ttl: 5 });
  run.mods.gold = 0;
  dash(run);
  tick(run, 0.6);
  run.adren = 0.99;
  run.sparks.push({ x: p.x, y: p.y, vx: 0, vy: 0, gold: false, life: 5, rot: 0, born: 1 });
  tick(run, 0.2);
  assert.equal(run.goldGot, 1);
  assert.equal(run.dashNear, 1);
  assert.equal(run.odCount, 1);
});

test('mutators make the run harder and pay more crystals; unknown ids are ignored', async () => {
  const { dash, crystalsFor } = await import('../src/game.js');
  const { MUTATORS, mutatorBonus } = await import('../src/content/mutators.js');
  const glass = quietRun({ mutators: ['glass', 'bogus'] });
  assert.deepEqual(glass.mutators, ['glass']);
  assert.equal(glass.player.lives, 1);
  assert.equal(glass.mods.shieldMax, 0);
  assert.equal(multiplier(glass), multiplier(quietRun()) * 1.5);
  const plain = quietRun(), all = quietRun({ mutators: MUTATORS.map((x) => x.id) });
  plain.score = all.score = 3000;
  assert.ok(Math.abs(crystalsFor(all) - crystalsFor(plain) * (1 + mutatorBonus(all.mutators))) <= 1);
  assert.ok(all.mods.worldSpeed > 1 && all.mods.hazardRate > 1 && all.mods.dark);
  assert.equal(dash(all), false, 'no dash');
  assert.ok(dash(plain));
  for (const mu of MUTATORS) assert.ok(en.mutators[mu.id] && de.mutators[mu.id], mu.id);
});

test('a legendary perk is offered first once both of its perks are taken, and only once', async () => {
  const { PERK_BY_ID } = await import('../src/content/perks.js');
  const legendaries = PERKS.filter((p) => p.rarity === 'legendary');
  assert.ok(legendaries.length >= 5);
  for (const L of legendaries) {
    assert.ok(en.perks[L.id] && de.perks[L.id], L.id);
    const run = quietRun();
    run.pendingLevels = 9;
    for (let i = 0; i < 30; i++) assert.ok(!rollChoices(run).includes(L.id), 'never without its needs');
    for (const id of L.needs) { assert.ok(PERK_BY_ID[id], id); pickPerk(run, id); }
    assert.equal(rollChoices(run)[0], L.id);
    pickPerk(run, L.id);
    assert.equal(run.legendTaken, 1);
    assert.ok(!rollChoices(run).includes(L.id));
  }
});

test('legendary effects: golden touch drops gold, unbroken keeps half the combo, supernova on overdrive', () => {
  const run = quietRun();
  run.player.lives = 99;
  run.mods.comboKeep = 0.5;
  run.combo = 20; run.comboT = 0.01;
  tick(run, 0.1);
  assert.equal(run.combo, 10);
  const nova = quietRun();
  nova.mods.superNova = 1;
  nova.hazards.push({ kind: 'body', type: 'drifter', x: nova.player.x + 150, y: nova.player.y, vx: 0, vy: 0, r: 14, ttl: 5 });
  nova.adren = 0.999;
  const p = nova.player;
  nova.sparks.push({ x: p.x, y: p.y, vx: 0, vy: 0, gold: false, life: 5, rot: 0, born: 1 });
  tick(nova, 0.1);
  assert.ok(nova.od > 0, 'overdrive');
  assert.equal(nova.hazards.filter((h) => h.type === 'drifter').length, 0, 'the nova cleared the screen');
});

test('achievements unlock once, pay crystals and all have texts', async () => {
  const { ACHIEVEMENTS, unlockAchievements } = await import('../src/content/achievements.js');
  const s = newSave();
  assert.deepEqual(unlockAchievements(s), []);
  s.runs = 1;
  const c = s.crystals, got = unlockAchievements(s);
  assert.deepEqual(got.map((a) => a.id), ['first']);
  assert.equal(s.crystals, c + got[0].reward);
  assert.deepEqual(unlockAchievements(s), []);
  assert.deepEqual(s.ach, ['first']);
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length);
  for (const a of ACHIEVEMENTS) {
    assert.ok(Number.isFinite(a.stat(newSave())), a.id);
    assert.ok(en.ach[a.id] && de.ach[a.id], a.id);
  }
});

test('a run notes its score every 2 s and its path; paceAt and ghostAt read them back', async () => {
  const { paceAt, ghostAt } = await import('../src/game.js');
  const run = quietRun();
  run.player.lives = 99;
  for (let i = 0; i < 60 * 7; i++) { run.score += 1; run.player.tx = 100 + i; step(run, 1 / 60); }
  assert.ok(run.pace.length >= 3 && run.pace.length <= 5, 'pace ' + run.pace.length);
  assert.equal(run.pace[0], 0);
  assert.ok(run.track.length / 2 >= 30, 'path');
  assert.equal(paceAt([0, 100, 300], 1), 50);
  assert.equal(paceAt([0, 100, 300], 99), 300, 'after the end: the final score');
  const g = ghostAt([0, 0, 1000, 500], 0.1, 400, 800);
  assert.deepEqual(g, { x: 200, y: 200 });
  assert.equal(ghostAt([0, 0, 1000, 500], 5, 400, 800), null, 'the ghost run is over');
});

test('the weaver boss fires seekers that curve and walls with a gap', async () => {
  const { spawnBoss } = await import('../src/game.js');
  const { BOSSES, PATTERNS } = await import('../src/content/bosses.js');
  const run = quietRun();
  run.player.lives = 99;
  run.bossN = BOSSES.findIndex((b) => b.id === 'weaver');
  const b = spawnBoss(run);
  assert.equal(b.def.id, 'weaver');
  for (const id of b.def.patterns) assert.ok(PATTERNS[id], id);
  tick(run, 3.7);
  const seekers = run.hazards.filter((h) => h.type === 'seeker');
  assert.equal(seekers.length, 5);
  assert.ok(seekers.every((h) => h.steer > 0));
  run.hazards = [];
  PATTERNS.curtain(run, b, run.rng, { bullet: (x, y, a, s) => run.hazards.push({ x }), later: (t, fn) => fn() });
  const n = Math.ceil(run.W / 34) + 1;
  assert.equal(run.hazards.length, 2 * (n - 3), 'two walls with a gap of three');
});

test('the chest opens when full: crystals or a look the player does not own', async () => {
  const { openChest, CHEST_GOAL } = await import('../src/content/chest.js');
  const { TRAILS } = await import('../src/content/trails.js');
  const { SKINS } = await import('../src/content/skins.js');
  const s = newSave();
  assert.equal(openChest(s), null, 'not full yet');
  s.chest = CHEST_GOAL * 2 + 5;
  const r1 = openChest(s, () => 0.5);
  assert.equal(r1.type, 'crystals');
  assert.equal(s.crystals, r1.n);
  assert.equal(s.chest, CHEST_GOAL + 5);
  const r2 = openChest(s, () => 0.01);
  assert.ok(['skin', 'trail', 'death'].includes(r2.type));
  assert.ok(s[r2.type + 's'].includes(r2.id));
  assert.equal(s.stats.chests, 2);
  const j = newSave(); j.chest = CHEST_GOAL;
  assert.ok(openChest(j, () => 0.99).jackpot);
  // when everything is owned it is always crystals
  const all = newSave(); all.chest = CHEST_GOAL; all.trails = TRAILS.map((t) => t.id); all.skins = SKINS.map((x) => x.id);
  all.deaths = (await import('../src/content/deaths.js')).DEATHS.map((d) => d.id);
  assert.equal(openChest(all, () => 0.01).type, 'crystals');
  for (const t of TRAILS) assert.ok(en.trails[t.id] && de.trails[t.id], t.id);
});

test('old saves get the new fields (trails, chest, pace)', () => {
  const store = new Map([['dopamin.v2', JSON.stringify({ v: 2, crystals: 5, best: { score: 10 }, skins: ['classic'], stats: { near: 3 } })]]);
  const s = loadSave({ getItem: (k) => store.get(k) ?? null });
  assert.deepEqual(s.trails, ['glow']);
  assert.equal(s.trail, 'glow');
  assert.equal(s.chest, 0);
  assert.deepEqual(s.best.pace, []);
  assert.equal(s.best.score, 10);
  assert.equal(s.stats.near, 3);
  assert.equal(s.stats.chests, 0);
});

test('zones: every 45 s the screen is swept, points are paid and the zone changes the hazard mix', async () => {
  const { nextZone, spawnHazard } = await import('../src/game.js');
  const { ZONES } = await import('../src/content/zones.js');
  const run = quietRun();
  run.player.lives = 99;
  run.hazards.push({ kind: 'body', type: 'drifter', x: 50, y: 50, vx: 0, vy: 0, r: 14, ttl: 5 });
  run.zoneT = 0.01;
  tick(run, 0.1);
  assert.equal(run.zone, 1);
  assert.equal(run.hazards.length, 0, 'swept');
  assert.ok(run.score > 0 && run.out.some((e) => e.type === 'zone' && e.id === 'inferno'));
  // during a boss the zone waits
  const b = quietRun(); b.player.lives = 99; b.boss = { phase: 'enter', t: 0, def: { patterns: [] }, x: 0, y: -60, r: 42 }; b.zoneT = 0;
  step(b, 1 / 60);
  assert.equal(b.zone, 0);
  // the inferno brings more chasers than the first zone
  const count = (zone) => { const r = quietRun(); r.t = 100; r.zone = zone; let n = 0; for (let i = 0; i < 1500; i++) { if (spawnHazard(r).type === 'chaser') n++; r.hazards = []; } return n; };
  assert.ok(count(1) > count(0) * 1.4, 'zone weights');
  for (const z of ZONES) assert.ok(en.zones[z.id] && de.zones[z.id], z.id);
  for (let i = 0; i < 7; i++) nextZone(run);
  assert.equal(run.zone, 8, 'zones come round again');
});

test('a bouncer turns at the edges, orbiters come in pairs and circle', async () => {
  const { spawnHazard } = await import('../src/game.js');
  const run = quietRun();
  run.player.lives = 99; run.player.x = run.player.tx = -500; // out of the way
  const h = spawnHazard(run, 'bouncer');
  h.x = 20; h.y = 300; h.vx = -200; h.vy = 0; h.entered = true;
  tick(run, 0.1);
  assert.ok(h.vx > 0 && h.bounces === 2, 'bounced');
  run.hazards = [];
  spawnHazard(run, 'orbiter');
  assert.equal(run.hazards.length, 2);
  const [a, b] = run.hazards;
  tick(run, 2);
  const o = a.orbit;
  assert.ok(Math.abs(Math.hypot(a.x - o.cx, a.y - o.cy) - o.R) < 0.01, 'on its circle');
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > o.R * 1.9, 'opposite each other');
  tick(run, 25);
  assert.equal(run.hazards.length, 0, 'gone in the end');
});

test('power-ups: each does its thing, timed ones run out, the upgrade makes them last longer', async () => {
  const { spawnPickup, multiplier } = await import('../src/game.js');
  const { POWERUPS } = await import('../src/content/powerups.js');
  for (const pu of POWERUPS) assert.ok(en.powerups[pu.id] && de.powerups[pu.id], pu.id);
  const take = (id, meta = {}) => {
    const run = quietRun({ meta }); run.player.lives = 99;
    const q = spawnPickup(run, id); q.x = run.player.x; q.y = run.player.y;
    step(run, 1 / 60);
    return run;
  };
  const d = take('double');
  assert.ok(d.buffs.double > 7);
  assert.equal(multiplier(d), 2);
  assert.equal(d.powerGot, 1);
  assert.ok(take('double', { power: 5 }).buffs.double > 8 * 1.7);
  const sh = take('bubble');
  assert.equal(sh.player.shield, sh.mods.shieldMax + 1);
  const bomb = quietRun(); bomb.player.lives = 99;
  bomb.hazards.push({ kind: 'body', type: 'drifter', x: bomb.player.x + 80, y: bomb.player.y, vx: 0, vy: 0, r: 14, ttl: 5 });
  const q = spawnPickup(bomb, 'bomb'); q.x = bomb.player.x; q.y = bomb.player.y;
  step(bomb, 1 / 60);
  assert.ok(bomb.hazards.every((h) => h.dead), 'bomb');
  const mag = take('magnet');
  mag.sparks.push({ x: 10, y: 10, vx: 0, vy: 0, gold: false, life: 5, rot: 0, born: 1 });
  tick(mag, 3);
  assert.equal(mag.sparks.length, 0, 'mega magnet pulls from the far corner');
  tick(mag, 5);
  assert.equal(mag.buffs.magnet, undefined, 'runs out');
  assert.ok(mag.out.some((e) => e.type === 'powerEnd'));
  // they appear on their own and vanish when not taken
  const run = quietRun(); run.player.lives = 99; run.powT = 0.01;
  tick(run, 0.1);
  assert.equal(run.pickups.length, 1);
  run.player.x = run.player.tx = 5; run.player.y = run.player.ty = 5; run.pickups[0].x = 300; run.pickups[0].y = 700;
  run.mods.magnet = 0;
  tick(run, 10);
  assert.ok(run.pickups.every((p) => p.life > 0));
});

test('QR codes: right size, finder patterns, valid format bits and error correction', async () => {
  const { qrMatrix, codewords, rsEncode, formatBits, gfMul, gfExp } = await import('../src/qr.js');
  // a known Reed-Solomon example from the QR standard (version 1-M, "01234567" in numeric mode)
  assert.deepEqual(rsEncode([16, 32, 12, 86, 97, 128, 236, 17, 236, 17, 236, 17, 236, 17, 236, 17], 10), [165, 36, 212, 193, 237, 54, 199, 135, 44, 85]);
  for (const text of ['https://example.org/dopamin/', 'x'.repeat(100), 'y'.repeat(200)]) {
    const q = qrMatrix(text);
    assert.equal(q.size, 17 + 4 * q.version);
    for (const [r0, c0] of [[0, 0], [0, q.size - 7], [q.size - 7, 0]]) {
      for (let i = 0; i < 7; i++) assert.ok(q.dark(r0, c0 + i) && q.dark(r0 + 6, c0 + i) && q.dark(r0 + i, c0), 'finder ring');
      assert.ok(q.dark(r0 + 3, c0 + 3) && !q.dark(r0 + 1, c0 + 1), 'finder centre');
    }
    // the format bits next to the top-left finder are a valid code for level M and the chosen mask
    const f = formatBits(q.mask);
    for (let i = 0; i < 6; i++) assert.equal(q.dark(i, 8), !!((f >>> i) & 1));
    // every block: data + EC codewords evaluate to 0 at α^0 … α^(n-1) (syndromes) – so a scanner can read it
    const { blocks, ec } = codewords(text);
    for (const b of blocks) {
      const all = [...b.d, ...b.e];
      for (let i = 0; i < ec; i++) assert.equal(all.reduce((acc, x) => gfMul(acc, gfExp(i)) ^ x, 0), 0);
    }
  }
  assert.throws(() => qrMatrix('z'.repeat(300)));
});

test('challenge links: score, mode and day go in, anything odd is ignored', async () => {
  const { challengeLink, parseChallenge } = await import('../src/share.js');
  const base = 'https://example.org/dopamin/';
  assert.equal(challengeLink(base, {}), base);
  const l = challengeLink(base, { score: 12345.4, mode: 'daily', day: '2026-12-18' });
  assert.deepEqual(parseChallenge(new URL(l).search), { score: 12345, mode: 'daily', day: '2026-12-18' });
  assert.deepEqual(parseChallenge(new URL(challengeLink(base, { score: 99 })).search), { score: 99, mode: 'normal', day: null });
  for (const bad of ['', '?c=abc', '?c=-5', '?c=1.5', '?c=99999999999', '?x=1']) assert.equal(parseChallenge(bad), null, bad);
  assert.equal(parseChallenge('?c=50&m=d&d=<script>').mode, 'normal', 'a broken day makes it a normal run');
});

test('player level: XP per run, a reward for every level, level looks and chests; old saves get their XP once', async () => {
  const { addXp, levelXp, rewardFor, runXp, rankOf, LEVEL_ITEMS } = await import('../src/content/ranks.js');
  const { SKINS } = await import('../src/content/skins.js');
  const { TRAILS } = await import('../src/content/trails.js');
  const { CHEST_GOAL, openChest } = await import('../src/content/chest.js');
  assert.ok(levelXp(2) > levelXp(1));
  assert.ok(runXp({ score: 5000, time: 60, near: 10, bossKills: 1, zone: 2 }) > runXp({ score: 5000, time: 60, near: 10, bossKills: 0, zone: 1 }));
  assert.equal(rankOf(1).id, 'rookie'); assert.equal(rankOf(12).id, 'silver'); assert.equal(rankOf(99).id, 'legend');
  for (const [lv, it] of Object.entries(LEVEL_ITEMS)) {
    const list = { skin: SKINS, trail: TRAILS, death: (await import('../src/content/deaths.js')).DEATHS }[it.type];
    const x = list.find((y) => y.id === it.id);
    assert.ok(x && x.level === +lv && x.cost == null, `${it.id} is a level look`);
    assert.equal(rewardFor(+lv).chest, false);
  }
  assert.equal(rewardFor(25).chest, true);
  const s = newSave();
  const out = addXp(s, levelXp(1) + levelXp(2) + 5);
  assert.deepEqual(out.from, { level: 1, xp: 0 });
  assert.equal(s.plevel, 3); assert.equal(s.pxp, 5); assert.equal(out.ups.length, 2);
  assert.equal(s.crystals, rewardFor(2).crystals + rewardFor(3).crystals);
  let need = 0; for (let l = 3; l < 5; l++) need += levelXp(l);
  addXp(s, need);
  assert.equal(s.plevel, 5); assert.ok(s.trails.includes('flame'));
  need = 0; for (let l = 5; l < 25; l++) need += levelXp(l);
  const chest = s.chest; addXp(s, need);
  assert.ok(s.skins.includes('nova') && s.skins.includes('plasma') && s.deaths.includes('supernova')); assert.equal(s.chest, chest + CHEST_GOAL);
  // the chest never gives a look that is a level reward
  const fresh = newSave(); fresh.chest = CHEST_GOAL;
  for (let i = 0; i < 200; i++) { const r = openChest({ ...fresh, chest: CHEST_GOAL, skins: ['classic'], trails: ['glow'] }, () => i / 200); if (r.type !== 'crystals') assert.ok(!['nova', 'plasma', 'legend', 'flame', 'supernova'].includes(r.id)); }
  for (const r of ['rookie', 'bronze', 'silver', 'gold', 'platinum', 'diamond', 'legend']) { assert.ok(en.ranks[r]); assert.ok(de.ranks[r]); }
});

test('boss rush: a boss at once, a free power after each, a short break, an escape hurts; no zones or events', async () => {
  const { pickPerk, rollChoices } = await import('../src/game.js');
  const { TUNE } = await import('../src/config.js');
  const run = quietRun({ mode: 'rush' });
  run.evT = 1e9;
  run.player.lives = 9;
  tick(run, TUNE.rushFirst + 0.1);
  assert.ok(run.boss, 'the first boss comes at once');
  for (let i = 0; i < 60 && run.boss; i++) { run.od = 3; run.hazards = []; const p = run.player; p.x = p.tx = run.boss.x; p.y = p.ty = run.boss.y + 40; tick(run, 0.6); }
  assert.equal(run.bossKills, 1);
  assert.equal(run.bossPerks, 1); assert.equal(run.pendingLevels, 1, 'a free power waits');
  const level = run.level;
  assert.ok(pickPerk(run, rollChoices(run)[0]));
  assert.equal(run.bossPerks, 0); assert.equal(run.level, level, 'not a level-up');
  while (run.pendingLevels > 0) pickPerk(run, rollChoices(run)[0]); // the boss's sparks may have given levels too
  run.sparks = [];
  run.od = 0;
  tick(run, TUNE.rushBreak + 0.5);
  assert.ok(run.boss, 'the next boss after a short break');
  assert.equal(run.boss.def.id, 'spinner');
  tick(run, 2); run.hazards = []; run.hzT = 1e9;
  const lives = run.player.lives;
  run.boss.life = 0.05; run.player.inv = 0; run.player.shield = 0;
  tick(run, 0.2);
  assert.equal(run.player.lives, lives - 1, 'an escape costs a life');
  assert.equal(run.zone, 0, 'no zones');
  assert.ok(!run.out.some((e) => e.type === 'event'));
  // the result says the mode
  run.player.lives = 1; run.player.inv = 0; run.player.shield = 0;
  run.hazards = [{ kind: 'body', type: 'drifter', x: run.player.x, y: run.player.y, vx: 0, vy: 0, r: 20, ttl: 5 }];
  tick(run, 0.1);
  assert.equal(run.result.mode, 'rush');
});

test('the prism boss sweeps two beams round itself; they hurt, turn and go with the boss', async () => {
  const { spawnBoss } = await import('../src/game.js');
  const { PATTERNS, BOSSES } = await import('../src/content/bosses.js');
  assert.ok(BOSSES.find((b) => b.id === 'prism').patterns.every((p) => PATTERNS[p]));
  const run = quietRun();
  run.bossN = 4;
  const b = spawnBoss(run);
  assert.equal(b.def.id, 'prism');
  tick(run, 2);
  b.patT = 1e9;
  run.hazards = [];
  const api = { add: (h) => run.hazards.push(h), bullet() {}, later() {} };
  PATTERNS.sweep(run, b, run.rng, api);
  const beams = run.hazards.filter((h) => h.pivot === b);
  assert.equal(beams.length, 2);
  const a0 = beams[0].a;
  run.player.lives = 50;
  tick(run, 1.4);
  assert.ok(Math.abs(beams[0].a - a0) > 0.4, 'the beam turns');
  assert.ok(Math.hypot(beams[0].x1 - b.x, beams[0].y1 - b.y) < 1, 'from the boss');
  // put the player on a burning beam
  const h = beams[0], p = run.player;
  p.inv = 0; p.x = p.tx = h.x1 + Math.cos(h.a) * 150; p.y = p.ty = h.y1 + Math.sin(h.a) * 150;
  step(run, 1 / 60);
  assert.ok(p.lives < 50, 'the beam hurts');
  run.boss = null;
  tick(run, 0.3);
  assert.ok(run.hazards.every((x) => !x.pivot), 'gone with the boss');
  PATTERNS.swarm(run, b, run.rng, { ...api, bullet: (x, y, a, s, e) => run.hazards.push({ x, y, a, s, ...e }) });
  assert.equal(run.hazards.filter((x) => x.type === 'seeker').length, 8);
});

test('new mutators: giants are bigger, no magnet pulls nothing, boss hunt halves the wait', async () => {
  const { spawnHazard } = await import('../src/game.js');
  const { TUNE } = await import('../src/config.js');
  const g = quietRun({ mutators: ['giants'] }), n = quietRun();
  const hg = spawnHazard(g, 'giant'), hn = spawnHazard(n, 'giant');
  assert.ok(Math.abs(hg.r / hn.r - 1.35) < 0.01);
  const m = quietRun({ mutators: ['nomagnet'] });
  assert.equal(m.mods.magnet, 0);
  const p = m.player;
  m.sparks = [{ x: p.x + 40, y: p.y, vx: 0, vy: 0, gold: false, life: 5, rot: 0, born: 1 }];
  tick(m, 0.5);
  assert.equal(m.sparksGot, 0, 'a spark close by stays');
  assert.equal(quietRun({ mutators: ['bossy'] }).bossT, TUNE.bossFirst / 2);
  for (const id of ['giants', 'nomagnet', 'bossy']) { assert.ok(en.mutators[id] && de.mutators[id]); }
  // gold rush: many golden sparks, more hazards
  const gr = quietRun({ mutators: ['goldrush'] });
  assert.ok(gr.mods.gold > n.mods.gold + 0.15 && gr.mods.hazardRate > n.mods.hazardRate);
  const { addSpark } = await import('../src/game.js');
  gr.sparks = [];
  for (let i = 0; i < 400; i++) addSpark(gr, 100, 100);
  const golden = gr.sparks.filter((s) => s.gold).length / gr.sparks.length;
  assert.ok(golden > 0.15 && golden < 0.4, `golden share ${golden}`);
  const { challengeLink, parseChallenge } = await import('../src/share.js');
  assert.equal(parseChallenge(new URL(challengeLink('https://x.org/', { score: 500, mode: 'rush' })).search).mode, 'rush');
});

test('death effects: each plays particles, delayed ones wait, gravity pulls; the run uses the chosen one', async () => {
  const { DEATHS } = await import('../src/content/deaths.js');
  const { newFx, updateFx } = await import('../src/fx.js');
  for (const d of DEATHS) {
    const fx = newFx();
    d.play(fx, 100, 100, '1,2,3');
    assert.ok(fx.parts.length > 20, d.id);
    assert.ok(en.deaths[d.id] && de.deaths[d.id], d.id);
  }
  assert.ok(DEATHS[0].cost === 0 && DEATHS[0].id === 'classic');
  const fx = newFx();
  fx.parts.push({ x: 0, y: 0, vx: 0, vy: 0, life: 1, max: 1, delay: 0.5, g: 1000, drag: 0, color: '1,1,1', size: 2 });
  updateFx(fx, 0.25);
  assert.equal(fx.parts[0].y, 0, 'waits');
  updateFx(fx, 0.3); updateFx(fx, 0.2);
  assert.ok(fx.parts[0].vy > 100 && fx.parts[0].y > 0, 'falls');
  const run = quietRun();
  run.death = 'confetti';
  run.player.lives = 1;
  run.hazards = [{ kind: 'body', type: 'drifter', x: run.player.x, y: run.player.y, vx: 0, vy: 0, r: 20, ttl: 5 }];
  tick(run, 0.1);
  assert.ok(run.over && run.fx.parts.some((p) => p.g === 380), 'confetti falls');
});

test('weekly challenge: ISO weeks, the same two mutators and target for everybody, links carry the week', async () => {
  const { weekKey, weeklyChallenge } = await import('../src/content/weekly.js');
  const { MUTATOR_BY_ID } = await import('../src/content/mutators.js');
  assert.equal(weekKey(new Date('2026-12-18T12:00:00Z')), '2026-W51');
  assert.equal(weekKey(new Date('2026-12-14T00:00:00Z')), '2026-W51', 'Monday starts the week');
  assert.equal(weekKey(new Date('2026-12-13T23:59:00Z')), '2026-W50');
  assert.equal(weekKey(new Date('2027-01-01T12:00:00Z')), '2026-W53', 'early January can belong to the old year');
  const seen = new Set();
  for (let w = 1; w <= 52; w++) {
    const c = weeklyChallenge(`2027-W${String(w).padStart(2, '0')}`);
    assert.deepEqual(c, weeklyChallenge(c.week));
    assert.equal(c.mutators.length, 2); assert.notEqual(c.mutators[0], c.mutators[1]);
    assert.ok(c.mutators.every((id) => MUTATOR_BY_ID[id]));
    assert.ok(c.target >= 15000 && c.target <= 26000 && c.target % 1000 === 0, String(c.target));
    seen.add(c.mutators.join());
  }
  assert.ok(seen.size > 10, 'it changes from week to week');
  const { challengeLink, parseChallenge } = await import('../src/share.js');
  const l = challengeLink('https://x.org/', { score: 700, mode: 'weekly', week: '2026-W51' });
  assert.deepEqual(parseChallenge(new URL(l).search), { score: 700, mode: 'weekly', day: null, week: '2026-W51' });
  assert.equal(parseChallenge('?c=5&m=w&w=bad').mode, 'normal');
  const mem = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  mem.setItem('dopamin.v2', JSON.stringify({ v: 2, plevel: 4 }));
  const s = loadSave(mem);
  assert.deepEqual(s.deaths, ['classic']); assert.equal(s.death, 'classic'); assert.equal(s.weekly.done, false); assert.equal(s.stats.weeklies, 0);
});

test('mines blink, then burst into a shock wave; snakes wiggle across and leave', async () => {
  const { spawnHazard, startEvent } = await import('../src/game.js');
  const run = quietRun();
  run.player.lives = 9;
  const m = spawnHazard(run, 'mine');
  assert.ok(Math.hypot(m.x - run.player.x, m.y - run.player.y) >= 140, 'away from the player');
  tick(run, 2.2);
  assert.ok(run.hazards.includes(m), 'still blinking');
  tick(run, 0.4);
  assert.ok(!run.hazards.includes(m) && run.hazards.some((h) => h.kind === 'ring' && h.x === m.x), 'became a shock wave');
  const s = quietRun();
  s.player.x = s.player.tx = 195; s.player.y = s.player.ty = 40; // out of the snake's way
  const head = spawnHazard(s, 'snake');
  const segs = s.hazards.filter((h) => h.snake);
  assert.equal(segs.length, 7); assert.ok(head.head);
  tick(s, 2);
  const ys = segs.map((h) => h.y - h.snake.by);
  assert.ok(Math.max(...ys) - Math.min(...ys) > 20, 'the segments wiggle at different times');
  tick(s, 6);
  assert.equal(s.hazards.filter((h) => h.snake).length, 0, 'gone across the screen');
  const e = quietRun({});
  e.t = 100;
  startEvent(e, 'minefield');
  tick(e, 1.2);
  assert.equal(e.hazards.filter((h) => h.type === 'mine').length, 5);
});

test('new powers: time field slows what is near, satellites smash, jackpot showers gold', async () => {
  const { pickPerk, spawnPickup } = await import('../src/game.js');
  const go = (run, id) => { run.pendingLevels = 1; assert.ok(pickPerk(run, id), id); };
  const mk = () => { const r = quietRun(); r.player.lives = 9; const p = r.player; r.hazards.push({ kind: 'body', type: 'drifter', x: p.x + 80, y: p.y, vx: 0, vy: -100, r: 10, ttl: 9, entered: true }); return r; };
  const a = mk(), b = mk();
  go(b, 'slowfield');
  tick(a, 0.5); tick(b, 0.5);
  assert.ok(Math.abs(b.hazards[0].y - b.player.y) < Math.abs(a.hazards[0].y - a.player.y) * 0.8, 'slower near the player');
  const o = quietRun();
  go(o, 'orbit');
  const p = o.player;
  o.hazards.push({ kind: 'body', type: 'drifter', x: p.x + 48, y: p.y, vx: 0, vy: 0, r: 10, ttl: 9, entered: true });
  tick(o, 1);
  assert.equal(o.smashed, 1, 'the satellite smashed it');
  assert.equal(o.player.lives, 1, 'and the player is fine');
  assert.ok(o.orbs[0].cd > 0, 'then it recharges');
  const j = quietRun();
  for (const id of ['lucky', 'gold']) go(j, id);
  go(j, 'jackpot');
  const q = spawnPickup(j, 'slow');
  j.player.x = j.player.tx = q.x; j.player.y = j.player.ty = q.y;
  j.sparks = [];
  step(j, 1 / 60);
  assert.ok(j.sparks.filter((s) => s.gold).length + j.goldGot >= 6, 'gold rain (some are caught at once)');
  for (const id of ['slowfield', 'lucky', 'orbit', 'sentinel', 'stasis', 'jackpot']) assert.ok(en.perks[id] && de.perks[id], id);
});

test('the training: step by step, nothing to lose, finished by doing what each step asks', async () => {
  const { TUTORIAL, createTutorial, tutorialStep, tutorialProgress } = await import('../src/content/tutorial.js');
  const { addSpark, dash } = await import('../src/game.js');
  const run = createRun({ seed: 3, mode: 'tutorial' });
  const st = createTutorial(run), add = (x, y) => addSpark(run, x, y, false);
  const frame = () => { step(run, 1 / 60); return tutorialStep(run, st, 1 / 60, add); };
  frame();
  assert.equal(TUTORIAL[st.i].id, 'move');
  const p = run.player;
  for (let i = 0; i < 120 && st.i === 0; i++) { p.tx = i % 2 ? 60 : 330; frame(); }
  assert.equal(TUTORIAL[st.i].id, 'sparks');
  for (let i = 0; i < 2000 && st.i === 1; i++) { const s = run.sparks[0]; if (s) { p.tx = s.x; p.ty = s.y; } frame(); }
  assert.equal(TUTORIAL[st.i].id, 'near', 'sparks collected');
  p.tx = 195; p.ty = 500;
  for (let i = 0; i < 60 * 30 && st.i === 2; i++) frame();
  assert.equal(TUTORIAL[st.i].id, 'dash', 'standing still gives close calls');
  for (let i = 0; i < 60 * 20 && st.i === 3; i++) { if (i % 90 === 0) { run.dashCd = 0; dash(run); } frame(); }
  assert.equal(TUTORIAL[st.i].id, 'od');
  let done = false;
  for (let i = 0; i < 60 * 60 && !done; i++) { const h = run.hazards.find((x) => x.kind === 'body'); if (h && run.od > 0) { p.tx = h.x; p.ty = h.y; } else { p.tx = 195; p.ty = 500; } done = frame() === 'done'; }
  assert.ok(done, 'overdrive smashes finish it');
  assert.ok(!run.over && run.player.lives >= 50, 'never lost');
  assert.equal(run.level, 1, 'no level-ups in the training');
  assert.equal(run.bossN, 0); assert.equal(run.zone, 0);
  assert.equal(tutorialProgress(run, st), 0);
  for (const s of TUTORIAL) assert.ok(en.tut[s.id] && de.tut[s.id], s.id);
  const mem = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  assert.equal(loadSave(mem).tutorial, false, 'a new player gets the training');
});

test('meteors warn, then fall; the queen lays mines and sends snakes, which go when she is beaten', async () => {
  const { startEvent, spawnBoss } = await import('../src/game.js');
  const { PATTERNS, BOSSES } = await import('../src/content/bosses.js');
  const run = quietRun();
  run.t = 100; run.player.lives = 50;
  startEvent(run, 'meteors');
  tick(run, 0.2);
  const m = run.hazards.find((h) => h.type === 'meteor');
  assert.ok(m && m.arm > 0 && m.y < 0, 'waits at the top');
  const p = run.player; p.x = p.tx = m.x; p.y = p.ty = 20; p.inv = 0;
  tick(run, 0.3);
  assert.equal(p.lives, 50, 'harmless while it warns');
  tick(run, 2.5);
  assert.ok(!run.hazards.includes(m), 'fell through');
  assert.ok(BOSSES.find((b) => b.id === 'queen').patterns.every((x) => PATTERNS[x]));
  const q = quietRun();
  q.bossN = 5;
  const b = spawnBoss(q);
  assert.equal(b.def.id, 'queen');
  tick(q, 2); b.patT = 1e9; q.hazards = [];
  const api = { add: (h) => q.hazards.push(h), bullet() {}, later() {} };
  PATTERNS.brood(q, b, q.rng, api); PATTERNS.serpent(q, b, q.rng, api);
  assert.equal(q.hazards.filter((h) => h.type === 'mine').length, 4);
  assert.equal(q.hazards.filter((h) => h.snake).length, 7);
  const head = q.hazards.find((h) => h.head);
  assert.ok(Math.hypot(head.x - b.x, head.y - b.y) < 1, 'from the queen');
  for (let i = 0; i < 80 && q.boss; i++) { q.od = 3; const pp = q.player; pp.x = pp.tx = q.boss.x; pp.y = pp.ty = q.boss.y + 40; pp.lives = 50; tick(q, 0.3); }
  assert.equal(q.bossKills, 1);
  assert.ok(!q.hazards.some((h) => h.fromBoss), 'her brood is gone');
  assert.ok(en.events.meteors && de.events.meteors && en.bosses.queen && de.bosses.queen);
});

test('the last runs are kept (30 at most)', () => {
  const mem = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  mem.setItem('dopamin.v2', JSON.stringify({ v: 2, runs: 50, history: Array.from({ length: 40 }, (_, i) => ({ s: i, m: 'normal', t: 10, d: '2026-12-18' })) }));
  const s = loadSave(mem);
  assert.equal(s.history.length, 30); assert.equal(s.history[29].s, 39);
  assert.deepEqual(newSave().history, []);
});

test('new upgrades: a free start power, the phoenix rises once, dash training; the daily calendar', async () => {
  const { buyMeta, META_BY_ID } = await import('../src/content/meta.js');
  const { STREAK, streakDay, giftFor } = await import('../src/content/streak.js');
  const run = createRun({ seed: 2, meta: { starter: 1, phoenix: 1, dash: 2 } });
  assert.equal(run.pendingLevels, 1, 'a power to pick at once');
  assert.ok(Math.abs(run.mods.dashCd - 2.4 * 0.84) < 1e-9);
  assert.ok(pickPerk(run, rollChoices(run)[0]));
  assert.equal(run.startPicks, 0); assert.equal(run.level, 1);
  run.sparks = []; run.hzT = run.evT = 1e9;
  const p = run.player; p.lives = 1; p.shield = 0; p.inv = 0;
  run.hazards = [{ kind: 'body', type: 'drifter', x: p.x, y: p.y, vx: 0, vy: 0, r: 20, ttl: 5 }];
  tick(run, 0.2);
  assert.ok(!run.over && p.lives === 1 && run.revived === 1, 'risen again');
  assert.ok(run.out.some((e) => e.type === 'revive'));
  tick(run, 3);
  p.inv = 0;
  run.hazards = [{ kind: 'body', type: 'drifter', x: p.x, y: p.y, vx: 0, vy: 0, r: 20, ttl: 5 }];
  tick(run, 0.2);
  assert.ok(run.over && run.result.revived === 1, 'only once');
  assert.equal(createRun({ meta: { starter: 1 }, mode: 'tutorial' }).pendingLevels, 0, 'not in the training');
  const s = newSave(); s.crystals = 5000;
  for (const id of ['starter', 'phoenix', 'dash']) { assert.ok(buyMeta(s, id), id); assert.ok(en.meta[id] && de.meta[id]); }
  assert.ok(!buyMeta(s, 'phoenix'), 'phoenix only once');
  assert.deepEqual([1, 6, 7, 8, 14, 15].map(streakDay), [1, 6, 7, 1, 7, 1]);
  assert.ok(giftFor(7).chest && !giftFor(6).chest && giftFor(8).c === STREAK[0].c);
  assert.ok(META_BY_ID.phoenix.max === 1);
});

test('journey: stages are open in order, stars by goals, the third star wins, rewards once', async () => {
  const J = await import('../src/content/journey.js');
  const { CHEST_GOAL } = await import('../src/content/chest.js');
  assert.equal(J.STAGES.length, 60); assert.equal(J.MAX_STARS, 180);
  // a stage can hand out powers from the start and count power-ups
  const gift = J.STAGE_BY_ID['4-3'], gr = createRun({ seed: 1, mode: 'journey', stage: gift });
  assert.equal(gr.perks.orbit, 1); assert.ok(gr.mods.orbits > 0);
  assert.equal(J.metricOf(J.STAGE_BY_ID['4-2'], { ...gr, powerGot: 4 }), 4);
  for (const s of J.STAGES) {
    assert.ok(J.METRICS[s.metric], s.id);
    assert.ok(s.goals[0] < s.goals[1] && s.goals[1] < s.goals[2], s.id);
    assert.ok(en.goals[s.metric] && de.goals[s.metric]);
    for (const id of s.only || []) assert.ok((await import('../src/content/hazards.js')).HAZARD_BY_ID[id], id);
  }
  for (const c of J.CHAPTERS) assert.ok(en.chapters[c.id] && de.chapters[c.id]);
  const save = newSave();
  const [s1, s2] = J.STAGES;
  assert.ok(J.stageOpen(save, s1) && !J.stageOpen(save, s2) && !J.chapterOpen(save, 1));
  // a time stage: a star per target, the third ends the run as won
  const run = createRun({ seed: s1.seed, mode: 'journey', stage: s1 });
  run.player.lives = 999;
  // (game time runs slower in slow motion, so tick until it is there)
  const go = () => { if (run.pendingLevels) pickPerk(run, rollChoices(run)[0]); step(run, 1 / 60); };
  for (let i = 0; i < 60 * 40 && J.metricOf(s1, run) < s1.goals[0] + 0.1; i++) go();
  assert.equal(run.stars, 1);
  assert.ok(run.out.some((e) => e.type === 'star' && e.n === 1));
  assert.ok(run.hazards.every((h) => h.type === 'drifter'), 'only the allowed hazards');
  for (let i = 0; i < 60 * 120 && !run.over; i++) go();
  assert.ok(run.over && run.won && run.result.stars === 3 && run.result.won);
  assert.ok(Math.abs(run.result.time - s1.goals[2]) < 1, 'time counted from the stage start');
  const c0 = save.crystals;
  let rw = J.recordStage(save, s1, 3);
  assert.equal(rw.fresh, 3); assert.equal(save.crystals - c0, 3 * J.STAGE_STAR_REWARD);
  rw = J.recordStage(save, s1, 2);
  assert.equal(rw.fresh, 0); assert.equal(save.journey.stars[s1.id], 3, 'the best stays');
  assert.ok(J.stageOpen(save, s2));
  // the chapter: every stage with a star gives a chest, once
  const chest = save.chest;
  for (const s of J.STAGES.slice(1, 10)) J.recordStage(save, s, 2);
  assert.equal(save.chest, chest + CHEST_GOAL); assert.deepEqual(save.journey.chapters, [0]);
  J.recordStage(save, J.STAGES[1], 3);
  assert.equal(save.chest, chest + CHEST_GOAL);
  assert.ok(J.chapterOpen(save, 1), '21 stars open chapter 2');
  // a stage later in the pace, with a boss and in its zone
  const b = J.STAGE_BY_ID['2-10'];
  const br = createRun({ seed: b.seed, mode: 'journey', stage: b });
  assert.equal(br.t, 60); assert.equal(br.zone, 1); assert.equal(br.bossT, 6);
  assert.equal(createRun({ mode: 'journey', stage: J.STAGE_BY_ID['1-1'] }).bossT, Infinity, 'no boss unless the stage has one');
  // old saves get an empty journey
  const mem = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  mem.setItem('dopamin.v2', JSON.stringify({ v: 2, runs: 3 }));
  assert.deepEqual(loadSave(mem).journey, { stars: {}, chapters: [] });
});

test('bounty: it runs away, stays on the screen, does no harm and pays when caught; else it leaves', async () => {
  const { startEvent } = await import('../src/game.js');
  const run = createRun({ seed: 5 });
  run.hzT = run.evT = run.bossT = run.zoneT = run.powT = Infinity;
  startEvent(run, 'bounty');
  const b = run.hazards.find((h) => h.bounty);
  assert.ok(b && b.type === 'bounty');
  for (let i = 0; i < 60 * 4; i++) { run.player.tx = run.player.x; run.player.ty = run.player.y; step(run, 1 / 60); }
  assert.ok(!b.dead && b.x > 0 && b.x < run.W && b.y > 0 && b.y < run.H, 'stays on the screen');
  // touching it catches it: no damage, points and golden sparks
  const lives = run.player.lives, score = run.score, gold = run.sparks.filter((s) => s.gold).length;
  run.player.x = run.player.tx = b.x; run.player.y = run.player.ty = b.y;
  step(run, 1 / 60);
  assert.ok(b.dead); assert.equal(run.bounties, 1); assert.equal(run.player.lives, lives);
  assert.ok(run.score > score + 200); assert.ok(run.sparks.filter((s) => s.gold).length >= gold + 6);
  assert.ok(run.out.some((e) => e.type === 'bountyCaught'));
  // one that is not caught gives up after a while and leaves
  startEvent(run, 'bounty');
  const c = run.hazards.find((h) => h.bounty && !h.dead);
  run.player.x = run.player.tx = 10; run.player.y = run.player.ty = 10;
  for (let i = 0; i < 60 * 20 && !c.dead; i++) { run.player.tx = 10; run.player.ty = 10; step(run, 1 / 60); }
  assert.ok(c.dead); assert.equal(run.bounties, 1);
  assert.ok(run.out.some((e) => e.type === 'bountyGone'));
});

test('journey: a time limit ends the stage and keeps the stars; bounties come on their own', async () => {
  const J = await import('../src/content/journey.js');
  const sg = J.STAGE_BY_ID['6-2'];
  assert.ok(sg.limit && sg.bountyEvery);
  const run = createRun({ seed: 3, mode: 'journey', stage: sg });
  run.hzT = Infinity;
  run.player.inv = 1e9; // nothing may end the run early
  let n = 0;
  for (let i = 0; i < 60 * (sg.limit + 30) && !run.over; i++) { run.pendingLevels = 0; step(run, 1 / 60); n += run.out.filter((e) => e.type === 'event' && e.id === 'bounty').length; run.out.length = 0; }
  assert.ok(run.over && run.timeUp && !run.won);
  assert.ok(Math.abs(run.result.time - sg.limit) < 0.2);
  assert.ok(n >= Math.floor(sg.limit / sg.bountyEvery));
  assert.equal(run.result.timeUp, true);
});

test('mutators mirror and fleeting', () => {
  const run = createRun({ seed: 1, mutators: ['mirror', 'fleeting'] });
  assert.equal(run.mods.mirror, 1);
  assert.ok(run.sparks.every((s) => s.life < 4));
  run.hzT = run.evT = Infinity;
  const x = run.player.x;
  run.keys = { x: 1, y: 0 };
  for (let i = 0; i < 10; i++) step(run, 1 / 60);
  assert.ok(run.player.x < x, 'right goes left');
});

test('wall: a row of blocks with one gap of four', async () => {
  const { spawnHazard } = await import('../src/game.js');
  for (let seed = 1; seed < 20; seed++) {
    const run = createRun({ seed });
    run.hazards = [];
    spawnHazard(run, 'wall');
    const w = run.hazards.filter((h) => h.type === 'wall');
    const along = w[0].vy ? w.map((h) => h.x) : w.map((h) => h.y);
    along.sort((a, b) => a - b);
    const gaps = along.slice(1).map((v, i) => v - along[i]).filter((d) => d > 31);
    assert.equal(gaps.length, 1); assert.ok(gaps[0] >= 140, 'room to slip through');
  }
});

test('power-ups ghost and golden rain', async () => {
  const { spawnPickup } = await import('../src/game.js');
  const run = createRun({ seed: 2 });
  run.hzT = run.evT = run.bossT = run.zoneT = run.powT = Infinity;
  const p = run.player;
  const take = (id) => { const q = spawnPickup(run, id); q.x = p.x; q.y = p.y; for (let i = 0; i < 30; i++) { p.tx = p.x; p.ty = p.y; step(run, 1 / 60); } };
  take('ghost');
  assert.ok(run.buffs.ghost > 0);
  const lives = p.lives, near = run.near;
  run.hazards.push({ kind: 'body', type: 'drifter', x: p.x - 60, y: p.y, vx: 400, vy: 0, r: 12, ttl: 9, entered: true });
  for (let i = 0; i < 60; i++) { p.tx = p.x; p.ty = p.y; step(run, 1 / 60); }
  assert.equal(p.lives, lives); assert.ok(run.near > near, 'going through counts as a close call');
  const gold = run.sparks.filter((s) => s.gold).length;
  take('rain');
  for (let i = 0; i < 60; i++) { p.tx = 5; p.ty = 5; step(run, 1 / 60); }
  assert.ok(run.sparks.filter((s) => s.gold).length >= gold + 10);
});

test('perks hunter and heist: bounties come on their own and pay three times', async () => {
  const run = createRun({ seed: 4 });
  run.hzT = run.evT = run.bossT = run.zoneT = run.powT = Infinity;
  run.perks.hunter = 1; run.perks.midas = 1; run.perks.heist = 1;
  recompute(run);
  let b = null;
  for (let i = 0; i < 60 * 10 && !b; i++) { step(run, 1 / 60); b = run.hazards.find((h) => h.bounty); }
  assert.ok(b && b.stay > 8, 'a bounty that stays longer');
  const gold = () => run.sparks.filter((s) => s.gold).length + run.goldGot;
  const score = run.score, g0 = gold();
  run.player.x = run.player.tx = b.x; run.player.y = run.player.ty = b.y;
  step(run, 1 / 60);
  assert.equal(run.bounties, 1);
  assert.ok(run.score - score >= 750); assert.ok(gold() >= g0 + 12);
});

test('the Tempest marks a spot, rams it and glides back', async () => {
  const { spawnBoss } = await import('../src/game.js');
  const { BOSSES, PATTERNS } = await import('../src/content/bosses.js');
  const run = createRun({ seed: 6 });
  run.hzT = run.evT = run.zoneT = run.powT = Infinity;
  run.bossN = BOSSES.findIndex((b) => b.id === 'tempest');
  const b = spawnBoss(run);
  for (let i = 0; i < 120; i++) step(run, 1 / 60);
  assert.equal(b.phase, 'fight');
  run.player.x = run.player.tx = 300; run.player.y = run.player.ty = 600; run.player.inv = 99;
  PATTERNS.charge(run, b);
  b.patT = 99;
  const y0 = b.y;
  for (let i = 0; i < 30; i++) step(run, 1 / 60);
  assert.ok(Math.abs(b.y - y0) < 1, 'waits while the spot is marked');
  let maxY = 0;
  for (let i = 0; i < 40; i++) { step(run, 1 / 60); maxY = Math.max(maxY, b.y); }
  assert.ok(maxY > 450, 'rams down to the spot');
  for (let i = 0; i < 90; i++) step(run, 1 / 60);
  assert.equal(b.charge, null); assert.ok(b.y < 260, 'back up');
});

test('blitz: starts hot, lots of sparks and power-ups, zones every 20 s, bounties, ends after 60 s', async () => {
  const { TUNE } = await import('../src/config.js');
  const run = createRun({ seed: 9, mode: 'blitz' });
  assert.equal(run.limit, TUNE.blitzTime); assert.equal(run.t0, TUNE.blitzT0); assert.equal(run.bossT, Infinity);
  run.player.inv = 1e9; run.hzT = Infinity;
  const seen = { power: 0, zone: 0, bounty: 0 };
  for (let i = 0; i < 60 * 120 && !run.over; i++) {
    run.pendingLevels = 0;
    step(run, 1 / 60);
    for (const e of run.out) { if (e.type === 'powerSpawn') seen.power++; if (e.type === 'zone') seen.zone++; if (e.type === 'event' && e.id === 'bounty') seen.bounty++; }
    run.out.length = 0;
  }
  assert.ok(run.over && run.timeUp, 'ends with the time');
  assert.ok(Math.abs(run.result.time - 60) < 0.2);
  assert.ok(seen.power >= 6, 'many power-ups: ' + seen.power);
  assert.equal(seen.zone, 2);
  assert.ok(seen.bounty >= 3);
  assert.ok(!run.boss && !run.bossKills);
});

test('legendaries slipstream and meltdown', async () => {
  const { dash } = await import('../src/game.js');
  // slipstream: a dash through a hazard makes the dash ready again
  const a = createRun({ seed: 3 });
  a.hzT = a.evT = a.bossT = a.zoneT = a.powT = Infinity;
  a.perks.dash = 1; a.perks.near = 1; a.perks.slipstream = 1; recompute(a);
  const p = a.player;
  p.dir = { x: 0, y: -1 };
  a.hazards.push({ kind: 'body', type: 'drifter', x: p.x, y: p.y - 60, vx: 0, vy: 0, r: 12, ttl: 9, entered: true });
  dash(a);
  assert.ok(a.dashCd > 0);
  for (let i = 0; i < 60 && a.dashCd > 0; i++) step(a, 1 / 60);
  assert.equal(a.dashNear, 1); assert.ok(a.dashCd <= 0, 'dash ready again');
  // meltdown: in overdrive the neighbours of a smashed hazard go too
  const b = createRun({ seed: 3 });
  b.hzT = b.evT = b.bossT = b.zoneT = b.powT = Infinity;
  b.perks.meltdown = 1; recompute(b);
  b.od = 3;
  const q = b.player;
  for (const dx of [0, 50, -50]) b.hazards.push({ kind: 'body', type: 'drifter', x: q.x + dx, y: q.y - 12, vx: 0, vy: 0, r: 10, ttl: 9, entered: true });
  b.hazards.push({ kind: 'body', type: 'drifter', x: q.x, y: q.y - 300, vx: 0, vy: 0, r: 10, ttl: 9, entered: true });
  for (let i = 0; i < 5; i++) step(b, 1 / 60);
  assert.equal(b.smashed, 3, 'the three close together, not the far one');
});

test('a mission can be swapped for another of the same tier', async () => {
  const { dailyMissions, swapMission, MISSION_BY_ID } = await import('../src/content/missions.js');
  for (let d = 1; d <= 20; d++) {
    const list = dailyMissions(`2026-12-${String(d).padStart(2, '0')}`);
    for (let i = 0; i < 3; i++) {
      const next = swapMission(list, i, () => 0.5);
      assert.notEqual(next[i].id, list[i].id);
      assert.equal(next[i].tier, list[i].tier); assert.equal(next[i].reward, list[i].reward);
      assert.equal(next[i].target, MISSION_BY_ID[next[i].id].tiers[list[i].tier]);
      assert.equal(new Set(next.map((m) => m.id)).size, 3);
    }
  }
});

test('a big bounty bursts into three small ones that can be caught too', async () => {
  const { bounty } = await import('../src/content/hazards.js');
  const run = createRun({ seed: 8 });
  run.hzT = run.evT = run.bossT = run.zoneT = run.powT = Infinity;
  let big = null;
  for (let s = 0; s < 200 && !big; s++) { const h = bounty(run, run.rng); if (h.split) big = h; }
  assert.ok(big && big.r > 13);
  run.hazards.push({ ...big, type: 'bounty', x: run.player.x, y: run.player.y, entered: true });
  step(run, 1 / 60);
  assert.equal(run.bounties, 1);
  const small = run.hazards.filter((h) => h.small && !h.dead);
  assert.equal(small.length, 3);
  for (let i = 0; i < 10; i++) step(run, 1 / 60);
  for (const h of small) { run.player.x = run.player.tx = h.x; run.player.y = run.player.ty = h.y; for (let i = 0; i < 30 && !h.dead; i++) { step(run, 1 / 60); run.player.x = run.player.tx = h.x; run.player.y = run.player.ty = h.y; } }
  assert.equal(run.bounties, 4);
});

test('economy: crystals and XP grow slowly with huge scores, a run fills at most one chest', async () => {
  const { crystalsFor } = await import('../src/game.js');
  const { runXp } = await import('../src/content/ranks.js');
  const run = quietRun();
  run.t = 60; run.level = 6; run.score = 10000;
  const minute = crystalsFor(run);
  assert.ok(minute >= 20 && minute <= 45, `a minute pays ${minute}`);
  run.t = 600; run.level = 30; run.bossKills = 6; run.score = 3e7;
  const long = crystalsFor(run);
  assert.ok(long > minute * 4 && long < 400, `ten strong minutes pay ${long}`);
  assert.ok(runXp({ score: 3e7, time: 600, near: 400, bossKills: 6, zone: 12 }) < 2500);
  const { crystalParts } = await import('../src/game.js');
  const w = crystalParts(run);
  assert.equal(w.score + w.time + w.level + w.boss, long, 'the parts add up');
  const { RUN_CHEST_MAX, CHEST_GOAL, chestsReady } = await import('../src/content/chest.js');
  assert.equal(RUN_CHEST_MAX, CHEST_GOAL);
  assert.equal(chestsReady({ chest: CHEST_GOAL * 2 + 1 }), 2);
});

test('a save keeps only what the game knows; missing fields come from a new save', () => {
  const s = loadSave({ getItem: () => JSON.stringify({ v: 2, crystals: 70, name: 'x', duels: [1], picks: 'now', best: { score: 9 }, skins: ['classic', 'ember'] }) });
  assert.equal(s.crystals, 70); assert.equal(s.best.score, 9); assert.equal(s.best.combo, 0); assert.deepEqual(s.skins, ['classic', 'ember']);
  for (const k of ['name', 'duels', 'picks']) assert.ok(!(k in s), k + ' dropped');
  assert.deepEqual(Object.keys(s).sort(), Object.keys(newSave()).sort());
});

test('overdrive is a reward, not a state: capped adrenaline per gain, a rest afterwards', async () => {
  const { addSpark } = await import('../src/game.js');
  const run = quietRun();
  run.mods.adren = 100;
  const p = run.player;
  addSpark(run, p.x, p.y, true);
  step(run, 1 / 60);
  assert.ok(run.adren > 0.29 && run.adren <= 0.3, `one gold spark gives ${run.adren}`);
  run.adren = 1; addSpark(run, p.x, p.y, false); step(run, 1 / 60);
  assert.ok(run.od > 0, 'overdrive');
  run.od = 0.001; step(run, 1 / 60);
  assert.equal(run.od, 0); assert.ok(run.odRest > 3.9);
  addSpark(run, p.x, p.y, true); step(run, 1 / 60);
  assert.equal(run.adren, 0, 'the bar rests after an overdrive');
});

test('overtime: from four minutes on every minute is harder; not in journey stages', async () => {
  const run = quietRun();
  run.bossT = 1e9;
  run.t = TUNE_OVERTIME - 0.01;
  tick(run, 0.5);
  assert.ok(run.out.some((e) => e.type === 'overtime'), 'announced');
  run.t = TUNE_OVERTIME + 120; step(run, 1 / 60);
  assert.ok(Math.abs(run.overtime - 2) < 0.01);
  run.adren = 0; run.mods.adren = 1;
  const { addSpark } = await import('../src/game.js');
  addSpark(run, run.player.x, run.player.y, false); step(run, 1 / 60);
  assert.ok(Math.abs(run.adren - 0.006) < 0.001, 'adrenaline fills at half speed after two minutes of overtime');
  run.adren = 1; addSpark(run, run.player.x, run.player.y, false); step(run, 1 / 60);
  assert.ok(run.od < run.mods.odTime * 0.67 + 0.01, 'and overdrive is shorter');
  const { STAGES } = await import('../src/content/journey.js');
  const st = quietRun({ mode: 'journey', stage: STAGES[0] });
  st.t = 400; step(st, 1 / 60);
  assert.equal(st.overtime, 0);
});

test('the Eclipse blinks: marks a spot away from the player, appears there with a ring, stays, glides back', async () => {
  const { spawnBoss } = await import('../src/game.js');
  const { BOSSES, PATTERNS } = await import('../src/content/bosses.js');
  const run = createRun({ seed: 8 });
  run.hzT = run.evT = run.zoneT = run.powT = Infinity;
  run.bossN = BOSSES.findIndex((b) => b.id === 'eclipse');
  const b = spawnBoss(run);
  assert.equal(b.def.id, 'eclipse');
  for (let i = 0; i < 120; i++) step(run, 1 / 60);
  run.player.inv = 99;
  PATTERNS.blink(run, b, run.rng);
  b.patT = 99;
  const bl = b.blink, x0 = b.x, y0 = b.y;
  assert.ok(Math.hypot(bl.tx - run.player.x, bl.ty - run.player.y) > 170, 'not next to the player');
  for (let i = 0; i < 30; i++) step(run, 1 / 60);
  assert.ok(Math.hypot(b.x - x0, b.y - y0) < 1, 'waits while the spot is marked');
  const n = run.hazards.length;
  for (let i = 0; i < 30; i++) step(run, 1 / 60);
  assert.ok(Math.hypot(b.x - bl.tx, b.y - bl.ty) < 1, 'appears at the spot');
  assert.ok(run.hazards.length >= n + 8 && run.out.some((e) => e.type === 'bossBlink'), 'with a ring of bullets');
  for (let i = 0; i < 150; i++) step(run, 1 / 60);
  assert.equal(b.blink, null);
});

test('with every power taken a level-up pays points instead of an empty choice', async () => {
  const { perksLeft } = await import('../src/game.js');
  const run = quietRun();
  for (const p of PERKS) run.perks[p.id] = p.max;
  recompute(run);
  assert.equal(perksLeft(run), false);
  const s0 = run.score;
  run.xp = run.xpNext * 1.5;
  const { addSpark } = await import('../src/game.js');
  addSpark(run, run.player.x, run.player.y, false);
  for (let i = 0; i < 3; i++) step(run, 1 / 60);
  assert.ok(run.level >= 2 && run.pendingLevels === 0 && run.score > s0 + 500, 'no stuck level-up, points instead');
});

test('the splitter blinks on the screen, then bursts into six shards that fly outwards', async () => {
  const { spawnHazard } = await import('../src/game.js');
  const run = quietRun();
  run.player.inv = 99; run.bossT = run.powT = run.zoneT = Infinity;
  const h = spawnHazard(run, 'splitter');
  h.x = 200; h.y = 300; h.vx = 0; h.vy = 0; h.entered = true;
  assert.ok(h.burstIn > 1 && h.burstIn < 2);
  tick(run, 0.5);
  assert.ok(!h.dead, 'waits while it blinks');
  for (let i = 0; i < 120 && !h.dead; i++) step(run, 1 / 60);
  assert.ok(h.dead && run.out.some((e) => e.type === 'split'));
  tick(run, 0.4);
  const shards = run.hazards.filter((x) => x.shard && !x.dead);
  assert.equal(shards.length, 6);
  for (const s of shards) assert.ok(Math.hypot(s.x - 200, s.y - 300) > 40 && s.type === 'splitter', 'flying outwards, named after the splitter');
});

test('level-ups wait without stopping the run; the start power still stops it', async () => {
  const { waitsForPick, dash } = await import('../src/game.js');
  const run = quietRun();
  run.pendingLevels = 2;
  assert.equal(waitsForPick(run), false);
  const t0 = run.t;
  tick(run, 0.5);
  assert.ok(run.t > t0 + 0.4, 'the run goes on');
  assert.equal(dash(run), true, 'and the player can dash');
  assert.ok(pickPerk(run, rollChoices(run)[0]) && run.pendingLevels === 1, 'a pick can be made at any time');
  run.choosing = true;
  const t1 = run.t;
  tick(run, 0.5);
  assert.equal(run.t, t1, 'while the cards are open the run stands still');
  run.choosing = false;
  run.startPicks = 1;
  assert.equal(waitsForPick(run), true, 'the start power stops the run');
});

test('the update check knows every file of the game', async () => {
  const { APP_FILES } = await import('../src/files.js');
  const { readdirSync } = await import('node:fs');
  const all = readdirSync(new URL('../src/', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => 'src/' + f.replaceAll('\\', '/'));
  for (const f of all) assert.ok(APP_FILES.includes(f), f + ' is missing in src/files.js');
  for (const f of APP_FILES) assert.ok(f.startsWith('src/') ? all.includes(f) : true, f + ' does not exist');
});

test('the calm start: fewer hazards and fewer aimed ones in the first seconds of a normal run', async () => {
  const { openRamp } = await import('../src/content/hazards.js');
  const r = createRun({ seed: 3 });
  assert.equal(openRamp(r), 0);
  r.t = TUNE.openTime / 2; assert.equal(openRamp(r), 0.5);
  r.t = TUNE.openTime + 1; assert.equal(openRamp(r), 1);
  assert.equal(openRamp(createRun({ seed: 3, mode: 'blitz' })), 1, 'the blitz starts hot');
  // hazards in the first 20 s: about half of what comes 20 s later
  const count = (t0) => { const run = createRun({ seed: 11 }); run.t = t0; run.player.lives = 99; run.player.inv = 1e9; run.evT = run.bossT = run.zoneT = run.powT = 1e9; let n = 0; const seen = new Set();
    for (let i = 0; i < 20 * 60; i++) { step(run, 1 / 60); for (const h of run.hazards) if (!seen.has(h)) { seen.add(h); n++; } } return n; };
  const early = count(0), later = count(TUNE.openTime);
  assert.ok(early < later * 0.8, `${early} early vs ${later} later`);
});

test('an old save with more upgrade levels than now allowed gets them paid back', () => {
  const mem = new Map([['dopamin.v2', JSON.stringify({ ...newSave(), crystals: 10, meta: { shield: 2, magnet: 1 } })]]);
  const s = loadSave({ getItem: (k) => mem.get(k) ?? null });
  assert.equal(s.meta.shield, 1);
  assert.equal(s.meta.magnet, 1);
  assert.equal(s.crystals, 10 + metaCost('shield', 1));
});

test('the ascent: only with every upgrade at the top; upgrades start again, runs pay more crystals', async () => {
  const { META, canAscend, ascend, ASCENT_BONUS } = await import('../src/content/meta.js');
  const { crystalsFor } = await import('../src/game.js');
  const s = newSave();
  assert.equal(canAscend(s), false);
  assert.equal(ascend(s), false);
  for (const u of META) s.meta[u.id] = u.max;
  s.crystals = 77;
  assert.ok(ascend(s));
  assert.deepEqual(s.meta, {});
  assert.equal(s.prestige, 1);
  assert.equal(s.crystals, 77, 'crystals are kept');
  const a = createRun({ seed: 2 }), b = createRun({ seed: 2, prestige: 2 });
  a.score = b.score = 50000; a.t = b.t = 120;
  assert.equal(crystalsFor(b), Math.round(crystalsFor(a) * (1 + 2 * ASCENT_BONUS)));
});

test('a quiet moment: nothing dangerous near the player (the power cards may open then)', () => {
  const run = quietRun();
  tick(run, 1);
  assert.ok(run.quiet > 0.9, 'an empty field is quiet');
  const p = run.player;
  run.hazards.push({ kind: 'body', type: 'drifter', x: p.x + 80, y: p.y, vx: 0, vy: 0, r: 12, ttl: 5 });
  tick(run, 0.1);
  assert.equal(run.quiet, 0, 'a hazard close by is not');
  run.hazards = [{ kind: 'laser', type: 'laser', t: 0, warn: 5, on: 0.3, w: 16, x1: 0, y1: p.y + 40, x2: run.W, y2: p.y + 40 }];
  tick(run, 0.2);
  assert.equal(run.quiet, 0, 'nor a laser warning next to the player');
  run.hazards = [];
  run.od = 2;
  tick(run, 0.2);
  assert.equal(run.quiet, 0, 'nor an overdrive');
});

test('the daily streak forgives one missed day, not two', async () => {
  const { streakAfter } = await import('../src/content/streak.js');
  assert.deepEqual(streakAfter({ last: '2026-12-22', n: 4 }, '2026-12-23'), { n: 5, kept: false });
  assert.deepEqual(streakAfter({ last: '2026-12-21', n: 4 }, '2026-12-23'), { n: 5, kept: true });
  assert.deepEqual(streakAfter({ last: '2026-12-20', n: 4 }, '2026-12-23'), { n: 1, kept: false });
  assert.deepEqual(streakAfter({ last: '', n: 0 }, '2026-12-23'), { n: 1, kept: false });
  assert.deepEqual(streakAfter({ last: '2026-02-28', n: 2 }, '2026-03-02'), { n: 3, kept: true });
});

test('the chest: after four chests of crystals the fifth has a look for sure', async () => {
  const { openChest, CHEST_GOAL } = await import('../src/content/chest.js');
  const s = newSave();
  s.chest = CHEST_GOAL * 5;
  const kinds = [];
  for (let i = 0; i < 5; i++) kinds.push(openChest(s, () => 0.5).type); // 0.5: never a look by chance
  assert.deepEqual(kinds.slice(0, 4), ['crystals', 'crystals', 'crystals', 'crystals']);
  assert.notEqual(kinds[4], 'crystals');
  assert.equal(s.chestDry, 0);
});

test('ending a run from the pause screen: it counts, with what it earned, and nothing got the player', async () => {
  const { giveUp } = await import('../src/game.js');
  const run = quietRun();
  run.score = 5000; run.t = 40;
  giveUp(run);
  assert.ok(run.over && run.result.gaveUp && run.result.killer === null);
  assert.ok(run.result.crystals > 0 && run.result.score === 5000);
  giveUp(run); // twice does nothing
  assert.ok(run.result.gaveUp);
});

test('cascade: sparks split twice as often as with mitosis, and some new ones are golden', () => {
  const split = (cascade) => {
    const run = quietRun({ seed: 5 });
    run.mods.split = 1; run.mods.cascade = cascade; run.player.lives = 99;
    let made = 0, gold = 0;
    for (let i = 0; i < 400; i++) {
      run.sparks = [{ x: run.player.x, y: run.player.y, vx: 0, vy: 0, gold: false, life: 5, rot: 0, born: 1 }];
      step(run, 1 / 60);
      made += run.sparks.length; gold += run.sparks.filter((s) => s.gold).length;
    }
    return { made, gold };
  };
  const a = split(0), b = split(1);
  assert.ok(b.made > a.made * 1.5, `${b.made} vs ${a.made}`);
  assert.equal(a.gold, 0);
  assert.ok(b.gold > 0, 'golden splits');
});

test('a save as a backup code: back and forth, umlauts and all; broken codes are refused', async () => {
  const { exportSave, importSave } = await import('../src/save.js');
  const s = newSave();
  s.crystals = 1234; s.runs = 7; s.lang = 'de'; s.history = [{ s: 5, m: 'normal', t: 3, d: 'Mär' }];
  const code = exportSave(s);
  assert.ok(code.startsWith('DOPAMIN1:'));
  const back = importSave('  ' + code.slice(0, 20) + '\n' + code.slice(20) + ' ');
  assert.equal(back.crystals, 1234); assert.equal(back.runs, 7); assert.equal(back.history[0].d, 'Mär');
  assert.equal(importSave('hello'), null);
  assert.equal(importSave('DOPAMIN1:@@@'), null);
  assert.equal(importSave('DOPAMIN1:' + btoa('{"v":1}')), null);
});

test('after the last hit nothing else happens: one death, no more points', () => {
  const run = quietRun();
  const p = run.player;
  const onTop = () => ({ kind: 'body', type: 'drifter', x: p.x, y: p.y, vx: 0, vy: 0, r: 20, ttl: 5 });
  run.hazards.push(onTop(), onTop());
  run.sparks.push({ x: p.x, y: p.y, vx: 0, vy: 0, gold: true, life: 5, rot: 0, born: 1 });
  step(run, 1 / 60);
  assert.ok(run.over);
  assert.equal(run.out.filter((e) => e.type === 'death').length, 1);
  assert.equal(p.lives, 0);
  assert.equal(run.score, run.result.score);
});

test('a hazard already destroyed cannot hit any more', () => {
  const run = quietRun();
  const p = run.player;
  run.hazards.push({ kind: 'body', type: 'drifter', x: p.x, y: p.y, vx: 0, vy: 0, r: 20, ttl: 5, dead: true });
  step(run, 1 / 60);
  assert.ok(!run.over);
});

test('banners: a read one is not cut off, minor ones are left out, important ones wait in order', async () => {
  const { createBannerQueue } = await import('../src/banners.js');
  const shown = [], q = createBannerQueue((b) => shown.push(b.txt));
  q.push({ txt: 'a' }, 0);
  q.push({ txt: 'minor', minor: true }, 0.1);
  q.push({ txt: 'b' }, 0.2);
  q.push({ txt: 'c' }, 0.3);
  assert.deepEqual(shown, ['a']);
  q.tick(1); assert.deepEqual(shown, ['a', 'b']);
  q.tick(1.5); assert.deepEqual(shown, ['a', 'b']);
  q.tick(2); assert.deepEqual(shown, ['a', 'b', 'c']);
  q.push({ txt: 'd' }, 2.1);
  q.tick(9); assert.ok(!shown.includes('d'), 'too late to mean anything');
  q.push({ txt: 'e' }, 9); q.push({ txt: 'f' }, 9.1); q.clear(); q.tick(20);
  assert.deepEqual(shown.slice(-1), ['e']);
});

test('a swinging hazard is not lost by swinging over the edge: it is gone when its path has left', async () => {
  const { zigzag } = await import('../src/content/hazards.js');
  for (let seed = 1; seed <= 200; seed++) {
    const run = quietRun({ seed });
    run.player.inv = 1e9; // nothing touches: only the path decides
    const h = { ...zigzag(run, run.rng), type: 'zigzag' };
    run.hazards.push(h);
    for (let i = 0; i < 60 * 20 && !h.dead; i++) step(run, 1 / 60);
    const s = h.snake, deep = s.bx > 20 && s.bx < run.W - 20 && s.by > 20 && s.by < run.H - 20;
    assert.ok(!(h.dead && h.ttl > 0 && deep), `seed ${seed}: removed while its path was on the screen`);
  }
});

test('the satellites stop with the last hit', () => {
  const run = quietRun();
  const p = run.player;
  run.perks.orbit = 1; recompute(run); run.mods.shieldMax = 0;
  step(run, 1 / 60);
  // one hazard on the player (the last hit), another where a satellite will be
  run.hazards.push({ kind: 'body', type: 'drifter', x: p.x, y: p.y, vx: 0, vy: 0, r: 20, ttl: 5 });
  const a = run.orbA + (1 / 60) * 3.4;
  run.orbs[0].cd = 0;
  run.hazards.push({ kind: 'body', type: 'drifter', x: p.x + Math.cos(a) * 48, y: p.y + Math.sin(a) * 48, vx: 0, vy: 0, r: 6, ttl: 5 });
  step(run, 1 / 60);
  assert.ok(run.over);
  assert.equal(run.score, run.result.score);
  assert.equal(run.smashed, run.result.smashed);
});

test('words at the same spot stack instead of covering each other', async () => {
  const { newFx, text } = await import('../src/fx.js');
  const fx = newFx();
  text(fx, 100, 300, 'Close!', '#fff', 20);
  text(fx, 110, 300, 'Hot!', '#fff', 20);
  text(fx, 300, 300, 'Far', '#fff', 20);
  const [a, b, c] = fx.texts;
  assert.ok(a.y - b.y >= 20, 'the second sits above the first');
  assert.equal(c.y, 300);
});

test('a backup code pasted with the note it was shared with is read', async () => {
  const { newSave, exportSave, importSave } = await import('../src/save.js');
  const s = newSave(); s.crystals = 77;
  const code = exportSave(s);
  assert.equal(importSave(`My Dopamin progress:\n${code}`).crystals, 77);
  assert.equal(importSave(code.slice(0, 30) + '\n' + code.slice(30) + '\n').crystals, 77);
  assert.equal(importSave(code + '\nSent from my phone').crystals, 77);
  assert.equal(importSave('nothing here'), null);
});

test('the chest keeps count of its dry chests across reloads', async () => {
  const { newSave, loadSave } = await import('../src/save.js');
  const s = { ...newSave(), chestDry: 3 };
  assert.equal(loadSave({ getItem: () => JSON.stringify(s) }).chestDry, 3);
});

test('a mode that starts further on does not count its head start', async () => {
  const { MISSION_BY_ID } = await import('../src/content/missions.js');
  const run = createRun({ W: 390, H: 800, seed: 1, stage: { id: '5-1', zone: 4, t0: 130, goals: [1, 2, 3], metric: 'time', seed: 1 }, mode: 'journey' });
  assert.equal(MISSION_BY_ID.time.stat(run), 0);
  assert.equal(MISSION_BY_ID.zone.stat(run), 1);
});

test('every mode has its icon in the history, and odd links are harmless', async () => {
  const { makeTr } = await import('../src/i18n.js');
  const { MODES } = await import('../src/content/modes.js');
  const { parseChallenge } = await import('../src/share.js');
  for (const lang of ['de', 'en']) for (const id of Object.keys(MODES)) if (id !== 'tutorial') assert.ok(!makeTr(lang)('modeIcons.' + id).startsWith('modeIcons'), `${lang} ${id}`);
  for (const m of ['constructor', '__proto__', 'toString']) assert.equal(parseChallenge(`?c=5&m=${m}`).mode, 'normal');
});

test('the daily world is the same for everybody: whatever the player does and however fast the phone is', () => {
  const world = (hz, move) => {
    const run = createRun({ W: 390, H: 800, seed: 20261225, mode: 'daily' });
    const seen = [], known = new Set();
    for (let i = 0; i < 90 * hz; i++) {
      run.player.inv = 1e9;
      move(run, i / hz);
      step(run, 1 / hz);
      for (const h of run.hazards) if (!known.has(h)) { known.add(h); if (!h.of && h.type !== 'bullet' && h.type !== 'seeker' && !h.fromBoss && !h.shard) seen.push(h.type); }
    }
    return seen;
  };
  const still = world(60, () => {}), busy = world(120, (run, t) => { run.player.tx = 195 + Math.sin(t) * 150; run.player.ty = 500 + Math.cos(t * 1.3) * 200; });
  const n = Math.min(still.length, busy.length);
  let same = 0;
  for (let i = 0; i < n; i++) if (still[i] === busy[i]) same++;
  assert.ok(n > 40 && same / n > 0.9, `${same} of ${n} the same`);
});

test('the golden sparks of the daily world do not depend on the player either', () => {
  const sparks = (move) => {
    const run = createRun({ W: 390, H: 800, seed: 20261225, mode: 'daily' });
    const seen = new Map(); // a timed spark is known by its turn, drawn from the world's stream
    for (let i = 0; i < 60 * 60; i++) {
      run.player.inv = 1e9; move(run, i / 60);
      step(run, 1 / 60);
      for (const s of run.sparks) if (s.born < 0.1) seen.set((s.rot - s.born * 3).toFixed(6), s.gold);
    }
    return seen;
  };
  const a = sparks(() => {}), b = sparks((run, t) => { run.player.tx = 195 + Math.sin(t) * 150; });
  const both = [...a.keys()].filter((k) => b.has(k));
  assert.ok(both.length > 30, 'the same sparks come: ' + both.length);
  for (const k of both) assert.equal(b.get(k), a.get(k));
});

test('what a boss is still firing ends with the boss', async () => {
  const { PATTERNS } = await import('../src/content/bosses.js');
  const { eventApi } = await import('../src/rules/hazards.js');
  const run = quietRun();
  run.player.inv = 1e9;
  const b = spawnBoss(run);
  b.patT = 1e9;
  PATTERNS.spiral(run, b, run.rng, eventApi(run, { boss: b }));
  run.boss = null;
  for (let i = 0; i < 180; i++) step(run, 1 / 60);
  assert.equal(run.hazards.filter((h) => h.type === 'bullet').length, 0);
});

test('no card that would do nothing under a mutator', () => {
  const run = createRun({ W: 390, H: 800, seed: 3, mutators: ['nomagnet', 'nodash'] });
  for (let i = 0; i < 300; i++) for (const id of rollChoices(run)) assert.ok(id !== 'magnet' && id !== 'dash', id);
});

test('a stage with certain hazards gets no other ones from events', async () => {
  const { STAGES } = await import('../src/content/journey.js');
  for (const stage of (STAGES || []).filter((s) => s.only)) {
    const run = createRun({ W: 390, H: 800, seed: stage.seed, stage, mode: 'journey' });
    const extra = new Set();
    for (let i = 0; i < 60 * 60 && !run.over; i++) {
      run.player.inv = 1e9; run.stars = 0; run.score = 0;
      step(run, 1 / 60);
      for (const h of run.hazards) if (!stage.only.includes(h.type) && !['bullet', 'seeker', 'bounty', 'ring', 'splitter'].includes(h.type) && !h.fromBoss) extra.add(h.type);
    }
    assert.deepEqual([...extra], [], stage.id);
  }
});
