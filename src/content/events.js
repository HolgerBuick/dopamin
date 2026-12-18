import { fromEdge, laser, ring, mine, meteor, bounty } from './hazards.js';

// Every few seconds one event is announced with a banner (text: events.<id> in i18n.js).
// api.add(hazard), api.spark(x, y, gold), api.later(seconds, fn) – see eventApi in game.js.
export const EVENTS = [
  { id: 'swarm', from: 16, weight: 1, run(run, rng, api) {
    const edge = rng.int(0, 3);
    for (let w = 0; w < 3; w++) api.later(w * 0.7, () => {
      for (let i = 0; i < 6; i++) api.add({ ...fromEdge(run, rng, { r: 7, speed: 250 * run.speedF, aim: 0.35, edge }), type: 'swarm' });
    });
  } },
  { id: 'goldrush', from: 16, weight: 0.9, run(run, rng, api) {
    for (let i = 0; i < 16; i++) api.later(i * 0.12, () => api.spark(rng.range(30, run.W - 30), rng.range(120, run.H - 80), rng() < 0.45));
  } },
  { id: 'lasers', from: 30, weight: 1, run(run, rng, api) {
    for (let i = 0; i < 5; i++) api.later(i * 0.55, () => api.add({ ...laser(run, rng), type: 'laser' }));
  } },
  { id: 'rings', from: 45, weight: 0.8, run(run, rng, api) {
    for (let i = 0; i < 3; i++) api.later(i * 0.8, () => api.add({ ...ring(run, rng), type: 'ring' }));
  } },
  // meteors fall in a row across the screen, one after another
  { id: 'meteors', from: 35, weight: 0.8, run(run, rng, api) {
    const n = 6, dir = rng() < 0.5 ? 1 : -1;
    for (let i = 0; i < n; i++) api.later(i * 0.35, () => {
      const k = (i + 0.5) / n, x = run.W * (dir > 0 ? k : 1 - k) + rng.range(-20, 20);
      api.add({ ...meteor(run, rng, x), type: 'meteor' });
    });
  } },
  // a golden target runs away from you: catch it before it is gone
  { id: 'bounty', from: 20, weight: 0.8, run(run, rng, api) { api.add({ ...bounty(run, rng), type: 'bounty' }); } },
  // mines all around: keep moving between the blasts
  { id: 'minefield', from: 60, weight: 0.7, run(run, rng, api) {
    for (let i = 0; i < 5; i++) api.later(i * 0.25, () => api.add({ ...mine(run, rng), type: 'mine' }));
  } },
  // Four lasers box the player in: standing still is safe and every beam is a close call.
  { id: 'cage', from: 70, weight: 0.6, run(run, rng, api) {
    for (const [dir, offset] of [['h', -42], ['h', 42], ['v', -42], ['v', 42]]) api.add({ ...laser(run, rng, { dir, offset }), warn: 1.2, type: 'laser' });
  } },
];
