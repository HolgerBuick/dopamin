// Tiny static file server for local play and the browser test: `npm start` → http://localhost:3000
// (The live game is on GitHub Pages; there is no game server.)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const FILES = new Set(['index.html', 'sw.js', 'styles.css', 'manifest.webmanifest', 'icon.svg']);
const isPublic = (p) => FILES.has(p) || /^src\/[\w/-]+\.js$/.test(p) || /^icons\/[\w-]+\.png$/.test(p);

export function serve(port = 3000) {
  return http.createServer(async (req, res) => {
    let p;
    try { p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html'); }
    catch { res.writeHead(400).end('bad request'); return; }
    if (!isPublic(p)) { res.writeHead(404).end('not found'); return; }
    try { res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(await readFile(join(ROOT, p))); }
    catch { res.writeHead(404).end('not found'); }
  }).listen(port, process.env.HOST || '127.0.0.1', () => console.log('Dopamin on http://localhost:' + port)); // HOST=0.0.0.0: reachable from a phone in the same network
}

if (process.argv[1] === fileURLToPath(import.meta.url)) serve(+process.env.PORT || 3000);
