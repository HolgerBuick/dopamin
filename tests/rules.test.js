import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../src/rules.js';

test('costs grow and purchases are checked', () => {
  const s = R.newState();
  assert.equal(R.canBuy(s, 'finger'), false);
  s.points = 1000;
  assert.ok(R.buy(s, 'finger'));
  assert.equal(s.up.finger, 1);
  assert.ok(s.points < 1000);
  assert.ok(R.upgradeCost('finger', 5) > R.upgradeCost('finger', 1));
});

test('max level is respected', () => {
  const s = R.newState();
  s.points = 1e15;
  s.up.gold = 15;
  assert.equal(R.canBuy(s, 'gold'), false);
});

test('combo, rush and golden orbs raise the value', () => {
  const s = R.newState();
  const a = R.popValue(s, false);
  s.combo = 20;
  const b = R.popValue(s, false);
  s.rush = 5;
  const c = R.popValue(s, false);
  assert.ok(a < b && b < c);
  assert.ok(R.popValue(s, true) > c * 10);
});

test('notes climb with the combo and stay bounded', () => {
  assert.ok(R.noteFor(10) > R.noteFor(0));
  assert.equal(R.noteFor(1000), R.noteFor(30));
});

test('number formatting', () => {
  assert.equal(R.fmt(999), '999');
  assert.equal(R.fmt(1500), '1.50k');
  assert.equal(R.fmt(2_500_000), '2.50M');
});
