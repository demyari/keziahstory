// The glTF models (assets/models/, 2026-12-10): the manifest, the loader's Node stub, the five shed wheels scaled to the
// physics tyre, and the props fitted to the game's own boxes and colliders. The files are read with the test-only
// reader in tests/lib/glb.mjs and put in the same registry render/models.js fills in the browser.
// Run: node --test tests/models.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { readGlb } from './lib/glb.mjs';
import {
  cleanModelManifest, setModelParts, modelParts, clearModels, partsBox, fitBox, fitPoint, wheelScale, bakeWheel,
  lighterParts, isRubber, wheelMeasure,
} from '../js/render/modelKit.js';
import { preloadModels, modelManifest } from '../js/render/models.js';
import { buildWheelSpec, GARAGE_WHEEL_MODELS, wheelModelFor } from '../js/data/tyres.js';
import { SHED_TYRES } from '../js/game/progression.js';
import { lookItems, COSMETICS } from '../js/data/cosmetics.js';
import { buildWheelMesh, disposeWheel } from '../js/render/wheelMesh.js';

const here = (p) => new URL('../' + p, import.meta.url);
const RAW = JSON.parse(readFileSync(here('assets/models/manifest.json'), 'utf8'));
const MAN = cleanModelManifest(RAW);
const loadAll = () => { for (const [id, e] of [...Object.entries(MAN.props), ...Object.entries(MAN.wheels)]) setModelParts(id, readGlb(here(e.path)), e); };
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);

test('the manifest lists the ten models, every file is there, and it is range-checked', () => {
  assert.deepEqual(Object.keys(MAN.props).sort(), ['farm_ute', 'road_cone', 'sheep', 'torii_gate', 'woolshed']);
  assert.deepEqual(Object.keys(MAN.wheels).sort(), ['wheel_monster_mudder', 'wheel_racing_slick', 'wheel_tractor_lug', 'wheel_ute_radial', 'wheel_whitewall_cruiser']);
  for (const e of [...Object.values(MAN.props), ...Object.values(MAN.wheels)]) assert.ok(existsSync(here(e.path)), e.path);
  assert.deepEqual(cleanModelManifest(null), { props: {}, wheels: {} });
  const bad = cleanModelManifest({
    props: { up: { path: 'assets/models/../../x.glb' }, http: { path: 'https://example.com/x.glb' }, png: { path: 'assets/models/x.png' }, 'Bad Id': { path: 'assets/models/a.glb' }, ok: { path: 'assets/models/ok.glb' } },
    wheels: { huge: { path: 'assets/models/h.glb', outerRadius_m: 1e9, sectionWidth_m: 0.2 }, yaxle: { path: 'assets/models/y.glb', outerRadius_m: 0.3, sectionWidth_m: 0.2, axleAxis: 'Y' }, w: { path: 'assets/models/w.glb', outerRadius_m: 0.3, sectionWidth_m: 0.2 } },
  });
  assert.deepEqual(Object.keys(bad.props), ['ok']);
  assert.deepEqual(Object.keys(bad.wheels), ['w']);
});

test('under Node nothing is loaded (no window): every prop and wheel is built in code', async () => {
  clearModels();
  assert.deepEqual(await preloadModels(), { props: [], wheels: [], failed: [] });
  assert.deepEqual(await modelManifest(), { props: {}, wheels: {} });
  assert.equal(modelParts('sheep'), null);
  const spec = buildWheelSpec('car', 'alloy', 0);
  spec.model = { id: 'wheel_ute_radial' };
  const w = buildWheelMesh(spec);
  assert.notEqual(w.userData.wheel.treadLayout, 'model', 'not loaded: the built-in wheel');
  disposeWheel(w);
});

test('the reader gives each model standing on y = 0 (props) or round its axle (wheels), as the manifest says', () => {
  for (const [id, e] of Object.entries(MAN.props)) {
    const b = partsBox(readGlb(here(e.path)));
    close(b.min[1], RAW.props[id].bounds_m.min[1], 0.002, `${id} floor`);
    close(b.max[1], RAW.props[id].bounds_m.max[1], 0.002, `${id} top`);
  }
  for (const [id, e] of Object.entries(MAN.wheels)) {
    const b = partsBox(readGlb(here(e.path)));
    close((b.min[1] + b.max[1]) / 2, 0, 0.002, `${id} centred`);
    close(b.max[1], e.outerRadius, e.outerRadius * 0.025, `${id} radius (lug tops stand a little proud)`);
  }
});

test('the five shed tyres of the spec are the five wheel models, on their own rims', () => {
  const own = Object.fromEntries(SHED_TYRES.map((t) => [t.id, t]));
  assert.deepEqual(Object.values(GARAGE_WHEEL_MODELS).map((e) => e.model).sort(), Object.keys(MAN.wheels).sort());
  for (const [shedId, e] of Object.entries(GARAGE_WHEEL_MODELS)) {
    assert.ok(own[shedId], shedId);
    assert.equal(e.rim, own[shedId].rimId, `${shedId}: the model's rim is the tyre's own`);
    assert.equal(wheelModelFor(shedId, e.rim).id, e.model);
  }
  assert.equal(wheelModelFor('roadRadial', 'steel'), null, 'another rim: the built-in wheel, so the rim bought is seen');
  assert.equal(wheelModelFor('bmx', 'bikeSpoked'), null, 'not one of the five');
  assert.equal(wheelModelFor('constructor', 'alloy'), null);
  // looks: colours go on the model; moulded words need the built-in wheel (1.39: there is no tread slot to buy)
  const red = lookItems({ tread: 'tread.red', rim: 'rim.gold' });
  const m = wheelModelFor('roadRadial', 'alloy', red);
  assert.ok(m && Number.isFinite(m.tread), 'a rubber colour is carried');
  const wordsId = COSMETICS.find((x) => x.slot === 'words' && x.key !== 'stock').id;
  assert.equal(wheelModelFor('roadRadial', 'alloy', lookItems({ words: wordsId })), null);
  assert.ok(wheelModelFor('roadRadial', 'alloy', lookItems({ pattern: 'pattern.allterrain' })), 'an old save\'s tread is ignored');
  const ww = own.whitewall;
  assert.ok(wheelModelFor('whitewall', 'chrome', lookItems(ww.look), ww.look), 'the Whitewall\'s own look is the model\'s own');
});

test('wheel scale is the user\'s rule: width / sectionWidth on the axle, radius / outerRadius on Y and Z', () => {
  const meta = { outerRadius: 0.36, sectionWidth: 0.22 };
  assert.deepEqual(wheelScale(meta, 0.44, 0.72), [2, 2, 2]);
  assert.deepEqual(wheelScale(meta, 0.22, 0.18), [1, 0.5, 0.5]);
});

test('every wheel model, scaled to its shed tyre, matches the physics radius and width (axle on +Y)', () => {
  loadAll();
  for (const [shedId, e] of Object.entries(GARAGE_WHEEL_MODELS)) {
    const t = SHED_TYRES.find((x) => x.id === shedId);
    for (const size of [0, 1]) {
      const spec = buildWheelSpec(t.tyreId, t.rimId, size);
      if (!spec || !(spec.outerRadius > 0)) continue;
      const meta = MAN.wheels[e.model];
      const B = bakeWheel(modelParts(e.model), meta, spec.width, spec.outerRadius);
      // the user's rule with the rubber's own measure (the manifest's radius sits 1.5-1.8 % under the lug tops):
      // what is drawn is exactly the collider, lug tops on its radius and the rubber as wide as the tyre (review 1.32)
      const own = wheelMeasure(modelParts(e.model));
      close(own.outerRadius * wheelScale(own, spec.width, spec.outerRadius)[1], spec.outerRadius, 1e-9, `${shedId} ${size} radius`);
      close(B.outer, spec.outerRadius, spec.outerRadius * 1e-5, `${shedId} ${size} lug tops on the collider`);
      close(B.halfWidth * 2, spec.width, spec.width * 1e-5, `${shedId} ${size} rubber width`);
      // axle on +Y: the rubber is round in X-Z, thin in Y
      let maxY = 0, maxX = 0;
      for (let i = 0; i < B.rubber.pos.length; i += 3) { maxY = Math.max(maxY, Math.abs(B.rubber.pos[i + 1])); maxX = Math.max(maxX, Math.abs(B.rubber.pos[i])); }
      close(maxY, B.halfWidth, 1e-6, `${shedId} axle`);
      close(maxX, B.outer, B.outer * 0.02, `${shedId} round in X`);
      // the squash data: a column radius from bead to lug top for every rubber vertex, a bulge weight in -1..1
      const d = B.rubber.def;
      assert.equal(d.length, (B.rubber.pos.length / 3) * 2);
      for (let v = 0; v < d.length; v += 2) {
        assert.ok(d[v] >= B.bead - 1e-6 && d[v] <= B.outer + 1e-6, `${shedId} column radius`);
        assert.ok(Math.abs(d[v + 1]) <= 1 + 1e-6, `${shedId} bulge`);
      }
      assert.ok(B.rim.count > 0, `${shedId} has a rim`);
    }
  }
  clearModels();
});

test('a shed wheel built from its model: two draw calls, the rubber squashes, the rim is the model\'s', () => {
  loadAll();
  const spec = buildWheelSpec('tractorRear', 'tractorSteel', 0);
  spec.model = wheelModelFor('tractorLug', 'tractorSteel');
  const w = buildWheelMesh(spec);
  const info = w.userData.wheel;
  assert.equal(info.model, 'wheel_tractor_lug');
  assert.equal(info.drawCalls, 2);
  assert.equal(info.outerRadius, spec.outerRadius);
  const tread = w.children.find((c) => c.name === 'tread'), rim = w.children.find((c) => c.name === 'rim');
  assert.ok(tread.geometry.attributes.aDef, 'the squash shader has its data');
  assert.ok(tread.customDepthMaterial, 'its shadow squashes too');
  assert.ok(!rim.geometry.attributes.aDef, 'the rim never squashes');
  assert.equal(w.userData.deform.uniforms.uWdCfg.value.z, info.modelOuter, 'the squash meets the lug tops');
  // a look's rubber colour on the model
  spec.model = wheelModelFor('tractorLug', 'tractorSteel', lookItems({ tread: 'tread.red' }));
  const w2 = buildWheelMesh(spec);
  const c1 = w.children[0].geometry.attributes.color.array, c2 = w2.children[0].geometry.attributes.color.array;
  assert.notDeepEqual(Array.from(c1.slice(0, 30)), Array.from(c2.slice(0, 30)));
  disposeWheel(w); disposeWheel(w2);
  clearModels();
});

test('fitBox: quarter turns, per-axis fit, feet on the floor, a copied axis centred', () => {
  const ref = { min: [-1, 0, -2], max: [1, 3, 2] };
  const f = fitBox(ref, { min: [-4, 10, -1], max: [4, 16, 1] }, { turn: 1 });
  assert.deepEqual(fitPoint(f, 0, 0, 2).map((v) => +v.toFixed(6)), [4, 10, 0], 'the model\'s +Z goes to +X');
  assert.deepEqual(fitPoint(f, 1, 3, 0).map((v) => +v.toFixed(6)), [0, 16, -1]);
  const g = fitBox({ min: [-2, 0, -0.5], max: [2, 1, 0.5] }, { min: [-9, 0, -1], max: [9, 2, 1] }, { copy: { z: 'x' } });
  assert.equal(g.s[2], g.s[0]);
  assert.deepEqual(fitPoint(g, 0, 0, 0).map((v) => +v.toFixed(6)), [0, 0, 0], 'centred');
});

test('a lighter copy keeps the shape and the colours, with the triangles asked for', () => {
  const parts = readGlb(here('assets/models/sheep.glb'));
  const full = parts.reduce((n, p) => n + p.idx.length / 3, 0);
  const light = lighterParts(parts, 420);
  const n = light.reduce((k, p) => k + p.idx.length / 3, 0);
  assert.ok(n <= 420 && n > 250, `${full} -> ${n}`);
  const a = partsBox(parts), b = partsBox(light);
  for (let k = 0; k < 3; k++) { close(b.min[k], a.min[k], 0.08, 'min'); close(b.max[k], a.max[k], 0.08, 'max'); }
  assert.ok(light.some((p) => p.name === 'wool_cream') && light.some((p) => p.name === 'sheep_charcoal'), 'fleece and face both kept');
  assert.ok(isRubber({ name: 'rubber_tread' }) && isRubber({ name: 'whitewall' }) && !isRubber({ name: 'chrome_bright' }));
});

// ---- the world, with and without the models ----
const { Terrain } = await import('../js/world/terrain.js');
const { Props } = await import('../js/world/props.js');
const { UTE_BOX, UTE_MID_TRIS = 0, modelUte } = await import('../js/world/props/carModels.js');
const { stuffMesh, stuffGeo, STUFF_MODELS } = await import('../js/world/props/stuff.js');
const { STUFF } = await import('../js/world/props/stuffData.js');
const { MESHES, SHEEP_FAR_TRIS, SHEEP_NEAR_MAX, modelSheep } = await import('../js/world/props/animals.js');
const sheepGeoBuiltIn = () => { const keep = modelParts('sheep'); clearModels(); const g = MESHES.sheep(); loadAll(); void keep; return g; };
const { geoBox } = await import('../js/world/props/modelGeo.js');
const WOOL = await import('../js/world/props/scenery.js');

const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const meshTris = (P, re) => { let n = 0; P.mesh.traverse((o) => { if (o.isMesh && re.test(o.name) && o.geometry.attributes.position) n += triCount(o.geometry) * (o.isInstancedMesh ? o.count : 1); }); return n; };
const colliderKey = (c) => JSON.stringify([c.type, c.kind, c.name, +(c.x ?? c.cx ?? 0).toFixed(4), +(c.z ?? c.cz ?? 0).toFixed(4), c.hx, c.hy, c.hz, c.r, c.y0, c.y1, c.cy]);

for (const area of ['awhitu', 'kumano']) {
  test(`${area}: the models change what is drawn, not one collider (but the woolshed's, smaller, round its model)`, () => {
    clearModels();
    const A = new Props(new Terrain(undefined, { area }));
    loadAll();
    const B = new Props(new Terrain(undefined, { area }));
    clearModels();
    const ws = (c) => c.kind === 'woolshed';
    const a = A.colliders.filter((c) => !ws(c)).map(colliderKey), b = B.colliders.filter((c) => !ws(c)).map(colliderKey);
    assert.equal(b.length, a.length);
    assert.ok(a.every((k, i) => k === b[i]), 'the same colliders, in the same places');
    const wa = A.colliders.filter(ws), wb = B.colliders.filter(ws);
    assert.equal(wb.length, wa.length);
    for (let i = 0; i < wa.length; i++) {
      close(wb[i].cx, wa[i].cx, 1e-6, 'woolshed in its place'); close(wb[i].cz, wa[i].cz, 1e-6, 'woolshed in its place');
      assert.ok(wb[i].hx <= wa[i].hx && wb[i].hz <= wa[i].hz, 'inside the built-in woolshed\'s footprint');
    }
    assert.notEqual(meshTris(B, /^farmBuildings$/), meshTris(A, /^farmBuildings$/), 'the buildings are drawn from the models');
    if (area === 'awhitu') {
      // the herd: a lighter copy for all, the whole model for the few near the eye (none yet: no eye)
      const sheep = A.animals.list.filter((x) => x.kind === 'sheep').length;
      assert.ok(sheep > 20);
      assert.ok(meshTris(B, /^sheep$/) <= sheep * SHEEP_FAR_TRIS, 'the herd costs at most the lighter copy each');
      let near = null; B.mesh.traverse((o) => { if (o.name === 'sheepNear') near = o; });
      assert.ok(near && near.instanceMatrix.count === SHEEP_NEAR_MAX);
    }
  });
}

test('the woolshed: one even scale inside its old footprint, no ramp past the walls, a collider round all of it', () => {
  clearModels(); loadAll();
  const { woolshedFit } = WOOL;
  for (const [w, d] of [[24, 14], [30, 12], [18, 18]]) {
    const f = woolshedFit(w, d);
    close(f.fit.s[0], f.fit.s[1], 1e-9, 'even'); close(f.fit.s[2], f.fit.s[1], 1e-9, 'even');
    const b = f.box;   // what is drawn, fitted
    close(b.max[0], 3.79 * f.fit.s[0], 0.01, 'it ends at its end wall\'s eaves: no ramp past them');
    close(b.min[0], -b.max[0], 1e-6, 'centred');
    assert.ok(b.max[0] <= w / 2 + 1e-6 && -b.min[0] <= w / 2 + 1e-6 && b.max[2] <= d / 2 + 1e-6 && -b.min[2] <= d / 2 + 1e-6, `${w}x${d}: inside the footprint ${JSON.stringify(b)}`);
    for (const k of [0, 2]) assert.ok(f.half[k] >= Math.max(b.max[k], -b.min[k]) - 1e-6, 'the collider covers it');
    assert.ok(f.half[1] * 2 >= b.max[1] - 1e-6, 'and its height');
  }
  clearModels();
});

test('the sheep near the eye are drawn with the whole model, the rest with the lighter one, and they swap back', () => {
  clearModels(); loadAll();
  const T = new Terrain(undefined, { area: 'awhitu' });
  const P = new Props(T);
  clearModels();
  const sheep = P.animals.list.find((x) => x.kind === 'sheep' && x.mesh && x.mesh.name === 'sheep');
  let near = null; P.mesh.traverse((o) => { if (o.name === 'sheepNear') near = o; });
  const eye = { x: sheep.x + 5, y: sheep.cy + 2, z: sheep.z };
  P.eye = eye;
  P.animals._lod();
  assert.ok(near.count >= 1, 'it is near: in the whole-model mesh');
  const m = new (sheep.mesh.instanceMatrix.array.constructor)(16);
  const at = (mesh, i) => Array.from(mesh.instanceMatrix.array.slice(i * 16, i * 16 + 16));
  assert.deepEqual(at(sheep.mesh, sheep.inst).slice(0, 3), [0, 0, 0], 'and gone from the lighter one');
  // a restart or nightfall with no frame after it (paused, frozen): the near sheep is still drawn once, not twice
  P.animals.reset();
  assert.deepEqual(at(sheep.mesh, sheep.inst).slice(0, 3), [0, 0, 0], 'after reset: not back in the lighter one as well');
  eye.x += 5000; P.animals._lod();
  assert.equal(near.count, 0);
  assert.notDeepEqual(at(sheep.mesh, sheep.inst).slice(0, 3), [0, 0, 0], 'far again: back in the lighter one');
  void m;
});

test('the instanced props fit the built-in boxes: sheep, road cone, traffic ute (its four material groups)', () => {
  clearModels(); loadAll();
  const cone = stuffMesh('roadCone', STUFF.roadCone);
  assert.equal(STUFF_MODELS.roadCone, 'road_cone');
  const cb = geoBox(cone), ob = geoBox(stuffGeo(STUFF.roadCone));
  close(cb.min[1], 0, 1e-4, 'cone on the ground'); close(cb.max[1], ob.max[1], 1e-4, 'cone as tall as the built-in');
  close(cb.max[0] - cb.min[0], (cb.max[1] - cb.min[1]) * (0.4169 / 0.745), 0.003, 'in its own proportions');
  assert.ok(cone.userData.model, 'the cone is the model');
  // the sheep: hooves on the ground, as long as the built-in one, in its own proportions; the far copy as big
  const sheep = modelSheep(true), far = MESHES.sheep(), bi = geoBox(sheepGeoBuiltIn()), sb = geoBox(sheep), fb = geoBox(far);
  close(sb.min[1], 0, 1e-4, 'hooves on the ground');
  close(sb.max[0] - sb.min[0], bi.max[0] - bi.min[0], 1e-4, 'as long as the built-in sheep');
  const s = sheep.userData.model.fit.s;
  close(s[0], s[1], 1e-9, 'scaled evenly'); close(s[2], s[1], 1e-9, 'scaled evenly');
  assert.ok(far.userData.model.tris <= SHEEP_FAR_TRIS);
  close(fb.max[1], sb.max[1], 0.08, 'the far copy is as tall');
  const near = modelUte(0xf2f2ee, true), mid = modelUte(0xf2f2ee, false);
  const ub = geoBox(mid);
  for (let k = 0; k < 3; k++) { close(ub.min[k], UTE_BOX.min[k], 0.08, 'ute min'); close(ub.max[k], UTE_BOX.max[k], 0.08, 'ute max'); }
  const nb = geoBox(near);
  for (let k = 0; k < 3; k++) { close(nb.min[k], UTE_BOX.min[k], 1e-4, 'near ute min'); close(nb.max[k], UTE_BOX.max[k], 1e-4, 'near ute max'); }
  assert.ok(mid.userData.model.tris <= UTE_MID_TRIS && near.userData.model.tris > UTE_MID_TRIS * 2, `the middle distance is the lighter copy: ${mid.userData.model.tris}`);
  assert.deepEqual(near.groups.map((g) => g.materialIndex), [0, 1, 2, 3], 'details, paint, glass, lamps');
  // the front is +X: the headlights (lamps group) sit at the +X end
  const lamps = near.groups[3], P = near.attributes.position.array;
  let front = 0; for (let i = lamps.start; i < lamps.start + lamps.count; i++) if (P[i * 3] > 0) front++;
  assert.ok(front > 0 && front < lamps.count, 'headlights forward, tail lights behind');
  clearModels();
});

test('the other phone is told which shed tyre was thrown, so it draws the same model wheel (review 1.32)', async () => {
  const { cleanSel } = await import('../js/net/session.js');
  assert.equal(cleanSel({ tyreId: 'tractorRear', sizeIndex: 0, rimId: 'tractorSteel', shedId: 'tractorLug' }).shedId, 'tractorLug');
  assert.equal(cleanSel({ tyreId: 'car', sizeIndex: 0, shedId: 'nonsense' }).shedId, undefined, 'only a shed tyre that exists');
  assert.equal(cleanSel({ tyreId: 'car', sizeIndex: 0, shedId: { x: 1 } }).shedId, undefined);
  assert.equal(cleanSel({ tyreId: 'car', sizeIndex: 0, shedId: 'x'.repeat(5000) }).shedId, undefined);
});
