// Wires everything together and holds what is going on: the screen, the run, the frame loop, starting and ending
// runs and the training. Screens live in src/ui/ (the hub home.js, over screen, shop, trophies, journey, chest,
// share, pause, power cards, banners, first meetings); input in input.js; what the rules report is turned into
// sound, vibration and banners in feedback.js. They get what they need from here through the `ui` object.
import { createRun, step, addSpark, giveUp } from './game.js';
import { createRenderer } from './render.js';
import { createFeedback } from './feedback.js';
import { createInput } from './input.js';
import { createUpdater } from './update.js';
import { $, show } from './ui/dom.js';
import { createHome } from './ui/home.js';
import { createOver } from './ui/over.js';
import { createShop } from './ui/shop.js';
import { createRecords } from './ui/records.js';
import { createJourney } from './ui/journey.js';
import { createChest } from './ui/chest.js';
import { createSharing } from './ui/sharing.js';
import { createBanner } from './ui/banner.js';
import { createLevelUp } from './ui/levelup.js';
import { createMeet } from './ui/meet.js';
import { createPause } from './ui/pause.js';
import { createAudio } from './audio.js';
import { loadSave, writeSave } from './save.js';
import { SKINS, SKIN_BY_ID } from './content/skins.js';
import { UNLOCK_RUNS } from './content/mutators.js';
import { unlockAchievements } from './content/achievements.js';
import { RUSH_LEVEL } from './content/ranks.js';
import { nextStage } from './content/journey.js';
import { MODES, modeOf } from './content/modes.js';
import { TUTORIAL, createTutorial, tutorialStep, tutorialProgress } from './content/tutorial.js';
import { makeTr } from './i18n.js';
import { dayKey, daySeed } from './util.js';
import { burst } from './fx.js';

// the language: chosen in the game (save.lang) or the phone's
const save = loadSave();
const lang = save.lang || ((navigator.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en');
const tr = makeTr(lang);
document.documentElement.lang = lang;
document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = tr(e.dataset.t); });

const audio = createAudio();
audio.set({ sound: save.sound, music: save.music });
// (before the first tap the browser refuses to vibrate and logs an error)
const vib = (pattern) => { if (save.vibrate && navigator.userActivation?.hasBeenActive !== false) try { navigator.vibrate?.(pattern); } catch {} };

const renderer = createRenderer($('c'), tr, $('sa'));
renderer.resize();
const sz = () => renderer.size();

let screen = 'title', run = null, demo = createRun({ ...sz(), demo: true });
let dying = 0, time = 0, mode = 'normal';
const keys = { x: 0, y: 0 };
let slow = { t: 0, dur: 1, k: 1 }; // a moment of slow motion (slowMo): seconds left, its length, the speed at its start

const banners = createBanner(() => screen === 'play' || screen === 'dying'), { banner } = banners;

// What the screens in src/ui/ (and input.js, feedback.js) need from here.
const ui = {
  save, tr, lang, audio, vib, sz, keys, setScreen, banner, checkAchievements, startRun, slowMo, resume, togglePause, missionDone,
  get run() { return run; }, get demo() { return demo; }, get screen() { return screen; },
};
const shop = createShop(ui), records = createRecords(ui), journey = createJourney(ui), chest = createChest(ui);
Object.assign(ui, { shop, chest, journey });
const home = createHome(ui), over = createOver(ui), pause = createPause(ui), meet = createMeet(ui), levelUp = createLevelUp(ui);
Object.assign(ui, {
  meet: meet.meet, later: levelUp.later,
  resync: () => { meet.resync(); if (screen === 'shop') shop.render(); },
});
createSharing(ui); // the share screen wires its own buttons
const feedback = createFeedback(ui), input = createInput(ui);
const reloadIfIdle = createUpdater(() => screen === 'title');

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
  if (name !== 'play') {
    show('hint', false); show('meet', false); levelUp.hide();
    // the power cards open at the big moments (a new zone, a boss beaten): their banner steps aside, not away
    if (name === 'levelup') banners.aside(); else banners.clear();
  }
  if (name === 'pause') pause.render();
  if (name !== 'shop') shop.closed();
  if (name === 'shop') shop.render();
  if (name === 'ach') records.render();
  if (name === 'journey') journey.render();
  home.render(); // the hub screens and the tab bar (hidden away from the hub)
  input.armBack();
}

// ---------- runs ----------
// challenge: { score, mode, day } from a friend's link – the score to beat in this run
let stage = null; // the journey stage being played (content/journey.js)
function startRun(m = 'normal', { challenge: ch = null, stage: st = null } = {}) {
  if (m === 'journey') stage = st || stage;
  slow.t = 0;
  meet.reset();
  audio.init();
  audio.sfx.ui();
  mode = m;
  const M = MODES[m];
  const day = dayKey();
  const missions = home.todaysMissions().map((x, i) => ({ ...x, index: i })).filter((x) => !x.done);
  const wk = m === 'weekly' ? home.weekly() : null, sg = m === 'journey' ? stage : null;
  const mutators = wk ? wk.mutators : sg ? sg.mutators || [] : !M.mutators || save.runs < UNLOCK_RUNS ? [] : save.mutators;
  const seed = m === 'daily' ? daySeed(day) : wk ? wk.seed : sg ? sg.seed : (Date.now() ^ (Math.random() * 1e9)) >>> 0;
  run = createRun({ ...sz(), mode: m, meta: save.meta, missions, mutators, seed, stage: sg, prestige: save.prestige });
  run.weekly = wk;
  run.death = save.death;
  run.day = day;
  run.keys = keys;
  run.skin = SKIN_BY_ID[save.skin] || SKINS[0];
  run.trailStyle = save.trail;
  // Record chase: compare with the record run (normal) or today's best daily run, which also shows as a ghost.
  const today = save.daily.day === day;
  run.ghost = m === 'daily' ? (today ? save.daily.ghost : null) : M.record === 'score' && save.best.pace.length > 1 ? { pace: save.best.pace } : null;
  run.recordTarget = m === 'daily' ? (today ? save.daily.best : 0) : M.record ? save.best[M.record] : 0;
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
  if (sg) { banner(`${tr('stageN', { n: sg.id })} · ${journey.goalText(sg, 0)}`, 'cyan'); return; }
  if (M.banner) banner(tr(M.banner[0]), M.banner[1]);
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

// ---------- game over ----------
function startDying(t = 1.3) {
  over.settle(run);
  screen = 'dying';
  // nothing to tap while the end plays (ending from the pause screen: its buttons go at once)
  for (const s of OVERLAYS) show(s, false);
  show('pauseBtn', false); levelUp.hide(); show('meet', false);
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
$('menuBtn').onclick = () => { audio.sfx.ui(); setScreen(modeOf(run).menu); };
// Ending a run from the pause screen: the training is left (as if skipped); a run of a few seconds is dropped
// (a mode tapped by mistake should not count); any other run ends normally, with all it earned.
$('quitBtn').onclick = () => {
  if (!run || run.over) return;
  audio.sfx.ui();
  if (tut) { endTutorial(false); return; }
  if (run.t - (run.t0 || 0) < QUIT_FREE) { run = null; setScreen('title'); return; }
  giveUp(run);
  startDying(0.5);
};
const QUIT_FREE = 5;
$('resumeBtn').onclick = togglePause;
$('pauseBtn').onclick = togglePause;
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'play') setScreen('pause');
  audio.idle(document.hidden);
});

// The last five seconds of a run with a time limit tick (and buzz a little).
function countdown() {
  if (!run.limit || run.over) return;
  const left = Math.ceil(run.limit - (run.t - run.t0));
  if (left <= 5 && left >= 1 && left !== run.lastCount) { run.lastCount = left; audio.sfx.countdown(left === 1); vib(left === 1 ? 30 : 12); }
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
  const after = () => {
    tut = null;
    const chal = home.takeAccepted(); // a friend's challenge was accepted before the training
    if (chal) startRun(chal.mode, { challenge: chal.challenge });
    else if (first) startRun('normal');
    else { run = null; setScreen('title'); }
  };
  if (!finished) { after(); return; }
  audio.sfx.record(); vib([40, 40, 40, 40, 120]);
  banner(tr(first ? 'tutDoneFirst' : 'tutDone'), 'gold');
  const p = run.player;
  burst(run.fx, p.x, p.y, '255,210,63', 60, 420, 4); burst(run.fx, p.x, p.y, '255,61,139', 40, 300, 3);
  const r = run, go = () => {
    if (run !== r) return;
    if (screen !== 'play') { setTimeout(go, 300); return; } // paused: wait for the player
    after();
  };
  setTimeout(go, 1800);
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
    else meet.frame(dt);
    countdown();
    // the run is over: banners still waiting are stale – only what is said about the end counts
    if (run.over) banners.clear();
    feedback(run);
    if (run.over) startDying();
    else { checkLiveRecord(); levelUp.frame(); }
    shown = run;
  } else if (screen === 'dying') {
    step(run, dt * 0.5);
    feedback(run);
    dying -= dt;
    if (dying <= 0) over.show();
    shown = run;
  } else if (run && (screen === 'over' || screen === 'levelup')) {
    step(run, dt); // only effects move: the run is over or waiting for a choice
    feedback(run);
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
