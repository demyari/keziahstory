// The camera: it must follow the same way whatever the frame rate, cut cleanly on a teleport, and shake without
// ever touching the tyre. (What it looks like is checked in the real game; this is the arithmetic.)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import * as cam from '../js/render/cameraRig.js';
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
  rig.trauma = 0; rig.addTrauma(0.4);
  rig.addTrauma(NaN); rig.addTrauma(-3);
  assert.equal(rig.trauma, 0.4, 'nonsense amounts are ignored');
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
  rig.idle(1 / 60, 0, new THREE.Vector3());
  rig.addTrauma(1);                                  // (the shake setting's preview, on the title screen)
  rig.idle(1 / 60, 1 / 60, new THREE.Vector3());
  assert.ok(rig.trauma > 0.9, 'it fades, it is not cut');
  for (let i = 2; i < 120; i++) rig.idle(1 / 60, i / 60, new THREE.Vector3());
  assert.equal(rig.trauma, 0);
});

// ------------------------------------------------------------------ after the independent review
const poseOf = (rig) => ({ p: rig.camera.position.clone(), q: rig.camera.quaternion.clone(), fov: rig.camera.fov });
const samePose = (a, b) => a.p.distanceTo(b.p) < 1e-9 && (a.q.equals(b.q) || a.q.angleTo(b.q) < 1e-6) && Math.abs(a.fov - b.fov) < 1e-9;
/** Where a camera that had always been following this body in this mode would be once settled: a clean cut. */
function settled(mode, body) { const r = rigAt(mode); r._d.copy(new THREE.Vector3(body.velocity.x, 0, body.velocity.z).normalize()); r.snap(body, R); return poseOf(r); }

test('starting to chase is a clean cut: from another camera, from the throw, or onto the other player\'s tyre', () => {
  // the camera button, in the middle of a run
  const rig = rigAt('drone'), body = tyre(0, -20);
  run(rig, body, 3, [1 / 60]);
  rig.mode = 'chase';
  rig.follow(1 / 60, body, R);
  assert.ok(samePose(poseOf(rig), settled('chase', body)), 'drone to chase: position, aim and zoom all arrive together');
  // the throw, with the chase camera chosen
  const r2 = rigAt('chase'), b2 = tyre(0, -12);
  r2.aim(1 / 60);
  r2.follow(1 / 60, b2, R);
  assert.ok(samePose(poseOf(r2), settled('chase', b2)), 'aim to chase');
  // my tyre has stopped and the camera goes to theirs, far down the hill
  const r3 = rigAt('chase'), mine = tyre(0, -3), theirs = tyre(4, -9);
  theirs.position.set(60, R, -240);
  run(r3, mine, 2, [1 / 60]);
  r3.follow(1 / 60, theirs, R);
  assert.ok(samePose(poseOf(r3), settled('chase', theirs)), 'onto another tyre');
  // and after the cut it goes on following smoothly
  const before = r3.camera.position.clone();
  theirs.position.x += theirs.velocity.x / 60; theirs.position.z += theirs.velocity.z / 60;
  r3.follow(1 / 60, theirs, R);
  assert.ok(r3.camera.position.distanceTo(before) < 0.5);
});

test('changing to the hilltop or the drone camera glides: nothing jumps on the frame of the change', () => {
  for (const [from, to] of [['chase', 'drone'], ['chase', 'hilltop'], ['drone', 'hilltop'], ['hilltop', 'drone']]) {
    const rig = rigAt(from), body = tyre(0, -20);
    run(rig, body, 3, [1 / 60]);
    const was = poseOf(rig);
    rig.mode = to;
    rig.follow(1 / 240, body, R);
    const now = poseOf(rig);
    assert.ok(now.p.distanceTo(was.p) < 1.5, `${from} to ${to}: the camera moved ${now.p.distanceTo(was.p).toFixed(2)} m in one 4 ms frame`);
    assert.ok(now.q.angleTo(was.q) < 0.08, `${from} to ${to}: and turned ${now.q.angleTo(was.q).toFixed(3)} rad`);
    assert.ok(Math.abs(now.fov - was.fov) < 1, `${from} to ${to}: zoom`);
  }
});

test('coming back from the menu or the aim view, the camera eases from where it is, not from where it was last heading', () => {
  for (const back of ['idle', 'setAim']) {
    const rig = rigAt('drone'), body = tyre(0, -20);
    run(rig, body, 3, [1 / 60]);
    if (back === 'idle') rig.idle(1 / 60, 10, new THREE.Vector3(0, 0, 0));
    else rig.setAim({ position: new THREE.Vector3(0, 0, 0) }, 0, R);
    // the same tyre is next followed from somewhere else altogether (a new throw from another spot)
    body.position.set(300, R, 300);
    const was = rig.posSmooth.clone();
    rig.follow(1 / 240, body, R);
    const moved = rig.posSmooth.distanceTo(was), gap = was.distanceTo(new THREE.Vector3(300, 10, 300));
    assert.ok(moved < gap * 0.02, `${back}: in one 4 ms frame it moved ${moved.toFixed(2)} m of the ${gap.toFixed(0)} m to go`);
  }
});

test('after a menu or a new aim, chasing the same tyre again is a clean cut too', () => {
  for (const back of ['idle', 'setAim']) {
    const rig = rigAt('chase'), body = tyre(0, -12);
    run(rig, body, 2, [1 / 60]);
    if (back === 'idle') rig.idle(1 / 60, 10, new THREE.Vector3(0, 0, 0));
    else rig.setAim({ position: new THREE.Vector3(40, 0, 40) }, 0, R);
    body.position.set(300, R, 300);                  // the next throw, from another spot (the body object is reused)
    rig.follow(1 / 60, body, R);
    assert.ok(samePose(poseOf(rig), settled('chase', body)), `${back}: the chase camera is in place on the first frame`);
  }
});

test('shake turns the camera and never moves it', () => {
  for (const mode of ['chase', 'drone', 'hilltop']) {
    const p = pair(mode);
    for (let i = 0; i < 20; i++) {
      p.a.trauma = 1;
      p.step();
      assert.ok(p.a.camera.position.equals(p.b.camera.position), mode + ': the shaken camera is exactly where the still one is');
    }
    assert.ok(!p.a.camera.quaternion.equals(p.b.camera.quaternion), mode + ': though it is turned');
  }
});

test('the hits the game already calls for can be seen: addShake adds in shake itself, 1.2 is full', () => {
  const rig = rigAt('chase');
  const strength = () => rig.trauma * rig.trauma;
  rig.addShake(0.4);
  assert.ok(Math.abs(strength() - 0.4 / SHAKE.full) < 1e-9, `a medium hit is a third of full shake (${strength().toFixed(3)})`);
  const one = strength();
  rig.trauma = 0; rig.addShake(0.2); rig.addShake(0.2);
  assert.ok(Math.abs(strength() - one) < 1e-9, 'two small hits make one medium');
  rig.trauma = 0; rig.addShake(2.2);
  assert.equal(rig.trauma, 1, 'the biggest bang is full shake, no more');
  rig.trauma = 0; rig.addShake(0); rig.addShake(-1); rig.addShake(NaN);
  assert.equal(rig.trauma, 0);
  // a medium hit turns the view by a visible amount: more than a fifth of a degree
  const body = tyre(), still = rigAt('chase');
  rig.trauma = 0; rig.snap(body, R); still.snap(body, R);
  rig.addShake(0.4);
  let worst = 0;
  for (let i = 0; i < 30; i++) { rig.follow(0, body, R, 1 / 240); still.follow(0, body, R, 1 / 240); worst = Math.max(worst, rig.camera.quaternion.angleTo(still.camera.quaternion)); }
  assert.ok(worst > 0.2 * Math.PI / 180, `it turned the view by ${(worst * 180 / Math.PI).toFixed(2)} degrees`);
});

test('one frame with a tyre position that is not a number does not poison the camera', () => {
  for (const mode of ['chase', 'drone', 'hilltop']) {
    const rig = rigAt(mode), body = tyre(0, -8);
    run(rig, body, 2, [1 / 60]);
    const was = poseOf(rig), keep = body.position.clone(), keepV = body.velocity.clone();
    body.position.set(NaN, NaN, NaN);
    rig.follow(1 / 60, body, R);
    assert.ok(samePose(poseOf(rig), was), mode + ': the frame is skipped');
    body.position.copy(keep); body.velocity.set(NaN, 0, NaN);
    rig.follow(1 / 60, body, R);
    body.velocity.copy(keepV);
    run(rig, body, 1, [1 / 60]);
    const c = rig.camera;
    assert.ok([c.position.x, c.position.y, c.position.z, c.quaternion.x, c.quaternion.w, c.fov, rig.fov, rig.lookSmooth.x].every(Number.isFinite), mode + ': and everything is a number afterwards');
    assert.ok(c.position.distanceTo(body.position) < 60, mode + ': and it is with the tyre');
  }
});

test('following leaves next to nothing for the engine to clear up each frame', () => {
  // Rule: nothing is made per frame. No vector or matrix is; what is left under this engine is 64 to 160 bytes a
  // frame of boxed numbers (a number handed from one function to another that the engine did not merge). Before
  // the easing was written out in one piece the chase camera left 290. This is a coarse guard on that, not a proof:
  // the heap reading drops whenever the engine clears out, so many short runs are taken, and the middle one.
  for (const mode of ['chase', 'drone', 'hilltop']) {
    const rig = rigAt(mode), body = tyre(0, -8);
    const step = (n) => { for (let i = 0; i < n; i++) { body.position.z -= 0.1; rig.trauma = 1; rig.follow(1 / 60, body, R); } };
    step(30000);                                   // (let the engine settle on its compiled code first)
    const per = [];
    for (let k = 0; k < 31; k++) {
      const before = process.memoryUsage().heapUsed;
      step(2000);
      per.push((process.memoryUsage().heapUsed - before) / 2000);
    }
    per.sort((a, b) => a - b);
    assert.ok(per[15] < 230, `${mode}: ${per[15].toFixed(0)} bytes a frame`);
  }
});

test('something going off on the hill does not shake a menu, and a run\'s shake is not carried onto it; the setting\'s own preview still shows', () => {
  const rig = rigAt('chase'), body = tyre();
  run(rig, body, 0.5, [1 / 60]);
  rig.addShake(1.2);
  assert.equal(rig.trauma, 1);
  const centre = new THREE.Vector3(0, 0, 0);
  rig.idle(1 / 60, 0, centre);                       // the first frame of a menu
  assert.equal(rig.trauma, 0, 'the run\'s shake stops when the menu comes up');
  rig.addShake(1.2);                                 // a late bang on the hill behind the menu
  assert.equal(rig.trauma, 0, 'hill events do not shake a menu');
  rig.addTrauma(0.6);                                // the shake setting showing what was chosen
  assert.ok(rig.trauma > 0.5, 'the preview is not blocked');
  rig.idle(1 / 60, 1 / 60, centre);
  assert.ok(rig.trauma > 0.5, 'and it is not cleared by the next menu frame');
  rig.follow(1 / 60, body, R);                       // back in a run
  rig.trauma = 0;
  rig.addShake(0.6);
  assert.ok(rig.trauma > 0, 'hits shake again once the tyre is being followed');
  const aimRig = rigAt('chase');
  aimRig.idle(1 / 60, 0, centre);
  aimRig.setAim({ position: centre }, 0, R);
  aimRig.addShake(0.6);
  assert.ok(aimRig.trauma > 0, 'and while aiming');
});

test('winding up pulls the aim camera in a little, eased the same at any frame rate, and lets go on the throw (1.18)', () => {
  const pose = (dts, pull, secs = 1) => {
    const rig = rigAt('hilltop');
    const site = { position: new THREE.Vector3(0, 0, 0) };
    for (let t = 0; t < 2; t += 1 / 60) rig.aim(1 / 60);
    const rest = rig.camera.position.clone(), fov0 = rig.camera.fov;
    rig.windUp(pull);
    let t = 0, i = 0;
    while (t < secs - 1e-9) { const dt = dts[i++ % dts.length]; rig.aim(dt); t += dt; }
    return { rig, rest, fov0, site };
  };
  const a = pose([1 / 30], 1), b = pose([1 / 150], 1);
  const moved = a.rig.camera.position.distanceTo(a.rest);
  assert.ok(moved > 1 && moved < 4, `moved in ${moved.toFixed(2)} m`);
  assert.ok(a.rig.camera.position.distanceTo(a.site.position) < a.rest.distanceTo(a.site.position) - 1, 'toward the tyre');
  assert.ok(a.rig.camera.fov < a.fov0 - 1, 'and a little narrower');
  assert.ok(a.rig.camera.position.distanceTo(b.rig.camera.position) < 0.02, 'the same at 30 and 150 frames a second');
  // half way after one frame at 30 fps? no: eased, not jumped
  const c = pose([1 / 30], 1, 1 / 30);
  assert.ok(c.rig.camera.position.distanceTo(c.rest) < moved * 0.5, 'eased in, not a jump');
  // let go: back where it was
  a.rig.windUp(0);
  for (let t = 0; t < 1.5; t += 1 / 60) a.rig.aim(1 / 60);
  assert.ok(a.rig.camera.position.distanceTo(a.rest) < 0.01, 'back at rest');
  assert.ok(Math.abs(a.rig.camera.fov - a.fov0) < 0.05);
  // the motion setting at 0: no pull at all; nonsense is ignored
  const d = rigAt('hilltop'); d.motionScale = 0;
  for (let t = 0; t < 2; t += 1 / 60) d.aim(1 / 60);
  const r0 = d.camera.position.clone();
  d.windUp(1); for (let t = 0; t < 1; t += 1 / 60) d.aim(1 / 60);
  assert.ok(d.camera.position.distanceTo(r0) < 1e-6, 'motion off: still');
  d.motionScale = 1; d.windUp(NaN); for (let t = 0; t < 1; t += 1 / 60) d.aim(1 / 60);
  assert.ok(d.camera.position.distanceTo(r0) < 1e-6, 'NaN: still');
  // a new aim starts unpulled
  a.rig.windUp(1); for (let t = 0; t < 1; t += 1 / 60) a.rig.aim(1 / 60);
  a.rig.setAim(a.site, 0, R);
  assert.ok(a.rig.camera.position.distanceTo(a.rest) < 0.01, 'setAim: no pull left over');
});

test('an upright phone sees more of the hill either side: the view widens, up to a limit', async () => {
  const { viewFov, PORTRAIT_MAX } = await import('../js/render/cameraRig.js');
  assert.equal(viewFov(60, 2.2), 60, 'landscape: as it was');
  assert.equal(viewFov(60, 1), 60);
  const tablet = viewFov(60, 0.75), phone = viewFov(60, 0.46);
  assert.ok(tablet > 70 && tablet < 80, `tablet upright ${tablet.toFixed(1)}`);
  assert.equal(phone, 60 * PORTRAIT_MAX, 'a tall phone: as wide as allowed');
  assert.equal(viewFov(60, NaN), 60);
});

test('the ready view (1.34): 3.6 m over the pad, 4.8 m behind, looking down 18-22 degrees at a point 12 m down the yellow path', () => {
  const READY = cam.READY;
  for (const slope of [0, 0.15, 0.4]) {                 // flat, a hillside, a steep one (falling toward -Z)
    const hill = { heightAt: (x, z) => -z * slope };
    const rig = new CameraRig(new THREE.PerspectiveCamera(60, 2, 0.1, 5000), hill);
    const site = { position: new THREE.Vector3(0, 0, 0) };
    rig.turnAim(site, 0, 0.35, 0.8);
    assert.ok(Math.abs(rig.eye.y - 3.6) < 1e-6, `slope ${slope}: ${rig.eye.y} m over the pad`);
    assert.ok(Math.abs(rig.eye.z - 4.8) < 1e-6, 'behind the tyre');
    assert.ok(Math.abs(rig.look.z + 12) < 1e-6, '12 m down range');
    const pitch = Math.atan2(rig.eye.y - rig.look.y, rig.eye.z - rig.look.z) * 180 / Math.PI;
    assert.ok(pitch >= 18 - 1e-6 && pitch <= 22 + 1e-6, `slope ${slope}: ${pitch.toFixed(1)} degrees down`);
  }
  assert.equal(READY.up, 3.6); assert.equal(READY.back, 4.8); assert.equal(READY.ahead, 12);
});

test('the ready view lifts 0.45 m to peek while the ramp is dragged, and ducks under a ceiling (the Toll Road tunnel), then rises again', () => {
  const rig = new CameraRig(new THREE.PerspectiveCamera(60, 2, 0.1, 5000), flat);
  const site = { position: new THREE.Vector3(0, 0, 0) };
  rig.turnAim(site, 0, 0.35, 0.8);
  const open = rig.eye.clone();
  rig.peek = true; rig.turnAim(site, 0, 0.35, 0.8);
  assert.ok(Math.abs(rig.eye.y - open.y - 0.45) < 1e-6, 'aim peek');
  rig.peek = false;
  // a roof 3 m over the road: under it, 0.35 m below its underside, and a little closer
  rig.ceilingAt = (x, z) => 3;
  rig.turnAim(site, 0, 0.35, 0.8);
  assert.ok(Math.abs(rig.eye.y - (3 - 0.35)) < 1e-6, `ducked to ${rig.eye.y}`);
  assert.ok(rig.eye.z < open.z, 'and pulled in closer');
  // a very low roof: never lower than 1.15 m over the ground
  rig.ceilingAt = () => 1.2;
  rig.turnAim(site, 0, 0.35, 0.8);
  assert.ok(Math.abs(rig.eye.y - 1.15) < 1e-6);
  // out in the open again: back up (the camera eases there, it does not jump)
  rig.ceilingAt = () => Infinity;
  rig.turnAim(site, 0, 0.35, 0.8);
  assert.ok(Math.abs(rig.eye.y - open.y) < 1e-6);
  rig.posSmooth.set(open.x, 1.2, 1); rig._wasMode = 'aim'; rig._wasPos.copy(rig.posSmooth); rig._wasLook.copy(rig.look);
  rig.aim(1 / 60);
  assert.ok(rig.posSmooth.y > 1.2 && rig.posSmooth.y < open.y, 'eased, not snapped');
});
