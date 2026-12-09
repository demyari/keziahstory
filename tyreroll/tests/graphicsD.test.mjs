// node --test tests/graphicsD.test.mjs
// Stage D of the graphics work (docs/ART-BIBLE.md): built houses (iron that is ridged and glints, weatherboards, framed
// windows that light up at night and go dark when the house falls), marks that lie on the hill, close cars that crumple
// and change detail with distance, debris of the right shape, reflections that only reflect.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { GeoBuilder, buildingMaterial, buildingGlow, mat } from '../js/world/props/util.js';
import { StaticBuilder } from '../js/world/props/scenery.js';
import { GroundMarks, MARK_LIFT, MARK_POINTS } from '../js/render/groundMarks.js';
import { shine } from '../js/render/envMap.js';
import { patchLog } from '../js/render/shaderPatch.js';
import { KINDS, kindOfColour } from '../js/world/props/debris.js';
import { crumple, nearCarGeo, NEAR_M, FAR_M } from '../js/world/props/carModels.js';

// (just enough of a page for the particle sprite and the flash overlay)
if (typeof document === 'undefined') {
  const el = () => ({ style: {}, width: 0, height: 0, offsetWidth: 0, appendChild() {}, classList: { add() {}, remove() {} },
    getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, fillStyle: null }) });
  globalThis.document = { createElement: el, body: el() };
}
const { Particles } = await import('../js/render/particles.js');
const { Mayhem } = await import('../js/game/mayhem.js');

const terrain = new Terrain();
const props = new Props(terrain);

// a curved hill: heights change their slope across a mark
const bowl = { heightAt: (x, z) => 0.04 * (x * x - z * z) + 0.3 * x };

test('a mark lies on the hill point by point, not as a flat disc standing out of a curved slope', () => {
  const m = new GroundMarks(bowl, 4);
  const i = m.add(3, -2, 4.5, 0x14110f, 0.7, 1.2);
  const P = m.mesh.geometry.attributes.position.array;
  for (let k = 0; k < MARK_POINTS; k++) {
    const o = (i * MARK_POINTS + k) * 3;
    assert.ok(Math.abs(P[o + 1] - (bowl.heightAt(P[o], P[o + 2]) + MARK_LIFT)) < 1e-4, `point ${k} off the ground`);
  }
  // as big as asked: the rim is r (or r times the stretch) from the middle
  const rim = Math.hypot(P[(i * MARK_POINTS + MARK_POINTS - 1) * 3] - 3, P[(i * MARK_POINTS + MARK_POINTS - 1) * 3 + 2] + 2);
  assert.ok(rim > 4.4 && rim < 5.5, 'rim ' + rim);
});

test('marks reuse the oldest slot when all are used, and clear() takes them all away', () => {
  const m = new GroundMarks(bowl, 3);
  assert.deepEqual([m.add(0, 0, 1, 1), m.add(1, 0, 1, 1), m.add(2, 0, 1, 1), m.add(3, 0, 1, 1)], [0, 1, 2, 0]);
  m.clear();
  assert.ok(m.mesh.geometry.attributes.position.array.every((v) => v === 0));
});

test('the game\'s splat (blood, paint, scorch) goes through the marks, on the hill the mark is on', () => {
  const scene = new THREE.Scene();
  const sfx = new Proxy({}, { get: () => () => {} });
  const mayhem = new Mayhem({ scene, terrain, props, particles: new Particles(scene, 50, 0.3), sfx, hud: { toast() {} }, rig: { addShake() {}, camera: { position: new THREE.Vector3() } } });
  assert.ok(mayhem.marks, 'mayhem.marks');
  const s = terrain.launchSites[0].position;
  mayhem.splat(s.x + 20, s.z + 30, 4, 0x14110f);
  const P = mayhem.marks.mesh.geometry.attributes.position.array;
  let worst = 0;
  for (let k = 0; k < MARK_POINTS; k++) worst = Math.max(worst, Math.abs(P[k * 3 + 1] - terrain.heightAt(P[k * 3], P[k * 3 + 2]) - MARK_LIFT));
  assert.ok(worst < 1e-3, 'furthest point off the hill: ' + worst);
  mayhem.end(false);
  assert.equal(mayhem.marks.used, false);
});

test('a builder carries shine and glow only once it is asked to, and from that point on', () => {
  const plain = new GeoBuilder();
  plain.add(new THREE.BoxGeometry(1, 1, 1), null, 0xffffff);
  assert.equal(plain.build().attributes.aFx, undefined, 'nothing asked: no extra attribute');
  const g = new GeoBuilder();
  g.add(new THREE.BoxGeometry(1, 1, 1), null, 0xffffff);              // 36 points, before
  g.fxSet(0.5, 1);
  g.tri([0, 0, 0], [1, 0, 0], [0, 1, 0], 0xffffff);                     // 3 points, shining and glowing
  g.fxSet(0, 0);
  g.quad([0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], 0xffffff);         // 6 points, plain again
  const fx = g.build().attributes.aFx.array;
  assert.equal(fx.length, (36 + 3 + 6) * 2);
  assert.ok(fx.slice(0, 72).every((v) => v === 0));
  assert.deepEqual([...fx.slice(72, 78)], [0.5, 1, 0.5, 1, 0.5, 1]);
  assert.ok(fx.slice(78).every((v) => v === 0));
});

test('a roof plane faces up whichever way round its corners are given, and has an underside facing down', () => {
  for (const flip of [false, true]) {
    const sb = new StaticBuilder(props.wrecks ? { ...props, wrecks: undefined } : props);
    const F = sb.frame(0, 0, 0, 0.3);
    const a = [-3, 2, 2], b = [3, 2, 2], c = [3, 4, 0], d = [-3, 4, 0];
    if (flip) sb.corrPlane(F, b, a, d, c, 0xa0a0a0, 0x909090); else sb.corrPlane(F, a, b, c, d, 0xa0a0a0, 0x909090);
    const P = sb.gb.pos, n = P.length / 9;
    let up = 0, down = 0;
    for (let t = 0; t < n; t++) {
      const o = t * 9, ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2];
      const ny = uz * vx - ux * vz;
      if (ny > 0) up++; else if (ny < 0) down++;
    }
    assert.equal(down, 2, `flip ${flip}: just the underside faces down (${down})`);
    assert.ok(up >= 2 * Math.round(6 / 0.32) * 2, `flip ${flip}: ridges facing up ${up}`);
  }
});

test('a window\'s glass shines; whether it is lit at night follows where it is, the same every time', () => {
  const draw = (x) => {
    const sb = new StaticBuilder({ ...props, wrecks: undefined });
    sb.window(sb.frame(x, 0, 7, 0), 0, 1.5, 1.2, 1.0);
    return sb.gb.fx.slice(0, 2 * 36);                       // the pane: the first box drawn
  };
  const a = draw(11.3), b = draw(11.3);
  assert.deepEqual(a, b);
  for (let i = 0; i < a.length; i += 2) assert.equal(a[i], 1, 'glass shines');
  // across many windows some are lit and some are dark
  let lit = 0;
  for (let k = 0; k < 40; k++) if (draw(k * 3.7)[1] > 0) lit++;
  assert.ok(lit > 8 && lit < 32, 'lit windows ' + lit + ' of 40');
});

test('the buildings are drawn with the building material, and their windows glow only at night', () => {
  const m = props.staticMesh;
  assert.ok(m.geometry.attributes.aFx, 'the farm\'s buildings carry shine and glow');
  assert.equal(m.material, buildingMaterial());
  const fx = m.geometry.attributes.aFx.array;
  let glow = 0; for (let i = 1; i < fx.length; i += 2) if (fx[i] > 0) glow++;
  assert.ok(glow > 0, 'some windows are lit');
  props.setNight(true); assert.equal(buildingGlow.value, 1);
  props.setNight(false); assert.equal(buildingGlow.value, 0);
});

test('the building material\'s shader changes all apply (shine from the drawing, glow at night)', () => {
  const failed = patchLog.failed.length;
  const sh = { vertexShader: THREE.ShaderLib.phong.vertexShader, fragmentShader: THREE.ShaderLib.phong.fragmentShader, uniforms: {} };
  buildingMaterial().onBeforeCompile(sh);
  assert.equal(patchLog.failed.length, failed);
  assert.match(sh.vertexShader, /vFx = aFx;/);
  assert.match(sh.fragmentShader, /specularStrength \*= vFx\.x;/);
  assert.match(sh.fragmentShader, /totalEmissiveRadiance \+= vec3\([^)]*\) \* \( vFx\.y \* uTyGlow \)/);
  assert.equal(sh.uniforms.uTyGlow, buildingGlow);
});

test('a fallen house\'s windows go dark, its heap throws glass, and standing it up again lights them as before', () => {
  const W = props.wrecks, g = props.staticMesh.geometry, FX = g.attributes.aFx.array;
  const w = W.list.find((q) => /farmhouse/i.test(q.name));
  assert.ok(w && w.fx, 'the farmhouse keeps its own shine and glow');
  assert.ok(w.colors.some((c) => kindOfColour(c) === KINDS.shard), 'its bits include glass');
  const lit = () => { let n = 0; for (let i = w.v0 * 2 + 1; i < w.v1 * 2; i += 2) if (FX[i] > 0) n++; return n; };
  const before = lit();
  assert.ok(before > 0);
  W.force(w.id, 1, 0); W.update(1 / 60);
  assert.equal(lit(), 0);
  W.reset();
  assert.equal(lit(), before);
  assert.deepEqual([...FX.slice(w.v0 * 2, w.v1 * 2)], [...w.fx]);
});

test('reflective materials take only reflections from the sky map, not its light from every side', () => {
  const m = shine(new THREE.MeshStandardMaterial());
  const failed = patchLog.failed.length;
  const sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  m.onBeforeCompile(sh);
  assert.equal(patchLog.failed.length, failed);
  assert.ok(!sh.fragmentShader.includes('#include <lights_fragment_maps>'));
  assert.ok(!sh.fragmentShader.includes('iblIrradiance += getIBLIrradiance( geometryNormal );'));
  assert.ok(sh.fragmentShader.includes('getIBLRadiance( geometryViewDir'), 'still reflects');
  assert.equal(m.customProgramCacheKey(), 'tyReflectOnly');
});

test('debris: a bit of glass is a shard, wood a plank, iron a sheet; a named kind wins', () => {
  assert.equal(kindOfColour(0xc4e2ea), KINDS.shard);
  assert.equal(kindOfColour(0x8a6a4a), KINDS.plank);
  assert.equal(kindOfColour(0x9aa0a4), KINDS.sheet);
  const D = props.debris;
  const i = D.next;
  D.spawn(1, 0, 10, 0, 0, 0, 0, 1, 0x8a6a4a, 0.2, 3, 'shard');
  assert.equal(D.kind[i], KINDS.shard.id);
  D.reset?.();
});

test('a crumple pushes in round the hit and nowhere else, leaves the model it came from alone, and is the same every time', () => {
  const g = nearCarGeo(0xc8281e), P0 = g.attributes.position.array.slice();
  const a = crumple(g, 2.0, 0.7, 0.9, 1.5, 0.5, 3), b = crumple(g, 2.0, 0.7, 0.9, 1.5, 0.5, 3);
  assert.deepEqual([...g.attributes.position.array], [...P0], 'the original is untouched');
  assert.deepEqual([...a.attributes.position.array], [...b.attributes.position.array]);
  const A = a.attributes.position.array;
  let moved = 0, farMoved = 0;
  for (let i = 0; i < A.length; i += 3) {
    const d = Math.hypot(P0[i] - 2.0, P0[i + 1] - 0.7, P0[i + 2] - 0.9), dm = Math.hypot(A[i] - P0[i], A[i + 1] - P0[i + 1], A[i + 2] - P0[i + 2]);
    if (d < 0.8 && dm > 0.05) moved++;
    if (d > 1.6 && P0[i + 1] < 1.2 && dm > 1e-6) farMoved++;
  }
  assert.ok(moved > 10, 'points near the hit pushed in: ' + moved);
  assert.equal(farMoved, 0, 'points well away from the hit (below the roof) not moved');
});

test('a road car shows its close model near the eye, the middle one further off, the far one a long way off, without flicker at the line', () => {
  const T = props.traffic, v = T.list.find((q) => q.kind === 'car');
  const eye = new THREE.Vector3();
  props.eye = eye;
  const at = (d) => { eye.set(v.x + d, v.y, v.z); T._lod(v); return v.lod; };
  assert.equal(at(10), 0);
  assert.equal(v.mesh.geometry, v.geos[0]);
  assert.ok(Array.isArray(v.mesh.material) && v.mesh.material.length === 4, 'paint, glass and lamps');
  assert.equal(at(NEAR_M + 2), 0, 'just past the line, still close (hysteresis)');
  assert.equal(at(NEAR_M + 6), 1);
  assert.equal(v.mesh.geometry, v.geos[1]);
  assert.ok(!Array.isArray(v.mesh.material));
  assert.equal(at(NEAR_M + 2), 1, 'coming back in: middle until it crosses the line');
  assert.equal(at(NEAR_M - 1), 0);
  assert.equal(at(NEAR_M + 6), 1);
  assert.equal(at(FAR_M + 5), 2);
  assert.equal(at(FAR_M - 5), 2, 'just inside the far line, still far');
  assert.equal(at(FAR_M - 15), 1);
  props.eye = null; T.reset();
});

test('the hill\'s shade reaches a close car\'s paint and glass as well as the middle model (1.27 review)', async () => {
  const { receiveHillShadows } = await import('../js/render/bakedShadow.js');
  const { carMaterials } = await import('../js/world/props/carModels.js');
  receiveHillShadows(props.mesh);                    // what main.js does once the world is baked
  const [, paint, glass] = carMaterials();
  assert.ok(paint.userData.tyBake && glass.userData.tyBake, 'paint and glass patched');
});
