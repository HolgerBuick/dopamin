// Wires everything together: screens, input, the frame loop, runs (start, power cards, the training), game
// events → sound/vibration/banners. The screens live in src/ui/: the hub (home.js: play, today, settings, the tab
// bar), the over screen (over.js), shop, trophies, journey, chest and share screen; they get what they need from
// here through the `ui` object.
import { createRun, step, rollChoices, pickPerk, reroll, dash, addSpark, giveUp } from './game.js';
import { createRenderer } from './render.js';
import { $, el, show } from './ui/dom.js';
import { createHome, HUB } from './ui/home.js';
import { createOver } from './ui/over.js';
import { createShop } from './ui/shop.js';
import { createRecords } from './ui/records.js';
import { createJourney } from './ui/journey.js';
import { createChest } from './ui/chest.js';
import { createSharing } from './ui/sharing.js';
import { createAudio } from './audio.js';
import { loadSave, writeSave } from './save.js';
import { PERKS, PERK_BY_ID } from './content/perks.js';
import { LEX_BY_ID, lexOf, NO_HINT } from './content/lexicon.js';
import { SKINS, SKIN_BY_ID } from './content/skins.js';
import { MUTATORS, UNLOCK_RUNS } from './content/mutators.js';
import { unlockAchievements } from './content/achievements.js';
import { RUSH_LEVEL } from './content/ranks.js';
import { nextStage } from './content/journey.js';
import { MISSION_BY_ID } from './content/missions.js';
import { APP_FILES } from './files.js';
import { TUNE } from './config.js';
import { makeTr } from './i18n.js';
import { fmt, dayKey, daySeed } from './util.js';
import { burst, text as fxText } from './fx.js';
import { TUTORIAL, createTutorial, tutorialStep, tutorialProgress } from './content/tutorial.js';

// the language: chosen in the game (save.lang) or the phone's
const save = loadSave();
const lang = save.lang || ((navigator.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en');
const tr = makeTr(lang);
document.documentElement.lang = lang;
document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = tr(e.dataset.t); });

const audio = createAudio();
audio.set({ sound: save.sound, music: save.music });
const vib = (pattern) => { if (save.vibrate) try { navigator.vibrate?.(pattern); } catch {} };

const renderer = createRenderer($('c'), tr, $('sa'));
renderer.resize();
const sz = () => renderer.size();

let screen = 'title', run = null, demo = createRun({ ...sz(), demo: true });
let dying = 0, choices = [], warnAt = 0, time = 0, mode = 'normal';
const keys = { x: 0, y: 0 };
let slow = { t: 0, dur: 1, k: 1 }; // a moment of slow motion (slowMo): seconds left, its length, the speed at its start
let pickTxt = ''; // the ⚡ button's text as shown (pickTime)
let bannerT, backArmed = false; // the banner's timer; our own history entry for the back button (armBack)
let bannerUntil = 0, bannerWait; // until when a banner is being read; an important one waiting for its turn (banner)

// What the screens in src/ui/ need from here.
const ui = { save, tr, lang, audio, vib, sz, setScreen, banner, checkAchievements, get run() { return run; }, get demo() { return demo; }, get met() { return met; }, get screen() { return screen; }, startRun };
const shop = createShop(ui), records = createRecords(ui), journey = createJourney(ui), chest = createChest(ui);
Object.assign(ui, { shop, chest, journey });
const home = createHome(ui), over = createOver(ui);
createSharing(ui); // the share screen wires its own buttons
const { goalText, starStr } = journey;

addEventListener('resize', () => {
  renderer.resize();
  for (const r of [run, demo]) if (r) Object.assign(r, sz());
});

// Unlocks achievements reached outside a run (daily reward, skins) with a banner.
function checkAchievements() {
  const fresh = unlockAchievements(save);
  if (!fresh.length) return;
  writeSave(save);
  banner(`${tr('achNew')} ${tr('ach.' + fresh[0].id + '.0')}`, 'gold');
  setTimeout(() => audio.sfx.record(), 300);
  home.render();
}

// ---------- screens ----------
const OVERLAYS = ['title', 'today', 'settings', 'levelup', 'pause', 'over', 'shop', 'ach', 'chest', 'share', 'journey'];
function setScreen(name) {
  screen = name;
  if (name === 'title') setTimeout(reloadIfIdle, 0);
  for (const s of OVERLAYS) show(s, s === name);
  show('pauseBtn', name === 'play');
  if (!['play', 'pause'].includes(name)) show('coach', false);
  else if (tut && !tut.done) show('coach', true);
  if (name !== 'play') { show('hint', false); show('meet', false); show('pickBtn', false); pickTxt = ''; }
  if (name === 'pause') renderPause();
  if (name !== 'shop') shop.closed();
  if (name === 'shop') shop.render();
  if (name === 'ach') records.render();
  if (name === 'journey') journey.render();
  home.render(); // the hub screens and the tab bar (hidden away from the hub)
  // a banner of the run ("Mission done!", "Nice!") must not stay over a card or menu
  if (name !== 'play') { clearTimeout(bannerT); clearTimeout(bannerWait); bannerUntil = 0; $('banner').className = ''; }
  armBack();
}

// A big line of text over the field. One that is still being read is never cut off: a minor line (a repeated
// combo mark, a power-up's name) is then left out, an important one waits for its turn (only the newest waits).
function banner(txt, tone = '', minor = false) {
  const now = performance.now(), sc = screen;
  if (now < bannerUntil) {
    if (minor) return;
    clearTimeout(bannerWait);
    bannerWait = setTimeout(() => { if (screen === sc) banner(txt, tone); }, bannerUntil - now);
    return;
  }
  if (!minor) bannerUntil = now + 900;
  const b = $('banner');
  b.textContent = txt;
  b.className = '';
  void b.offsetWidth; // restart the CSS animation
  b.className = 'show ' + tone;
  clearTimeout(bannerT);
  bannerT = setTimeout(() => { b.className = ''; }, 1200);
}

// ---------- runs ----------
// challenge: { score, mode, day } from a friend's link – the score to beat in this run
let stage = null; // the journey stage being played (content/journey.js)
function startRun(m = 'normal', { challenge: ch = null, stage: st = null } = {}) {
  if (m === 'journey') stage = st || stage;
  slow.t = 0;
  audio.init();
  audio.sfx.ui();
  mode = m;
  const day = dayKey();
  const missions = home.todaysMissions().map((x, i) => ({ ...x, index: i })).filter((x) => !x.done);
  const wk = m === 'weekly' ? home.weekly() : null, sg = m === 'journey' ? stage : null;
  const mutators = wk ? wk.mutators : sg ? sg.mutators || [] : m !== 'normal' || save.runs < UNLOCK_RUNS ? [] : save.mutators;
  const seed = m === 'daily' ? daySeed(day) : wk ? wk.seed : sg ? sg.seed : (Date.now() ^ (Math.random() * 1e9)) >>> 0;
  run = createRun({ ...sz(), mode: m, meta: save.meta, missions, mutators, seed, stage: sg, prestige: save.prestige });
  run.weekly = wk;
  run.death = save.death;
  run.mode = m;
  run.day = day;
  run.keys = keys;
  run.skin = SKIN_BY_ID[save.skin] || SKINS[0];
  run.trailStyle = save.trail;
  // Record chase: compare with the record run (normal) or today's best daily run, which also shows as a ghost.
  const today = save.daily.day === day;
  run.ghost = m === 'daily' ? (today ? save.daily.ghost : null) : save.best.pace.length > 1 ? { pace: save.best.pace } : null;
  run.recordTarget = m === 'daily' ? (today ? save.daily.best : 0) : m === 'rush' ? save.best.rush : m === 'blitz' ? save.best.blitz : save.best.score;
  if (m === 'rush' || m === 'blitz' || sg) run.ghost = null;
  if (sg) run.recordTarget = 0;
  if (wk && !save.weekly.done) run.recordTarget = wk.target; // the HUD's 🎯 shows the weekly target
  if (ch) { run.challenge = ch; run.recordTarget = ch.score; }
  if (m === 'rush' && !save.best.rushBosses) setTimeout(() => { if (run?.mode === 'rush' && screen === 'play') banner(tr('rushHint'), 'cyan'); }, 1300);
  if (run.ghost?.track) setTimeout(() => { if (run?.mode === 'daily' && screen === 'play') banner(tr('ghostHint'), 'cyan'); }, 900);
  run.missionsDone = [];
  tut = m === 'tutorial' ? createTutorial(run) : null;
  show('coach', !!tut);
  dying = 0;
  if (save.runs < 3) { show('hint', false); void $('hint').offsetWidth; show('hint', true); setTimeout(() => show('hint', false), 6000); }
  setScreen('play');
  if (tut) { show('hint', false); return; }
  if (sg) { banner(`${tr('stageN', { n: sg.id })} · ${goalText(sg, 0)}`, 'cyan'); return; }
  banner(tr(m === 'daily' ? 'daily' : m === 'rush' ? 'rushGo' : m === 'blitz' ? 'blitzGo' : m === 'weekly' ? 'weeklyTitle' : 'go'), m === 'rush' ? 'red' : m === 'blitz' ? 'gold' : 'cyan');
}

function togglePause() {
  if (screen === 'play') { setScreen('pause'); audio.sfx.ui(); }
  else if (screen === 'pause') { resume(); audio.sfx.ui(); }
}
// Slow motion for a moment: the world runs at speed k and speeds up to normal within dur seconds. Used after a
// pause or the power cards (the finger finds its place again before anything is close), and for big moments
// (a boss beaten, a hit taken, a second life) so they can be seen and felt.
function slowMo(dur, k) { slow = { t: dur, dur, k }; }
function resume() { setScreen('play'); slowMo(0.8, 0.25); }

// ---------- level-up ----------
function openLevelUp() {
  choices = rollChoices(run);
  // the run stands still while the cards are open (game.js waitsForPick); several waiting powers count 1/2, 2/2 …
  if (!run.choosing) run.batch = run.pendingLevels;
  run.choosing = true;
  const of = run.batch > 1 ? ` · ${run.batch - run.pendingLevels + 1}/${run.batch}` : '';
  // the free start power first, then a boss rush reward, then the level-ups
  $('luTitle').textContent = (run.startPicks > 0 ? tr('startPerk') : run.bossPerks > 0 ? tr('bossPerk') : tr('levelUp', { n: run.level - run.pendingLevels + 1 })) + of;
  renderCards();
  // a level-up that may wait can be put off again (a tap on ⚡ in the wrong moment); the start power and boss rewards cannot
  show('laterBtn', canLater());
  setScreen('levelup');
}
const canLater = () => !run.startPicks && !run.bossPerks;
// back to the run without a choice: the ⚡ button keeps waiting
function later() {
  if (screen !== 'levelup' || !canLater()) return false;
  audio.sfx.ui();
  run.choosing = false;
  run.pickAt = run.t; // the next quiet moment that opens the cards is a while away
  resume();
  return true;
}
$('laterBtn').onclick = later;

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
    if (!save.seen.includes(id)) b.append(el('div', 'new', tr('newPerk')));
    // this power completes a pair: say which legendary it opens (a choice with a future is easier to make)
    const legend = legendOpenedBy(id);
    if (legend) { b.append(el('div', 'opens', tr('unlocksLegend', { name: `${legend.icon} ${save.seen.includes(legend.id) ? tr(`perks.${legend.id}.0`) : tr('rarity.legendary')}` }))); b.classList.add('key'); }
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
  if (!takePower(id)) return;
  if (run.pendingLevels > 0) openLevelUp();
  else { run.choosing = false; run.pickAt = run.t; resume(); }
}
// the legendary a power would open: its partner is taken, it is not, and the legendary is not taken yet
function legendOpenedBy(id) {
  if (run.perks[id]) return null;
  return PERKS.find((p) => p.needs?.includes(id) && !run.perks[p.id] && p.needs.every((n) => n === id || run.perks[n])) || null;
}
// a power taken: noted for the codex, with sound and vibration by its rarity
function takePower(id) {
  const def = PERK_BY_ID[id];
  const legend = legendOpenedBy(id);
  if (!pickPerk(run, id)) return false;
  // a legendary is now waiting for the next level-up: say so, so the next level is something to look forward to
  if (legend) setTimeout(() => { if (run && screen === 'play') { banner(tr('legendReady'), 'gold'); audio.sfx.pick('epic'); vib([20, 30, 20, 30, 60]); } }, 900);
  if (!save.seen.includes(id)) { save.seen.push(id); writeSave(save); }
  audio.sfx.pick(def.rarity);
  vib(def.rarity === 'legendary' ? [40, 30, 40, 30, 40, 30, 200] : def.rarity === 'epic' ? [30, 40, 30, 40, 60] : 25);
  if (def.rarity === 'legendary') banner(tr('rarity.legendary').toUpperCase() + '!', 'gold');
  return true;
}

// When the choice of powers shows. A level-up never stops the run: the ⚡ button waits until the player taps it or
// a natural break comes (a new zone, a boss beaten). In a quiet moment (game.js run.quiet: nothing dangerous near
// for TUNE.quietPick s) the button lights up – and in the first NEW_PICK_RUNS runs the cards open there by
// themselves (at most every TUNE.quietEvery s), as new players do not know the button yet and would end most runs
// before the first zone with every power unused. The start power and boss rush rewards open at once.
const NEW_PICK_RUNS = 5;
function pickTime() {
  const waiting = run.pendingLevels > 0 && !run.over;
  if (!waiting) run.breakNow = false; // a break with nothing to choose does not count for later
  const calm = run.quiet >= TUNE.quietPick;
  const quiet = calm && save.runs < NEW_PICK_RUNS && run.t - (run.pickAt ?? -1e9) >= TUNE.quietEvery;
  $('pickBtn').classList.toggle('now', waiting && calm);
  if (waiting && (run.startPicks > 0 || run.bossPerks > 0 || run.breakNow || quiet)) { run.breakNow = false; show('pickBtn', false); openLevelUp(); return; }
  const txt = waiting ? `⚡ ${tr('pickNow')}${run.pendingLevels > 1 ? ' ×' + run.pendingLevels : ''}` : '';
  if (txt !== pickTxt) { pickTxt = txt; show('pickBtn', waiting); $('pickBtn').textContent = txt; }
}
$('pickBtn').onclick = () => { if (screen === 'play' && run?.pendingLevels > 0) { audio.sfx.ui(); openLevelUp(); } };
$('rerollBtn').onclick = () => { const c = reroll(run); if (c) { choices = c; audio.sfx.ui(); renderCards(); } };

// ---------- game over ----------
function startDying(t = 1.3) {
  over.settle(run);
  screen = 'dying';
  show('pauseBtn', false);
  dying = t;
}

// A mission done during the run: the reward is paid at once (if it is still today's mission).
function missionDone(m) {
  const list = home.todaysMissions(), mine = list[m.index];
  if (!mine || mine.id !== m.id || mine.done || save.missions.day !== run.day) return;
  mine.done = true;
  save.crystals += m.reward;
  save.stats.missions++;
  writeSave(save);
  run.missionsDone.push(m);
  banner(tr('missionDone'), 'gold');
  audio.sfx.record();
  vib([30, 40, 30, 40, 80]);
  burst(run.fx, run.player.x, run.player.y, '80,255,200', 40, 380, 4);
}

// ---------- the journey (src/ui/journey.js) ----------
$('nextBtn').onclick = () => { const n = nextStage(stage); if (n) startRun('journey', { stage: n }); };

// Live during a run: the moment the record (or today's daily best) is passed.
function checkLiveRecord() {
  if (run.recordHit || run.recordTarget <= 0 || run.score <= run.recordTarget) return;
  run.recordHit = true;
  const ghostRun = run.mode === 'daily' && run.ghost;
  const weeklyHit = run.weekly && !save.weekly.done && !run.challenge;
  banner(tr(run.challenge ? 'chalWon' : weeklyHit ? 'weeklyLive' : ghostRun ? 'ghostBeaten' : 'recordLive'), 'gold');
  audio.sfx.record();
  vib([40, 40, 40, 40, 120]);
  const p = run.player;
  burst(run.fx, p.x, p.y, '255,210,63', 50, 420, 4);
  burst(run.fx, p.x, p.y, '255,61,139', 30, 300, 3);
}

// ---------- buttons ----------
// a brand-new player starts with the training
$('playBtn').onclick = () => startRun(save.tutorial ? 'normal' : 'tutorial');
$('rushBtn').onclick = () => {
  if (save.plevel >= RUSH_LEVEL) return startRun('rush');
  audio.init(); audio.sfx.ui(); vib(15);
  banner(tr('rushLocked', { n: RUSH_LEVEL }), '');
};
$('blitzBtn').onclick = () => startRun('blitz');
$('againBtn').onclick = () => startRun(mode, { challenge: run?.challenge && !run.challenge.beaten ? run.challenge : null });
// back to where the run was started from: the journey, the today tab (daily run, weekly challenge) or play
$('menuBtn').onclick = () => { audio.sfx.ui(); setScreen({ journey: 'journey', daily: 'today', weekly: 'today' }[run?.mode] || 'title'); };
// Ending a run from the pause screen: the training is left (as if skipped); a run of a few seconds is dropped
// (a mode tapped by mistake should not count); any other run ends normally, with all it earned.
$('quitBtn').onclick = () => {
  audio.sfx.ui();
  if (tut) { endTutorial(false); return; }
  if (run.t - (run.t0 || 0) < QUIT_FREE) { run = null; setScreen('title'); return; }
  giveUp(run);
  startDying(0.5);
};
const QUIT_FREE = 5;
$('resumeBtn').onclick = togglePause;
$('pauseBtn').onclick = togglePause;
// ---------- input ----------
// Touch: relative drag anywhere (the finger never covers the player); double-tap or a second finger = dash.
// Mouse: the player follows the pointer, a click dashes. Keys: arrows/WASD, space = dash, P/Esc = pause.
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
  const playing = screen === 'play' && run;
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
  const k = e.key.toLowerCase();
  if (k === 'p') togglePause();
  else if (k === 'escape') goBack();
  else if (k === ' ' || k === 'shift') { e.preventDefault(); tryDash(); }
  else if (k === 'enter' && (screen === 'title' || screen === 'over')) startRun(mode);
  else if ((k === 'enter' || k === 'e') && screen === 'play') $('pickBtn').click(); // a waiting power
  else if (screen === 'levelup' && ['1', '2', '3'].includes(k)) $('cards').children[+k - 1]?.click(); // cards by number
  held.add(k); updKeys();
});
addEventListener('keyup', (e) => { held.delete(e.key.toLowerCase()); updKeys(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'play') setScreen('pause');
  audio.idle(document.hidden);
});

// One "back" for the phone's back button or gesture and for Escape: pause a run, close the open screen.
// Returns false on the title screen (there the back button may close the app).
function goBack() {
  if (screen === 'play') { togglePause(); return true; }
  if (screen === 'levelup') { later(); return true; } // a power that may wait: back to the run; else the cards stay
  if (HUB.includes(screen) && screen !== 'title') { audio.sfx.ui(); setScreen('title'); return true; } // a tab: back to play
  const btn = { settings: 'setBack', journey: 'jBack', share: 'shareBack', chest: 'chestBack', over: 'menuBtn' }[screen]; // paused stays paused
  if (btn && !$(btn).classList.contains('hidden')) $(btn).click();
  return screen !== 'title' || btn != null;
}
// The installed app closes on "back" when there is no history: keep one entry of our own while away from the
// title screen, and turn "back" into goBack().
function armBack() { if (!backArmed && screen !== 'title') { try { history.pushState({ dopamin: 1 }, ''); backArmed = true; } catch {} } }
addEventListener('popstate', () => {
  backArmed = false;
  if (!goBack()) { history.back(); return; } // on the title: go on closing
  armBack();
});

// The last five seconds of a run with a time limit tick (and buzz a little).
function countdown() {
  if (!run.limit || run.over) return;
  const left = Math.ceil(run.limit - (run.t - run.t0));
  if (left <= 5 && left >= 1 && left !== run.lastCount) { run.lastCount = left; audio.sfx.countdown(left === 1); vib(left === 1 ? 30 : 12); }
}

// ---------- first meetings ----------
// The first time a hazard, boss or power-up shows up, a small card says what it is (one card at a time).
const met = new Set(save.met), meetQueue = [];
let meetT = 0;
function meet(id) {
  if (!id || !LEX_BY_ID[id] || met.has(id) || !run || run.mode === 'tutorial') return;
  met.add(id); save.met.push(id); writeSave(save);
  if (!NO_HINT.includes(id)) meetQueue.push(id);
}
function meetHazards(dt) {
  for (const h of run.hazards) if (!met.has(lexOf(h)) && (h.entered || h.kind !== 'body' || h.arm > 0)) meet(lexOf(h));
  if ((meetT -= dt) > 0 || !meetQueue.length) { if (meetT <= 0) show('meet', false); return; }
  const id = meetQueue.shift(), lx = LEX_BY_ID[id];
  $('meetIcon').textContent = lx.icon;
  $('meetName').innerHTML = '';
  $('meetName').append(el('em', null, tr('newThing')), tr(`lex.${id}.0`));
  $('meetTip').textContent = tr(`lex.${id}.1`);
  show('meet', false); void $('meet').offsetWidth; show('meet', true);
  $('meet').classList.toggle('top', run.player.y > sz().H * 0.5);
  meetT = 3.4;
}
// while the card shows: see through it when the player is under it
function meetFade() {
  const card = $('meet');
  if (card.classList.contains('hidden')) return;
  const r = card.getBoundingClientRect(), p = run.player, m = 40;
  card.classList.toggle('faded', p.x > r.left - m && p.x < r.right + m && p.y > r.top - m && p.y < r.bottom + m);
}

// The pause screen: the stage goal, the mutators and every power taken in this run (tap one for what it does).
function renderPause() {
  if (!run) return;
  const sg = run.stage;
  show('pGoal', !!sg);
  if (sg) $('pGoal').textContent = `${tr('stageN', { n: sg.id })} · ${starStr(run.stars)} · ${goalText(sg, Math.min(2, run.stars))}`;
  $('pMuts').textContent = run.mutators.map((id) => MUTATORS.find((x) => x.id === id).icon).join(' ');
  // today's open missions with how far this run has come: the goal back in mind before playing on
  const ms = $('pMissions'), open = run.missions.filter((m) => !m.done);
  ms.textContent = '';
  show('pMissions', open.length > 0);
  for (const m of open) {
    const n = Math.min(m.target, Math.floor(MISSION_BY_ID[m.id].stat(run)));
    const li = el('li'), bar = el('div', 'bar'), fill = el('i');
    fill.style.width = `${(n / m.target) * 100}%`; bar.append(fill);
    li.append(el('span', null, tr('missions.' + m.id, { n: fmt(m.target) })), el('small', null, `${fmt(n)}/${fmt(m.target)}`), bar);
    ms.append(li);
  }
  const box = $('pPerks');
  box.textContent = '';
  $('pDesc').textContent = '';
  const ids = Object.keys(run.perks);
  if (!ids.length) $('pDesc').textContent = tr('pauseNone');
  for (const id of ids) {
    const def = PERK_BY_ID[id], b = el('button', def.rarity, def.icon);
    if (run.perks[id] > 1) b.append(el('small', null, '×' + run.perks[id]));
    b.onclick = () => { $('pDesc').textContent = `${def.icon} ${tr(`perks.${id}.0`)}: ${tr(`perks.${id}.1`)}`; audio.sfx.ui(); };
    box.append(b);
  }
}

// ---------- game events → sound, vibration, banners ----------
function handleEvents(r) {
  for (const e of r.out) {
    switch (e.type) {
      case 'spark': audio.sfx.spark(e.combo, e.gold); vib(e.gold ? [10, 30, 10] : 5); break;
      case 'near': audio.sfx.near(); vib(18); break;
      case 'dash': audio.sfx.dash(); vib(10); break;
      case 'smash': audio.sfx.smash(); vib(12); break;
      case 'shield': audio.sfx.shield(); vib([30, 30, 30]); break;
      case 'shieldUp':
        audio.sfx.shieldUp();
        // the shield is back after a stretch on the last life without one (the heartbeat): tension, then relief
        if (run.player.lives === 1 && run.player.shield === 1 && run.mode !== 'tutorial') { banner(tr('clutch'), 'cyan', true); vib([20, 40, 60]); }
        break;
      case 'hit': audio.sfx.hit(); vib(150); slowMo(0.35, 0.35); break;
      case 'od': audio.sfx.od(); vib([40, 30, 40, 30, 120]); banner(tr('overdrive'), 'gold'); break;
      case 'odEnd': audio.sfx.odEnd(); break;
      case 'levelup': audio.sfx.levelUp(); vib(40); break;
      case 'milestone':
        audio.sfx.milestone(); vib(e.first ? 30 : 12);
        if (e.first) banner(tr('milestones.' + e.n), 'gold');
        else fxText(run.fx, run.player.x, run.player.y - 40, tr('milestones.' + e.n), '#ffd23f', 18); // seen before in this run: small, at the figure
        break;
      case 'event': audio.sfx.alarm(); banner(tr('events.' + e.id), e.id === 'goldrush' || e.id === 'bounty' ? 'gold' : 'red'); break;
      case 'bountyCaught': audio.sfx.bounty(); vib([20, 30, 20, 30, 80]); banner(tr('bountyCaught', { n: fmt(e.pts) }), 'gold'); break;
      case 'bountyGone': audio.sfx.comboLost(); banner(tr('bountyGone'), '', true); break;
      case 'timeUp': audio.sfx.timeUp(); vib([60, 40, 120]); banner(tr('timeUp'), 'cyan'); break;
      case 'boss':
        audio.sfx.bossIn(); vib([80, 60, 80, 60, 200]); meet(e.id);
        banner(tr('bossIn', { name: tr('bosses.' + e.id) }), 'red');
        setTimeout(() => { if (run?.boss && screen === 'play') banner(tr('bossHint'), 'cyan'); }, 1500);
        break;
      case 'bossHit': audio.sfx.bossHit(); vib(40); break;
      case 'powerSpawn': audio.sfx.powerSpawn(); meet(e.id); break;
      case 'bossCharge': audio.sfx.charge(); vib(60); break;
      case 'bossBlink': audio.sfx.blink(); vib(30); break;
      case 'split': audio.sfx.split(); break;
      case 'dashRefund': audio.sfx.refund(); break;
      case 'bossDown': run.breakNow = true; slowMo(1, 0.15); audio.sfx.bossDown(); vib([60, 40, 60, 40, 60, 40, 250]); banner(tr('bossDown'), 'gold'); break;
      case 'bossGone': audio.sfx.comboLost(); banner(tr(run.mode === 'rush' ? 'bossGoneRush' : 'bossGone'), run.mode === 'rush' ? 'red' : ''); break;
      case 'bossPerk': audio.sfx.levelUp(); break;
      case 'star': audio.sfx.pick(e.n === 3 ? 'legendary' : 'epic'); vib([20, 30, 20, 30, 60]); banner(e.n < 3 ? `${starStr(e.n)} · ${goalText(run.stage, e.n)}` : starStr(3), 'gold'); break;
      case 'win': audio.sfx.record(); vib([40, 40, 40, 40, 160]); setTimeout(() => banner(tr('stageWon'), 'gold'), 500); break;
      case 'revive': slowMo(0.9, 0.25); audio.sfx.bossDown(); vib([60, 40, 60, 40, 200]); banner(tr('revive'), 'gold'); break;
      case 'mission': missionDone(e.mission); break;
      case 'overtime': audio.sfx.timeUp(); vib([80, 60, 80, 60, 200]); banner(tr('overtime'), 'red'); break;
      case 'zone': run.breakNow = true; audio.sfx.zone(); vib([50, 40, 50, 40, 150]); banner(tr('zoneIn', { n: e.zone + 1, name: tr('zones.' + e.id) }), 'cyan'); break;
      case 'power': audio.sfx.power(); vib([20, 30, 40]); banner(tr('powerups.' + e.id), 'gold', true); break;
      case 'powerEnd': audio.sfx.odEnd(); break;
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

// ---------- the training ----------
let tut = null;
function coach() {
  const s = TUTORIAL[tut.i];
  if (!s) return;
  $('coachStep').textContent = `${tut.i + 1}/${TUTORIAL.length}`;
  $('coachText').textContent = tr('tut.' + s.id);
  $('coachBar').style.width = `${tutorialProgress(run, tut) * 100}%`;
}
function tutorialFrame(dt) {
  const ev = tutorialStep(run, tut, dt, (x, y) => addSpark(run, x, y, false));
  if (ev === 'next') { audio.sfx.pick('rare'); vib([20, 30, 20]); banner(tr('tutGood'), 'gold'); burst(run.fx, run.player.x, run.player.y, '255,210,63', 30, 320, 3); }
  if (ev === 'done') endTutorial(true);
  else coach();
}
// A new player goes from the training straight into the first real run (finished or skipped): the momentum of
// having just learned something is the best moment to play – a menu in between would only stop it.
function endTutorial(finished) {
  const first = !save.tutorial;
  save.tutorial = true;
  if (finished && first) save.crystals += 50;
  writeSave(save);
  show('coach', false);
  mode = 'normal';
  const after = () => { tut = null; if (first) startRun('normal'); else { run = null; setScreen('title'); } };
  if (!finished) { after(); return; }
  audio.sfx.record(); vib([40, 40, 40, 40, 120]);
  banner(tr(first ? 'tutDoneFirst' : 'tutDone'), 'gold');
  const p = run.player;
  burst(run.fx, p.x, p.y, '255,210,63', 60, 420, 4); burst(run.fx, p.x, p.y, '255,61,139', 40, 300, 3);
  setTimeout(() => { if (run?.mode === 'tutorial') after(); }, 1800);
}
$('coachSkip').onclick = () => { audio.sfx.ui(); endTutorial(false); };

// ---------- frame loop ----------
let last = performance.now(), frameError = false;
// The next frame is asked for first: an error in one frame (a bug) is reported once and the game keeps running
// instead of freezing.
function frame(now) {
  requestAnimationFrame(frame);
  try { tickFrame(now); } catch (e) { if (!frameError) { frameError = true; console.error(e); } }
}
function tickFrame(now) {
  // the first frame's time stamp can be a little older than the start time: never step backwards
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now; time += dt;
  let shown = demo;
  if (screen === 'play') {
    const n = dt > 0.02 ? 2 : 1; // two smaller steps on slow frames, so fast things don't skip through the player
    const k = slow.t > 0 ? slow.k + (1 - slow.k) * (1 - slow.t / slow.dur) ** 2 : 1; // slowMo
    slow.t = Math.max(0, slow.t - dt);
    for (let i = 0; i < n; i++) step(run, (dt * k) / n);
    if (tut) tutorialFrame(dt);
    else { meetHazards(dt); meetFade(); }
    countdown();
    handleEvents(run);
    if (run.over) startDying();
    else { checkLiveRecord(); pickTime(); }
    shown = run;
  } else if (screen === 'dying') {
    step(run, dt * 0.5);
    handleEvents(run);
    dying -= dt;
    if (dying <= 0) over.show();
    shown = run;
  } else if (run && (screen === 'over' || screen === 'levelup')) {
    step(run, dt); // only effects move: the run is over or waiting for a choice
    handleEvents(run);
    shown = run;
  } else if (run && screen === 'pause') {
    shown = run;
  } else {
    step(demo, dt);
    demo.out.length = 0;
  }
  const inRun = shown === run && !!run;
  audio.music(['play', 'levelup', 'pause'].includes(screen) ? 'run' : screen === 'dying' ? 'off' : 'menu', (run?.intensity ?? 1) + (run?.boss ? 0.6 : 0), !!(inRun && (run.od > 0 || run.boss)));
  renderer.draw(shown, { time, pulse: audio.pulse(), hud: inRun && screen !== 'over' && screen !== 'dying', calm: save.calm });
  if (screen === 'shop') shop.frame(dt, time);
}

setScreen('title');
requestAnimationFrame(frame);
// ask the browser to keep the progress even when space is short (asked once a player has come back a few times;
// some browsers ask the player, so not on the very first visit)
if (save.runs >= 3) navigator.storage?.persist?.().catch(() => {});

// Hooks for the browser test (tests/e2e.mjs).
window.__dopamin = { get run() { return run; }, get screen() { return screen; }, get tut() { return tut; }, save };

// ---------- automatic updates ----------
// An installed app can stay open for days. When it comes back to the foreground (at most every 5 minutes) we
// fetch the game's files fresh and compare them with what was loaded; if they differ the page reloads - at
// once on the title screen, otherwise as soon as the player is back there (never in the middle of a run).
// every file of the game (src/files.js; a test checks that none is missing)
let baseline = null, updatePending = false, lastCheck = 0;
async function fingerprint() {
  const parts = await Promise.all(APP_FILES.map((f) => fetch(f, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : ''))));
  let h = 0;
  for (const c of parts.join('\u0000')) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  return h;
}
function reloadIfIdle() { if (updatePending && screen === 'title') location.reload(); }
async function checkForUpdate() {
  if (Date.now() - lastCheck < 300000 || !navigator.onLine) return;
  lastCheck = Date.now();
  try {
    const fp = await fingerprint();
    if (baseline === null) baseline = fp;
    else if (fp !== baseline) { updatePending = true; reloadIfIdle(); }
  } catch { /* offline: try again later */ }
}
if (location.protocol === 'https:' || location.hostname === 'localhost') {
  checkForUpdate();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkForUpdate(); });
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
