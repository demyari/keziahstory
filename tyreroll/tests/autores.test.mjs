import test from 'node:test';
import assert from 'node:assert/strict';
import { AutoRes } from '../js/game/graphics.js';

const run = (ar, fps, seconds) => { let last = 0; for (let t = 0; t < seconds; t += 1 / fps) { const r = ar.update(1 / fps); if (r) last = r; } return last; };

test('auto resolution: steps down while frames are slow, never below the floor', () => {
  const ar = new AutoRes({ lo: 0.85, hi: 2 });
  assert.equal(ar.ratio, 2);
  run(ar, 30, 1.5);
  assert.equal(ar.ratio, 2, 'nothing before the 2 s window is full');
  run(ar, 30, 60);
  assert.equal(ar.ratio, 0.85);
});

test('auto resolution: comes back up when there is room, to the ceiling', () => {
  const ar = new AutoRes({ lo: 0.85, hi: 1.5 });
  run(ar, 30, 60);
  assert.equal(ar.ratio, 0.85);
  run(ar, 90, 120);
  assert.equal(ar.ratio, 1.5);
});

test('auto resolution: at 60 fps it stays put, and changes are at least 2 s apart', () => {
  const ar = new AutoRes({ lo: 0.85, hi: 2 });
  run(ar, 60, 30);
  assert.equal(ar.ratio, 2);
  const ar2 = new AutoRes({ lo: 0.85, hi: 2 });
  let changes = 0;
  for (let t = 0; t < 10; t += 1 / 30) if (ar2.update(1 / 30)) changes++;
  assert.ok(changes <= 5, `${changes} changes in 10 s`);
  assert.ok(changes >= 3, `${changes} changes in 10 s`);
});

test('auto resolution: stalls and nonsense are ignored; a new range clamps the ratio', () => {
  const ar = new AutoRes({ lo: 0.85, hi: 2 });
  for (let i = 0; i < 50; i++) { assert.equal(ar.update(2), 0); assert.equal(ar.update(NaN), 0); assert.equal(ar.update(-1), 0); }
  assert.equal(ar.setRange(0.85, 1.3), 1.3);
  assert.equal(ar.setRange(1.6, 1.3), 1.3, 'a floor above the ceiling is brought down to it');
});
