// The pause screen: the stage goal, the mutators, today's open missions and every power taken in this run (tap one
// for what it does).
import { PERK_BY_ID } from '../content/perks.js';
import { MUTATOR_BY_ID } from '../content/mutators.js';
import { MISSION_BY_ID } from '../content/missions.js';
import { fmt } from '../util.js';
import { $, el, show } from './dom.js';

// ui: tr, audio, journey; run (getter)
export function createPause(ui) {
  const { tr, audio } = ui;
  function render() {
    const run = ui.run;
    if (!run) return;
    const sg = run.stage, { goalText, starStr } = ui.journey;
    show('pGoal', !!sg);
    if (sg) $('pGoal').textContent = `${tr('stageN', { n: sg.id })} · ${starStr(run.stars)} · ${goalText(sg, Math.min(2, run.stars))}`;
    $('pMuts').textContent = run.mutators.map((id) => MUTATOR_BY_ID[id].icon).join(' ');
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
  return { render };
}
