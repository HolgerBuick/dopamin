// Live duels over WebSocket. The server pairs two players (quick match or a room code), gives both the same
// world (seed) and relays positions and attacks. The first one to die loses; leaving counts as losing.
import { cleanName, ATTACKS } from '../shared.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const num = (v, lo, hi) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : lo);

export function createLobby({ now = Date.now, random = Math.random } = {}) {
  const clients = new Set();
  const rooms = new Map();  // code -> waiting client
  let queue = null;         // client waiting for a quick match

  const send = (c, m) => { if (c && c.ws.readyState === 1) c.ws.send(JSON.stringify(m)); };
  const other = (c) => (c.match ? (c.match.a === c ? c.match.b : c.match.a) : null);

  function connect(ws) {
    const c = { ws, name: 'Player', match: null, room: null, lastState: 0, lastAttack: 0, dead: false };
    clients.add(c);
    send(c, { t: 'welcome', online: clients.size });
    ws.on('message', (data) => {
      let m;
      try { m = JSON.parse(data); } catch { return; }
      if (m && typeof m.t === 'string') handle(c, m);
    });
    ws.on('close', () => { leave(c); clients.delete(c); });
  }

  function stopWaiting(c) {
    if (queue === c) queue = null;
    if (c.room) { rooms.delete(c.room); c.room = null; }
  }

  function newCode() {
    for (;;) {
      let code = '';
      for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(random() * CODE_CHARS.length)];
      if (!rooms.has(code)) return code;
    }
  }

  function start(a, b) {
    stopWaiting(a); stopWaiting(b);
    const match = { a, b, over: false, seed: Math.floor(random() * 2 ** 31) };
    for (const [me, opp] of [[a, b], [b, a]]) {
      me.match = match; me.dead = false;
      send(me, { t: 'start', seed: match.seed, opp: opp.name });
    }
  }

  // The match is decided: `loser` died or left.
  function decide(loser, left = false) {
    const m = loser.match;
    if (!m || m.over) return;
    m.over = true;
    send(loser, { t: 'end', win: false });
    send(other(loser), { t: 'end', win: true, left });
  }

  function leave(c) {
    stopWaiting(c);
    if (c.match) {
      const o = other(c);
      decide(c, true);
      c.match = null;
      if (o) send(o, { t: 'oppGone' });
    }
  }

  function handle(c, m) {
    switch (m.t) {
      case 'hello': c.name = cleanName(m.name) || 'Player'; break;
      case 'quick':
        leave(c);
        if (queue && queue !== c && queue.ws.readyState === 1) start(queue, c);
        else { queue = c; send(c, { t: 'waiting' }); }
        break;
      case 'create':
        leave(c);
        c.room = newCode();
        rooms.set(c.room, c);
        send(c, { t: 'room', code: c.room });
        break;
      case 'join': {
        const host = rooms.get(String(m.code || '').toUpperCase().trim());
        if (!host || host === c) { send(c, { t: 'error', msg: 'noRoom' }); break; }
        leave(c);
        start(host, c);
        break;
      }
      case 'cancel': leave(c); break;
      case 'state': {
        const o = other(c);
        if (!o || o.match !== c.match || now() - c.lastState < 50) break;
        c.lastState = now();
        send(o, { t: 'opp', x: num(m.x, 0, 1), y: num(m.y, 0, 1), s: Math.floor(num(m.s, 0, 1e12)), od: !!m.od, lv: Math.floor(num(m.lv, 1, 999)) });
        break;
      }
      case 'attack': {
        const o = other(c);
        if (!o || c.match.over || !ATTACKS.includes(m.kind) || now() - c.lastAttack < 1000) break;
        c.lastAttack = now();
        send(o, { t: 'attack', kind: m.kind });
        break;
      }
      case 'dead':
        if (c.match && !c.dead) { c.dead = true; decide(c); }
        break;
    }
  }

  return { connect, count: () => clients.size, close: () => { for (const c of clients) c.ws.close(); } };
}
