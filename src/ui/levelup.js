// The power cards, and when they show. A level-up never stops the run: the ⚡ button waits until the player taps
// it or a natural break comes (a new zone, a boss beaten). In a quiet moment (game.js run.quiet: nothing dangerous
// near for TUNE.quietPick s) the button lights up – and in the first NEW_PICK_RUNS runs the cards open there by
// themselves (at most every TUNE.quietEvery s), as new players do not know the button yet and would end most runs
// before the first zone with every power unused. The start power and boss rush rewards open at once.
import { rollChoices, pickPerk, reroll } from '../game.js';
import { writeSave } from '../save.js';
import { PERKS, PERK_BY_ID } from '../content/perks.js';
import { TUNE } from '../config.js';
import { $, el, show } from './dom.js';

const NEW_PICK_RUNS = 5;

// ui: save, tr, audio, vib, setScreen, banner, resume; run and screen (getters)
export function createLevelUp(ui) {
  const { save, tr, audio, vib, setScreen, banner, resume } = ui;
  let choices = [], shownText = '';

  function open() {
    const run = ui.run;
    // the same cards until one is taken: putting them off and opening again is not a free reroll
    choices = run.offer ||= rollChoices(run);
    // the run stands still while the cards are open (game.js waitsForPick); several waiting powers count 1/2, 2/2 …
    if (!run.choosing) run.batch = run.pendingLevels;
    run.choosing = true;
    const of = run.batch > 1 ? ` · ${run.batch - run.pendingLevels + 1}/${run.batch}` : '';
    // the free start power first, then a boss rush reward, then the level-ups
    $('luTitle').textContent = (run.startPicks > 0 ? tr('startPerk') : run.bossPerks > 0 ? tr('bossPerk') : tr('levelUp', { n: run.level - run.pendingLevels + 1 })) + of;
    render();
    // a level-up that may wait can be put off again (a tap on ⚡ in the wrong moment); the start power and boss rewards cannot
    show('laterBtn', canLater());
    setScreen('levelup');
  }
  const canLater = () => !ui.run.startPicks && !ui.run.bossPerks;

  // back to the run without a choice: the ⚡ button keeps waiting
  function later() {
    if (ui.screen !== 'levelup' || !canLater()) return false;
    audio.sfx.ui();
    ui.run.choosing = false;
    ui.run.pickAt = ui.run.t; // the next quiet moment that opens the cards is a while away
    resume();
    return true;
  }
  $('laterBtn').onclick = later;

  // the legendary a power would open: its partner is taken, it is not, and the legendary is not taken yet
  function legendOpenedBy(id) {
    const run = ui.run;
    if (run.perks[id]) return null;
    return PERKS.find((p) => p.needs?.includes(id) && !run.perks[p.id] && p.needs.every((n) => n === id || run.perks[n])) || null;
  }

  function render() {
    const run = ui.run, box = $('cards');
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
  $('rerollBtn').onclick = () => { const c = reroll(ui.run); if (c) { choices = ui.run.offer = c; audio.sfx.ui(); render(); } };

  // a power taken: noted for the codex, with sound and vibration by its rarity
  function take(id) {
    const run = ui.run, def = PERK_BY_ID[id];
    const legend = legendOpenedBy(id);
    if (!pickPerk(run, id)) return false;
    run.offer = null;
    // a legendary is now waiting for the next level-up: say so, so the next level is something to look forward to
    if (legend) setTimeout(() => { if (ui.run && ui.screen === 'play') { banner(tr('legendReady'), 'gold'); audio.sfx.pick('epic'); vib([20, 30, 20, 30, 60]); } }, 900);
    if (!save.seen.includes(id)) { save.seen.push(id); writeSave(save); }
    audio.sfx.pick(def.rarity);
    vib(def.rarity === 'legendary' ? [40, 30, 40, 30, 40, 30, 200] : def.rarity === 'epic' ? [30, 40, 30, 40, 60] : 25);
    if (def.rarity === 'legendary') banner(tr('rarity.legendary').toUpperCase() + '!', 'gold');
    return true;
  }

  function choose(id) {
    if (!take(id)) return;
    const run = ui.run;
    if (run.pendingLevels > 0) open();
    else { run.choosing = false; run.pickAt = run.t; resume(); }
  }

  // once a frame while playing: the ⚡ button, and the moment the cards open by themselves
  function frame() {
    const run = ui.run;
    const waiting = run.pendingLevels > 0 && !run.over;
    if (!waiting) run.breakNow = false; // a break with nothing to choose does not count for later
    const calm = run.quiet >= TUNE.quietPick;
    const quiet = calm && save.runs < NEW_PICK_RUNS && run.t - (run.pickAt ?? -1e9) >= TUNE.quietEvery;
    $('pickBtn').classList.toggle('now', waiting && calm);
    if (waiting && (run.startPicks > 0 || run.bossPerks > 0 || run.breakNow || quiet)) { run.breakNow = false; show('pickBtn', false); open(); return; }
    const txt = waiting ? `⚡ ${tr('pickNow')}${run.pendingLevels > 1 ? ' ×' + run.pendingLevels : ''}` : '';
    if (txt !== shownText) { shownText = txt; show('pickBtn', waiting); $('pickBtn').textContent = txt; }
  }
  $('pickBtn').onclick = () => { if (ui.screen === 'play' && ui.run?.pendingLevels > 0) { audio.sfx.ui(); open(); } };

  function hide() { show('pickBtn', false); shownText = ''; }

  return { frame, later, hide };
}
