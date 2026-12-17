// Minimal offline cache: the game is a handful of static files.
const C = 'dopamin-1', FILES = ['./', 'index.html', 'src/main.js', 'src/rules.js', 'manifest.webmanifest', 'icon.svg'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
// Network first so a new deploy shows up at once; the cache is only the fallback when offline.
self.addEventListener('fetch', (e) => e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(C).then((x) => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request))));
