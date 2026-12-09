// Contact shade (js/render/contactShade.js): the patches under things that move.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { ContactShade, patchSize } from '../js/render/contactShade.js';

test('a thing up in the air throws a bigger, fainter patch, and none from 6 m up', () => {
  const g = patchSize(0), up = patchSize(2), high = patchSize(6), under = patchSize(-0.3);
  assert.equal(g.k, 1); assert.equal(g.alpha, 1);
  assert.ok(up.k > 1 && up.alpha < g.alpha && up.alpha > 0);
  assert.equal(high.alpha, 0);
  assert.deepEqual(under, g);                                 // (a little into the ground counts as on it)
  let prev = 2;
  for (let a = 0; a <= 6; a += 0.25) { const p = patchSize(a); assert.ok(p.alpha <= prev); prev = p.alpha; }
});

test('patches are written into one instanced mesh, at most max, and gone ones are not drawn', () => {
  const scene = new THREE.Scene();
  const c = new ContactShade(scene, null, 3);
  assert.equal(scene.getObjectByName('contactShade'), c.mesh);
  c.begin();
  assert.equal(c.add(1, 2, 3, 0, 1, 0, 1, 0.5, 0, 0), true);
  assert.equal(c.add(4, 5, 6, 0, 1, 0, 1, 0.5, 1, 9), false);   // (too high up: nothing)
  c.add(7, 8, 9, 0.2, 0.9, 0.1, 2, 1, 0, 0.5);
  c.add(0, 0, 0, 0, 1, 0, 1, 1, 0, 0);
  assert.equal(c.add(0, 0, 0, 0, 1, 0, 1, 1, 0, 0), false);     // (full)
  c.end();
  assert.equal(c.mesh.count, 3);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  c.mesh.getMatrixAt(0, m); m.decompose(p, q, s);
  assert.ok(Math.abs(p.x - 1) < 1e-6 && p.y > 2 && p.y < 2.1 && Math.abs(p.z - 3) < 1e-6);
  assert.ok(Math.abs(s.x - 1) < 1e-6 && Math.abs(s.z - 0.5) < 1e-6);
  const col = new THREE.Color(); c.mesh.getColorAt(1, col);
  assert.ok(col.r > 0 && col.r < c.strength);                   // (half a metre up: fainter)
  c.begin(); c.end();
  assert.equal(c.mesh.count, 0);
  c.dispose();
});
