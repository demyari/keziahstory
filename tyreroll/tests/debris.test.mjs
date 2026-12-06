// Things stay wrecked: a bit knocked off something that comes to rest on the ground stays there for the rest of the run
// (cleared when the hill is reset for the next throw), and costs nothing once it lies still. Bits still in the air when
// their time is up shrink away as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { Debris, MAX_DEBRIS } from '../js/world/props/debris.js';

const flat = { heightAt: () => 0 };
// (the size from the matrix's columns: r187's decompose() calls a zero-size matrix size 1)
const scaleOf = (d, i) => { const m = new THREE.Matrix4(); d.mesh.getMatrixAt(i, m); const e = m.elements; return Math.hypot(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10])); };
const run = (d, s, dt = 1 / 60) => { for (let t = 0; t < s; t += dt) d.update(dt); };

test('bits that land and come to rest stay on the ground long after their time, at full size', () => {
  const d = new Debris({ terrain: flat });
  d.spawn(10, 0, 1, 0, 0, 0, 0, 2, 0x8a7356, 0.15, 3);
  run(d, 20);
  assert.equal(d.resting, 10, 'all ten lie on the ground');
  for (let i = 0; i < 10; i++) assert.ok(scaleOf(d, i) > 0.05, `piece ${i} is still there`);
  assert.equal(d.live, 0, 'nothing is moving');
  assert.equal(d.mesh.visible, true);
});

test('a bit that lies still is not worked on again each frame', () => {
  const d = new Debris({ terrain: flat });
  d.spawn(5, 0, 1, 0, 0, 0, 0, 2, 0x8a7356, 0.15, 3);
  run(d, 10);
  let calls = 0;
  const was = d.mesh.setMatrixAt.bind(d.mesh);
  d.mesh.setMatrixAt = (...a) => { calls++; return was(...a); };
  run(d, 1);
  assert.equal(calls, 0);
});

test('bits still in the air when their time is up shrink away; a reset clears what lies on the ground', () => {
  const cliff = { heightAt: () => -1e6 };          // (nothing to land on)
  const d = new Debris({ terrain: cliff });
  d.spawn(4, 0, 1, 0, 0, 0, 0, 2, 0x8a7356, 0.15, 1);
  run(d, 3);
  assert.equal(d.resting, 0); assert.equal(d.live, 0);
  for (let i = 0; i < 4; i++) assert.equal(scaleOf(d, i), 0);
  const g = new Debris({ terrain: flat });
  g.spawn(6, 0, 1, 0, 0, 0, 0, 2, 0x8a7356, 0.15, 3);
  run(g, 10);
  g.clear();
  assert.equal(g.resting, 0); assert.equal(g.live, 0); assert.equal(g.mesh.visible, false);
  for (let i = 0; i < 6; i++) assert.equal(scaleOf(g, i), 0);
});

test('the pool is bounded: past it, the oldest bits on the ground make way for new ones', () => {
  const d = new Debris({ terrain: flat });
  assert.ok(MAX_DEBRIS >= 400);
  for (let k = 0; k < 3; k++) { d.spawn(MAX_DEBRIS / 2, k * 10, 1, 0, 0, 0, 0, 2, 0x8a7356, 0.15, 4); run(d, 6); }   // (time enough for every bit to settle)
  assert.ok(d.resting <= MAX_DEBRIS && d.resting >= MAX_DEBRIS - 2, `resting ${d.resting}`);
  assert.equal(d.live, 0);
});

// review finding 3: a bit that lands late in its life used to jump back to full size (and stay), and one still
// sliding was stopped dead
test('a bit that lands while shrinking away never grows again, and nothing is stopped while it slides', () => {
  for (const vy of [4, 6, 7, 8]) {
    const d = new Debris({ terrain: flat });
    d.spawn(1, 0, 0.5, 0, 0, vy, 0, 0, 0x8a7356, 0.15, 1.5);
    d.life[0] = 1.5;
    let prev = Infinity, shrinking = false;
    for (let f = 0; f < 200; f++) {
      d.update(1 / 60);
      const s = scaleOf(d, 0);
      if (shrinking) assert.ok(s <= prev * (1 + 1e-6), `vy ${vy}: frame ${f} grew from ${prev} to ${s}`);
      if (s < prev - 1e-9 && prev !== Infinity) shrinking = true;
      prev = s;
    }
  }
  const g = new Debris({ terrain: flat });
  g.spawn(1, 0, 0, 0, 2, 0, 0, 0, 0x8a7356, 0.15, 3);
  g.p[1] = 0; g.v[0] = 2; g.v[1] = 0; g.v[2] = 0; g.life[0] = 0.3;   // on the ground, sliding at 2 m/s, in its last 0.4 s
  g.update(1 / 60);
  assert.equal(g.resting, 0, 'not put to rest at 2 m/s');
});

test('after a clear, new bits come and settle as before (the count of resting bits stays right)', () => {
  const d = new Debris({ terrain: flat });
  d.spawn(5, 0, 1, 0, 0, 0, 0, 2, 0x8a7356, 0.15, 3);
  run(d, 10);
  d.clear();
  d.spawn(3, 0, 1, 0, 0, 0, 0, 2, 0x8a7356, 0.15, 3);
  run(d, 10);
  assert.equal(d.resting, 3);
  d.clear(); assert.equal(d.resting, 0);
});

// review 11 test gap: nothing caught a bit that has nearly shrunk away being put to rest (it would stay, tiny, forever)
test('a bit that stops after it has shrunk past half goes on shrinking away; it is never kept', () => {
  const d = new Debris({ terrain: flat });
  d.spawn(1, 0, 0, 0, 0, 0, 0, 0, 0x8a7356, 0.15, 3);
  d.p[1] = 0.15 * 0.5; d.v[0] = 0; d.v[1] = 0; d.v[2] = 0; d.life[0] = 0.1;   // on the ground, still, a quarter size
  run(d, 1);
  assert.equal(d.resting, 0, 'not kept');
  assert.equal(scaleOf(d, 0), 0, 'gone');
});
