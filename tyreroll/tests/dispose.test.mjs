// Throwing a hill away disposes what it owns and nothing it borrows. (review, 2026-12-10: the plants' pictures come
// from the asset cache, shared by every load of the same file; changing area disposed them, and the next hill had to
// upload them again.)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { loadTexture, setImageLoader, fallbackTexture } from '../js/render/assets.js';
import { disposeTree } from '../js/render/dispose.js';

test('dispose: a picture from the asset cache (or a stand-in) is kept; the hill\'s own are disposed', async () => {
  setImageLoader(() => Promise.resolve(new THREE.Texture()));
  const cached = await loadTexture({ kind: 'albedo', url: 'textures/x.webp' });
  setImageLoader(null);
  const own = new THREE.Texture(), stand = fallbackTexture('albedo');
  const gone = new Set();
  for (const t of [cached, own, stand]) t.addEventListener('dispose', () => gone.add(t));
  const root = new THREE.Group();
  root.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ map: cached, alphaMap: own })));
  root.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ map: stand })));
  disposeTree(root);
  assert.ok(gone.has(own), 'its own picture');
  assert.ok(!gone.has(cached), 'the cached picture is kept');
  assert.ok(!gone.has(stand), 'the stand-in is kept');
});
