import { burst, ring, flash } from '../fx.js';

// How the player's core bursts when the run ends, bought with crystals (shop → Style) or found in the chest.
// `play(fx, x, y, color)` adds particles to the run's effects; color is the skin's glow ('r,g,b').
// Particles may have g (gravity, px/s²), drag and delay (seconds before they appear) – see fx.js.
// With `level` instead of a price it is a reward of that player level (content/ranks.js). Text: deaths.<id>.
const TAU = Math.PI * 2;
const part = (fx, p) => { if (fx.parts.length > 900) fx.parts.shift(); fx.parts.push({ max: p.life, ...p }); };

export const DEATHS = [
  { id: 'classic', cost: 0, icon: '💥', play(fx, x, y, color) {
    burst(fx, x, y, '255,255,255', 60, 500, 4);
    burst(fx, x, y, color, 60, 300, 3);
    ring(fx, x, y, '255,30,60', 400, 1, 16);
    flash(fx, '255,30,60', 0.8);
  } },
  // glass shards that fly up and fall down
  { id: 'shatter', cost: 350, icon: '🔷', play(fx, x, y, color) {
    for (let i = 0; i < 70; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, v = 250 + Math.random() * 450, life = 1.2 + Math.random() * 0.6;
      part(fx, { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 1100, drag: 0.4, life, color: Math.random() < 0.5 ? '230,250,255' : color, size: 3 + Math.random() * 5 });
    }
    ring(fx, x, y, '230,250,255', 160, 0.4, 6);
    flash(fx, '230,250,255', 0.6);
  } },
  // colourful paper that floats down
  { id: 'confetti', cost: 500, icon: '🎉', play(fx, x, y) {
    const cols = ['255,61,139', '255,210,63', '80,255,200', '125,249,255', '170,90,255'];
    for (let i = 0; i < 120; i++) {
      const a = Math.random() * TAU, v = 150 + Math.random() * 420, life = 1.4 + Math.random() * 0.9;
      part(fx, { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 200, g: 380, drag: 1.6, life, color: cols[i % cols.length], size: 4 + Math.random() * 3 });
    }
    flash(fx, '255,210,63', 0.4);
  } },
  // the core falls apart into a grid of big pixels
  { id: 'pixels', cost: 650, icon: '🟪', play(fx, x, y, color) {
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
      if (i * i + j * j > 18) continue;
      const life = 1 + Math.random() * 0.6;
      part(fx, { x: x + i * 7, y: y + j * 7, vx: i * 45 + (Math.random() - 0.5) * 60, vy: j * 45 + (Math.random() - 0.5) * 60, drag: 0.6, life, color: (i + j) % 2 ? color : '255,255,255', size: 7 });
    }
    ring(fx, x, y, color, 120, 0.5, 8);
    flash(fx, color, 0.5);
  } },
  // everything is pulled in, then it bursts
  { id: 'blackhole', cost: 850, icon: '🕳️', play(fx, x, y, color) {
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * TAU, R = 120 + Math.random() * 160, t = 0.45;
      part(fx, { x: x + Math.cos(a) * R, y: y + Math.sin(a) * R, vx: (-Math.cos(a) * R) / t, vy: (-Math.sin(a) * R) / t, drag: 0, life: t, color: i % 3 ? '170,90,255' : '255,255,255', size: 3 });
    }
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * TAU, v = 200 + Math.random() * 500, life = 0.6 + Math.random() * 0.6;
      part(fx, { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, delay: 0.45, color: i % 2 ? color : '170,90,255', size: 4 });
    }
    ring(fx, x, y, '170,90,255', 260, 0.45, 10);
    flash(fx, '40,0,60', 0.7);
  } },
  // three golden shock waves and a sea of sparks
  { id: 'supernova', level: 15, icon: '🌟', play(fx, x, y, color) {
    burst(fx, x, y, '255,255,255', 80, 700, 5);
    burst(fx, x, y, '255,210,63', 100, 450, 4);
    burst(fx, x, y, color, 60, 250, 3);
    ring(fx, x, y, '255,210,63', 520, 1.2, 22);
    ring(fx, x, y, '255,255,255', 320, 0.8, 12);
    ring(fx, x, y, color, 200, 0.6, 8);
    flash(fx, '255,230,150', 1);
  } },
];
export const DEATH_BY_ID = Object.fromEntries(DEATHS.map((d) => [d.id, d]));
