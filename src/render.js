// Draws a run on the canvas: background, sparks, hazards, player, effects and the in-game HUD.
// Glows are pre-rendered sprites drawn additively ('lighter'): cheap enough for phones.
import { fmt } from './util.js';
import { multiplier, paceAt, ghostAt } from './game.js';
import { SKINS } from './content/skins.js';
import { ZONES, zoneOf } from './content/zones.js';
import { metricOf } from './content/journey.js';
import { POWER_BY_ID } from './content/powerups.js';

const TAU = Math.PI * 2;
const COL = {
  player: '125,249,255', od: '255,214,120', spark: '80,255,200', gold: '255,210,63',
  drifter: '255,55,85', swarm: '255,90,90', chaser: '255,140,40', giant: '190,70,255',
  laser: '255,50,80', ring: '255,60,140', fragile: '130,180,255', bullet: '255,90,200', seeker: '190,90,255', bouncer: '255,170,40', orbiter: '255,70,200', wall: '150,120,255',
  mine: '255,120,60', zigzag: '255,105,180', snake: '120,255,110', meteor: '255,150,50', splitter: '255,70,110',
};
const easeOut = (k) => 1 - (1 - k) * (1 - k);
const DEFAULT_SKIN = SKINS[0];

// box: the canvas is a small box on the page (the style preview), not the whole screen
export function createRenderer(canvas, tr, probe, { box = false } = {}) {
  const ctx = canvas.getContext('2d');
  let W = 1, H = 1, DPR = 1, top = 0;
  const sprites = new Map();

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = box ? canvas.clientWidth || 340 : window.innerWidth; H = box ? canvas.clientHeight || 120 : window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    top = probe ? parseFloat(getComputedStyle(probe).paddingTop) || 0 : 0;
  }

  function glow(c) {
    let s = sprites.get(c);
    if (s) return s;
    s = document.createElement('canvas');
    s.width = s.height = 64;
    const g = s.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, `rgba(${c},0.9)`); gr.addColorStop(0.3, `rgba(${c},0.35)`); gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    sprites.set(c, s);
    return s;
  }
  function g(c, x, y, r, a = 1) { ctx.globalAlpha = a; ctx.drawImage(glow(c), x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1; }
  function line(h, style, w) { ctx.strokeStyle = style; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(h.x1, h.y1); ctx.lineTo(h.x2, h.y2); ctx.stroke(); }
  function circle(x, y, r, style, w) { ctx.strokeStyle = style; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, TAU); ctx.stroke(); }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
  function spiky(x, y, r, rot) {
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = rot + (i * TAU) / 16, rr = i % 2 ? r * 0.72 : r * 1.1;
      ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
  }
  const blink = (s) => s.life < 1.5 && Math.floor(s.life * 10) % 2 === 0;
  const flicker = (p, time) => p.inv > 0 && Math.floor(time * 18) % 2 === 0;
  const bodyColor = (h, od) => (h.bounty ? COL.gold : od ? COL.fragile : COL[h.type] || COL.drifter);

  // run.skin (from content/skins.js) decides how the player looks. calm: less shaking and flashing.
  function draw(run, { time = 0, pulse = 0, hud = false, calm = false } = {}) {
    const fx = run.fx, od = run.od > 0;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.lineCap = 'round';
    const hue = (time * 90) % 360, zc = zoneColors(run);
    ctx.fillStyle = od ? `hsl(${hue},55%,9%)` : `rgb(${zc.bg})`;
    ctx.fillRect(0, 0, W, H);
    sky(run, time, od ? null : zc.grid);

    ctx.save();
    const shake = fx.shake * (calm ? 0.25 : 1);
    if (shake > 0.3) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    grid(time, pulse, od, hue, zc.grid);

    // additive pass: everything that glows
    ctx.globalCompositeOperation = 'lighter';
    for (const s of run.sparks) if (!blink(s)) g(s.gold ? COL.gold : COL.spark, s.x, s.y, (s.gold ? 30 : 18) * Math.min(1, s.born * 5), 0.9);
    for (const h of run.hazards) hazardGlow(h, od);
    for (const q of run.pickups || []) if (!blink(q)) g(POWER_BY_ID[q.id].color, q.x, q.y, 46 + 6 * Math.sin(time * 6), 0.9);
    if (run.boss) g(run.boss.def.color, run.boss.x, run.boss.y, run.boss.r * 2.6, run.boss.hurt > 0 ? 1 : 0.7);
    if (!run.demo || run.showcase) playerGlow(run, time);
    for (const q of fx.parts) { if (q.delay > 0) continue; ctx.globalAlpha = Math.max(0, q.life / q.max); ctx.fillStyle = `rgb(${q.color})`; ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size); }
    ctx.globalAlpha = 1;
    for (const r of fx.rings) { const k = 1 - r.life / r.max; circle(r.x, r.y, r.maxR * easeOut(k), `rgba(${r.color},${(1 - k) * 0.9})`, r.width * (1 - k) + 1); }

    // solid pass
    ctx.globalCompositeOperation = 'source-over';
    for (const s of run.sparks) if (!blink(s)) diamond(s);
    for (const h of run.hazards) hazardShape(h, od, time);
    for (const q of run.pickups || []) if (!blink(q)) pickup(q, time);
    if (run.boss) bossShape(run, run.boss, time);
    if (run.ghost?.track && !run.over) ghost(run, time);
    if (!run.demo || run.showcase) playerShape(run, time);
    if (!run.demo && !run.over) extras(run, time);
    texts(fx);
    ctx.restore();

    if (run.mods.dark && !run.demo) darkness(run);
    overlays(run, time, calm);
    if (hud) drawHud(run, time);
  }

  // The zone's colours; right after a zone change they blend over from the last zone's.
  function zoneColors(run) {
    const z = zoneOf(run.zone || 0), k = Math.min(1, ((run.t || 0) - (run.zoneStart ?? -10)) / 1.5);
    if (k >= 1 || !run.zone) return z;
    const a = zoneOf(run.zone - 1), mix = (x, y) => x.split(',').map((v, i) => Math.round(+v + (y.split(',')[i] - v) * k)).join(',');
    return { bg: mix(a.bg, z.bg), grid: mix(a.grid, z.grid) };
  }

  // Behind the grid: two soft clouds of the zone's colour and a few stars drifting at different depths.
  // (Positions come from the index, so there is nothing to keep or update.)
  function sky(run, time, color) {
    const R = Math.max(W, H) * 0.6;
    if (color) {
      const c = zoneOf(run.zone || 0).grid; // the zone's own colour: blended ones would make a new sprite every frame
      g(c, W * (0.2 + 0.08 * Math.sin(time * 0.11)), H * 0.24, R, 0.16);
      g(c, W * (0.85 + 0.07 * Math.cos(time * 0.09)), H * 0.78, R * 0.85, 0.12);
    }
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 46; i++) {
      const depth = 1 + (i % 3), x = (i * 97.31) % W, y = ((i * 211.7 + time * 9 * depth * (run.od > 0 ? 6 : 1)) % (H + 20)) - 10;
      ctx.globalAlpha = (0.1 + 0.07 * depth) * (0.75 + 0.25 * Math.sin(time * 2 + i));
      ctx.fillRect(x, y, depth * 0.9, depth * (run.od > 0 ? 5 : 0.9));
    }
    ctx.globalAlpha = 1;
  }

  function grid(time, pulse, od, hue, gc = ZONES[0].grid) {
    const s = 44, off = (time * 26) % s;
    ctx.strokeStyle = od ? `hsla(${hue},90%,60%,${0.1 + pulse * 0.15})` : `rgba(${gc},${0.07 + pulse * 0.1})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = (W / 2) % s; x < W; x += s) { ctx.moveTo(x, -20); ctx.lineTo(x, H + 20); }
    for (let y = off - s; y < H + s; y += s) { ctx.moveTo(-20, y); ctx.lineTo(W + 20, y); }
    ctx.stroke();
  }

  function diamond(s) {
    const r = (s.gold ? 10 : 7) * Math.min(1, s.born * 5);
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot);
    ctx.fillStyle = s.gold ? '#ffe680' : '#b9ffe9';
    ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.7, 0); ctx.lineTo(0, r); ctx.lineTo(-r * 0.7, 0); ctx.closePath(); ctx.fill();
    // a lit facet: it glitters as it turns
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(0, 0); ctx.lineTo(-r * 0.7, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function hazardGlow(h, od) {
    if (h.kind === 'body' && h.arm > 0) return;
    if (h.kind === 'body') g(bodyColor(h, od), h.x, h.y, h.r * 2.8, 0.8);
    else if (h.kind === 'laser' && h.t >= h.warn) {
      const k = Math.max(0, 1 - (h.t - h.warn) / h.on);
      line(h, `rgba(${COL.laser},${0.3 * k})`, h.w * 3);
      line(h, `rgba(${COL.laser},${0.85 * k})`, h.w);
      line(h, `rgba(255,255,255,${k})`, h.w * 0.35);
    } else if (h.kind === 'ring' && h.t >= h.warn) {
      const k = 1 - (h.R / h.maxR) * 0.5;
      circle(h.x, h.y, h.R, `rgba(${COL.ring},${0.35 * k})`, h.w * 3);
      circle(h.x, h.y, h.R, `rgba(${COL.ring},${0.9 * k})`, h.w);
      circle(h.x, h.y, h.R, `rgba(255,255,255,${0.9 * k})`, 2);
    }
  }

  // the light rim of an enemy: sharp edges against glow and background
  function rim() { ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.5; ctx.stroke(); }

  function hazardShape(h, od, time) {
    if (h.kind === 'body') {
      ctx.fillStyle = `rgb(${bodyColor(h, od)})`;
      if (h.bounty) {
        // the bounty: a golden coin with a star; the ring around it shows how long it stays
        const k = Math.max(0, h.stay / (h.stay0 || 8)), pulse = 1 + 0.08 * Math.sin(time * 12);
        circle(h.x, h.y, h.r + 9, 'rgba(255,210,63,0.25)', 3);
        if (k > 0) { ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(h.x, h.y, h.r + 9, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke(); }
        ctx.beginPath(); ctx.arc(h.x, h.y, h.r * pulse, 0, TAU); ctx.fill();
        ctx.fillStyle = '#7a4a00'; ctx.font = `900 ${Math.round(h.r * 1.3)}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (h.split) ctx.font = `900 ${Math.round(h.r * 0.95)}px system-ui,sans-serif`;
        ctx.fillText(h.split ? '×3' : '★', h.x, h.y + 1); ctx.textBaseline = 'alphabetic';
      } else if (h.type === 'wall') {
        // a block of a wall
        ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(Math.PI / 4);
        roundRect(-h.r * 0.85, -h.r * 0.85, h.r * 1.7, h.r * 1.7, 3); ctx.fill(); rim();
        ctx.restore();
      } else if (h.type === 'chaser') {
        ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(Math.atan2(h.vy, h.vx));
        ctx.beginPath(); ctx.moveTo(h.r * 1.6, 0); ctx.lineTo(-h.r, h.r); ctx.lineTo(-h.r * 0.4, 0); ctx.lineTo(-h.r, -h.r); ctx.closePath(); ctx.fill(); rim();
        ctx.restore();
      } else if (h.type === 'bouncer') {
        // a turning square with a dot per bounce left
        ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(h.spin || 0);
        roundRect(-h.r, -h.r, h.r * 2, h.r * 2, 4); ctx.fill(); rim();
        ctx.fillStyle = 'rgba(25,0,12,0.6)';
        for (let i = 0; i < (h.bounces || 0); i++) { ctx.beginPath(); ctx.arc((i - 1) * 6, 0, 2.2, 0, TAU); ctx.fill(); }
        ctx.restore();
      } else if (h.arm > 0) {
        // the meteor's warning: a dashed line where it will fall and a target mark
        const a = 0.35 + 0.35 * Math.sin(time * 30);
        ctx.setLineDash([10, 10]); ctx.lineDashOffset = -time * 80;
        line({ x1: h.x, y1: 0, x2: h.x, y2: H }, `rgba(${COL.meteor},${a})`, 2);
        ctx.setLineDash([]);
        ctx.fillStyle = `rgba(${COL.meteor},${0.5 + a})`;
        ctx.beginPath(); ctx.moveTo(h.x, 14); ctx.lineTo(h.x - 9, 2); ctx.lineTo(h.x + 9, 2); ctx.closePath(); ctx.fill();
      } else if (h.type === 'meteor') {
        // a hot rock with a tail
        const g2 = ctx.createLinearGradient(h.x, h.y - 70, h.x, h.y);
        g2.addColorStop(0, `rgba(${COL.meteor},0)`); g2.addColorStop(1, `rgba(${COL.meteor},0.7)`);
        ctx.fillStyle = g2; ctx.beginPath(); ctx.moveTo(h.x - h.r * 0.7, h.y); ctx.lineTo(h.x, h.y - 70); ctx.lineTo(h.x + h.r * 0.7, h.y); ctx.fill();
        ctx.fillStyle = `rgb(${bodyColor(h, od)})`;
        spiky(h.x, h.y, h.r, h.spin || 0); ctx.fill(); rim();
      } else if (h.type === 'splitter') {
        if (h.shard) {
          // a shard: a small arrow head flying outwards
          ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(Math.atan2(h.vy, h.vx));
          ctx.beginPath(); ctx.moveTo(h.r * 1.5, 0); ctx.lineTo(-h.r, h.r * 0.9); ctx.lineTo(-h.r, -h.r * 0.9); ctx.closePath(); ctx.fill();
          ctx.restore();
        } else {
          // the core: a hexagon with six notches that blinks faster and swells before it bursts
          const k = h.entered ? Math.min(1, 1 - h.burstIn / h.burst0) : 0, on = k > 0 && Math.sin(time * (10 + k * 34)) > 0;
          const rr = h.r * (1 + 0.18 * k);
          ctx.fillStyle = on ? '#ffffff' : `rgb(${bodyColor(h, od)})`;
          ctx.beginPath();
          for (let i = 0; i < 12; i++) { const a = (h.spin || 0) * 0.5 + (i * TAU) / 12, q = i % 2 ? 0.72 : 1; ctx[i ? 'lineTo' : 'moveTo'](h.x + Math.cos(a) * rr * q, h.y + Math.sin(a) * rr * q); }
          ctx.closePath(); ctx.fill(); rim();
          ctx.fillStyle = 'rgba(40,0,14,0.6)'; ctx.beginPath(); ctx.arc(h.x, h.y, rr * 0.35, 0, TAU); ctx.fill();
        }
      } else if (h.type === 'mine') {
        // blinks faster as the fuse burns; the dashed circle shows how far the blast reaches
        const k = 1 - h.fuse / h.maxFuse, on = Math.sin(time * (8 + k * 30)) > 0;
        ctx.setLineDash([6, 6]); ctx.lineDashOffset = time * 30;
        circle(h.x, h.y, h.blast, `rgba(${COL.mine},${0.2 + 0.5 * k})`, 2);
        ctx.setLineDash([]);
        ctx.fillStyle = on ? '#ffffff' : `rgb(${bodyColor(h, od)})`;
        spiky(h.x, h.y, h.r * (1 + 0.15 * k), h.spin || 0); ctx.fill(); rim();
      } else if (h.type === 'zigzag') {
        // where it will be: a dotted line of its next half second
        const s = h.snake;
        ctx.globalAlpha = 0.45;
        for (let k = 1; k <= 5; k++) {
          const t = k * 0.11, w = Math.sin((s.t + t) * s.f - s.ph) * s.amp;
          ctx.beginPath(); ctx.arc(s.bx + s.vx * t + s.px * w, s.by + s.vy * t + s.py * w, 3, 0, TAU); ctx.fill();
        }
        ctx.globalAlpha = 1;
        // a double arrow head pointing the way it travels
        ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(Math.atan2(s.vy, s.vx));
        for (const x of [0, -h.r]) { ctx.beginPath(); ctx.moveTo(x + h.r * 1.2, 0); ctx.lineTo(x - h.r * 0.4, h.r); ctx.lineTo(x + h.r * 0.1, 0); ctx.lineTo(x - h.r * 0.4, -h.r); ctx.closePath(); ctx.fill(); rim(); }
        ctx.restore();
      } else if (h.snake) {
        ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, TAU); ctx.fill(); rim();
        if (h.head) { ctx.fillStyle = '#10200c'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(h.x + Math.sign(h.snake.vx) * 4, h.y + s * 4, 2.2, 0, TAU); ctx.fill(); } }
      } else {
        if (h.orbit) circle(h.orbit.cx, h.orbit.cy, h.orbit.R, `rgba(${COL.orbiter},0.12)`, 2);
        spiky(h.x, h.y, h.r, h.spin || 0); ctx.fill(); rim();
        ctx.fillStyle = 'rgba(25,0,12,0.55)'; ctx.beginPath(); ctx.arc(h.x, h.y, h.r * 0.45, 0, TAU); ctx.fill();
      }
    } else if (h.kind === 'laser' && h.t < h.warn) {
      const k = h.t / h.warn, a = 0.35 + 0.35 * Math.sin(time * 40);
      ctx.setLineDash([10, 8]); ctx.lineDashOffset = -time * 60;
      line(h, `rgba(${COL.laser},${a})`, 1 + k * 3);
      ctx.setLineDash([]);
    } else if (h.kind === 'ring' && h.t < h.warn) {
      const a = 0.3 + 0.3 * Math.sin(time * 30);
      ctx.setLineDash([8, 8]); ctx.lineDashOffset = time * 40;
      circle(h.x, h.y, h.maxR, `rgba(${COL.ring},${a})`, 2);
      ctx.setLineDash([]);
      ctx.fillStyle = `rgba(${COL.ring},${0.4 + a})`;
      ctx.beginPath(); ctx.arc(h.x, h.y, 5 + 8 * (h.t / h.warn), 0, TAU); ctx.fill();
    }
  }

  // A power-up: a ring in its colour that pulses, its icon inside, a shrinking arc for the time left.
  function pickup(q, time) {
    const def = POWER_BY_ID[q.id], s = Math.min(1, q.born * 4) * (1 + 0.08 * Math.sin(time * 8));
    ctx.fillStyle = 'rgba(10,6,20,0.75)'; ctx.beginPath(); ctx.arc(q.x, q.y, 17 * s, 0, TAU); ctx.fill();
    circle(q.x, q.y, 17 * s, `rgb(${def.color})`, 3);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(q.x, q.y, 22 * s, -Math.PI / 2, -Math.PI / 2 + TAU * (q.life / q.max)); ctx.stroke();
    ctx.font = `${Math.round(18 * s)}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(def.icon, q.x, q.y + 1);
    ctx.textBaseline = 'alphabetic';
  }

  function skinColor(skin, time, i = 0) {
    if (!skin.rainbow) return skin.glow;
    // (in 48 steps: every colour gets a glow sprite of its own, which is kept)
    const h = Math.round(((((time * 120 + i * 25) % 360) + 360) % 360) / 7.5) / 8, x = Math.round(255 * (1 - Math.abs((h % 2) - 1)));
    const rgb = [[255, x, 0], [x, 255, 0], [0, 255, x], [0, x, 255], [x, 0, 255], [255, 0, x]][Math.floor(h) % 6];
    return rgb.join(',');
  }

  // run.trailStyle (content/trails.js) decides what the trail looks like; i = 0 is the oldest point.
  function playerGlow(run, time) {
    const p = run.player, skin = run.skin || DEFAULT_SKIN, tr = p.trail, n = tr.length / 2;
    const c = run.od > 0 ? COL.od : skinColor(skin, time);
    const col = (i) => (run.od > 0 ? c : skinColor(skin, time, n - i));
    const style = run.trailStyle || 'glow';
    if (style === 'comet' && n > 1) {
      for (let i = 1; i < n; i++) {
        ctx.strokeStyle = `rgba(${col(i)},${(i / n) * 0.8})`; ctx.lineWidth = p.r * 2.2 * (i / n);
        ctx.beginPath(); ctx.moveTo(tr[i * 2 - 2], tr[i * 2 - 1]); ctx.lineTo(tr[i * 2], tr[i * 2 + 1]); ctx.stroke();
      }
    } else if (style === 'ribbon' && n > 2) {
      // two bands that twist around each other along the path
      for (const side of [1, -1]) {
        ctx.beginPath();
        for (let i = 1; i < n; i++) {
          const x = tr[i * 2], y = tr[i * 2 + 1], dx = x - tr[i * 2 - 2], dy = y - tr[i * 2 - 1], d = Math.hypot(dx, dy) || 1;
          const w = Math.sin(i * 0.7 - time * 9) * 7 * side * (i / n);
          ctx[i > 1 ? 'lineTo' : 'moveTo'](x - (dy / d) * w, y + (dx / d) * w);
        }
        ctx.strokeStyle = side > 0 ? `rgba(${col(n)},0.8)` : 'rgba(255,255,255,0.55)'; ctx.lineWidth = side > 0 ? 4 : 2;
        ctx.stroke();
      }
    } else if (style === 'bolt' && n > 1) {
      // a jittery line, new every frame
      for (const [w, a] of [[6, 0.35], [2, 1]]) {
        ctx.strokeStyle = w > 2 ? `rgba(${col(n)},${a})` : 'rgba(255,255,255,0.9)'; ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(tr[0], tr[1]);
        for (let i = 1; i < n; i++) ctx.lineTo(tr[i * 2] + (Math.random() - 0.5) * 12, tr[i * 2 + 1] + (Math.random() - 0.5) * 12);
        ctx.stroke();
      }
    }
    for (let i = 0; i < n; i++) {
      const x = tr[i * 2], y = tr[i * 2 + 1], k = i / n;
      if (style === 'glow') g(col(i), x, y, p.r * (0.6 + k * 1.4), k * 0.35);
      else if (style === 'pixel') { const s = Math.round(3 + k * 9); ctx.globalAlpha = 0.25 + k * 0.6; ctx.fillStyle = `rgb(${col(i)})`; ctx.fillRect(Math.round(x / 6) * 6 - s / 2, Math.round(y / 6) * 6 - s / 2, s, s); ctx.globalAlpha = 1; }
      else if (style === 'stars' && i % 2 === 0) star(x, y, 4 + k * 9, time * 3 + i, col(i), 0.35 + k * 0.65);
      else if (style === 'bubbles' && i % 2 === 0) {
        // bubbles that grow and fade as they get older, wobbling a little
        const r = 3 + (1 - k) * 9, wob = Math.sin(time * 6 + i) * (1 - k) * 4;
        circle(x + wob, y - (1 - k) * 10, r, `rgba(${col(i)},${0.15 + k * 0.6})`, 1.5);
      }
      else if (style === 'flame') {
        // fire: older points rise and flicker, yellow near the player, deep orange behind
        const up = (1 - k) * 22, jx = Math.sin(time * 23 + i * 1.7) * (1 - k) * 6;
        g(k > 0.6 ? '255,200,60' : '255,90,20', x + jx, y - up, p.r * (0.5 + k * 1.3), 0.25 + k * 0.55);
        if (i % 2 === 0) g('255,240,170', x + jx * 0.5, y - up * 0.6, p.r * 0.5 * k, 0.5 * k);
      }
      if (skin.sparkle && i % 3 === 0 && Math.random() < 0.5) { ctx.fillStyle = '#fff'; ctx.fillRect(x + (Math.random() - 0.5) * 14, y + (Math.random() - 0.5) * 14, 2, 2); }
    }
    g(c, p.x, p.y, run.od > 0 ? 70 + Math.sin(time * 20) * 8 : 40, flicker(p, time) ? 0.4 : 1);
  }

  function star(x, y, r, rot, c, a) {
    ctx.globalAlpha = a; ctx.fillStyle = `rgb(${c})`;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const ang = rot + (i * Math.PI) / 4, rr = i % 2 ? r * 0.35 : r; ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(ang) * rr, y + Math.sin(ang) * rr); }
    ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
  }

  // The ghost: where the player was at this moment of their best daily run today.
  function ghost(run, time) {
    const q = ghostAt(run.ghost.track, run.t, W, H);
    if (!q) return;
    ctx.globalAlpha = 0.45 + 0.15 * Math.sin(time * 6);
    ctx.setLineDash([4, 4]); circle(q.x, q.y, run.player.r + 2, '#d8d0ff', 2); ctx.setLineDash([]);
    ctx.font = '14px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.fillText('👻', q.x, q.y - 20);
    ctx.globalAlpha = 1;
  }

  // perk extras around the player: the slow field and the satellites (bright when ready to smash)
  function extras(run, time) {
    const p = run.player, m = run.mods;
    if (m.fieldSlow) {
      circle(p.x, p.y, m.fieldR, `rgba(150,220,255,${0.1 + 0.05 * Math.sin(time * 3)})`, 2);
      ctx.fillStyle = 'rgba(150,220,255,0.04)'; ctx.beginPath(); ctx.arc(p.x, p.y, m.fieldR, 0, TAU); ctx.fill();
    }
    for (const o of run.orbs || []) {
      const ready = o.cd <= 0;
      ctx.fillStyle = ready ? '#ffffff' : 'rgba(180,200,255,0.35)';
      ctx.beginPath(); ctx.arc(o.x, o.y, ready ? 6 : 4, 0, TAU); ctx.fill();
      if (ready) circle(o.x, o.y, 9 + Math.sin(time * 10), 'rgba(125,249,255,0.7)', 2);
    }
  }

  function playerShape(run, time) {
    const p = run.player;
    if (run.over) return;
    ctx.globalAlpha = flicker(p, time) ? 0.35 : run.buffs?.ghost > 0 ? 0.4 + 0.15 * Math.sin(time * 10) : 1; // power-up 'ghost': see-through
    ctx.fillStyle = (run.skin || DEFAULT_SKIN).core;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (run.od > 0 ? 1.25 : 1), 0, TAU); ctx.fill();
    // a slow ring breathing around the figure: it is found at a glance in a full field
    const br = (time * 0.9) % 1;
    circle(p.x, p.y, p.r + 3 + br * 14, `rgba(${COL.player},${0.35 * (1 - br)})`, 1.5);
    for (let i = 0; i < p.shield; i++) circle(p.x, p.y, p.r + 7 + i * 5, `rgba(${COL.player},0.85)`, 2);
    // dash recharging: a thin arc that closes when the dash is ready again
    if (run.dashCd > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 4, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - run.dashCd / run.mods.dashCd)); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function texts(fx) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (const t of fx.texts) {
      const age = t.max - t.life, sc = age < 0.12 ? 1 + (0.12 - age) * 5 : 1;
      ctx.globalAlpha = Math.min(1, t.life * 2.5);
      ctx.font = `900 ${Math.round(t.size * sc)}px system-ui,sans-serif`;
      const str = typeof t.str === 'object' ? tr(t.str.key) : t.str;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.strokeText(str, t.x, t.y);
      ctx.fillStyle = t.color; ctx.fillText(str, t.x, t.y);
    }
    ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic';
  }

  // Mutator 'dark': only a small circle around the player is lit.
  function darkness(run) {
    const p = run.player, gr = ctx.createRadialGradient(p.x, p.y, 70, p.x, p.y, 210);
    gr.addColorStop(0, 'rgba(5,2,12,0)'); gr.addColorStop(1, 'rgba(5,2,12,0.9)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  }

  function overlays(run, time, calm) {
    const p = run.player, fx = run.fx;
    let edge = null, a = 0;
    if (!run.demo && run.od > 0) { edge = COL.od; a = 0.35 + 0.15 * Math.sin(time * 12); }
    else if (!run.demo && p.inv > 0 && p.shield === 0 && !run.over) { edge = '255,30,60'; a = Math.min(0.6, p.inv * 0.35); }
    else if (!run.demo && run.slow > 0) { edge = COL.player; a = 0.25; }
    // the last life and no shield: a slow red heartbeat at the edges (softer in calm mode)
    else if (!run.demo && !run.over && p.lives === 1 && p.shield === 0 && run.mode !== 'tutorial' && run.t > 3) {
      const beat = Math.pow(Math.max(0, Math.sin(time * 4.2)), 6);
      edge = '255,30,60'; a = (calm ? 0.08 : 0.14) + beat * (calm ? 0.08 : 0.2);
    }
    if (edge) {
      const gr = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
      gr.addColorStop(0, `rgba(${edge},0)`); gr.addColorStop(1, `rgba(${edge},${a})`);
      ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    }
    if (fx.flash > 0) { ctx.fillStyle = `rgba(${fx.flashColor},${fx.flash * (calm ? 0.12 : 0.45)})`; ctx.fillRect(0, 0, W, H); }
  }

  function drawHud(run, time) {
    const p = run.player, m = run.mods, y = top, font = 'system-ui,sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(0, y, W, 4);
    ctx.fillStyle = `rgb(${COL.spark})`; ctx.fillRect(0, y, W * Math.min(1, run.xp / run.xpNext), 4);

    ctx.textAlign = 'left';
    // (the pink glow is an outline: a shadow blur on every frame is expensive on phones)
    ctx.font = `900 32px ${font}`; ctx.fillStyle = '#fff'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,61,139,0.35)'; ctx.lineWidth = 6;
    ctx.strokeText(fmt(run.score), 14, y + 40);
    ctx.fillText(fmt(run.score), 14, y + 40);
    // ahead of (green) or behind (red) the record run at this moment
    if (run.ghost?.pace?.length > 1 && !run.challenge) {
      const sx = 14 + ctx.measureText(fmt(run.score)).width + 8, d = Math.round(run.score - paceAt(run.ghost.pace, run.t));
      ctx.font = `800 14px ${font}`; ctx.fillStyle = d >= 0 ? '#50ffc8' : '#ff4f7b';
      ctx.fillText(`${d >= 0 ? '▲' : '▼'} ${fmt(Math.abs(d))}`, sx, y + 38);
    }
    // a friend's challenge: the score to beat, ticked off once passed
    if (run.challenge) {
      const sx = 14 + ctx.measureText(fmt(run.score)).width + 8;
      ctx.font = `800 14px ${font}`; ctx.fillStyle = run.score > run.challenge.score ? '#50ffc8' : '#ff7fb0';
      ctx.fillText(`${run.score > run.challenge.score ? '✅' : '🎯'} ${fmt(run.challenge.score)}`, sx, y + 38);
    }
    if (run.combo >= 2) {
      const txt = `×${multiplier(run).toFixed(1)} · ${run.combo}`;
      ctx.font = `800 16px ${font}`; ctx.fillStyle = '#ffd23f'; ctx.fillText(txt, 14, y + 62);
      ctx.fillStyle = 'rgba(255,210,63,0.6)';
      ctx.fillRect(14, y + 67, ctx.measureText(txt).width * Math.max(0, run.comboT / m.comboWin), 3);
    }

    // right side, below the pause button: level, shields, lives
    ctx.textAlign = 'right';
    let rx = W - 14;
    const hearts = run.mode === 'tutorial' ? '' : p.lives > 5 ? `♥×${p.lives}` : '♥'.repeat(Math.max(0, p.lives));
    ctx.font = `900 18px ${font}`; ctx.fillStyle = '#ff4f7b'; ctx.fillText(hearts, rx, y + 70);
    rx -= ctx.measureText(hearts).width + 8;
    if (p.shield > 0) { const sh = p.shield > 4 ? `◆×${p.shield}` : '◆'.repeat(p.shield); ctx.fillStyle = `rgb(${COL.player})`; ctx.fillText(sh, rx, y + 70); rx -= ctx.measureText(sh).width + 8; }
    ctx.font = `800 14px ${font}`; ctx.fillStyle = '#cfc4f2'; ctx.fillText(`${tr('lv')} ${run.level}`, rx, y + 69);

    // adrenaline bar, or the remaining overdrive
    const bx = 14, by = y + 80, bw = W - 28, bh = 13, od = run.od > 0, k = od ? run.od / (run.odLen || m.odTime) : run.adren;
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; roundRect(bx, by, bw, bh, 7); ctx.fill();
    if (k > 0) {
      const gr = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      if (od) { gr.addColorStop(0, '#fff3b0'); gr.addColorStop(1, '#ffb300'); } else { gr.addColorStop(0, '#ff3d8b'); gr.addColorStop(1, '#ffd23f'); }
      ctx.fillStyle = gr;
      // nearly full or in overdrive: a pulsing rim
      if (od || k > 0.8) {
        ctx.strokeStyle = od ? 'rgba(255,179,0,0.45)' : 'rgba(255,61,139,0.45)'; ctx.lineWidth = 4 + 3 * Math.sin(time * 14);
        roundRect(bx, by, Math.max(bh, bw * k), bh, 7); ctx.stroke();
      }
      roundRect(bx, by, Math.max(bh, bw * k), bh, 7); ctx.fill();
    }
    ctx.font = `800 9px ${font}`; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(tr(od ? 'overdriveBar' : 'adrenaline') + (run.overtime ? ` · ⏱ ${tr('overtimeHud')} +${Math.ceil(run.overtime)}` : ''), W / 2, by + 10);

    // active power-ups: icon and the time left
    let py = by + 20;
    for (const [id, left] of Object.entries(run.buffs || {})) {
      const def = POWER_BY_ID[id];
      ctx.font = `14px ${font}`; ctx.textAlign = 'left'; ctx.fillText(def.icon, bx, py + 12);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; roundRect(bx + 24, py + 4, 90, 6, 3); ctx.fill();
      ctx.fillStyle = `rgb(${def.color})`; roundRect(bx + 24, py + 4, 90 * Math.min(1, left / (def.time * run.mods.powerTime)), 6, 3); ctx.fill();
      py += 18;
    }
    // journey: the goal, how far, and the stars so far
    if (run.stage) {
      const sg = run.stage, i = Math.min(2, run.stars), v = Math.floor(metricOf(sg, run)), goal = sg.goals[i];
      ctx.textAlign = 'right'; ctx.font = `800 13px ${font}`; ctx.fillStyle = '#fff';
      ctx.fillText(`${fmt(Math.min(v, goal))} / ${fmt(goal)}`, W - 14, by + 32);
      ctx.font = `900 15px ${font}`; ctx.fillStyle = '#ffd23f';
      ctx.fillText('★'.repeat(run.stars) + '☆'.repeat(3 - run.stars), W - 14, by + 50);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; roundRect(W - 114, by + 56, 100, 4, 2); ctx.fill();
      ctx.fillStyle = '#ffd23f'; roundRect(W - 114, by + 56, 100 * Math.min(1, v / goal), 4, 2); ctx.fill();
    }
    if (run.limit) {
      // the time left in a run with a time limit (red in the last ten seconds)
      const left = Math.max(0, run.limit - (run.t - run.t0)), s = Math.ceil(left);
      ctx.textAlign = 'right'; ctx.font = `900 14px ${font}`; ctx.fillStyle = left < 10 && Math.sin(time * 14) > -0.3 ? '#ff4d6d' : '#7df9ff';
      ctx.fillText(`⏳ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, W - 14, by + (run.stage ? 78 : 32));
    }
    ctx.textAlign = 'center';
    const b = run.boss;
    if (b && b.phase !== 'leave') {
      const yy = Math.max(by + (run.stage ? (run.limit ? 88 : 68) : run.limit ? 42 : 22), py), k = Math.max(0, b.hp / b.maxHp);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; roundRect(bx, yy, bw, 10, 5); ctx.fill();
      ctx.fillStyle = b.hurt > 0 ? '#ffffff' : `rgb(${b.def.color})`; roundRect(bx, yy, Math.max(10, bw * k), 10, 5); ctx.fill();
      ctx.font = `900 11px ${font}`; ctx.fillStyle = '#fff';
      ctx.fillText(`${tr('bosses.' + b.def.id)} · ${Math.ceil(b.life)}s`, W / 2, yy + 24);
    }
  }

  // A big spiky core with an eye that follows the player; flashes white when hit.
  function bossShape(run, b, time) {
    const p = run.player, c = b.hurt > 0 ? '255,255,255' : b.def.color, ch = b.charge, bl = b.blink;
    if (bl && bl.t < bl.warn) {
      // the blink: the boss fades and a ring shrinks onto the spot where it will appear
      const k = bl.t / bl.warn;
      circle(bl.tx, bl.ty, b.r * (2.2 - 1.2 * k), `rgba(${b.def.color},${0.25 + 0.6 * k})`, 3);
      circle(bl.tx, bl.ty, b.r * 0.4, `rgba(${b.def.color},${0.5 * k})`, 2);
      ctx.globalAlpha = 1 - 0.8 * k;
    }
    if (ch && ch.t < ch.warn) {
      // the charge: a blinking line to the spot it will ram, and a cross there
      const a = 0.35 + 0.35 * Math.sin(time * 34);
      ctx.setLineDash([12, 8]); ctx.lineDashOffset = -time * 90;
      line({ x1: b.x, y1: b.y, x2: ch.tx, y2: ch.ty }, `rgba(255,60,90,${a})`, 3);
      ctx.setLineDash([]);
      circle(ch.tx, ch.ty, b.r * (1.2 - 0.3 * ch.t / ch.warn), `rgba(255,60,90,${0.4 + a})`, 3);
    }
    ctx.fillStyle = `rgb(${c})`;
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = b.spin + (i * TAU) / 24, rr = b.r * (i % 2 ? 0.82 : 1.12 + 0.06 * Math.sin(time * 8 + i));
      ctx[i ? 'lineTo' : 'moveTo'](b.x + Math.cos(a) * rr, b.y + Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1a0614'; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.6, 0, TAU); ctx.fill();
    const a = Math.atan2(p.y - b.y, p.x - b.x), pr = b.r * 0.22;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(b.x + Math.cos(a) * b.r * 0.25, b.y + Math.sin(a) * b.r * 0.25, pr, 0, TAU); ctx.fill();
    // remaining health as a ring
    circle(b.x, b.y, b.r + 10, 'rgba(255,255,255,0.15)', 3);
    ctx.strokeStyle = `rgba(${b.def.color},0.9)`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 10, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0, b.hp / b.maxHp)); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  return { resize, draw, size: () => ({ W, H }) };
}
