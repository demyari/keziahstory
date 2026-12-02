// Scoring hoops. Run: node --test tests/targets.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Targets, planTargets, traceFallLine } from '../js/game/targets.js';
import { Scoring } from '../js/game/scoring.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';

const terrain = new Terrain();

test('every launch spot has a few hoops, above ground, on dry land, the same every time', () => {
  for (const site of terrain.launchSites) {
    const a = planTargets(terrain, site), b = planTargets(terrain, site);
    assert.ok(a.length >= 3 && a.length <= 5, `${site.id}: ${a.length} hoops`);
    assert.deepEqual(a, b);
    for (const t of a) {
      const gy = terrain.heightAt(t.x, t.z);
      assert.ok(t.y - t.r > gy - 0.6, `${t.id} bottom is not buried`);
      assert.ok(!terrain.groundAt(t.x, t.z).isWater, `${t.id} is on land`);
      assert.ok(Math.abs(Math.hypot(t.nx, t.nz) - 1) < 0.01);
      assert.ok(t.points >= 100);
      const d = Math.hypot(t.x - site.position.x, t.z - site.position.z);
      assert.ok(d > 20, `${t.id} is not on top of the thrower (${d.toFixed(0)} m)`);
    }
    assert.equal(new Set(a.map((t) => t.id)).size, a.length);
  }
});

test('the fall-line fallback also gives a course for an unknown spot', () => {
  const s0 = terrain.launchSites[0];
  const site = { id: 'somewhere-new', position: s0.position, heading: s0.heading };
  const line = traceFallLine(terrain, site);
  assert.ok(line.length > 30);
  assert.ok(terrain.heightAt(line[line.length - 1].x, line[line.length - 1].z) < site.position.y - 20, 'the line goes downhill');
  assert.ok(planTargets(terrain, site).length >= 3);
});

test('passing through a hoop scores once; missing it does not; reset brings it back', () => {
  const targets = new Targets(terrain);
  const list = targets.setSite(terrain.launchSites[0]);
  const t = list[0];
  const P = (k, side = 0, up = 0) => ({ x: t.x + t.nx * k - t.nz * side, y: t.y + up, z: t.z + t.nz * k + t.nx * side, copy() {} });
  const step = (p) => targets.update(1 / 60, 0, { x: p.x, y: p.y, z: p.z }, 0.3);
  assert.equal(step(P(-3)).length, 0);
  const hits = step(P(3));
  assert.equal(hits.length, 1); assert.equal(hits[0].id, t.id);
  assert.equal(step(P(-3)).length, 0, 'already taken');
  targets.reset();
  assert.equal(step(P(-3, t.r + 2)).length, 0);
  assert.equal(step(P(3, t.r + 2)).length, 0, 'went past the side of it');
  targets.reset();
  step(P(-3, 0, t.r + 3));
  assert.equal(step(P(3, 0, t.r + 3)).length, 0, 'went over the top');
  // the other player taking it does not stop me scoring it
  targets.reset();
  targets.markTaken(t.id, true);
  step(P(-3));
  assert.equal(step(P(3)).length, 1);
});

test('hoops are not solid: a tyre rolls through one exactly as if it were not there', () => {
  const site = terrain.launchSites[0];
  const spec = buildWheelSpec('car', 'steel', 1);
  const run = (withTargets) => {
    const targets = withTargets ? new Targets(terrain) : null;
    if (targets) targets.setSite(site);
    const b = new TyreBody(spec);
    b.applyThrow({ power: 0.8, aimYaw: 0, loft: 0.05, tilt: 0, yawOffset: 0, spin: 0.8, position: site.position, heading: site.heading, terrain });
    for (let i = 0; i < 600; i++) { b.step(1 / 60, terrain, null); if (targets) targets.update(1 / 60, i / 60, b.position, spec.outerRadius); }
    return [b.position.x, b.position.y, b.position.z, b.velocity.x, b.velocity.y, b.velocity.z];
  };
  assert.deepEqual(run(true), run(false));
});

test('scoring: a hoop adds its points once and shows up in the result', () => {
  const sc = new Scoring({ tyreSpec: { mass: 18 }, site: { id: 'trig' } });
  sc.start();
  sc.update(0.1, { distance: 100, maxSpeed: 10 });
  const a = sc.onTarget({ id: 'trig-t1', name: 'Warm-up hoop', points: 200 });
  assert.equal(a.points, 200); assert.equal(a.kind, 'target');
  assert.equal(sc.onTarget({ id: 'trig-t1', name: 'Warm-up hoop', points: 200 }), null);
  sc.onTarget({ id: 'trig-t3', name: 'Sky hoop', points: 700, air: true });
  const res = sc.finish({ distance: 100, maxSpeed: 10 });
  const line = res.lines.find((l) => /hoop/i.test(l.label));
  assert.ok(line, 'hoops line in the breakdown');
  assert.equal(line.points, 900);
  assert.ok(res.total >= 1000);
});
