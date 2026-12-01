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

test('drop from 1 m: car wheel rebounds 0.15-0.7 m on rigid ground, much less in mud', () => {
  const rigid = dropTest(carSpec(), G.rock);
  assert.ok(rigid.apex > 0.15 && rigid.apex < 0.7, `rigid rebound ${rigid.apex.toFixed(3)} m`);
  const mud = dropTest(carSpec(), G.mud);
  assert.ok(mud.apex < rigid.apex * 0.4, `mud rebound ${mud.apex.toFixed(3)} vs ${rigid.apex.toFixed(3)}`);
  const bare = dropTest(buildWheelSpec('car', 'none', 1), G.rock);
  assert.ok(bare.apex < rigid.apex, `bare tyre rebound ${bare.apex.toFixed(3)}`);
  const truck = dropTest(buildWheelSpec('truck', 'truckSteel', 1), G.rock);
  assert.ok(truck.apex > 0.05 && truck.apex < 0.8, `truck rebound ${truck.apex.toFixed(3)}`);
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
