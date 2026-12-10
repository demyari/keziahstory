// The Toll Road (1.26, the user's idea): Kumano's expressway spot. The tyre starts in a tunnel, rolls out into the
// traffic, through the toll booth and over a cliff edge down the hill; the cars are nothing to it.
// Run: node --test tests/highway.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';
import { HIGHWAY } from '../js/world/terrain/kumano.js';

const T = new Terrain(undefined, { area: 'kumano' }), P = new Props(T);
const site = T.launchSites.find((s) => s.id === 'kmHighway');
const hw = T.features.find((f) => f.type === 'highway');
const cars = P.traffic.list.filter((v) => v.route.hide);
const segDist = (x, z, q) => {
  const vx = q.x1 - q.x0, vz = q.z1 - q.z0, L2 = vx * vx + vz * vz || 1, t = Math.max(0, Math.min(1, ((x - q.x0) * vx + (z - q.z0) * vz) / L2));
  return Math.hypot(x - q.x0 - vx * t, z - q.z0 - vz * t);
};

test('the Toll Road spot starts in the tunnel, on the road, with a roof over it and the tunnel to itself', () => {
  assert.ok(site, 'kmHighway is a launch spot');
  assert.ok(site.position.z > HIGHWAY.portalZ + 40, 'well inside the tunnel mouth');
  assert.equal(T.sample(site.position.x, site.position.z, {}).ground.id, 'sealedRoad');
  const out = [], n = P.queryColliders(site.position.x, site.position.z, 2, out);
  assert.ok(out.slice(0, n).some((c) => c.name === 'Tunnel roof' && c.cy > site.position.y + 6), 'a roof overhead');
  assert.ok(cars.length >= 6, `${cars.length} cars on the expressway`);
  // over two minutes of traffic, no car is ever in sight in the tunnel the tyre starts in
  for (let t = 0; t < 120; t += 0.25) {
    for (const v of cars) { P.traffic._place(v, t); if (!v.away) assert.ok(v.z < HIGHWAY.portalZ + 5, `a car in sight in the tunnel at ${v.z.toFixed(0)} (t ${t})`); }
  }
});

test('cars keep to their own side of the road: a tunnel roof overhead is not something in the lane to go round', () => {
  // (the first build had the cars swerve into the other lane under every roof and swing back across the middle line
  // just outside the tunnel mouth, into the tyre)
  for (const v of cars) {
    const r = v.route;
    for (let i = 0; i < r.side[0].length; i++) {
      const s = Math.min(r.len, i * 2), p = r.pts.find((q) => q.s >= s) || r.pts[r.pts.length - 1];
      if (r.hide.some((q) => segDist(p.x, p.z, q) < q.hw + 2)) continue;          // (out of sight there)
      assert.equal(r.side[0][i], 1, `out of its lane ${s} m along (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`);
      assert.equal(r.side[1][i], 1, `out of its lane ${s} m along, coming back (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`);
    }
  }
});

test('a car tyre bowls through a car on the expressway as if it were nothing', () => {
  P.reset();
  // (the first time a car is out on the straight between the tunnel mouth and the toll booths, clear of both: where the
  // cars are at a given clock depends on every road on the map, and at 0 one may be hidden in the tunnel or at the booths)
  let t0 = 0, v = null;
  for (; t0 < 300 && !v; t0 += 0.5) v = cars.find((w) => { P.traffic._place(w, t0); return !w.away && w.z > HIGHWAY.plazaZ + 25 && w.z < HIGHWAY.portalZ - 15; }) || null;
  t0 -= 0.5;
  assert.ok(v, 'a car out on the road');
  P.traffic._place(v, t0);
  // freeze it where it stands (a parked car on its route) and roll a tyre into its side at 13 m/s
  const loss = [];
  // (two ways a tyre meets a car here, both from the road: down the road into its front, and across from the middle
  // line into its side; 1.26 review: from the cutting's rock bank on the far side it flew over the car)
  for (const side of ['front', 'side']) {
    const one = (off) => {
      P.reset(); P.traffic.t = t0; for (const w of P.traffic.list) { w.state = 'drive'; P.traffic._place(w, t0); }
      P._rebuildDynamic();                 // (the cars were put where they are at t0: the collision grid must know)
      const c = v.collider; if (off) c.cy = -1e4;
      const toMid = Math.sign(HIGHWAY.x - v.x) || 1;
      const nx = side === 'front' ? -v.dx : -toMid, nz = side === 'front' ? -v.dz : 0;
      const sx = v.x - nx * 8, sz = v.z - nz * 8;
      const b = new TyreBody(buildWheelSpec('car', 'carAlloy', 1));
      b.applyThrow({ power: 0.5, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 0, position: { x: sx, y: T.heightAt(sx, sz), z: sz }, heading: Math.atan2(nx, nz), terrain: T });
      b.kick(nx * 13 - b.velocity.x, 0, nz * 13 - b.velocity.z);
      for (let i = 0; i < 60; i++) { b.step(1 / 60, T, P); if (off) c.cy = -1e4; }
      return { v: Math.hypot(b.vx, b.vz), wrecked: v.state !== 'drive' || v.hit || v.hitSpeed > 0 };
    };
    const clear = one(true), hit = one(false);
    assert.ok(hit.wrecked, `from the ${side} the tyre never reached the car (the loss would prove nothing)`);
    loss.push(clear.v - hit.v);
  }
  P.reset();
  assert.ok(Math.max(...loss) < 1.5, `speed lost into a car: ${loss.map((x) => x.toFixed(2)).join(' ')}`);
});

test('the cliff: past the guard rail on the outside of the bend the ground is 10 m or more below the road', () => {
  assert.ok(hw.rail.length >= 15, `${hw.rail.length} guard rail sections`);
  let deep = 0;
  for (const q of hw.rail) {
    // (out from the road, the way the rail faces away from it: (-sin, -cos) of its yaw)
    const ox = -Math.sin(q.yaw), oz = -Math.cos(q.yaw);
    const drop = q.y - T.heightAt(q.x + ox * 3, q.z + oz * 3);
    if (drop >= 10) deep++;
  }
  assert.ok(deep >= hw.rail.length * 0.6, `10 m or more below the road past ${deep} of ${hw.rail.length} rail sections`);
});

test('a straight throw from the Toll Road: out of the tunnel, through the toll booth, over the edge and on down the hill', () => {
  P.reset();
  const b = new TyreBody(buildWheelSpec('car', 'carAlloy', 1));
  b.applyThrow({ power: 0.9, aimYaw: 0, loft: 0.04, tilt: 0, yawOffset: 0, spin: 0.8, position: site.position, heading: site.heading, terrain: T, launch: site.launch });
  let out = false, minY = Infinity, top = 0;
  for (let f = 0; f < 45 * 60; f++) {
    b.step(1 / 60, T, P); P.update(1 / 60);
    if (b.position.z < HIGHWAY.portalZ - 5) out = true;
    top = Math.max(top, Math.hypot(b.vx, b.vz));
    minY = Math.min(minY, b.position.y);
  }
  const booths = P.stuff.list.filter((o) => o.type === 'tollBooth');
  assert.equal(booths.length, 3);
  assert.ok(out, 'out of the tunnel');
  assert.ok(top > 11, `it got going: ${top.toFixed(1)} m/s at most`);
  assert.ok(booths.some((o) => o.gone || o.broken || o.collider.broken), 'a toll booth smashed');
  const plazaY = hw.plaza.y;
  assert.ok(minY < plazaY - 25, `down the hill below the cliff: ${minY.toFixed(0)} against the plaza's ${plazaY}`);
  P.reset();
});

test('the aim camera stays under the tunnel roof (1.26: it stood above the roof and showed the grass on top of the hill)', async () => {
  const THREE = await import('../vendor/three.module.min.js');
  const { CameraRig } = await import('../js/render/cameraRig.js');
  const rig = new CameraRig(new THREE.PerspectiveCamera(60, 2, 0.1, 5000), T);
  for (const [R, hold, back] of [[0.3, 1.0, 0], [0.33, 1.4, 0], [0.55, 2.0, 0], [0.55, 2.0, 4], [0.33, 3.5, 0]]) {
    rig.setAim(site, site.heading, R, hold, back);
    const roof = T.heightAt(rig.eye.x, rig.eye.z) + HIGHWAY.tubeH;
    // (1.34: the high ready view ducks to 0.35 m under the roof's underside, never lower than 1.15 m over the road)
    assert.ok(rig.eye.y <= roof - 0.35 + 1e-6, `radius ${R}, hold ${hold}, back ${back}: the camera ${(rig.eye.y - roof).toFixed(2)} m from the roof`);
    assert.ok(rig.eye.y >= T.heightAt(rig.eye.x, rig.eye.z) + 1.15 - 1e-6, 'and off the road');
  }
  // a very steep launch ramp in the tunnel puts the pad 5.75 m up: 3.6 m over that would be through the roof, so it ducks
  const high = { ...site, position: { ...site.position, y: site.position.y + 5.75 } };
  rig.setAim(high, site.heading, 0.33, 1.4, 0);
  const roofHigh = T.heightAt(rig.eye.x, rig.eye.z) + HIGHWAY.tubeH;
  assert.ok(rig.ducked && rig.eye.y <= roofHigh - 0.35 + 1e-6, `ducked: ${(rig.eye.y - roofHigh).toFixed(2)} m from the roof`);
});

test("the Toll Road spot's roof height is the tunnel's", () => assert.equal(site.roof, HIGHWAY.tubeH));

test('the hilltop view keeps a Toll Road throw in sight (1.26 review: from the top, inside the tunnel, the ground hid half the run)', async () => {
  const { spotterPoint } = await import('../js/render/cameraRig.js');
  const { launchRampDef } = await import('../js/world/ramps.js');
  const r0 = launchRampDef(site, 0, site.launch);
  const eye = spotterPoint(site, site.heading, r0.P ?? 0, (x, z) => T.heightAt(x, z), { x: 0, y: 0, z: 0 });
  const hidden = (px, py, pz) => {
    for (let k = 1; k < 240; k++) {
      const u = k / 240, x = eye.x + (px - eye.x) * u, z = eye.z + (pz - eye.z) * u, y = eye.y + (py - eye.y) * u, g = T.heightAt(x, z);
      if (g > y + 0.05) return true;
      if (z > HIGHWAY.portalZ && Math.abs(x - HIGHWAY.x) < HIGHWAY.tubeHW + 30 && y > g + HIGHWAY.tubeH - 0.3) return true;     // (the roof and the hill over the tunnel)
    }
    return false;
  };
  for (const aim of [0, 0.08, -0.08]) {
    P.reset();
    const b = new TyreBody(buildWheelSpec('car', 'carAlloy', 1));
    b.applyThrow({ power: 0.8, aimYaw: aim, loft: 0.04, tilt: 0, yawOffset: 0, spin: 0.8, position: site.position, heading: site.heading, terrain: T, launch: site.launch });
    let seen = 0, n = 0;
    for (let f = 0; f < 40 * 60; f++) { b.step(1 / 60, T, P); P.update(1 / 60); if (f % 15 === 0) { n++; if (!hidden(b.position.x, b.position.y, b.position.z)) seen++; } }
    assert.ok(seen >= n * 0.9, `aim ${aim}: the tyre in sight ${seen} of ${n} times`);
  }
  P.reset();
});
