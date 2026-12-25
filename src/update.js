// Updates and offline play. An installed app can stay open for days: when it comes back to the foreground (at most
// every 5 minutes) the game's files are fetched fresh and compared with what was loaded; if they differ the page
// reloads – at once on the title screen, otherwise as soon as the player is back there (never during a run).
// The service worker is told every file of the game, so the app works offline from the first visit on.
import { APP_FILES } from './files.js';

const EXTRA = ['manifest.webmanifest', 'icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];

// onTitle(): is the player on the title screen. Returns a function to call whenever the title screen is shown.
export function createUpdater(onTitle) {
  const here = location.protocol === 'https:' || location.hostname === 'localhost';
  let baseline = null, pending = false, last = 0;
  async function fingerprint() {
    const parts = await Promise.all(APP_FILES.map((f) => fetch(f, { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error(f + ' ' + r.status); // a server hiccup is not a new version
      return r.text();
    })));
    let h = 0;
    for (const c of parts.join('\u0000')) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
    return h;
  }
  const reloadIfIdle = () => { if (pending && onTitle()) location.reload(); };
  async function check() {
    // (the first time also offline: the service worker then answers with what was just loaded)
    if (Date.now() - last < 300000 || (baseline !== null && !navigator.onLine)) return;
    last = Date.now();
    try {
      const fp = await fingerprint();
      if (baseline === null) baseline = fp;
      else if (fp !== baseline) { pending = true; reloadIfIdle(); }
    } catch { /* offline: try again later */ }
  }
  if (here) {
    check();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
      const keep = () => navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ keep: [...APP_FILES, ...EXTRA] })).catch(() => {});
      keep();
      navigator.serviceWorker.addEventListener('controllerchange', keep); // a new worker starts with an empty cache
    }
  }
  return reloadIfIdle;
}
