// Visual-only effects. They live in the run so the renderer can draw them; they never change the rules.
// Colours are 'r,g,b' strings so alpha can be added cheaply.
import { fmt } from './util.js';

export const newFx = () => ({ parts: [], texts: [], rings: [], shake: 0, flash: 0, flashColor: '255,255,255' });

export function burst(fx, x, y, color, n, speed = 220, size = 3) {
  for (let i = 0; i < n; i++) {
    if (fx.parts.length > 700) fx.parts.shift();
    const a = Math.random() * Math.PI * 2, v = speed * (0.25 + Math.random() * 0.9), life = 0.35 + Math.random() * 0.5;
    fx.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, color, size: size * (0.6 + Math.random() * 0.9) });
  }
}

// `str` is a plain string or { key } for a translated text.
export function text(fx, x, y, str, color = '#fff', size = 18) {
  // the same word again while it still shows ("Close!"): the new one takes its place instead of piling up
  if (typeof str === 'object') fx.texts = fx.texts.filter((t) => t.str?.key !== str.key);
  if (fx.texts.length > 40) fx.texts.shift();
  // words at the same spot ("Close!", "Hot!") stack upwards instead of being printed over each other
  for (let i = 0; i < 3; i++) {
    const o = fx.texts.find((t) => Math.abs(t.x - x) < 70 && Math.abs(t.y - y) < (t.size + size) / 2);
    if (!o) break;
    y = o.y - (o.size + size) / 2;
  }
  fx.texts.push({ x, y, str, color, size, life: 0.9, max: 0.9 });
}

// Points gained at a place. Points that come quickly one after another at about the same place are added up into
// one number: a pile of numbers on top of the player cannot be read and hides what is coming.
const JOIN_AGE = 0.6, JOIN_DIST = 60;
export function points(fx, x, y, n, color = '#fff', size = 18) {
  const t = fx.texts.find((o) => o.pts != null && o.age < JOIN_AGE && Math.hypot(o.x - x, o.from - y) < JOIN_DIST);
  if (!t) {
    text(fx, x, y, '+' + fmt(n), color, size);
    Object.assign(fx.texts[fx.texts.length - 1], { pts: n, age: 0, from: y });
    return;
  }
  t.pts += n;
  t.str = '+' + fmt(t.pts);
  t.size = Math.max(t.size, size);
  if (color !== '#ffffff') t.color = color; // gold wins over white
  t.life = t.max; // it stays readable; `age` counts from the first of them, so one number does not collect for ever
}

export function ring(fx, x, y, color, maxR = 120, life = 0.5, width = 6) {
  fx.rings.push({ x, y, color, maxR, life, max: life, width });
}

export function flash(fx, color, amount) {
  if (amount >= fx.flash) { fx.flash = amount; fx.flashColor = color; }
}

export function updateFx(fx, dt) {
  // optional per particle: delay (wait before it appears), drag (slow-down, default 2.5), g (gravity)
  for (const p of fx.parts) {
    if (p.delay > 0) { p.delay -= dt; continue; }
    const d = 1 - (p.drag ?? 2.5) * dt;
    p.life -= dt; p.vx *= d; p.vy = p.vy * d + (p.g || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt;
  }
  fx.parts = fx.parts.filter((p) => p.life > 0);
  for (const t of fx.texts) { t.life -= dt; t.y -= 45 * dt; if (t.pts != null) t.age += dt; }
  fx.texts = fx.texts.filter((t) => t.life > 0);
  for (const r of fx.rings) r.life -= dt;
  fx.rings = fx.rings.filter((r) => r.life > 0);
  fx.shake = Math.max(0, fx.shake - dt * 45);
  fx.flash = Math.max(0, fx.flash - dt * 2.2);
}
