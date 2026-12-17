// Connection to the game server (leaderboard API + live duels). The game works without it.
// Where the server is: ONLINE_URL in config.js, or the page's own address when the server itself serves the
// game (e.g. `npm start`). localStorage 'dopamin.server' overrides both (for testing).
import { ONLINE_URL } from './config.js';

export function createOnline() {
  let base = null, ws = null;
  const handlers = {}, pending = [];
  const emit = (t, m) => (handlers[t] || []).forEach((f) => f(m));

  function candidates() {
    const list = [localStorage.getItem('dopamin.server'), ONLINE_URL];
    if (location.protocol.startsWith('http')) list.push(location.origin);
    return [...new Set(list.filter(Boolean).map((u) => u.replace(/\/+$/, '')))];
  }

  // Finds a reachable server; true when online features can be used.
  async function probe() {
    if (base) return true;
    for (const b of candidates()) {
      try {
        const r = await fetch(b + '/api/health', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
        if (r.ok && (await r.json()).ok) { base = b; return true; }
      } catch {}
    }
    return false;
  }

  async function api(path, body) {
    if (!(await probe())) throw new Error('offline');
    const r = await fetch(base + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
    if (!r.ok) throw new Error('http ' + r.status);
    return r.json();
  }

  async function connect(name) {
    if (ws && ws.readyState <= 1) return true;
    if (!(await probe())) return false;
    ws = new WebSocket(base.replace(/^http/, 'ws') + '/ws');
    ws.onopen = () => { ws.send(JSON.stringify({ t: 'hello', name })); while (pending.length) ws.send(pending.shift()); };
    ws.onmessage = (e) => { try { const m = JSON.parse(e.data); emit(m.t, m); } catch {} };
    ws.onclose = () => { ws = null; pending.length = 0; emit('closed', {}); };
    return true;
  }

  function send(m) {
    const s = JSON.stringify(m);
    if (ws?.readyState === 1) ws.send(s);
    else if (ws) pending.push(s);
  }

  return {
    probe,
    get ready() { return !!base; },
    top: (board, id) => api(`/api/top?board=${board}&id=${encodeURIComponent(id)}`),
    submit: (entry) => api('/api/score', entry),
    connect, send,
    on: (t, f) => { (handlers[t] ||= []).push(f); },
  };
}
