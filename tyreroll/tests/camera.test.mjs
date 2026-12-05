// The camera: it must follow the same way whatever the frame rate, cut cleanly on a teleport, and shake without
// ever touching the tyre. (What it looks like is checked in the real game; this is the arithmetic.)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { CameraRig, SHAKE } from '../js/render/cameraRig.js';

const flat = { heightAt: () => 0 };
const R = 0.3;

function rigAt(mode, { fov = 60 } = {}) {
  const camera = new THREE.PerspectiveCamera(fov, 2, 0.1, 5000);
  const rig = new CameraRig(camera, flat);
  const site = { position: new THREE.Vector3(0, 0, 0) };
  rig.setAim(site, 0, R);
  rig.mode = mode;
  return rig;
}

/** A tyre rolling in a straight line at a steady speed (plain data: the rig only reads position and velocity). */
function tyre(vx = 0, vz = -5, y = R) {
  return { position: new THREE.Vector3(0, y, -10), velocity: new THREE.Vector3(vx, 0, vz) };
}

/** Run `seconds` of following with the given frame times (repeated in order); returns the rig. */
function run(rig, body, seconds, dts, each = null) {
  let t = 0, i = 0;
  while (t < seconds - 1e-9) {
    const dt = dts[i++ % dts.length];
    body.position.x += body.velocity.x * dt; body.position.z += body.velocity.z * dt;
    rig.follow(dt, body, R);
    t += dt;
    if (each) each(t, dt);
  }
  return rig;
}

const behind = (rig, body) => Math.hypot(rig.camera.position.x - body.position.x, rig.camera.position.z - body.position.z);

test('chase camera trails a rolling tyre by the same distance at 30 and at 150 frames a second', () => {
  const a = rigAt('chase'), b = rigAt('chase');
  const ta = tyre(), tb = tyre();
  run(a, ta, 4, [1 / 30]);
  run(b, tb, 4, [1 / 150]);
  assert.ok(Math.abs(ta.position.z - tb.position.z) < 1e-6, 'both tyres are in the same place');
  const da = behind(a, ta), db = behind(b, tb);
  assert.ok(Math.abs(da - db) < 0.01, `30 fps trails by ${da.toFixed(3)} m, 150 fps by ${db.toFixed(3)} m`);
  assert.ok(Math.abs(a.camera.fov - b.camera.fov) < 0.05, `field of view ${a.camera.fov.toFixed(2)} against ${b.camera.fov.toFixed(2)}`);
  assert.ok(a.camera.position.distanceTo(b.camera.position) < 0.01, 'and the two cameras are in the same place');
});

test('chase camera does not wobble when the frames are uneven', () => {
  const rig = rigAt('chase'), body = tyre();
  let lo = Infinity, hi = -Infinity;
  run(rig, body, 5, [1 / 30, 1 / 120, 1 / 60, 1 / 120], (t) => {
    if (t < 3) return;                       // (let it settle first)
    const d = behind(rig, body);
    if (d < lo) lo = d; if (d > hi) hi = d;
  });
  assert.ok(hi - lo < 0.005, `distance behind the tyre moved by ${((hi - lo) * 1000).toFixed(1)} mm from frame to frame`);
});

test('hilltop camera zooms and turns the same at 30 and at 150 frames a second', () => {
  const a = rigAt('hilltop'), b = rigAt('hilltop');
  const ta = tyre(2, -12), tb = tyre(2, -12);
  run(a, ta, 2, [1 / 30]);
  run(b, tb, 2, [1 / 150]);
  assert.ok(Math.abs(a.camera.fov - b.camera.fov) < 0.05, `field of view ${a.camera.fov.toFixed(3)} against ${b.camera.fov.toFixed(3)}`);
  const fa = a.camera.getWorldDirection(new THREE.Vector3()), fb = b.camera.getWorldDirection(new THREE.Vector3());
  assert.ok(fa.angleTo(fb) < 0.0005, `looking ${(fa.angleTo(fb) * 1000).toFixed(2)} mrad apart`);
});

test('drone camera is in the same place at 30 and at 150 frames a second', () => {
  const a = rigAt('drone'), b = rigAt('drone');
  const ta = tyre(), tb = tyre();
  run(a, ta, 3, [1 / 30]);
  run(b, tb, 3, [1 / 150]);
  assert.ok(a.camera.position.distanceTo(b.camera.position) < 0.02, `${a.camera.position.distanceTo(b.camera.position).toFixed(3)} m apart`);
});

test('aim camera eases to a new heading the same at 30 and at 150 frames a second', () => {
  const site = { position: new THREE.Vector3(0, 0, 0) };
  const go = (dt) => {
    const rig = rigAt('hilltop');
    rig.turnAim(site, 0.5, R);
    for (let t = 0; t < 0.2 - 1e-9; t += dt) rig.aim(dt);
    return rig.camera.position.clone();
  };
  const a = go(1 / 30), b = go(1 / 150);
  assert.ok(a.distanceTo(b) < 0.005, `${(a.distanceTo(b) * 1000).toFixed(1)} mm apart after 0.2 s`);
});

test('a teleport cuts the camera to the tyre and it does not swing afterwards', () => {
  for (const mode of ['chase', 'drone', 'hilltop']) {
    const rig = rigAt(mode), body = tyre();
    run(rig, body, 2, [1 / 60]);
    body.position.set(400, 30, -900);
    rig.snap(body, R);
    const at = rig.camera.position.clone(), fov = rig.camera.fov;
    const dir = rig.camera.getWorldDirection(new THREE.Vector3());
    const to = body.position.clone().sub(rig.camera.position).normalize();
    assert.ok(dir.angleTo(to) < 0.25, `${mode}: looking at the tyre straight after the cut (${dir.angleTo(to).toFixed(3)} rad off)`);
    rig.follow(1 / 60, body, R);            // (the tyre has not moved: nothing should)
    if (mode !== 'hilltop') assert.ok(rig.camera.position.distanceTo(at) < 0.01, `${mode}: moved ${rig.camera.position.distanceTo(at).toFixed(3)} m on the frame after the cut`);
    assert.ok(Math.abs(rig.camera.fov - fov) < 0.01, `${mode}: zoom changed by ${Math.abs(rig.camera.fov - fov).toFixed(3)} on the frame after the cut`);
    assert.ok(rig.camera.getWorldDirection(new THREE.Vector3()).angleTo(dir) < 0.001, `${mode}: view turned on the frame after the cut`);
  }
});

// ---- shake ----

/** Two rigs given exactly the same frames; only the first is shaken. Returns how far apart their views are. */
function pair(mode = 'chase', opts = {}) {
  const a = rigAt(mode, opts), b = rigAt(mode, opts);
  const ta = tyre(), tb = tyre();
  const step = (dt = 1 / 60, real = dt) => {
    for (const [rig, body] of [[a, ta], [b, tb]]) {
      body.position.z += body.velocity.z * dt;
      rig.follow(dt, body, R, real);
    }
  };
  const off = () => {
    const fa = a.camera.getWorldDirection(new THREE.Vector3()), fb = b.camera.getWorldDirection(new THREE.Vector3());
    // (angleTo of two identical quaternions is about 1e-8, not 0: compare the numbers themselves first)
    const same = a.camera.quaternion.equals(b.camera.quaternion);
    return { angle: same ? 0 : fa.angleTo(fb), turn: same ? 0 : a.camera.quaternion.angleTo(b.camera.quaternion), moved: a.camera.position.distanceTo(b.camera.position) };
  };
  return { a, b, ta, tb, step, off };
}

test('a hit shakes the view, and the view is exactly back at rest within 1 / decay seconds', () => {
  const p = pair();
  for (let i = 0; i < 60; i++) p.step();
  p.a.addTrauma(1);
  let peak = 0;
  const frames = Math.ceil(60 / SHAKE.decay) + 1;
  for (let i = 0; i < frames; i++) { p.step(); peak = Math.max(peak, p.off().turn); }
  assert.ok(peak > 0.005, `the view turned by up to ${peak.toFixed(4)} rad`);
  assert.equal(p.a.trauma, 0);
  p.step();
  assert.equal(p.off().turn, 0, 'the shaken camera points exactly where the unshaken one does');
  assert.equal(p.off().moved, 0, 'and is exactly where the unshaken one is');
});

test('shake is trauma squared: half the trauma gives a quarter of the shake, and hits add up to a ceiling of 1', () => {
  const peakFor = (tr) => {
    const p = pair();
    p.a.addTrauma(tr);
    let peak = 0;
    // (hold the trauma steady so that only its size differs between the two measurements)
    for (let i = 0; i < 120; i++) { p.a.trauma = tr; p.step(); peak = Math.max(peak, p.off().turn); }
    return peak;
  };
  const full = peakFor(1), half = peakFor(0.5);
  assert.ok(Math.abs(half / full - 0.25) < 0.02, `half trauma gave ${(half / full).toFixed(3)} of the full shake`);
  const rig = rigAt('chase');
  rig.addTrauma(0.7); rig.addTrauma(0.7);
  assert.equal(rig.trauma, 1);
  rig.trauma = 0; rig.addShake(0.5);
  assert.ok(rig.trauma > 0.3 && rig.trauma < 0.5, `an old-scale shake of 0.5 is a medium hit (${rig.trauma})`);
  rig.addTrauma(NaN); rig.addTrauma(-3);
  assert.ok(rig.trauma > 0.3 && rig.trauma < 0.5, 'nonsense amounts are ignored');
});

test('shake never moves, turns or writes to the tyre, and uses no unseeded randomness', () => {
  const rig = rigAt('chase');
  const body = { position: Object.freeze({ x: 0, y: R, z: -30 }), velocity: Object.freeze({ x: 0, y: 0, z: -8 }), quaternion: Object.freeze({ x: 0, y: 0, z: 0, w: 1 }) };
  Object.freeze(body);
  const real = Math.random;
  Math.random = () => { throw new Error('the camera asked for Math.random'); };
  try {
    rig.addTrauma(1);
    for (let i = 0; i < 90; i++) rig.follow(1 / 60, body, R);      // (a write to a frozen object throws in a module)
  } finally { Math.random = real; }
  assert.deepEqual(body.position, { x: 0, y: R, z: -30 });
});

test('shake strength is a setting: 0 gives none, a half gives half', () => {
  const peakFor = (scale) => {
    const p = pair();
    p.a.shakeScale = scale;
    let peak = 0;
    for (let i = 0; i < 120; i++) { p.a.trauma = 1; p.step(); peak = Math.max(peak, p.off().turn); }
    return peak;
  };
  const full = peakFor(1);
  assert.equal(peakFor(0), 0);
  assert.ok(Math.abs(peakFor(0.5) / full - 0.5) < 0.02);
  const rig = rigAt('chase');
  rig.shakeScale = 0; rig.addTrauma(1);
  rig.follow(1, tyre(), R);
  assert.equal(rig.trauma, 0, 'and trauma still drains away while the setting is off');
});

test('shake is a smooth sway, not a different random offset every frame, and is the same size on the screen when zoomed in', () => {
  const p = pair();
  let last = null, biggestStep = 0, peak = 0;
  const v = new THREE.Vector3();
  for (let i = 0; i < 240; i++) {
    p.a.trauma = 1; p.step(1 / 60);
    // the shaken camera's view direction, seen from the unshaken camera
    p.a.camera.getWorldDirection(v).applyQuaternion(p.b.camera.quaternion.clone().invert());
    if (last) biggestStep = Math.max(biggestStep, Math.hypot(v.x - last.x, v.y - last.y));
    last = v.clone();
    peak = Math.max(peak, Math.hypot(v.x, v.y));
  }
  assert.ok(biggestStep < peak * 0.75, `biggest move in one frame ${biggestStep.toFixed(4)} against a sway of ${peak.toFixed(4)}`);
  const fovRad = p.a.camera.fov * Math.PI / 180;
  assert.ok(peak <= SHAKE.view * fovRad * 1.5 && peak > SHAKE.view * fovRad * 0.4, `sway is ${(peak / fovRad * 100).toFixed(1)}% of the view`);

  // zoomed right in (the hilltop camera looking at a far tyre): the same share of the picture, so a much smaller angle
  const wide = pair('hilltop'), far = pair('hilltop');
  for (const q of [far]) for (const t of [q.ta, q.tb]) t.position.set(0, -80, -600);
  for (let i = 0; i < 600; i++) { wide.step(); far.step(); }
  assert.ok(far.a.camera.fov < 12, `zoomed in (${far.a.camera.fov.toFixed(1)} degrees)`);
  let pw = 0, pf = 0;
  for (let i = 0; i < 240; i++) {
    wide.a.trauma = 1; far.a.trauma = 1; wide.step(); far.step();
    pw = Math.max(pw, wide.off().angle / wide.a.camera.fov); pf = Math.max(pf, far.off().angle / far.a.camera.fov);
  }
  assert.ok(Math.abs(pf / pw - 1) < 0.25, `share of the view: ${pw.toFixed(5)} wide, ${pf.toFixed(5)} zoomed in`);
});

test('shake fades in real time, even while the game clock is slowed', () => {
  const rig = rigAt('chase'), body = tyre();
  rig.addTrauma(1);
  for (let i = 0; i < 30; i++) rig.follow(0.001, body, R, 1 / 60);     // half a real second at one-sixteenth speed
  assert.ok(Math.abs(rig.trauma - (1 - SHAKE.decay * 0.5)) < 1e-9, `trauma ${rig.trauma}`);
});

test('a new throw starts with a still camera', () => {
  const rig = rigAt('chase');
  rig.addTrauma(1);
  rig.setAim({ position: new THREE.Vector3(5, 0, 5) }, 0, R);
  assert.equal(rig.trauma, 0);
});

test('shake keeps draining on the menu, so it cannot be left over for the next throw', () => {
  const rig = rigAt('chase');
  rig.addTrauma(1);
  for (let i = 0; i < 120; i++) rig.idle(1 / 60, i / 60, new THREE.Vector3());
  assert.equal(rig.trauma, 0);
});
