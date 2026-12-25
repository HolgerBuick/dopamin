// Input. Touch: relative drag anywhere (the finger never covers the player); double-tap or a second finger = dash.
// Mouse: the player follows the pointer, a click dashes. Keys: arrows/WASD, space = dash, P = pause, Esc = back,
// Enter = play / again / waiting power, 1–3 = cards. The phone's back button or gesture does what Esc does.
import { dash } from './game.js';
import { HUB } from './ui/home.js';
import { $ } from './ui/dom.js';

// ui: save, audio, keys, setScreen, togglePause, later; run and screen (getters)
export function createInput(ui) {
  const { save, audio, keys, setScreen, togglePause, later } = ui;
  const canvas = $('c');
  let drag = null, lastDown = { t: 0, x: 0, y: 0 };
  const tryDash = () => { if (ui.screen === 'play' && ui.run) dash(ui.run); };

  canvas.addEventListener('pointerdown', (e) => {
    audio.init();
    const now = performance.now();
    if (e.pointerType === 'mouse') { tryDash(); return; }
    if (drag) tryDash(); // a second finger
    else if (now - lastDown.t < 300 && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) < 60) tryDash();
    lastDown = { t: now, x: e.clientX, y: e.clientY };
    if (!drag) {
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const playing = ui.screen === 'play' && ui.run, run = ui.run;
    if (e.pointerType === 'mouse') { if (playing) { const p = run.player; p.tx = run.mods.mirror ? run.W - e.clientX : e.clientX; p.ty = e.clientY; } return; }
    if (!drag || e.pointerId !== drag.id) return;
    // the finger is followed even while the cards or the pause screen are open: else the first move after them
    // would count everything the finger did meanwhile and throw the figure across the field
    if (playing) {
      const p = run.player, mirror = run.mods.mirror; // mutator 'mirror': left and right are swapped
      p.tx += (e.clientX - drag.x) * save.sens * (mirror ? -1 : 1);
      p.ty += (e.clientY - drag.y) * save.sens;
    }
    drag.x = e.clientX; drag.y = e.clientY;
  });
  const endDrag = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  const held = new Set();
  const updKeys = () => {
    keys.x = (held.has('arrowright') || held.has('d') ? 1 : 0) - (held.has('arrowleft') || held.has('a') ? 1 : 0);
    keys.y = (held.has('arrowdown') || held.has('s') ? 1 : 0) - (held.has('arrowup') || held.has('w') ? 1 : 0);
  };
  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase(), screen = ui.screen;
    if (k === 'p') togglePause();
    else if (k === 'escape') goBack();
    else if (k === ' ' || k === 'shift') { e.preventDefault(); tryDash(); }
    else if (k === 'enter' && (screen === 'title' || screen === 'over')) {
      // like the screen's big button (a new player starts with the training); a focused button gets its own click
      if (!e.repeat && e.target.tagName !== 'BUTTON') $(screen === 'title' ? 'playBtn' : 'againBtn').click();
    } else if ((k === 'enter' || k === 'e') && screen === 'play') $('pickBtn').click(); // a waiting power
    else if (screen === 'levelup' && ['1', '2', '3'].includes(k)) $('cards').children[+k - 1]?.click(); // cards by number
    held.add(k); updKeys();
  });
  addEventListener('keyup', (e) => { held.delete(e.key.toLowerCase()); updKeys(); });
  addEventListener('blur', () => { held.clear(); updKeys(); }); // a key let go in another window is not held

  // One "back" for the phone's back button or gesture and for Escape: pause a run, close the open screen.
  // Returns false on the title screen (there the back button may close the app).
  function goBack() {
    const screen = ui.screen;
    if (screen === 'play') { togglePause(); return true; }
    if (screen === 'levelup') { later(); return true; } // a power that may wait: back to the run; else the cards stay
    if (HUB.includes(screen) && screen !== 'title') { audio.sfx.ui(); setScreen('title'); return true; } // a tab: back to play
    const btn = { settings: 'setBack', journey: 'jBack', share: 'shareBack', chest: 'chestBack', over: 'menuBtn' }[screen]; // paused stays paused
    if (btn && !$(btn).classList.contains('hidden')) $(btn).click();
    return screen !== 'title' || btn != null;
  }
  // The installed app closes on "back" when there is no history: keep one entry of our own while away from the
  // title screen, and turn "back" into goBack().
  let backArmed = false;
  function armBack() { if (!backArmed && ui.screen !== 'title') { try { history.pushState({ dopamin: 1 }, ''); backArmed = true; } catch {} } }
  addEventListener('popstate', () => {
    backArmed = false;
    if (!goBack()) { history.back(); return; } // on the title: go on closing
    armBack();
  });

  return { armBack };
}
