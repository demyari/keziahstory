// Aim at a spot: the game finds the aim that rolls the tyre through a marker the player put on the hill.
// node --test tests/aimSolve.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';
import { solveAimNow, aimSolver } from '../js/game/aimSolve.js';
import { RampSet, launchRampDef } from '../js/world/ramps.js';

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
const NOTHING = { queryColliders: () => 0 };
/** How near a throw comes to (x, z), thrown as the game throws it: steering for the spot. */
function nearest(spec, site, r, target, T = terrain) {
  const b = new TyreBody(spec);
  b.applyThrow({ ...PARAMS, aimYaw: r.aimYaw, power: r.power, position: site.position, heading: site.heading, terrain: T });
  b.goal = { x: target.x, z: target.z };
  let best = Infinity;
  for (let t = 0; t < 30; t += 1 / 60) { b.step(1 / 60, T, NOTHING); best = Math.min(best, Math.hypot(b.position.x - target.x, b.position.z - target.z)); }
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

test('from a launch ramp at any steepness, turned to the answer: the throw finds the spot (review 1.23)', () => {
  const spec = buildWheelSpec('car', 'steel', 1);
  const T = new Terrain();
  const site = T.launchSites.find((s) => s.id === 'trig');
  for (const level of [0, 2, 4]) {
    const set = new RampSet(T, [launchRampDef(site, 0, site.launch, level)]);
    T.setRamps(set);
    site.position.y = T.heightAt(site.position.x, site.position.z);
    const ramp = { on: (a) => { ramp.was = set.putShape(0, set.shapeFor(0, launchRampDef(site, a, site.launch, level))); }, off: () => { if (ramp.was) set.putShape(0, ramp.was); ramp.was = null; } };
    // (and at the player's own power, as the game asks since 1.24: a gentle push to a nearer spot)
    for (const [aim, R, power] of [[0.3, 70], [-0.4, 90], [0.3, 35, 0.5], [-0.4, 45, 0.5]]) {
      const h = site.heading + aim, target = { x: site.position.x - Math.sin(h) * R, z: site.position.z - Math.cos(h) * R };
      const before = set.ramps[0];
      const r = solveAimNow(spec, PARAMS, site, T, target, { maxAim: 0.61, ramp, ...(power ? { power } : {}) });
      if (power) assert.equal(r.power, power);
      assert.equal(set.ramps[0], before, 'the ramp is put back as it was');
      set.update(0, launchRampDef(site, r.aimYaw, site.launch, level));       // (the game turns it to the answer)
      const real = nearest(spec, site, r, target, T);
      assert.ok(r.reached && real < 2.5, `level ${level}, aim ${aim} at ${R} m: thrown at ${r.aimYaw.toFixed(3)} it passes ${real.toFixed(2)} m away (solver said ${r.miss.toFixed(2)})`);
      set.update(0, launchRampDef(site, 0, site.launch, level));
    }
  }
});

test('the yellow path, drawn for a spot, goes through the spot as the throw will (review 1.23)', async () => {
  const { PathPredictor } = await import('../js/game/predict.js');
  const spec = buildWheelSpec('car', 'steel', 1);
  const scene = { add() {}, remove() {} };
  for (const id of ['woolshedRidge', 'trig']) {
    const site = terrain.launchSites.find((s) => s.id === id);
    const target = pointAt(spec, site, -0.3, 0.85, 90);
    const r = solveAimNow(spec, PARAMS, site, terrain, target, { maxAim: 0.61 });
    const path = new PathPredictor(scene, terrain);
    path.request(spec, { ...PARAMS, aimYaw: r.aimYaw, power: r.power, goal: target }, site);
    for (let i = 0; i < 400 && !path.done; i++) path._work(50);
    let best = Infinity;
    for (let i = 1; i < path.points.length; i++) {
      // (nearest point of each piece of the band, not only its corners)
      const a = path.points[i - 1], b = path.points[i], dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((target.x - a.x) * dx + (target.z - a.z) * dz) / L));
      best = Math.min(best, Math.hypot(a.x + dx * t - target.x, a.z + dz * t - target.z));
    }
    const real = nearest(spec, site, r, target);
    assert.ok(Math.abs(best - real) < 1.5 && best < 2.5, `${id}: the band passes ${best.toFixed(2)} m from the spot, the throw ${real.toFixed(2)} m`);
  }
});

test('each try rolls on the launch ramp turned to its aim; at every pause, at the end and after a crash the real ramp is back (review 1.23)', () => {
  const spec = buildWheelSpec('car', 'steel', 1);
  const T = new Terrain();
  const site = T.launchSites.find((s) => s.id === 'trig');
  const set = new RampSet(T, [launchRampDef(site, 0, site.launch, 4)]);
  T.setRamps(set);
  site.position.y = T.heightAt(site.position.x, site.position.z);
  const real = set.ramps[0], tried = [];
  const ramp = { was: null,
    on(a) { tried.push(a); ramp.was = set.putShape(0, set.shapeFor(0, launchRampDef(site, a, site.launch, 4))); },
    off() { if (ramp.was) set.putShape(0, ramp.was); ramp.was = null; } };
  // the ground under the start, as the copies see it while they roll (the turned ramp, not the drawn one)
  const h = site.heading + 0.4, target = { x: site.position.x - Math.sin(h) * 80, z: site.position.z - Math.cos(h) * 80 };
  const job = aimSolver(spec, PARAMS, site, T, target, { maxAim: 0.61, ramp });
  let pauses = 0, r;
  for (;;) {
    r = job.next();
    assert.equal(set.ramps[0], real, 'the real ramp is in place whenever the solver pauses');
    if (r.done) break;
    pauses++;
  }
  assert.ok(pauses > 5 && tried.length > 0 && tried.includes(r.value.aimYaw), `rolled at the aims it tried: ${tried.length} turns, answer ${r.value.aimYaw}`);
  assert.ok(tried.some((a) => a !== 0), 'turned away from where the ramp is drawn');
  // a crash in the middle of a roll (here: the ground throws) still puts the real ramp back
  // (the tyre feels the ground through terrain.tyreSurface: that is where the crash is put)
  const surf = T.tyreSurface, bad = Object.create(T), badSurf = Object.create(surf); let n = 0;
  badSurf.sample = function (...a) { if (++n > 3000) throw new Error('boom'); return surf.sample(...a); };
  Object.defineProperty(bad, 'tyreSurface', { value: badSurf });
  const job2 = aimSolver(spec, PARAMS, site, bad, target, { maxAim: 0.61, ramp });
  assert.throws(() => { for (;;) if (job2.next().done) break; }, /boom/);
  assert.equal(set.ramps[0], real, 'after the crash the real ramp is back');
});

test('given the player\'s power, only the aim is worked out: a gentle push stays a gentle push (1.24, "pick all options, push off, lob")', () => {
  const spec = buildWheelSpec('car', 'steel', 1);
  const site = terrain.launchSites.find((s) => s.id === 'trig');
  const target = pointAt(spec, site, 0.2, 0.3, 25);
  assert.ok(target, 'a gentle push gets 25 m');
  let r; const job = aimSolver(spec, { ...PARAMS, power: 0.3 }, site, terrain, target, { power: 0.3 });
  for (;;) { const s = job.next(); if (s.done) { r = s.value; break; } }
  assert.equal(r.power, 0.3, 'the power given is the power used');
  assert.ok(nearest(spec, site, r, target) < 3, `aimed at that power it gets there (${nearest(spec, site, r, target).toFixed(2)} m)`);
});
