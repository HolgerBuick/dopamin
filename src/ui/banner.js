// The banner on the page. During a run it is the big line over the field; on the menus and the over screen it is a
// small note at the top, so it never covers what is written there.
import { createBannerQueue } from '../banners.js';
import { $ } from './dom.js';

export function createBanner(inRun) {
  let hideT, tickT;
  const queue = createBannerQueue(({ txt, tone }) => {
    const b = $('banner');
    b.textContent = txt;
    b.className = '';
    void b.offsetWidth; // restart the CSS animation
    // a whole sentence is written smaller: two huge lines would hide half the field
    b.className = `show ${tone}${inRun() ? (txt.length > 16 ? ' long' : '') : ' toast'}`;
    clearTimeout(hideT);
    hideT = setTimeout(() => { b.className = ''; }, 1200);
  });
  const now = () => performance.now() / 1000;
  const tick = () => { queue.tick(now()); };
  return {
    banner(txt, tone = '', minor = false) {
      queue.push({ txt, tone, minor }, now());
      tickT ??= setInterval(tick, 100);
    },
    // a banner showing now moves to the top of the page as a note (the power cards open under it)
    aside() { const b = $('banner'); if (b.classList.contains('show')) { b.classList.remove('long'); b.classList.add('toast'); } },
    // a banner of the run ("Mission done!", "Nice!") must not stay over a card or menu
    clear() { queue.clear(); clearTimeout(hideT); clearInterval(tickT); tickT = undefined; $('banner').className = ''; },
  };
}
