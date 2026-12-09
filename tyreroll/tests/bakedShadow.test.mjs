// Baked shadows (js/render/bakedShadow.js): the tiles, the rule that joins baked and live shadows, the shader patch, and
// which tiles are baked again. The bake itself needs a GPU: tools/capture.cjs and __tyre.baked.peek() check that.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { tileRect, tileAt, bakedVis, receiveBaked, bakedUniforms, BakedShadow, TILES, HALF } from '../js/render/bakedShadow.js';

test('tiles cover the square once, and a point finds its own tile', () => {
  let area = 0;
  for (let k = 0; k < TILES * TILES; k++) {
    const [x0, z0, x1, z1] = tileRect(k);
    area += (x1 - x0) * (z1 - z0);
    assert.equal(tileAt((x0 + x1) / 2, (z0 + z1) / 2), k);
    assert.equal(tileAt(x0 + 0.01, z0 + 0.01), k);
  }
  assert.equal(area, (2 * HALF) ** 2);
  assert.equal(tileAt(HALF, HALF), TILES * TILES - 1);        // (the far edge belongs to the last tile)
  assert.equal(tileAt(-HALF, -HALF), 0);
  assert.equal(tileAt(HALF + 1, 0), -1);
  assert.equal(tileAt(0, NaN), -1);
});

test('baked and live shadows: hills always count; standing things come from the bake unless the live box draws them', () => {
  // outside the live box (or the live map draws only what moves): everything multiplies
  assert.equal(bakedVis(0.5, 0.4, 1, -0.1, true), 0.5 * 0.4);
  assert.equal(bakedVis(1, 0.4, 0.5, 0.3, false), 0.4 * 0.5);
  // well inside a live box that draws the standing things: the live shadow alone, times the hills
  assert.equal(bakedVis(0.5, 0.0, 0.7, 0.3, true), 0.5 * 0.7);
  // a smashed shed's baked shadow is gone at once there (the live map no longer has it)
  assert.equal(bakedVis(1, 0, 1, 0.4, true), 1);
  // the hand-over is gradual, never darker than both
  let prev = -1;
  for (let e = 0; e <= 0.12; e += 0.01) {
    const v = bakedVis(1, 0.2, 1, e, true);
    assert.ok(v >= prev - 1e-12 && v >= 0.2 - 1e-12 && v <= 1 + 1e-12);
    prev = v;
  }
});

test('a lit material takes the baked shadows (and a shader without the lights is left alone)', () => {
  const sh = { vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader, uniforms: {} };
  assert.equal(receiveBaked(sh, 'test lambert'), true);
  assert.match(sh.vertexShader, /vTyBake = \( modelMatrix \* tyW \)\.xyz;/);
  assert.match(sh.fragmentShader, /directLight\.color \*= tyBakeVis\(/);
  assert.ok(!sh.fragmentShader.includes('#include <lights_fragment_begin>'));
  for (const k of ['uBakeHill', 'uBakeObj', 'uBakeOn']) assert.equal(sh.uniforms[k], bakedUniforms[k]);
  // off until a bake: the rule passes the live shadow through
  assert.equal(bakedUniforms.uBakeOn.value.x, 0);

  const err = console.error; console.error = () => {};
  try {
    const plain = { vertexShader: 'void main() {}', fragmentShader: 'void main() {}', uniforms: {} };
    assert.equal(receiveBaked(plain, 'test plain'), false);
    assert.equal(plain.vertexShader, 'void main() {}');
    assert.equal(plain.fragmentShader, 'void main() {}');
    assert.deepEqual(Object.keys(plain.uniforms), []);
  } finally { console.error = err; }
});

test('what broke is baked again, and a reset bakes it back', () => {
  const b = new BakedShadow({}, { objSize: 64, depthSize: 64 });
  try {
    assert.equal(b.pending, 0);
    const k = tileAt(10, 10);
    b.markAt(10, 10);
    assert.ok(b.dirty.has(k));
    b.dirty.clear();                         // (as if baked, broken)
    b.afterReset();                          // the hill is reset: what was broken stands again
    assert.ok(b.dirty.has(k));
    b.dirty.clear(); b.afterReset();
    assert.equal(b.pending, 0);              // (and only once)
    // near a tile's edge the next tile goes too (a shadow falls across the line)
    const [x0] = tileRect(k);
    b.markAt(x0 + 5, 10);
    assert.ok(b.dirty.has(k) && b.dirty.has(tileAt(x0 - 5, 10)));
    b.markAt(5000, 0);                       // (off the square: nothing)
    b.markAll();
    assert.equal(b.pending, TILES * TILES);
  } finally { b.dispose(); }
  assert.equal(bakedUniforms.uBakeOn.value.x, 0);
});

test('only solid, always-drawn things throw a baked shadow', () => {
  const b = new BakedShadow({}, { objSize: 64, depthSize: 64 });
  try {
    const g = new THREE.Group(), box = new THREE.BoxGeometry();
    const solid = new THREE.Mesh(box, new THREE.MeshLambertMaterial());
    const glass = new THREE.Mesh(box, new THREE.MeshLambertMaterial({ transparent: true }));
    const roam = new THREE.Mesh(box, new THREE.MeshLambertMaterial()); roam.userData.roam = true;
    const noShadow = new THREE.Mesh(box, new THREE.MeshLambertMaterial()); noShadow.userData.shadow = false;
    g.add(solid, glass, roam, noShadow);
    assert.equal(b.setCasters([g, null]), 1);
    assert.ok(solid.layers.isEnabled(3) && solid.layers.isEnabled(0));
    assert.ok(!glass.layers.isEnabled(3) && !roam.layers.isEnabled(3));
    assert.equal(b.setCasters([]), 0);       // (a new list takes the old ones off)
    assert.ok(!solid.layers.isEnabled(3));
  } finally { b.dispose(); }
});

test('things standing up take the hills\' shadows only, once per material, keeping their own shader changes', async () => {
  const { receiveHillShadows } = await import('../js/render/bakedShadow.js');
  const own = new THREE.MeshLambertMaterial();
  let ownRan = 0;
  own.onBeforeCompile = () => { ownRan++; };
  own.customProgramCacheKey = () => 'mine';
  const plain = new THREE.MeshLambertMaterial(), basic = new THREE.MeshBasicMaterial();
  const g = new THREE.Group(), box = new THREE.BoxGeometry();
  g.add(new THREE.Mesh(box, own), new THREE.Mesh(box, plain), new THREE.Mesh(box, plain), new THREE.Mesh(box, basic));
  assert.equal(receiveHillShadows(g), 2);
  assert.equal(receiveHillShadows(g), 0);                    // (shared, and already done)
  assert.equal(own.customProgramCacheKey(), 'mine|tyBakeHill');
  assert.notEqual(plain.customProgramCacheKey(), own.customProgramCacheKey());
  const sh = { vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader, uniforms: {} };
  own.onBeforeCompile(sh, null);
  assert.equal(ownRan, 1);
  assert.match(sh.fragmentShader, /^#define TY_BAKE_HILL_ONLY/);
  assert.match(sh.fragmentShader, /tyBakeVis\(/);
});
