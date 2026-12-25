// The end of a run: settle() writes it into the save (records, crystals, XP, statistics, trophies), show() draws
// the over screen.
//
// How a run ends is what is remembered of it (the peak-end rule), so the screen leads with the best thing about
// it: a headline that names it, the score counting up, then the *story* – at most two lines chosen by weight
// (a weekly target reached, a friend's challenge, so close to the record, a personal best, getting better, a
// mission nearly done). Then what the run earned (crystals counting up, XP filling the level bar, the chest), and
// one thing to learn (what got you and how to deal with it – or, after several very short runs, a general tip).
// The numbers of the run fold away under "details". "Again" stays in reach at the bottom (docs/UX.md).
import { writeSave, HISTORY } from '../save.js';
import { ASCENT_BONUS } from '../content/meta.js';
import { LEX_BY_ID } from '../content/lexicon.js';
import { MISSION_BY_ID } from '../content/missions.js';
import { WEEKLY_REWARD } from '../content/weekly.js';
import { CHEST_GOAL, RUN_CHEST_MAX } from '../content/chest.js';
import { zoneOf } from '../content/zones.js';
import { rankOf, levelXp, runXp, addXp } from '../content/ranks.js';
import { recordStage } from '../content/journey.js';
import { ACHIEVEMENTS, unlockAchievements } from '../content/achievements.js';
import { UNLOCK_RUNS } from '../content/mutators.js';
import { RUSH_LEVEL } from '../content/ranks.js';
import { UNLOCK_MODES } from './home.js';
import { MODES, modeOf } from '../content/modes.js';
import { burst } from '../fx.js';
import { fmt, fmtTime } from '../util.js';
import { $, el, show } from './dom.js';

// Several very short runs in a row: the player is stuck, which turns into frustration. A tip then (one at a time,
// in turn) gives a way out instead of only another loss.
const TIP_KEYS = ['dash', 'near', 'od', 'still', 'shield', 'powers'];

// ui: save, tr, audio, vib, sz, setScreen, banner, chest, journey; run and screen (getters)
export function createOver(ui) {
  const { save, tr, audio, vib, sz } = ui;
  // still on this run's over screen (or on the share screen or chest opened from it: coming back finds it finished)
  const alive = (r) => ['over', 'share', 'chest'].includes(ui.screen) && ui.run?.result === r;

  // ---------- settle: the run goes into the save ----------
  function settle(run) {
    if (run.settled) return; // once per run: what it earned must not be paid twice
    run.settled = true;
    const r = run.result, M = modeOf(run);
    const prev = save.best[M.record || 'score'];
    r.record = !!M.record && r.score > prev;
    // "so close": at least three quarters of the record (not in the journey, whose stages have their own goals)
    r.nearBy = M.record && !r.record && prev > 0 && r.score >= prev * 0.75 ? Math.ceil(prev - r.score) : 0;
    r.highs = personalBests(r, run.mode);
    if (run.stage) r.stage = recordStage(save, run.stage, r.stars); // stars and their crystals
    if (M.record === 'score' && r.record) save.best.pace = r.pace;
    if (M.record) save.best[M.record] = Math.max(prev, r.score);
    if (M.bossRush) save.best.rushBosses = Math.max(save.best.rushBosses, r.bossKills);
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
    if (run.challenge && r.score > run.challenge.score) run.challenge.beaten = true;
    save.history = [...save.history, { s: Math.round(r.score), m: run.mode, t: Math.round(r.time), d: run.day }].slice(-HISTORY);
    r.trend = trendUp(run.mode);
    r.tip = struggling(run.mode) ? TIP_KEYS[save.runs % TIP_KEYS.length] : null;
    // a daily mission that was at least half done: an open goal stays on the mind
    r.close = run.missions.filter((m) => !m.done).map((m) => ({ m, n: MISSION_BY_ID[m.id].stat(run) })).filter((x) => x.n >= x.m.target * 0.5)
      .sort((a, b) => b.n / b.m.target - a.n / a.m.target)[0] || null;
    r.chestFrom = save.chest;
    save.chest += Math.min(r.crystals, RUN_CHEST_MAX);
    save.runs++;
    save.crystals += r.crystals;
    const b = save.best, st = save.stats;
    b.combo = Math.max(b.combo, r.maxCombo); b.time = Math.max(b.time, r.time); b.level = Math.max(b.level, r.level);
    b.bosses = Math.max(b.bosses, r.bossKills); b.zone = Math.max(b.zone, r.zones); b.overtime = Math.max(b.overtime, r.overtime || 0);
    st.near += r.near; st.sparks += r.sparks; st.gold += r.gold; st.smashed += r.smashed; st.bosses += r.bossKills;
    st.dashNear += r.dashNear; st.od += r.od; st.time += r.time; st.legend += r.legend;
    st.mutantBest = Math.max(st.mutantBest, r.mutators);
    st.powerups += r.powerups; st.revives += r.revived; st.bounties += r.bounties || 0;
    r.xp = Math.round(runXp(r) * (1 + ASCENT_BONUS * save.prestige)); // every ascent: more XP
    r.lv = addXp(save, r.xp);
    r.newAch = unlockAchievements(save);
    writeSave(save);
  }

  // what this run did better than ever before (looked at before save.best takes it in) – not in the first runs,
  // where everything would be a best, and only for what the mode makes comparable
  function personalBests(r, mode) {
    const M = MODES[mode];
    if (save.runs < 3 || !M.record) return [];
    const b = save.best, long = M.record === 'score', out = [];
    if (r.maxCombo > b.combo && b.combo > 0) out.push(['combo', r.maxCombo]);
    if (long && r.time > b.time && b.time > 0) out.push(['time', fmtTime(r.time)]);
    if (long && r.level > b.level && b.level > 0) out.push(['level', r.level]);
    if (long && r.zones > b.zone && b.zone > 0) out.push(['zone', r.zones]);
    if (r.bossKills > b.bosses && b.bosses > 0) out.push(['bosses', r.bossKills]);
    return out;
  }
  // Getting better is the strongest reason to play on: the last five runs of this mode against the five before
  // them (said at most every fifth run, so it stays news).
  function trendUp(mode) {
    const h = save.history.filter((x) => x.m === mode);
    if (h.length < 10 || save.runs - save.trendAt < 5) return 0;
    const avg = (a) => a.reduce((s, x) => s + x.s, 0) / a.length, now = avg(h.slice(-5)), before = avg(h.slice(-10, -5));
    const up = before > 0 ? Math.round((now / before - 1) * 100) : 0;
    if (up < 15) return 0;
    save.trendAt = save.runs;
    return up;
  }
  function struggling(mode) {
    const h = save.history.filter((x) => x.m === mode).slice(-3);
    return MODES[mode].trend && h.length === 3 && h.every((x) => x.t < 25);
  }

  // The story of the run: every line that applies with its weight; the two heaviest are shown.
  function story(run) {
    const r = run.result, ch = run.challenge, lines = [];
    if (r.weeklyWon) lines.push([9, tr('weeklyWon', { c: WEEKLY_REWARD })]);
    if (ch) lines.push([8, ch.beaten ? tr('chalOverWon') : tr('chalOverLost', { n: fmt(Math.max(1, ch.score - r.score)) })]);
    if (r.nearBy) lines.push([7, tr('nearRecord', { n: fmt(r.nearBy) })]);
    if (run.weekly && !ch && !r.weeklyWon && !save.weekly.done) lines.push([6, tr('weeklyMiss', { n: fmt(run.weekly.target - r.score) })]);
    if (r.highs.length) lines.push([5, `🏅 ${tr('bestNew')}: ${r.highs.map(([k, v]) => `${tr('bests.' + k)} ${v}`).join(' · ')}`]);
    if (r.trend) lines.push([4, tr('trendUp', { n: r.trend })]);
    if (r.close) lines.push([3, `🎯 ${tr('missionClose', { n: fmt(Math.floor(r.close.n)), m: fmt(r.close.m.target) })} ${tr('missions.' + r.close.m.id, { n: fmt(r.close.m.target) })}`]);
    // what comes next: the next mode to open (anticipation) and a trophy nearly reached (the goal gradient) –
    // light lines that give a plain run something to look forward to
    const tease = [[UNLOCK_MODES, 'teaseModes'], [UNLOCK_RUNS, 'teaseMuts']].find(([n]) => save.runs < n);
    if (tease) lines.push([2.5, tr(tease[0] - save.runs === 1 ? 'teaseRun1' : 'teaseRuns', { n: tease[0] - save.runs, what: tr(tease[1]) })]);
    else if (save.plevel < RUSH_LEVEL) lines.push([2.5, tr('teaseRush', { n: RUSH_LEVEL })]);
    const ach = ACHIEVEMENTS.filter((a) => !save.ach.includes(a.id)).map((a) => ({ a, k: a.stat(save) / a.goal })).filter((x) => x.k >= 0.8 && x.k < 1).sort((x, y) => y.k - x.k)[0];
    if (ach) lines.push([2, `🏆 ${tr('achClose', { name: tr(`ach.${ach.a.id}.0`), n: fmt(Math.floor(ach.a.stat(save))), m: fmt(ach.a.goal) })}`]);
    return lines.sort((a, b) => b[0] - a[0]).slice(0, 2).map((x) => x[1]);
  }

  // ---------- show: the over screen ----------
  function showOver() {
    const run = ui.run, r = run.result;
    ui.setScreen('over');
    $('oStory').textContent = '';
    $('oCrystals').textContent = '';
    $('oWhy').textContent = crystalWhy(r);
    show('oLevel', false);
    ui.chest.row(Math.min(r.chestFrom, CHEST_GOAL), false);
    ui.journey.showStage(r); // the headline (a stage's own, time up, ended, game over) and a stage's stars
    // done in this run: missions and trophies, with what they paid
    const done = [];
    if (run.missionsDone.length) done.push(`✅ ${tr('missionsRun')} ${run.missionsDone.length} (+${run.missionsDone.reduce((a, m) => a + m.reward, 0)} 💎)`);
    if (r.newAch.length) done.push(`🏆 ${r.newAch.map((a) => tr('ach.' + a.id + '.0')).join(', ')} (+${r.newAch.reduce((x, a) => x + a.reward, 0)} 💎)`);
    $('oDone').textContent = done.join('\n');
    // one thing to learn: what got you and how to deal with it; when stuck, a general tip instead
    const lx = r.killer && LEX_BY_ID[r.killer];
    show('oLearn', !!r.killer || !!r.tip);
    $('oLearnHead').textContent = lx ? tr('killedBy', { name: `${lx.icon} ${tr(`lex.${r.killer}.0`)}` }) : r.killer ? tr('killedEscape') : `💡 ${tr('tipTitle')}`;
    $('oLearnTip').textContent = r.tip ? `💡 ${tr('tips.' + r.tip)}` : lx ? tr(`lex.${r.killer}.1`) : '';
    // the numbers, folded away
    const dl = $('oStats');
    dl.textContent = '';
    const rows = [...(['rush', 'blitz'].includes(MODES[r.mode].record) ? [['mode', tr(r.mode)]] : []), ['time', fmtTime(r.time)], ['level', r.level], ['maxCombo', r.maxCombo], ['nearMisses', r.near], ['smashed', r.smashed]];
    if (r.zone > 1) rows.push(['zone', `${r.zone} · ${tr('zones.' + zoneOf(r.zone - 1).id)}`]);
    if (r.bossKills) rows.push(['bossKills', r.bossKills]);
    if (r.bounties) rows.push(['bounties', r.bounties]);
    if (r.overtime) rows.push(['overtimeRow', `⏱ +${r.overtime}`]);
    if (r.bonus) rows.push(['bonus', `+${Math.round(r.bonus * 100)} %`]);
    for (const [k, v] of rows) dl.append(el('dt', null, tr(k)), el('dd', null, String(v)));
    setMore(false);
    drawCurve(run);
    // the score counts up with ticking sounds, then the story and the record fanfare, then the crystals
    const t0 = performance.now(), D = 1300;
    let ticks = 0;
    const tick = (now) => {
      if (!alive(r)) return;
      const k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 3);
      $('oScore').textContent = fmt(Math.round(r.score * e));
      const n = Math.floor(k * 24);
      if (n > ticks) { ticks = n; audio.sfx.tick(n); }
      if (k < 1) requestAnimationFrame(tick);
      else finish();
    };
    const finish = () => {
      if (!alive(r)) return; // already gone on to the next run
      const lines = story(run);
      $('oStory').textContent = lines.join('\n');
      if (lines.length && !r.record) { audio.sfx.pick(r.nearBy ? 'rare' : 'epic'); vib([20, 30, 20]); }
      // the headline turns when the score has counted up: "game over" becomes the best thing about the run – a
      // surprise at the peak instead of telling it before the number is there
      if (!run.stage && !r.timeUp && !r.gaveUp && (r.record || r.highs.length)) {
        const h = $('oTitle');
        h.textContent = tr(r.record ? 'newRecord' : 'titleStrong');
        h.classList.remove('won'); void h.offsetWidth; h.classList.add('won', 'turn');
      }
      if (r.record) {
        audio.sfx.record();
        vib([40, 40, 40, 40, 120]);
        const { W, H } = sz(), colors = ['255,61,139', '255,210,63', '125,249,255', '80,255,200'];
        for (let i = 0; i < 8; i++) setTimeout(() => burst(run.fx, W * (0.15 + Math.random() * 0.7), H * (0.15 + Math.random() * 0.4), colors[i % 4], 40, 420, 4), i * 120);
      }
      let c = 0;
      const iv = setInterval(() => {
        if (!['over', 'chest', 'share'].includes(ui.screen)) { clearInterval(iv); return; } // a new run started
        c = Math.min(r.crystals, c + Math.max(1, Math.ceil(r.crystals / 20)));
        $('oCrystals').textContent = `+${c} 💎`;
        audio.sfx.coin(c);
        if (c >= r.crystals) { clearInterval(iv); ui.chest.row(save.chest, true); setTimeout(() => levelBar(r), 300); }
      }, 45);
    };
    requestAnimationFrame(tick);
  }

  // details: the numbers of the run, the score curve and where the crystals came from
  let more = false;
  function setMore(on) { more = on; show('oMore', on); $('oMoreBtn').textContent = `${tr('details')} ${on ? '▴' : '▾'}`; }
  $('oMoreBtn').onclick = () => { audio.sfx.ui(); setMore(!more); };

  // where the crystals of a run come from (game.js crystalParts): points, time, level, bosses, bonuses
  function crystalWhy(r) {
    const w = r.why;
    if (!w) return '';
    const parts = [['score', w.score], ['time', w.time], ['level', w.level], ['boss', w.boss]].filter(([, v]) => v > 0).map(([k, v]) => `${tr('why.' + k)} ${v}`);
    if (r.bonus) parts.push(`${tr('why.bonus')} +${Math.round(r.bonus * 100)} %`);
    if (r.prestige) parts.push(`${tr('why.ascent')} +${Math.round(r.prestige * ASCENT_BONUS * 100)} %`);
    return `💎 ${parts.join(' · ')}`;
  }

  // the XP bar fills up, level by level, each level-up with its reward
  function levelBar(r) {
    if (!alive(r)) return;
    const box = $('oLevel'), bar = $('oLvBar'), rewards = [];
    show('oLevel', true);
    $('oXp').textContent = tr('xpGain', { n: fmt(r.xp) });
    $('oLvRewards').textContent = '';
    let lvl = r.lv.from.level, xp = r.lv.from.xp, left = r.xp, k = 0;
    const label = () => { const rk = rankOf(lvl); $('oRank').textContent = `${rk.icon} ${tr('ranks.' + rk.id)} · ${tr('plevel', { n: lvl })}`; };
    bar.style.transition = 'none'; bar.style.width = `${(xp / levelXp(lvl)) * 100}%`; label();
    const next = () => {
      if (!alive(r) || left <= 0) return;
      const need = levelXp(lvl) - xp, up = left >= need;
      void bar.offsetWidth;
      bar.style.transition = 'width 0.6s ease-out';
      bar.style.width = up ? '100%' : `${((xp + left) / levelXp(lvl)) * 100}%`;
      if (!up) { left = 0; return; }
      left -= need;
      setTimeout(() => {
        if (!alive(r)) return; // a new run has started: no banner or burst in it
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
        ui.banner(tr('plevelUp', { n: lvl }), 'gold');
        audio.sfx.levelUp(); vib([30, 40, 30, 40, 80]);
        const rc = bar.getBoundingClientRect();
        if (rc.width) burst(ui.run.fx, rc.x + rc.width / 2, rc.y, '125,249,255', 40, 380, 4);
        if (rw.chest) ui.chest.row(save.chest, true);
        setTimeout(next, 450);
      }, 650);
    };
    setTimeout(next, 100);
  }

  // the score over time, against the record run (or today's best daily run) when there is one
  function drawCurve(run) {
    const r = run.result, other = run.ghost?.pace, me = r.pace;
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
    path(me, '#ff3d8b', 6, []);
    ctx.setLineDash([]); ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(X(me.length - 1), Y(me[me.length - 1]), 7, 0, Math.PI * 2); ctx.fill();
  }

  return { settle, show: showOver };
}
