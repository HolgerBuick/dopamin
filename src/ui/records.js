// The trophies screen: trophies, the power codex, the encounters (hazards, bosses, power-ups met), the last
// runs as a chart and the lifetime statistics.
import { HISTORY } from '../save.js';
import { ACHIEVEMENTS } from '../content/achievements.js';
import { PERKS } from '../content/perks.js';
import { LEXICON } from '../content/lexicon.js';
import { totalStars } from '../content/journey.js';
import { fmt, fmtTime } from '../util.js';
import { $, el } from './dom.js';

// ui: save, tr, lang, audio and met (the ids of everything met so far)
export function createRecords(ui) {
  const { save, tr, lang, audio } = ui;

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
    $('lexCount').textContent = tr('lexCount', { n: LEXICON.filter((x) => ui.met.has(x.id)).length, m: LEXICON.length });
    for (const x of LEXICON) {
      const known = ui.met.has(x.id), t = el('div', `ctile ${x.kind}${known ? '' : ' unseen'}`);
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

  return { render: renderAchievements };
}
