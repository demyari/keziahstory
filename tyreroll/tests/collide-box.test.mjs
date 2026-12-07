// node --test tests/collide-box.test.mjs — box colliders that tilt with the ground (cars and utes on a slope)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collideBox } from '../js/physics/collide.js';

// an upright tyre, radius 0.3, rolling along X (axle along Z)
const tyre = (x, y, z) => ({ cx: x, cy: y, cz: z, ux: 0, uy: 0, uz: 1, a: 0.22, b: 0.06, rs: 0.08, R: 0.3 });
const out = () => ({ pen: 0, nx: 0, ny: 0, nz: 0, px: 0, py: 0, pz: 0 });
// a car body 4 m long (along X when yaw is PI/2... keep yaw 0: long side along Z), 1.6 wide, 1.2 tall
const box = (extra = {}) => ({ type: 'box', cx: 0, cy: 1, cz: 0, hx: 0.8, hy: 0.6, hz: 2, yaw: 0, ...extra });

test('a level box is unchanged: same answers with pitch and roll at 0 as without them', () => {
  for (const [x, y, z] of [[0, 1.85, 0], [1.05, 1, 0.5], [0.3, 1.2, 2.25], [0.95, 1.65, 2.1], [3, 1, 0]]) {
    const a = out(), b = out();
    const ha = collideBox(tyre(x, y, z), box({ yaw: 0.4 }), a);
    const hb = collideBox(tyre(x, y, z), box({ yaw: 0.4, pitch: 0, roll: 0 }), b);
    assert.equal(ha, hb, `${x},${y},${z}`);
    if (ha) for (const k of Object.keys(a)) assert.ok(Math.abs(a[k] - b[k]) < 1e-12, k);
  }
});

test('a box pitched nose-up: a tyre on the raised nose is hit, and one low at the tail, where the level box was, is not', () => {
  // rotation order as the cars use (YXZ: yaw, then roll about X, then pitch about Z). Pitch about Z tilts the X axis,
  // so here the box is long along X and +X is the nose.
  const long = { type: 'box', cx: 0, cy: 1, cz: 0, hx: 2, hy: 0.6, hz: 0.8, yaw: 0 };
  const p = 0.35, s = Math.sin(p), c = Math.cos(p);
  const top = (lx) => [lx * c - 0.6 * s, 1 + lx * s + 0.6 * c];     // a point on the pitched top face, in world x, y
  const [nx, ny] = top(1.6);
  const onNose = tyre(nx, ny + 0.25, 0);                            // 5 cm into the bonnet
  const level = out(), tilted = out();
  assert.equal(collideBox(onNose, long, level), false, 'the level box is far below there');
  assert.equal(collideBox(onNose, { ...long, pitch: p }, tilted), true, 'the tilted one is hit');
  assert.ok(tilted.ny > 0.7, 'pushed up off the bonnet');
  assert.ok(tilted.pen > 0.02 && tilted.pen < 0.08, String(tilted.pen));
  const tail = tyre(-1.4, 1.6 + 0.25, 0);                           // 5 cm into the level box's top, at the tail
  assert.equal(collideBox(tail, long, out()), true);
  assert.equal(collideBox(tail, { ...long, pitch: p }, out()), false, 'the tail has dropped away from it');
});

test('a box rolled onto one side: its high side is where the hit is', () => {
  const r = 0.3, sr = Math.sin(r), cr = Math.cos(r);
  // rolled about X by +r: local +Z goes down (ez = (0, -sin r, cos r)), so the -Z side is up
  const topAt = (z) => { const lz = (z - 0.6 * sr) / cr; return 1 + 0.6 * cr - lz * sr; };
  const hi = tyre(0, topAt(-0.4) + 0.25, -0.4);
  assert.equal(collideBox(hi, box(), out()), false, 'above the level box');
  assert.equal(collideBox(hi, box({ roll: r }), out()), true, 'into the raised side');
  const lo = tyre(0, 1.6 + 0.25, 0.4);
  assert.equal(collideBox(lo, box(), out()), true);
  assert.equal(collideBox(lo, box({ roll: r }), out()), false, 'the low side has dropped away');
});
