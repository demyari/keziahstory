// Hit assist: a tyre rolling at something roughly ahead turns gently onto it, without losing speed, and never steers at
// what would only stop it (a tree, a rock, the edge wall). node --test tests/hitAssist.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';
import { GROUNDS } from '../js/world/grounds.js';
import { TUNING } from '../js/physics/tuning.js';

// (1.24: the game ships with the pull toward things switched off, the player's call: "why did you make the tyre a magnet".
// The tests below that are about that pull switch it on to keep it working; the first test is about what ships.)
const SHIPPED = TUNING.hitAssist.objects;
TUNING.hitAssist.objects = true;

const flat = {
  waterLevel: -1e9, heightAt: () => 0, groundAt: () => GROUNDS.pasture,
  sample(x, z, o) { o.h = 0; o.nx = 0; o.ny = 1; o.nz = 0; o.ground = GROUNDS.pasture; return o; },
};
// a stand-in for the props: the colliders given, of a type the tyre passes through (only where it went is measured)
const world = (list) => ({ queryColliders(x, z, r, out) { let n = 0; for (const c of list) if (Math.abs((c.cx ?? c.x) - x) <= r && Math.abs((c.cz ?? c.z) - z) <= r) out[n++] = c; return n; } });
const thing = (kind, x, z, more = {}) => ({ type: 'marker', kind, cx: x, cy: 0.5, cz: z, r: 0.4, mass: 20, stiffness: 30000, broken: false, ...more });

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

test('as shipped (1.24), a rolling tyre is not pulled toward things: it goes where it was thrown, and only a picked spot is steered for', () => {
  TUNING.hitAssist.objects = SHIPPED;
  try {
    for (const side of [-3, 3]) {
      const t = [side, -14];
      const off = roll([thing('hayBale', ...t)], t, false), on = roll([thing('hayBale', ...t)], t, true);
      assert.equal(on.b.position.x, off.b.position.x, `side ${side}: the same line with the assist as without`);
      assert.equal(on.maxRate, 0, 'never turned');
    }
    // a spot picked on the hill is still steered for (thrown 7 m off it)
    const back = rollTo({ x: 7, z: -45 }, [thing('hayBale', -3, -12)], [7, -45]);
    assert.ok(back < 1.5, `the spot: within ${back.toFixed(2)} m`);
    assert.ok(rollTo({ x: 0, z: -45 }, [thing('hayBale', 2, -12)], [2, -12]) > 1.5, 'a bale on the way is not turned onto');
  } finally { TUNING.hitAssist.objects = true; }
});

test('(switched on) a tyre rolling past something 3 m off its line, 14 m ahead, turns onto it', () => {
  for (const side of [-3, 3]) {
    const t = [side, -14];
    const off = roll([thing('hayBale', ...t)], t, false), on = roll([thing('hayBale', ...t)], t, true);
    assert.ok(off.closest > 2.5, `without help it passes ${off.closest.toFixed(2)} m away`);
    assert.ok(on.closest < 0.6, `with help it comes within ${on.closest.toFixed(2)} m (side ${side})`);
    assert.ok(on.maxRate <= TUNING.hitAssist.rate + 1e-12, 'never turns faster than the cap');
  }
});

test('a cylinder (placed by x and z) and a soft fixed thing are aimed at too', () => {
  const drum = { type: 'marker', kind: 'redDrum', x: -3, z: -14, y0: 0, y1: 0.9, r: 0.29, mass: Infinity, stiffness: 20000, broken: false };
  assert.ok(roll([drum], [-3, -14]).closest < 0.6);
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
  for (const [kind, x, z, more] of [['tree', 3, -14], ['rock', -3, -12], ['edgeWall', 2, -10], ['hayBale', 2, 6], ['hayBale', 12, -10], ['hayBale', 0, -40],
    ['caravan', 3, -14, { mass: Infinity, stiffness: 4e5 }], ['bathtub', 3, -14, { mass: 200 }]]) {
    const r = roll([thing(kind, x, z, more)], [x, z], true);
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

/** As roll(), with a spot aimed at. */
function rollTo(goal, things, target) {
  const b = new TyreBody(buildWheelSpec('car', 'steel', 1));
  b.applyLaunch({ position: { x: 0, y: 0, z: 0 }, heading: 0, speed: 9, terrain: flat });
  b.goal = goal;
  const P = world(things);
  let closest = Infinity;
  for (let i = 0; i < 60 * 8; i++) { b.step(1 / 60, flat, P); closest = Math.min(closest, Math.hypot(b.position.x - target[0], b.position.z - target[1])); }
  return closest;
}

test('a spot aimed at: knocked off line, the tyre steers back to it; it turns only onto things on the way there', () => {
  // thrown 7 m off a spot 45 m away (as a knock off a fence would leave it): it comes back to it
  assert.ok(rollTo(null, [], [7, -45]) > 5, 'without a spot it carries on straight');
  const back = rollTo({ x: 7, z: -45 }, [], [7, -45]);
  assert.ok(back < 1.5, `with one it gets within ${back.toFixed(2)} m of it`);
  // a bale on the way to it is hit; one well off the way (but in the cone ahead) is let be
  const onWay = rollTo({ x: 0, z: -45 }, [thing('hayBale', 2, -12)], [2, -12]);
  assert.ok(onWay < 0.6, `the bale on the way: ${onWay.toFixed(2)} m`);
  const off = rollTo({ x: 0, z: -45 }, [thing('hayBale', -5, -12)], [-5, -12]);
  assert.ok(off > 3, `the bale off the way is passed by ${off.toFixed(2)} m`);
});

test('on the real hill, steering to a spot goes the same way at 30 and 60 fps (review 1.23: up to 53 m apart)', async () => {
  const { Terrain } = await import('../js/world/terrain.js');
  const T = new Terrain(), empty = { queryColliders: () => 0 };
  for (const [id, aim] of [['woolshedRidge', 0.3], ['trig', -0.3], ['harbourView', 0.2]]) {
    const site = T.launchSites.find((s) => s.id === id);
    const h = site.heading + aim;
    const goal = { x: site.position.x - Math.sin(h) * 120, z: site.position.z - Math.cos(h) * 120 };
    const go = (dt) => {
      const b = new TyreBody(buildWheelSpec('car', 'steel', 1));
      b.applyThrow({ power: 0.85, aimYaw: aim - 0.15, loft: 0.04, tilt: 0, yawOffset: 0, spin: 0.8, position: site.position, heading: site.heading, terrain: T });
      b.goal = goal;
      for (let t = 0; t < 14 - 1e-9; t += dt) b.step(dt, T, empty);
      return b.position;
    };
    const a = go(1 / 60), c = go(1 / 30);
    assert.ok(Math.hypot(a.x - c.x, a.z - c.z) < 2, `${id}: ${a.x.toFixed(1)},${a.z.toFixed(1)} at 60 fps vs ${c.x.toFixed(1)},${c.z.toFixed(1)} at 30`);
  }
});

test('the assist decides on the same clock whatever the frame rate (review 1.23: a 30 fps and a 60 fps phone went different ways)', () => {
  const things = [thing('hayBale', 3, -14), thing('hayBale', -4, -30), thing('hayBale', 6, -50)];
  const go = (dt) => {
    const b = new TyreBody(buildWheelSpec('car', 'steel', 1));
    b.applyLaunch({ position: { x: 0, y: 0, z: 0 }, heading: 0, speed: 9, terrain: flat });
    b.goal = { x: 10, z: -70 };
    const P = world(things);
    for (let t = 0; t < 7 - 1e-9; t += dt) b.step(dt, flat, P);
    return b.position;
  };
  const a = go(1 / 60), c = go(1 / 30), d = go(1 / 47);
  assert.ok(Math.hypot(a.x - c.x, a.z - c.z) < 0.3, `60 vs 30 fps: ${a.x.toFixed(2)},${a.z.toFixed(2)} vs ${c.x.toFixed(2)},${c.z.toFixed(2)}`);
  assert.ok(Math.hypot(a.x - d.x, a.z - d.z) < 0.3, `60 vs 47 fps: ${a.x.toFixed(2)},${a.z.toFixed(2)} vs ${d.x.toFixed(2)},${d.z.toFixed(2)}`);
});

test('the air case above would be steered at if it were on the ground (so the test is measuring air)', () => {
  const r = roll([thing('balloon', 3, -14, { mass: 5 })], [3, -14], true);
  assert.ok(r.maxRate > 0, 'a light thing on the ground ahead is steered at');
});

test('it never steers at something up in the air (a balloon, a plane) or over the tyre\'s head', () => {
  for (const more of [{ air: true, mass: 5 }, { cy: 10, mass: Infinity, stiffness: 2e4 }]) {
    const r = roll([thing('balloon', 3, -14, more)], [3, -14], true);
    assert.equal(r.maxRate, 0, JSON.stringify(more));
  }
});
