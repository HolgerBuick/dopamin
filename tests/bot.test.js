// A simple bot plays the journey: every stage must be winnable, and chapter 1 must stay friendly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playStage } from '../tools/bot.js';
import { STAGES } from '../src/content/journey.js';

const META = { shield: 1, heart: 1, magnet: 2, value: 3, adren: 2, dash: 1 };

test('the bot gets a star on every chapter-1 stage without upgrades', () => {
  for (const stage of STAGES.filter((s) => s.chapter === 0)) {
    const best = Math.max(...[0, 1, 2].map((k) => playStage(stage, { seed: stage.seed + k, maxTime: 120 }).stars));
    assert.ok(best >= 1, `${stage.id}: no star`);
  }
});

test('the bot gets a star on every later stage with some upgrades', () => {
  for (const stage of STAGES.filter((s) => s.chapter > 0)) {
    const best = Math.max(...[0, 1, 2].map((k) => playStage(stage, { seed: stage.seed + k, maxTime: 120, meta: META }).stars));
    assert.ok(best >= 1, `${stage.id}: no star`);
  }
});
