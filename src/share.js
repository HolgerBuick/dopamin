// Sharing: links (with a challenge to beat a score), and the picture that goes with a shared result.
// A challenge link carries the score to beat (c), the mode (m: n = normal, d = daily run, r = boss rush, b = blitz, w = weekly challenge with its week in w) and the day of a daily
// run (d) – nothing about the player. The friend who opens it sees the challenge on the title screen.
import { qrMatrix, drawQR } from './qr.js';
import { fmt, fmtTime } from './util.js';
import { WEEK } from './content/weekly.js';
import { MODES } from './content/modes.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// base: the game's address without query (location.origin + location.pathname in the browser)
export function challengeLink(base, { score, mode = 'normal', day, week } = {}) {
  if (!score) return base;
  const p = new URLSearchParams({ c: String(Math.round(score)), m: (MODES[mode] || MODES.normal).link });
  if (mode === 'daily' && day) p.set('d', day);
  if (mode === 'weekly' && week) p.set('w', week);
  return `${base}?${p}`;
}

// The challenge in a link's query, or null. Anything odd is ignored.
export function parseChallenge(search) {
  const p = new URLSearchParams(search || '');
  const score = Number(p.get('c'));
  if (!Number.isInteger(score) || score <= 0 || score > 1e9) return null;
  const daily = p.get('m') === 'd' && DAY.test(p.get('d') || '');
  const weekly = p.get('m') === 'w' && WEEK.test(p.get('w') || '');
  if (weekly) return { score, mode: 'weekly', day: null, week: p.get('w') };
  const m = p.get('m'), other = { r: 'rush', b: 'blitz' };
  return { score, mode: daily ? 'daily' : Object.prototype.hasOwnProperty.call(other, m) ? other[m] : 'normal', day: daily ? p.get('d') : null };
}

// The picture for sharing (1080×1350, portrait like a phone post): logo, score, a few numbers, QR code of the link.
// r: { score, record, zone, maxCombo, time, level } of a run, or null for a plain invitation with the best score.
export function drawCard(canvas, { r, best, link, tr, zoneName }) {
  const W = 1080, H = 1350, ctx = canvas.getContext('2d');
  canvas.width = W; canvas.height = H;
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#1a0b33'); bg.addColorStop(1, '#0b0716');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // neon grid
  ctx.strokeStyle = 'rgba(140,90,255,0.12)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 72) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = 0; y <= H; y += 72) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
  // glowing dots like sparks
  for (let i = 0; i < 26; i++) {
    const x = (i * 397) % W, y = (i * 613) % H, g = ctx.createRadialGradient(x, y, 0, x, y, 40);
    g.addColorStop(0, i % 3 ? 'rgba(80,255,200,0.5)' : 'rgba(255,210,63,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x - 40, y - 40, 80, 80);
  }
  const font = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
  ctx.textAlign = 'center';
  const logo = ctx.createLinearGradient(240, 0, 840, 0);
  logo.addColorStop(0, '#ff3d8b'); logo.addColorStop(1, '#ffd23f');
  ctx.font = `900 150px ${font}`; ctx.fillStyle = logo;
  ctx.shadowColor = 'rgba(255,61,139,0.8)'; ctx.shadowBlur = 40;
  ctx.fillText('DOPAMIN', W / 2, 230);
  ctx.shadowBlur = 0;
  ctx.font = `600 44px ${font}`; ctx.fillStyle = '#cfc4f2';
  ctx.fillText(tr('tagline'), W / 2, 300);

  const score = r ? r.score : best;
  ctx.font = `800 48px ${font}`; ctx.fillStyle = '#ffffff';
  ctx.fillText(r ? (r.record ? tr('newRecord') : tr('cardScore')) : tr('cardBest'), W / 2, 420);
  ctx.font = `900 210px ${font}`; ctx.fillStyle = '#ffd23f';
  ctx.shadowColor = 'rgba(255,210,63,0.7)'; ctx.shadowBlur = 50;
  ctx.fillText(fmt(score), W / 2, 610);
  ctx.shadowBlur = 0;
  if (r) {
    const items = [[tr('zone'), r.zone > 1 ? `${r.zone} · ${zoneName}` : '1'], [tr('maxCombo'), String(r.maxCombo)], [tr('time'), fmtTime(r.time)], [tr('level'), String(r.level)]];
    items.forEach(([k, v], i) => {
      const x = 150 + (i % 2) * 520, y = 720 + Math.floor(i / 2) * 110;
      ctx.textAlign = 'left';
      ctx.font = `600 34px ${font}`; ctx.fillStyle = '#a89cd0'; ctx.fillText(k, x, y);
      ctx.font = `800 46px ${font}`; ctx.fillStyle = '#ffffff'; ctx.fillText(v, x, y + 52);
    });
    ctx.textAlign = 'center';
  }
  // the challenge and the QR code
  ctx.font = `900 56px ${font}`; ctx.fillStyle = '#ff3d8b';
  ctx.fillText(tr('cardBeat'), W / 2, r ? 975 : 820);
  const qs = 250, qx = W / 2 - qs / 2, qy = r ? 1010 : 880;
  ctx.fillStyle = '#ffffff'; roundRect(ctx, qx - 14, qy - 14, qs + 28, qs + 28, 24); ctx.fill();
  drawQR(ctx, qrMatrix(link), qx, qy, qs);
  ctx.font = `600 30px ${font}`; ctx.fillStyle = '#a89cd0';
  ctx.fillText(link.replace(/^https?:\/\//, '').replace(/\?.*$/, ''), W / 2, H - 18);
  return canvas;
}

function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
