// Wires everything together: screens, input, the frame loop, game events → sound/vibration/banners,
// saving, daily missions, the daily reward, the shop (upgrades + skins) and installing as an app.
import { createRun, step, rollChoices, pickPerk, reroll, dash, addSpark } from './game.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { loadSave, writeSave, HISTORY } from './save.js';
import { META, metaCost, canBuyMeta, buyMeta } from './content/meta.js';
import { PERK_BY_ID } from './content/perks.js';
import { LEXICON, LEX_BY_ID, lexOf, NO_HINT } from './content/lexicon.js';
import { dailyMissions, swapMission } from './content/missions.js';
import { SKINS, SKIN_BY_ID } from './content/skins.js';
import { MUTATORS, UNLOCK_RUNS, mutatorBonus } from './content/mutators.js';
import { ACHIEVEMENTS, unlockAchievements } from './content/achievements.js';
import { TRAILS } from './content/trails.js';
import { DEATHS, DEATH_BY_ID } from './content/deaths.js';
import { weekKey, weeklyChallenge, WEEK, WEEKLY_REWARD } from './content/weekly.js';
import { CHEST_GOAL, RUN_CHEST_MAX, chestsReady, openChest } from './content/chest.js';
import { zoneOf } from './content/zones.js';
import { rankOf, levelXp, runXp, addXp, RUSH_LEVEL } from './content/ranks.js';
import { PERKS } from './content/perks.js';
import { challengeLink, parseChallenge, drawCard } from './share.js';
import { qrMatrix, drawQR } from './qr.js';
import { makeTr } from './i18n.js';
import { fmt, fmtTime, dayKey, daySeed, prevDay } from './util.js';
import { burst, text as fxText } from './fx.js';
import { STREAK, streakDay, giftFor } from './content/streak.js';
import { CHAPTERS, STAGES, STAGE_BY_ID, METRIC_ICON, MAX_STARS, totalStars, chapterOpen, stageOpen, nextStage, recordStage, metricOf } from './content/journey.js';
import { TUTORIAL, createTutorial, tutorialStep, tutorialProgress } from './content/tutorial.js';

// the language: chosen in the game (save.lang) or the phone's
const save = loadSave();
const lang = save.lang || ((navigator.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en');
const tr = makeTr(lang);
document.documentElement.lang = lang;
const $ = (id) => document.getElementById(id);
// touch control: how far the figure moves for a finger movement (a choice on the title screen)
const SENS_LEVELS = [{ id: 'slow', v: 1 }, { id: 'normal', v: 1.35 }, { id: 'fast', v: 1.8 }];
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const show = (id, on) => $(id).classList.toggle('hidden', !on);
document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = tr(e.dataset.t); });

const audio = createAudio();
audio.set({ sound: save.sound, music: save.music });
const vib = (pattern) => { if (save.vibrate) try { navigator.vibrate?.(pattern); } catch {} };

const renderer = createRenderer($('c'), tr, $('sa'));
renderer.resize();
const sz = () => renderer.size();

let screen = 'title', run = null, demo = createRun({ ...sz(), demo: true });
let dying = 0, choices = [], warnAt = 0, time = 0, mode = 'normal', shopTab = 'up';
const keys = { x: 0, y: 0 };
let slowIn = 0; // seconds of the soft start after a pause (resume)
let pickTxt = ''; // the ⚡ button's text as shown (pickTime)
let bannerT, backArmed = false, tryOn = { skin: null, trail: null }; // tryOn: looks tried in the shop preview; // the banner's timer; our own history entry for the back button (armBack)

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
function nextStreak() { return save.streak.last === prevDay(dayKey()) ? save.streak.n + 1 : 1; }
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
  if (name !== 'shop') tryOn = { skin: null, trail: null }; // trying on ends with the shop
  if (name === 'shop') renderShop();
  if (name === 'ach') renderAchievements();
  if (name === 'journey') renderJourney();
  // a banner of the run ("Mission done!", "Nice!") must not stay over a card or menu
  if (name !== 'play') { clearTimeout(bannerT); $('banner').className = ''; }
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
  const goal = save.runs > 0 ? nextGoal() : null;
  show('tGoal', !!goal);
  if (goal) {
    const ready = save.crystals >= goal.cost;
    $('tGoal').textContent = ready ? tr('goalBuy', { name: goal.name }) : tr('goalSave', { n: fmt(goal.cost - save.crystals), name: goal.name });
    $('tGoal').classList.toggle('ready', ready);
    $('tGoal').onclick = () => { audio.init(); audio.sfx.ui(); shopTab = goal.tab; setScreen('shop'); };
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
  $('tChestBtn').textContent = chestLabel();
  // a challenge from a friend's link
  show('challenge', !!challenge && !challenge.beaten);
  if (challenge) $('chalText').textContent = tr(chalDaily() ? 'chalTextDaily' : chalWeekly() ? 'chalTextWeekly' : challenge.mode === 'rush' ? 'chalTextRush' : challenge.mode === 'blitz' ? 'chalTextBlitz' : 'chalText', { n: fmt(challenge.score) });
  show('howto', save.runs < 3);
  $('tAch').textContent = `${save.ach.length}/${ACHIEVEMENTS.length}`;
  const rk = rankOf(save.plevel);
  $('tRankTxt').textContent = `${rk.icon} ${tr('ranks.' + rk.id)} · ${tr('plevel', { n: save.plevel })}`;
  $('tRankBar').style.width = `${(save.pxp / levelXp(save.plevel)) * 100}%`;
  renderMutators();
  show('installBtn', !standalone() && (installEvent || isIOS));
  // daily reward
  show('gift', giftReady());
  if (giftReady()) {
    const n = nextStreak();
    $('giftText').textContent = tr('gift', { n });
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

// Mutator chips on the title screen: tap to switch on/off; the description of the last tapped one is shown.
function renderMutators(descId) {
  const box = $('mutChips');
  box.textContent = '';
  const unlocked = save.runs >= UNLOCK_RUNS;
  $('mutBonus').textContent = unlocked && save.mutators.length ? tr('mutBonus', { n: Math.round(mutatorBonus(save.mutators) * 100) }) : '';
  if (!unlocked) { $('mutDesc').textContent = tr('mutLocked', { n: UNLOCK_RUNS }); return; }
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

// The weekly challenge card on the title screen (after the first few runs, like the mutators).
function renderWeekly() {
  const wk = weeklyChallenge(weekKey());
  if (save.weekly.week !== wk.week) { save.weekly = { week: wk.week, best: 0, done: false }; writeSave(save); }
  show('weekly', save.runs >= UNLOCK_RUNS);
  const now = new Date(), days = 7 - ((now.getUTCDay() + 6) % 7); // days left until Monday (UTC)
  $('wLeft').textContent = tr(days === 1 ? 'weeklyLast' : 'weeklyLeft', { n: days });
  const box = $('wMuts');
  box.textContent = '';
  for (const id of wk.mutators) { const mu = MUTATORS.find((x) => x.id === id); box.append(el('span', 'chip', `${mu.icon} ${tr(`mutators.${id}.0`)}`)); }
  $('wGoal').textContent = save.weekly.done ? tr('weeklyDone')
    : `${tr('weeklyGoal', { n: fmt(wk.target), c: WEEKLY_REWARD })}${save.weekly.best ? ' · ' + tr('weeklyBest', { n: fmt(save.weekly.best) }) : ''}`;
  $('weekly').classList.toggle('done', save.weekly.done);
}

function banner(txt, tone = '') {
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
  audio.init();
  audio.sfx.ui();
  mode = m;
  const day = dayKey();
  const missions = todaysMissions().map((x, i) => ({ ...x, index: i })).filter((x) => !x.done);
  const wk = m === 'weekly' ? weeklyChallenge(weekKey()) : null, sg = m === 'journey' ? stage : null;
  const mutators = wk ? wk.mutators : sg ? sg.mutators || [] : m !== 'normal' || save.runs < UNLOCK_RUNS ? [] : save.mutators;
  const seed = m === 'daily' ? daySeed(day) : wk ? wk.seed : sg ? sg.seed : (Date.now() ^ (Math.random() * 1e9)) >>> 0;
  run = createRun({ ...sz(), mode: m, meta: save.meta, missions, mutators, seed, stage: sg });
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
// Back into the run after a pause or the power cards: the world starts slow and speeds up within a moment, so the
// finger can find its place again before anything is close.
const SLOW_IN = 0.8;
function resume() { setScreen('play'); slowIn = SLOW_IN; }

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
  else { run.choosing = false; resume(); }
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
// the ⚡ button waits until the player taps it or a natural break comes (a new zone, a boss beaten); 'auto' – a power
// is taken by itself and named on the field. The start power and boss rush rewards always open at once.
function pickTime() {
  const waiting = run.pendingLevels > 0 && !run.over;
  if (!waiting) run.breakNow = false; // a break with nothing to choose does not count for later
  if (waiting && (!run.deferPicks || run.startPicks > 0 || run.bossPerks > 0 || run.breakNow)) { run.breakNow = false; show('pickBtn', false); openLevelUp(); return; }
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
  r.xp = runXp(r);
  r.lv = addXp(save, r.xp);
  r.newAch = unlockAchievements(save);
  writeSave(save);
  screen = 'dying';
  show('pauseBtn', false);
  dying = 1.3;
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
  $('oCrystals').textContent = '';
  $('oWhy').textContent = '';
  show('oLevel', false);
  chestRow(Math.min(r.chestFrom, CHEST_GOAL), false);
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
  showStage(r);
  $('oAch').textContent = r.newAch.length ? `🏆 ${tr('achDone')}: ${r.newAch.map((a) => tr('ach.' + a.id + '.0')).join(', ')} (+${r.newAch.reduce((x, a) => x + a.reward, 0)} 💎)` : '';
  $('oMissions').textContent = done.length ? `✅ ${tr('missionsRun')}: ${done.length} (+${done.reduce((a, m) => a + m.reward, 0)} 💎)` : '';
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
    let c = 0;
    const iv = setInterval(() => {
      c = Math.min(r.crystals, c + Math.max(1, Math.ceil(r.crystals / 20)));
      $('oCrystals').textContent = `+${c} 💎`;
      audio.sfx.coin(c);
      if (c >= r.crystals) { clearInterval(iv); $('oWhy').textContent = crystalWhy(r); chestRow(save.chest, true); setTimeout(() => levelBar(r), 300); }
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
      if (rw.chest) chestRow(save.chest, true);
      setTimeout(next, 450);
    }, 650);
  };
  setTimeout(next, 100);
}

// ---------- the journey ----------
const goalText = (sg, i) => `${METRIC_ICON[sg.metric]} ${tr('goals.' + sg.metric, { n: fmt(sg.goals[i]) })}`;
const starStr = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
let jChapter = 0;
function renderJourney() {
  $('jStars').textContent = `★ ${totalStars(save)}/${MAX_STARS}`;
  const tabs = $('jTabs');
  tabs.textContent = '';
  CHAPTERS.forEach((c, ci) => {
    // only the chosen chapter shows its name, so all chapters fit in one row on a phone
    const b = el('button', ci === jChapter ? 'on' : null, `${chapterOpen(save, ci) ? '' : '🔒'}${ci + 1}${ci === jChapter ? '. ' + tr('chapters.' + c.id) : ''}`);
    b.onclick = () => { jChapter = ci; audio.sfx.ui(); renderJourney(); };
    tabs.append(b);
  });
  const open = chapterOpen(save, jChapter);
  $('jChapter').textContent = open ? tr('chapterHint') : tr('chapterLocked', { n: CHAPTERS[jChapter].need });
  const grid = $('jGrid');
  grid.textContent = '';
  for (const sg of STAGES.filter((x) => x.chapter === jChapter)) {
    const ok = stageOpen(save, sg), n = save.journey.stars[sg.id] || 0;
    const b = el('button', `jtile${ok ? '' : ' locked'}${n === 3 ? ' full' : ''}${sg.bossAt != null ? ' boss' : ''}`);
    b.append(el('b', null, ok ? sg.id : '🔒'), el('span', 'goal', `${METRIC_ICON[sg.metric]} ${fmt(sg.goals[0])}`), el('span', 'st', starStr(n)));
    // mutators and the powers the stage gives from the start, as small icons
    const icons = [...(sg.limit ? ['⏳'] : []), ...(sg.mutators || []).map((id) => MUTATORS.find((x) => x.id === id).icon), ...(sg.perks || []).map((id) => PERK_BY_ID[id].icon)];
    if (icons.length) b.append(el('span', 'mut', icons.join('')));
    b.disabled = !ok;
    b.onclick = () => startRun('journey', { stage: sg });
    grid.append(b);
  }
}
$('journeyBtn').onclick = () => { audio.init(); audio.sfx.ui(); const s = STAGES.find((x) => stageOpen(save, x) && !(save.journey.stars[x.id] > 0)); if (s) jChapter = s.chapter; setScreen('journey'); };
$('jBack').onclick = () => { audio.sfx.ui(); setScreen('title'); };
$('nextBtn').onclick = () => { const n = nextStage(stage); if (n) startRun('journey', { stage: n }); };

// the over screen of a stage: stars (new ones glow), what they paid, and the way on
function showStage(r) {
  const sg = run.stage;
  $('oTitle').textContent = tr(r.won ? 'wonTitle' : r.timeUp ? 'timeUpTitle' : 'gameOver');
  $('oTitle').classList.toggle('won', !!r.won);
  show('oStage', !!sg);
  const nx = sg && nextStage(sg);
  show('nextBtn', !!(nx && stageOpen(save, nx)));
  if (!sg) return;
  const row = $('oStarRow');
  row.textContent = '';
  for (let i = 0; i < 3; i++) {
    const s = el('span', i < r.stars ? 'on' : null, i < r.stars ? '★' : '☆');
    if (i < r.stars) s.style.animationDelay = `${0.3 + i * 0.25}s`;
    row.append(s);
    if (i < r.stars) setTimeout(() => { if (screen === 'over') { audio.sfx.pick(i === 2 ? 'legendary' : 'rare'); vib(25); } }, 300 + i * 250);
  }
  const st = r.stage, parts = [`${tr('stageN', { n: sg.id })} · ${goalText(sg, Math.min(2, r.stars))}`];
  if (r.won) parts.unshift(tr('stageWon'));
  if (st.fresh) parts.push(tr('starsNew', { n: st.fresh, c: st.crystals }));
  if (st.chest) parts.push(tr('chapterChest'));
  $('oStageTxt').textContent = parts.join(' · ');
}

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
const chestLabel = () => (chestsReady(save) > 1 ? tr('chestOpenN', { n: chestsReady(save) }) : tr('chestOpen'));
function chestRow(value, fill) {
  const k = Math.min(1, value / CHEST_GOAL);
  $('oChestBar').style.width = `${k * 100}%`;
  $('oChestTxt').textContent = `🎁 ${tr(k >= 1 ? 'chest' : 'chestMore')} · ${Math.min(value, CHEST_GOAL)}/${CHEST_GOAL} 💎`;
  show('oChestBtn', fill && save.chest >= CHEST_GOAL);
  $('oChestBtn').textContent = chestLabel();
  if (fill && save.chest >= CHEST_GOAL) setTimeout(() => audio.sfx.levelUp(), 500);
}
let chestTaps = 0, chestFrom = 'title';
function startChest(from) {
  audio.init(); audio.sfx.ui();
  chestFrom = from; chestTaps = 0;
  setScreen('chest');
  const box = $('chestBox');
  box.className = 'chestbox'; box.textContent = '🎁'; box.disabled = false;
  $('chestText').textContent = tr('chestTap');
  show('chestBack', false); show('chestNext', false);
}
$('chestBox').onclick = () => {
  const box = $('chestBox'), rc = box.getBoundingClientRect(), cx = rc.x + rc.width / 2, cy = rc.y + rc.height / 2;
  const fxRun = run || demo;
  chestTaps++;
  box.className = 'chestbox'; void box.offsetWidth;
  if (chestTaps < 3) {
    box.className = 'chestbox shake';
    audio.sfx.tick(chestTaps * 8); vib(20 * chestTaps);
    burst(fxRun.fx, cx, cy, '255,210,63', 10 * chestTaps, 200, 3);
    return;
  }
  box.disabled = true;
  const rw = openChest(save);
  writeSave(save);
  box.className = 'chestbox open';
  vib([40, 30, 40, 30, 200]);
  const colors = ['255,210,63', '255,61,139', '125,249,255', '80,255,200'];
  for (let i = 0; i < 6; i++) setTimeout(() => burst(fxRun.fx, cx + (Math.random() - 0.5) * 120, cy + (Math.random() - 0.5) * 80, colors[i % 4], 40, 420, 4), i * 90);
  if (rw.type === 'crystals') {
    box.textContent = '💎';
    $('chestText').textContent = `${rw.jackpot ? tr('chestJackpot') + ' ' : ''}+${rw.n} 💎`;
    audio.sfx.pick(rw.jackpot ? 'legendary' : 'epic');
  } else {
    save[rw.type] = rw.id; // wear the new look at once (save.skin / trail / death)
    writeSave(save);
    box.textContent = rw.type === 'skin' ? '🌟' : rw.type === 'trail' ? TRAILS.find((t) => t.id === rw.id).icon : DEATH_BY_ID[rw.id].icon;
    $('chestText').textContent = tr('chestNew', { name: tr(`${rw.type}s.${rw.id}`) });
    audio.sfx.pick('legendary');
  }
  checkAchievements();
  setTimeout(() => {
    show('chestBack', true);
    // more full chests waiting: open the next one right here
    const left = chestsReady(save);
    show('chestNext', left > 0);
    if (left > 0) $('chestNext').textContent = tr('chestNext', { n: left });
  }, 600);
};
$('chestNext').onclick = () => startChest(chestFrom);
$('chestBack').onclick = () => {
  audio.sfx.ui();
  if (chestFrom === 'over' && run?.result) { setScreen('over'); chestRow(save.chest, true); $('oCrystals').textContent = `💎 ${fmt(save.crystals)}`; }
  else setScreen('title');
};
$('oChestBtn').onclick = () => startChest('over');
$('tChestBtn').onclick = () => startChest('title');

// ---------- shop: permanent upgrades and skins ----------
function shopRow(icon, title, lines, btnText, { disabled = false, on = false, onClick, onTry, tried = false } = {}) {
  const row = el('div', 'mrow' + (tried ? ' tried' : '')), t = el('div', 't');
  // looks: tapping the row (not the button) tries it on in the preview
  if (onTry) row.onclick = (e) => { if (!e.target.closest('button')) { audio.sfx.ui(); onTry(); } };
  t.append(el('b', null, title), ...lines.map((l) => el('small', null, l)));
  const b = el('button', on ? 'on' : null, btnText);
  b.disabled = disabled;
  b.onclick = onClick;
  row.append(icon, t, b);
  return row;
}

function renderShop() {
  $('sCrystals').textContent = `💎 ${fmt(save.crystals)}`;
  $('tabUp').classList.toggle('on', shopTab === 'up');
  $('tabStyle').classList.toggle('on', shopTab === 'style');
  show('stylePreview', shopTab === 'style');
  show('pvLabel', shopTab === 'style');
  const tried = [tryOn.skin && tr('skins.' + tryOn.skin), tryOn.trail && tr('trails.' + tryOn.trail)].filter(Boolean);
  $('pvLabel').textContent = tried.length ? tr('tryOn', { name: tried.join(' + ') }) : tr('tryHint');
  const list = $('metaList');
  list.textContent = '';
  const bought = () => { writeSave(save); audio.sfx.pick('rare'); vib(25); renderShop(); };
  if (shopTab === 'up') {
    for (const u of META) {
      const l = save.meta[u.id] || 0, maxed = l >= u.max;
      list.append(shopRow(el('div', 'icon', u.icon), tr(`meta.${u.id}.0`), [tr(`meta.${u.id}.1`), tr('owned', { n: l, m: u.max })],
        maxed ? tr('maxed') : `${fmt(metaCost(u.id, l))} 💎`,
        { disabled: maxed || !canBuyMeta(save, u.id), onClick: () => { if (buyMeta(save, u.id)) bought(); } }));
    }
    return;
  }
  list.append(el('h3', null, tr('skinsHead')));
  for (const s of SKINS) {
    const owned = save.skins.includes(s.id), active = save.skin === s.id;
    const sw = el('div', 'swatch' + (s.rainbow ? ' rainbow' : ''));
    sw.style.setProperty('--c', `rgb(${s.glow})`);
    list.append(shopRow(sw, tr('skins.' + s.id), [], active ? tr('active') : owned ? tr('select') : price(s), {
      on: active,
      disabled: active || (!owned && (s.cost == null || save.crystals < s.cost)),
      tried: tryOn.skin === s.id,
      onTry: () => { tryOn.skin = active ? null : s.id; renderShop(); },
      onClick: () => {
        if (!owned) { if (s.cost == null || save.crystals < s.cost) return; save.crystals -= s.cost; save.skins.push(s.id); }
        save.skin = s.id; tryOn.skin = null;
        bought();
        checkAchievements();
      },
    }));
  }
  renderTrails(list, bought);
  renderDeaths(list, bought);
}
// Death effects: choosing one plays it in the background as a preview.
function renderDeaths(list, bought) {
  list.append(el('h3', null, tr('deathsHead')));
  for (const d of DEATHS) {
    const owned = save.deaths.includes(d.id), active = save.death === d.id;
    const row = shopRow(el('div', 'icon', d.icon), tr('deaths.' + d.id), [], active ? tr('active') : owned ? tr('select') : price(d), {
      on: active,
      disabled: active || (!owned && (d.cost == null || save.crystals < d.cost)),
      onTry: () => { const { W, H } = sz(); d.play(demo.fx, W / 2, H * 0.3, (SKIN_BY_ID[tryOn.skin || save.skin] || SKINS[0]).glow); },
      onClick: () => {
        if (!owned) { if (d.cost == null || save.crystals < d.cost) return; save.crystals -= d.cost; save.deaths.push(d.id); }
        save.death = d.id;
        const { W, H } = sz();
        d.play(demo.fx, W / 2, H * 0.3, (SKIN_BY_ID[save.skin] || SKINS[0]).glow);
        bought();
        checkAchievements();
      },
    });
    list.append(row);
  }
}
// a price in crystals, or the player level that unlocks it
const price = (x) => (x.cost == null ? tr('lockedLevel', { n: x.level }) : `${fmt(x.cost)} 💎`);
function renderTrails(list, bought) {
  list.append(el('h3', null, tr('trailsHead')));
  for (const t of TRAILS) {
    const owned = save.trails.includes(t.id), active = save.trail === t.id;
    list.append(shopRow(el('div', 'icon', t.icon), tr('trails.' + t.id), [], active ? tr('active') : owned ? tr('select') : price(t), {
      on: active,
      disabled: active || (!owned && (t.cost == null || save.crystals < t.cost)),
      tried: tryOn.trail === t.id,
      onTry: () => { tryOn.trail = active ? null : t.id; renderShop(); },
      onClick: () => {
        if (!owned) { if (t.cost == null || save.crystals < t.cost) return; save.crystals -= t.cost; save.trails.push(t.id); }
        save.trail = t.id; tryOn.trail = null;
        bought();
        checkAchievements();
      },
    }));
  }
}
$('tabUp').onclick = () => { shopTab = 'up'; audio.sfx.ui(); renderShop(); };
$('tabStyle').onclick = () => { shopTab = 'style'; audio.sfx.ui(); renderShop(); };

// ---------- achievements and statistics ----------
function renderAchievements() {
  $('achCount').textContent = `🏆 ${save.ach.length}/${ACHIEVEMENTS.length}`;
  const list = $('achList');
  list.textContent = '';
  // unlocked first, then by how close they are
  const items = ACHIEVEMENTS.map((a) => ({ a, done: save.ach.includes(a.id), k: Math.min(1, a.stat(save) / a.goal) }))
    .sort((x, y) => (y.done - x.done) || (y.k - x.k));
  for (const { a, done, k } of items) {
    const row = el('div', 'arow' + (done ? ' done' : '')), t = el('div');
    t.append(el('b', null, tr(`ach.${a.id}.0`)), el('small', null, tr(`ach.${a.id}.1`, { n: a.goal.toLocaleString(lang) })));
    if (!done) { const bar = el('div', 'bar'), i = el('i'); i.style.width = `${k * 100}%`; bar.append(i); t.append(bar); }
    row.append(el('div', 'icon', a.icon), t, el('span', 'rw', done ? '✅' : `+${a.reward} 💎`));
    list.append(row);
  }
  // the codex: every power, discovered or not; legendary ones show the two powers they need
  const seen = new Set(save.seen), grid = $('codexGrid');
  grid.textContent = '';
  $('codexCount').textContent = tr('codexCount', { n: PERKS.filter((p) => seen.has(p.id)).length, m: PERKS.length });
  for (const p of PERKS) {
    const known = seen.has(p.id);
    const t = el('div', `ctile ${p.rarity}${known ? '' : ' unseen'}`);
    const icon = known ? p.icon : p.needs ? p.needs.map((id) => PERKS.find((x) => x.id === id).icon).join('+') : '❔';
    t.append(el('span', known || !p.needs ? 'i' : 'i pair', icon), el('span', null, known ? tr(`perks.${p.id}.0`) : '???'));
    t.onclick = () => { $('codexDesc').textContent = known ? `${p.icon} ${tr(`perks.${p.id}.0`)}: ${tr(`perks.${p.id}.1`)}` : tr('codexHint'); audio.sfx.ui(); };
    grid.append(t);
  }
  // the encounters: hazards, bosses and power-ups met so far
  const lg = $('lexGrid');
  lg.textContent = '';
  $('lexCount').textContent = tr('lexCount', { n: LEXICON.filter((x) => met.has(x.id)).length, m: LEXICON.length });
  for (const x of LEXICON) {
    const known = met.has(x.id), t = el('div', `ctile ${x.kind}${known ? '' : ' unseen'}`);
    t.append(el('span', 'i', known ? x.icon : '❔'), el('span', null, known ? tr(`lex.${x.id}.0`) : '???'));
    t.onclick = () => { $('lexDesc').textContent = known ? `${x.icon} ${tr(`lex.${x.id}.0`)}: ${tr(`lex.${x.id}.1`)}` : tr('lexHint'); audio.sfx.ui(); };
    lg.append(t);
  }
  drawHistory();
  const dl = $('statList');
  dl.textContent = '';
  const st = save.stats;
  for (const [k, v] of [['runs', save.runs], ['time', fmtTime(st.time)], ['near', st.near], ['sparks', st.sparks], ['gold', st.gold],
    ['smashed', st.smashed], ['bosses', st.bosses], ['dashNear', st.dashNear], ['od', st.od], ['missions', st.missions], ['legend', st.legend], ['powerups', st.powerups], ['zone', save.best.zone], ['plevel', save.plevel], ['rush', save.best.rushBosses], ['weeklies', st.weeklies], ['stars', totalStars(save)], ['bounties', st.bounties]]) {
    dl.append(el('dt', null, tr('stats.' + k)), el('dd', null, typeof v === 'number' ? fmt(v) : v));
  }
}
$('achBtn').onclick = () => { audio.init(); audio.sfx.ui(); setScreen('ach'); };
$('achBack').onclick = () => { audio.sfx.ui(); setScreen('title'); };
$('calmBtn').onclick = () => { save.calm = !save.calm; writeSave(save); refreshTitle(); audio.sfx.ui(); };

// ---------- sharing ----------
// A friend's challenge link (?c=score&m=n|d&d=day). The address bar is cleaned so a reload starts normally.
let challenge = parseChallenge(location.search);
if (challenge) history.replaceState(null, '', location.pathname);
const BASE = location.origin + location.pathname;
const chalDaily = () => challenge?.mode === 'daily' && challenge.day === dayKey(); // an old daily run is played as a normal run
const chalWeekly = () => challenge?.mode === 'weekly' && challenge.week === weekKey(); // so is last week's challenge
$('chalGo').onclick = () => startRun(chalDaily() ? 'daily' : chalWeekly() ? 'weekly' : ['rush', 'blitz'].includes(challenge.mode) ? challenge.mode : 'normal', { challenge });
$('chalNo').onclick = () => { challenge = null; audio.sfx.ui(); refreshTitle(); };

// What is shared: after a run its score (and for the daily run the same world), else the record, else just the game.
let shareData = null;
function openShare(from) {
  audio.init(); audio.sfx.ui();
  const r = from === 'over' && run?.result ? run.result : null, best = save.best.score;
  const link = r ? challengeLink(BASE, { score: r.score, mode: run.mode, day: run.day, week: run.weekly?.week }) : challengeLink(BASE, { score: best });
  const text = r ? tr(run.mode === 'daily' ? 'shareTextDaily' : run.mode === 'rush' ? 'shareTextRush' : run.mode === 'blitz' ? 'shareTextBlitz' : run.mode === 'weekly' ? 'shareTextWeekly' : 'shareTextRun', { n: fmt(r.score), b: r.bossKills }) : best ? tr('shareTextBest', { n: fmt(best) }) : tr('shareText');
  shareData = { from, r, link, text, card: null };
  setScreen('share');
  $('shareSub').textContent = r ? tr('shareSubRun', { n: fmt(r.score) }) : tr('shareSubGame');
  $('shareLink').textContent = link;
  const cv = $('qrCanvas'), q = qrMatrix(link), px = Math.ceil((q.size + 8) * 4);
  cv.width = cv.height = px;
  drawQR(cv.getContext('2d'), q, 0, 0, px);
  show('shareNative', !!navigator.share);
}
// The picture is drawn when first needed.
function card() {
  if (!shareData.card) {
    const r = shareData.r;
    shareData.card = drawCard(document.createElement('canvas'), { r, best: save.best.score, link: shareData.link, tr, zoneName: r ? tr('zones.' + zoneOf(r.zone - 1).id) : '' });
  }
  return shareData.card;
}
const cardFile = () => new Promise((ok) => card().toBlob((b) => ok(new File([b], 'dopamin.png', { type: 'image/png' })), 'image/png'));
function shared() {
  save.stats.shares++;
  writeSave(save);
  checkAchievements();
}
$('shareNative').onclick = async () => {
  const { text, link } = shareData;
  try {
    const file = await cardFile();
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'DOPAMIN', text: `${text} ${link}` });
    else await navigator.share({ title: 'DOPAMIN', text, url: link });
    shared();
  } catch { /* closed without sharing */ }
};
$('shareCopy').onclick = async () => {
  const s = `${shareData.text} ${shareData.link}`;
  try { await navigator.clipboard.writeText(s); }
  catch {
    const ta = el('textarea'); ta.value = s; document.body.append(ta); ta.select();
    try { document.execCommand('copy'); } catch {}
    ta.remove();
  }
  banner(tr('copied'), 'cyan'); audio.sfx.ui(); vib(15);
  shared();
};
$('shareImg').onclick = async () => {
  const a = el('a');
  a.href = URL.createObjectURL(await cardFile());
  a.download = 'dopamin.png';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  shared();
};
const enc = encodeURIComponent;
const openLink = (url) => { window.open(url, '_blank', 'noopener'); shared(); };
$('shareWa').onclick = () => openLink(`https://wa.me/?text=${enc(`${shareData.text} ${shareData.link}`)}`);
$('shareTg').onclick = () => openLink(`https://t.me/share/url?url=${enc(shareData.link)}&text=${enc(shareData.text)}`);
$('shareMail').onclick = () => { location.href = `mailto:?subject=${enc('DOPAMIN')}&body=${enc(`${shareData.text}\n\n${shareData.link}`)}`; shared(); };
$('shareSms').onclick = () => { location.href = `sms:?&body=${enc(`${shareData.text} ${shareData.link}`)}`; shared(); };
$('shareBack').onclick = () => { audio.sfx.ui(); setScreen(shareData.from === 'over' && run?.result ? 'over' : 'title'); };
$('tShareBtn').onclick = () => openShare('title');
$('oShareBtn').onclick = () => openShare('over');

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
  if (screen !== 'play' || !run) return;
  const p = run.player;
  const mirror = run.mods.mirror; // mutator 'mirror': left and right are swapped
  if (e.pointerType === 'mouse') { p.tx = mirror ? run.W - e.clientX : e.clientX; p.ty = e.clientY; return; }
  if (!drag || e.pointerId !== drag.id) return;
  p.tx += (e.clientX - drag.x) * save.sens * (mirror ? -1 : 1);
  p.ty += (e.clientY - drag.y) * save.sens;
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
      case 'shieldUp': audio.sfx.shieldUp(); break;
      case 'hit': audio.sfx.hit(); vib(150); break;
      case 'od': audio.sfx.od(); vib([40, 30, 40, 30, 120]); banner(tr('overdrive'), 'gold'); break;
      case 'odEnd': audio.sfx.odEnd(); break;
      case 'levelup': audio.sfx.levelUp(); vib(40); break;
      case 'milestone': audio.sfx.milestone(); vib(30); banner(tr('milestones.' + e.n), 'gold'); break;
      case 'event': audio.sfx.alarm(); banner(tr('events.' + e.id), e.id === 'goldrush' || e.id === 'bounty' ? 'gold' : 'red'); break;
      case 'bountyCaught': audio.sfx.bounty(); vib([20, 30, 20, 30, 80]); banner(tr('bountyCaught', { n: fmt(e.pts) }), 'gold'); break;
      case 'bountyGone': audio.sfx.comboLost(); banner(tr('bountyGone')); break;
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
      case 'bossDown': run.breakNow = save.picks === 'calm'; audio.sfx.bossDown(); vib([60, 40, 60, 40, 60, 40, 250]); banner(tr('bossDown'), 'gold'); break;
      case 'bossGone': audio.sfx.comboLost(); banner(tr(run.mode === 'rush' ? 'bossGoneRush' : 'bossGone'), run.mode === 'rush' ? 'red' : ''); break;
      case 'bossPerk': audio.sfx.levelUp(); break;
      case 'star': audio.sfx.pick(e.n === 3 ? 'legendary' : 'epic'); vib([20, 30, 20, 30, 60]); banner(e.n < 3 ? `${starStr(e.n)} · ${goalText(run.stage, e.n)}` : starStr(3), 'gold'); break;
      case 'win': audio.sfx.record(); vib([40, 40, 40, 40, 160]); setTimeout(() => banner(tr('stageWon'), 'gold'), 500); break;
      case 'revive': audio.sfx.bossDown(); vib([60, 40, 60, 40, 200]); banner(tr('revive'), 'gold'); break;
      case 'mission': missionDone(e.mission); break;
      case 'overtime': audio.sfx.timeUp(); vib([80, 60, 80, 60, 200]); banner(tr('overtime'), 'red'); break;
      case 'zone': run.breakNow = save.picks === 'calm'; audio.sfx.zone(); vib([50, 40, 50, 40, 150]); banner(tr('zoneIn', { n: e.zone + 1, name: tr('zones.' + e.id) }), 'cyan'); break;
      case 'power': audio.sfx.power(); vib([20, 30, 40]); banner(tr('powerups.' + e.id), 'gold'); break;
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

// The last runs as bars (golden: better than every run before it in the list; colour by mode), with a dashed
// line at the average of the last ten.
function drawHistory() {
  const h = save.history, cv = $('histCanvas'), ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
  ctx.clearRect(0, 0, W, H);
  cv.style.display = h.length ? 'block' : 'none';
  if (!h.length) { $('histText').textContent = tr('historyEmpty'); return; }
  const top = Math.max(1, ...h.map((x) => x.s)), n = HISTORY, bw = W / n, pad = 24;
  let best = 0;
  h.forEach((x, i) => {
    const rec = x.s > best; best = Math.max(best, x.s);
    const bh = Math.max(3, (x.s / top) * (H - pad * 2)), bx = (n - h.length + i) * bw;
    ctx.fillStyle = rec ? '#ffd23f' : x.m === 'rush' ? '#ff3d6b' : x.m === 'blitz' ? '#ffb340' : x.m === 'daily' || x.m === 'weekly' ? '#7df9ff' : '#a06bff';
    ctx.globalAlpha = i === h.length - 1 ? 1 : 0.75;
    ctx.fillRect(bx + 2, H - pad - bh, bw - 4, bh);
  });
  ctx.globalAlpha = 1;
  const last = h.slice(-10), avg = last.reduce((a, x) => a + x.s, 0) / last.length;
  const ay = H - pad - (avg / top) * (H - pad * 2);
  ctx.setLineDash([10, 8]); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo((n - last.length) * bw, ay); ctx.lineTo(W, ay); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#fff'; ctx.font = '900 22px system-ui,sans-serif'; ctx.textAlign = 'left';
  const now = h[h.length - 1];
  ctx.fillText(`${tr('modeIcons.' + now.m)} ${fmt(now.s)}`, 6, 20);
  $('histText').textContent = tr('historyAvg', { n: last.length, a: fmt(Math.round(avg)), b: fmt(Math.max(...last.map((x) => x.s))) });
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
    const k = slowIn > 0 ? 0.25 + 0.75 * (1 - slowIn / SLOW_IN) ** 2 : 1; // the soft start after a pause
    slowIn = Math.max(0, slowIn - dt);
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
  if (screen === 'shop' && shopTab === 'style') drawPreview(dt);
  requestAnimationFrame(frame);
}

// The style preview in the shop: your figure with the chosen skin and trail flies a figure eight in a small box.
const pvCanvas = $('stylePreview'), pvRenderer = createRenderer(pvCanvas, tr, null, { box: true });
let pvRun = null;
function drawPreview(dt) {
  if (!pvRun) {
    pvRenderer.resize();
    pvRun = createRun({ W: pvCanvas.clientWidth || 340, H: pvCanvas.clientHeight || 120, demo: true, seed: 1 });
    pvRun.showcase = true; pvRun.hzT = pvRun.spT = pvRun.evT = Infinity; pvRun.sparks = [];
  }
  const p = pvRun.player;
  pvRun.skin = SKIN_BY_ID[tryOn.skin || save.skin] || SKINS[0]; pvRun.trailStyle = tryOn.trail || save.trail;
  p.tx = pvRun.W / 2 + Math.sin(time * 1.6) * pvRun.W * 0.38; p.ty = pvRun.H / 2 + Math.sin(time * 3.2) * pvRun.H * 0.3;
  step(pvRun, dt);
  pvRun.out.length = 0;
  pvRenderer.draw(pvRun, { time, calm: save.calm });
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
const APP_FILES = ['index.html', 'styles.css', ...['audio', 'config', 'fx', 'game', 'i18n', 'main', 'qr', 'render', 'rng', 'save', 'share', 'util'].map((n) => `src/${n}.js`),
  ...['achievements', 'bosses', 'events', 'hazards', 'meta', 'missions', 'mutators', 'perks', 'skins', 'trails', 'chest', 'zones', 'powerups', 'ranks', 'deaths', 'weekly', 'streak', 'journey', 'lexicon'].map((n) => `src/content/${n}.js`)];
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
