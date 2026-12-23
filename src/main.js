// Wires everything together: screens, input, the frame loop, game events → sound/vibration/banners, saving,
// the title screen (daily missions and reward, mutators, weekly challenge), runs, level-ups, the over screen,
// the training and installing as an app. The menus with their own state live in src/ui/ (shop, trophies,
// journey, chest, share screen) and get what they need from here through the `ui` object.
import { createRun, step, rollChoices, pickPerk, reroll, dash, addSpark } from './game.js';
import { createRenderer } from './render.js';
import { $, el, show } from './ui/dom.js';
import { createShop } from './ui/shop.js';
import { createRecords } from './ui/records.js';
import { createJourney } from './ui/journey.js';
import { createChest } from './ui/chest.js';
import { createSharing } from './ui/sharing.js';
import { createAudio } from './audio.js';
import { loadSave, writeSave, HISTORY } from './save.js';
import { META, metaCost, canAscend, ASCENT_BONUS } from './content/meta.js';
import { PERK_BY_ID } from './content/perks.js';
import { LEX_BY_ID, lexOf, NO_HINT } from './content/lexicon.js';
import { dailyMissions, swapMission, MISSION_BY_ID } from './content/missions.js';
import { SKINS, SKIN_BY_ID } from './content/skins.js';
import { MUTATORS, UNLOCK_RUNS, mutatorBonus } from './content/mutators.js';
import { ACHIEVEMENTS, unlockAchievements } from './content/achievements.js';
import { TRAILS } from './content/trails.js';
import { DEATHS } from './content/deaths.js';
import { weekKey, weeklyChallenge, WEEKLY_REWARD } from './content/weekly.js';
import { CHEST_GOAL, RUN_CHEST_MAX } from './content/chest.js';
import { zoneOf } from './content/zones.js';
import { rankOf, levelXp, runXp, addXp, RUSH_LEVEL } from './content/ranks.js';
import { parseChallenge } from './share.js';
import { APP_FILES } from './files.js';
import { TUNE } from './config.js';
import { makeTr } from './i18n.js';
import { fmt, fmtTime, dayKey, daySeed, prevDay } from './util.js';
import { burst, text as fxText } from './fx.js';
import { STREAK, streakDay, giftFor, streakAfter } from './content/streak.js';
import { MAX_STARS, totalStars, nextStage, recordStage } from './content/journey.js';
import { TUTORIAL, createTutorial, tutorialStep, tutorialProgress } from './content/tutorial.js';

// the language: chosen in the game (save.lang) or the phone's
const save = loadSave();
const lang = save.lang || ((navigator.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en');
const tr = makeTr(lang);
document.documentElement.lang = lang;
// touch control: how far the figure moves for a finger movement (a choice on the title screen)
const SENS_LEVELS = [{ id: 'slow', v: 1 }, { id: 'normal', v: 1.35 }, { id: 'fast', v: 1.8 }];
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
createSharing(ui); // the share screen wires its own buttons
const { goalText, starStr } = journey;

addEventListener('resize', () => {
  renderer.resize();
  for (const r of [run, demo]) if (r) Object.assign(r, sz());
});

// ---------- daily things: missions and the reward for coming back ----------
function todaysMissions() {
  const day = dayKey();
  if (save.missions.day !== day) { save.missions = { day, list: dailyMissions(day) }; writeSave(save); }
  return save.missions.list;
}
// 10 crystals on day 1, 20 on day 2 … up to 70 from day 7 on; a missed day starts again at 1.

function giftReady() { return save.streak.last !== dayKey(); }
const nextStreak = () => streakAfter(save.streak, dayKey()).n;
$('giftBtn').onclick = () => {
  if (!giftReady()) return;
  audio.init();
  const n = nextStreak(), g = giftFor(n);
  save.streak = { last: dayKey(), n };
  save.crystals += g.c;
  if (g.chest) save.chest += CHEST_GOAL; // day 7: the chest is full
  writeSave(save);
  audio.sfx.record();
  vib([30, 40, 30, 40, 80]);
  const r = $('giftBtn').getBoundingClientRect();
  burst(demo.fx, r.x + r.width / 2, r.y + r.height / 2, '255,210,63', 60, 420, 4);
  burst(demo.fx, r.x + r.width / 2, r.y + r.height / 2, '80,255,200', 30, 300, 3);
  checkAchievements();
  refreshTitle();
};

// Unlocks achievements reached outside a run (daily reward, skins) with a banner.
function checkAchievements() {
  const fresh = unlockAchievements(save);
  if (!fresh.length) return;
  writeSave(save);
  banner(`${tr('achNew')} ${tr('ach.' + fresh[0].id + '.0')}`, 'gold');
  setTimeout(() => audio.sfx.record(), 300);
}

// ---------- screens ----------
const OVERLAYS = ['title', 'levelup', 'pause', 'over', 'shop', 'ach', 'chest', 'share', 'journey'];
function setScreen(name) {
  screen = name;
  if (name === 'title') setTimeout(reloadIfIdle, 0);
  for (const s of OVERLAYS) show(s, s === name);
  show('pauseBtn', name === 'play');
  if (!['play', 'pause'].includes(name)) show('coach', false);
  else if (tut && !tut.done) show('coach', true);
  if (name !== 'play') { show('hint', false); show('meet', false); show('pickBtn', false); pickTxt = ''; }
  if (name === 'pause') renderPause();
  if (name === 'title') refreshTitle();
  if (name !== 'shop') shop.closed();
  if (name === 'shop') shop.render();
  if (name === 'ach') records.render();
  if (name === 'journey') journey.render();
  // a banner of the run ("Mission done!", "Nice!") must not stay over a card or menu
  if (name !== 'play') { clearTimeout(bannerT); clearTimeout(bannerWait); bannerUntil = 0; $('banner').className = ''; }
  armBack();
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

// What the crystals are good for next: the cheapest upgrade level not bought yet, else the cheapest look.
function nextGoal() {
  const ups = META.filter((u) => (save.meta[u.id] || 0) < u.max).map((u) => {
    const l = save.meta[u.id] || 0;
    return { cost: metaCost(u.id, l), name: `${u.icon} ${tr(`meta.${u.id}.0`)}${u.max > 1 ? ' ' + (l + 1) : ''}`, tab: 'up' };
  });
  const look = (list, owned, key, icon) => list.filter((x) => x.cost != null && !owned.includes(x.id)).map((x) => ({ cost: x.cost, name: `${icon} ${tr(`${key}.${x.id}`)}`, tab: 'style' }));
  const all = ups.length ? ups : [...look(SKINS, save.skins, 'skins', '🎨'), ...look(TRAILS, save.trails, 'trails', '☄️'), ...look(DEATHS, save.deaths, 'deaths', '💥')];
  return all.sort((a, b) => a.cost - b.cost)[0] || null;
}

function refreshTitle() {
  // every upgrade at the top: the ascent is the next big thing (before looks)
  const ascent = canAscend(save), goal = !ascent && save.runs > 0 ? nextGoal() : null;
  show('tGoal', !!goal || ascent);
  if (ascent) {
    $('tGoal').textContent = tr('goalAscend');
    $('tGoal').classList.add('ready');
    $('tGoal').onclick = () => { audio.init(); audio.sfx.ui(); shop.tab('up'); setScreen('shop'); };
  }
  if (goal) {
    const ready = save.crystals >= goal.cost;
    $('tGoal').textContent = ready ? tr('goalBuy', { name: goal.name }) : tr('goalSave', { n: fmt(goal.cost - save.crystals), name: goal.name });
    $('tGoal').classList.toggle('ready', ready);
    $('tGoal').onclick = () => { audio.init(); audio.sfx.ui(); shop.tab(goal.tab); setScreen('shop'); };
  }
  $('tBest').textContent = `🏆 ${tr('best')}: ${fmt(save.best.score)}`;
  $('tCrystals').textContent = `💎 ${fmt(save.crystals)}`;
  $('tDaily').textContent = save.daily.day === dayKey() ? tr('dailyBest', { n: fmt(save.daily.best) }) : '';
  renderWeekly();
  $('tJourney').textContent = `★ ${totalStars(save)}/${MAX_STARS}`;
  const rushOpen = save.plevel >= RUSH_LEVEL;
  $('rushBtn').classList.toggle('locked', !rushOpen);
  $('tBlitz').textContent = save.best.blitz ? tr('blitzBest', { n: fmt(save.best.blitz) }) : tr('blitzNew');
  $('tRush').textContent = !rushOpen ? tr('lockedLevel', { n: RUSH_LEVEL }) : save.best.rushBosses ? tr('rushBest', { n: save.best.rushBosses }) : '';
  const t = (id, on, icon, key) => { const b = $(id); b.textContent = `${icon} ${tr(key)}`; b.classList.toggle('off', !on); };
  t('sndBtn', save.sound, save.sound ? '🔊' : '🔇', 'sound');
  t('musBtn', save.music, '🎵', 'music');
  t('vibBtn', save.vibrate, '📳', 'vibrate');
  t('calmBtn', save.calm, '🧘', 'calm');
  $('picksBtn').textContent = `⚡ ${tr('picks')}: ${tr('picksLv.' + save.picks)}`;
  $('sensBtn').textContent = `🎮 ${tr('sens')}: ${tr('sensLv.' + (SENS_LEVELS.find((x) => x.v === save.sens)?.id || 'normal'))}`;
  $('langBtn').textContent = lang === 'de' ? '🌐 English' : '🌐 Deutsch';
  $('tutBtn').textContent = `🎓 ${tr('training')}`;
  show('tChestBtn', save.chest >= CHEST_GOAL);
  $('tChestBtn').textContent = chest.label();
  // a challenge from a friend's link
  show('challenge', !!challenge && !challenge.beaten);
  if (challenge) $('chalText').textContent = tr(chalDaily() ? 'chalTextDaily' : chalWeekly() ? 'chalTextWeekly' : challenge.mode === 'rush' ? 'chalTextRush' : challenge.mode === 'blitz' ? 'chalTextBlitz' : 'chalText', { n: fmt(challenge.score) });
  show('howto', save.runs < 3);
  $('tAch').textContent = `${save.ach.length}/${ACHIEVEMENTS.length}`;
  const rk = rankOf(save.plevel);
  $('tRankTxt').textContent = `${rk.icon} ${tr('ranks.' + rk.id)} · ${tr('plevel', { n: save.plevel })}${save.prestige ? ' · ' + tr('ascents', { n: save.prestige }) : ''}`;
  $('tRankBar').style.width = `${(save.pxp / levelXp(save.plevel)) * 100}%`;
  renderMutators();
  announceUnlocks();
  show('installBtn', !standalone() && (installEvent || isIOS));
  // daily reward
  show('gift', giftReady());
  if (giftReady()) {
    const n = nextStreak();
    // a streak kept over a missed day says so; someone back after a longer time is welcomed, not reminded of a loss
    const st = streakAfter(save.streak, dayKey());
    $('giftText').textContent = tr(st.kept ? 'giftKept' : n === 1 && save.streak.last ? 'giftBack' : 'gift', { n });
    const g = giftFor(n);
    $('giftBtn').textContent = tr(g.chest ? 'giftClaimChest' : 'giftClaim', { c: g.c });
    // the week as a calendar: collected days, today, the days to come (day 7: the chest)
    const cal = $('giftCal'), today = streakDay(n);
    cal.textContent = '';
    STREAK.forEach((x, i) => {
      const d = i + 1, cell = el('div', `gday${d < today ? ' done' : d === today ? ' now' : ''}`);
      cell.append(el('small', null, tr('giftDay', { n: d })), el('b', null, d < today ? '✓' : x.chest ? '🎁' : `${x.c}`));
      cal.append(cell);
    });
  }
  // missions
  const list = $('missionList');
  list.textContent = '';
  for (const m of todaysMissions()) {
    const li = el('li', m.done ? 'done' : null);
    li.append(el('span', null, m.done ? '✅' : ['🟢', '🟡', '🔴'][m.tier]), el('span', 'tx', tr('missions.' + m.id, { n: fmt(m.target) })), el('span', 'rw', `+${m.reward} 💎`));
    // one swap a day for a mission that is not done
    if (!m.done && !save.missions.swapped) {
      const b = el('button', 'swap', '🔄');
      b.title = b.ariaLabel = tr('missionSwap');
      b.onclick = () => {
        audio.init(); audio.sfx.ui(); vib(10);
        save.missions.list = swapMission(save.missions.list, save.missions.list.indexOf(m));
        save.missions.swapped = true;
        writeSave(save); refreshTitle();
      };
      li.append(b);
    } else li.append(el('span'));
    list.append(li);
  }
}

// Mutators on the title screen, folded behind one line (with the icons and bonus of those switched on) so the
// play button stays the one big thing; open, they are chips to tap on/off with the last tapped one described.
let mutOpen = false;
function renderMutators(descId) {
  const box = $('mutChips');
  box.textContent = '';
  const unlocked = save.runs >= UNLOCK_RUNS, on = save.mutators;
  show('muts', unlocked);
  if (!unlocked) return;
  const tg = $('mutToggle');
  tg.textContent = `🧪 ${tr('mutTitle')} ${mutOpen ? '▾' : '▸'} `;
  tg.append(on.length ? el('b', null, `${on.map((id) => MUTATORS.find((x) => x.id === id)?.icon).join('')} ${tr('mutBonus', { n: Math.round(mutatorBonus(on) * 100) })}`) : tr('mutHint'));
  show('mutBox', mutOpen);
  for (const mu of MUTATORS) {
    const on = save.mutators.includes(mu.id);
    const b = el('button', on ? 'on' : null, `${mu.icon} ${tr(`mutators.${mu.id}.0`)}`);
    b.onclick = () => {
      audio.init(); audio.sfx.ui(); vib(10);
      save.mutators = on ? save.mutators.filter((x) => x !== mu.id) : [...save.mutators, mu.id];
      writeSave(save);
      renderMutators(mu.id);
    };
    box.append(b);
  }
  $('mutDesc').textContent = descId ? `${tr(`mutators.${descId}.1`)} · +${Math.round(MUTATORS.find((x) => x.id === descId).bonus * 100)} %` : '';
}
$('mutToggle').onclick = () => { audio.init(); audio.sfx.ui(); mutOpen = !mutOpen; renderMutators(); };

// Modes open one after another, so the first runs are only about playing: the daily run and the blitz after
// UNLOCK_MODES runs, mutators and the weekly challenge after UNLOCK_RUNS. Each opening is announced once.
const UNLOCK_MODES = 2;
const UNLOCKS = [{ runs: UNLOCK_MODES, key: 'unlockModes', ids: ['dailyBtn', 'blitzBtn'] }, { runs: UNLOCK_RUNS, key: 'unlockMuts', ids: ['mutToggle', 'weekly'] }];
function announceUnlocks() {
  for (const u of UNLOCKS) {
    if (save.runs < u.runs || save.unlockSeen >= u.runs) continue;
    save.unlockSeen = u.runs;
    writeSave(save);
    setTimeout(() => {
      if (screen !== 'title') return;
      banner(tr(u.key), 'gold'); audio.sfx.levelUp(); vib([30, 40, 30, 40, 80]);
      for (const id of u.ids) { $(id).classList.remove('fresh'); void $(id).offsetWidth; $(id).classList.add('fresh'); }
    }, 400);
  }
}

// The weekly challenge card on the title screen (after the first few runs, like the mutators).
function renderWeekly() {
  const wk = weeklyChallenge(weekKey());
  if (save.weekly.week !== wk.week) { save.weekly = { week: wk.week, best: 0, done: false }; writeSave(save); }
  show('weekly', save.runs >= UNLOCK_RUNS);
  show('dailyBtn', save.runs >= UNLOCK_MODES); show('blitzBtn', save.runs >= UNLOCK_MODES);
  const now = new Date(), days = 7 - ((now.getUTCDay() + 6) % 7); // days left until Monday (UTC)
  $('wLeft').textContent = tr(days === 1 ? 'weeklyLast' : 'weeklyLeft', { n: days });
  const box = $('wMuts');
  box.textContent = '';
  for (const id of wk.mutators) { const mu = MUTATORS.find((x) => x.id === id); box.append(el('span', 'chip', `${mu.icon} ${tr(`mutators.${id}.0`)}`)); }
  $('wGoal').textContent = save.weekly.done ? tr('weeklyDone')
    : `${tr('weeklyGoal', { n: fmt(wk.target), c: WEEKLY_REWARD })}${save.weekly.best ? ' · ' + tr('weeklyBest', { n: fmt(save.weekly.best) }) : ''}`;
  $('weekly').classList.toggle('done', save.weekly.done);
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
  const missions = todaysMissions().map((x, i) => ({ ...x, index: i })).filter((x) => !x.done);
  const wk = m === 'weekly' ? weeklyChallenge(weekKey()) : null, sg = m === 'journey' ? stage : null;
  const mutators = wk ? wk.mutators : sg ? sg.mutators || [] : m !== 'normal' || save.runs < UNLOCK_RUNS ? [] : save.mutators;
  const seed = m === 'daily' ? daySeed(day) : wk ? wk.seed : sg ? sg.seed : (Date.now() ^ (Math.random() * 1e9)) >>> 0;
  run = createRun({ ...sz(), mode: m, meta: save.meta, missions, mutators, seed, stage: sg, prestige: save.prestige });
  run.weekly = wk;
  run.death = save.death;
  run.mode = m;
  run.day = day;
  run.deferPicks = save.picks !== 'now';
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
const canLater = () => run.deferPicks && !run.startPicks && !run.bossPerks;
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
// a power taken: noted for the codex, with sound and vibration by its rarity
function takePower(id) {
  const def = PERK_BY_ID[id];
  if (!pickPerk(run, id)) return false;
  if (!save.seen.includes(id)) { save.seen.push(id); writeSave(save); }
  audio.sfx.pick(def.rarity);
  vib(def.rarity === 'legendary' ? [40, 30, 40, 30, 40, 30, 200] : def.rarity === 'epic' ? [30, 40, 30, 40, 60] : 25);
  if (def.rarity === 'legendary') banner(tr('rarity.legendary').toUpperCase() + '!', 'gold');
  return true;
}

// When the choice of powers shows (setting save.picks): 'now' – at once, the run stops; 'calm' – the run goes on and
// the ⚡ button waits until the player taps it or a natural break comes (a new zone, a boss beaten); in a quiet
// moment (game.js run.quiet: nothing dangerous near for TUNE.quietPick s) the button lights up – and in the first
// NEW_PICK_RUNS runs the cards open there by themselves (at most every TUNE.quietEvery s), as new players do not
// know the button yet and would end most runs before the first zone with every power unused. 'auto' – a power is
// taken by itself and named on the field. The start power and boss rush rewards always open at once.
const NEW_PICK_RUNS = 5;
function pickTime() {
  const waiting = run.pendingLevels > 0 && !run.over;
  if (!waiting) run.breakNow = false; // a break with nothing to choose does not count for later
  const calm = save.picks === 'calm' && run.quiet >= TUNE.quietPick;
  const quiet = calm && save.runs < NEW_PICK_RUNS && run.t - (run.pickAt ?? -1e9) >= TUNE.quietEvery;
  $('pickBtn').classList.toggle('now', waiting && calm);
  if (waiting && (!run.deferPicks || run.startPicks > 0 || run.bossPerks > 0 || run.breakNow || quiet)) { run.breakNow = false; show('pickBtn', false); openLevelUp(); return; }
  if (waiting && save.picks === 'auto') { autoPick(); return; }
  const txt = waiting ? `⚡ ${tr('pickNow')}${run.pendingLevels > 1 ? ' ×' + run.pendingLevels : ''}` : '';
  if (txt !== pickTxt) { pickTxt = txt; show('pickBtn', waiting); $('pickBtn').textContent = txt; }
}
function autoPick() {
  const id = rollChoices(run)[0];
  if (!id || !takePower(id)) return;
  const p = run.player;
  fxText(run.fx, p.x, p.y - 46, `${PERK_BY_ID[id].icon} ${tr(`perks.${id}.0`)}`, '#ffd23f', 20);
}
$('pickBtn').onclick = () => { if (screen === 'play' && run?.pendingLevels > 0) { audio.sfx.ui(); openLevelUp(); } };
$('rerollBtn').onclick = () => { const c = reroll(run); if (c) { choices = c; audio.sfx.ui(); renderCards(); } };

// ---------- game over ----------
function startDying() {
  const r = run.result, rush = run.mode === 'rush', blitz = run.mode === 'blitz', journey = run.mode === 'journey';
  const prev = rush ? save.best.rush : blitz ? save.best.blitz : save.best.score;
  r.record = !journey && r.score > prev;
  // "so close": at least three quarters of the record (not in the journey, whose stages have their own goals)
  r.nearBy = !journey && !r.record && prev > 0 && r.score >= prev * 0.75 ? Math.ceil(prev - r.score) : 0;
  r.highs = personalBests(r, run.mode);
  // journey: stars and their crystals (they are not part of the score record)
  if (journey) r.stage = recordStage(save, run.stage, r.stars);
  // the boss rush has its own record (score and bosses); it does not count as the normal record
  if (rush) { save.best.rush = Math.max(prev, r.score); save.best.rushBosses = Math.max(save.best.rushBosses, r.bossKills); }
  else if (blitz) save.best.blitz = Math.max(prev, r.score); // the blitz has its own record too
  else if (r.record) save.best.pace = r.pace;
  if (run.mode === 'daily') {
    if (save.daily.day !== run.day) save.daily = { day: run.day, best: 0, ghost: null };
    if (r.score > save.daily.best) {
      if (save.daily.ghost) save.stats.ghosts++;
      save.daily.best = r.score;
      save.daily.ghost = { track: r.track, pace: r.pace };
    }
  }
  // weekly challenge: the best of the week, and the reward the first time the target is reached
  if (run.weekly && save.weekly.week === run.weekly.week) {
    save.weekly.best = Math.max(save.weekly.best, r.score);
    if (!save.weekly.done && r.score >= run.weekly.target) {
      save.weekly.done = true; save.stats.weeklies++;
      save.crystals += WEEKLY_REWARD; save.chest += CHEST_GOAL;
      r.weeklyWon = true;
    }
  }
  save.history = [...save.history, { s: Math.round(r.score), m: run.mode, t: Math.round(r.time), d: run.day }].slice(-HISTORY);
  r.trend = trendUp(run.mode);
  r.tip = struggling(run.mode) ? TIP_KEYS[save.runs % TIP_KEYS.length] : null;
  r.chestFrom = save.chest;
  save.chest += Math.min(r.crystals, RUN_CHEST_MAX);
  save.runs++;
  save.crystals += r.crystals;
  if (!rush && !blitz && !journey) save.best.score = Math.max(prev, r.score);
  save.best.combo = Math.max(save.best.combo, r.maxCombo);
  save.best.time = Math.max(save.best.time, r.time);
  save.best.level = Math.max(save.best.level, r.level);
  save.best.bosses = Math.max(save.best.bosses, r.bossKills);
  const st = save.stats;
  st.near += r.near; st.sparks += r.sparks; st.gold += r.gold; st.smashed += r.smashed; st.bosses += r.bossKills;
  st.dashNear += r.dashNear; st.od += r.od; st.time += r.time; st.legend += r.legend;
  st.mutantBest = Math.max(st.mutantBest, r.mutators);
  st.powerups += r.powerups;
  st.revives += r.revived;
  st.bounties += r.bounties || 0;
  save.best.zone = Math.max(save.best.zone, r.zone);
  save.best.overtime = Math.max(save.best.overtime, r.overtime || 0);
  r.xp = Math.round(runXp(r) * (1 + ASCENT_BONUS * save.prestige)); // every ascent: more XP
  r.lv = addXp(save, r.xp);
  r.newAch = unlockAchievements(save);
  writeSave(save);
  screen = 'dying';
  show('pauseBtn', false);
  dying = 1.3;
}

// How a run ends is what is remembered of it (the peak-end rule), so even a weak run should end on something won.
// personalBests: what this run did better than ever before (looked at before save.best takes it in) – not in the
// first runs, where everything would be a best, and only for what the mode makes comparable.
function personalBests(r, mode) {
  if (save.runs < 3 || mode === 'journey' || mode === 'tutorial') return [];
  const b = save.best, long = !['rush', 'blitz'].includes(mode), out = [];
  if (r.maxCombo > b.combo && b.combo > 0) out.push(['combo', r.maxCombo]);
  if (long && r.time > b.time && b.time > 0) out.push(['time', fmtTime(r.time)]);
  if (long && r.level > b.level && b.level > 0) out.push(['level', r.level]);
  if (long && r.zone > b.zone && b.zone > 0) out.push(['zone', r.zone]);
  if (r.bossKills > b.bosses && b.bosses > 0) out.push(['bosses', r.bossKills]);
  return out;
}
// Getting better is the strongest reason to play on: the last five runs of this mode against the five before them
// (said at most every fifth run, so it stays news).
function trendUp(mode) {
  const h = save.history.filter((x) => x.m === mode);
  if (h.length < 10 || save.runs - (save.trendAt || 0) < 5) return 0;
  const avg = (a) => a.reduce((s, x) => s + x.s, 0) / a.length, now = avg(h.slice(-5)), before = avg(h.slice(-10, -5));
  const up = before > 0 ? Math.round((now / before - 1) * 100) : 0;
  if (up < 15) return 0;
  save.trendAt = save.runs;
  return up;
}
// Several very short runs in a row: the player is stuck, which turns into frustration. A tip then (one at a time,
// in turn) gives a way out instead of only another loss.
const TIP_KEYS = ['dash', 'near', 'od', 'still', 'shield', 'powers'];
function struggling(mode) {
  const h = save.history.filter((x) => x.m === mode).slice(-3);
  return mode !== 'blitz' && h.length === 3 && h.every((x) => x.t < 25);
}

// A mission done during the run: the reward is paid at once (if it is still today's mission).
function missionDone(m) {
  const list = todaysMissions(), mine = list[m.index];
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

function showOver() {
  setScreen('over');
  const r = run.result;
  show('oRecord', false);
  show('oNear', false);
  // what this run did better than ever, getting better, or a tip when stuck
  const highs = [...r.highs.map(([k, v]) => `${tr('bests.' + k)} ${v}`)];
  show('oHigh', highs.length > 0 || !!r.trend);
  $('oHigh').textContent = [highs.length ? `🏅 ${tr('bestNew')}: ${highs.join(' · ')}` : '', r.trend ? tr('trendUp', { n: r.trend }) : ''].filter(Boolean).join('\n');
  show('oTip', !!r.tip);
  if (r.tip) $('oTip').textContent = `💡 ${tr('tips.' + r.tip)}`;
  $('oCrystals').textContent = '';
  $('oWhy').textContent = '';
  show('oLevel', false);
  chest.row(Math.min(r.chestFrom, CHEST_GOAL), false);
  const dl = $('oStats');
  dl.textContent = '';
  const rows = [...(r.mode === 'rush' || r.mode === 'blitz' ? [['mode', tr(r.mode)]] : []), ['time', fmtTime(r.time)], ['level', r.level], ['maxCombo', r.maxCombo], ['nearMisses', r.near], ['smashed', r.smashed]];
  if (r.zone > 1) rows.push(['zone', `${r.zone} · ${tr('zones.' + zoneOf(r.zone - 1).id)}`]);
  if (r.bossKills) rows.push(['bossKills', r.bossKills]);
  if (r.bounties) rows.push(['bounties', r.bounties]);
  if (r.overtime) rows.push(['overtimeRow', `⏱ +${r.overtime}`]);
  // what got you, with a tip how to deal with it next time
  show('oKiller', !!r.killer);
  if (r.killer) {
    const lx = LEX_BY_ID[r.killer];
    $('oKillerName').textContent = lx ? tr('killedBy', { name: `${lx.icon} ${tr(`lex.${r.killer}.0`)}` }) : tr('killedEscape');
    $('oKillerTip').textContent = lx ? tr(`lex.${r.killer}.1`) : '';
  }
  if (r.bonus) rows.push(['bonus', `+${Math.round(r.bonus * 100)} %`]);
  for (const [k, v] of rows) dl.append(el('dt', null, tr(k)), el('dd', null, String(v)));
  const done = run.missionsDone;
  const ch = run.challenge;
  if (ch && r.score > ch.score) ch.beaten = true;
  $('oChal').textContent = !ch ? '' : ch.beaten ? tr('chalOverWon') : tr('chalOverLost', { n: fmt(ch.score - r.score) });
  if (run.weekly && !ch) $('oChal').textContent = r.weeklyWon ? tr('weeklyWon', { c: WEEKLY_REWARD }) : save.weekly.done ? '' : tr('weeklyMiss', { n: fmt(run.weekly.target - r.score) });
  drawCurve(r);
  journey.showStage(r);
  // the headline says the best thing about the run, not only that it is over
  if (!run.stage && !r.timeUp && (r.record || r.highs.length)) { $('oTitle').textContent = tr(r.record ? 'titleRecord' : 'titleStrong'); $('oTitle').classList.add('won'); }
  $('oAch').textContent = r.newAch.length ? `🏆 ${tr('achDone')}: ${r.newAch.map((a) => tr('ach.' + a.id + '.0')).join(', ')} (+${r.newAch.reduce((x, a) => x + a.reward, 0)} 💎)` : '';
  // a mission done, or one that nearly was (an open goal stays on the mind and brings the player back)
  const close = run.missions.filter((m) => !m.done).map((m) => ({ m, n: MISSION_BY_ID[m.id].stat(run) })).filter((x) => x.n >= x.m.target * 0.5).sort((a, b) => b.n / b.m.target - a.n / a.m.target)[0];
  $('oMissions').textContent = [done.length ? `✅ ${tr('missionsRun')}: ${done.length} (+${done.reduce((a, m) => a + m.reward, 0)} 💎)` : '',
    close ? `🎯 ${tr('missionClose', { n: fmt(Math.floor(close.n)), m: fmt(close.m.target) })} ${tr('missions.' + close.m.id, { n: fmt(close.m.target) })}` : ''].filter(Boolean).join('\n');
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
    if (screen !== 'over' || run?.result !== r) return; // already gone on to the next run
    const fx = run.fx;
    if (r.highs.length || r.trend) { audio.sfx.pick('epic'); vib([20, 30, 20]); }
    if (r.nearBy) { $('oNear').textContent = tr('nearRecord', { n: fmt(r.nearBy) }); show('oNear', true); audio.sfx.comboLost(); vib(30); }
    if (r.record) {
      show('oRecord', true);
      audio.sfx.record();
      vib([40, 40, 40, 40, 120]);
      const { W, H } = sz();
      const colors = ['255,61,139', '255,210,63', '125,249,255', '80,255,200'];
      for (let i = 0; i < 8; i++) setTimeout(() => burst(fx, W * (0.15 + Math.random() * 0.7), H * (0.15 + Math.random() * 0.4), colors[i % 4], 40, 420, 4), i * 120);
    }
    let c = 0;
    const iv = setInterval(() => {
      if (screen !== 'over' && screen !== 'chest' && screen !== 'share') { clearInterval(iv); return; } // a new run started
      c = Math.min(r.crystals, c + Math.max(1, Math.ceil(r.crystals / 20)));
      $('oCrystals').textContent = `+${c} 💎`;
      audio.sfx.coin(c);
      if (c >= r.crystals) { clearInterval(iv); $('oWhy').textContent = crystalWhy(r); chest.row(save.chest, true); setTimeout(() => levelBar(r), 300); }
    }, 45);
  };
  requestAnimationFrame(tick);
}

// Where the crystals of a run come from (game.js crystalParts): points, time, level, bosses, mutator bonus.
function crystalWhy(r) {
  const w = r.why;
  if (!w) return '';
  const parts = [['score', w.score], ['time', w.time], ['level', w.level], ['boss', w.boss]].filter(([, v]) => v > 0).map(([k, v]) => `${tr('why.' + k)} ${v}`);
  if (r.bonus) parts.push(`${tr('why.bonus')} +${Math.round(r.bonus * 100)} %`);
  if (r.prestige) parts.push(`${tr('why.ascent')} +${Math.round(r.prestige * ASCENT_BONUS * 100)} %`);
  return parts.join(' · ');
}

// After a run: the XP bar fills up, level by level, each level-up with its reward.
function levelBar(r) {
  if (screen !== 'over' || run?.result !== r) return;
  const box = $('oLevel'), bar = $('oLvBar'), rewards = [];
  show('oLevel', true);
  $('oXp').textContent = tr('xpGain', { n: fmt(r.xp) });
  $('oLvRewards').textContent = '';
  let lvl = r.lv.from.level, xp = r.lv.from.xp, left = r.xp, k = 0;
  const label = () => { const rk = rankOf(lvl); $('oRank').textContent = `${rk.icon} ${tr('ranks.' + rk.id)} · ${tr('plevel', { n: lvl })}`; };
  bar.style.transition = 'none'; bar.style.width = `${(xp / levelXp(lvl)) * 100}%`; label();
  const next = () => {
    if (screen !== 'over' || run?.result !== r || left <= 0) return;
    const need = levelXp(lvl) - xp, up = left >= need;
    void bar.offsetWidth;
    bar.style.transition = 'width 0.6s ease-out';
    bar.style.width = up ? '100%' : `${((xp + left) / levelXp(lvl)) * 100}%`;
    if (!up) { left = 0; return; }
    left -= need;
    setTimeout(() => {
      const rw = r.lv.ups[k++];
      lvl++; xp = 0;
      label();
      box.classList.remove('up'); void box.offsetWidth; box.classList.add('up');
      bar.style.transition = 'none'; bar.style.width = '0%';
      const parts = [`+${rw.crystals} 💎`];
      if (rw.chest) parts.push(tr('rewardChest'));
      if (rw.item) parts.push(tr('rewardItem', { name: tr(`${rw.item.type}s.${rw.item.id}`) }));
      rewards.push(parts.join(' · '));
      $('oLvRewards').textContent = rewards[rewards.length - 1];
      banner(tr('plevelUp', { n: lvl }), 'gold');
      audio.sfx.levelUp(); vib([30, 40, 30, 40, 80]);
      const rc = bar.getBoundingClientRect();
      burst(run.fx, rc.x + rc.width / 2, rc.y, '125,249,255', 40, 380, 4);
      if (rw.chest) chest.row(save.chest, true);
      setTimeout(next, 450);
    }, 650);
  };
  setTimeout(next, 100);
}

// ---------- the journey ----------
// ---------- the journey (src/ui/journey.js) ----------
$('nextBtn').onclick = () => { const n = nextStage(stage); if (n) startRun('journey', { stage: n }); };

// After a run: the score over time, against the record run (or today's best daily run) when there is one.
function drawCurve(r) {
  const other = run.ghost?.pace, me = r.pace;
  const on = me.length >= 4 && other?.length >= 2;
  show('oCurveBox', on);
  if (!on) return;
  $('oCurveRec').textContent = tr(run.mode === 'daily' ? 'curveDaily' : 'curveRecord');
  const cv = $('oCurve'), ctx = cv.getContext('2d'), W = cv.width, H = cv.height, pad = 8;
  const n = Math.max(me.length, other.length), top = Math.max(1, ...me, ...other);
  const X = (i) => pad + (i / (n - 1)) * (W - pad * 2), Y = (v) => H - pad - (v / top) * (H - pad * 2);
  ctx.clearRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 2;
  for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(pad, Y((top * k) / 4)); ctx.lineTo(W - pad, Y((top * k) / 4)); ctx.stroke(); }
  const path = (arr, color, w, dash) => {
    ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineJoin = 'round';
    ctx.beginPath(); arr.forEach((v, i) => ctx[i ? 'lineTo' : 'moveTo'](X(i), Y(v))); ctx.stroke();
  };
  path(other, 'rgba(125,249,255,0.8)', 4, [12, 10]);
  // this run, drawn on with a short animation
  const t0 = performance.now();
  const anim = (now) => {
    if (screen !== 'over' || run?.result !== r) return;
    const k = Math.min(1, (now - t0) / 900), m = Math.max(2, Math.ceil(me.length * k));
    path(me.slice(0, m), '#ff3d8b', 6, []);
    if (k < 1) requestAnimationFrame(anim);
    else { ctx.setLineDash([]); ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(X(me.length - 1), Y(me[me.length - 1]), 7, 0, Math.PI * 2); ctx.fill(); }
  };
  requestAnimationFrame(anim);
}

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

// ---------- the chest ----------
// ---------- the chest (src/ui/chest.js) ----------

$('achBtn').onclick = () => { audio.init(); audio.sfx.ui(); setScreen('ach'); };
$('achBack').onclick = () => { audio.sfx.ui(); setScreen('title'); };
$('calmBtn').onclick = () => { save.calm = !save.calm; writeSave(save); refreshTitle(); audio.sfx.ui(); };

// ---------- sharing ----------
// A friend's challenge link (?c=score&m=n|d&d=day). The address bar is cleaned so a reload starts normally.
let challenge = parseChallenge(location.search);
if (challenge) history.replaceState(null, '', location.pathname);
const chalDaily = () => challenge?.mode === 'daily' && challenge.day === dayKey(); // an old daily run is played as a normal run
const chalWeekly = () => challenge?.mode === 'weekly' && challenge.week === weekKey(); // so is last week's challenge
$('chalGo').onclick = () => startRun(chalDaily() ? 'daily' : chalWeekly() ? 'weekly' : ['rush', 'blitz'].includes(challenge.mode) ? challenge.mode : 'normal', { challenge });
$('chalNo').onclick = () => { challenge = null; audio.sfx.ui(); refreshTitle(); };

// ---------- the share screen (src/ui/sharing.js) ----------

// ---------- buttons ----------
// a brand-new player starts with the training
$('playBtn').onclick = () => startRun(save.tutorial ? 'normal' : 'tutorial');
$('dailyBtn').onclick = () => startRun('daily');
$('weeklyBtn').onclick = () => startRun('weekly');
$('rushBtn').onclick = () => {
  if (save.plevel >= RUSH_LEVEL) return startRun('rush');
  audio.init(); audio.sfx.ui(); vib(15);
  banner(tr('rushLocked', { n: RUSH_LEVEL }), '');
};
$('blitzBtn').onclick = () => startRun('blitz');
$('againBtn').onclick = () => startRun(mode, { challenge: run?.challenge && !run.challenge.beaten ? run.challenge : null });
$('shopBtn').onclick = () => { audio.init(); audio.sfx.ui(); setScreen('shop'); };
$('shopBack').onclick = () => { audio.sfx.ui(); setScreen('title'); };
$('menuBtn').onclick = () => { audio.sfx.ui(); setScreen(run?.mode === 'journey' ? 'journey' : 'title'); };
$('quitBtn').onclick = () => { audio.sfx.ui(); run = null; setScreen('title'); };
$('resumeBtn').onclick = togglePause;
$('pauseBtn').onclick = togglePause;
$('sndBtn').onclick = () => { save.sound = !save.sound; audio.init(); audio.set({ sound: save.sound }); writeSave(save); refreshTitle(); audio.sfx.ui(); };
$('musBtn').onclick = () => { save.music = !save.music; audio.init(); audio.set({ music: save.music }); writeSave(save); refreshTitle(); };
$('vibBtn').onclick = () => { save.vibrate = !save.vibrate; writeSave(save); refreshTitle(); vib(40); };

// ---------- input ----------
// Touch: relative drag anywhere (the finger never covers the player); double-tap or a second finger = dash.
// Mouse: the player follows the pointer, a click dashes. Keys: arrows/WASD, space = dash, P/Esc = pause.
const PICK_MODES = ['calm', 'now', 'auto'];
$('picksBtn').onclick = () => {
  save.picks = PICK_MODES[(PICK_MODES.indexOf(save.picks) + 1) % PICK_MODES.length];
  writeSave(save); refreshTitle(); audio.sfx.ui();
};
$('sensBtn').onclick = () => {
  const i = SENS_LEVELS.findIndex((x) => x.v === save.sens);
  save.sens = SENS_LEVELS[(i + 1) % SENS_LEVELS.length].v;
  writeSave(save); refreshTitle(); audio.sfx.ui();
};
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
  const btn = { shop: 'shopBack', ach: 'achBack', journey: 'jBack', share: 'shareBack', chest: 'chestBack', over: 'menuBtn' }[screen]; // paused stays paused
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
      case 'bossDown': run.breakNow = save.picks === 'calm'; slowMo(1, 0.15); audio.sfx.bossDown(); vib([60, 40, 60, 40, 60, 40, 250]); banner(tr('bossDown'), 'gold'); break;
      case 'bossGone': audio.sfx.comboLost(); banner(tr(run.mode === 'rush' ? 'bossGoneRush' : 'bossGone'), run.mode === 'rush' ? 'red' : ''); break;
      case 'bossPerk': audio.sfx.levelUp(); break;
      case 'star': audio.sfx.pick(e.n === 3 ? 'legendary' : 'epic'); vib([20, 30, 20, 30, 60]); banner(e.n < 3 ? `${starStr(e.n)} · ${goalText(run.stage, e.n)}` : starStr(3), 'gold'); break;
      case 'win': audio.sfx.record(); vib([40, 40, 40, 40, 160]); setTimeout(() => banner(tr('stageWon'), 'gold'), 500); break;
      case 'revive': slowMo(0.9, 0.25); audio.sfx.bossDown(); vib([60, 40, 60, 40, 200]); banner(tr('revive'), 'gold'); break;
      case 'mission': missionDone(e.mission); break;
      case 'overtime': audio.sfx.timeUp(); vib([80, 60, 80, 60, 200]); banner(tr('overtime'), 'red'); break;
      case 'zone': run.breakNow = save.picks === 'calm'; audio.sfx.zone(); vib([50, 40, 50, 40, 150]); banner(tr('zoneIn', { n: e.zone + 1, name: tr('zones.' + e.id) }), 'cyan'); break;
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
function endTutorial(finished) {
  const first = !save.tutorial;
  save.tutorial = true;
  if (finished && first) save.crystals += 50;
  writeSave(save);
  show('coach', false);
  mode = 'normal';
  if (finished) {
    audio.sfx.record(); vib([40, 40, 40, 40, 120]);
    banner(tr(first ? 'tutDoneFirst' : 'tutDone'), 'gold');
    const p = run.player;
    burst(run.fx, p.x, p.y, '255,210,63', 60, 420, 4); burst(run.fx, p.x, p.y, '255,61,139', 40, 300, 3);
    setTimeout(() => { if (run?.mode === 'tutorial') { run = null; tut = null; setScreen('title'); } }, 1600);
  } else { run = null; tut = null; setScreen('title'); }
}
$('coachSkip').onclick = () => { audio.sfx.ui(); endTutorial(false); };
$('tutBtn').onclick = () => startRun('tutorial');
$('langBtn').onclick = () => { save.lang = lang === 'de' ? 'en' : 'de'; writeSave(save); location.reload(); };

// ---------- frame loop ----------
let last = performance.now();
function frame(now) {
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
    if (dying <= 0) showOver();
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
  requestAnimationFrame(frame);
}

// Players from before player levels: XP for their past runs, once.
if (save.xpBacklog > 0) {
  addXp(save, save.xpBacklog);
  save.xpBacklog = 0;
  unlockAchievements(save);
  writeSave(save);
  setTimeout(() => banner(tr('xpWelcome'), 'gold'), 800);
}

setScreen('title');
requestAnimationFrame(frame);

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
