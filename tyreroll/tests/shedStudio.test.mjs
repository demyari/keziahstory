// The Shed's workbench stands in a studio of its own, high in the sky (playtest bug, 2026-12-10: opened from the Toll
// Road, the camera swung into the road cutting and the screen was one big wall). It is far above every hill, the camera
// is placed in the studio's own frame, and while the Shed is open the world below is hidden as well.
// Run: node --test tests/shedStudio.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Workbench, STUDIO, studioHide, studioShow } from '../js/render/shellProps.js';
import { Terrain } from '../js/world/terrain.js';
import { AREAS } from '../js/world/areas.js';
import * as THREE from '../vendor/three.module.min.js';

test('the studio is at (0, 600, 0), above every hill of every area, and the camera sees the wheel from inside it', () => {
  assert.deepEqual([STUDIO.x, STUDIO.y, STUDIO.z], [0, 600, 0]);
  const b = new Workbench();
  // a pad on a cliff, as the Toll Road's is: the studio does not care where the pad is
  b.place({ position: { x: 200, y: 80, z: 860 }, heading: 1.2 }, { heightAt: () => 80 }, 9, 2.5);
  b.placeStudio();
  assert.deepEqual(b.mesh.position.toArray(), [0, 600, 0]);
  assert.equal(b.mesh.rotation.y, 0);
  for (const R of [0.2, 0.35, 0.9, 1.6]) {
    b.R = R;
    for (const aspect of [0.46, 1, 2.2]) {
      const eye = new THREE.Vector3(), look = new THREE.Vector3();
      b.view(eye, look, aspect);
      assert.ok(eye.y > 590 && look.y > 590, `R ${R}: eye and look in the studio`);
      assert.ok(eye.distanceTo(look) > R * 1.5 && eye.distanceTo(look) < 12, 'close enough to see the wheel');
      // nothing of the workbench stands between the eye and the wheel: the walls are behind and to the left of it
      assert.ok(eye.z > b.hubLocal.z, 'in front of the wheel');
    }
  }
  assert.ok(b.near > 0 && b.near <= 0.08, 'a near plane that does not cut the wheel');
  for (const id of AREAS.map((a) => a.id)) {
    const t = new Terrain(undefined, { area: id });
    let top = -Infinity;
    for (let x = -1400; x <= 1400; x += 40) for (let z = -1400; z <= 1400; z += 40) top = Math.max(top, t.heightAt(x, z));
    assert.ok(top < STUDIO.y - 40, `${id}: its highest ground (${top.toFixed(0)} m) is well under the studio`);
  }
});

test('while the Shed is open everything of the world is hidden but the sky, its lights and the studio, and comes back as it was', () => {
  const scene = new THREE.Scene();
  const keep = new THREE.Group(); keep.name = 'workbench';
  const sun = new THREE.DirectionalLight(); const sky = new THREE.Mesh(); sky.name = 'sky';
  const terrain = new THREE.Group(), props = new THREE.Group(), wheel = new THREE.Group(), off = new THREE.Group();
  off.visible = false;
  scene.add(keep, sun, sun.target, sky, terrain, props, wheel, off);
  const hidden = studioHide(scene, [keep, sky]);
  assert.equal(terrain.visible, false); assert.equal(props.visible, false); assert.equal(wheel.visible, false);
  assert.equal(keep.visible, true); assert.equal(sun.visible, true); assert.equal(sky.visible, true);
  assert.equal(hidden.length, 3, 'only what was showing');
  assert.equal(studioHide(scene, [keep, sky]).length, 0, 'twice: nothing more');
  studioShow(hidden);
  assert.equal(terrain.visible, true); assert.equal(props.visible, true); assert.equal(wheel.visible, true);
  assert.equal(off.visible, false, 'what was hidden before stays hidden');
});
