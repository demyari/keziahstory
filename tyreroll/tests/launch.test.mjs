// The launch ramp every throw starts from, tyre pressure, wheel weights, the newer tyres and the ski-jump stage.
// Run: node --test tests/launch.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { RampSet, launchRampDef, launchReach, LAUNCH } from '../js/world/ramps.js';
import { RAMP_DATA } from '../js/world/rampData.js';
import { TARGET_DATA } from '../js/game/targetData.js';
import { planTargets } from '../js/game/targets.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { TYRES, RIMS, rimsFor, buildWheelSpec, pressureRange, WEIGHT_KINDS } from '../js/data/tyres.js';
import { throwLimits } from '../js/physics/throw.js';
import { cleanSel } from '../js/net/session.js';

const terrain = new Terrain();
const G = 9.81;

/** Throw from the top of the launch ramp, the way the game does. Returns the body after `seconds`. */
function throwFrom(site, spec, { aim = 0, power = 0.7, seconds = 6, stage = [], each = null } = {}) {
  terrain.setRamps(new RampSet(terrain, [launchRampDef(site, aim), ...stage]));
  const stand = { x: site.position.x, y: terrain.heightAt(site.position.x, site.position.z), z: site.position.z };
  const lim = throwLimits(spec);
  const b = new TyreBody(spec);
  b.applyThrow({ power, aimYaw: aim, loft: lim.canLift ? 0.06 : 0, tilt: 0, yawOffset: 0, spin: 0.8, position: stand, heading: site.heading, terrain });
  for (let i = 0; i < 60 * seconds; i++) {
    b.step(1 / 60, terrain, null);
    assert.ok(Number.isFinite(b.position.y) && Number.isFinite(b.velocity.x), 'the simulation stays finite');
    if (each) each(b, i / 60);
  }
  terrain.setRamps(null);
  return b;
}

test('the launch ramp: a platform above the hill at every spot, joined to the ground with no steps, whichever way it points', () => {
  const o = {};
  for (const site of terrain.launchSites) {
    for (const aim of [-0.6, -0.2, 0, 0.35, 0.6]) {
      const def = launchRampDef(site, aim);
      const set = new RampSet(terrain, [def]);
      terrain.setRamps(set);
      const r = set.ramps[0];
      const top = terrain.heightAt(site.position.x, site.position.z);
      const H = (site.launch && site.launch.H) || LAUNCH.H;
      assert.ok(Math.abs(top - (terrain.groundHeightAt(site.position.x, site.position.z) + H)) < 1e-6, `${site.id}: the thrower stands ${H} m above the hill`);
      terrain.sample(site.position.x, site.position.z, o);
      assert.equal(o.ground.id, 'ramp');
      assert.equal(o.ground.rampKind, 'launch');
      assert.ok(o.ny > 0.99, 'the platform is nearly level');
      // it tips forward a little, toward the aim
      const fwd = terrain.heightAt(site.position.x + def.dx, site.position.z + def.dz);
      assert.ok(fwd < top && fwd > top - 0.3, 'tipped gently forward');
      // down the centre line the deck only ever descends, and meets the hill at its foot
      let prev = top;
      for (let s = 0.5; s <= launchReach(site) - 5; s += 0.5) {      // (its last few metres follow the hill, which may be bumpy)
        const h = terrain.heightAt(site.position.x + def.dx * s, site.position.z + def.dz * s);
        assert.ok(h <= prev + 0.02, `${site.id} aim ${aim}: the deck rises at ${s} m`);
        prev = h;
      }
      const fx = site.position.x + def.dx * launchReach(site), fz = site.position.z + def.dz * launchReach(site);
      assert.ok(Math.abs(terrain.heightAt(fx, fz) - terrain.groundHeightAt(fx, fz)) < 0.15, 'the foot is on the ground');
      // no steps anywhere on or around it (the steepest part is where two banks meet)
      let worst = 0;
      for (let x = r.minX - 1; x < r.maxX + 1; x += 0.41) for (let z = r.minZ - 1; z < r.maxZ + 1; z += 0.1) {
        const extra = Math.abs(terrain.heightAt(x, z + 0.1) - terrain.heightAt(x, z)) - Math.abs(terrain.groundHeightAt(x, z + 0.1) - terrain.groundHeightAt(x, z));
        if (extra > worst) worst = extra;
      }
      assert.ok(worst < 0.4, `${site.id} aim ${aim}: jump of ${(worst * 100).toFixed(0)} cm over 10 cm`);
    }
    terrain.setRamps(null);
  }
});

test('swivelling the launch ramp rebuilds just that ramp, and matches one built pointing that way', () => {
  const site = terrain.launchSites[0];
  const kicker = { kind: 'kicker', x: site.position.x - Math.sin(site.heading) * 60, z: site.position.z - Math.cos(site.heading) * 60, dx: -Math.sin(site.heading), dz: -Math.cos(site.heading), L: 10, W: 8, lip: 0.2 };
  const set = new RampSet(terrain, [launchRampDef(site, 0), kicker]);
  const mesh = set.mesh, kickerMesh = mesh.children[1], kickerRamp = set.ramps[1];
  set.update(0, launchRampDef(site, 0.4));
  assert.equal(mesh.children.length, 2);
  assert.equal(mesh.children[1], kickerMesh, 'the other ramp is left alone');
  assert.equal(set.ramps[1], kickerRamp);
  assert.equal(mesh.children[0].parent, mesh);
  const fresh = new RampSet(terrain, [launchRampDef(site, 0.4), kicker]);
  for (let i = 0; i < 300; i++) {
    const x = site.position.x + ((i * 7) % 60) - 30, z = site.position.z + ((i * 13) % 60) - 30, g = terrain.groundHeightAt(x, z);
    assert.equal(set.heightAt(x, z, g), fresh.heightAt(x, z, g));
  }
  assert.ok(set.triangles < 6000, 'cheap to draw');
});

test('the launch ramp gets every wheel going: the heaviest rolls off by itself, and a launch sends it where it is aimed', () => {
  const site = terrain.launchSites.find((s) => s.id === 'damPaddock');
  const dump = buildWheelSpec('dumpTruck', 'none', 1);
  assert.ok(throwLimits(dump).canLift && dump.mass > 800, 'launched like any other (1.22)');
  const b = throwFrom(site, dump, { power: 0, seconds: 9 });
  assert.ok(b.stats.maxSpeed * 3.6 > 30, `a ${Math.round(dump.mass)} kg tyre left alone reaches ${(b.stats.maxSpeed * 3.6).toFixed(0)} km/h`);
  // aim: where the wheel is 2.5 s after the throw follows the ramp
  for (const [tyre, rim, size] of [['car', 'steel', 1], ['truck', 'truckSteel', 1]]) {
    const at = (aim) => {
      const body = throwFrom(site, buildWheelSpec(tyre, rim, size), { aim, seconds: 2.5 });
      const dx = body.position.x - site.position.x, dz = body.position.z - site.position.z;
      // bearing relative to the spot's heading (+ = left, like aimYaw)
      let a = Math.atan2(-dx, -dz) - site.heading;
      while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI;
      return { a, d: Math.hypot(dx, dz) };
    };
    const left = at(0.4), mid = at(0), right = at(-0.4);
    assert.ok(mid.d > 8, `${tyre}: ${mid.d.toFixed(0)} m in 2.5 s`);
    assert.ok(left.a > mid.a + 0.2 && right.a < mid.a - 0.2, `${tyre}: goes where the ramp points (${left.a.toFixed(2)}, ${mid.a.toFixed(2)}, ${right.a.toFixed(2)})`);
  }
});

test('tyre pressure: pumping it up makes it bouncier and faster, letting it down makes it grip', () => {
  for (const [tyre, rim, size] of [['car', 'steel', 1], ['truck', 'truckSteel', 1], ['mtb', 'bikeSpoked', 0], ['dragSlick', 'steel', 1], ['aircraft', 'aircraftAlloy', 2]]) {
    const pr = pressureRange(tyre, size);
    assert.ok(pr.min < pr.rated && pr.rated < pr.max);
    const lo = buildWheelSpec(tyre, rim, size, { pressureKPa: pr.min }), mid = buildWheelSpec(tyre, rim, size), hi = buildWheelSpec(tyre, rim, size, { pressureKPa: pr.max });
    assert.equal(mid.airPressureKPa, pr.rated);
    assert.equal(lo.airPressureKPa, pr.min); assert.equal(hi.airPressureKPa, pr.max);
    assert.ok(lo.restitution < mid.restitution && mid.restitution <= hi.restitution, `${tyre}: bounce ${lo.restitution.toFixed(2)} < ${mid.restitution.toFixed(2)} <= ${hi.restitution.toFixed(2)}`);
    assert.ok(lo.rollingResistance > mid.rollingResistance && mid.rollingResistance > hi.rollingResistance, `${tyre}: soft drags more`);
    assert.ok(lo.mu > mid.mu && mid.mu > hi.mu, `${tyre}: soft grips more`);
    assert.equal(lo.mass, mid.mass);
    // out-of-range requests are clamped, not trusted
    assert.equal(buildWheelSpec(tyre, rim, size, { pressureKPa: 1e9 }).airPressureKPa, pr.max);
    assert.equal(buildWheelSpec(tyre, rim, size, { pressureKPa: -5 }).airPressureKPa, pr.min);
  }
  // a tyre with no rim holds no air: nothing to set
  const bare = buildWheelSpec('car', 'none', 1, { pressureKPa: 400 });
  assert.equal(bare.pressureRange, null);
  assert.deepEqual({ ...bare, name: '' }, { ...buildWheelSpec('car', 'none', 1), name: '' });
  // dropped on hard ground, the pumped-up one comes back higher
  const rebound = (spec) => {
    const flat = { heightAt: () => 0, sample: (x, z, o) => { o.h = 0; o.nx = 0; o.ny = 1; o.nz = 0; o.ground = { id: 'rock', mu: 0.8, rollRes: 0.01, restitution: 0.9, stiffness: 5e7, damping: 1e4, sinkage: 0, drag: 0, isWater: false, index: 0 }; o.waterY = -Infinity; o.rough = 0; return o; } };
    const b = new TyreBody(spec);
    b.reset({ x: 0, y: spec.outerRadius + 1, z: 0 });
    let hit = false, top = 0;
    for (let i = 0; i < 60 * 3; i++) {
      b.step(1 / 60, flat, null);
      const h = b.position.y - spec.outerRadius;
      if (!hit && b.velocity.y > 0.2) hit = true;
      if (hit) top = Math.max(top, h);
    }
    return top;
  };
  const pr = pressureRange('car', 1);
  const soft = rebound(buildWheelSpec('car', 'steel', 1, { pressureKPa: pr.min })), hard = rebound(buildWheelSpec('car', 'steel', 1, { pressureKPa: pr.max }));
  assert.ok(hard > soft + 0.08, `1 m drop: ${soft.toFixed(2)} m back at ${Math.round(pr.min * 0.145)} psi, ${hard.toFixed(2)} m at ${Math.round(pr.max * 0.145)} psi`);
});

test('wheel weights: balanced lead makes a heavier flywheel; a lump on one side makes it gallop; opposite lumps make it shimmy', () => {
  assert.deepEqual(WEIGHT_KINDS, ['none', 'balanced', 'lopsided', 'wobble']);
  const plain = buildWheelSpec('car', 'steel', 1);
  const bal = buildWheelSpec('car', 'steel', 1, { weights: { kind: 'balanced', amount: 0.2 } });
  const lop = buildWheelSpec('car', 'steel', 1, { weights: { kind: 'lopsided', amount: 0.2 } });
  const wob = buildWheelSpec('car', 'steel', 1, { weights: { kind: 'wobble', amount: 0.2 } });
  assert.equal(plain.imbalance, null);
  for (const s of [bal, lop, wob]) {
    assert.ok(Math.abs(s.mass - plain.mass * 1.2) < 1e-6, 'a fifth heavier');
    assert.ok(s.inertia.axial > plain.inertia.axial, 'and harder to spin up');
  }
  assert.equal(bal.imbalance, null);
  assert.ok(lop.imbalance.mr > 0 && !lop.imbalance.couple);
  assert.ok(wob.imbalance.couple > 0 && !wob.imbalance.mr);
  // silly amounts are capped
  assert.ok(buildWheelSpec('car', 'steel', 1, { weights: { kind: 'lopsided', amount: 50 } }).mass <= plain.mass * 1.61);
  assert.equal(buildWheelSpec('car', 'steel', 1, { weights: { kind: 'nonsense', amount: 0.2 } }).imbalance, null);
  // rolled along flat hard ground at the same speed: the lopsided one's load on the ground swings up and down with
  // every turn, the balanced one's stays steady
  const flat = { heightAt: () => 0, sample: (x, z, o) => { o.h = 0; o.nx = 0; o.ny = 1; o.nz = 0; o.ground = { id: 'sealedRoad', mu: 0.9, rollRes: 0.01, restitution: 0.8, stiffness: 5e7, damping: 1e4, sinkage: 0, drag: 0, isWater: false, index: 0 }; o.waterY = -Infinity; o.rough = 0; return o; } };
  const roll = (spec) => {
    const b = new TyreBody(spec);
    b.applyThrow({ power: 1, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 1, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: flat });
    let lo = Infinity, hi = 0, tilt = 0, n = 0;
    for (let i = 0; i < 60 * 3; i++) {
      b.step(1 / 60, flat, null);
      assert.ok(Number.isFinite(b.position.x + b.position.y + b.position.z));
      if (i > 30 && b.stats.speed > 3) { const f = b.contact.active ? b.contact.force / (spec.mass * G) : 0; lo = Math.min(lo, f); hi = Math.max(hi, f); tilt = Math.max(tilt, Math.abs(b.axis.y)); n++; }
    }
    return { swing: hi - lo, tilt, n };
  };
  const a = roll(bal), l = roll(lop), w = roll(wob);
  assert.ok(a.n > 30 && l.n > 30 && w.n > 30);
  assert.ok(l.swing > a.swing + 0.3, `load swing: balanced ${a.swing.toFixed(2)} g, lopsided ${l.swing.toFixed(2)} g`);
  assert.ok(w.tilt > a.tilt + 0.01, `shimmy: balanced leans ${a.tilt.toFixed(3)}, wobbly ${w.tilt.toFixed(3)}`);
});

test('the newer tyres: dump truck, aircraft, drag slicks and the big tractor tyre all build and are what they claim', () => {
  const byId = (id) => TYRES.find((t) => t.id === id);
  for (const id of ['dumpTruck', 'aircraft', 'dragSlick', 'tractorRear']) assert.ok(byId(id), id);
  for (const id of ['dumpTruck', 'aircraft', 'dragSlick']) {
    const t = byId(id);
    assert.ok(t.sizes.length >= 3 && t.name && t.description);
    const rims = ['none', ...rimsFor(id).map((r) => r.id)];
    assert.ok(rims.length >= 2, `${id} has a rim to fit`);
    t.sizes.forEach((sz, i) => {
      for (const rim of rims) {
        const s = buildWheelSpec(id, rim, i);
        for (const k of ['mass', 'outerRadius', 'width', 'restitution', 'mu', 'rollingResistance']) assert.ok(Number.isFinite(s[k]) && s[k] > 0, `${id}/${rim}/${i}.${k} = ${s[k]}`);
        assert.ok(s.restitution < 0.96 && s.outerRadius > s.innerRadius && s.inertia.axial > 0 && s.inertia.diametral > 0);
      }
    });
  }
  const dump = buildWheelSpec('dumpTruck', 'none', 2), air = buildWheelSpec('aircraft', 'aircraftAlloy', 2), slick = buildWheelSpec('dragSlick', 'steel', 1), car = buildWheelSpec('car', 'steel', 1);
  assert.ok(dump.mass > 1500 && dump.outerRadius > 1.2, `a haul-truck tyre is enormous (${Math.round(dump.mass)} kg)`);
  assert.ok(air.airPressureKPa > 1000, 'airliner tyres run at very high pressure');
  assert.ok(slick.mu > car.mu * 1.15, 'slicks grip');
  assert.ok(byId('tractorRear').sizes.length >= 4);
  assert.ok(RIMS.some((r) => r.id === 'aircraftAlloy'));
});

test('two players: the pressure and weights travel with the tyre choice, cleaned up on the way', () => {
  assert.deepEqual(cleanSel({ tyreId: 'car', sizeIndex: 1, rimId: 'steel' }), { tyreId: 'car', sizeIndex: 1, rimId: 'steel' });
  assert.deepEqual(cleanSel({ tyreId: 'car', sizeIndex: '2', rimId: null, psi: 9, weights: { kind: 'lopsided', amount: 7 }, junk: 1 }),
    { tyreId: 'car', sizeIndex: 2, rimId: 'none', psi: 1.6, weights: { kind: 'lopsided', amount: 0.6 } });
  assert.equal(cleanSel({ tyreId: 'car', psi: 'x', weights: { kind: 'evil', amount: 0.2 } }).weights, undefined);
  assert.equal(cleanSel({ tyreId: 'car', psi: 0.01 }).psi, 0.33);
});

test('Big Air: a tower, one giant ski jump, and five hoops hung in the sky along the flight', () => {
  const site = terrain.launchSites.find((s) => s.id === 'bigAir');
  assert.ok(site && site.bigAir && site.alwaysRamps);
  assert.ok(site.launch.H > LAUNCH.H, 'a taller start than the other spots');
  const defs = RAMP_DATA.bigAir;
  assert.equal(defs.length, 1);
  assert.equal(defs[0].kind, 'ski');
  const far = Math.hypot(defs[0].x - site.position.x, defs[0].z - site.position.z);
  assert.ok(far > launchReach(site) + 5, 'the jump starts past the foot of the launch ramp');
  const hoops = planTargets(terrain, site);
  assert.equal(hoops.length, TARGET_DATA.bigAir.length);
  assert.equal(hoops.length, 5);
  for (const t of hoops) {
    assert.ok(t.air, `${t.name} is in the air`);
    assert.ok(t.y - t.r > terrain.groundHeightAt(t.x, t.z) + 3, `${t.name} hangs well clear of the hill`);
  }
  // a car wheel sent straight down the tower flies off the jump and through the first hoop at least
  const first = hoops[0];
  let air = 0, best = Infinity, usedJump = false;
  const b = throwFrom(site, buildWheelSpec('car', 'steel', 1), { seconds: 12, stage: defs, each: (body) => {
    if (body.contact.active && body.ground && body.ground.rampKind === 'ski') usedJump = true;
    if (usedJump && !body.contact.active) air += 1 / 60;
    best = Math.min(best, Math.hypot(body.position.x - first.x, body.position.y - first.y, body.position.z - first.z));
  } });
  assert.ok(usedJump, 'rolled onto the jump');
  assert.ok(air > 2, `${air.toFixed(1)} s in the air`);
  assert.ok(best < first.r, `passed ${best.toFixed(1)} m from the middle of the ${first.name}`);
  assert.ok(b.stats.maxSpeed < 60);
});
