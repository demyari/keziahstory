// node --test tests/replay.test.mjs
// The best bit, again (js/game/replay.js): the tape of the tyre's poses, the moment picked, the speed of the clip and
// where its camera stands.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Tape, TAPE_HZ, bestMoment, replaySpeed, replayCamera, cameraAt, SLOWEST, BEFORE, AFTER, CAM_CLEAR, CAM_SIDE } from '../js/game/replay.js';

const q0 = { x: 0, y: 0, z: 0, w: 1 };
/** A run along +x at 10 m/s, 1 m up, filmed at 60 frames a second for `secs`. */
function runTape(secs = 8, tape = new Tape()) {
  for (let t = 0; t <= secs + 1e-9; t += 1 / 60) {
    const a = t * 0.5;
    tape.push(t, { x: t * 10, y: 1, z: 0 }, { x: 0, y: 0, z: Math.sin(a), w: Math.cos(a) });
  }
  return tape;
}

test('the tape keeps one pose each 1/30 s, in a buffer made once, and plays back in between', () => {
  const tape = runTape(4);
  assert.ok(Math.abs(tape.n - 4 * TAPE_HZ) <= 2, `${tape.n} poses for 4 s`);
  const buf = tape.d;
  const p = { x: 0, y: 0, z: 0 }, q = { x: 0, y: 0, z: 0, w: 0 };
  assert.ok(tape.sample(2.01, p, q));
  assert.ok(Math.abs(p.x - 20.1) < 1e-3 && p.y === 1, `x ${p.x}`);
  assert.ok(Math.abs(Math.hypot(q.x, q.y, q.z, q.w) - 1) < 1e-6, 'unit quaternion');
  assert.ok(Math.abs(q.z - Math.sin(1.005)) < 0.01, 'turned as far as it had then');
  // before the start and after the end: the first and last poses
  tape.sample(-5, p, q); assert.equal(p.x, 0);
  tape.sample(99, p, q); assert.ok(Math.abs(p.x - tape.end * 10) < 1e-3);
  // a new run reuses the same buffer
  tape.clear(); assert.equal(tape.n, 0); assert.equal(tape.sample(1, p, q), false);
  runTape(2, tape); assert.equal(tape.d, buf);
});

test('the tape takes nothing that is not a number, nothing out of order, and stops when full', () => {
  const tape = new Tape(1);
  assert.equal(tape.push(0, { x: NaN, y: 0, z: 0 }, q0), false);
  assert.equal(tape.push(0, { x: 0, y: 0, z: 0 }, q0), true);
  assert.equal(tape.push(-1, { x: 0, y: 0, z: 0 }, q0), false);
  for (let t = 0; t < 5; t += 1 / 60) tape.push(t, { x: t, y: 0, z: 0 }, q0);
  assert.equal(tape.n, tape.max, 'full');
  assert.ok(tape.end < 1.05, 'the first second kept');
});

test('a quaternion that flips sign between poses is played the short way round', () => {
  const tape = new Tape();
  tape.push(0, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0.0, w: 1 });
  tape.push(0.04, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -0.1, w: -0.995 });     // (almost the same turn, opposite sign)
  const q = { x: 0, y: 0, z: 0, w: 0 };
  tape.sample(0.02, { x: 0, y: 0, z: 0 }, q);
  assert.ok(Math.abs(q.w) > 0.99, `w ${q.w}: not through zero`);
});

test('the best moment is the hit worth most, with the tape around it', () => {
  const tape = runTape(8);
  const hits = [
    { kind: 'post', label: 'Post', points: 50, time: 1 },
    { kind: 'boom', label: 'Drum went off', points: 400, time: 5 },
    { kind: 'boom', label: 'Second drum', points: 400, time: 6 },
    { kind: 'lost', label: 'Bill', points: -900, time: 7 },
    { kind: 'odd', label: 'nan', points: NaN, time: 2 },
  ];
  const m = bestMoment(hits, tape);
  assert.equal(m.label, 'Drum went off', 'the first of equals');
  assert.equal(m.t, 5); assert.equal(m.t0, 5 - BEFORE); assert.equal(m.t1, 5 + AFTER);
  // near the ends of the tape it is cut to what there is
  const e = bestMoment([{ points: 10, time: 0.3, label: 'x' }], tape);
  assert.equal(e.t0, 0);
  // nothing worth anything, or no tape: no best bit
  assert.equal(bestMoment([{ points: 0, time: 1 }], tape), null);
  assert.equal(bestMoment([], tape), null);
  assert.equal(bestMoment(hits, new Tape()), null);
  assert.equal(bestMoment(null, tape), null);
});

test('the clip plays at full speed, slowing to its slowest at the hit', () => {
  assert.ok(Math.abs(replaySpeed(5, 5) - SLOWEST) < 1e-9);
  assert.ok(replaySpeed(3, 5) > 0.97 && replaySpeed(7, 5) > 0.97);
  assert.ok(replaySpeed(4.8, 5) < replaySpeed(4.5, 5));
  // how long a clip of BEFORE + AFTER seconds takes to watch, stepped at 60 frames a second
  let t = 5 - BEFORE, n = 0;
  while (t < 5 + AFTER) { t += (1 / 60) * replaySpeed(t, 5); n++; }
  const secs = n / 60;
  assert.ok(secs > BEFORE + AFTER && secs < 7, `${secs.toFixed(2)} s to watch`);
});

test('the camera keeps to the side of the tyre where the ground is lower, closer at the hit, never in the ground', () => {
  const tape = runTape(8);
  const m = bestMoment([{ points: 100, time: 4, label: 'x' }], tape);
  // ground rising toward -z: the camera keeps to +z, the low side
  const slope = (x, z) => -z * 0.5;
  const cam = replayCamera(m, tape, slope, { hit: { x: 0, y: 0, z: 0 } });
  assert.ok(Math.abs(cam.hit.x - 40) < 1e-3);
  assert.ok(cam.sz > 0.99, `side ${cam.sx}, ${cam.sz}`);
  const out = { x: 0, y: 0, z: 0 };
  // wherever the tyre goes, the camera is the same distance off to that side of it (the tyre never runs into it)
  cameraAt(cam, { x: 10, y: 1, z: 30 }, 2, slope, out);
  assert.ok(Math.abs(out.x - 10) < 1e-6 && out.z > 30 + CAM_SIDE * 0.95, `at ${JSON.stringify(out)}`);
  const far = out.z - 30;
  cameraAt(cam, { x: 40, y: 1, z: 0 }, 4, slope, out);
  assert.ok(out.z < far - 1, 'closer at the hit');
  // a wall of ground where the camera would be: lifted clear of it
  const wall = (x, z) => (z > 1 ? 100 : 0);
  cameraAt(cam, { x: 40, y: 1, z: 0 }, 4, wall, out);
  assert.equal(out.y, 100 + CAM_CLEAR);
});
