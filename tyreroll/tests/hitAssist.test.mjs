// Hit assist: a tyre rolling at something roughly ahead turns gently onto it, without losing speed, and never steers at
// what would only stop it (a tree, a rock, the edge wall). node --test tests/hitAssist.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';
import { GROUNDS } from '../js/world/grounds.js';
import { TUNING } from '../js/physics/tuning.js';

const flat = {
  waterLevel: -1e9, heightAt: () => 0, groundAt: () => GROUNDS.pasture,
  sample(x, z, o) { o.h = 0; o.nx = 0; o.ny = 1; o.nz = 0; o.ground = GROUNDS.pasture; return o; },
};
// a stand-in for the props: the colliders given, of a type the tyre passes through (only where it went is measured)
const world = (list) => ({ queryColliders(x, z, r, out) { let n = 0; for (const c of list) if (Math.abs(c.cx - x) <= r && Math.abs(c.cz - z) <= r) out[n++] = c; return n; } });
const thing = (kind, x, z) => ({ type: 'marker', kind, cx: x, cy: 0.5, cz: z, r: 0.4, broken: false });

/** Bowl a car tyre down -z at 9 m/s; the closest its centre came to (x, z), and its speed and the turn it made. */
function roll(things, target, assist = true) {
  const b = new TyreBody(buildWheelSpec('car', 'steel', 1));
  b.applyLaunch({ position: { x: 0, y: 0, z: 0 }, heading: 0, speed: 9, terrain: flat });
  b.assist = assist;
  const P = world(things);
  let closest = Infinity, maxRate = 0;
  for (let i = 0; i < 60 * 4; i++) {
    b.step(1 / 60, flat, P);
    maxRate = Math.max(maxRate, Math.abs(b.assistRate));
    closest = Math.min(closest, Math.hypot(b.position.x - target[0], b.position.z - target[1]));
  }
  return { closest, maxRate, b };
}

test('a tyre rolling past something 3 m off its line, 14 m ahead, turns onto it', () => {
  for (const side of [-3, 3]) {
    const t = [side, -14];
    const off = roll([thing('hayBale', ...t)], t, false), on = roll([thing('hayBale', ...t)], t, true);
    assert.ok(off.closest > 2.5, `without help it passes ${off.closest.toFixed(2)} m away`);
    assert.ok(on.closest < 0.6, `with help it comes within ${on.closest.toFixed(2)} m (side ${side})`);
    assert.ok(on.maxRate <= TUNING.hitAssist.rate + 1e-12, 'never turns faster than the cap');
  }
});

test('turning onto it costs no speed: the yaw of the whole tyre keeps its energy', () => {
  const b = new TyreBody(buildWheelSpec('car', 'steel', 1));
  b.applyLaunch({ position: { x: 0, y: 0, z: 0 }, heading: 0.3, speed: 9, terrain: flat });
  b.step(1 / 60, flat, null);
  const v0 = Math.hypot(b.vx, b.vy, b.vz), L0 = Math.hypot(b.Lx, b.Ly, b.Lz), y0 = b.vy, Ly0 = b.Ly;
  const ax0 = b.axis.clone();
  for (let i = 0; i < 1000; i++) b._yaw(0.001);
  assert.ok(Math.abs(Math.hypot(b.vx, b.vy, b.vz) - v0) < 1e-9 && Math.abs(Math.hypot(b.Lx, b.Ly, b.Lz) - L0) < 1e-9);
  assert.ok(Math.abs(b.vy - y0) < 1e-12 && Math.abs(b.Ly - Ly0) < 1e-12, 'only turned about the vertical');
  b._axis(); b._sync();
  // the wheel's axle turned by the same 1 rad as its velocity
  const ax1 = b.axis;
  const turn = Math.atan2(ax0.x * ax1.z - ax0.z * ax1.x, ax0.x * ax1.x + ax0.z * ax1.z);
  assert.ok(Math.abs(Math.abs(turn) - 1) < 1e-6, `axle turned ${turn.toFixed(4)} rad`);
  const vh = Math.atan2(-b.vx, -b.vz);
  assert.ok(Math.abs(vh - 1.3) < 1e-9, `heading 0.3 + 1 rad, now ${vh.toFixed(4)}`);
});

test('it does not steer at a tree, a rock, the edge wall, something behind or far off to the side', () => {
  for (const [kind, x, z] of [['tree', 3, -14], ['rock', -3, -12], ['edgeWall', 2, -10], ['hayBale', 2, 6], ['hayBale', 12, -10], ['hayBale', 0, -40]]) {
    const r = roll([thing(kind, x, z)], [x, z], true);
    assert.equal(r.maxRate, 0, `${kind} at (${x}, ${z})`);
  }
});

test('nothing happens while flying, and the same throw goes the same way every time', () => {
  const t = [3, -14];
  const b = new TyreBody(buildWheelSpec('car', 'steel', 1));
  b.applyLaunch({ position: { x: 0, y: 3, z: 0 }, heading: 0, speed: 9, terrain: flat });
  b.state = 'flying';
  b.step(1 / 60, flat, world([thing('hayBale', ...t)]));
  assert.equal(b.assistRate, 0, 'in the air');
  const a = roll([thing('hayBale', ...t)], t).b, c = roll([thing('hayBale', ...t)], t).b;
  assert.equal(a.position.x, c.position.x); assert.equal(a.position.z, c.position.z);
});
