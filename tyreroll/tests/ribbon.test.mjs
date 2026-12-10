// Clean-Slate M3: the aim path drawn as 3D chevrons (render/chevronRibbon.js) from game/predict.js's points.
// Run: node --test tests/ribbon.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { ChevronRibbon, chevronGeometry, chevronFade, chevronGap, RIBBON } from '../js/render/chevronRibbon.js';

const flat = { heightAt: () => 10 };
const line = (len, dir = [0, -1]) => Array.from({ length: Math.floor(len / 2.2) + 1 }, (_, i) => ({ x: dir[0] * i * 2.2, z: dir[1] * i * 2.2, s: i * 2.2, air: false }));

test('a chevron is a solid V that points along +Z: thickness, bevels, its tip the furthest forward', () => {
  const g = chevronGeometry();
  g.computeBoundingBox();
  const b = g.boundingBox;
  assert.ok(b.max.z > 0.24 && b.min.z < -0.24, 'half a metre deep along z');
  assert.ok(b.max.x - b.min.x > 0.99, 'a metre across');
  assert.ok(b.max.y - b.min.y > 0.02, 'it has thickness: not a decal');
  const p = g.attributes.position;
  let tipX = 0, tipZ = -1;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) > tipZ) { tipZ = p.getZ(i); tipX = p.getX(i); }
  assert.ok(Math.abs(tipX) < 0.05, 'the point is in the middle, at the front');
});

test('the chevrons stand 12 cm off the ground, along the path, pointing down it', () => {
  const scene = new THREE.Scene(), r = new ChevronRibbon(scene, flat);
  r.update(0.016, line(120), { visible: true });
  assert.ok(r.shown > 20, `${r.shown} chevrons over 120 m`);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), f = new THREE.Vector3();
  for (let i = 0; i < r.shown; i++) {
    r.mesh.getMatrixAt(i, m); m.decompose(p, q, s);
    assert.ok(Math.abs(p.y - (10 + RIBBON.lift)) < 1e-4, '12 cm up');
    assert.ok(Math.abs(p.x) < 1e-6 && p.z <= 0, 'on the line');
    f.set(0, 0, 1).applyQuaternion(q);
    assert.ok(f.z < -0.99, 'pointing the way the path goes (-z here)');
  }
  r.dispose();
});

test('on a ramp deck the terrain does not know, the chevrons ride on it, under the tyre', () => {
  const scene = new THREE.Scene(), r = new ChevronRibbon(scene, flat);
  const pts = line(40).map((p) => ({ ...p, y: 10 + 0.35 + (p.s < 12 ? 1.5 : 0) }));   // a 1.5 m deck for the first 12 m
  r.update(0.016, pts, { visible: true, radius: 0.35 });
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  r.mesh.getMatrixAt(1, m); p.setFromMatrixPosition(m);
  assert.ok(Math.abs(p.y - (11.5 + RIBBON.lift)) < 1e-3, `on the deck: ${p.y}`);
  r.mesh.getMatrixAt(r.shown - 1, m); p.setFromMatrixPosition(m);
  assert.ok(Math.abs(p.y - (10 + RIBBON.lift)) < 1e-3, 'back on the ground after it');
  r.dispose();
});

test('they march away from you, fade with distance and go when the aim is over', () => {
  const scene = new THREE.Scene(), r = new ChevronRibbon(scene, flat), pts = line(300);
  r.update(0.016, pts, { visible: true });
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  r.mesh.getMatrixAt(0, m); p.setFromMatrixPosition(m); const z0 = p.z;
  r.update(0.1, pts, { visible: true });
  r.mesh.getMatrixAt(0, m); p.setFromMatrixPosition(m);
  assert.ok(p.z < z0, 'the first chevron moved down the path');
  assert.ok(chevronFade(20) > chevronFade(200) && chevronFade(200) > chevronFade(400) - 1e-9, 'fainter further off');
  assert.ok(chevronFade(0.5) < chevronFade(10), 'and fades in at your feet');
  assert.ok(chevronFade(20, true) < chevronFade(20), 'fainter where the tyre is in the air');
  assert.ok(chevronGap(200) > chevronGap(0), 'spaced wider far off');
  r.update(0.016, pts, { visible: false });
  assert.equal(r.mesh.visible, false);
  assert.equal(r.mesh.count, 0);
  r.dispose();
});

test('locked on a spot, the ribbon pulses amber', () => {
  const scene = new THREE.Scene(), r = new ChevronRibbon(scene, flat), pts = line(60);
  r.update(0.016, pts, { visible: true });
  assert.equal(r.material.color.getHex(), RIBBON.warm);
  const seen = new Set();
  for (let i = 0; i < 30; i++) { r.update(0.03, pts, { visible: true, lock: true }); seen.add(r.material.color.r.toFixed(2)); }
  const c = r.material.color;
  assert.ok(c.r > c.b * 3 && c.g > c.b, 'amber');
  assert.ok(seen.size > 4, 'its brightness beats');
  r.dispose();
});

test('the predictor itself is untouched: its band still exists, only not drawn', async () => {
  const { readFileSync } = await import('node:fs');
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(main, /aimPath\.band\.material\.visible = false/);
  assert.match(main, /new ChevronRibbon\(scene, terrain\)/);
});
