// The ways a run ends other than death.
import { burst, ring as fxRing, flash } from '../fx.js';
import { makeResult, checkMissions } from './score.js';
import { emit } from './core.js';

// a journey stage with all three stars: the run ends as a win
export function win(run) {
  const p = run.player;
  run.over = true; run.won = true;
  checkMissions(run);
  run.result = makeResult(run);
  for (const h of run.hazards) { if (h.kind === 'body') burst(run.fx, h.x, h.y, '255,255,255', 6, 200, 3); h.dead = true; }
  run.hazards = [];
  burst(run.fx, p.x, p.y, '255,210,63', 90, 520, 5);
  burst(run.fx, p.x, p.y, '255,255,255', 50, 340, 3);
  fxRing(run.fx, p.x, p.y, '255,210,63', 480, 1.1, 18);
  flash(run.fx, '255,210,63', 0.7);
  run.fx.shake = 16;
  emit(run, 'win');
}

// a journey stage's time limit is reached: the run ends calmly, the stars so far are kept
export function timeUp(run) {
  run.over = true; run.timeUp = true;
  checkMissions(run);
  run.result = makeResult(run);
  for (const h of run.hazards) { if (h.kind === 'body') burst(run.fx, h.x, h.y, '255,255,255', 5, 180, 3); h.dead = true; }
  run.hazards = [];
  fxRing(run.fx, run.player.x, run.player.y, '125,249,255', 300, 0.8, 10);
  emit(run, 'timeUp');
}

// The player ends the run from the pause screen: it counts like any other end (what it earned is kept – losing a
// run's crystals for leaving would punish stopping, and stopping should always be fine).
export function giveUp(run) {
  if (run.over) return;
  run.over = true; run.gaveUp = true;
  checkMissions(run);
  run.result = makeResult(run);
  for (const h of run.hazards) h.dead = true;
  fxRing(run.fx, run.player.x, run.player.y, '125,249,255', 260, 0.7, 8);
}
