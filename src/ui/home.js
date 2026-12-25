// The hub between runs: four screens under one tab bar – play (the title screen), today, shop, trophies – and the
// settings behind the ⚙️ button.
//
// Why it is built this way (docs/UX.md): the play screen holds one big thing to do (play) and at most three small
// chips for what is waiting (the daily gift, a full chest, the next thing to save for); everything that belongs to
// the day (gift calendar, missions, daily run, weekly challenge) lives on its own tab, and the settings behind a
// button. A dot on a tab says that something is waiting there. A new player sees only the play button: the rest
// opens step by step after the first runs, each step announced once.
import { writeSave, loadSave, exportSave, importSave, KEY } from '../save.js';
import { META, metaCost, canAscend } from '../content/meta.js';
import { dailyMissions, swapMission } from '../content/missions.js';
import { SKINS } from '../content/skins.js';
import { TRAILS } from '../content/trails.js';
import { DEATHS } from '../content/deaths.js';
import { MUTATORS, UNLOCK_RUNS, mutatorBonus } from '../content/mutators.js';
import { weekKey, weeklyChallenge, WEEKLY_REWARD } from '../content/weekly.js';
import { CHEST_GOAL } from '../content/chest.js';
import { rankOf, levelXp, RUSH_LEVEL } from '../content/ranks.js';
import { STREAK, streakDay, giftFor, streakAfter } from '../content/streak.js';
import { MAX_STARS, totalStars } from '../content/journey.js';
import { parseChallenge } from '../share.js';
import { MODES } from '../content/modes.js';
import { burst } from '../fx.js';
import { fmt, dayKey } from '../util.js';
import { $, el, show } from './dom.js';

// the steps in which the hub opens (runs played): the tab bar and the journey after the first run, the daily run
// and the blitz after the second, mutators and the weekly challenge after UNLOCK_RUNS; the boss rush at a level
export const UNLOCK_HUB = 1, UNLOCK_MODES = 2;
const UNLOCKS = [
  { runs: UNLOCK_HUB, key: 'unlockHub', ids: ['nav', 'journeyBtn'] },
  { runs: UNLOCK_MODES, key: 'unlockModes', ids: ['blitzBtn', 'navToday'] },
  { runs: UNLOCK_RUNS, key: 'unlockMuts', ids: ['mutToggle', 'navToday'] },
];
export const HUB = ['title', 'today', 'shop', 'ach'];
// touch control: how far the figure moves for a finger movement
const SENS_LEVELS = [{ id: 'slow', v: 1 }, { id: 'normal', v: 1.35 }, { id: 'fast', v: 1.8 }];

// ui: save, tr, lang, audio, vib, setScreen, banner, checkAchievements, startRun, shop, chest; screen and demo (getters)
export function createHome(ui) {
  const { save, tr, lang, audio, vib, setScreen, banner } = ui;
  const tap = () => { audio.init(); audio.sfx.ui(); };
  const navBtn = (s) => document.querySelector(`#nav [data-s="${s}"]`);
  navBtn('today').id = 'navToday';

  // ---------- the day: missions, the gift for coming back, the weekly challenge ----------
  function todaysMissions() {
    const day = dayKey();
    if (save.missions.day !== day) { save.missions = { day, list: dailyMissions(day) }; writeSave(save); }
    return save.missions.list;
  }
  const giftReady = () => save.runs >= UNLOCK_HUB && save.streak.last !== dayKey();
  function claimGift(from) {
    if (!giftReady()) return;
    audio.init();
    const n = streakAfter(save.streak, dayKey()).n, g = giftFor(n);
    save.streak = { last: dayKey(), n };
    save.crystals += g.c;
    if (g.chest) save.chest += CHEST_GOAL; // day 7: the chest is full
    writeSave(save);
    audio.sfx.record();
    vib([30, 40, 30, 40, 80]);
    const r = from.getBoundingClientRect();
    burst(ui.demo.fx, r.x + r.width / 2, r.y + r.height / 2, '255,210,63', 60, 420, 4);
    burst(ui.demo.fx, r.x + r.width / 2, r.y + r.height / 2, '80,255,200', 30, 300, 3);
    ui.checkAchievements();
    render();
  }
  $('giftBtn').onclick = () => claimGift($('giftBtn'));
  $('tGift').onclick = () => claimGift($('tGift'));
  function weekly() {
    const wk = weeklyChallenge(weekKey());
    if (save.weekly.week !== wk.week) { save.weekly = { week: wk.week, best: 0, done: false }; writeSave(save); }
    return wk;
  }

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

  // ---------- the play screen ----------
  function renderPlay() {
    const fresh = save.runs < UNLOCK_HUB; // a new player: only the play button
    show('tStatus', !fresh);
    // one goal at a time to save for (or the ascent once everything is bought)
    const ascent = canAscend(save), goal = !ascent && !fresh ? nextGoal() : null, g = $('tGoal');
    show('tGoal', !!goal || ascent);
    if (ascent || goal) {
      const ready = ascent || save.crystals >= goal.cost;
      g.textContent = ascent ? tr('goalAscend') : ready ? tr('goalBuy', { name: goal.name }) : tr('goalSave', { n: fmt(goal.cost - save.crystals), name: goal.name });
      g.classList.toggle('ready', ready);
      g.onclick = () => { tap(); ui.shop.tab(ascent ? 'up' : goal.tab); setScreen('shop'); };
    }
    show('tGift', giftReady());
    if (giftReady()) { const n = streakAfter(save.streak, dayKey()).n, gf = giftFor(n); $('tGift').textContent = tr('giftChip', { n, c: gf.c }) + (gf.chest ? ' + 🎁' : ''); }
    show('tChestBtn', save.chest >= CHEST_GOAL);
    $('tChestBtn').textContent = ui.chest.label();
    $('tBest').textContent = `🏆 ${tr('best')}: ${fmt(save.best.score)}`;
    $('tCrystals').textContent = `💎 ${fmt(save.crystals)}`;
    const rk = rankOf(save.plevel);
    $('tRankTxt').textContent = `${rk.icon} ${tr('ranks.' + rk.id)} · ${tr('plevel', { n: save.plevel })}${save.prestige ? ' · ' + tr('ascents', { n: save.prestige }) : ''}`;
    $('tRankBar').style.width = `${(save.pxp / levelXp(save.plevel)) * 100}%`;
    // a challenge from a friend's link
    show('challenge', !!challenge && !challenge.beaten);
    if (challenge) $('chalText').textContent = tr(MODES[chalMode()].chal, { n: fmt(challenge.score) });
    // the modes
    show('modes', !fresh);
    $('tJourney').textContent = `★ ${totalStars(save)}/${MAX_STARS}`;
    show('blitzBtn', save.runs >= UNLOCK_MODES); show('rushBtn', save.runs >= UNLOCK_MODES);
    const rushOpen = save.plevel >= RUSH_LEVEL;
    $('rushBtn').classList.toggle('locked', !rushOpen);
    $('tBlitz').textContent = save.best.blitz ? tr('blitzBest', { n: fmt(save.best.blitz) }) : tr('blitzNew');
    $('tRush').textContent = !rushOpen ? tr('lockedLevel', { n: RUSH_LEVEL }) : save.best.rushBosses ? tr('rushBest', { n: save.best.rushBosses }) : '';
    renderMutators();
  }

  // Mutators, folded behind one line under the play button (they change the endless run only); open, they are
  // chips to tap on/off with the last tapped one described.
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
      const isOn = save.mutators.includes(mu.id);
      const b = el('button', isOn ? 'on' : null, `${mu.icon} ${tr(`mutators.${mu.id}.0`)}`);
      b.onclick = () => {
        tap(); vib(10);
        save.mutators = isOn ? save.mutators.filter((x) => x !== mu.id) : [...save.mutators, mu.id];
        writeSave(save);
        renderMutators(mu.id);
      };
      box.append(b);
    }
    $('mutDesc').textContent = descId ? `${tr(`mutators.${descId}.1`)} · +${Math.round(MUTATORS.find((x) => x.id === descId).bonus * 100)} %` : '';
  }
  $('mutToggle').onclick = () => { tap(); mutOpen = !mutOpen; renderMutators(); };

  // ---------- the today screen ----------
  function renderToday() {
    // the gift: today's, or collected (then the calendar shows where the streak stands)
    const ready = giftReady(), n = ready ? streakAfter(save.streak, dayKey()).n : save.streak.n;
    const st = streakAfter(save.streak, dayKey());
    // a streak kept over a missed day says so; someone back after a longer time is welcomed, not reminded of a loss
    $('giftText').textContent = !ready ? tr('giftTaken', { n }) : tr(st.kept ? 'giftKept' : n === 1 && save.streak.last ? 'giftBack' : 'gift', { n });
    const g = giftFor(n);
    show('giftBtn', ready);
    $('giftBtn').textContent = tr(g.chest ? 'giftClaimChest' : 'giftClaim', { c: g.c });
    $('gift').classList.toggle('taken', !ready);
    const cal = $('giftCal'), today = streakDay(n);
    cal.textContent = '';
    STREAK.forEach((x, i) => {
      const d = i + 1, done = d < today || (!ready && d === today);
      const cell = el('div', `gday${done ? ' done' : d === today ? ' now' : ''}`);
      cell.append(el('small', null, tr('giftDay', { n: d })), el('b', null, done ? '✓' : x.chest ? '🎁' : `${x.c}`));
      cal.append(cell);
    });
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
          tap(); vib(10);
          save.missions.list = swapMission(save.missions.list, save.missions.list.indexOf(m));
          save.missions.swapped = true;
          writeSave(save); renderToday();
        };
        li.append(b);
      } else li.append(el('span'));
      list.append(li);
    }
    // the daily run (the same world for everybody today) and the weekly challenge
    show('dailyCard', save.runs >= UNLOCK_MODES);
    $('tDaily').textContent = save.daily.day === dayKey() ? tr('dailyBest', { n: fmt(save.daily.best) }) : tr('dailyNew');
    const wk = weekly();
    show('weekly', save.runs >= UNLOCK_RUNS);
    const days = 7 - ((new Date().getUTCDay() + 6) % 7); // days left until Monday (UTC)
    $('wLeft').textContent = tr(days === 1 ? 'weeklyLast' : 'weeklyLeft', { n: days });
    const box = $('wMuts');
    box.textContent = '';
    for (const id of wk.mutators) { const mu = MUTATORS.find((x) => x.id === id); box.append(el('span', 'chip', `${mu.icon} ${tr(`mutators.${id}.0`)}`)); }
    $('wGoal').textContent = save.weekly.done ? tr('weeklyDone')
      : `${tr('weeklyGoal', { n: fmt(wk.target), c: WEEKLY_REWARD })}${save.weekly.best ? ' · ' + tr('weeklyBest', { n: fmt(save.weekly.best) }) : ''}`;
    $('weekly').classList.toggle('done', save.weekly.done);
    // everything of the day done: a clear place to stop (the game does not need to be played to the end of the day)
    show('todayDone', !ready && save.missions.list.every((m) => m.done));
  }
  $('dailyBtn').onclick = () => ui.startRun('daily');
  $('weeklyBtn').onclick = () => ui.startRun('weekly');

  // ---------- the tab bar and its dots ----------
  document.querySelectorAll('#nav button').forEach((b) => { b.onclick = () => { if (ui.screen !== b.dataset.s) { tap(); setScreen(b.dataset.s); } }; });
  function renderNav(screen) {
    show('nav', HUB.includes(screen) && save.runs >= UNLOCK_HUB);
    document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.s === screen));
    // a dot: something to collect or new to look at (never just "you have not played today")
    const goal = nextGoal();
    const dots = { today: giftReady(), shop: canAscend(save) || (!!goal && save.crystals >= goal.cost), ach: save.ach.length > save.achSeen };
    for (const [s, on] of Object.entries(dots)) navBtn(s).querySelector('.dot').classList.toggle('hidden', !on);
  }

  // Each step of the hub opening is announced once, with a glow on what is new.
  function announceUnlocks() {
    for (const u of UNLOCKS) {
      if (save.runs < u.runs || save.unlockSeen >= u.runs) continue;
      setTimeout(() => {
        if (ui.screen !== 'title' || save.unlockSeen >= u.runs) return; // left too quickly: told next time
        save.unlockSeen = u.runs;
        writeSave(save);
        banner(tr(u.key), 'gold'); audio.sfx.levelUp(); vib([30, 40, 30, 40, 80]);
        for (const id of u.ids) { const e = $(id); e.classList.remove('fresh'); void e.offsetWidth; e.classList.add('fresh'); }
      }, 400);
    }
  }

  // the game open twice (a tab and the installed app): take over what the other one wrote, so neither
  // overwrites the other's progress with its old copy
  addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    Object.assign(save, loadSave());
    audio.set({ sound: save.sound, music: save.music });
    ui.resync();
    render();
  });

  // ---------- settings ----------
  function renderSettings() {
    const t = (id, on, icon, key) => { const b = $(id); b.textContent = `${icon} ${tr(key)}: ${tr(on ? 'on' : 'off')}`; b.classList.toggle('off', !on); };
    t('sndBtn', save.sound, save.sound ? '🔊' : '🔇', 'sound');
    t('musBtn', save.music, '🎵', 'music');
    t('vibBtn', save.vibrate, '📳', 'vibrate');
    t('calmBtn', save.calm, '🧘', 'calm');
    $('sensBtn').textContent = `🎮 ${tr('sens')}: ${tr('sensLv.' + (SENS_LEVELS.find((x) => x.v === save.sens)?.id || 'normal'))}`;
    $('langBtn').textContent = tr('langBtn');
    $('tutBtn').textContent = `🎓 ${tr('training')}`;
    show('installBtn', !standalone() && (installEvent || isIOS));
  }
  const toggle = (key, after) => () => { save[key] = !save[key]; writeSave(save); after?.(); renderSettings(); audio.sfx.ui(); };
  $('sndBtn').onclick = toggle('sound', () => { audio.init(); audio.set({ sound: save.sound }); });
  $('musBtn').onclick = toggle('music', () => { audio.init(); audio.set({ music: save.music }); });
  $('vibBtn').onclick = toggle('vibrate', () => vib(40));
  $('calmBtn').onclick = toggle('calm');
  $('sensBtn').onclick = () => {
    const i = SENS_LEVELS.findIndex((x) => x.v === save.sens);
    save.sens = SENS_LEVELS[(i + 1) % SENS_LEVELS.length].v;
    writeSave(save); renderSettings(); audio.sfx.ui();
  };
  $('langBtn').onclick = () => { save.lang = lang === 'de' ? 'en' : 'de'; writeSave(save); location.reload(); };
  $('tutBtn').onclick = () => ui.startRun('tutorial');
  $('setBtn').onclick = () => { tap(); setScreen('settings'); };
  $('setBack').onclick = () => { tap(); setScreen('title'); };

  // back up and restore the progress as a code: the phone's share sheet (to keep it in notes or send it to
  // yourself), else the clipboard; restoring asks before replacing anything
  $('backupBtn').onclick = async () => {
    tap();
    const code = exportSave(save);
    try {
      if (navigator.share) { await navigator.share({ text: `${tr('backupText')}\n${code}` }); return; }
    } catch (e) { if (e?.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(code); banner(tr('backupDone'), 'cyan'); }
    catch {
      // last resort: the code in a field to copy by hand (a prompt() would cut long codes short)
      const box = $('backupCode');
      box.value = code; box.ariaLabel = tr('backup'); show('backupCode', true); box.select();
    }
  };
  $('restoreBtn').onclick = () => {
    tap();
    const code = prompt(tr('restorePrompt'));
    if (!code) return;
    const s = importSave(code);
    if (!s) { alert(tr('restoreBad')); return; }
    if (!confirm(tr('restoreSure', { a: save.runs, b: fmt(save.crystals), c: s.runs, d: fmt(s.crystals) }))) return;
    writeSave(s);
    location.reload();
  };

  // install as an app
  let installEvent = null;
  const standalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; renderSettings(); });
  addEventListener('appinstalled', () => { installEvent = null; renderSettings(); });
  $('installBtn').onclick = async () => {
    audio.sfx.ui();
    if (installEvent) { installEvent.prompt(); await installEvent.userChoice.catch(() => {}); installEvent = null; renderSettings(); }
    else show('iosHint', $('iosHint').classList.contains('hidden'));
  };

  // ---------- a friend's challenge link (?c=score&m=n|d&d=day); the address bar is cleaned so a reload starts normally
  let challenge = parseChallenge(location.search);
  if (challenge) history.replaceState(null, '', location.pathname);
  // the mode a challenge is played in: an old daily run or last week's challenge is played as a normal run
  function chalMode() {
    if (challenge.mode === 'daily') return challenge.day === dayKey() ? 'daily' : 'normal';
    if (challenge.mode === 'weekly') return challenge.week === weekKey() ? 'weekly' : 'normal';
    return challenge.mode;
  }
  // a link does not skip what is not open yet: the training first, the boss rush only at its level
  $('chalGo').onclick = () => {
    const m = chalMode();
    // 8: the boss rush says what it needs
    if (m === 'rush' && save.plevel < RUSH_LEVEL) { tap(); banner(tr('rushLocked', { n: RUSH_LEVEL }), ''); return; }
    if (!save.tutorial) { accepted = true; ui.startRun('tutorial'); }
    else ui.startRun(m, { challenge });
  };
  // the challenge accepted before the training, to be played right after it
  let accepted = false;
  function takeAccepted() {
    if (!accepted || !challenge) return null;
    accepted = false;
    return { mode: chalMode(), challenge };
  }
  $('chalNo').onclick = () => { challenge = null; audio.sfx.ui(); renderPlay(); };

  // draws the screen that is shown (and the tab bar)
  function render() {
    const s = ui.screen;
    if (s !== 'settings') show('backupCode', false); // an old code must not be copied later
    if (s === 'title') { renderPlay(); announceUnlocks(); }
    if (s === 'today') renderToday();
    if (s === 'settings') renderSettings();
    if (s === 'ach' && save.achSeen !== save.ach.length) { save.achSeen = save.ach.length; writeSave(save); }
    renderNav(s);
  }

  return { render, todaysMissions, weekly, takeAccepted };
}
