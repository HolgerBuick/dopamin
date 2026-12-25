// Small helpers the other rule files share: events, the pick pause, replays (pace and ghost).
import { TUNE } from '../config.js';
import { clamp, fmt } from '../util.js';
import { streamRng } from '../rng.js';

// Replays: `pace` is the score every TUNE.paceStep seconds, `track` the path as x,y pairs (0..1000 of the screen)
// every TUNE.trackStep seconds. These read them at any time t, in between by straight lines.
function lerpAt(arr, i, stride, k) {
  const a = Math.min(Math.floor(i), arr.length / stride - 1), b = Math.min(a + 1, arr.length / stride - 1), f = Math.min(1, i - a);
  return arr[a * stride + k] + (arr[b * stride + k] - arr[a * stride + k]) * f;
}

export const paceAt = (pace, t) => (pace?.length ? lerpAt(pace, t / TUNE.paceStep, 1, 0) : 0);

export function ghostAt(track, t, W, H) {
  if (!track?.length || t / TUNE.trackStep > track.length / 2 - 1) return null; // the ghost's run ended
  const i = t / TUNE.trackStep;
  return { x: (lerpAt(track, i, 2, 0) / 1000) * W, y: (lerpAt(track, i, 2, 1) / 1000) * H };
}

// What belongs to the world draws from these (run.rng is for what the player causes: sparks, cards, loot).
export const WORLD = { hazard: 1, event: 2, boss: 3, asked: 4, spark: 5, pickup: 6 };
export function draw(run, kind) {
  const n = (run.drawn[kind] = (run.drawn[kind] || 0) + 1);
  return streamRng(run.seed, WORLD[kind], n);
}

export const emit = (run, type, data = {}) => run.out.push({ type, ...data });

// Does the run stand still for a choice of powers? A level-up never stops it by itself: the power waits until the
// player opens the cards (main.js: the ⚡ button, a natural break). While the cards are open (run.choosing) it stands
// still, and so it does for the free start power and a boss rush reward, which are chosen at once.
export const waitsForPick = (run) => run.pendingLevels > 0 && (run.choosing || run.startPicks > 0 || run.bossPerks > 0);

export const fmtPts = (n) => fmt(n);

export function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
