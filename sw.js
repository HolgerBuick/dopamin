// Makes the game installable and playable offline. Network first: a new version shows up at once;
// the cache is only used when there is no connection. Only the game's own files are cached (not the API).
const C = 'dopamin-48';
self.addEventListener('install', (e) => e.waitUntil(caches.open(C).then((c) => c.add('./')).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));
// the page names every file of the game once: kept for offline play, even those loaded before this worker was there
self.addEventListener('message', (e) => {
  if (e.data?.keep) e.waitUntil(caches.open(C).then((c) => Promise.all(e.data.keep.map(async (f) => {
    // only what is missing: every fetch through this worker keeps the cache fresh anyway
    if (!(await c.match(f))) await c.add(new Request(f, { cache: 'no-store' })).catch(() => {});
  }))));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  // no-store: skip the browser's own cache too, so a new version is never held back by it
  e.respondWith(fetch(e.request, { cache: 'no-store' }).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(C).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
