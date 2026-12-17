// Wires everything together: screens, input, the frame loop, game events → sound/vibration/banners,
// saving, and the online parts (leaderboard, daily run, duels).
import { createRun, step, rollChoices, pickPerk, reroll, dash, startEvent } from './game.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { createOnline } from './online.js';
import { loadSave, writeSave } from './save.js';
import { META, metaCost, canBuyMeta, buyMeta } from './content/meta.js';
import { PERK_BY_ID } from './content/perks.js';
import { makeTr } from './i18n.js';
import { fmt, fmtTime } from './util.js';
import { burst, text } from './fx.js';
import { cleanName, dayKey, daySeed } from '../shared.js';

const lang = (navigator.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';
const tr = makeTr(lang);
document.documentElement.lang = lang;
const $ = (id) => document.getElementById(id);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const show = (id, on) => $(id).classList.toggle('hidden', !on);
document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = tr(e.dataset.t); });
$('codeInput').placeholder = tr('codePh');

const save = loadSave();
if (!save.playerId) { save.playerId = crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36); writeSave(save); }
const audio = createAudio();
audio.set({ sound: save.sound, music: save.music });
const online = createOnline();
const vib = (pattern) => { if (save.vibrate) try { navigator.vibrate?.(pattern); } catch {} };

const renderer = createRenderer($('c'), tr, $('sa'));
renderer.resize();
const sz = () => renderer.size();

let screen = 'title', run = null, demo = createRun({ ...sz(), demo: true });
let dying = 0, countdown = 0, choices = [], warnAt = 0, time = 0, stateAt = 0;
let mode = 'normal';   // 'normal' | 'daily' | 'duel'
let duel = null;       // { opp, ghost, result } while a duel run is on
const keys = { x: 0, y: 0 };

addEventListener('resize', () => {
  renderer.resize();
  for (const r of [run, demo]) if (r) Object.assign(r, sz());
});

// ---------- screens ----------
const OVERLAYS = ['title', 'name', 'board', 'duel', 'levelup', 'pause', 'over', 'shop'];
function setScreen(name) {
  screen = name;
  for (const s of OVERLAYS) show(s, s === name);
  show('pauseBtn', name === 'play' && mode !== 'duel');
  if (name !== 'play' && name !== 'countdown') show('hint', false);
  if (name === 'title') refreshTitle();
  if (name === 'shop') renderShop();
}

// ---------- install as an app ----------
let installEvent = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; refreshTitle(); });
addEventListener('appinstalled', () => { installEvent = null; refreshTitle(); });
$('installBtn').onclick = async () => {
  audio.sfx.ui();
  if (installEvent) { installEvent.prompt(); await installEvent.userChoice.catch(() => {}); installEvent = null; refreshTitle(); }
  else show('iosHint', $('iosHint').classList.contains('hidden'));
};

function refreshTitle() {
  $('tBest').textContent = `🏆 ${tr('best')}: ${fmt(save.best.score)}`;
  $('tCrystals').textContent = `💎 ${fmt(save.crystals)}`;
  $('tDaily').textContent = save.daily.day === dayKey() ? tr('dailyBest', { n: fmt(save.daily.best) }) : '';
  const t = (id, on, icon, key) => { const b = $(id); b.textContent = `${icon} ${tr(key)}`; b.classList.toggle('off', !on); };
  t('sndBtn', save.sound, save.sound ? '🔊' : '🔇', 'sound');
  t('musBtn', save.music, '🎵', 'music');
  t('vibBtn', save.vibrate, '📳', 'vibrate');
  show('installBtn', !standalone() && (installEvent || isIOS));
}

let bannerT;
function banner(txt, tone = '') {
  const b = $('banner');
  b.textContent = txt;
  b.className = '';
  void b.offsetWidth; // restart the CSS animation
  b.className = 'show ' + tone;
  clearTimeout(bannerT);
  bannerT = setTimeout(() => { b.className = ''; }, 1200);
}

// ---------- name ----------
let afterName = null;
function needName(then) {
  if (save.name) return then();
  afterName = then;
  $('nameInput').value = '';
  setScreen('name');
  setTimeout(() => $('nameInput').focus(), 50);
}
$('nameOk').onclick = () => {
  const n = cleanName($('nameInput').value);
  if (!n) { $('nameInput').focus(); vib(40); return; }
  save.name = n;
  writeSave(save);
  audio.sfx.ui();
  const f = afterName;
  afterName = null;
  f?.();
};
$('nameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('nameOk').click(); e.stopPropagation(); });
$('nameBack').onclick = () => { afterName = null; setScreen('title'); };

// ---------- runs ----------
function startRun(m = 'normal', seed) {
  audio.init();
  audio.sfx.ui();
  mode = m;
  const day = dayKey();
  if (m === 'daily') seed = daySeed(day);
  run = createRun({ ...sz(), meta: save.meta, seed: seed ?? ((Date.now() ^ (Math.random() * 1e9)) >>> 0) });
  run.mode = m;
  run.day = day;
  run.keys = keys;
  dying = 0;
  if (save.runs < 3) { show('hint', false); void $('hint').offsetWidth; show('hint', true); setTimeout(() => show('hint', false), 6000); }
  if (m === 'duel') { countdown = 3.2; setScreen('countdown'); banner('3', 'cyan'); audio.sfx.warn(); }
  else { setScreen('play'); banner(tr(m === 'daily' ? 'daily' : 'go'), 'cyan'); }
}

function togglePause() {
  if (mode === 'duel') return; // the opponent does not wait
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
  show('rerollBtn', run.rerolls > 0);
  $('rerollBtn').textContent = tr('reroll', { n: run.rerolls });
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
  if (run.mode === 'daily') {
    if (save.daily.day !== run.day) save.daily = { day: run.day, best: 0 };
    save.daily.best = Math.max(save.daily.best, r.score);
  }
  writeSave(save);
  if (run.mode === 'duel') online.send({ t: 'dead', s: r.score });
  submitScore(r);
  screen = 'dying';
  show('pauseBtn', false);
  dying = 1.3;
}

// Sends the score to the leaderboard (only with a name) and shows the rank on the game-over screen.
function submitScore(r) {
  r.rank = null;
  if (!save.name || r.score <= 0) return;
  online.submit({ id: save.playerId, name: save.name, score: r.score, time: r.time, level: r.level, daily: run.mode === 'daily', day: run.day })
    .then((res) => { r.rank = res.rank; if (screen === 'over' && run?.result === r) showRank(r); })
    .catch(() => {});
}

function showRank(r) {
  const parts = [];
  if (r.rank?.day) parts.push(tr('rankDay', { n: r.rank.day }));
  if (r.rank?.all) parts.push(tr('rankAll', { n: r.rank.all }));
  $('oRank').textContent = parts.join(' · ');
  if (parts.length && (r.rank.all <= 10 || r.rank.day <= 3)) { audio.sfx.milestone(); vib(30); }
}

function showDuelResult() {
  const o = $('oDuel');
  show('oDuel', !!duel?.result);
  show('oTitle', !duel?.result);
  if (!duel?.result) return;
  o.className = 'duelres ' + duel.result;
  o.textContent = tr(duel.result);
}

function showOver() {
  setScreen('over');
  const r = run.result, inDuel = run.mode === 'duel';
  show('oRecord', false);
  show('oTitle', true);
  show('againBtn', !inDuel);
  show('duelAgainBtn', inDuel);
  show('rankBtn', !save.name && online.ready && r.score > 0);
  $('oCrystals').textContent = '';
  $('oRank').textContent = '';
  showDuelResult();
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
      show('oRecord', true);
      audio.sfx.record();
      vib([40, 40, 40, 40, 120]);
      const { W, H } = sz();
      const colors = ['255,61,139', '255,210,63', '125,249,255', '80,255,200'];
      for (let i = 0; i < 8; i++) setTimeout(() => burst(run.fx, W * (0.15 + Math.random() * 0.7), H * (0.15 + Math.random() * 0.4), colors[i % 4], 40, 420, 4), i * 120);
    }
    if (r.rank) showRank(r);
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

// Without a name, the game-over screen offers to enter one and then sends the score.
$('rankBtn').onclick = () => {
  const r = run.result;
  needName(() => {
    setScreen('over');
    show('rankBtn', false);
    submitScore(r);
  });
};

// ---------- leaderboard ----------
let boardTab = 'day';
async function openBoard(tab = boardTab) {
  boardTab = tab;
  setScreen('board');
  $('tabDay').classList.toggle('on', tab === 'day');
  $('tabAll').classList.toggle('on', tab === 'all');
  const list = $('boardList');
  list.textContent = '';
  list.append(el('li', 'note', tr('loading')));
  let data;
  try { data = await online.top(tab, save.playerId); } catch { list.textContent = ''; list.append(el('li', 'note', tr('offline'))); return; }
  if (screen !== 'board' || boardTab !== tab) return;
  list.textContent = '';
  if (!data.list.length) list.append(el('li', 'note', tr('noScores')));
  const row = (rank, e, me) => { const li = el('li', me ? 'me' : null); li.append(el('span', 'r', '#' + rank), el('span', null, e.name), el('span', null, fmt(e.score))); return li; };
  data.list.forEach((e, i) => list.append(row(i + 1, e, e.id === save.playerId)));
  if (data.me && data.me.rank > data.list.length) { list.append(el('li', 'note', '…')); list.append(row(data.me.rank, { name: save.name, score: data.me.score }, true)); }
}
$('tabDay').onclick = () => { audio.sfx.ui(); openBoard('day'); };
$('tabAll').onclick = () => { audio.sfx.ui(); openBoard('all'); };
$('boardBack').onclick = () => { audio.sfx.ui(); setScreen('title'); };

// ---------- duel ----------
function duelUi({ status = '', code = null, waiting = false } = {}) {
  $('duelStatus').textContent = status;
  show('duelCode', !!code);
  $('duelCode').textContent = code || '';
  show('duelMenu', !waiting);
  show('duelCancel', waiting);
}
async function openDuel() {
  audio.init();
  setScreen('duel');
  duelUi({ status: tr('loading'), waiting: true });
  show('duelCancel', false);
  const ok = await online.connect(save.name);
  if (screen !== 'duel') return;
  if (!ok) { duelUi({ status: tr('offline') }); show('duelMenu', false); return; }
  duelUi();
}
online.on('welcome', (m) => { $('duelOnline').textContent = tr('online', { n: m.online }); });
online.on('waiting', () => duelUi({ status: tr('searching'), waiting: true }));
online.on('room', (m) => duelUi({ status: tr('roomCode'), code: m.code, waiting: true }));
online.on('error', (m) => { if (m.msg === 'noRoom') { duelUi({ status: tr('noRoom') }); vib(60); } });
online.on('closed', () => { if (screen === 'duel') duelUi({ status: tr('offline') }); if (duel) duel.ghost = null; });
online.on('start', (m) => {
  duel = { opp: m.opp, ghost: null, result: null };
  audio.sfx.alarm();
  vib([50, 50, 50]);
  startRun('duel', m.seed);
});
online.on('opp', (m) => {
  if (!duel) return;
  const g = duel.ghost || (duel.ghost = { x: m.x, y: m.y });
  Object.assign(g, { tx: m.x, ty: m.y, s: m.s, od: m.od, name: duel.opp });
});
online.on('attack', (m) => {
  if (duel && run?.mode === 'duel' && !run.over) { startEvent(run, m.kind, true); vib([60, 40, 60]); }
});
online.on('end', (m) => {
  if (!duel || duel.result) return;
  duel.result = m.win ? 'win' : 'lose';
  save.duels.played++;
  if (m.win) save.duels.won++;
  writeSave(save);
  if (m.win && run && !run.over) {
    banner(tr(m.left ? 'oppLeft' : 'win'), 'gold');
    audio.sfx.record();
    vib([60, 40, 60, 40, 150]);
    burst(run.fx, run.player.x, run.player.y, '255,210,63', 60, 450, 4);
  }
  if (screen === 'over') showDuelResult();
});
online.on('oppGone', () => { if (duel) duel.ghost = null; });

$('quickBtn').onclick = () => { audio.sfx.ui(); online.send({ t: 'quick' }); };
$('createBtn').onclick = () => { audio.sfx.ui(); online.send({ t: 'create' }); };
$('joinBtn').onclick = () => {
  const code = $('codeInput').value.toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 4) { $('codeInput').focus(); vib(40); return; }
  audio.sfx.ui();
  online.send({ t: 'join', code });
};
$('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('joinBtn').click(); e.stopPropagation(); });
$('duelCancel').onclick = () => { audio.sfx.ui(); online.send({ t: 'cancel' }); duelUi(); };
$('duelBack').onclick = () => { audio.sfx.ui(); online.send({ t: 'cancel' }); setScreen('title'); };

// Things that hurt the opponent: overdrive, combo milestones, every 6th close call.
const ATTACK_FOR = { od: 'lasers', 25: 'swarm', 50: 'rings', 100: 'cage', 200: 'cage' };
function sendAttack(kind) {
  if (!duel || duel.result || run.mode !== 'duel') return;
  online.send({ t: 'attack', kind });
  text(run.fx, run.player.x, run.player.y - 46, { key: 'sent' }, '#ff8ad8', 16);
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
$('playBtn').onclick = () => startRun('normal');
$('dailyBtn').onclick = () => startRun('daily');
$('againBtn').onclick = () => startRun(mode === 'daily' ? 'daily' : 'normal');
$('duelBtn').onclick = () => { audio.init(); audio.sfx.ui(); needName(openDuel); };
$('duelAgainBtn').onclick = () => { duel = null; audio.sfx.ui(); openDuel(); };
$('boardBtn').onclick = () => { audio.init(); audio.sfx.ui(); openBoard(); };
$('shopBtn').onclick = () => { audio.init(); audio.sfx.ui(); setScreen('shop'); };
$('shopBack').onclick = () => { audio.sfx.ui(); setScreen('title'); };
$('menuBtn').onclick = () => { audio.sfx.ui(); if (mode === 'duel') { online.send({ t: 'cancel' }); duel = null; } setScreen('title'); };
$('quitBtn').onclick = () => { audio.sfx.ui(); run = null; setScreen('title'); };
$('resumeBtn').onclick = togglePause;
$('pauseBtn').onclick = togglePause;
$('sndBtn').onclick = () => { save.sound = !save.sound; audio.init(); audio.set({ sound: save.sound }); writeSave(save); refreshTitle(); audio.sfx.ui(); };
$('musBtn').onclick = () => { save.music = !save.music; audio.init(); audio.set({ music: save.music }); writeSave(save); refreshTitle(); };
$('vibBtn').onclick = () => { save.vibrate = !save.vibrate; writeSave(save); refreshTitle(); vib(40); };

// ---------- input ----------
// Touch: relative drag anywhere (the finger never covers the player); double-tap or a second finger = dash.
// Mouse: the player follows the pointer, a click dashes. Keys: arrows/WASD, space = dash, P/Esc = pause.
const SENS = 1.35;
const canvas = $('c');
let drag = null, lastDown = { t: 0, x: 0, y: 0 };
const tryDash = () => { if (screen === 'play' && run) dash(run); };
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
  else if (k === ' ' || k === 'shift') { e.preventDefault(); tryDash(); }
  else if (k === 'enter' && (screen === 'title' || screen === 'over') && mode !== 'duel') startRun(mode === 'daily' ? 'daily' : 'normal');
  held.add(k); updKeys();
});
addEventListener('keyup', (e) => { held.delete(e.key.toLowerCase()); updKeys(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'play' && mode !== 'duel') setScreen('pause'); });

// ---------- game events → sound, vibration, banners, duel attacks ----------
function handleEvents(r) {
  for (const e of r.out) {
    switch (e.type) {
      case 'spark': audio.sfx.spark(e.combo, e.gold); vib(e.gold ? [10, 30, 10] : 5); break;
      case 'near': audio.sfx.near(); vib(18); if (r.near % 6 === 0) sendAttack('swarm'); break;
      case 'dash': audio.sfx.dash(); vib(10); break;
      case 'smash': audio.sfx.smash(); vib(12); break;
      case 'shield': audio.sfx.shield(); vib([30, 30, 30]); break;
      case 'shieldUp': audio.sfx.shieldUp(); break;
      case 'hit': audio.sfx.hit(); vib(150); break;
      case 'od': audio.sfx.od(); vib([40, 30, 40, 30, 120]); banner(tr('overdrive'), 'gold'); sendAttack(ATTACK_FOR.od); break;
      case 'odEnd': audio.sfx.odEnd(); break;
      case 'levelup': audio.sfx.levelUp(); vib(40); break;
      case 'milestone': audio.sfx.milestone(); vib(30); banner(tr('milestones.' + e.n), 'gold'); if (ATTACK_FOR[e.n]) sendAttack(ATTACK_FOR[e.n]); break;
      case 'event':
        audio.sfx.alarm();
        banner((e.attacked ? tr('attacked') + ' ' : '') + tr('events.' + e.id), e.id === 'goldrush' ? 'gold' : 'red');
        break;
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
  } else if (screen === 'countdown') {
    const before = Math.ceil(countdown - 0.2);
    countdown -= dt;
    const after = Math.ceil(countdown - 0.2);
    if (after !== before) { if (after > 0) { banner(String(after), 'cyan'); audio.sfx.warn(); } else { banner(tr('go'), 'gold'); audio.sfx.od(); setScreen('play'); } }
    shown = run;
  } else if (screen === 'dying') {
    step(run, dt * 0.5);
    dying -= dt;
    if (dying <= 0) showOver();
    shown = run;
  } else if (run && (screen === 'over' || screen === 'levelup')) {
    step(run, dt); // only effects move: the run is over or waiting for a choice
    if (screen === 'levelup') handleEvents(run);
    shown = run;
  } else if (run && screen === 'pause') {
    shown = run;
  } else {
    step(demo, dt);
    demo.out.length = 0;
  }

  // duel: send my position ten times a second, glide the opponent's ghost
  if (duel && run && shown === run) {
    if (!run.over && time - stateAt > 0.1) {
      stateAt = time;
      online.send({ t: 'state', x: run.player.x / run.W, y: run.player.y / run.H, s: run.score, od: run.od > 0, lv: run.level });
    }
    const g = duel.ghost;
    if (g) { const k = Math.min(1, dt * 12); g.x += (g.tx - g.x) * k; g.y += (g.ty - g.y) * k; }
  }

  const inRun = shown === run && !!run;
  const ghost = inRun && run.mode === 'duel' && duel?.ghost && !duel.result ? duel.ghost : null;
  audio.music(['play', 'levelup', 'pause', 'countdown'].includes(screen) ? 'run' : screen === 'dying' ? 'off' : 'menu', run?.intensity ?? 1, !!(inRun && run.od > 0));
  renderer.draw(shown, { time, pulse: audio.pulse(), hud: inRun && screen !== 'over' && screen !== 'dying', ghost });
  requestAnimationFrame(frame);
}

setScreen('title');
requestAnimationFrame(frame);
online.probe().then(refreshTitle);

// Hooks for the browser test (tests/e2e.mjs).
window.__dopamin = { get run() { return run; }, get screen() { return screen; }, get duel() { return duel; }, save };

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
