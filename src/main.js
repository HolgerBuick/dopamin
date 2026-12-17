// Wires everything together: screens, input, the frame loop, sound/vibration for game events, saving.
import { createRun, step, rollChoices, pickPerk, reroll } from './game.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { loadSave, writeSave } from './save.js';
import { META, metaCost, canBuyMeta, buyMeta } from './content/meta.js';
import { PERK_BY_ID } from './content/perks.js';
import { makeTr } from './i18n.js';
import { fmt, fmtTime } from './util.js';
import { burst } from './fx.js';

const lang = (navigator.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';
const tr = makeTr(lang);
document.documentElement.lang = lang;
const $ = (id) => document.getElementById(id);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = tr(e.dataset.t); });

const save = loadSave();
const audio = createAudio();
audio.set({ sound: save.sound, music: save.music });
const vib = (pattern) => { if (save.vibrate) try { navigator.vibrate?.(pattern); } catch {} };

const renderer = createRenderer($('c'), tr, $('sa'));
renderer.resize();
const sz = () => renderer.size();

let screen = 'title', run = null, demo = createRun({ ...sz(), demo: true }), dying = 0, choices = [], warnAt = 0, time = 0;
const keys = { x: 0, y: 0 };

addEventListener('resize', () => {
  renderer.resize();
  for (const r of [run, demo]) if (r) Object.assign(r, sz());
});

// ---------- screens ----------
const OVERLAYS = ['title', 'levelup', 'pause', 'over', 'shop'];
function setScreen(name) {
  screen = name;
  for (const s of OVERLAYS) $(s).classList.toggle('hidden', s !== name);
  $('pauseBtn').classList.toggle('hidden', name !== 'play');
  if (name === 'title') refreshTitle();
  if (name === 'shop') renderShop();
}

function refreshTitle() {
  $('tBest').textContent = `🏆 ${tr('best')}: ${fmt(save.best.score)}`;
  $('tCrystals').textContent = `💎 ${fmt(save.crystals)}`;
  const t = (id, on, icon, key) => { const b = $(id); b.textContent = `${icon} ${tr(key)}`; b.classList.toggle('off', !on); };
  t('sndBtn', save.sound, save.sound ? '🔊' : '🔇', 'sound');
  t('musBtn', save.music, '🎵', 'music');
  t('vibBtn', save.vibrate, '📳', 'vibrate');
}

let bannerT;
function banner(text, tone = '') {
  const b = $('banner');
  b.textContent = text;
  b.className = '';
  void b.offsetWidth; // restart the CSS animation
  b.className = 'show ' + tone;
  clearTimeout(bannerT);
  bannerT = setTimeout(() => { b.className = ''; }, 1200);
}

function startRun() {
  audio.init();
  audio.sfx.ui();
  run = createRun({ ...sz(), meta: save.meta, seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0 });
  run.keys = keys;
  dying = 0;
  setScreen('play');
  banner(tr('go'), 'cyan');
}

function togglePause() {
  if (screen === 'play') { setScreen('pause'); audio.sfx.ui(); }
  else if (screen === 'pause') { setScreen('play'); audio.sfx.ui(); }
}

// ---------- level-up ----------
function openLevelUp() {
  choices = rollChoices(run);
  $('luTitle').textContent = tr('levelUp', { n: run.level - run.pendingLevels + 1 });
  renderCards();
  setScreen('levelup');
}

function renderCards() {
  const box = $('cards');
  box.textContent = '';
  choices.forEach((id, i) => {
    const def = PERK_BY_ID[id], lvl = run.perks[id] || 0;
    const b = el('button', `card ${def.rarity}`);
    b.style.animationDelay = `${i * 0.08}s`;
    b.append(
      el('div', 'icon', def.icon),
      el('div', 'rar', tr('rarity.' + def.rarity) + (def.max > 1 ? ` · ${lvl + 1}/${def.max}` : '')),
      el('div', 'name', tr(`perks.${id}.0`)),
      el('div', 'desc', tr(`perks.${id}.1`)),
    );
    // a short guard so a finger that is still on the screen cannot pick by accident
    b.disabled = true;
    setTimeout(() => { b.disabled = false; }, 350);
    b.onclick = () => choose(id);
    box.append(b);
  });
  const rb = $('rerollBtn');
  rb.classList.toggle('hidden', run.rerolls <= 0);
  rb.textContent = tr('reroll', { n: run.rerolls });
}

function choose(id) {
  const def = PERK_BY_ID[id];
  if (!pickPerk(run, id)) return;
  audio.sfx.pick(def.rarity);
  vib(def.rarity === 'epic' ? [30, 40, 30, 40, 60] : 25);
  if (run.pendingLevels > 0) openLevelUp();
  else setScreen('play');
}

$('rerollBtn').onclick = () => { const c = reroll(run); if (c) { choices = c; audio.sfx.ui(); renderCards(); } };

// ---------- game over ----------
function startDying() {
  const r = run.result, prev = save.best.score;
  r.record = r.score > prev;
  save.runs++;
  save.crystals += r.crystals;
  save.best.score = Math.max(prev, r.score);
  save.best.combo = Math.max(save.best.combo, r.maxCombo);
  save.best.time = Math.max(save.best.time, r.time);
  save.best.level = Math.max(save.best.level, r.level);
  writeSave(save);
  screen = 'dying';
  $('pauseBtn').classList.add('hidden');
  dying = 1.3;
}

function showOver() {
  setScreen('over');
  const r = run.result;
  $('oRecord').classList.add('hidden');
  $('oCrystals').textContent = '';
  const dl = $('oStats');
  dl.textContent = '';
  for (const [k, v] of [['time', fmtTime(r.time)], ['level', r.level], ['maxCombo', r.maxCombo], ['nearMisses', r.near], ['smashed', r.smashed]]) {
    dl.append(el('dt', null, tr(k)), el('dd', null, String(v)));
  }
  // Count the score up with ticking sounds, then the record fanfare, then the crystals.
  const t0 = performance.now(), D = 1300;
  let ticks = 0;
  const tick = (now) => {
    if (screen !== 'over' || run?.result !== r) return;
    const k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 3);
    $('oScore').textContent = fmt(Math.round(r.score * e));
    const n = Math.floor(k * 24);
    if (n > ticks) { ticks = n; audio.sfx.tick(n); }
    if (k < 1) requestAnimationFrame(tick);
    else finish();
  };
  const finish = () => {
    if (r.record) {
      $('oRecord').classList.remove('hidden');
      audio.sfx.record();
      vib([40, 40, 40, 40, 120]);
      const { W, H } = sz();
      const colors = ['255,61,139', '255,210,63', '125,249,255', '80,255,200'];
      for (let i = 0; i < 8; i++) setTimeout(() => burst(run.fx, W * (0.15 + Math.random() * 0.7), H * (0.15 + Math.random() * 0.4), colors[i % 4], 40, 420, 4), i * 120);
    }
    let c = 0;
    const iv = setInterval(() => {
      c = Math.min(r.crystals, c + Math.max(1, Math.ceil(r.crystals / 20)));
      $('oCrystals').textContent = `+${c} 💎`;
      audio.sfx.coin(c);
      if (c >= r.crystals) clearInterval(iv);
    }, 45);
  };
  requestAnimationFrame(tick);
}

// ---------- shop ----------
function renderShop() {
  $('sCrystals').textContent = `💎 ${fmt(save.crystals)}`;
  const list = $('metaList');
  list.textContent = '';
  for (const u of META) {
    const l = save.meta[u.id] || 0, maxed = l >= u.max;
    const row = el('div', 'mrow'), t = el('div', 't');
    t.append(el('b', null, tr(`meta.${u.id}.0`)), el('small', null, tr(`meta.${u.id}.1`)), el('small', null, tr('owned', { n: l, m: u.max })));
    const b = el('button', null, maxed ? tr('maxed') : `${fmt(metaCost(u.id, l))} 💎`);
    b.disabled = maxed || !canBuyMeta(save, u.id);
    b.onclick = () => {
      if (!buyMeta(save, u.id)) return;
      writeSave(save);
      audio.sfx.pick('rare');
      vib(25);
      renderShop();
    };
    row.append(el('div', 'icon', u.icon), t, b);
    list.append(row);
  }
}

// ---------- buttons ----------
$('playBtn').onclick = startRun;
$('againBtn').onclick = startRun;
$('shopBtn').onclick = () => { audio.init(); audio.sfx.ui(); setScreen('shop'); };
$('shopBack').onclick = () => { audio.sfx.ui(); setScreen('title'); };
$('menuBtn').onclick = () => { audio.sfx.ui(); setScreen('title'); };
$('quitBtn').onclick = () => { audio.sfx.ui(); run = null; setScreen('title'); };
$('resumeBtn').onclick = togglePause;
$('pauseBtn').onclick = togglePause;
$('sndBtn').onclick = () => { save.sound = !save.sound; audio.init(); audio.set({ sound: save.sound }); writeSave(save); refreshTitle(); audio.sfx.ui(); };
$('musBtn').onclick = () => { save.music = !save.music; audio.init(); audio.set({ music: save.music }); writeSave(save); refreshTitle(); };
$('vibBtn').onclick = () => { save.vibrate = !save.vibrate; writeSave(save); refreshTitle(); vib(40); };

// ---------- input ----------
// Touch: relative drag anywhere (the finger never covers the player). Mouse: the player follows the pointer.
const SENS = 1.35;
const canvas = $('c');
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  audio.init();
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  try { canvas.setPointerCapture(e.pointerId); } catch {}
});
canvas.addEventListener('pointermove', (e) => {
  if (screen !== 'play' || !run) return;
  const p = run.player;
  if (e.pointerType === 'mouse') { p.tx = e.clientX; p.ty = e.clientY; return; }
  if (!drag || e.pointerId !== drag.id) return;
  p.tx += (e.clientX - drag.x) * SENS;
  p.ty += (e.clientY - drag.y) * SENS;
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
  const k = e.key.toLowerCase();
  if (k === 'escape' || k === 'p') togglePause();
  else if (k === 'enter' && (screen === 'title' || screen === 'over')) startRun();
  held.add(k); updKeys();
});
addEventListener('keyup', (e) => { held.delete(e.key.toLowerCase()); updKeys(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'play') setScreen('pause'); });

// ---------- game events → sound, vibration, banners ----------
function handleEvents(r) {
  for (const e of r.out) {
    switch (e.type) {
      case 'spark': audio.sfx.spark(e.combo, e.gold); vib(e.gold ? [10, 30, 10] : 5); break;
      case 'near': audio.sfx.near(); vib(18); break;
      case 'smash': audio.sfx.smash(); vib(12); break;
      case 'shield': audio.sfx.shield(); vib([30, 30, 30]); break;
      case 'shieldUp': audio.sfx.shieldUp(); break;
      case 'hit': audio.sfx.hit(); vib(150); break;
      case 'od': audio.sfx.od(); vib([40, 30, 40, 30, 120]); banner(tr('overdrive'), 'gold'); break;
      case 'odEnd': audio.sfx.odEnd(); break;
      case 'levelup': audio.sfx.levelUp(); vib(40); break;
      case 'milestone': audio.sfx.milestone(); vib(30); banner(tr('milestones.' + e.n), 'gold'); break;
      case 'event': audio.sfx.alarm(); banner(tr('events.' + e.id), e.id === 'goldrush' ? 'gold' : 'red'); break;
      case 'warn': if (time - warnAt > 0.15) { warnAt = time; audio.sfx.warn(); } break;
      case 'laser': audio.sfx.laser(); break;
      case 'boom': audio.sfx.boom(); break;
      case 'nova': audio.sfx.nova(); vib(80); break;
      case 'comboLost': audio.sfx.comboLost(); break;
      case 'death': audio.sfx.death(); vib([100, 50, 300]); break;
    }
  }
  r.out.length = 0;
}

// ---------- frame loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now; time += dt;
  let shown = demo;
  if (screen === 'play') {
    const n = dt > 0.02 ? 2 : 1; // two smaller steps on slow frames, so fast things don't skip through the player
    for (let i = 0; i < n; i++) step(run, dt / n);
    handleEvents(run);
    if (run.over) startDying();
    else if (run.pendingLevels > 0) openLevelUp();
    shown = run;
  } else if (screen === 'dying') {
    step(run, dt * 0.5);
    dying -= dt;
    if (dying <= 0) showOver();
    shown = run;
  } else if (run && (screen === 'over' || screen === 'levelup')) {
    step(run, dt); // only effects move: the run is over or waiting for a choice
    shown = run;
  } else if (run && screen === 'pause') {
    shown = run;
  } else {
    step(demo, dt);
    demo.out.length = 0;
  }
  const inRun = shown === run && run;
  audio.music(screen === 'play' || screen === 'levelup' || screen === 'pause' ? 'run' : screen === 'dying' ? 'off' : 'menu', run?.intensity ?? 1, !!(inRun && run.od > 0));
  renderer.draw(shown, { time, pulse: audio.pulse(), hud: !!inRun && screen !== 'over' && screen !== 'dying' });
  requestAnimationFrame(frame);
}

setScreen('title');
requestAnimationFrame(frame);

// Hooks for the browser test (tests/e2e.mjs).
window.__dopamin = { get run() { return run; }, get screen() { return screen; }, save };

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
