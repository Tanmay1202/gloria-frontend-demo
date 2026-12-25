import test from 'node:test';
import assert from 'node:assert/strict';
import { frontIndex, platePlace, restingTurn } from './turntable.js';

test('the front plate is right when the table is turned either way', () => {
  assert.deepEqual(
    [0, 1, 4, 5, -1, -5, 0.4, -0.4].map((t) => frontIndex(t, 4)),
    [0, 1, 0, 1, 3, 3, 0, 0]
  );
});

test('the front plate is nearest and the opposite one is farthest', () => {
  assert.deepEqual(platePlace(2, 2, 4), { x: 0, y: 1, near: 1 });
  assert.ok(platePlace(0, 2, 4).near < 0.001);
  assert.ok(platePlace(3, 2, 4).x > 0.99);
});

test('letting go always lands on a plate, and a hard flick moves only one further', () => {
  assert.equal(restingTurn(1.2, 0), 1);
  assert.equal(restingTurn(1.2, 99), 2);
  assert.equal(restingTurn(1.2, -99), 1);
});
