// First meetings: the first time a hazard, boss or power-up shows up, a small card says what it is (one at a time).
import { writeSave } from '../save.js';
import { LEX_BY_ID, lexOf, NO_HINT } from '../content/lexicon.js';
import { $, el, show } from './dom.js';

// ui: save, tr, sz; run (getter)
export function createMeet(ui) {
  const { save, tr, sz } = ui;
  const met = new Set(save.met), queue = [];
  // a card counts as met once it was shown: what was still waiting when a run ended comes again
  const note = (id) => { met.add(id); save.met.push(id); writeSave(save); };
  let left = 0;

  function meet(id) {
    const run = ui.run;
    if (!id || !LEX_BY_ID[id] || met.has(id) || queue.includes(id) || !run || run.mode === 'tutorial') return;
    if (NO_HINT.includes(id)) note(id);
    else queue.push(id);
  }

  // once a frame: note what is on the field, show the next card, see through it when the player is under it
  function frame(dt) {
    const run = ui.run;
    for (const h of run.hazards) if (!met.has(lexOf(h)) && (h.entered || h.kind !== 'body' || h.arm > 0)) meet(lexOf(h));
    const card = $('meet');
    if ((left -= dt) <= 0) {
      if (!queue.length) show('meet', false);
      else {
        const id = queue.shift(), lx = LEX_BY_ID[id];
        note(id);
        $('meetIcon').textContent = lx.icon;
        $('meetName').textContent = '';
        $('meetName').append(el('em', null, tr('newThing')), tr(`lex.${id}.0`));
        $('meetTip').textContent = tr(`lex.${id}.1`);
        show('meet', false); void card.offsetWidth; show('meet', true);
        card.classList.toggle('top', run.player.y > sz().H * 0.5);
        left = 3.4;
      }
    }
    if (card.classList.contains('hidden')) return;
    const r = card.getBoundingClientRect(), p = run.player, m = 40;
    card.classList.toggle('faded', p.x > r.left - m && p.x < r.right + m && p.y > r.top - m && p.y < r.bottom + m);
  }

  // a new run: nothing from the last one
  function reset() { queue.length = 0; left = 0; show('meet', false); }

  // the save was changed elsewhere (another tab)
  function resync() { for (const id of save.met) met.add(id); }

  return { meet, frame, reset, resync };
}
