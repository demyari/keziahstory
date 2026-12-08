// How a run feels on the real hill: the tyre should mostly roll, not skip. Run: node --test tests/feel.test.mjs
// These guard against the surface turning back into a field of launch ramps (which once had a car wheel touching
// the ground 8% of the time, so it could neither steer nor slow down).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain, BUMP_FELT } from '../js/world/terrain.js';
import { GROUNDS } from '../js/world/grounds.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';
import { throwLimits } from '../js/physics/throw.js';

const terrain = new Terrain();
const DEG = Math.PI / 180;

test('the surface a tyre feels: soft bumps are flattened, hard ground is as drawn, and it lies between the smooth hill and the drawn one', () => {
  const S = terrain.tyreSurface, o = {}, f = {};
  let softer = 0, same = 0, n = 0;
  for (let i = 0; i < 4000; i++) {
    const x = ((i * 7919) % 1600) - 800, z = ((i * 104729) % 1500) - 700;
    terrain.groundSample(x, z, f);
    if (f.ground.isWater) continue;
    S.sample(x, z, o);
    const base = terrain.baseHeightAt(x, z), full = terrain.groundHeightAt(x, z);
    assert.ok(o.h >= Math.min(base, full) - 1e-9 && o.h <= Math.max(base, full) + 1e-9, 'between the smooth hill and the drawn ground');
    assert.ok(Math.abs(Math.hypot(o.nx, o.ny, o.nz) - 1) < 1e-9);
    assert.equal(S.heightAt(x, z), o.h);
    n++;
    if (BUMP_FELT[f.ground.id] !== undefined) { if (Math.abs(full - base) > 0.01) { assert.ok(Math.abs(o.h - base) < Math.abs(full - base)); softer++; } }
    else { assert.equal(o.h, full); same++; }
  }
  assert.ok(softer > 500 && n > 2000);
  assert.ok(BUMP_FELT.rock === undefined && BUMP_FELT.sealedRoad === undefined && BUMP_FELT.gravelRoad === undefined, 'hard ground is felt in full');
});

function bowl(tyre, siteId, aimDeg = 0, seconds = 30, speed = null) {
  const site = terrain.launchSites.find((s) => s.id === siteId);
  const spec = buildWheelSpec(...tyre), lim = throwLimits(spec);
  const b = new TyreBody(spec);
  b.applyThrow({ power: speed == null ? 0.9 : speed / lim.maxSpeed, aimYaw: aimDeg * DEG, loft: lim.canLift ? 0.04 : 0, tilt: 0, yawOffset: 0, spin: 0.8, position: site.position, heading: site.heading, terrain });
  let ground = 0, high = 0, n = 0;
  for (let i = 0; i < 120 * seconds; i++) {
    b.step(1 / 120, terrain, null); n++;
    if (b.groundContact) ground++;
    if ((b.stats.heightAboveGround || 0) > 1) high++;
    assert.ok(Number.isFinite(b.position.y));
  }
  return { ground: ground / n, high: high / n, top: b.stats.maxSpeed * 3.6, dist: b.stats.distance };
}

// The speeds this was set up with: until 1.23 a tyre was thrown with a person's strength (a car tyre at 0.9 of 4.9 m/s,
// a truck or tractor tyre shoved at about 2 m/s). This guards the ground itself, so it keeps those starts.
const HUMAN = { car: 4.4, truck: 2.2, tractorRear: 1.45 };

test('on the real hill a wheel spends a good share of the run on the ground and little of it high in the air', () => {
  for (const tyre of [['car', 'steel', 1], ['truck', 'truckSteel', 1], ['tractorRear', 'tractorSteel', 0]]) {
    let ground = 0, high = 0, k = 0;
    for (const site of ['trig', 'harbourView', 'damPaddock']) { const r = bowl(tyre, site, 0, 30, HUMAN[tyre[0]]); ground += r.ground; high += r.high; k++; }
    ground /= k; high /= k;
    // (the car 38%, the owner's call for 1.25: with the slope drift a quarter of before it measures 39.9%, was 43.6%)
    assert.ok(ground > (tyre[0] === 'car' ? 0.38 : 0.4), `${tyre[0]}: on the ground ${(ground * 100).toFixed(0)}% of the first 30 s`);
    assert.ok(high < 0.25, `${tyre[0]}: more than 1 m up ${(high * 100).toFixed(0)}% of the time`);
  }
});

// Since 1.23 every tyre is launched hard (the player's call: weight does not limit it). A fast tyre skips more; this
// keeps it a run along the ground with hops, not a string of flights. (Measured when set: car 37% on the ground and
// 24% more than 1 m up, truck 44% / 26%, tractor 53% / 21%.)
test('launched hard, a wheel still runs along the ground with hops rather than flying', () => {
  for (const tyre of [['car', 'steel', 1], ['truck', 'truckSteel', 1], ['tractorRear', 'tractorSteel', 0]]) {
    let ground = 0, high = 0, k = 0;
    for (const site of ['trig', 'harbourView', 'damPaddock']) { const r = bowl(tyre, site); ground += r.ground; high += r.high; k++; }
    ground /= k; high /= k;
    assert.ok(ground > 0.33, `${tyre[0]}: on the ground ${(ground * 100).toFixed(0)}% of the first 30 s`);
    assert.ok(high < 0.3, `${tyre[0]}: more than 1 m up ${(high * 100).toFixed(0)}% of the time`);
  }
});

test('turf is a dead landing, rock is a lively one', () => {
  const flat = (g) => ({ waterLevel: -1e9, heightAt: () => 0, sample(x, z, o) { o.h = 0; o.nx = 0; o.ny = 1; o.nz = 0; o.ground = g; o.waterY = -Infinity; o.rough = 0; return o; } });
  const drop = (tyre, g) => {
    const spec = buildWheelSpec(...tyre), b = new TyreBody(spec), t = flat(g);
    b.reset({ x: 0, y: spec.outerRadius + 1, z: 0 });
    let hit = false, apex = 0, prevVy = 0;
    for (let i = 0; i < 240 * 5; i++) {
      b.step(1 / 240, t, null);
      const c = b.position.y - spec.outerRadius;
      if (!hit) { if (c < 0.002) hit = true; } else if (prevVy > 0 && b.velocity.y <= 0) { apex = Math.max(0, c); break; }
      prevVy = b.velocity.y;
    }
    return apex;
  };
  const car = ['car', 'steel', 1], truck = ['truck', 'truckSteel', 1];
  const carTurf = drop(car, GROUNDS.pasture), carRock = drop(car, GROUNDS.rock);
  assert.ok(carTurf > 0.04 && carTurf < 0.25, `car wheel dropped 1 m on pasture rebounds ${carTurf.toFixed(2)} m`);
  assert.ok(carRock > 0.55, `on rock ${carRock.toFixed(2)} m`);
  const truckTurf = drop(truck, GROUNDS.pasture);
  assert.ok(truckTurf < 0.3, `truck wheel on pasture ${truckTurf.toFixed(2)} m`);
  assert.ok(drop(car, GROUNDS.mud) < 0.03);
});

test('a wide wheel thrown well off line swings toward the fall line in the first few seconds', () => {
  const wrap = (a) => { while (a > 180) a -= 360; while (a < -180) a += 360; return a; };
  const offs = [];
  for (const siteId of ['trig', 'harbourView', 'damPaddock']) for (const aim of [-25, 25]) {
    const site = terrain.launchSites.find((s) => s.id === siteId);
    const spec = buildWheelSpec('car', 'steel', 1);
    const b = new TyreBody(spec);
    b.applyThrow({ power: 0.9, aimYaw: aim * DEG, loft: 0.04, tilt: 0, yawOffset: 0, spin: 0.8, position: site.position, heading: site.heading, terrain });
    for (let i = 0; i < 120 * 6; i++) b.step(1 / 120, terrain, null);
    const e = 10, x = b.position.x, z = b.position.z;
    const gx = (terrain.baseHeightAt(x + e, z) - terrain.baseHeightAt(x - e, z)) / (2 * e), gz = (terrain.baseHeightAt(x, z + e) - terrain.baseHeightAt(x, z - e)) / (2 * e);
    offs.push(Math.abs(wrap(Math.atan2(-gx, gz) / DEG - Math.atan2(b.velocity.x, -b.velocity.z) / DEG)));
  }
  offs.sort((a, b) => a - b);
  assert.ok(offs[Math.floor(offs.length / 2)] < 16, `typically ${offs[Math.floor(offs.length / 2)].toFixed(0)}° off the fall line after 6 s (thrown 25° off)`);
});
