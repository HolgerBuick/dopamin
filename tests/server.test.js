import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { startServer } from '../server/index.js';
import { cleanName, daySeed } from '../shared.js';

async function withServer(fn, opts = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dopamin-'));
  const s = await startServer({ port: 0, dataDir, today: () => '2026-12-17', ...opts });
  const base = `http://localhost:${s.port}`;
  try { await fn(base, s, dataDir); } finally { await s.close(); }
}
const post = (base, body) => fetch(base + '/api/score', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const run = (over = {}) => ({ id: 'player-0001', name: 'Holly', score: 1000, time: 60, level: 5, ...over });

// A WebSocket client that collects messages and can wait for a certain type.
function client(base) {
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws');
  const got = [], waiters = [];
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    got.push(m);
    for (const w of [...waiters]) if (w.t === m.t) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); }
  });
  return {
    ws, got,
    open: () => new Promise((r) => ws.on('open', r)),
    send: (m) => ws.send(JSON.stringify(m)),
    wait: (t) => {
      const seen = got.find((m) => m.t === t && !m.used);
      if (seen) { seen.used = true; return Promise.resolve(seen); }
      return new Promise((resolve, reject) => { waiters.push({ t, resolve }); setTimeout(() => reject(new Error('timeout waiting for ' + t)), 2000); });
    },
  };
}

test('names are cleaned and the daily seed is stable', () => {
  assert.equal(cleanName('  Max   <b>Power</b> '), 'Max bPowerb');
  assert.equal(cleanName('x'), '');
  assert.equal(cleanName('a'.repeat(40)).length, 16);
  assert.equal(daySeed('2026-12-17'), daySeed('2026-12-17'));
  assert.notEqual(daySeed('2026-12-17'), daySeed('2026-12-18'));
});

test('health, static files and bad paths', () => withServer(async (base) => {
  const h = await (await fetch(base + '/api/health')).json();
  assert.equal(h.ok, true);
  assert.equal((await fetch(base + '/')).status, 200);
  assert.equal((await fetch(base + '/src/game.js')).status, 200);
  assert.equal((await fetch(base + '/server/index.js')).status, 404);
  assert.equal((await fetch(base + '/../package.json')).status, 404);
  assert.equal((await fetch(base + '/api/score', { method: 'OPTIONS' })).headers.get('access-control-allow-origin'), '*');
}));

test('scores: best per player, ranks, daily board, saved to disk', () => withServer(async (base, s, dataDir) => {
  assert.deepEqual((await (await post(base, run({ daily: true, day: '2026-12-17' }))).json()).rank, { all: 1, day: 1 });
  await post(base, run({ id: 'player-0002', name: 'Bob', score: 5000 }));
  await post(base, run({ score: 300 })); // worse: keeps the best
  const top = await (await fetch(base + '/api/top?board=all&id=player-0001')).json();
  assert.deepEqual(top.list.map((e) => [e.name, e.score]), [['Bob', 5000], ['Holly', 1000]]);
  assert.deepEqual(top.me, { rank: 2, score: 1000 });
  const day = await (await fetch(base + '/api/top?board=day')).json();
  assert.equal(day.list.length, 1);
  // a daily score for a day long gone is not counted
  assert.equal((await (await post(base, run({ id: 'player-0003', daily: true, day: '2026-01-01' }))).json()).rank.day, undefined);
  await s.close();
  const saved = JSON.parse(await readFile(join(dataDir, 'scores.json'), 'utf8'));
  assert.equal(saved.boards.all.length, 3);
  // reopening keeps the scores
  const s2 = await startServer({ port: 0, dataDir, today: () => '2026-12-17' });
  const again = await (await fetch(`http://localhost:${s2.port}/api/top?board=all`)).json();
  assert.equal(again.list[0].name, 'Bob');
  await s2.close();
}));

test('scores: bad input is refused', () => withServer(async (base) => {
  assert.equal((await post(base, run({ name: '' }))).status, 400);
  assert.equal((await post(base, run({ id: 'x' }))).status, 400);
  assert.equal((await post(base, run({ score: 1e9, time: 10 }))).status, 400);
  assert.equal((await fetch(base + '/api/score', { method: 'POST', body: '{nope' })).status, 400);
}));

test('duel: quick match, same world, positions and attacks are relayed, first death loses', () => withServer(async (base) => {
  const a = client(base), b = client(base);
  await Promise.all([a.open(), b.open()]);
  a.send({ t: 'hello', name: 'Anna' }); b.send({ t: 'hello', name: 'Ben' });
  a.send({ t: 'quick' });
  await a.wait('waiting');
  b.send({ t: 'quick' });
  const [sa, sb] = await Promise.all([a.wait('start'), b.wait('start')]);
  assert.equal(sa.seed, sb.seed);
  assert.equal(sa.opp, 'Ben');
  assert.equal(sb.opp, 'Anna');
  a.send({ t: 'state', x: 0.5, y: 2, s: 120, od: true, lv: 3 });
  const opp = await b.wait('opp');
  assert.deepEqual([opp.x, opp.y, opp.s, opp.od], [0.5, 1, 120, true]);
  a.send({ t: 'attack', kind: 'lasers' });
  assert.equal((await b.wait('attack')).kind, 'lasers');
  a.send({ t: 'attack', kind: 'lasers' }); // too soon: dropped
  a.send({ t: 'attack', kind: 'nuke' });   // unknown: dropped
  b.send({ t: 'dead', s: 10 });
  const [ea, eb] = await Promise.all([a.wait('end'), b.wait('end')]);
  assert.equal(ea.win, true);
  assert.equal(eb.win, false);
  assert.equal(b.got.filter((m) => m.t === 'attack').length, 1);
  a.ws.close(); b.ws.close();
}));

test('duel: room codes, wrong codes, and leaving gives the win to the other', () => withServer(async (base) => {
  const a = client(base), b = client(base);
  await Promise.all([a.open(), b.open()]);
  a.send({ t: 'create' });
  const { code } = await a.wait('room');
  assert.match(code, /^[A-Z]{4}$/);
  b.send({ t: 'join', code: 'ZZZZ' === code ? 'YYYY' : 'ZZZZ' });
  assert.equal((await b.wait('error')).msg, 'noRoom');
  b.send({ t: 'join', code: code.toLowerCase() });
  await Promise.all([a.wait('start'), b.wait('start')]);
  a.ws.close();
  const e = await b.wait('end');
  assert.equal(e.win, true);
  assert.equal(e.left, true);
  b.ws.close();
}));
