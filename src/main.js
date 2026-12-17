import * as R from './rules.js';

// ---------- texts ----------
const T = {
  de: { shop: 'Upgrades', open: '⚡ Upgrades', close: 'Schließen', pts: 'Dopamin', best: 'Bestes Combo', buy: 'Kaufen', max: 'Max', lvl: 'Stufe',
    rush: 'RAUSCH!', rushLeft: 'Rausch', hint: 'Tippe die Kugeln!',
    ms: { 10: 'Nett!', 25: 'Wow!', 50: 'Wahnsinn!', 100: 'LEGENDÄR!' },
    up: { finger: ['Fingerspitzen', '+1 Punkt pro Treffer'], rate: ['Kugelregen', 'Mehr Kugeln, schneller'], auto: ['Helferlein', 'Platzt Kugeln von selbst'],
      combo: ['Kettenreaktion', 'Jede Combo-Stufe zählt mehr'], gold: ['Glückspilz', 'Mehr goldene Kugeln (×25)'], meter: ['Rauschfänger', 'Rausch-Leiste füllt sich schneller'] } },
  en: { shop: 'Upgrades', open: '⚡ Upgrades', close: 'Close', pts: 'Dopamine', best: 'Best combo', buy: 'Buy', max: 'Max', lvl: 'Lv',
    rush: 'RUSH!', rushLeft: 'Rush', hint: 'Tap the orbs!',
    ms: { 10: 'Nice!', 25: 'Wow!', 50: 'Insane!', 100: 'LEGENDARY!' },
    up: { finger: ['Fingertips', '+1 point per pop'], rate: ['Orb shower', 'More orbs, faster'], auto: ['Little helper', 'Pops orbs on its own'],
      combo: ['Chain reaction', 'Each combo step counts more'], gold: ['Lucky charm', 'More golden orbs (×25)'], meter: ['Rush catcher', 'Rush bar fills faster'] } },
};
const L = T[(navigator.language || 'de').startsWith('de') ? 'de' : 'en'];
document.documentElement.lang = (navigator.language || 'de').startsWith('de') ? 'de' : 'en';

// ---------- state & save ----------
const KEY = 'dopamin.save';
let S = R.newState();
try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.v === 1) S = Object.assign(R.newState(), s, { combo: 0, rush: 0 }); } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
setInterval(save, 5000);
document.addEventListener('visibilitychange', save);

// ---------- dom ----------
const $ = (id) => document.getElementById(id);
const cv = $('c'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() { DPR = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = W * DPR; cv.height = H * DPR; ctx.setTransform(DPR, 0, 0, DPR, 0, 0); }
addEventListener('resize', resize); resize();
$('open').textContent = L.open; $('close').textContent = L.close; $('shopTitle').textContent = L.shop;

// ---------- audio (made in code, no files) ----------
let ac = null, muted = localStorage.getItem('dopamin.mute') === '1';
$('mute').textContent = muted ? '🔇' : '🔊';
$('mute').onclick = () => { muted = !muted; localStorage.setItem('dopamin.mute', muted ? '1' : '0'); $('mute').textContent = muted ? '🔇' : '🔊'; };
function tone(freq, dur, type = 'sine', vol = 0.12, slideTo) {
  if (muted || !ac) return;
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
}
const hz = (n) => 261.63 * Math.pow(2, n / 12);
const sfxPop = (combo) => { const f = hz(R.noteFor(combo)); tone(f, 0.18, 'sine', 0.16); tone(f * 2, 0.1, 'triangle', 0.05); };
const sfxGold = () => [0, 4, 7, 12, 16].forEach((n, i) => setTimeout(() => tone(hz(n + 12), 0.2, 'triangle', 0.12), i * 55));
const sfxRush = () => tone(180, 0.7, 'sawtooth', 0.1, 1400);
const sfxMiss = () => tone(220, 0.25, 'sine', 0.08, 90);
const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch {} };

// ---------- world ----------
const orbs = [], parts = [], texts = [];
let shake = 0, flash = 0, spawnT = 0, autoT = 0, comboT = 0, bannerT = 0, hue0 = 270, lastMs = 0;

function spawnOrb() {
  const golden = Math.random() < R.goldenChance(S);
  const r = golden ? 30 : 26 + Math.random() * 20;
  orbs.push({ x: r + Math.random() * (W - 2 * r), y: H + r, r, vy: -(70 + Math.random() * 60 + Math.min(S.pops / 40, 60)), ph: Math.random() * 6, hue: golden ? 48 : Math.random() * 360, golden });
}
function burst(x, y, hue, n, speed = 260) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = speed * (0.3 + Math.random());
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: 0.5 + Math.random() * 0.5, max: 1, hue: hue + Math.random() * 40 - 20, s: 2 + Math.random() * 4 }); }
}
function floatText(x, y, str, color = '#fff', size = 22) { texts.push({ x, y, str, color, size, life: 0.9 }); }
function banner(str) { const b = $('banner'); b.textContent = str; bannerT = 1; }

function pop(o, byHelper) {
  const i = orbs.indexOf(o); if (i < 0) return;
  orbs.splice(i, 1);
  if (!byHelper) { S.combo++; comboT = 2.5; if (S.combo > S.best) S.best = S.combo; }
  const v = R.popValue(S, o.golden);
  S.points += v; S.total += v; S.pops++;
  burst(o.x, o.y, o.hue, o.golden ? 50 : 14 + Math.min(S.combo, 20), o.golden ? 420 : 260);
  floatText(o.x, o.y - o.r, '+' + R.fmt(v), o.golden ? '#ffd23f' : '#fff', o.golden ? 34 : 20 + Math.min(S.combo / 3, 14));
  if (o.golden) { sfxGold(); shake = 14; flash = 0.5; buzz([20, 30, 40]); } else { sfxPop(byHelper ? 0 : S.combo); buzz(8); shake = Math.max(shake, 2 + Math.min(S.combo / 6, 6)); }
  if (!byHelper && L.ms[S.combo] && S.combo > lastMs) { banner(L.ms[S.combo]); flash = 0.6; shake = 16; lastMs = S.combo; buzz(60); }
  if (S.rush <= 0) { S.meter += R.meterGain(S) * (o.golden ? 5 : 1); if (S.meter >= 1) { S.meter = 0; S.rush = 8; banner(L.rush); sfxRush(); flash = 0.8; shake = 20; buzz([50, 40, 50, 40, 90]); } }
  render();
}

function tap(x, y) {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch {} }
  if (ac && ac.state === 'suspended') ac.resume();
  $('sub').textContent = '';
  let hit = null;
  for (const o of orbs) if (Math.hypot(o.x - x, o.y - y) <= o.r + 10 && (!hit || o.y < hit.y)) hit = o;
  if (hit) pop(hit);
  else burst(x, y, hue0, 4, 90);
}
cv.addEventListener('pointerdown', (e) => { e.preventDefault(); tap(e.clientX, e.clientY); });

// ---------- shop ----------
function renderShop() {
  const list = $('list'); list.textContent = '';
  for (const u of R.UPGRADES) {
    const l = R.lvl(S, u.id), maxed = l >= u.max, [name, desc] = L.up[u.id];
    const row = document.createElement('div'); row.className = 'row';
    const t = document.createElement('div'); t.className = 't';
    const b = document.createElement('b'); b.textContent = `${name} · ${L.lvl} ${l}`;
    const sm = document.createElement('small'); sm.textContent = desc; t.append(b, sm);
    const btn = document.createElement('button');
    btn.textContent = maxed ? L.max : R.fmt(R.upgradeCost(u.id, l)); btn.disabled = maxed || !R.canBuy(S, u.id);
    btn.onclick = () => { if (R.buy(S, u.id)) { tone(hz(12), 0.12, 'triangle', 0.14); tone(hz(19), 0.2, 'triangle', 0.1); buzz(15); renderShop(); render(); save(); } };
    row.append(t, btn); list.append(row);
  }
}
$('open').onclick = () => { renderShop(); $('shop').classList.add('open'); };
$('close').onclick = () => $('shop').classList.remove('open');

// ---------- hud ----------
function render() {
  $('pts').textContent = R.fmt(S.points);
  $('combo').textContent = S.combo >= 2 ? `×${R.comboFactor(S).toFixed(1)} · ${S.combo}` : '';
  $('fill').style.width = (S.rush > 0 ? (S.rush / 8) * 100 : S.meter * 100) + '%';
  $('sub').textContent = $('sub').textContent || (S.pops === 0 ? L.hint : S.rush > 0 ? `${L.rushLeft} ${S.rush.toFixed(1)}s` : `${L.best}: ${S.best}`);
  if ($('shop').classList.contains('open') && Math.random() < 0.1) renderShop();
}

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05); last = now;
  hue0 = (hue0 + dt * (S.rush > 0 ? 200 : 8)) % 360;

  spawnT -= dt * 1000;
  if (spawnT <= 0) { spawnT = R.spawnInterval(S) * (0.6 + Math.random() * 0.8); spawnOrb(); }
  autoT += R.autoPerSecond(S) * dt;
  while (autoT >= 1) { autoT -= 1; const o = orbs.find((q) => q.y < H - 40); if (o) pop(o, true); }

  if (S.rush > 0) { S.rush -= dt; if (S.rush <= 0) { S.rush = 0; $('sub').textContent = ''; } }
  if (S.combo > 0) { comboT -= dt; if (comboT <= 0) { S.combo = 0; lastMs = 0; } }

  for (let i = orbs.length - 1; i >= 0; i--) {
    const o = orbs[i]; o.y += o.vy * dt; o.ph += dt * 2; o.x += Math.sin(o.ph) * 18 * dt;
    if (o.y < -o.r) { orbs.splice(i, 1); if (S.combo > 4) { sfxMiss(); } S.combo = 0; lastMs = 0; }
  }
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; } p.vy += 500 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  for (let i = texts.length - 1; i >= 0; i--) { const t = texts[i]; t.life -= dt; t.y -= 50 * dt; if (t.life <= 0) texts.splice(i, 1); }
  shake = Math.max(0, shake - dt * 40); flash = Math.max(0, flash - dt * 2.5);

  draw(); render();
  if (bannerT > 0) { bannerT = Math.max(0, bannerT - dt * 1.2); const b = $('banner'); b.style.opacity = Math.min(1, bannerT * 2); b.style.transform = `scale(${1 + (1 - bannerT) * 0.5})`; }
  requestAnimationFrame(frame);
}

function draw() {
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  const rush = S.rush > 0;
  g.addColorStop(0, `hsl(${hue0},${rush ? 70 : 45}%,${rush ? 20 : 10}%)`);
  g.addColorStop(1, `hsl(${(hue0 + 60) % 360},${rush ? 70 : 50}%,${rush ? 14 : 7}%)`);
  ctx.fillStyle = g; ctx.fillRect(-20, -20, W + 40, H + 40);

  for (const o of orbs) {
    const grd = ctx.createRadialGradient(o.x - o.r * 0.35, o.y - o.r * 0.4, o.r * 0.1, o.x, o.y, o.r);
    grd.addColorStop(0, `hsl(${o.hue},100%,85%)`); grd.addColorStop(1, `hsl(${o.hue},90%,${o.golden ? 50 : 55}%)`);
    ctx.shadowColor = `hsl(${o.hue},100%,60%)`; ctx.shadowBlur = o.golden ? 30 : 14;
    ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, 6.283); ctx.fill();
    if (o.golden) { ctx.strokeStyle = '#fff8'; ctx.lineWidth = 2; ctx.setLineDash([5, 7]); ctx.lineDashOffset = -o.ph * 10; ctx.beginPath(); ctx.arc(o.x, o.y, o.r + 6, 0, 6.283); ctx.stroke(); ctx.setLineDash([]); }
  }
  ctx.shadowBlur = 0;
  for (const p of parts) { ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = `hsl(${p.hue},100%,65%)`; ctx.fillRect(p.x, p.y, p.s, p.s); }
  ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  for (const t of texts) { ctx.globalAlpha = Math.min(1, t.life * 1.5); ctx.font = `800 ${t.size}px system-ui,sans-serif`; ctx.lineWidth = 4; ctx.strokeStyle = '#000a'; ctx.strokeText(t.str, t.x, t.y); ctx.fillStyle = t.color; ctx.fillText(t.str, t.x, t.y); }
  ctx.globalAlpha = 1;
  ctx.restore();
  if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash * 0.35})`; ctx.fillRect(0, 0, W, H); }
}

for (let i = 0; i < 4; i++) { spawnOrb(); orbs[i].y = H * (0.3 + i * 0.15); }
requestAnimationFrame(frame);
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && location.hostname !== 'localhost') navigator.serviceWorker.register('sw.js').catch(() => {});
