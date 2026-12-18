import test from 'node:test';
import assert from 'node:assert/strict';
import { challengeLink, parseChallenge } from '../src/share.js';

test('blitz challenge links', () => {
  const link = challengeLink('https://x.y/', { score: 4321, mode: 'blitz' });
  assert.ok(link.includes('m=b'));
  assert.deepEqual(parseChallenge(new URL(link).search), { score: 4321, mode: 'blitz', day: null });
});
