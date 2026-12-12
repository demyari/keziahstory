// node --test tests/wheel.test.mjs
// Builds every tyre x size x (bare + every compatible rim) without WebGL and checks budgets, proportions, winding
// and the deformation maths (through the CPU mirror of the vertex shader).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { TYRES, rimsFor, buildWheelSpec } from '../js/data/tyres.js';
import { buildWheelMesh, updateWheelDeform, disposeWheel, deformPoint } from '../js/render/wheelMesh.js';
import { MAX_DEFLECTION } from '../js/render/wheel/deform.js';

const combos = [];
for (const t of TYRES) for (let si = 0; si < t.sizes.length; si++) for (const rim of ['none', ...rimsFor(t.id).map(r => r.id)]) combos.push([t.id, rim, si]);

const isRubber = (o) => o.name === 'tread' || o.name === 'sidewall';
function meshes(group) { const out = []; group.traverse(o => { if (o.isMesh) out.push(o); }); return out; }

buildWheelMesh(buildWheelSpec('car', 'alloy', 1));   // warm up the JIT so timings mean something

test(`all ${combos.length} wheels build within budget and match the spec's proportions`, () => {
  const times = [];
  for (const [tyre, rim, si] of combos) {
    const id = `${tyre}/${rim}/${si}`;
    const spec = buildWheelSpec(tyre, rim, si);
    const t0 = performance.now();
    const g = buildWheelMesh(spec);
    times.push(performance.now() - t0);
    assert.ok(g.isGroup, id);
    const ms = meshes(g);
    let tris = 0, maxR = 0, maxY = 0, rimR = 0;
    for (const m of ms) {
      const geo = m.geometry, p = geo.attributes.position;
      assert.ok(geo.index && geo.attributes.normal && geo.attributes.color && geo.attributes.uv, id + ' attributes');
      tris += geo.index.count / 3;
      for (let i = 0; i < p.count * 3; i++) assert.ok(Number.isFinite(p.array[i]), id + ' finite positions');
      if (isRubber(m)) {
        assert.ok(geo.attributes.aDef, id + ' rubber has aDef');
        assert.equal(m.castShadow, true);
        assert.ok(m.customDepthMaterial, id + ' deformed shadow');
        const d = geo.attributes.aDef;
        for (let i = 0; i < p.count; i++) {
          maxR = Math.max(maxR, Math.hypot(p.getX(i), p.getZ(i)));
          maxY = Math.max(maxY, Math.abs(p.getY(i)));
          assert.ok(d.getX(i) > spec.innerRadius * 0.99 && d.getX(i) <= spec.outerRadius * 1.001, id + ' column radius');
          assert.ok(Math.abs(d.getY(i)) <= 1.0001, id + ' bulge weight');
        }
      } else {
        assert.equal(geo.attributes.aDef, undefined, id + ' rim must not deform');
        for (let i = 0; i < p.count; i++) rimR = Math.max(rimR, Math.hypot(p.getX(i), p.getZ(i)));
      }
    }
    assert.equal(tris, g.userData.wheel.triangles, id);
    assert.ok(tris <= 12000, `${id}: ${tris} triangles`);
    assert.ok(ms.length <= 6 && ms.length === g.userData.wheel.drawCalls, `${id}: ${ms.length} draw calls`);
    assert.ok(maxR <= spec.outerRadius * 1.002 && maxR >= spec.outerRadius * 0.98, `${id}: radius ${maxR} vs ${spec.outerRadius}`);
    assert.ok(Math.abs(2 * maxY / spec.width - 1) <= 0.08, `${id}: width ${2 * maxY} vs ${spec.width}`);
    if (spec.hasRim) {
      assert.ok(ms.some(m => m.name === 'rim'), id + ' has a rim');
      assert.ok(rimR < spec.innerRadius + spec.sectionHeight * 0.3, id + ' rim stays inside the tyre');
      assert.ok(rimR > spec.innerRadius * 0.98, id + ' rim reaches the bead');
    } else {
      assert.equal(ms.length, 2, id + ' bare tyre is tread + sidewall');
    }
    disposeWheel(g);
  }
  times.sort((a, b) => a - b);
  const median = times[times.length >> 1];
  assert.ok(median < 50, `median build ${median.toFixed(1)} ms`);
  assert.ok(times[times.length - 1] < 400, `slowest build ${times[times.length - 1].toFixed(1)} ms`);
});

test('triangles face the way their normals say (no inside-out faces)', () => {
  for (const [tyre, rim, si] of combos) {
    if (si !== 0) continue;
    const g = buildWheelMesh(buildWheelSpec(tyre, rim, si));
    for (const m of meshes(g)) {
      if (m.name === 'spokeShimmer') continue;
      const p = m.geometry.attributes.position, n = m.geometry.attributes.normal, ix = m.geometry.index.array;
      let bad = 0;
      for (let k = 0; k < ix.length; k += 3) {
        const a = ix[k], b = ix[k + 1], c = ix[k + 2];
        const ux = p.getX(b) - p.getX(a), uy = p.getY(b) - p.getY(a), uz = p.getZ(b) - p.getZ(a);
        const vx = p.getX(c) - p.getX(a), vy = p.getY(c) - p.getY(a), vz = p.getZ(c) - p.getZ(a);
        const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
        if (Math.hypot(fx, fy, fz) < 1e-12) continue;
        if (fx * (n.getX(a) + n.getX(b) + n.getX(c)) + fy * (n.getY(a) + n.getY(b) + n.getY(c)) + fz * (n.getZ(a) + n.getZ(b) + n.getZ(c)) < 0) bad++;
      }
      assert.equal(bad, 0, `${tyre}/${rim} ${m.name}: ${bad} flipped triangles`);
    }
  }
});

test('updateWheelDeform accepts every kind of input and writes the uniforms', () => {
  for (const [tyre, rim, si] of combos) {
    if (si !== 0) continue;
    const spec = buildWheelSpec(tyre, rim, si);
    const g = buildWheelMesh(spec);
    const u = g.userData.deform.uniforms;
    assert.doesNotThrow(() => {
      updateWheelDeform(g, null);
      updateWheelDeform(g, undefined);
      updateWheelDeform(g, { active: false });
      updateWheelDeform(g, { active: false, oval: 0.2, ovalAxis: { x: 0, y: 1, z: 0 } });
      updateWheelDeform(g, { active: true, px: 1, py: 2, pz: 3, nx: 0, ny: 1, nz: 0 });
      updateWheelDeform(g, { active: true, px: 1, py: 2, pz: 3, nx: 0, ny: 2, nz: 0, bulge: 0.5, oval: -0.2, ovalAxis: [1, 0, 0] });
      updateWheelDeform(g, { active: true, px: NaN, py: 0, pz: 0, nx: 0, ny: 0, nz: 0, oval: 9 });
      updateWheelDeform(new THREE.Group(), { active: true });
    });
    updateWheelDeform(g, { active: true, px: 1, py: 2, pz: 3, nx: 0, ny: 2, nz: 0, bulge: 0.5, oval: 0.2, ovalAxis: { x: 0, y: 3, z: 0 } });
    assert.equal(u.uWdCfg.value.x, 1);
    assert.ok(Math.abs(u.uWdPlane.value.w - 2.005) < 1e-9 && u.uWdPlane.value.y === 1, 'plane = normalised n, n.p + 5 mm');
    assert.ok(u.uWdCfg.value.y > 0 && u.uWdCfg.value.y < 0.6);
    if (spec.hasRim) assert.equal(u.uWdOval.value.w, 0, 'rimmed wheels never ovalise');
    else { assert.ok(Math.abs(u.uWdOval.value.w - 0.2) < 1e-9); assert.equal(u.uWdOval.value.y, 1); }
    updateWheelDeform(g, { active: true, px: 0, py: 0, pz: 0, nx: 0, ny: 1, nz: 0, oval: 5, ovalAxis: [0, 1, 0] });
    assert.ok(Math.abs(u.uWdOval.value.w) <= 0.45, 'oval is clamped');
    updateWheelDeform(g, null);
    assert.equal(u.uWdCfg.value.x, 0);
    assert.equal(u.uWdOval.value.w, 0);
    const maxD = g.userData.wheel.maxDeflection;
    assert.ok(Math.abs(maxD / spec.sectionHeight - (spec.solid ? 0.05 : MAX_DEFLECTION)) < 1e-6, 'max deflection');
    disposeWheel(g);
    assert.doesNotThrow(() => disposeWheel(g));
  }
});

// place the wheel upright (axle horizontal) with its lowest point `depth` below y = 0, deform against y = 0
function deformed(spec, depth, extra = {}) {
  const g = buildWheelMesh(spec);
  g.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  g.position.set(3, spec.outerRadius - depth, -7);
  g.updateMatrixWorld(true);
  updateWheelDeform(g, { active: true, px: 0, py: 0, pz: 0, nx: 0, ny: 1, nz: 0, ...extra });
  const u = g.userData.deform.uniforms, pts = [];
  for (const m of meshes(g)) {
    if (!isRubber(m)) continue;
    const p = m.geometry.attributes.position, d = m.geometry.attributes.aDef;
    for (let i = 0; i < p.count; i++) {
      const loc = [p.getX(i), p.getY(i), p.getZ(i)];
      const w = deformPoint(loc, m.matrixWorld, [d.getX(i), d.getY(i)], u);
      const rest = new THREE.Vector3(...loc).applyMatrix4(m.matrixWorld);
      pts.push({ w, rest, r: Math.hypot(loc[0], loc[2]), bulge: d.getY(i) });
    }
  }
  return { g, pts };
}

test('ground flattening: nothing below the ground, flat patch, sidewall bulge, bead untouched', () => {
  for (const [tyre, rim] of [['car', 'alloy'], ['car', 'none'], ['mtb', 'bikeSpoked'], ['tractorRear', 'tractorSteel'], ['motoDirt', 'none'], ['truck', 'truckSteel'], ['atv', 'steel'], ['earthmover', 'none']]) {
    const spec = buildWheelSpec(tyre, rim, 0);
    const depth = spec.sectionHeight * 0.15;
    const { pts } = deformed(spec, depth);
    let minY = Infinity, onPlane = 0, moved = 0, bulged = 0, beadMove = 0;
    for (const q of pts) {
      minY = Math.min(minY, q.w[1]);
      for (const v of q.w) assert.ok(Number.isFinite(v));
      if (Math.abs(q.w[1] - 0.005) < 2e-4) onPlane++;
      const dx = q.w[0] - q.rest.x, dy = q.w[1] - q.rest.y, dz = q.w[2] - q.rest.z;
      if (Math.hypot(dx, dy, dz) > 1e-5) moved++;
      if (Math.abs(dx) > depth * 0.1) { bulged++; assert.ok(Math.sign(dx) === Math.sign(q.w[0] - 3) || Math.abs(q.w[0] - 3) < 1e-3, 'bulge is outward'); }
      if (q.r <= spec.innerRadius + 1e-4) beadMove = Math.max(beadMove, Math.hypot(dx, dy, dz));
      if (q.rest.y > spec.outerRadius) assert.ok(Math.hypot(dx, dy, dz) < 1e-6, 'top half does not move');
    }
    const id = `${tyre}/${rim}`;
    assert.ok(minY > 0.005 - 3e-4, `${id}: lowest deformed vertex at ${minY}`);
    assert.ok(onPlane >= 8, `${id}: ${onPlane} vertices form the contact patch`);
    assert.ok(bulged > 10, `${id}: sidewall bulges (${bulged})`);
    assert.ok(moved < pts.length * 0.5, `${id}: deformation is local`);
    assert.ok(beadMove < 1e-6, `${id}: bead stays on the rim`);
  }
});

test('deflection is clamped: a rim strike clips instead of crushing the tyre; solid tyres barely give', () => {
  const spec = buildWheelSpec('car', 'steel', 1);
  const over = spec.sectionHeight * 0.6;
  const { pts } = deformed(spec, over);
  let minY = Infinity;
  for (const q of pts) minY = Math.min(minY, q.w[1]);
  const expectClip = over - spec.sectionHeight * MAX_DEFLECTION;
  assert.ok(Math.abs(minY + expectClip) < 0.012, `clips by the excess: ${minY} vs ${-expectClip}`);
  const solid = buildWheelSpec('forklift', 'steel', 1);
  const r = deformed(solid, solid.sectionHeight * 0.2);
  let m2 = Infinity;
  for (const q of r.pts) m2 = Math.min(m2, q.w[1]);
  assert.ok(m2 < -solid.sectionHeight * 0.1, 'solid tyre is allowed to clip');
});

test('airborne: no flattening; ovalisation squashes along the axis and stretches across it (bare tyres only)', () => {
  const spec = buildWheelSpec('tractorRear', 'none', 0), R = spec.outerRadius;
  const g = buildWheelMesh(spec);
  g.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  g.position.set(0, 50, 0);
  g.updateMatrixWorld(true);
  updateWheelDeform(g, { active: false, oval: 0.3, ovalAxis: { x: 0, y: 1, z: 0 } });
  const u = g.userData.deform.uniforms;
  let maxUp = 0, maxAcross = 0, maxAx = 0;
  for (const m of meshes(g)) {
    const p = m.geometry.attributes.position, d = m.geometry.attributes.aDef;
    for (let i = 0; i < p.count; i++) {
      const w = deformPoint([p.getX(i), p.getY(i), p.getZ(i)], m.matrixWorld, [d.getX(i), d.getY(i)], u);
      maxUp = Math.max(maxUp, Math.abs(w[1] - 50)); maxAcross = Math.max(maxAcross, Math.abs(w[2])); maxAx = Math.max(maxAx, Math.abs(w[0]));
    }
  }
  assert.ok(Math.abs(maxUp - R * 0.7) < R * 0.01, `squashed to ${maxUp / R}`);
  assert.ok(Math.abs(maxAcross - R * 1.3) < R * 0.01, `stretched to ${maxAcross / R}`);
  assert.ok(Math.abs(maxAx - spec.width / 2) < spec.width * 0.05, 'width unchanged');
  // with flattening too: a tyre stretched 8 % toward the ground is flattened where it would poke through
  const spec2 = buildWheelSpec('car', 'none', 1);
  const { pts } = deformed(spec2, 0.0, { oval: -0.08, ovalAxis: { x: 0, y: 1, z: 0 } });
  let minY = Infinity, low = 0;
  for (const q of pts) { minY = Math.min(minY, q.w[1]); if (q.w[1] < 0.008) low++; }
  assert.ok(spec2.outerRadius * 0.08 < spec2.sectionHeight * MAX_DEFLECTION, 'test stays under the deflection limit');
  assert.ok(minY > 0.003, `oval + plane keeps the tyre on the ground (${minY})`);
  assert.ok(low >= 8, 'and it still has a flat patch');
});

test('each working tyre gets its own tread look, and the look never changes the physics', () => {
  const layoutOf = (id, size, rim) => {
    const m = buildWheelMesh(buildWheelSpec(id, rim, size));
    const l = m.userData.wheel.treadLayout; disposeWheel(m); return l;
  };
  assert.equal(layoutOf('dumpTruck', 2, 'tractorSteel'), 'rock');
  assert.equal(layoutOf('earthmover', 0, 'tractorSteel'), 'rock');
  assert.equal(layoutOf('forklift', 1, 'steel'), 'rock');
  assert.equal(layoutOf('atv', 1, 'steel'), 'atv');
  assert.equal(layoutOf('tractorFront', 0, 'tractorSteel'), 'triRib');
  assert.equal(layoutOf('tractorRear', 0, 'tractorSteel'), 'chevron');
  assert.equal(layoutOf('aircraft', 2, 'aircraftAlloy'), 'ribs');
  assert.equal(layoutOf('truck', 0, 'truckSteel'), 'truckRib');
  assert.equal(layoutOf('wheelbarrow', 0, 'steel'), 'ribRound');
  assert.equal(layoutOf('dragSlick', 2, 'alloy'), 'slick');
  assert.equal(layoutOf('car', 0, 'alloy'), 'road');
  // the look is a separate field: grip and rolling resistance still go by the tyre's pattern
  for (const t of TYRES) for (let i = 0; i < t.sizes.length; i++) {
    const spec = buildWheelSpec(t.id, null, i);
    assert.equal(spec.visual.treadPattern, t.sizes[i].pattern || t.pattern, `${t.id} ${i}`);
  }
  // aircraft wheels are their own style; a solid tyre on a steel rim gets the bolted forklift disc, in its own paint
  assert.equal(buildWheelSpec('aircraft', 'aircraftAlloy', 0).visual.rimStyle, 'aircraft');
  assert.equal(buildWheelSpec('forklift', 'steel', 0).visual.rimColor, 0xd9a514);
  // (1.39: a forklift takes only its pressed-steel rim; a tractor rim asked for falls back to it)
  assert.equal(buildWheelSpec('forklift', 'tractorSteel', 0).rimId, 'steel');
});

test('1.39: every tyre is the same tyre at every size (one tread look, one pattern), so S / M / L / XL only scales it', () => {
  const layoutOf = (id, size, rim) => {
    const m = buildWheelMesh(buildWheelSpec(id, rim, size));
    const l = m.userData.wheel.treadLayout; disposeWheel(m); return l;
  };
  for (const t of TYRES) {
    const rim = t.preferredRim;
    const looks = t.sizes.map((_, i) => layoutOf(t.id, i, rim));
    assert.equal(new Set(looks).size, 1, `${t.id}: ${looks.join(', ')}`);
    const pats = t.sizes.map((_, i) => buildWheelSpec(t.id, rim, i).visual.treadPattern);
    assert.equal(new Set(pats).size, 1, `${t.id} pattern: ${pats.join(', ')}`);
    for (const sz of t.sizes) for (const k of ['pattern', 'tread', 'sidewallColor', 'rimColor']) assert.ok(!(k in sz), `${t.id} ${sz.code}: no per-size ${k}`);
  }
  // the ones the playtest found mixed
  assert.equal(layoutOf('atv', 0, 'steel'), 'atv');
  assert.equal(layoutOf('tractorFront', 2, 'tractorSteel'), 'triRib');
  assert.equal(layoutOf('dragSlick', 0, 'alloy'), 'slick');
  assert.equal(layoutOf('earthmover', 2, 'tractorSteel'), layoutOf('earthmover', 0, 'tractorSteel'));
  assert.equal(buildWheelSpec('car', 'alloy', 2).visual.sidewallColor, buildWheelSpec('car', 'alloy', 0).visual.sidewallColor);
});
