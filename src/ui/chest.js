// The chest: the bar on the over screen, and the chest screen (three taps open it; more full chests open one
// after another).
import { writeSave } from '../save.js';
import { CHEST_GOAL, chestsReady, openChest } from '../content/chest.js';
import { TRAILS } from '../content/trails.js';
import { DEATH_BY_ID } from '../content/deaths.js';
import { burst } from '../fx.js';
import { fmt } from '../util.js';
import { $, show } from './dom.js';

// ui: save, tr, audio, vib, setScreen, checkAchievements, run and demo (getters)
export function createChest(ui) {
  const { save, tr, audio, vib, setScreen } = ui;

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
    const fxRun = ui.run || ui.demo;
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
    ui.checkAchievements();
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
    if (chestFrom === 'over' && ui.run?.result) { setScreen('over'); chestRow(save.chest, true); $('oCrystals').textContent = `💎 ${fmt(save.crystals)}`; }
    else setScreen('title');
  };
  $('oChestBtn').onclick = () => startChest('over');
  $('tChestBtn').onclick = () => startChest('title');

  return { open: startChest, row: chestRow, label: chestLabel };
}
