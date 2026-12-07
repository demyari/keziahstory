// Aim at a spot: the game finds the aim that rolls the tyre through a marker the player put on the hill.
// node --test tests/aimSolve.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';
import { solveAimNow } from '../js/game/aimSolve.js';

const terrain = new Terrain();
const PARAMS = { power: 0.85, aimYaw: 0, loft: 0.04, tilt: 0, yawOffset: 0, spin: 0.8, style: 'roll' };

/** Where a throw at this aim and power is, `R` m from the start (bare hill), or null. */
function pointAt(spec, site, aimYaw, power, R) {
  const b = new TyreBody(spec);
  b.applyThrow({ ...PARAMS, aimYaw, power, position: site.position, heading: site.heading, terrain });
  for (let t = 0; t < 30; t += 1 / 60) {
    b.step(1 / 60, terrain);
    if (Math.hypot(b.position.x - site.position.x, b.position.z - site.position.z) >= R) return { x: b.position.x, z: b.position.z };
  }
  return null;
}
/** How near a throw comes to (x, z). */
function nearest(spec, site, r, target) {
  const b = new TyreBody(spec);
  b.applyThrow({ ...PARAMS, aimYaw: r.aimYaw, power: r.power, position: site.position, heading: site.heading, terrain });
  let best = Infinity;
  for (let t = 0; t < 30; t += 1 / 60) { b.step(1 / 60, terrain); best = Math.min(best, Math.hypot(b.position.x - target.x, b.position.z - target.z)); }
  return best;
}

test('a marker anywhere a throw could reach is hit to within a couple of metres', () => {
  const spec = buildWheelSpec('car', 'steel', 1);
  let n = 0;
  for (const id of ['trig', 'harbourView', 'teHihi', 'woolshedRidge']) {
    const site = terrain.launchSites.find((s) => s.id === id);
    for (const [aim, R] of [[0.35, 60], [-0.3, 90], [0.1, 140]]) {
      const target = pointAt(spec, site, aim, 0.85, R);
      if (!target) continue;
      const r = solveAimNow(spec, PARAMS, site, terrain, target, { maxAim: 0.61 });
      assert.ok(r.reached, `${id} ${aim} ${R}: reached`);
      assert.ok(r.miss < 2, `${id} aim ${aim} at ${R} m: solved aim ${r.aimYaw.toFixed(3)} misses by ${r.miss.toFixed(2)} m in ${r.tries} goes`);
      const real = nearest(spec, site, r, target);
      assert.ok(real < 2.5, `${id}: thrown at the answer it passes ${real.toFixed(2)} m from the marker`);
      assert.ok(r.tries <= 14, `${r.tries} goes`);
      n++;
    }
  }
  assert.ok(n >= 9, `${n} markers tried`);
});

test('the same marker gives the same answer, and one out of reach says so', () => {
  const spec = buildWheelSpec('car', 'steel', 1);
  const site = terrain.launchSites.find((s) => s.id === 'trig');
  const target = pointAt(spec, site, 0.2, 0.85, 80);
  const a = solveAimNow(spec, PARAMS, site, terrain, target), b = solveAimNow(spec, PARAMS, site, terrain, target);
  assert.deepEqual(a, b);
  // behind the stand, up the hill: no throw gets there
  const back = { x: site.position.x + Math.sin(site.heading) * 60, z: site.position.z + Math.cos(site.heading) * 60 };
  const r = solveAimNow(spec, PARAMS, site, terrain, back);
  assert.ok(Math.abs(r.aimYaw) <= 0.61 + 1e-9);
  assert.ok(!r.reached || r.miss > 20, JSON.stringify(r));
  // well off to the side, past where the aim goes: it says so
  const h = site.heading - Math.PI / 2;
  const side = solveAimNow(spec, PARAMS, site, terrain, { x: site.position.x - Math.sin(h) * 80, z: site.position.z - Math.cos(h) * 80 }, { maxAim: 0.61 });
  assert.ok(side.edge && Math.abs(Math.abs(side.aimYaw) - 0.61) < 1e-9, JSON.stringify(side));
  assert.equal(a.edge, false);
});
