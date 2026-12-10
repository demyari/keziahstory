// Clean-Slate M3: the small scenery is 3D models (render/scenery3d.js), not painted cards that face the camera.
// Run: node --test tests/scenery3d.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { Terrain } from '../js/world/terrain.js';
import { placeScenery, sceneryModel, SCENERY_KINDS, SCENERY_SETS, STRIDE, bakeAO } from '../js/render/scenery3d.js';

test('the 2D cut-out cards are gone', () => {
  assert.equal(existsSync(new URL('../js/render/cutouts.js', import.meta.url)), false);
});

test('every kind is a small 3D model: 1 m tall, feet on the ground, with depth, a few hundred triangles at most', () => {
  for (const id of SCENERY_KINDS) {
    const g = sceneryModel(id);
    g.computeBoundingBox();
    const b = g.boundingBox, tris = g.attributes.position.count / 3;
    assert.ok(Math.abs(b.max.y - 1) < 1e-3, `${id} is 1 m tall (${b.max.y})`);
    assert.ok(b.min.y > -0.05, `${id} stands on the ground (${b.min.y})`);
    assert.ok(b.max.x - b.min.x > 0.05 && b.max.z - b.min.z > 0.02, `${id} has depth both ways: not a card`);
    assert.ok(tris >= 12 && tris <= 300, `${id}: ${tris} triangles`);
    assert.ok(g.attributes.color && g.attributes.normal, `${id} has colours and normals`);
    assert.equal(sceneryModel(id), g, 'built once and shared');
  }
  for (const set of Object.values(SCENERY_SETS)) for (const k of set) assert.ok(SCENERY_KINDS.includes(k.id), `${k.id} has a model`);
});

test('ambient occlusion is baked: the foot of a model is darker than its top', () => {
  const g = sceneryModel('punga'), p = g.attributes.position, c = g.attributes.color;
  let low = 0, nl = 0, high = 0, nh = 0;   // (low: the punga's foot exists; high: the baked white cone's foot)
  for (let i = 0; i < p.count; i++) {
    const v = c.getX(i) + c.getY(i) + c.getZ(i);
    if (p.getY(i) < 0.08) { low += v; nl++; }
  }
  // white baked: the foot comes out about half as bright
  const probe = sceneryModel('roadCone').clone();
  probe.setAttribute('color', probe.attributes.color.clone());
  for (let i = 0; i < probe.attributes.color.count; i++) probe.attributes.color.setXYZ(i, 1, 1, 1);
  bakeAO(probe, 0.5);
  const pp = probe.attributes.position, pc = probe.attributes.color;
  for (let i = 0; i < pp.count; i++) { if (pp.getY(i) < 0.05) { high += pc.getX(i); nh++; } }
  assert.ok(nl > 0 && nh > 0);
  assert.ok(high / nh < 0.62, `white at the foot bakes to ${(high / nh).toFixed(2)}`);
});

test('placement is seeded, five numbers an item, roadside things face the road', () => {
  const T = new Terrain(undefined, { area: 'kumano', triangleBudget: 20000 });
  const a = placeScenery(T, 'kumano', 7), b = placeScenery(T, 'kumano', 7);
  assert.deepEqual(a, b, 'the same seed, the same places');
  const torii = a.find((k) => k.id === 'torii');
  assert.ok(torii.items.length >= STRIDE && torii.items.length % STRIDE === 0);
  const roads = T.features.filter((f) => f.type === 'road' && f.points && f.points.length > 1);
  for (let o = 0; o < torii.items.length; o += STRIDE) {
    const [x, , z, h, yaw] = torii.items.slice(o, o + STRIDE);
    assert.ok(h >= 5.5 && h <= 7, 'a torii is 5.5 to 7 m');
    // its front (+Z turned by yaw) points at the nearest bit of road
    let best = Infinity, bx = 0, bz = 0;
    for (const r of roads) for (const p of r.points) { const d = Math.hypot(p.x - x, p.z - z); if (d < best) { best = d; bx = p.x; bz = p.z; } }
    const fx = Math.sin(yaw), fz = Math.cos(yaw), tx = bx - x, tz = bz - z, L = Math.hypot(tx, tz) || 1;
    assert.ok((fx * tx + fz * tz) / L > 0.3, `torii ${o / STRIDE} faces the road`);
  }
});
