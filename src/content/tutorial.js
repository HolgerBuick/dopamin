import { fromEdge } from './hazards.js';

// The training for new players: a calm run without danger of losing, in small steps. Each step says what to do
// (text: tut.<id>), maybe sets something up (`start`), keeps sending what it needs (`tick`) and counts how far the
// player is (`progress` up to `goal`). createTutorial / tutorialStep are driven by main.js every frame.
const drifter = (run, x, y, vx, vy, r = 10) => run.hazards.push({ kind: 'body', type: 'drifter', x, y, vx, vy, r, ttl: 12 });

// a red ball that passes just beside the player (a close call if the player stays put)
function passBy(run, rng) {
  const p = run.player, side = rng() < 0.5 ? -1 : 1, off = side * (10 + run.player.r + 12);
  if (rng() < 0.5) drifter(run, p.x + off, -20, 0, 170);
  else drifter(run, -20, p.y + off, 170, 0);
}

export const TUTORIAL = [
  { id: 'move', goal: 400, progress: (run, st) => st.moved },
  { id: 'sparks', goal: 8, start(run, st, rng, add) { for (let i = 0; i < 10; i++) add(rng.range(40, run.W - 40), rng.range(160, run.H - 80)); },
    tick(run, st, rng, add) { if (run.sparks.length < 4) add(rng.range(40, run.W - 40), rng.range(160, run.H - 80)); },
    progress: (run, st) => run.sparksGot - st.base.sparksGot },
  { id: 'near', goal: 3, every: 1.5, tick: (run, st, rng) => passBy(run, rng), progress: (run, st) => run.near - st.base.near },
  { id: 'dash', goal: 2, every: 2.2,
    tick(run, st, rng) { run.hazards.push({ ...fromEdge(run, rng, { r: 14, speed: 140, aim: 1, edge: 0 }), type: 'drifter', ttl: 12 }); },
    progress: (run, st) => (run.dashes || 0) - (st.base.dashes || 0) },
  { id: 'od', goal: 4, every: 0.5, start(run) { run.adren = Math.max(run.adren, 0.75); },
    tick(run, st, rng) {
      if (run.od > 0) run.hazards.push({ ...fromEdge(run, rng, { r: 13, speed: 200, aim: 1 }), type: 'drifter', ttl: 12 });
      else if ((st.n = (st.n || 0) + 1) % 3 === 0) { passBy(run, rng); if (run.adren < 0.6) run.adren = 0.75; }
    },
    progress: (run, st) => run.smashed - st.base.smashed },
];

export function createTutorial(run) {
  return { i: -1, moved: 0, last: { x: run.player.x, y: run.player.y }, t: 0, base: {}, done: false };
}

// One frame. rng: run.rng; add(x, y): a spark. Returns 'next' when a step was finished, 'done' at the end.
export function tutorialStep(run, st, dt, add) {
  const p = run.player;
  st.moved += Math.hypot(p.x - st.last.x, p.y - st.last.y);
  st.last = { x: p.x, y: p.y };
  p.lives = Math.max(p.lives, 50); // nothing to lose here
  if (st.done) return null;
  let out = null;
  if (st.i < 0 || TUTORIAL[st.i].progress(run, st) >= TUTORIAL[st.i].goal) {
    out = st.i < 0 ? null : 'next';
    st.i++;
    if (st.i >= TUTORIAL.length) { st.done = true; return 'done'; }
    st.base = { sparksGot: run.sparksGot, near: run.near, dashes: run.dashes || 0, smashed: run.smashed };
    st.t = 0.6; // a moment before the step sends things
    TUTORIAL[st.i].start?.(run, st, run.rng, add);
  }
  const s = TUTORIAL[st.i];
  st.t -= dt;
  if (s.tick && st.t <= 0) { st.t = s.every || 0.25; s.tick(run, st, run.rng, add); }
  return out;
}

// how far the current step is, 0..1
export const tutorialProgress = (run, st) => (st.i < 0 || st.done ? 0 : Math.min(1, TUTORIAL[st.i].progress(run, st) / TUTORIAL[st.i].goal));
