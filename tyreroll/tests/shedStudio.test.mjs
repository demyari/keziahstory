// The Shed's workbench stands in a studio of its own, high in the sky (playtest bug, 2026-12-10: opened from the Toll
// Road, the camera swung into the road cutting and the screen was one big wall). It is far above every hill, the camera
// is placed in the studio's own frame, and while the Shed is open the world below is hidden as well.
// Run: node --test tests/shedStudio.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Workbench, STUDIO, studioHide, studioShow } from '../js/render/shellProps.js';
import { viewFov } from '../js/render/cameraRig.js';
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

// ---- Release Phase 3: an enclosed woolshed, and the wheel framed in the Shed's open preview window ----
test('Phase 3: the woolshed has its window, half-wall, rafters, shadow board, spare tyres and compressor, from shared materials', () => {
  const b = new Workbench();
  const named = (n) => { const out = []; b.mesh.traverse((o) => { if (o.name === n) out.push(o); }); return out; };
  for (const [n, min] of [['window', 1], ['sunPatch', 1], ['halfWall', 1], ['rafter', 8], ['shadowBoard', 1], ['spanner', 2], ['spareTyre', 2], ['compressor', 1], ['hose', 1]]) {
    assert.ok(named(n).length >= min, `${n}: ${named(n).length}`);
  }
  let tris = 0, meshes = 0;
  b.mesh.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    assert.ok(o.material.userData.shared, `${o.name || 'a mesh'}: a shared material`);
    const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
  });
  assert.ok(tris < 25000, `a modest set: ${tris} triangles in ${meshes} meshes`);
});

test('Phase 3: the camera frames the wheel in the preview window (left half on its side, the top upright), with nothing of the shed in the way', () => {
  const b = new Workbench();
  b.placeStudio();
  b.mesh.updateMatrixWorld(true);
  const solids = [];
  b.mesh.traverse((o) => { if (o.isMesh && !['sunPatch'].includes(o.name) && o.geometry.type !== 'CircleGeometry') solids.push(o); });
  const ray = new THREE.Raycaster();
  for (const R of [0.2, 0.35, 0.9, 1.6]) {
    b.R = R;
    b.hubLocal.set(0.2, Math.max(0.95, R + 0.12), -0.12 + Math.min(0.2, R * 0.1));        // (as mount() lifts it)
    for (const aspect of [0.46, 1, 2.2]) {
      const eye = new THREE.Vector3(), look = new THREE.Vector3();
      b.view(eye, look, aspect, 48);
      const cam = new THREE.PerspectiveCamera(48, aspect, 0.08, 100);
      cam.position.copy(eye); cam.lookAt(look); cam.updateMatrixWorld(true);
      const hub = b.hubLocal.clone(); b.mesh.localToWorld(hub);
      const ndc = (p) => p.clone().project(cam);
      const c = ndc(hub), top = ndc(hub.clone().add(new THREE.Vector3(0, R, 0))), bot = ndc(hub.clone().add(new THREE.Vector3(0, -R, 0)));
      const tag = `R ${R}, aspect ${aspect}`;
      if (aspect >= 1) {
        assert.ok(c.x < -0.2 && c.x > -0.8, `${tag}: the wheel in the left half (x ${c.x.toFixed(2)})`);
        const rx = Math.abs(ndc(hub.clone().add(new THREE.Vector3(R, 0, 0))).x - c.x);
        assert.ok(c.x + rx < 0.05, `${tag}: and wholly left of the panel`);
        assert.ok(top.y < 1 && bot.y > -1, `${tag}: top and bottom on screen`);
      } else {
        // (NDC y 1 is the top of the screen; the panel covers below 1 - 2 * 0.42)
        assert.ok(c.y > 0.25, `${tag}: the wheel in the top window (y ${c.y.toFixed(2)})`);
        assert.ok(top.y < 1.02, `${tag}: its top on screen (${top.y.toFixed(2)})`);
        if (R <= 0.9) assert.ok(bot.y > 1 - 2 * 0.42, `${tag}: clear of the panel (${bot.y.toFixed(2)})`);
      }
      // nothing of the shed between the camera and the wheel's centre, top or front edge
      for (const p of [hub, hub.clone().add(new THREE.Vector3(0, R * 0.95, 0)), hub.clone().add(new THREE.Vector3(R * 0.95, 0, 0))]) {
        const d = eye.distanceTo(p);
        ray.set(eye, p.clone().sub(eye).normalize()); ray.far = d - 0.05;
        const hits = ray.intersectObjects(solids, false).filter((h) => h.object !== b.axle && h.object !== b.post);
        assert.equal(hits.length, 0, `${tag}: the view of the wheel is blocked by ${hits.map((h) => h.object.name || h.object.geometry.type).join(', ')}`);
      }
    }
  }
});

// Portrait playtest (headless, 390x844, Release Phase 3): the wheel stood behind the spec sheet. The rig widens the fov
// on a tall screen (viewFov), and the framing was worked out for a plain 48 degrees. Here the camera is made as the
// game makes it: the fov the rig really uses is given to view(), and the camera uses that fov.
test('portrait: framed with the fov the rig really uses, the wheel sits between the name and the spec sheet', () => {
  const b = new Workbench();
  b.placeStudio(); b.mesh.updateMatrixWorld(true);
  // (the measured page, 390x844: the name and perk end 9 % down the screen, the spec sheet starts 31 % down)
  const nameEnd = 1 - 2 * 0.09, sheetTop = 1 - 2 * 0.31;
  for (const R of [0.2, 0.35, 0.9]) {
    b.R = R;
    b.hubLocal.set(0.2, Math.max(0.95, R + 0.12), -0.12 + Math.min(0.2, R * 0.1));
    for (const aspect of [0.42, 0.46, 0.5, 0.56]) {
      const fov = viewFov(48, aspect);
      const eye = new THREE.Vector3(), look = new THREE.Vector3();
      b.view(eye, look, aspect, fov);
      const cam = new THREE.PerspectiveCamera(fov, aspect, 0.08, 100);
      cam.position.copy(eye); cam.lookAt(look); cam.updateMatrixWorld(true);
      const hub = b.hubLocal.clone(); b.mesh.localToWorld(hub);
      const top = hub.clone().add(new THREE.Vector3(0, R, 0)).project(cam).y;
      const bot = hub.clone().add(new THREE.Vector3(0, -R, 0)).project(cam).y;
      const tag = `R ${R}, aspect ${aspect}, fov ${fov.toFixed(1)}`;
      assert.ok(top < nameEnd + 0.02, `${tag}: the wheel's top below the name (${top.toFixed(2)})`);
      assert.ok(bot > sheetTop, `${tag}: the wheel's bottom above the spec sheet (${bot.toFixed(2)} > ${sheetTop.toFixed(2)})`);
      assert.ok(top - bot > 0.22, `${tag}: and big enough to see (${(top - bot).toFixed(2)} of 2)`);
    }
  }
});
