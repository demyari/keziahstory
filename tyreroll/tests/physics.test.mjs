// Physics tests for Tyre Roll: Awhitu. Run: node --test tests/physics.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYRES, RIMS, rimsFor, buildWheelSpec, parseTyreSize } from '../js/data/tyres.js';
import { TyreBody } from '../js/physics/tyreBody.js';

// ---------------------------------------------------------------------------------------------------
// Stand-in worlds
// ---------------------------------------------------------------------------------------------------
const G = {
  rigid: { id: 'rigid', name: 'Rigid', mu: 0.9, rollRes: 0, restitution: 0.5, stiffness: 3e6, damping: 1e4, sinkage: 0, drag: 0, isWater: false },
  rock: { id: 'rock', name: 'Rock', mu: 0.65, rollRes: 0.015, restitution: 0.5, stiffness: 3e6, damping: 1e4, sinkage: 0, drag: 0, isWater: false },
  pasture: { id: 'pasture', name: 'Pasture', mu: 0.55, rollRes: 0.05, restitution: 0.25, stiffness: 2e5, damping: 6e3, sinkage: 0.015, drag: 0, isWater: false },
  mud: { id: 'mud', name: 'Mud', mu: 0.3, rollRes: 0.2, restitution: 0.04, stiffness: 5e4, damping: 1.2e4, sinkage: 0.12, drag: 0.25, isWater: false },
  water: { id: 'water', name: 'Water', mu: 0.3, rollRes: 0.25, restitution: 0.02, stiffness: 5e4, damping: 1.5e4, sinkage: 0.15, drag: 1.5, isWater: true, density: 1025 },
};

/** Terrain from a height function with analytic-ish normals (central differences). */
function makeTerrain(hf, groundFn, waterLevel = -1e9) {
  const e = 0.05;
  return {
    waterLevel,
    heightAt: (x, z) => hf(x, z),
    groundAt: (x, z) => groundFn(x, z, hf(x, z)),
    sample(x, z, out) {
      const h = hf(x, z);
      const gx = (hf(x + e, z) - hf(x - e, z)) / (2 * e);
      const gz = (hf(x, z + e) - hf(x, z - e)) / (2 * e);
      const l = Math.sqrt(gx * gx + 1 + gz * gz);
      out.h = h; out.nx = -gx / l; out.ny = 1 / l; out.nz = -gz / l;
      out.ground = groundFn(x, z, h);
      return out;
    },
  };
}
const flat = (g) => makeTerrain(() => 0, () => g);
const incline = (deg, g) => { const t = Math.tan(deg * Math.PI / 180); return makeTerrain((x, z) => z * t, () => g); };
const bumpy = (g) => makeTerrain((x, z) => 0.25 * z + 0.15 * Math.sin(x / 2.3) + 0.2 * Math.sin(z / 3.1) + 0.06 * Math.sin((x + z) * 1.7), () => g);
const sea = () => makeTerrain(() => -4, (x, z, h) => (h < 0 ? G.water : G.pasture), 0);

function run(body, terrain, seconds, props = null, each = null, frame = 1 / 60) {
  const n = Math.round(seconds / frame);
  for (let i = 0; i < n; i++) {
    body.step(frame, terrain, props);
    if (each && each(body, i * frame) === false) break;
  }
}
const finite = (b) => [b.position.x, b.position.y, b.position.z, b.velocity.x, b.velocity.y, b.velocity.z,
  b.angularVelocity.x, b.angularVelocity.y, b.angularVelocity.z, b.quaternion.w].every(Number.isFinite);

const carSpec = () => buildWheelSpec('car', 'steel', 1);

// ---------------------------------------------------------------------------------------------------
test('catalogue: sizes parse, specs are sane, rim compatibility', () => {
  const s = parseTyreSize('205/55R16');
  assert.ok(Math.abs(s.outerRadius - 0.3160) < 0.001);
  assert.ok(Math.abs(parseTyreSize('25-622').rimRadius - 0.311) < 1e-6);
  assert.ok(Math.abs(parseTyreSize('25x8-12').outerRadius - 0.3175) < 1e-4);
  assert.ok(parseTyreSize('18.4R38', { aspect: 0.84 }).outerRadius > 0.85);
  assert.ok(RIMS.find(r => r.id === 'none'));
  for (const t of TYRES) {
    assert.ok(t.sizes.length >= 2 && t.sizes.length <= 4, t.id);
    for (let i = 0; i < t.sizes.length; i++) {
      for (const rid of ['none', ...rimsFor(t.id).map(r => r.id)]) {
        const sp = buildWheelSpec(t.id, rid, i);
        for (const k of ['outerRadius', 'width', 'sectionHeight', 'innerRadius', 'mass', 'radialStiffness', 'radialDamping']) {
          assert.ok(Number.isFinite(sp[k]) && sp[k] > 0, `${sp.name} ${k}`);
        }
        assert.ok(sp.inertia.axial > 0 && sp.inertia.diametral > 0);
        // axisymmetric thin-ish body: Ia between mR^2/4 and mR^2, Id < Ia
        const ratio = sp.inertia.axial / (sp.mass * sp.outerRadius ** 2);
        assert.ok(ratio > 0.25 && ratio < 1.0, `${sp.name} I/mR2=${ratio}`);
        assert.ok(sp.inertia.diametral < sp.inertia.axial);
        assert.equal(sp.hasRim, rid !== 'none');
      }
    }
  }
  assert.ok(rimsFor('roadBike').every(r => r.id === 'bikeSpoked'));
  assert.ok(!rimsFor('car').some(r => r.id === 'bikeSpoked'));
  const car = carSpec();
  assert.ok(car.radialStiffness > 1.5e5 && car.radialStiffness < 3.2e5, `car k=${car.radialStiffness}`);
  const truck = buildWheelSpec('truck', 'truckSteel', 1);
  assert.ok(truck.radialStiffness > 7e5 && truck.radialStiffness < 1.4e6, `truck k=${truck.radialStiffness}`);
  assert.ok(truck.tyreMass > 60 && truck.tyreMass < 75);
  assert.ok(buildWheelSpec('car', 'none', 1).radialStiffness < car.radialStiffness / 3);
  // incompatible rim falls back to a compatible one
  assert.equal(buildWheelSpec('roadBike', 'truckSteel', 0).rimId, 'bikeSpoked');
});

test('rolling down a 15 deg rigid plane matches g sin(t)/(1+I/mR^2) within 10%', () => {
  const spec = carSpec();
  const body = new TyreBody(spec);
  const th = 15 * Math.PI / 180;
  const terr = incline(15, G.rigid);
  body.applyLaunch({ power: 0, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: terr });
  let v1 = 0, v2 = 0;
  run(body, terr, 2.0, null, (b, t) => {
    if (Math.abs(t - 0.5) < 1e-6) v1 = b.velocity.length();
  });
  v2 = body.velocity.length();
  const a = (v2 - v1) / 1.5;
  const expected = 9.81 * Math.sin(th) / (1 + spec.inertia.axial / (spec.mass * spec.outerRadius ** 2));
  assert.ok(Math.abs(a - expected) / expected < 0.1, `a=${a.toFixed(3)} expected=${expected.toFixed(3)}`);
  assert.ok(body.velocity.z < 0, 'rolls toward -Z (downhill)');
  assert.equal(body.state, 'rolling');
});

function dropTest(spec, ground) {
  const body = new TyreBody(spec);
  const terr = flat(ground);
  const R = spec.outerRadius;
  body.reset({ x: 0, y: 1 + R, z: 0 });
  let touched = false, apex = 0, bounceEvt = null;
  body.onEvent = (t, d) => { if (t === 'bounce' && !bounceEvt) bounceEvt = d; };
  run(body, terr, 3, null, (b) => {
    const bottom = b.position.y - R;
    if (b.groundContact) touched = true;
    if (touched && !b.groundContact) apex = Math.max(apex, bottom);
    if (touched && b.groundContact && apex > 0 && b.velocity.y <= 0) return false;
  });
  return { apex, bounceEvt, body };
}

test('drop from 1 m: car wheel rebounds ~0.7 of the drop on rock (whole-wheel CoR ~0.85), much less in mud', () => {
  const rigid = dropTest(carSpec(), G.rock);
  assert.ok(rigid.apex > 0.62 && rigid.apex < 0.8, `rigid rebound ${rigid.apex.toFixed(3)} m (tyre-mechanics P0-1: 0.72 +- 0.06)`);
  const mud = dropTest(carSpec(), G.mud);
  assert.ok(mud.apex < rigid.apex * 0.4, `mud rebound ${mud.apex.toFixed(3)} vs ${rigid.apex.toFixed(3)}`);
  const bare = dropTest(buildWheelSpec('car', 'none', 1), G.rock);
  assert.ok(bare.apex < rigid.apex, `bare tyre rebound ${bare.apex.toFixed(3)}`);
  const truck = dropTest(buildWheelSpec('truck', 'truckSteel', 1), G.rock);
  assert.ok(truck.apex > 0.4 && truck.apex < 0.85, `truck rebound ${truck.apex.toFixed(3)}`);
});

test('leaning roller curves toward its lean, then wobbles down to lying and stopped', () => {
  // Round-profile motorbike wheel. (A wide flat-crowned car tyre at only 10 deg is statically self-righting -
  // its contact patch edge is outboard of the centre of mass up to ~atan(b/a) = 13 deg - so it would stand back up.)
  const body = new TyreBody(buildWheelSpec('motoRoad', 'motoCast', 1));
  const terr = flat(G.pasture);
  const events = [];
  body.onEvent = (t) => events.push(t);
  body.applyLaunch({ speed: 5, position: { x: 0, y: 0, z: 0 }, heading: 0, lean: 10 * Math.PI / 180, terrain: terr });
  assert.ok(Math.abs(body.velocity.length() - 5) < 1e-9);
  run(body, terr, 1.5);
  assert.ok(body.position.x > 0.15, `curves toward +X lean side: x=${body.position.x.toFixed(3)}`);
  assert.ok(body.velocity.x > 0.1, `heading turned toward +X: vx=${body.velocity.x.toFixed(3)}`);
  const states = new Set();
  run(body, terr, 60, null, (b) => { states.add(b.state); if (b.state === 'stopped') return false; });
  assert.ok(states.has('lying') || events.includes('toppled'), `went through lying: ${[...states]}`);
  assert.equal(body.state, 'stopped');
  assert.ok(events.includes('stopped'));
  assert.ok(Math.abs(body.axis.y) > 0.8, 'ends lying flat');
});

for (const [label, spec] of [
  ['truck', () => buildWheelSpec('truck', 'truckSteel', 1)],
  ['bike', () => buildWheelSpec('roadBike', 'bikeSpoked', 0)],
  ['bare tractor', () => buildWheelSpec('tractorRear', 'none', 0)],
]) {
  test(`${label} wheel stays stable for 30 s on bumpy terrain`, () => {
    const body = new TyreBody(spec());
    const terr = bumpy(G.rock);
    body.applyLaunch({ power: 0.8, position: { x: 0, y: terr.heightAt(0, 0), z: 0 }, heading: 0.3, terrain: terr });
    const E0 = body.energy();
    let maxE = E0, ok = true;
    run(body, terr, 30, null, (b) => {
      if (!finite(b)) { ok = false; return false; }
      maxE = Math.max(maxE, b.energy());
    });
    assert.ok(ok, 'no NaN');
    assert.ok(maxE <= E0 + Math.abs(E0) * 0.01 + body.m * 9.81 * 0.05, `energy grew: ${E0.toFixed(1)} -> ${maxE.toFixed(1)}`);
    assert.ok(body.position.y > terr.heightAt(body.position.x, body.position.z) - body.R, 'not through the ground');
  });
}

test('water: bare car tyre floats, solid forklift wheel sinks, rimmed truck wheel floats low', () => {
  const t = sea();
  const drop = (spec) => {
    const b = new TyreBody(spec);
    let splash = false;
    b.onEvent = (ty) => { if (ty === 'splash') splash = true; };
    b.reset({ x: 0, y: 1 + spec.outerRadius, z: 0 }, null, { x: 0, y: 0, z: -3 });
    run(b, t, 15);
    return { b, splash };
  };
  const car = drop(buildWheelSpec('car', 'none', 1));
  assert.ok(car.splash, 'splash event');
  assert.equal(car.b.waterState, 'floating');
  assert.ok(Math.abs(car.b.position.y) < car.b.R, `bare tyre near surface y=${car.b.position.y.toFixed(3)}`);
  assert.ok(car.b.velocity.length() < 0.5);
  const fork = drop(buildWheelSpec('forklift', 'steel', 1));
  assert.equal(fork.b.waterState, 'sunk');
  assert.ok(fork.b.position.y < -3, `forklift on seabed y=${fork.b.position.y.toFixed(2)}`);
  // A sealed 295/80R22.5 on a 36 kg steel rim displaces ~155 L for ~102 kg: real ones float, low.
  const truck = drop(buildWheelSpec('truck', 'truckSteel', 1));
  assert.equal(truck.b.waterState, 'floating');
  assert.ok(truck.b.submerged > car.b.submerged, `truck sits deeper (${truck.b.submerged.toFixed(2)} vs ${car.b.submerged.toFixed(2)})`);
});

// stand-in props
function makeProps(colliders) {
  return {
    queryColliders(x, z, r, out) {
      let n = 0;
      for (const c of colliders) { out[n++] = c; }
      out.length = n;
      return n;
    },
  };
}

test('wire fence: tyre at 8 m/s is caught and slowed, onContact gets forces; impact event', () => {
  const body = new TyreBody(carSpec());
  const terr = flat(G.pasture);
  let maxF = 0, calls = 0;
  const wire = {
    type: 'wire', ax: -2.5, ay: 0.35, az: -4, bx: 2.5, by: 0.35, bz: -4, stiffness: 1300, damping: 20,
    material: { mu: 0.3, restitution: 0.3, stiffness: 1300, damping: 20 }, mass: Infinity, kind: 'wire', name: 'No.8 wire', id: 'w1',
    onContact(info) { calls++; maxF = Math.max(maxF, info.force); assert.ok(info.normal.z < 0); },
  };
  const impacts = [];
  body.onEvent = (t, d) => { if (t === 'impact') impacts.push(d); };
  body.applyLaunch({ speed: 8, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: terr });
  let minVz = 0, maxVzAfter = -8;
  run(body, terr, 2.5, makeProps([wire]), (b) => { if (calls > 0) maxVzAfter = Math.max(maxVzAfter, b.velocity.z); });
  void minVz;
  assert.ok(calls > 10 && maxF > 100, `wire forces: calls=${calls} maxF=${maxF.toFixed(0)}`);
  assert.ok(maxVzAfter > -6, `slowed/flung: vz peaked at ${maxVzAfter.toFixed(2)}`);
  assert.equal(impacts.length, 1);
  assert.ok(impacts[0].impulse > 10 && impacts[0].speed > 5);
});

test('box wall stops the tyre; broken colliders are ignored', () => {
  const terr = flat(G.pasture);
  const wall = { type: 'box', cx: 0, cy: 1, cz: -5, hx: 3, hy: 1, hz: 0.2, yaw: 0.2, material: { mu: 0.6, restitution: 0.2, stiffness: 5e6 }, mass: Infinity, kind: 'shed', name: 'Woolshed', onContact() {} };
  const go = (cols) => {
    const body = new TyreBody(carSpec());
    body.applyLaunch({ speed: 8, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: terr });
    run(body, terr, 3, makeProps(cols));
    return body;
  };
  const b = go([wall]);
  assert.ok(b.position.z > -4.8 + b.R * 0.5, `stopped before wall: z=${b.position.z.toFixed(2)}`);
  assert.ok(finite(b));
  const b2 = go([{ ...wall, broken: true }]);
  assert.ok(b2.position.z < -6, 'broken wall ignored');
  // post (cylinder) deflects
  const post = { type: 'cylinder', x: 0.15, z: -4, y0: 0, y1: 1.2, r: 0.07, material: { mu: 0.5, restitution: 0.3, stiffness: 2e6 }, mass: Infinity, kind: 'post', onContact() {} };
  const b3 = go([post]);
  assert.ok(Math.abs(b3.position.x) > 0.2 || b3.position.z > -4, 'post deflected or stopped the tyre');
  // sheep (finite mass sphere) is bowled through
  let sheepJ = 0;
  const sheep = { type: 'sphere', cx: 0, cy: 0.45, cz: -4, r: 0.4, material: { mu: 0.4, restitution: 0.2, stiffness: 2e4 }, mass: 60, kind: 'sheep', onContact(i) { sheepJ += i.impulse; } };
  const b4 = go([sheep]);
  assert.ok(sheepJ > 50, `sheep got pushed: J=${sheepJ.toFixed(0)}`);
});

test('performance: 60 s of a car wheel on bumpy terrain under 1.5 s wall time', () => {
  const body = new TyreBody(carSpec());
  const terr = bumpy(G.pasture);
  body.applyLaunch({ power: 0.8, position: { x: 0, y: terr.heightAt(0, 0), z: 0 }, heading: 0, terrain: terr });
  const t0 = performance.now();
  run(body, terr, 60);
  const ms = performance.now() - t0;
  assert.ok(finite(body));
  assert.ok(ms < 1500, `took ${ms.toFixed(0)} ms`);
});

// ---------------------------------------------------------------------------------------------------
// Pass 2: throwing, contact outputs, ovalisation
// ---------------------------------------------------------------------------------------------------
import { throwLimits, throwPose } from '../js/physics/throw.js';
import { THROW } from '../js/physics/tuning.js';

test('throwLimits: every wheel is launched alike, whatever it weighs (1.22, the player\'s call)', () => {
  const ref = throwLimits(buildWheelSpec('roadBike', 'bikeSpoked', 0));
  for (const w of [['roadBike', 'bikeSpoked', 0], ['car', 'none', 1], ['car', 'steel', 1], ['truck', 'truckSteel', 1], ['tractorRear', 'tractorSteel', 1], ['dumpTruck', 'none', 1]]) {
    const sp = buildWheelSpec(...w), l = throwLimits(sp);
    assert.equal(l.maxSpeed, ref.maxSpeed, `${w}: the same top speed`);
    assert.equal(l.maxSpeed, 9, `${w}: full power is 9 m/s (14 in 1.22-1.23; 1.24, the player's call: every tyre flew off the ramp)`);
    assert.equal(l.maxLoft, ref.maxLoft, `${w}: lofted as high`);
    assert.ok(l.canLift && l.maxTilt >= Math.PI / 2 - 1e-9 && l.maxYawOffset >= Math.PI / 2 - 1e-9, `${w}: every grip`);
    assert.ok(l.releaseHeight >= sp.outerRadius, `${w}: released clear of the ground`);
    assert.ok(Number.isFinite(l.maxSpin) && l.maxSpin > 0 && l.maxSpin <= 60, `${w}: spin ${l.maxSpin}`);
  }
});

const flatRigid = () => flat(G.rigid);

test('throw: bare car tyre lobbed at 40 deg lands where projectile theory says', () => {
  const spec = buildWheelSpec('car', 'none', 1);
  const terr = flatRigid();
  const b = new TyreBody(spec);
  const site = { position: { x: 0, y: 0, z: 0 }, heading: 0 };
  // (at 7.7 m/s, the speed this was first checked at: air drag, which the theory leaves out, grows with speed)
  const params = { power: 0.55, aimYaw: 0, loft: 40 * Math.PI / 180, tilt: 0, yawOffset: 0, spin: 0.3, style: 'lob' };
  const pose = throwPose(spec, params, site, terr, { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } });
  const r = b.applyThrow({ ...params, ...site, terrain: terr });
  // throwPose is exactly the start state
  assert.ok(Math.abs(b.position.x - pose.position.x) + Math.abs(b.position.y - pose.position.y) + Math.abs(b.position.z - pose.position.z) < 1e-9);
  assert.ok(Math.abs(b.quaternion.w - pose.quaternion.w) + Math.abs(b.quaternion.z - pose.quaternion.z) < 1e-9);
  assert.ok(Math.abs(r.speed - 0.55 * THROW.launchSpeed) < 1e-9 && r.releaseHeight > 0.9, JSON.stringify(r));
  const x0 = b.position.z, y0 = b.position.y, ext = spec.outerRadius;
  const v = r.speed, th = r.loft;
  const t = (v * Math.sin(th) + Math.sqrt((v * Math.sin(th)) ** 2 + 2 * 9.81 * (y0 - ext))) / 9.81;
  const theory = v * Math.cos(th) * t;
  let land = null;
  run(b, terr, 3, null, (bb) => { if (bb.contact.active && land === null) { land = x0 - bb.position.z; return false; } }, 1 / 240);
  assert.ok(land !== null);
  assert.ok(Math.abs(land - theory) / theory < 0.06, `carry ${land.toFixed(2)} m vs theory ${theory.toFixed(2)} m`);
});

test('throw: flat frisbee throw of a bike wheel stays flat, spins, lands flat and skids', () => {
  const spec = buildWheelSpec('roadBike', 'bikeSpoked', 0);
  const terr = flat(G.pasture);
  const b = new TyreBody(spec);
  b.applyThrow({ power: 1, loft: 0.15, tilt: Math.PI / 2, yawOffset: 0, spin: 1, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: terr });
  const w0 = Math.abs(b.angularVelocity.dot(b.axis));
  assert.ok(w0 > 15 && w0 < 40, `frisbee spin ${w0.toFixed(1)} rad/s (${(w0 / 6.283).toFixed(1)} rev/s)`);
  let minFlat = 1, firstTouchZ = null;
  run(b, terr, 20, null, (bb) => {
    if (firstTouchZ === null) {
      if (bb.contact.active) firstTouchZ = bb.position.z; else minFlat = Math.min(minFlat, Math.abs(bb.axis.y));
    }
    if (bb.state === 'stopped') return false;
  });
  assert.ok(minFlat > 0.9, `stays flat in flight (|axis.y| >= ${minFlat.toFixed(2)})`);
  assert.ok(firstTouchZ !== null && firstTouchZ < -5, 'flies a decent distance');
  assert.ok(Math.abs(b.axis.y) > 0.8, 'ends lying flat');
  assert.ok(b.position.z < firstTouchZ - 0.3, 'skids on after landing');
});

test('throw: upright bowl with topspin rolls away cleanly', () => {
  const spec = carSpec();
  const terr = flat(G.pasture);
  const b = new TyreBody(spec);
  b.applyThrow({ power: 1, loft: 0, tilt: 0, yawOffset: 0, spin: 0.85, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: terr });
  run(b, terr, 1.5);
  assert.equal(b.state, 'rolling');
  assert.ok(Math.abs(b.axis.y) < 0.15 && b.slipSpeed < 0.3);
  assert.ok(b.position.z < -4 && Math.abs(b.position.x) < 0.5, `z=${b.position.z.toFixed(2)} x=${b.position.x.toFixed(2)}`);
});

test('throw: a 250 kg tractor wheel is launched like any other: full speed, lofted, in the air', () => {
  const spec = buildWheelSpec('tractorRear', 'tractorSteel', 0);
  const terr = flat(G.pasture);
  const b = new TyreBody(spec);
  const r = b.applyThrow({ power: 1, loft: 0.8, tilt: 1.4, yawOffset: 0, spin: 1, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: terr });
  assert.ok(Math.abs(r.speed - THROW.launchSpeed) < 1e-9 && Math.abs(r.loft - 0.8) < 1e-9, JSON.stringify(r));
  assert.ok(b.velocity.y > 5, `going up at ${b.velocity.y.toFixed(2)} m/s`);
  assert.ok(Math.abs(b.axis.y) > 0.95, `held at the tilt asked for (axis.y ${b.axis.y.toFixed(2)})`);
  let flew = 0;
  run(b, terr, 1, null, (bb) => { if (!bb.contact.active) flew++; });
  assert.ok(flew > 0 && b.stats.airborne !== undefined);
});

test('contact outputs: deflection/sink at rest and on landing; bare tyre ovalises, rimmed wheel does not', () => {
  const terr = flat(G.rigid);
  const car = new TyreBody(carSpec());
  car.reset({ x: 0, y: car.R + 0.5, z: 0 });
  let maxDef = 0;
  run(car, terr, 8, null, (b) => { if (b.contact.active) maxDef = Math.max(maxDef, b.contact.deflection + b.contact.sink); });
  const c = car.contact;
  assert.ok(c.active && c.ny > 0.99 && Math.abs(c.py) < 1e-6 && c.force > 0.9 * car.m * 9.81);
  const pen = car.R - car.position.y;
  assert.ok(Math.abs(c.deflection + c.sink - pen) < 0.002, `reported ${(c.deflection + c.sink).toFixed(4)} vs ${pen.toFixed(4)}`);
  assert.ok(maxDef > 3 * pen, 'landing squash larger than static');
  assert.equal(car.oval, 0);
  const mud = new TyreBody(carSpec());
  mud.reset({ x: 0, y: mud.R + 0.02, z: 0 });
  run(mud, flat(G.mud), 2);
  assert.ok(mud.contact.sink > 0.01 && mud.contact.sink > 5 * mud.contact.deflection, `mud sink ${mud.contact.sink}`);
  const bare = new TyreBody(buildWheelSpec('car', 'none', 1));
  bare.reset({ x: 0, y: bare.R + 0.5, z: 0 });
  let maxOval = 0;
  run(bare, terr, 0.6, null, (b) => { maxOval = Math.max(maxOval, Math.abs(b.oval)); });
  assert.ok(maxOval > 0.02 && maxOval < 0.36, `oval peak ${maxOval}`);
  assert.ok(Math.abs(bare.ovalAxis.y) > 0.9);
  run(bare, terr, 3);
  assert.ok(Math.abs(bare.oval) < 0.02, 'oval rings down to the static squash');
});

test('concave kink: 15 m/s into a 15 deg upslope loses about the impulsive-collision share, never gains energy', () => {
  const deg = 15, t = Math.tan(deg * Math.PI / 180), l = Math.hypot(1, t);
  const hf = (x, z) => (z < 0 ? -z * t : 0);
  const terr = {
    waterLevel: -1e9, heightAt: hf,
    sample(x, z, o) { o.h = hf(x, z); o.nx = 0; o.ny = z < 0 ? 1 / l : 1; o.nz = z < 0 ? t / l : 0; o.ground = G.rigid; o.waterY = -Infinity; return o; },
  };
  const spec = carSpec(), R = spec.outerRadius, k = spec.inertia.axial / (spec.mass * R * R), v = 15;
  const b = new TyreBody(spec);
  b.reset({ x: 0, y: R - 0.001, z: 3 }, null, { x: 0, y: 0, z: -v }, { x: -v / R, y: 0, z: 0 });
  const E0 = b.energy();
  let Emax = -Infinity, tCross = null, vAfter = null;
  run(b, terr, 1.5, null, (bb) => {
    Emax = Math.max(Emax, bb.energy());
    if (tCross === null && bb.position.z < -R) tCross = bb.simTime;
    if (tCross !== null && vAfter === null && bb.simTime > tCross + 0.15) vAfter = bb.velocity.length();
  }, 1 / 480);
  const s = Math.sin(deg * Math.PI / 180), c = Math.cos(deg * Math.PI / 180);
  // the normal component v sin(theta) is (mostly) lost; the spin surplus is shared through grip: (v cos + k v)/(1+k)
  const est = (v * c + k * v) / (1 + k) - 9.81 * s / (1 + k) * 0.15;
  assert.ok(Emax <= E0 * 1.001, `energy grew ${E0.toFixed(1)} -> ${Emax.toFixed(1)}`);
  assert.ok(vAfter > est * 0.88 && vAfter < est * 1.03, `speed after ${vAfter.toFixed(2)} vs impulsive estimate ${est.toFixed(2)}`);
});

test('steps and terracette risers: no tunnelling, no energy gain', () => {
  // 6 cm steps every 1.5 m and 12 cm risers every 4 m, each riser rising over 3 cm (~63-76 deg faces), with
  // consistent normals (the real terrain is continuous: terracette risers are steep but never vertical)
  for (const [h, spacing] of [[0.06, 1.5], [0.12, 4]]) {
    const wR = 0.03;
    const prof = (z) => {
      if (z >= 0) return [0, 0];
      const d = -z, n = Math.floor(d / spacing), f = d - n * spacing;
      if (f >= wR) return [(n + 1) * h, 0];
      const x = f / wR, sm = x * x * (3 - 2 * x);
      return [n * h + h * sm, -(h / wR) * 6 * x * (1 - x)];  // dh/dz (h rises toward -z)
    };
    const hf = (x, z) => prof(z)[0];
    const terr = {
      waterLevel: -1e9, heightAt: hf,
      sample(x, z, o) { const [hh, dz] = prof(z); const l = Math.hypot(1, dz); o.h = hh; o.nx = 0; o.ny = 1 / l; o.nz = -dz / l; o.ground = G.rigid; o.waterY = -Infinity; return o; },
    };
    for (const spec of [carSpec(), buildWheelSpec('roadBike', 'bikeSpoked', 0), buildWheelSpec('truck', 'truckSteel', 1)]) {
      const b = new TyreBody(spec), R = spec.outerRadius, v = 12;
      b.reset({ x: 0, y: R, z: 1 }, null, { x: 0, y: 0, z: -v }, { x: -v / R, y: 0, z: 0 });
      const E0 = b.energy();
      let Emax = -Infinity, minClear = Infinity;
      run(b, terr, 2, null, (bb) => {
        Emax = Math.max(Emax, bb.energy());
        minClear = Math.min(minClear, bb.position.y - hf(bb.position.x, bb.position.z));
      }, 1 / 240);
      assert.ok(Emax <= E0 * 1.002 + 0.5, `${spec.name} step ${h}: energy ${E0.toFixed(1)} -> ${Emax.toFixed(1)}`);
      assert.ok(minClear > R * 0.6, `${spec.name} step ${h}: centre came within ${minClear.toFixed(3)} m of the step top`);
      assert.ok(finite(b));
    }
  }
});

// ---------------------------------------------------------------------------------------------------
// Research-doc numeric targets (docs/research/dynamics.md section 10, tyre-mechanics.md section 11)
// ---------------------------------------------------------------------------------------------------
import { GROUNDS as REAL_GROUNDS } from '../js/world/grounds.js';

const plane = (deg, g) => {
  const t = Math.tan(deg * Math.PI / 180), l = Math.hypot(1, t);
  return { waterLevel: -1e9, heightAt: (x, z) => z * t, sample(x, z, o) { o.h = z * t; o.nx = 0; o.ny = 1 / l; o.nz = -t / l; o.ground = g; o.waterY = -Infinity; return o; } };
};

function dropRatio(spec, g, h0) {
  const b = new TyreBody(spec);
  b.reset({ x: 0, y: b.R + h0, z: 0 });
  let touched = false, apex = 0, rims = 0;
  b.onEvent = (t) => { if (t === 'rimStrike') rims++; };
  run(b, flat(g), 6, null, (bb) => {
    if (bb.contact.active) touched = true;
    if (touched && !bb.contact.active) apex = Math.max(apex, bb.position.y - bb.R);
    if (touched && bb.contact.active && apex > 0.001 && bb.velocity.y <= 0) return false;
  }, 1 / 500);
  return { ratio: apex / h0, rims, body: b };
}

test('T6/P0-1: restitution of whole wheels; bare tyre bounces dead; quad keeps more bounce than truck on pasture', () => {
  assert.ok(Math.abs(dropRatio(carSpec(), G.rigid, 1).ratio - 0.72) < 0.07);
  const tr = dropRatio(buildWheelSpec('tractorRear', 'tractorSteel', 0), G.rigid, 1).ratio;
  assert.ok(Math.abs(tr - 0.56) < 0.09, `tractor ${tr}`);
  const bare = dropRatio(buildWheelSpec('car', 'none', 1), G.rigid, 1).ratio;
  assert.ok(Math.abs(bare - 0.27) < 0.09, `bare car tyre ${bare}`);
  assert.ok(dropRatio(carSpec(), REAL_GROUNDS.mud, 1).ratio < 0.1 ** 2 * 1.01 + 0.01, 'mud: e <= 0.1');
  const quad = dropRatio(buildWheelSpec('atv', 'steel', 2), REAL_GROUNDS.pasture, 1).ratio;
  const truck = dropRatio(buildWheelSpec('truck', 'truckSteel', 1), REAL_GROUNDS.pasture, 1).ratio;
  // On pasture the sward takes a bounded bite out of every landing (it can absorb no more than it stores), so a light
  // low-pressure quad tyre and a truck wheel that punches through it both come back up, neither far.
  assert.ok(quad > 0.05 && quad < 0.3, `quad on pasture ${quad}`);
  assert.ok(truck > 0.03 && truck < 0.3, `truck on pasture ${truck}`);
  // rim strike: none from 2 m, one from 9 m (car); bike wheel from 4 m
  assert.equal(dropRatio(carSpec(), G.rigid, 2).rims, 0);
  assert.ok(dropRatio(carSpec(), G.rigid, 9).rims >= 1);
  assert.ok(dropRatio(buildWheelSpec('roadBike', 'bikeSpoked', 0), G.rigid, 4).rims >= 1);
});

test('T7/T8: rolling across concave kinks: hop near rigid-impact theory, energy never rises', () => {
  const dDeg = 20, d = dDeg * Math.PI / 180, t = Math.tan(d), l = Math.hypot(1, t);
  // flat for z > 0, then rising at 20 deg toward -Z
  const hf = (x, z) => (z < 0 ? -z * t : 0);
  const terr = { waterLevel: -1e9, heightAt: hf, sample(x, z, o) { o.h = hf(x, z); o.nx = 0; o.ny = z < 0 ? 1 / l : 1; o.nz = z < 0 ? t / l : 0; o.ground = G.rigid; o.waterY = -Infinity; return o; } };
  for (const spec of [buildWheelSpec('roadBike', 'bikeSpoked', 0), carSpec(), buildWheelSpec('truck', 'truckSteel', 1)]) {
    for (const v of [3, 10, 20]) {
      const b = new TyreBody(spec), R = spec.outerRadius;
      b.reset({ x: 0, y: R - 0.0005, z: 2 }, null, { x: 0, y: 0, z: -v }, { x: -v / R, y: 0, z: 0 });
      const E0 = b.energy(), KE0 = 0.5 * b.m * v * v;
      let Emax = -Infinity, hop = 0;
      run(b, terr, 1.2, null, (bb) => {
        Emax = Math.max(Emax, bb.energy());
        if (bb.position.z < 0) {
          // height of the tyre bottom above the 20 deg face, measured along its normal
          const gap = (bb.position.y - hf(0, bb.position.z)) * Math.cos(d) - bb.R;
          hop = Math.max(hop, gap);
        }
      }, 1 / 500);
      const e = spec.restitution;
      const theory = (e * v * Math.sin(d)) ** 2 / (2 * 9.81 * Math.cos(d));
      assert.ok(Emax <= E0 + Math.max(0.5, 0.005 * KE0), `${spec.name} ${v} m/s: energy ${E0.toFixed(1)} -> ${Emax.toFixed(1)}`);
      assert.ok(hop <= 1.3 * theory + 0.06, `${spec.name} ${v} m/s: hop ${hop.toFixed(3)} vs theory ${theory.toFixed(3)}`);
    }
  }
});

test('T10/T11: static friction: a lying tyre stays put on a 25 deg paddock (stopped fires), slides on 33 deg', () => {
  for (const [deg, holds] of [[25, true], [33, false]]) {
    const terr = plane(deg, REAL_GROUNDS.pasture);
    const b = new TyreBody(carSpec());
    const ang = deg * Math.PI / 180;
    b.reset({ x: 0, y: b.W / 2 + 0.003, z: 0 }, { x: -Math.sin(ang / 2), y: 0, z: 0, w: Math.cos(ang / 2) });
    let stoppedAt = null;
    b.onEvent = (e) => { if (e === 'stopped' && stoppedAt === null) stoppedAt = b.simTime; };
    run(b, terr, 1);
    const p1 = b.position.clone(), v1 = b.velocity.length();
    run(b, terr, 4);
    const moved = b.position.distanceTo(p1);
    if (holds) {
      assert.ok(moved < 0.005, `creeps ${moved} m`);
      assert.ok(stoppedAt !== null && stoppedAt < 2.5, `stopped at ${stoppedAt}`);
    } else {
      const mu = REAL_GROUNDS.pasture.mu * b.spec.mu, acc = 9.81 * (Math.sin(ang) - mu * Math.cos(ang));
      const sim = (b.velocity.length() - v1) / 4;
      assert.ok(Math.abs(sim - acc) / acc < 0.2, `slide accel ${sim.toFixed(2)} vs ${acc.toFixed(2)}`);
    }
  }
});

test('T12: rest sink is Bekker-sized: millimetres for light wheels, reported as contact.sink', () => {
  // (on grass the wheel also rides a few millimetres down in the sward: more for long grass, most for heavy wheels)
  for (const [w, lim] of [[['roadBike', 'bikeSpoked', 0], { pasture: 0.006, mud: 0.008, sand: 0.012, longGrass: 0.012 }],
    [['car', 'steel', 1], { pasture: 0.012, mud: 0.025, sand: 0.03 }],
    [['truck', 'truckSteel', 1], { pasture: 0.03, mud: 0.07 }]]) {
    for (const [gid, max] of Object.entries(lim)) {
      const spec = buildWheelSpec(...w);
      const b = new TyreBody(spec);
      b.applyLaunch({ speed: 0, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: flat(REAL_GROUNDS[gid]) });
      run(b, flat(REAL_GROUNDS[gid]), 1.2);
      const pen = (b.R - b.position.y);     // still upright within 1.2 s
      const rep = b.contact.deflection + b.contact.sink;
      assert.ok(pen < max, `${spec.name} on ${gid}: ${(pen * 1000).toFixed(1)} mm`);
      assert.ok(Math.abs(pen - rep) < 0.0015, `${spec.name} on ${gid}: reported ${(rep * 1000).toFixed(1)} vs ${(pen * 1000).toFixed(1)} mm`);
    }
  }
});

test('T14: long grass slows small wheels far more than big ones', () => {
  const terr = plane(20, REAL_GROUNDS.longGrass);
  const vEnd = (w) => {
    const b = new TyreBody(buildWheelSpec(...w));
    b.applyLaunch({ speed: 3, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: terr });
    run(b, terr, 25);
    return b.stats.speed;
  };
  const bike = vEnd(['roadBike', 'bikeSpoked', 0]), truck = vEnd(['truck', 'truckSteel', 1]);
  // (1.6: long grass was made much softer in 1.26 at the user's request, and the user chose this bar; it had been 2.0)
  assert.ok(truck >= 1.6 * bike, `truck ${(truck * 3.6).toFixed(0)} km/h vs bike ${(bike * 3.6).toFixed(0)} km/h`);
  assert.ok(truck * 3.6 >= 60, `truck ${(truck * 3.6).toFixed(0)} km/h`);
});

test('T16: rolling across ground-type boundaries: no force spike, no energy jump', () => {
  const ids = ['sealedRoad', 'pasture', 'longGrass', 'mud', 'sand', 'gravelRoad', 'rock'];
  for (const a of ['mud', 'sand', 'longGrass']) {
    for (const bId of ids) {
      if (a === bId) continue;
      const terr = { waterLevel: -1e9, heightAt: () => 0, sample(x, z, o) { o.h = 0; o.nx = 0; o.ny = 1; o.nz = 0; o.ground = z > 0 ? REAL_GROUNDS[a] : REAL_GROUNDS[bId]; o.waterY = -Infinity; return o; } };
      for (const spec of [carSpec(), buildWheelSpec('truck', 'truckSteel', 1)]) {
        const v = 3, b = new TyreBody(spec), R = spec.outerRadius;
        b.reset({ x: 0, y: R - spec.mass * 9.81 / spec.radialStiffness, z: 1.5 }, null, { x: 0, y: 0, z: -v }, { x: -v / R, y: 0, z: 0 });
        run(b, terr, 0.4, null, () => {}, 1 / 500);      // settle into the first ground
        const E0 = b.energy(), KE0 = 0.5 * b.m * b.velocity.lengthSq();
        let Emax = -Infinity, Fmax = 0;
        run(b, terr, 1.2, null, (bb) => { Emax = Math.max(Emax, bb.energy()); Fmax = Math.max(Fmax, bb.contactForce); }, 1 / 500);
        assert.ok(Emax <= E0 + Math.max(0.5, 0.005 * KE0), `${spec.name} ${a}->${bId}: energy ${E0.toFixed(1)} -> ${Emax.toFixed(1)}`);
        assert.ok(Fmax < 3 * b.m * 9.81, `${spec.name} ${a}->${bId}: peak force ${(Fmax / (b.m * 9.81)).toFixed(1)} mg`);
      }
    }
  }
});

test('T19: a heavy wheel at full power leaves as fast as a light one', () => {
  const v = (w) => { const b = new TyreBody(buildWheelSpec(...w)); return b.applyThrow({ power: 1, aimYaw: 0, loft: 0.3, tilt: 0, yawOffset: 0, spin: 0.5, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: null }); };
  const bike = v(['roadBike', 'bikeSpoked', 0]), tractor = v(['tractorRear', 'tractorSteel', 1]);
  assert.ok(Math.abs(bike.speed - tractor.speed) < 0.01, `bike ${bike.speed.toFixed(2)} m/s, tractor ${tractor.speed.toFixed(2)} m/s`);
  assert.ok(tractor.loft > 0.25, `the tractor tyre is lofted too (${tractor.loft.toFixed(2)} rad)`);
});

// A tyre rolled across a slope leans downhill and so turns downhill (gravity steers it through the gyroscope), the
// slower and the heavier-crowned the more. Measured 2026-12-07: car 10 deg at 8 m/s turns about 47 deg in 6 s; car
// 15 deg at 20 m/s about 30 deg; bike 15 deg at 8 m/s about 13 deg. This pins that it happens at all.
test('a tyre rolled across a side slope curves downhill', () => {
  for (const [tyre, deg, speed, minTurn] of [['car', 10, 8, 30], ['car', 15, 20, 18], ['bike', 15, 8, 6]]) {
    const t = Math.tan(deg * Math.PI / 180);
    const T = makeTerrain((x) => x * t, () => G.pasture);          // downhill is -x; launched toward -z, across it
    const b = new TyreBody(buildWheelSpec(tyre, tyre === 'car' ? 'steel' : undefined, 1));
    b.applyLaunch({ speed, heading: 0, position: { x: 0, y: 0, z: 0 }, terrain: T });
    for (let i = 0; i < 360; i++) b.step(1 / 60, T, null);
    const course = Math.atan2(-b.velocity.x, -b.velocity.z) * 180 / Math.PI;   // + = toward downhill
    assert.ok(course > minTurn, `${tyre} on ${deg} deg at ${speed} m/s turned ${course.toFixed(1)} deg downhill (want > ${minTurn})`);
  }
});

// ---------------------------------------------------------------------------------------------------
// A tyre crossing a steep slope turns down it (the user watched a fast tyre run across a hill "and just drift down
// without following the curve": the rigid shape balanced plumb on its uphill shoulder and its spin held it straight)
// ---------------------------------------------------------------------------------------------------
// Since 1.25 the turning is a quarter of what 1.22-1.24 had (the player's call: throws drifted off the line aimed), so a
// fast tyre turns down gently rather than snapping onto the fall line. Measured 2026-12-08, launched 70 deg off the fall
// line: 8 m/s ends about 11 deg off it after 7 s, 18 m/s about 28 deg off.
test('a fast tyre rolled across a steep slope turns toward the fall line, gently, without falling over', () => {
  const ter = incline(27, G.pasture);                   // rises toward +z: the fall line is heading 0
  for (const [V, lo, hi] of [[8, 0, 15], [18, 15, 35]]) {
    const b = new TyreBody(buildWheelSpec('car', 'steel', 1));
    b.applyLaunch({ speed: V, position: { x: 0, y: 0, z: 0 }, heading: 70 * Math.PI / 180, terrain: ter });
    run(b, ter, 7);
    const h = Math.atan2(-b.velocity.x, -b.velocity.z) * 180 / Math.PI;
    assert.ok(Math.abs(h) < hi, `${V} m/s across a 27 degree slope: still heading ${h.toFixed(0)} degrees off the fall line after 7 s (want under ${hi})`);
    assert.ok(Math.abs(h) >= lo, `${V} m/s across a 27 degree slope: snapped to ${h.toFixed(0)} degrees off the fall line in 7 s (want a gentle turn, at least ${lo} off)`);
    assert.ok(Math.abs(b.uy) < 0.5, `${V} m/s: it fell over (axle ${b.uy.toFixed(2)} up)`);
  }
});

// (1.25 review: the bars are tight enough that no turning at all fails them. Measured headings after 7 s, at 8 and
// 18 m/s: slopeSteer 0 gives 18 and 41 degrees, 0.375 (now) 11 and 28, 1.5 (1.22-1.24) 2 and 10.)

// When a run is called over with the tyre still moving (out of puff, or the two-minute cap), the tyre is brought to
// rest and stays there: behind the result card it must not roll on, speed up downhill and break things nobody
// scores, and in two-player the hill must not go on changing on one phone after the run is over (1.25 review).
test('a tyre told to settle comes to rest within a few metres and then stays put, touching nothing', () => {
  const ter = incline(14, G.pasture);                   // rises toward +z: downhill is -z
  let queried = 0;
  const props = { queryColliders: () => { queried++; return 0; } };
  const b = new TyreBody(carSpec());
  b.applyLaunch({ speed: 7, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: ter });
  run(b, ter, 2, props);
  assert.ok(b.stats.speed > 3, `rolling downhill before it is told to settle (${b.stats.speed.toFixed(1)} m/s)`);
  b.settle();
  const z0 = b.position.z;
  run(b, ter, 3, props);
  // (about 2 s, a few metres from 8 m/s: braked gently, so it comes to rest about when the result card is up)
  assert.equal(b.state, 'stopped', `at rest 3 s after being told (state ${b.state}, ${b.stats.speed.toFixed(2)} m/s)`);
  assert.ok(Math.abs(b.position.z - z0) < 5, `it stopped within a few metres (${Math.abs(b.position.z - z0).toFixed(1)} m)`);
  const p = { x: b.position.x, y: b.position.y, z: b.position.z }, q = b.quaternion.w;
  queried = 0;
  b.kick(3, 2, -5);                                     // (a trampoline or a turbine still in the tail must not wake it)
  run(b, ter, 6, props);
  const moved = Math.hypot(b.position.x - p.x, b.position.y - p.y, b.position.z - p.z);
  assert.ok(moved < 1e-6 && b.quaternion.w === q, `stayed put (moved ${moved.toFixed(4)} m)`);
  assert.equal(b.stats.speed, 0);
  assert.equal(queried, 0, 'looked for nothing to hit once at rest');
  assert.ok(finite(b));
  // the next throw is an ordinary one again
  b.applyLaunch({ speed: 7, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: ter });
  run(b, ter, 1, props);
  assert.ok(b.stats.speed > 3 && queried > 0, `a new launch rolls again (${b.stats.speed.toFixed(1)} m/s)`);
});

// (review of the first settle(): it took the spin away with the speed, so a tyre lost its balance and was held for good
// half fallen over, 40-70 degrees, on a rough hill; and it slowed a fall too, holding a tyre in mid-air)
test('a settling tyre on a rough hill is never held half fallen over, nor in the air, and does not wander off', () => {
  const t = Math.tan(14 * Math.PI / 180);
  const ter = makeTerrain((x, z) => z * t + 0.35 * Math.sin(x / 1.7) * Math.sin(z / 2.1) + 0.25 * Math.sin((x - z) / 1.3), () => G.pasture);
  const bad = [];
  for (const [tyre, rim, si] of [['car', 'steel', 1], ['roadBike', 'bikeSpoked', 0], ['truck', 'steel', 0]]) {
    for (const after of [1, 2, 3, 4]) for (const heading of [0, 0.5, -0.9]) {
      const b = new TyreBody(buildWheelSpec(tyre, rim, si));
      b.applyLaunch({ speed: 5, position: { x: 0, y: 0, z: 0 }, heading, terrain: ter });
      run(b, ter, after);
      b.settle();
      const p0 = { x: b.position.x, z: b.position.z };
      let held = -1;
      run(b, ter, 12, null, (bb, s) => { if (held < 0 && bb._settle === Infinity) held = s; });
      const lean = b.lean * 180 / Math.PI, gap = b.position.y - ter.heightAt(b.position.x, b.position.z);
      const went = Math.hypot(b.position.x - p0.x, b.position.z - p0.z);
      const tag = `${tyre} settled after ${after} s heading ${heading}`;
      if (held < 0) bad.push(`${tag}: never came to rest in 12 s`);
      else if (lean > 15 && lean < 75 && !b._stoppedFired) bad.push(`${tag}: held leaning ${lean.toFixed(0)} degrees, still moving`);   // (at rest against a bump is fine)
      if (gap > b.R * 1.2 + 0.05) bad.push(`${tag}: held ${(gap - b.R).toFixed(2)} m up`);   // (an upright tyre's middle is R/cos(slope) above the ground under it)
      if (went > 12) bad.push(`${tag}: went on ${went.toFixed(0)} m`);
    }
  }
  assert.deepEqual(bad, []);
});

// (third review: braking in proportion to speed only matched gravity on ground steeper than about 30 degrees, so wide
// tyres crept on upright at 0.5-0.6 m/s for ever, and on 45 degree rock some ran away tumbling, 90 m)
test('a settling tyre is held within a few seconds even on very steep ground, every tyre', () => {
  const bad = [];
  // (bare 45 degree rock, where a tyre bounces down: allowed a little longer than steep grass)
  for (const [name, ter, by, on] of [['35 degree pasture', incline(35, G.pasture), 6, 4], ['45 degree rock', incline(45, G.rock), 8, 6]]) {
    for (const t of TYRES) {
      const r = rimsFor(t.id)[0];
      for (const [after, heading] of [[0.5, 0], [1.5, 0.7], [3, 0]]) {
        const b = new TyreBody(buildWheelSpec(t.id, r.id || r, 0));
        b.applyLaunch({ speed: 8, position: { x: 0, y: 0, z: 0 }, heading, terrain: ter });
        run(b, ter, after);
        if (b.state === 'stopped') continue;
        b.settle();
        const p0 = { x: b.position.x, z: b.position.z };
        let held = -1, gone = 0;
        run(b, ter, 12, null, (bb, s) => { if (s <= 1.6) gone = Math.hypot(bb.position.x - p0.x, bb.position.z - p0.z); if (bb._settle === Infinity) { held = s; return false; } });
        const went = Math.hypot(b.position.x - p0.x, b.position.z - p0.z), lean = b.lean * 180 / Math.PI;
        const tag = `${t.id} on ${name}, settled after ${after} s`;
        if (held < 0 || held > by) bad.push(`${tag}: ${held < 0 ? 'not held in 12 s' : `held only after ${held.toFixed(1)} s`} (${b.stats.speed.toFixed(2)} m/s, ${went.toFixed(0)} m)`);
        else if (went - gone > on) bad.push(`${tag}: went on ${(went - gone).toFixed(1)} m after the result card was up`);
        else if (lean > 15 && lean < 75 && !b._stoppedFired) bad.push(`${tag}: held leaning ${lean.toFixed(0)} degrees, still moving`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

// (fourth review: held while still tipping or moving fast; braked tipping not caught; never held on a deck; a fast
// tyre stopped as if glued; a tyre off a cliff lost its speed in mid-air)
/** Settle b and run until held (or `secs`): the moment it was held, and how it was moving the frame before. */
function settleAndWatch(b, ter, props, secs = 12) {
  b.settle();
  const r = { held: -1, w: 0, v: 0, lean: 0, peak: 0, start: { x: b.position.x, y: b.position.y, z: b.position.z } };
  let pvx = b.velocity.x, pvy = b.velocity.y, pvz = b.velocity.z;
  run(b, ter, secs, props, (bb, s) => {
    if (bb._settle === Infinity) { r.held = s; return false; }
    r.peak = Math.max(r.peak, Math.hypot(bb.velocity.x - pvx, bb.velocity.y - pvy, bb.velocity.z - pvz) * 60 / 9.81);
    pvx = bb.velocity.x; pvy = bb.velocity.y; pvz = bb.velocity.z;
    r.w = Math.hypot(bb.angularVelocity.x, bb.angularVelocity.y, bb.angularVelocity.z); r.v = bb.stats.speed; r.lean = bb.lean * 180 / Math.PI;
  });
  return r;
}

test('a settling tyre is held only once it is barely moving and barely turning, never while it falls', () => {
  const t = Math.tan(14 * Math.PI / 180);
  const rough = makeTerrain((x, z) => z * t + 0.35 * Math.sin(x / 1.7) * Math.sin(z / 2.1) + 0.25 * Math.sin((x - z) / 1.3), () => G.pasture);
  const bad = [];
  for (const [ter, deg] of [[rough, 'rough'], [incline(25, G.pasture), 25], [incline(10, G.pasture), 10]]) {
    for (const t2 of TYRES) {
      const r0 = rimsFor(t2.id)[0];
      for (const [after, heading] of [[0.5, 0.7], [2, 0]]) {
        const b = new TyreBody(buildWheelSpec(t2.id, r0.id || r0, 0));
        b.applyLaunch({ speed: 8, position: { x: 0, y: 0, z: 0 }, heading, terrain: ter });
        run(b, ter, after);
        if (b.state === 'stopped') continue;
        const r = settleAndWatch(b, ter, null);
        if (r.held >= 0 && (r.w > 1.5 || r.v > 0.5)) bad.push(`${t2.id} on ${deg}: held while still moving (${r.v.toFixed(2)} m/s, ${r.w.toFixed(1)} rad/s, leaning ${r.lean.toFixed(0)})`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('a slowing wheel that cannot stay up falls flat in a second or two, as any wheel does (its tipping is not braked)', () => {
  const ter = incline(25, G.pasture);
  for (const id of ['van', 'aircraft', 'tractorFront']) {
    const r0 = rimsFor(id)[0];
    const b = new TyreBody(buildWheelSpec(id, r0.id || r0, 0));
    b.applyLaunch({ speed: 8, position: { x: 0, y: 0, z: 0 }, heading: 0.7, terrain: ter });
    run(b, ter, 0.5);
    const r = settleAndWatch(b, ter, null, 6);
    assert.ok(r.held >= 0 && r.held < 4 && b.lean * 180 / Math.PI > 75, `${id}: held at ${r.held.toFixed(1)} s leaning ${(b.lean * 180 / Math.PI).toFixed(0)} degrees (want lying flat within 4 s)`);
  }
});

test('a tyre settling on a deck (a bridge, a roof) is braked and held there like on the ground', () => {
  const ter = flat(G.pasture);
  const deck = { type: 'box', cx: 0, cy: 2.8, cz: -100, hx: 2, hy: 0.2, hz: 100, yaw: 0, material: { mu: 0.6, restitution: 0.2, stiffness: 5e6 }, mass: Infinity, kind: 'bridge', name: 'deck', onContact() {} };
  let touches = 0;
  const props = { queryColliders(x, z, r, out) { out[0] = deck; out.length = 1; return 1; } };
  deck.onContact = () => { touches++; };
  for (const V of [3, 10]) {
    const b = new TyreBody(carSpec());
    b.applyLaunch({ speed: V, position: { x: 0, y: 3, z: -2 }, heading: 0, terrain: ter });
    run(b, ter, 1, props);
    const r = settleAndWatch(b, ter, props, 10);
    assert.ok(r.held >= 0 && r.held < 5, `${V} m/s on the deck: held at ${r.held.toFixed(1)} s (${b.stats.speed.toFixed(2)} m/s, lean ${(b.lean * 57.3).toFixed(0)})`);
    assert.ok(b.position.y > 2.9, 'still on the deck');
    assert.ok(r.peak < 2, `no jolt (peak ${r.peak.toFixed(1)} g)`);
    touches = 0; run(b, ter, 2, props);
    assert.equal(touches, 0, 'held: no more contact with the deck');
  }
});

test('a fast tyre at the time cap slows hard but believably, not as if glued', () => {
  const ter = flat(G.pasture);
  for (const V of [20, 30]) {
    const b = new TyreBody(carSpec());
    b.applyLaunch({ speed: V, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: ter });
    run(b, ter, 0.5);
    const r = settleAndWatch(b, ter, null);
    assert.ok(r.peak < 1.6, `${V} m/s: peak braking ${r.peak.toFixed(1)} g`);
    assert.ok(r.held >= 0, `${V} m/s: held`);
  }
});

test('a tyre going off a cliff as the run ends flies on and lands, then stops', () => {
  const ter = makeTerrain((x, z) => (z > -8 ? 40 : 0), () => G.pasture);
  const b = new TyreBody(carSpec());
  b.applyLaunch({ speed: 18, position: { x: 0, y: 40, z: 0 }, heading: 0, terrain: ter });
  run(b, ter, 8 / 18 - 0.05);
  const r = settleAndWatch(b, ter, null);
  assert.ok(b.position.z < -8 - 25, `flew on off the edge: landed and stopped at z ${b.position.z.toFixed(0)} (the edge is at -8)`);
  assert.ok(r.held >= 0 && b.position.y < 1, `held on the ground below (${r.held.toFixed(1)} s, y ${b.position.y.toFixed(1)})`);
});

test('a tyre told to settle as it rolls off a drop lands before it is held', () => {
  const ter = makeTerrain((x, z) => (z > -8 ? 30 : 0), () => G.pasture);       // (it goes over the edge at about 1.1 s)
  const b = new TyreBody(carSpec());
  b.applyLaunch({ speed: 7, position: { x: 0, y: 30, z: 0 }, heading: 0, terrain: ter });
  run(b, ter, 1.2);
  b.settle();
  run(b, ter, 12);
  const gap = b.position.y - ter.heightAt(b.position.x, b.position.z);
  assert.ok(b.position.z < -8 && gap < b.R + 0.4, `held ${gap.toFixed(1)} m above the ground at z ${b.position.z.toFixed(1)}`);
  assert.equal(b.state, 'stopped');
});

// Fifth review of settle() (2026-12-08): a short hop on a bumpy hill counted as a fall, and the next touch cut 70% of
// the speed in one frame (50-70 g, where the same throw not settled peaks at 5-16 g); a pole brushed in mid-air counted
// as a landing; a tyre held leaning on a bale stayed leaning on nothing once the bale went.
test('a settling tyre landing from a short hop on a bumpy hill is not jolted to a stop in one frame', () => {
  const t = Math.tan(14 * Math.PI / 180);
  const rough = makeTerrain((x, z) => z * t + 0.35 * Math.sin(x / 1.7) * Math.sin(z / 2.1) + 0.25 * Math.sin((x - z) / 1.3), () => G.pasture);
  const bad = [];
  for (const [name, ter] of [['rough', rough], ['bumpy', bumpy(G.pasture)]]) {
    for (const [tyre, rim, si, V] of [['car', 'steel', 1, 14], ['roadBike', 'bikeSpoked', 0, 12], ['truck', 'steel', 0, 15], ['car', 'steel', 1, 20]]) {
      const b = new TyreBody(buildWheelSpec(tyre, rim, si));
      b.applyLaunch({ speed: V, position: { x: 0, y: 0, z: 0 }, heading: 0.2, terrain: ter });
      run(b, ter, 1.5);
      b.settle();
      let peak = 0, at = '', prev = b.stats.speed;
      run(b, ter, 3, null, (bb) => {
        const g = (prev - bb.stats.speed) * 60 / 9.81;
        if (g > peak) { peak = g; at = `${prev.toFixed(1)} -> ${bb.stats.speed.toFixed(1)} m/s`; }
        prev = bb.stats.speed;
      });
      if (peak > 35) bad.push(`${tyre} at ${V} m/s on ${name}: ${peak.toFixed(0)} g in one frame (${at})`);
    }
  }
  assert.deepEqual(bad, []);
});

test('a settling tyre that brushes a pole in mid-air flies on as it would (a pole is not a floor)', () => {
  const ter = flat(G.pasture);
  const pole = { type: 'box', cx: 0.14, cy: 5, cz: -12, hx: 0.08, hy: 5, hz: 0.08, yaw: 0, material: { mu: 0.5, restitution: 0.3, stiffness: 5e6, damping: 1e4 }, mass: Infinity, kind: 'pole', name: 'power pole', onContact() {} };
  const props = makeProps([pole]);
  const lost = [];
  for (const settle of [false, true]) {
    const b = new TyreBody(carSpec());
    b.reset({ x: 0, y: 5, z: 0 }, undefined, { x: 0, y: 2, z: -16 }, { x: 16 / 0.32, y: 0, z: 0 });
    if (settle) b.settle();
    let touched = -1, before = 16, after = 16, prev = 16;
    run(b, ter, 0.9, props, (bb, s) => {
      if (touched < 0 && bb.simTime - bb._propT < 0.03) { touched = s; before = prev; }
      if (touched >= 0 && s - touched < 0.1) after = bb.stats.speed;
      prev = bb.stats.speed;
    });
    assert.ok(touched >= 0, 'it brushes the pole');
    lost.push(before - after);
  }
  assert.ok(lost[1] < lost[0] + 1, `speed lost brushing the pole: ${lost[1].toFixed(1)} m/s settling, ${lost[0].toFixed(1)} m/s not`);
});

test('a tyre held leaning on a prop is let go when the prop goes, and falls and settles again', () => {
  const ter = flat(G.pasture);
  for (const [tyre, rim, si] of [['van', 'steel', 0], ['roadBike', 'bikeSpoked', 0]]) for (const how of ['gone', 'broken', 'moved']) {
    const spec = buildWheelSpec(tyre, rim, si), R = spec.outerRadius;
    const bale = { type: 'box', cx: -1.1 * R - 0.5, cy: 0.6, cz: 0, hx: 0.5, hy: 0.6, hz: 2, yaw: 0, material: { mu: 0.6, restitution: 0.1, stiffness: 5e6, damping: 1e4 }, mass: Infinity, kind: 'bale', name: 'bale', onContact() {} };
    const list = [bale], props = makeProps(list);
    const a = (-90 + 6) * Math.PI / 360;
    const b = new TyreBody(spec);
    b.reset({ x: 0, y: R + 0.005, z: 0 }, { x: 0, y: 0, z: Math.sin(a), w: Math.cos(a) });
    b.settle();
    run(b, ter, 8, props, (bb) => bb._settle !== Infinity);
    const lean0 = b.lean * 180 / Math.PI;
    assert.ok(b._settle === Infinity && lean0 > 15 && lean0 < 75, `${tyre}: held leaning on the bale (${lean0.toFixed(0)} degrees)`);
    // the bale goes: taken away, broken, or moved off (an animal walking on, a bale the other tyre knocked)
    if (how === 'gone') list.length = 0; else if (how === 'broken') bale.broken = true; else bale.cx -= 1;
    run(b, ter, 4, props);
    const lean1 = b.lean * 180 / Math.PI;
    assert.ok(b._settle === Infinity && lean1 > 75, `${tyre}: the bale ${how}, it fell and was held lying flat (${lean1.toFixed(0)} degrees, ${b.state})`);
  }
});

// The same on a rough steep hill, where a fast tyre spends most of its time in the air between short, hard landings
// (measured on the real hills, 2026-12-07: a car tyre from the gully 75% airborne, still 45-50 degrees off the fall
// line of a 33 degree slope after 8 s; it should turn down it the way a tyre on smooth ground does). Over a bounce
// the ground still carries the tyre's whole weight on average, so the turning must not be lost with the bouncing.
test('a tyre bouncing across a rough steep slope still turns toward the fall line', () => {
  const t = Math.tan(30 * Math.PI / 180);
  // rises toward +z (fall line heading 0), with bumps that throw a fast tyre into the air
  const ter = makeTerrain((x, z) => z * t + 0.35 * Math.sin(x / 1.7) * Math.sin(z / 2.1) + 0.25 * Math.sin((x - z) / 1.3), () => G.pasture);
  for (const [tyre, rim, V] of [['car', 'steel', 12], ['roadBike', 'bikeSpoked', 10]]) {
    const b = new TyreBody(buildWheelSpec(tyre, rim, tyre === 'car' ? 1 : 0));
    b.applyLaunch({ speed: V, position: { x: 0, y: 0, z: 0 }, heading: 60 * Math.PI / 180, terrain: ter });
    let air = 0, n = 0;
    // (review: the slope torque is taken off along the spin so it does no work; the energy must never grow)
    const E = (bb) => 0.5 * bb.m * (bb.velocity.x ** 2 + bb.velocity.y ** 2 + bb.velocity.z ** 2) + bb.m * 9.81 * bb.position.y
      + 0.5 * (bb.Lx * bb.wx + bb.Ly * bb.wy + bb.Lz * bb.wz);
    const E0 = E(b);
    let Emax = E0;
    run(b, ter, 6, null, (bb) => { n++; if (!bb.contact.active) air++; Emax = Math.max(Emax, E(bb)); });
    const h = Math.atan2(-b.velocity.x, -b.velocity.z) * 180 / Math.PI;
    assert.ok(finite(b));
    assert.ok(Emax < E0 + 0.02 * Math.abs(E0) + 5, `${tyre}: energy rose from ${E0.toFixed(0)} J to ${Emax.toFixed(0)} J`);
    assert.ok(air / n > 0.3, `${tyre}: the bumps should make it bounce (in the air ${(100 * air / n).toFixed(0)}% of the time)`);
    // (1.25, a quarter of the old turning: measured 2026-12-08, car about 25 deg and bike about 39 deg off after 6 s,
    // from 60; still turning, so the bouncing has not lost it)
    assert.ok(Math.abs(h) < 50, `${tyre} at ${V} m/s across a bumpy 30 degree slope, ${(100 * air / n).toFixed(0)}% in the air: still heading ${h.toFixed(0)} degrees off the fall line after 6 s`);
  }
});

test('on level ground a straight throw stays straight and a leaning tyre still carves toward its lean', () => {
  const ter = flat(G.pasture);
  const b = new TyreBody(buildWheelSpec('car', 'steel', 1));
  b.applyLaunch({ speed: 12, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: ter });
  run(b, ter, 5);
  assert.ok(Math.abs(b.position.x) < 0.5, `upright: drifted ${b.position.x.toFixed(2)} m sideways`);
  const l = new TyreBody(buildWheelSpec('car', 'steel', 1));
  l.applyLaunch({ speed: 12, position: { x: 0, y: 0, z: 0 }, heading: 0, lean: 0.4, terrain: ter });   // top toward the right (+x)
  run(l, ter, 5);
  assert.ok(l.position.x > 3, `leaning right: went ${l.position.x.toFixed(1)} m toward +x (want a carve to the right)`);
});

test('touching more than 16 props in quick succession still reports an impact for every prop, and step() caps by time not step count', () => {
  const ter = flat(G.pasture);
  const spec = buildWheelSpec('car', 'steel', 1), R = spec.outerRadius;
  // 36 low wires spaced 2.5 cm apart along -z: at 25 m/s the tyre crosses one after another within 40 ms (< 50 ms window)
  const wires = [];
  for (let i = 0; i < 36; i++) {
    const z = -0.4 - i * 0.025;
    wires.push({
      id: 100 + i, type: 'wire', kind: 'wire', name: `wire-${i}`,
      ax: -2, ay: 0.01, az: z, bx: 2, by: 0.01, bz: z, r: 0.005,
      stiffness: 50, damping: 1, material: { mu: 0.1, restitution: 0.1 },
      broken: false, onContact() {},
    });
  }
  const props = makeProps(wires);
  const b = new TyreBody(spec);
  const impacts = [];
  b.onEvent = (t, d) => { if (t === 'impact') impacts.push(d.id); };
  b.applyLaunch({ speed: 25, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: ter });
  run(b, ter, 0.25, props);
  assert.equal(impacts.length, 36, `expected all 36 wire impacts to be reported once each, got ${impacts.length}`);

  // Rule 7: step() caps dt by MAX_FRAME (0.05 s), never by a step-count cap that zeros acc
  const b2 = new TyreBody(spec);
  b2.reset({ x: 0, y: R, z: 0 });
  b2.acc = 0.025 + 1e-9;
  b2.step(0.05, ter, null);
  assert.equal(Math.round(b2.simTime * 1000), 75, 'all 75 ms of accumulated time are stepped without being dropped at 60 steps');
});

