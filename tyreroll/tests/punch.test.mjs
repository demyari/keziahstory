// Camera anticipation: the view dips when the tyre lands hard and kicks wider on the throw, then springs back. It turns
// and widens the view only (never moves the camera or touches the tyre), the same at any frame rate, and the motion
// setting turns it off.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { Spring } from '../js/render/punch.js';
import { CameraRig, PUNCH } from '../js/render/cameraRig.js';

const run = (s, seconds, dt) => { const out = []; for (let t = 0; t < seconds - 1e-9; t += dt) { s.update(dt); out.push(s.x); } return out; };

test('a spring kicked springs back to rest, a little past it and back, the same at 30, 60 and 144 frames a second', () => {
  // (half a second in 15, 30 and 72 frames)
  const at = (n) => { const s = new Spring(17, 0.5, 1); s.kick(1); for (let i = 0; i < n; i++) s.update(0.5 / n); return s.x; };
  const a = at(15), b = at(30), c = at(72);
  assert.ok(Math.abs(a - b) < 1e-9 && Math.abs(b - c) < 1e-9, `${a} ${b} ${c}`);
  const s = new Spring(17, 0.5, 1); s.kick(1);
  const xs = run(s, 1.5, 1 / 60);
  assert.ok(Math.max(...xs) > 0.02, 'it moves');
  assert.ok(Math.min(...xs) < 0, 'a little past rest (it reads as weight)');
  assert.ok(Math.abs(xs[xs.length - 1]) < 1e-3, 'and at rest within a second and a half');
  assert.ok(Math.min(...xs) > -0.5 * Math.max(...xs), 'not a wobble: the swing back is well under half the dip');
});

test('a spring is never pushed past its limit, ignores nonsense, and a bad frame time leaves it as it was', () => {
  const s = new Spring(17, 0.5, 0.1);
  for (let i = 0; i < 20; i++) s.kick(50);
  for (let i = 0; i < 60; i++) { s.update(1 / 60); assert.ok(Math.abs(s.x) <= 0.1 + 1e-12); }
  const t = new Spring(17, 0.5, 1);
  for (const bad of [NaN, Infinity, -Infinity, '1', null]) t.kick(bad);
  assert.equal(t.x, 0); assert.equal(t.v, 0);
  t.kick(1); t.update(0.01); const x = t.x;
  for (const bad of [NaN, -1, 0, Infinity]) t.update(bad);
  assert.equal(t.x, x);
  t.reset(); assert.equal(t.x, 0); assert.equal(t.v, 0);
});

function rig() {
  const camera = new THREE.PerspectiveCamera(60, 2, 0.1, 5000);
  const r = new CameraRig(camera, { heightAt: () => 0 });
  r.setAim({ position: new THREE.Vector3(0, 0, 0) }, 0, 0.3);
  r.mode = 'chase';
  return r;
}
const body = () => ({ position: new THREE.Vector3(0, 0.3, -10), velocity: new THREE.Vector3(0, 0, -5) });

test('a hard landing tips the view down and back; it turns the camera only, and leaves the tyre alone', () => {
  const still = rig(), hit = rig(), b1 = body(), b2 = body();
  still.follow(1 / 60, b1, 0.3); hit.follow(1 / 60, b2, 0.3);
  const before = JSON.stringify([b2.position, b2.velocity]);
  hit.land(1);
  let most = 0;
  for (let i = 0; i < 90; i++) {
    still.follow(1 / 60, b1, 0.3); hit.follow(1 / 60, b2, 0.3);
    assert.ok(hit.camera.position.distanceTo(still.camera.position) < 1e-9, 'the camera is not moved');
    const look = (r) => new THREE.Vector3(0, 0, -1).applyQuaternion(r.camera.quaternion);
    const dy = look(hit).y - look(still).y;
    most = Math.min(most, dy);
  }
  assert.ok(most < -0.01, `the view tips down (${most})`);
  assert.ok(most > -Math.sin(PUNCH.dip * Math.PI / 180 * 60) - 1e-6, 'by no more than its limit, a share of the view');
  assert.equal(JSON.stringify([b2.position, b2.velocity]), before, 'the tyre is untouched');
  assert.ok(hit.camera.quaternion.angleTo(still.camera.quaternion) < 1e-4, 'and back at rest a second and a half later');
});

test('the throw widens the view for a moment and it comes back; reduced motion: neither happens', () => {
  const r = rig(), b = body();
  r.follow(1 / 60, b, 0.3);
  const fov0 = r.camera.fov;
  r.launchKick(1);
  let widest = 0;
  for (let i = 0; i < 6; i++) { r.follow(1 / 60, b, 0.3); widest = Math.max(widest, r.camera.fov - fov0); }
  assert.ok(widest > 1, `wider by ${widest} degrees`);
  for (let i = 0; i < 120; i++) r.follow(1 / 60, b, 0.3);
  assert.ok(Math.abs(r.camera.fov - r.fov) < 0.05, 'back to the follow\'s own field of view');
  const calm = rig(), c = body();
  calm.motionScale = 0;
  calm.follow(1 / 60, c, 0.3);
  const q0 = calm.camera.quaternion.clone(), f0 = calm.camera.fov;
  calm.launchKick(1); calm.land(1);
  for (let i = 0; i < 20; i++) { calm.follow(1 / 60, c, 0.3); assert.ok(calm.camera.quaternion.angleTo(q0) < 1e-6); assert.ok(Math.abs(calm.camera.fov - f0) < 1e-9); }
});

test('a new aim starts with the view at rest', () => {
  const r = rig(), b = body();
  r.follow(1 / 60, b, 0.3); r.land(1); r.launchKick(1); r.follow(1 / 60, b, 0.3);
  r.setAim({ position: new THREE.Vector3(0, 0, 0) }, 0, 0.3);
  assert.equal(r.dip.x, 0); assert.equal(r.kick.x, 0);
});
