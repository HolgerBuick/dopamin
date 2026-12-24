// The journey: the chapter tabs and stage grid, and the stars of a stage on the over screen.
import { MUTATORS } from '../content/mutators.js';
import { PERK_BY_ID } from '../content/perks.js';
import { CHAPTERS, STAGES, METRIC_ICON, MAX_STARS, totalStars, chapterOpen, stageOpen, nextStage } from '../content/journey.js';
import { fmt } from '../util.js';
import { $, el, show } from './dom.js';

// ui: save, tr, audio, vib, setScreen, run and screen (getters), startRun
export function createJourney(ui) {
  const { save, tr, audio, vib, setScreen } = ui;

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
      b.onclick = () => ui.startRun('journey', { stage: sg });
      grid.append(b);
    }
  }
  $('journeyBtn').onclick = () => { audio.init(); audio.sfx.ui(); const s = STAGES.find((x) => stageOpen(save, x) && !(save.journey.stars[x.id] > 0)); if (s) jChapter = s.chapter; setScreen('journey'); };
  $('jBack').onclick = () => { audio.sfx.ui(); setScreen('title'); };

  // the over screen of a stage: stars (new ones glow), what they paid, and the way on
  function showStage(r) {
    const sg = ui.run.stage;
    $('oTitle').textContent = tr(r.won ? 'wonTitle' : r.timeUp ? 'timeUpTitle' : r.gaveUp ? 'gaveUpTitle' : 'gameOver');
    $('oTitle').classList.toggle('won', !!r.won);
    $('oTitle').classList.remove('turn');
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
      if (i < r.stars) setTimeout(() => { if (ui.screen === 'over') { audio.sfx.pick(i === 2 ? 'legendary' : 'rare'); vib(25); } }, 300 + i * 250);
    }
    const st = r.stage, parts = [`${tr('stageN', { n: sg.id })} · ${goalText(sg, Math.min(2, r.stars))}`];
    if (r.won) parts.unshift(tr('stageWon'));
    if (st.fresh) parts.push(tr('starsNew', { n: st.fresh, c: st.crystals }));
    if (st.chest) parts.push(tr('chapterChest'));
    $('oStageTxt').textContent = parts.join(' · ');
  }

  return { render: renderJourney, showStage, goalText, starStr };
}
