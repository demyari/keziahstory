// 1.39 playtest: the lead on a wheel was flat bricks, up to eight draw calls. Now curved, chamfered arcs that follow the
// rim, in one geometry and one draw call, wound outward, inside the tyre.
// Run: node --test tests/weights-mesh.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWheelSpec, TYRES, rimsFor } from '../js/data/tyres.js';
import { buildWheelMesh, disposeWheel, weightArcs, weightGeometry } from '../js/render/wheelMesh.js';

const leadOf = (g) => { const out = []; g.traverse((o) => { if (o.isMesh && o.name === 'weight') out.push(o); }); return out; };

test('every kind of lead is one mesh, one draw call, curved arcs (no boxes) in the dark satin lead colour', () => {
  const base = buildWheelMesh(buildWheelSpec('car', 'alloy', 1)).userData.wheel.drawCalls;
  for (const [kind, arcs, deg] of [['lopsided', 1, 70], ['wobble', 2, 55], ['balanced', 4, 45]]) {
    const spec = buildWheelSpec('car', 'alloy', 1, { weights: { kind, amount: 0.2 } });
    const g = buildWheelMesh(spec);
    const lead = leadOf(g);
    assert.equal(lead.length, 1, `${kind}: one mesh`);
    assert.equal(g.userData.wheel.drawCalls, base + 1, `${kind}: one more draw call`);
    assert.notEqual(lead[0].geometry.type, 'BoxGeometry');
    const A = weightArcs(spec, { rimW: spec.rimWidth });
    assert.equal(A.length, arcs, kind);
    for (const a of A) assert.ok(Math.abs(a.span * 180 / Math.PI - deg) < 1e-6, `${kind}: ${deg} degrees`);
    if (kind === 'wobble') assert.equal(A[0].face, -A[1].face, 'wobble: opposite faces');
    if (kind === 'balanced') assert.deepEqual(A.map((a) => a.face), [1, -1, 1, -1], 'balanced: alternating faces');
    // the points of an arc lie on a circle round the axle (Y): curved, not straight
    const p = lead[0].geometry.attributes.position;
    const rs = new Set(); for (let i = 0; i < p.count; i++) rs.add(Math.hypot(p.getX(i), p.getZ(i)).toFixed(3));
    const angles = []; for (let i = 0; i < p.count; i++) angles.push(Math.atan2(-p.getZ(i), p.getX(i)));
    assert.ok(rs.size < p.count / 4, `${kind}: the radii repeat along the arc (${rs.size} of ${p.count})`);
    assert.ok(Math.max(...angles) - Math.min(...angles) > (deg - 1) * Math.PI / 180, `${kind}: it sweeps round the rim`);
    const c = lead[0].geometry.attributes.color;
    assert.ok(c.getX(0) < 0.2 && c.getZ(0) > c.getX(0), 'dark grey-blue lead');
    assert.ok(lead[0].material.vertexColors);
    disposeWheel(g);
  }
  assert.equal(leadOf(buildWheelMesh(buildWheelSpec('car', 'alloy', 1, { weights: { kind: 'none', amount: 0.2 } }))).length, 0);
});

test('the lead is a closed, outward-wound solid: every triangle faces the way its normals point, and its volume is positive', () => {
  for (const kind of ['lopsided', 'wobble', 'balanced']) {
    const spec = buildWheelSpec('truck', 'truckSteel', 1, { weights: { kind, amount: 0.5 } });
    const g = weightGeometry(weightArcs(spec, { rimW: spec.rimWidth }));
    const p = g.attributes.position, n = g.attributes.normal, I = g.index.array;
    let vol = 0;
    for (let k = 0; k < I.length; k += 3) {
      const [a, b, c] = [I[k], I[k + 1], I[k + 2]];
      const ax = p.getX(a), ay = p.getY(a), az = p.getZ(a);
      const ux = p.getX(b) - ax, uy = p.getY(b) - ay, uz = p.getZ(b) - az, vx = p.getX(c) - ax, vy = p.getY(c) - ay, vz = p.getZ(c) - az;
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
      const nx = n.getX(a) + n.getX(b) + n.getX(c), ny = n.getY(a) + n.getY(b) + n.getY(c), nz = n.getZ(a) + n.getZ(b) + n.getZ(c);
      assert.ok(cx * nx + cy * ny + cz * nz >= 0, `${kind}: triangle ${k / 3} faces inward`);
      vol += (ax * (p.getY(b) * p.getZ(c) - p.getZ(b) * p.getY(c)) - ay * (p.getX(b) * p.getZ(c) - p.getZ(b) * p.getX(c)) + az * (p.getX(b) * p.getY(c) - p.getY(b) * p.getX(c))) / 6;
    }
    assert.ok(vol > 0, `${kind}: volume ${vol}`);
    for (let i = 0; i < n.count; i++) assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 1e-4, 'unit normals');
    for (const k of ['position', 'normal', 'color', 'uv']) assert.ok(g.attributes[k], k);
  }
});

test('the lead sits inside the wheel on every tyre, rim and amount: inside the tyre, against the barrel, never past the sidewall', () => {
  for (const t of TYRES) for (const rim of ['none', ...rimsFor(t.id).map((r) => r.id)]) {
    if (rim === 'none' && t.solid) continue;
    for (const amount of [0.05, 0.5]) for (const kind of ['lopsided', 'wobble', 'balanced']) {
      const spec = buildWheelSpec(t.id, rim, t.sizes.length - 1, { weights: { kind, amount } });
      const g = weightGeometry(weightArcs(spec, { rimW: spec.rimWidth }));
      const p = g.attributes.position;
      const tag = `${t.id}/${rim}/${kind}/${amount}`;
      for (let i = 0; i < p.count; i++) {
        const r = Math.hypot(p.getX(i), p.getZ(i));
        assert.ok(r < spec.outerRadius - 0.001, `${tag}: inside the tyre (${r.toFixed(3)} < ${spec.outerRadius.toFixed(3)})`);
        if (spec.hasRim) assert.ok(r <= spec.innerRadius * 0.96, `${tag}: against the inside of the barrel`);
        assert.ok(Math.abs(p.getY(i)) <= spec.width / 2, `${tag}: not out past the sidewall`);
        // (review 1.39) on a rim: inside the rim's own width, not only the tyre's
        if (spec.hasRim && spec.rimWidth > 0) assert.ok(Math.abs(p.getY(i)) <= spec.rimWidth / 2 * 1.01, `${tag}: inside the rim's width (${Math.abs(p.getY(i)).toFixed(4)} <= ${(spec.rimWidth / 2).toFixed(4)})`);
      }
    }
  }
});
