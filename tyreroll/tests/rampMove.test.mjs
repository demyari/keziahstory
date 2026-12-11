// node --test tests/rampMove.test.mjs — dragging the launch ramp on the hillside (1.34)
import test from 'node:test';
import assert from 'node:assert/strict';
import { RAMP_MOVE, clampMove, rampClear, rampBlocker, pickGround } from '../js/game/rampMove.js';
import { launchRampDef } from '../js/world/ramps.js';

const flat = () => 0;
const site = (x, z) => ({ position: { x, y: 0, z }, heading: 0 });

test('the ramp goes no further than 12 m from the spot\'s own pad', () => {
  assert.equal(RAMP_MOVE.max, 12);
  assert.deepEqual(clampMove({ x: 0, z: 0 }, 3, 4), { x: 3, z: 4 });
  const c = clampMove({ x: 10, z: 10 }, 10 + 30, 10 - 40);
  assert.ok(Math.abs(Math.hypot(c.x - 10, c.z - 10) - 12) < 1e-9);
  assert.ok(Math.abs((c.x - 10) / (c.z - 10) - (30 / -40)) < 1e-9, 'along the same line');
});

test('the ramp never stands in a house, a wall or a fence; a tunnel roof overhead is not in the way', () => {
  const def = launchRampDef(site(0, 0), 0, {}, 1);
  const house = { type: 'box', kind: 'house', cx: 0, cy: 3, cz: -10, hx: 4, hy: 3, hz: 4, yaw: 0 };
  const roof = { type: 'box', kind: 'tunnel', cx: 0, cy: 8.8, cz: -5, hx: 10, hy: 0.3, hz: 20, yaw: 0 };
  const wallFar = { type: 'box', kind: 'tunnel', cx: 30, cy: 4, cz: 0, hx: 0.25, hy: 4, hz: 20, yaw: 0 };
  const near = (list) => () => list;
  assert.equal(rampBlocker(def, near([house]), flat), house, 'a house on the slope');
  assert.ok(rampClear(def, near([roof, wallFar]), flat), 'under a roof, a wall well to the side');
  assert.ok(rampClear(def, near([{ ...house, broken: true }]), flat), 'a house already knocked down');
  const post = { type: 'cylinder', kind: 'post', x: 0, z: -3, y0: -0.2, y1: 1.15, r: 0.1 };
  assert.ok(!rampClear(def, near([post]), flat), 'a fence post in the middle of it');
  assert.ok(rampClear(def, near([{ ...post, x: 12 }]), flat), 'a post well to the side');
  const wire = { type: 'wire', ax: -20, ay: 0.6, az: -7, bx: 20, by: 0.6, bz: -7, r: 0.01 };
  assert.ok(!rampClear(def, near([wire]), flat), 'a fence\'s wires across it');
  // (1.34 review: nothing puts away a tree under a moved launch ramp, so a live tree is in the way; a felled one is not)
  const tree = { kind: 'tree', type: 'cylinder', x: 0, z: -5, y0: 0, y1: 8, r: 0.4 };
  assert.ok(!rampClear(def, near([tree]), flat), 'a tree in the middle of it');
  assert.ok(rampClear(def, near([{ ...tree, broken: true }]), flat), 'a tree already knocked down');
});

test('a finger on the screen meets the ground where the camera looks', () => {
  const o = { x: 0, y: 10, z: 0 };
  const p = pickGround(o, { x: 0, y: -1, z: -1 }, flat);
  assert.ok(Math.abs(p.x) < 1e-6 && Math.abs(p.z + 10) < 1e-3 && Math.abs(p.y) < 1e-9);
  const hill = (x, z) => -0.3 * z;                 // rising toward +Z, falling toward -Z
  const q = pickGround(o, { x: 0.2, y: -1, z: -2 }, hill);
  assert.ok(Math.abs(q.y - hill(q.x, q.z)) < 1e-9 && Math.abs(o.y + (-1 / Math.hypot(0.2, 1, 2)) * q.t - q.y) < 1e-3);
  assert.equal(pickGround(o, { x: 0, y: 1, z: -1 }, flat), null, 'the sky: nowhere');
});
