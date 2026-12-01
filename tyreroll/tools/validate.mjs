// Independent physics validation: simulated throws and rolls compared with closed-form results.
// Usage: node tools/validate.mjs            (prints a table; exit code 1 if any check FAILs)
//        node tools/validate.mjs --throws   (also prints a table of simulated throws on the real hill)
//
// Every check states the textbook result it is compared with. Tolerances are generous where the
// idealisation (knife-edge disk, no drag, rigid ground) differs from the simulated tyre on purpose.
import * as THREE from '../vendor/three.module.min.js';
import { buildWheelSpec } from '../js/data/tyres.js';
import { TyreBody } from '../js/physics/tyreBody.js';

const g = 9.81;
const DEG = Math.PI / 180;
const rows = [];
let failed = 0;
function check(name, measured, expected, tolFrac, unit = '', note = '') {
  const err = expected !== 0 ? (measured - expected) / Math.abs(expected) : measured;
  const ok = Math.abs(err) <= tolFrac;
  if (!ok) failed++;
  rows.push(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(58)} sim ${fmt(measured)}${unit}  theory ${fmt(expected)}${unit}  (${(err * 100).toFixed(1)}%, tol ±${(tolFrac * 100).toFixed(0)}%) ${note}`);
}
function info(name, text) { rows.push(`info  ${name.padEnd(58)} ${text}`); }
function section(t) { rows.push('', `== ${t}`); }
const fmt = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(3)).padStart(7);

// ---- stand-in worlds -------------------------------------------------------------------------------
const GROUND = {
  rigid: { id: 'rigid', name: 'Rigid', mu: 0.9, rollRes: 0, restitution: 0.5, stiffness: 3e6, damping: 1e4, sinkage: 0, drag: 0, isWater: false },
};
let REAL = null;
async function realGrounds() { if (!REAL) REAL = (await import('../js/world/grounds.js')).GROUNDS; return REAL; }
function plane(slopeDeg, ground, y0 = 0) {
  // height rises with +z, so "downhill" is -z (the game's convention)
  const t = Math.tan(slopeDeg * DEG), l = Math.hypot(t, 1);
  return {
    waterLevel: -1e9,
    heightAt: (x, z) => y0 + z * t,
    groundAt: () => ground,
    sample(x, z, out) { out.h = y0 + z * t; out.nx = 0; out.ny = 1 / l; out.nz = -t / l; out.ground = ground; out.waterY = -Infinity; return out; },
  };
}
const FRAME = 1 / 120;
function run(body, terrain, seconds, each) {
  const n = Math.round(seconds / FRAME);
  for (let i = 0; i < n; i++) { body.step(FRAME, terrain, null); if (each && each((i + 1) * FRAME) === false) return (i + 1) * FRAME; }
  return seconds;
}
const qUpright = (yaw = 0, lean = 0) => {
  // axle = local +Y. Upright rolling toward -Z: axle along +X. lean > 0 tips the top toward +X (right when heading -Z).
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);
  const ql = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -lean);
  const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  return qy.multiply(ql).multiply(q);
};
const L = (b) => {
  // world angular momentum from omega and the axisymmetric inertia
  const w = b.angularVelocity, u = b.axis, wu = w.dot(u);
  return new THREE.Vector3().copy(w).multiplyScalar(b.Id).addScaledVector(u, (b.Ia - b.Id) * wu);
};

const WHEELS = {
  'road bike wheel': buildWheelSpec('roadBike', 'bikeSpoked', 0),
  'car wheel 205/55R16 steel': buildWheelSpec('car', 'steel', 1),
  'bare car tyre 205/55R16': buildWheelSpec('car', 'none', 1),
  'truck wheel 295/80R22.5': buildWheelSpec('truck', 'truckSteel', 1),
  'motorbike front 120/70R17': buildWheelSpec('motoRoad', 'motoCast', 1),
};
const kappa = (s) => s.inertia.axial / (s.mass * s.outerRadius ** 2);

// ---- 1. free flight ----------------------------------------------------------------------------------
section('1. Free flight: projectile motion, angular momentum and energy (no ground contact)');
for (const [name, spec] of Object.entries(WHEELS)) {
  const b = new TyreBody(spec);
  const air = plane(0, GROUND.rigid, -1e5);
  const v0 = 8, th = 40 * DEG;
  const w0 = new THREE.Vector3(-6, 9, 2); // tumbling: spin plus off-axis rates
  b.reset({ x: 0, y: 0, z: 0 }, qUpright(0.3, 0.5), { x: 0, y: v0 * Math.sin(th), z: -v0 * Math.cos(th) }, w0);
  const L0 = L(b).clone();
  const T = 2 * v0 * Math.sin(th) / g; // time back to launch height without drag
  let apex = 0;
  run(b, air, T, () => { apex = Math.max(apex, b.position.y); });
  const range = -b.position.z;
  // drag-free theory; the sim has air drag, so expect slightly less (more for light wheels)
  const tol = spec.mass < 3 ? 0.12 : 0.04;
  check(`${name}: range of a 40°, 8 m/s throw`, range, v0 * v0 * Math.sin(2 * th) / g, tol, ' m', '(drag-free theory)');
  check(`${name}: apex height`, apex, (v0 * Math.sin(th)) ** 2 / (2 * g), tol, ' m');
  const L1 = L(b);
  check(`${name}: |L| after ${T.toFixed(2)} s of tumbling flight`, L1.length(), L0.length(), spec.mass < 3 ? 0.15 : 0.05, '', '(conserved up to air spin damping)');
  const ang = L1.angleTo(L0) / DEG;
  check(`${name}: direction of L drifts (deg)`, ang, 0, 3, '°');
}

// ---- 2. rolling down an incline ----------------------------------------------------------------------
section('2. Rolling from rest down a rigid 15° incline: a = g·sinθ / (1 + I/mR²)');
for (const [name, spec] of Object.entries(WHEELS)) {
  const th = 15 * DEG;
  const b = new TyreBody(spec);
  const t = plane(15, GROUND.rigid);
  b.reset({ x: 0, y: 0 + spec.outerRadius / Math.cos(th), z: 0 }, qUpright());
  run(b, t, 1.0);
  const s0 = b.position.z, v0 = b.velocity.length();
  run(b, t, 2.0);
  const a = (b.velocity.length() - v0) / 2.0;
  const crr = spec.rollingResistance ?? 0;
  const theory = (g * Math.sin(th) - crr * g * Math.cos(th)) / (1 + kappa(spec));
  check(`${name}: acceleration (I/mR² = ${kappa(spec).toFixed(2)})`, a, theory, 0.06, ' m/s²', `(incl. tyre Crr ${crr})`);
  // rolling without slipping: v = ωR
  const slip = Math.abs(b.velocity.length() - Math.abs(b.angularVelocity.dot(b.axis)) * spec.outerRadius) / b.velocity.length();
  check(`${name}: slip ratio |v − ωR|/v while rolling`, slip, 0, 0.03, '');
  void s0;
}

// ---- 3. drop tests -----------------------------------------------------------------------------------
section('3. Drop tests on rigid ground: rebound ratio and coefficient of restitution e = sqrt(h1/h0)');
for (const [name, spec] of Object.entries(WHEELS)) {
  const out = [];
  for (const h0 of [0.25, 1, 3]) {
    const b = new TyreBody(spec);
    const t = plane(0, GROUND.rigid);
    b.reset({ x: 0, y: spec.outerRadius + h0, z: 0 }, qUpright());
    let minY = 1e9, apex = 0, hit = false, maxPen = 0;
    run(b, t, 4, () => {
      const clear = b.position.y - spec.outerRadius;
      if (!hit) { if (clear < 0.001) hit = true; }
      else { if (clear < minY) minY = clear; if (b.velocity.y > 0 || apex > 0) apex = Math.max(apex, clear); if (apex > 0.01 && b.velocity.y < -0.2) return false; }
      maxPen = Math.max(maxPen, -clear);
    });
    out.push(`${h0} m → ${apex.toFixed(2)} m (e=${Math.sqrt(Math.max(apex, 0) / h0).toFixed(2)}, squash ${(maxPen * 100).toFixed(1)} cm of ${(spec.sectionHeight * 100).toFixed(0)} cm section)`);
  }
  info(`${name} (spec e=${(spec.restitution ?? 0).toFixed(2)}, k=${(spec.radialStiffness / 1000).toFixed(0)} kN/m)`, out.join('; '));
}

// ---- 4. landing with spin: angular momentum about the contact point --------------------------------------
section('4. Landing with spin on rigid ground: once gripping, v = (v0 + κ·ω0·R)/(1 + κ), κ = I/mR²');
for (const name of ['car wheel 205/55R16 steel', 'road bike wheel']) {
  const spec = WHEELS[name], R = spec.outerRadius, k = kappa(spec);
  for (const [label, spinFrac] of [['no spin', 0], ['matched topspin', 1], ['backspin', -1], ['double topspin', 2]]) {
    const b = new TyreBody(spec);
    const t = plane(0, GROUND.rigid);
    const v0 = 5;
    // rolling toward -Z needs ω about +X to be −v/R
    b.reset({ x: 0, y: R + 0.02, z: 0 }, qUpright(), { x: 0, y: 0, z: -v0 }, { x: -spinFrac * v0 / R, y: 0, z: 0 });
    run(b, t, 1.2);
    const theory = v0 * (1 + k * spinFrac) / (1 + k);
    check(`${name}, ${label}: speed after it grips`, -b.velocity.z, theory, 0.08, ' m/s');
  }
}

// ---- 5. steady lean turn -----------------------------------------------------------------------------
section('5. Steady turn of a leaning rolling wheel: yaw rate Ω = g·tanφ / (v·(1 + κ))  (thin-wheel theory; path radius ρ = v/Ω)');
for (const name of ['road bike wheel', 'motorbike front 120/70R17', 'car wheel 205/55R16 steel']) {
  const spec = WHEELS[name], R = spec.outerRadius, k = kappa(spec);
  for (const [v, leanDeg] of [[8, 10], [12, 20]]) {
    const phi = leanDeg * DEG;
    const rho = v * v * (1 + k) / (g * Math.tan(phi));
    const b = new TyreBody(spec);
    const t = plane(0, GROUND.rigid);
    // start in the steady state: leaning right (+X) while heading −Z, yawing right (clockwise from above = −Y) at v/ρ
    const q = qUpright(0, phi);
    const axle = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const w = axle.clone().multiplyScalar(-v / R).add(new THREE.Vector3(0, -v / rho, 0));
    b.reset({ x: 0, y: R * Math.cos(phi) + 0.002, z: 0 }, q, { x: 0, y: 0, z: -v }, w);
    // compare the measured yaw rate with theory at the instantaneous speed and lean (the wheel slows from drag)
    let prevHead = null, sum = 0, n = 0, leanMin = 1e9, leanMax = -1e9, away = 0;
    const dur = Math.min(3, 0.35 * 2 * Math.PI * rho / v);
    run(b, t, dur, (tt) => {
      const head = Math.atan2(b.velocity.x, -b.velocity.z);
      if (tt > 0.3 && prevHead !== null) {
        const yawRate = (head - prevHead) / FRAME;           // + = turning toward +X = toward the lean
        const sp = Math.hypot(b.velocity.x, b.velocity.z);
        const theoryRate = g * Math.tan(b.lean) / (sp * (1 + k));
        sum += yawRate / theoryRate; n++;
        if (yawRate < 0) away++;
      }
      prevHead = head;
      leanMin = Math.min(leanMin, b.lean); leanMax = Math.max(leanMax, b.lean);
    });
    const ratio = sum / Math.max(1, n);
    const wide = spec.width / R > 0.3;
    const note = `lean stayed ${(leanMin / DEG).toFixed(1)}–${(leanMax / DEG).toFixed(1)}°${away > n / 2 ? ', turned AWAY from the lean' : ''}`;
    if (wide) info(`${name}: v=${v} m/s, lean ${leanDeg}°: yaw rate / thin-wheel theory`, `${ratio.toFixed(2)} (${note}; a flat wide tread rides on its shoulder, which rights it — not a thin wheel)`);
    else check(`${name}: v=${v} m/s, lean ${leanDeg}°: yaw rate / theory`, ratio, 1, 0.12, '', `(${note})`);
  }
}

// ---- 6. critical speed for upright rolling ----------------------------------------------------------------
section('6. Upright stability: a rolling wheel stays up only above Ω² = I_d·m·g·R / (I_a·(I_a + mR²))');
for (const name of ['road bike wheel', 'motorbike front 120/70R17']) {
  const spec = WHEELS[name], R = spec.outerRadius;
  const Ia = spec.inertia.axial, Id = spec.inertia.diametral, m = spec.mass;
  const vc = R * Math.sqrt(Id * m * g * R / (Ia * (Ia + m * R * R)));
  const res = [];
  let below = null, above = null;
  for (const f of [0.5, 0.8, 1.3, 2.5]) {
    const v = f * vc;
    const b = new TyreBody(spec);
    const t = plane(0, GROUND.rigid);
    const q = qUpright(0, 1.5 * DEG);
    const axle = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    b.reset({ x: 0, y: R + 0.002, z: 0 }, q, { x: 0, y: 0, z: -v }, axle.multiplyScalar(-v / R));
    let fell = null;
    run(b, t, 6, (tt) => { if (b.lean > 30 * DEG) { fell = tt; return false; } });
    res.push(`${f}×vc: ${fell ? 'fell at ' + fell.toFixed(1) + ' s' : 'still up at 6 s'}`);
    if (f === 0.5) below = fell; if (f === 2.5) above = fell;
  }
  info(`${name}: v_crit = ${vc.toFixed(2)} m/s (${(vc * 3.6).toFixed(1)} km/h)`, res.join('; '));
  check(`${name}: falls when well below v_crit (1 = yes)`, below ? 1 : 0, 1, 0.01);
  check(`${name}: stays up for 6 s at 2.5×v_crit (1 = yes)`, above ? 0 : 1, 1, 0.01, '', '(finite tread width only helps)');
}

// ---- 7. sliding on its side ------------------------------------------------------------------------------
section('7. Tyre lying flat, sliding on its sidewall: stopping distance = v²/(2μg)');
{
  const grounds = await realGrounds();
  for (const gid of ['pasture', 'sealedRoad', 'mud']) {
    const G0 = grounds[gid];
    if (!G0) continue;
    const spec = WHEELS['bare car tyre 205/55R16'];
    const b = new TyreBody(spec);
    const t = plane(0, G0);
    const v0 = 6;
    b.reset({ x: 0, y: spec.width / 2 + 0.005, z: 0 }, new THREE.Quaternion(), { x: 0, y: 0, z: -v0 }, { x: 0, y: 0, z: 0 });
    run(b, t, 12, () => b.velocity.length() > 0.03);
    const mu = G0.mu * (spec.mu ?? 1);
    check(`bare car tyre flat on ${gid} at 6 m/s (μ=${mu.toFixed(2)})`, -b.position.z, v0 * v0 / (2 * mu * g), gid === 'mud' ? 0.6 : 0.25, ' m',
      gid === 'mud' ? '(mud adds drag and sinkage: expect shorter)' : '');
  }
}

// ---- 8. rest: how far the rigid shape sits below the ground ------------------------------------------------
section('8. At rest upright on each ground: how far the rigid tyre shape sits below the surface (static squash mg/k is expected)');
{
  const grounds = await realGrounds();
  for (const [name, spec] of Object.entries(WHEELS)) {
    const out = [];
    for (const gid of ['sealedRoad', 'pasture', 'longGrass', 'mud', 'sand']) {
      const G0 = grounds[gid]; if (!G0) continue;
      const b = new TyreBody(spec);
      const t = plane(0, G0);
      // hold it upright by rolling slowly (a stationary upright wheel would topple)
      const v = 1.0;
      b.reset({ x: 0, y: spec.outerRadius + 0.01, z: 0 }, qUpright(), { x: 0, y: 0, z: -v }, { x: -v / spec.outerRadius, y: 0, z: 0 });
      let pen = 0, n = 0;
      run(b, t, 1.5, (tt) => { if (tt > 0.8 && b.lean < 0.2) { pen += spec.outerRadius - b.position.y; n++; } });
      out.push(`${gid} ${(pen / Math.max(1, n) * 100).toFixed(1)} cm`);
    }
    info(`${name} (mg/k = ${(spec.mass * g / spec.radialStiffness * 100).toFixed(2)} cm)`, out.join(', '));
  }
}

// ---- 9. simulated throws on the real hill ------------------------------------------------------------------
if (process.argv.includes('--throws')) {
  section('9. Simulated throws from Trig Hill on the real terrain (carry vs drag-free projectile onto the same slope)');
  const { Terrain } = await import('../js/world/terrain.js');
  const terrain = new Terrain();
  const site = terrain.launchSites[0];
  const throws = [
    ['bare car tyre 205/55R16', 'lob 40°', 5.5, 40, 0, 1.1],
    ['bare car tyre 205/55R16', 'bowl 5°', 6, 5, 0, 0.5],
    ['car wheel 205/55R16 steel', 'lob 30°', 4.5, 30, 0, 1.0],
    ['road bike wheel', 'lob 35°', 12, 35, 0, 1.3],
    ['road bike wheel', 'frisbee 12°', 13, 12, 90, 1.2],
    ['motorbike front 120/70R17', 'lob 35°', 6, 35, 0, 1.0],
  ];
  for (const [name, label, v, loftDeg, tiltDeg, hRel] of throws) {
    const spec = WHEELS[name], R = spec.outerRadius;
    const th = loftDeg * DEG, head = site.heading;
    const fx = -Math.sin(head), fz = -Math.cos(head);
    const p0 = { x: site.position.x, y: terrain.heightAt(site.position.x, site.position.z) + hRel + R, z: site.position.z };
    const q = qUpright(head, tiltDeg * DEG);
    const axle = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const w = tiltDeg > 45 ? axle.clone().multiplyScalar(20) : axle.clone().multiplyScalar(-v / R);
    const b = new TyreBody(spec);
    b.reset(p0, q, { x: fx * v * Math.cos(th), y: v * Math.sin(th), z: fz * v * Math.cos(th) }, w);
    let carry = null, tLand = 0, bounces = 0, firstBounce = null;
    b.onEvent = (type, d) => { if (type === 'bounce') { bounces++; if (firstBounce === null) firstBounce = d.height; } };
    let tt = 0, stopped = false;
    for (let i = 0; i < 120 * 60 && !stopped; i++) {
      b.step(FRAME, terrain, null); tt += FRAME;
      if (carry === null && b.groundContact) { carry = Math.hypot(b.position.x - p0.x, b.position.z - p0.z); tLand = tt; }
      if (b.state === 'stopped') stopped = true;
    }
    // drag-free projectile of the tyre's lowest point onto the real slope
    let x = p0.x, y = p0.y - R, z = p0.z, vy = v * Math.sin(th), th0 = 0;
    const vh = v * Math.cos(th), hdt = 1 / 2000;
    while (y > terrain.heightAt(x, z) && th0 < 20) { x += fx * vh * hdt; z += fz * vh * hdt; vy -= g * hdt; y += vy * hdt; th0 += hdt; }
    const theory = Math.hypot(x - p0.x, z - p0.z);
    check(`${name}, ${label} at ${v} m/s: carry to first touchdown`, carry ?? -1, theory, spec.mass < 3 ? 0.2 : 0.1, ' m',
      `air ${tLand.toFixed(2)} s; then ${bounces} bounces (first ${firstBounce === null ? '–' : firstBounce.toFixed(2) + ' m'}), ran ${b.stats.distance.toFixed(0)} m, top ${(b.stats.maxSpeed * 3.6).toFixed(0)} km/h, ended ${b.state}`);
  }
}

console.log(rows.join('\n'));
console.log(`\n${failed ? failed + ' check(s) outside tolerance' : 'all checks within tolerance'}`);
process.exit(failed ? 1 : 0);
