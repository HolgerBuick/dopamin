// The queue of big banners (no DOM, so the play test counts exactly what a player sees). A banner that is still
// being read is never cut off: a minor line (a repeated combo mark, a power-up's name) is then left out, an
// important one waits for its turn – a few can wait, in order; one that would come too late is dropped.
export const READ_TIME = 0.9;  // seconds a banner is protected
const MAX_WAITING = 2, TOO_LATE = 2.5;

// show(banner) puts one on the screen. Times are in seconds, from the caller's clock.
export function createBannerQueue(show) {
  let until = 0;
  const waiting = [];
  const put = (b, now) => { if (!b.minor) until = now + READ_TIME; show(b); };
  return {
    push(b, now) {
      if (now >= until && !waiting.length) put(b, now);
      else if (!b.minor && waiting.length < MAX_WAITING) waiting.push({ ...b, asked: now });
    },
    // call often: shows the next waiting banner when its turn has come
    tick(now) {
      while (waiting.length && now >= until) {
        const b = waiting.shift();
        if (now - b.asked <= TOO_LATE) put(b, now);
      }
    },
    clear() { until = 0; waiting.length = 0; },
  };
}
