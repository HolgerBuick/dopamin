// Tiny static file server for local play and the Docker image: `npm start` → http://localhost:3000
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(import.meta.url), '..', '..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const ALLOWED = new Set(['index.html', 'sw.js', 'manifest.webmanifest', 'icon.svg']);

http.createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
  p = normalize(p);
  if (!ALLOWED.has(p) && !/^src\/[\w.-]+\.js$/.test(p)) { res.writeHead(404).end('not found'); return; }
  try { res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(await readFile(join(root, p))); }
  catch { res.writeHead(404).end('not found'); }
}).listen(process.env.PORT || 3000, () => console.log('Dopamin on port ' + (process.env.PORT || 3000)));
