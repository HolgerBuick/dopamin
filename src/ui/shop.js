// The shop: permanent upgrades (tab 'up') and looks (tab 'style': skins, trails, final bursts) with a live
// preview where looks can be tried on before buying.
import { createRun, step } from '../game.js';
import { createRenderer } from '../render.js';
import { writeSave } from '../save.js';
import { META, metaCost, canBuyMeta, buyMeta, canAscend, ascend, ASCENT_BONUS } from '../content/meta.js';
import { burst } from '../fx.js';
import { SKINS, SKIN_BY_ID } from '../content/skins.js';
import { TRAILS } from '../content/trails.js';
import { DEATHS } from '../content/deaths.js';
import { fmt } from '../util.js';
import { $, el, show } from './dom.js';

// ui: what the shop needs from main.js (save, tr, audio, vib, sz, demo, checkAchievements)
export function createShop(ui) {
  const { save, tr, audio, vib, sz } = ui;
  let shopTab = 'up', tryOn = { skin: null, trail: null }; // tryOn: looks tried on in the preview, not bought

  function shopRow(icon, title, lines, btnText, { disabled = false, on = false, onClick, onTry, tried = false } = {}) {
    const row = el('div', 'mrow' + (tried ? ' tried' : '')), t = el('div', 't');
    // looks: tapping the row (not the button) tries it on in the preview
    if (onTry) row.onclick = (e) => { if (!e.target.closest('button')) { audio.sfx.ui(); onTry(); } };
    t.append(el('b', null, title), ...lines.map((l) => el('small', null, l)));
    // a price that can be paid now stands out from the ones still to save for
    const b = el('button', on ? 'on' : !disabled && btnText.includes('💎') ? 'buy' : null, btnText);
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
      ascentRow(list);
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
          ui.checkAchievements();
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
        onTry: () => { const { W, H } = sz(); d.play(ui.demo.fx, W / 2, H * 0.3, (SKIN_BY_ID[tryOn.skin || save.skin] || SKINS[0]).glow); },
        onClick: () => {
          if (!owned) { if (d.cost == null || save.crystals < d.cost) return; save.crystals -= d.cost; save.deaths.push(d.id); }
          save.death = d.id;
          const { W, H } = sz();
          d.play(ui.demo.fx, W / 2, H * 0.3, (SKIN_BY_ID[save.skin] || SKINS[0]).glow);
          bought();
          ui.checkAchievements();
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
          ui.checkAchievements();
        },
      }));
    }
  }
  // The ascent (content/meta.js): always shown as the far goal; a second tap within 3 s confirms it.
  let ascentArmed = 0;
  function ascentRow(list) {
    const n = save.prestige || 0, p = Math.round(ASCENT_BONUS * 100), ready = canAscend(save), armed = performance.now() < ascentArmed;
    const lines = [tr('ascentDesc', { p }), ready ? '' : tr('ascentLocked'), n ? tr('ascentNow', { n, p: p * n }) : ''].filter(Boolean);
    const row = shopRow(el('div', 'icon', '🌟'), tr('ascentTitle'), lines, tr(armed ? 'ascentSure' : 'ascentBtn'), {
      disabled: !ready, on: armed,
      onClick: () => {
        if (performance.now() >= ascentArmed) {
          ascentArmed = performance.now() + 3000; audio.sfx.ui(); vib(20); renderShop();
          setTimeout(() => { if (ui.screen === 'shop' && performance.now() >= ascentArmed) renderShop(); }, 3050); // the question is withdrawn
          return;
        }
        ascentArmed = 0;
        if (!ascend(save)) return;
        writeSave(save);
        audio.sfx.record(); vib([60, 40, 60, 40, 60, 40, 250]);
        ui.banner(tr('ascended', { n: save.prestige }), 'gold');
        const { W, H } = sz();
        for (const c of ['255,210,63', '255,61,139', '125,249,255']) burst(ui.demo.fx, W / 2, H * 0.4, c, 50, 460, 4);
        ui.checkAchievements();
        renderShop();
      },
    });
    row.classList.add('ascent');
    list.append(row);
  }

  $('tabUp').onclick = () => { shopTab = 'up'; audio.sfx.ui(); renderShop(); };
  $('tabStyle').onclick = () => { shopTab = 'style'; audio.sfx.ui(); renderShop(); };

  // The style preview in the shop: your figure with the chosen skin and trail flies a figure eight in a small box.
  const pvCanvas = $('stylePreview'), pvRenderer = createRenderer(pvCanvas, tr, null, { box: true });
  let pvRun = null;
  function drawPreview(dt, time) {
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


  return {
    render: renderShop,
    tab: (t) => { shopTab = t; },
    // trying on ends when the shop closes
    closed: () => { tryOn = { skin: null, trail: null }; },
    // called every frame while the shop is open
    frame: (dt, time) => { if (shopTab === 'style') drawPreview(dt, time); },
  };
}
