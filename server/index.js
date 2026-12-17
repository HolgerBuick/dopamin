// The game server: serves the game's files, the leaderboard API and live duels (WebSocket /ws).
// Start: `npm start` (PORT, DATA_DIR from the environment).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createScores } from './scores.js';
import { createLobby } from './duel.js';
import { cleanName, dayKey } from '../shared.js';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const FILES = new Set(['index.html', 'sw.js', 'styles.css', 'manifest.webmanifest', 'icon.svg', 'shared.js']);
const isPublic = (p) => FILES.has(p) || /^src\/[\w/-]+\.js$/.test(p) || /^icons\/[\w-]+\.png$/.test(p);

// The API is public and has no cookies, so any page (e.g. the GitHub Pages copy) may call it.
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type' };

export async function startServer({ port = 3000, dataDir = join(ROOT, 'data'), today = dayKey } = {}) {
  const scores = await createScores(dataDir);
  const lobby = createLobby();
  const hits = new Map(); // ip -> recent score submissions (simple rate limit)

  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS }); res.end(JSON.stringify(body)); };

  async function readBody(req) {
    let s = '';
    for await (const chunk of req) { s += chunk; if (s.length > 2000) throw new Error('too big'); }
    return JSON.parse(s);
  }

  function limited(ip) {
    const t = Date.now(), list = (hits.get(ip) || []).filter((x) => t - x < 60000);
    list.push(t);
    hits.set(ip, list);
    if (hits.size > 5000) hits.clear();
    return list.length > 20;
  }

  async function postScore(req, res) {
    const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress;
    if (limited(ip)) return json(res, 429, { error: 'slow down' });
    let b;
    try { b = await readBody(req); } catch { return json(res, 400, { error: 'bad body' }); }
    const name = cleanName(b.name), id = String(b.id || '');
    const score = Math.floor(+b.score), time = +b.time, level = Math.floor(+b.level);
    if (!name || !/^[a-z0-9-]{8,40}$/i.test(id)) return json(res, 400, { error: 'bad player' });
    if (!(score >= 0 && time > 0 && time < 36000 && level >= 1 && level < 1000)) return json(res, 400, { error: 'bad run' });
    if (score > 30000 * time + 5000) return json(res, 400, { error: 'implausible' });
    const entry = { id, name, score, time: Math.round(time), level, at: Date.now() };
    const day = today();
    scores.prune(day);
    const out = { all: scores.submit('all', entry) };
    // a daily run counts for today (or yesterday, if it started before midnight)
    if (b.daily) {
      const yesterday = dayKey(new Date(Date.parse(day) - 864e5));
      if (b.day === day || b.day === yesterday) out.day = scores.submit('day:' + b.day, entry);
    }
    json(res, 200, { rank: out });
  }

  function getTop(url, res) {
    const which = url.searchParams.get('board') === 'day' ? 'day:' + today() : 'all';
    const id = url.searchParams.get('id') || '';
    const me = scores.entryOf(which, id);
    json(res, 200, { board: which, list: scores.top(which, 50), me: me ? { rank: scores.rank(which, id), score: me.score } : null });
  }

  async function serveFile(url, res) {
    const p = normalize(decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html');
    if (!isPublic(p)) { res.writeHead(404).end('not found'); return; }
    try { res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(await readFile(join(ROOT, p))); }
    catch { res.writeHead(404).end('not found'); }
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname.startsWith('/api/')) {
        if (req.method === 'OPTIONS') { res.writeHead(204, CORS).end(); return; }
        if (url.pathname === '/api/health') return json(res, 200, { ok: true, online: lobby.count(), day: today() });
        if (url.pathname === '/api/top' && req.method === 'GET') return getTop(url, res);
        if (url.pathname === '/api/score' && req.method === 'POST') return await postScore(req, res);
        return json(res, 404, { error: 'not found' });
      }
      await serveFile(url, res);
    } catch (e) {
      console.error(e);
      if (!res.headersSent) json(res, 500, { error: 'server error' });
    }
  });
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
  wss.on('connection', (ws) => lobby.connect(ws));
  await new Promise((r) => server.listen(port, r));

  return {
    port: server.address().port,
    async close() { lobby.close(); wss.close(); await new Promise((r) => server.close(r)); await scores.flush(); },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await startServer({ port: +process.env.PORT || 3000, dataDir: process.env.DATA_DIR || undefined });
  console.log(`Dopamin server on http://localhost:${s.port}`);
  const stop = async () => { await s.close(); process.exit(0); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
