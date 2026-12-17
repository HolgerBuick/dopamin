// Tiny static file server for local play and tests: `npm start` → http://localhost:3000
// (The live game runs on GitHub Pages; no server is needed.)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(import.meta.url), '..', '..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const ALLOWED = new Set(['index.html', 'sw.js', 'styles.css', 'manifest.webmanifest', 'icon.svg']);

export function serve(port = process.env.PORT || 3000) {
  return http.createServer(async (req, res) => {
    const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html');
    if (!ALLOWED.has(p) && !/^src\/[\w/-]+\.js$/.test(p)) { res.writeHead(404).end('not found'); return; }
    try { res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(await readFile(join(root, p))); }
    catch { res.writeHead(404).end('not found'); }
  }).listen(port, () => console.log('Dopamin on http://localhost:' + port));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) serve();
