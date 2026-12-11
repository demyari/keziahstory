// node --test tests/touchRig.test.mjs — the direct-on-tyre touch controls (Clean-Slate M2): the maths in Node, and the
// gestures through a stand-in layer (no DOM needed: the rig only listens for pointer events on what it is given).
import test from 'node:test';
import assert from 'node:assert/strict';
import { TouchRig, SampleRing, flickPower, lateralCurve, leanFromDrag, wobbles, aimFromDrag, slingFrom, throwParams, STANCES,
  FLICK_MIN_VY, SNAP_VY, POWER_MIN, LEAN_MAX, LEAN_TICK, RING_MS, TAP_MS, TAP_PX, AIM_MAX } from '../js/ui/touchRig.js';

const DEG = Math.PI / 180;

// ---- a pretend screen and layer ----
globalThis.innerWidth = 390; globalThis.innerHeight = 844;
const winListeners = {};
globalThis.window = globalThis.window || { addEventListener: (t, f) => { winListeners[t] = f; } };
class Layer {
  constructor() { this.l = {}; this.style = {}; }
  addEventListener(t, f) { this.l[t] = f; }
  setPointerCapture() {} releasePointerCapture() {}
  fire(t, x, y, ts, id = 1) { this.l[t]({ pointerId: id, clientX: x, clientY: y, timeStamp: ts, preventDefault() {} }); }
}
function rig(extra = {}) {
  const got = { throws: [], poses: [], taps: [], ticks: 0, run: 0 };
  const layer = new Layer();
  const r = new TouchRig(layer, {
    getTyreScreenBounds: () => ({ x: 195, y: 600, r: 30 }),
    fov: () => ({ vFov: 60, aspect: 390 / 844 }),
    on: { onThrow: (p) => got.throws.push(p), onPose: (p) => got.poses.push(p), onTap: (fx, fy) => got.taps.push([fx, fy]), onLeanTick: () => got.ticks++, onRunTap: () => got.run++, ...extra },
  });
  r.setMode('aim');
  return { r, layer, got };
}
/** A stroke: points [x, y] every `every` ms from t0. */
function stroke(layer, pts, every = 10, t0 = 1000) {
  layer.fire('pointerdown', pts[0][0], pts[0][1], t0);
  for (let i = 1; i < pts.length; i++) layer.fire('pointermove', pts[i][0], pts[i][1], t0 + i * every);
  const last = pts[pts.length - 1];
  layer.fire('pointerup', last[0], last[1], t0 + (pts.length - 1) * every);
}
const line = (x0, y0, x1, y1, n) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);

// ---- the maths ----
test('a flick needs 180 px/s upward; power runs 0.18..1 on an S-curve, and a fast snap is 100%', () => {
  assert.equal(flickPower(-FLICK_MIN_VY + 1), null, 'slower than the threshold: not a flick');
  assert.equal(flickPower(500), null, 'downward: not a flick');
  assert.equal(flickPower(NaN), null);
  const lo = flickPower(-FLICK_MIN_VY - 1);
  assert.ok(lo.power >= POWER_MIN && lo.power < POWER_MIN + 0.02, `just over: about the least power (${lo.power})`);
  assert.deepEqual(flickPower(-SNAP_VY), { power: 1, snap: true });
  assert.deepEqual(flickPower(-SNAP_VY * 3), { power: 1, snap: true });
  let prev = 0;
  for (let v = FLICK_MIN_VY + 10; v < SNAP_VY; v += 50) { const p = flickPower(-v).power; assert.ok(p >= prev, 'never less for a faster flick'); prev = p; }
  assert.ok(flickPower(-1000).power > 0.5, 'a medium thumb flick is over half power (the square root forgives a light touch)');
});

test('the sample ring keeps the last samples without growing, and measures velocity over its window', () => {
  const r = new SampleRing(8);
  for (let i = 0; i < 20; i++) r.push(i * 10, 500 - i * 20, i * 10);
  assert.equal(r.len, 8, 'no more than its size');
  const v = r.velocity(RING_MS);
  assert.ok(Math.abs(v.vx - 1000) < 1e-6 && Math.abs(v.vy + 2000) < 1e-6, `1 px/ms across, 2 px/ms up (${v.vx}, ${v.vy})`);
  assert.ok(v.dt <= RING_MS + 10 && v.dt >= 60);
});

test('lean: one tyre diameter of drag is the full 38 degrees, clamped both ways', () => {
  assert.equal(leanFromDrag(0, 30), 0);
  assert.ok(Math.abs(leanFromDrag(60, 30) - LEAN_MAX) < 1e-9);
  assert.equal(leanFromDrag(500, 30), LEAN_MAX);
  assert.equal(leanFromDrag(-500, 30), -LEAN_MAX);
  assert.ok(Math.abs(LEAN_MAX - 38 * DEG) < 1e-12 && Math.abs(LEAN_TICK - 5 * DEG) < 1e-12);
});

test('it wobbles past 28 degrees of lean or a flick 0.45 radii off to the side', () => {
  assert.equal(wobbles(20 * DEG, 0, 30), false);
  assert.equal(wobbles(29 * DEG, 0, 30), true);
  assert.equal(wobbles(0, 0.44 * 30, 30), false);
  assert.equal(wobbles(0, 0.46 * 30, 30), true);
});

test('sky drag turns the aim by the field of view: a full-width drag is the whole horizontal view', () => {
  const aspect = 390 / 844, hFov = 2 * Math.atan(Math.tan(30 * DEG) * aspect);
  assert.ok(Math.abs(aimFromDrag(390, 390, 60, aspect) + hFov) < 1e-9, 'dragging right turns left (the world follows the finger)');
  assert.ok(Math.abs(aimFromDrag(-195, 390, 60, aspect) - hFov / 2) < 1e-9);
});

test('the bend of the last 90 ms of the stroke: straight is 0, a hook to the right is positive', () => {
  const r = new SampleRing(32);
  for (const [i, [x, y]] of line(200, 700, 200, 400, 10).entries()) r.push(x, y, i * 15);
  assert.ok(Math.abs(lateralCurve(r)) < 1e-9);
  const h = new SampleRing(32);
  const pts = [...line(200, 700, 200, 500, 6), ...line(200, 500, 290, 380, 6).slice(1)];
  pts.forEach(([x, y], i) => h.push(x, y, i * 15));
  assert.ok(lateralCurve(h) > 0.5, `hooked right (${lateralCurve(h)})`);
});

test('slingshot: pull down to power it; pulled left sends it right; too small a pull is nothing', () => {
  assert.equal(slingFrom(0, 10, 844), null);
  assert.equal(slingFrom(0, -100, 844), null, 'pushed up is not a pull');
  const s = slingFrom(0, 0.32 * 844, 844);
  assert.equal(s.power, 1); assert.equal(s.aim, 0);
  const left = slingFrom(80, 200, 844);
  assert.ok(left.aim > 0 && left.aim <= AIM_MAX);
});

test('the throw struct: stance base, lean, curve and wobble, all within throw.js limits', () => {
  for (const id of Object.keys(STANCES)) {
    const p = throwParams(id, { power: 0.6, aimYaw: 0.1, lean: 0, curve: 0 });
    for (const k of ['power', 'aimYaw', 'loft', 'tilt', 'yawOffset', 'spin']) assert.ok(Number.isFinite(p[k]), `${id}.${k}`);
    assert.equal(p.style, STANCES[id].style); assert.equal(p.held, null);
  }
  const bent = throwParams('roll', { power: 1, curve: 1 });
  assert.ok(Math.abs(bent.yawOffset - 20 * DEG) < 1e-9, 'a full bend turns the wheel 20 degrees');
  const wob = throwParams('roll', { power: 1, lean: 30 * DEG, wobble: true });
  assert.ok(wob.yawOffset > 20 * DEG && wob.tilt > 30 * DEG, 'a wobble throws it off-axis');
  const wild = throwParams('frisbee', { power: 1, lean: LEAN_MAX, curve: 1, wobble: true });
  assert.ok(Math.abs(wild.tilt) <= Math.PI / 2 && Math.abs(wild.yawOffset) <= Math.PI / 2, 'clamped');
});

// ---- the gestures ----
test('a quick upward flick on the tyre throws; a slow drag that stops does not', () => {
  const { layer, got } = rig();
  stroke(layer, line(195, 610, 195, 420, 8), 10);
  assert.equal(got.throws.length, 1);
  assert.ok(got.throws[0].power > 0.5);
  stroke(layer, [...line(195, 610, 195, 560, 5), ...Array(15).fill([195, 560])], 20);
  assert.equal(got.throws.length, 1, 'came to rest before letting go: no throw');
});

test('a very fast flick is a snap at full power', () => {
  const { layer, got } = rig();
  stroke(layer, line(195, 640, 195, 300, 6), 8);
  assert.equal(got.throws.length, 1);
  assert.equal(got.throws[0].power, 1);
  assert.equal(got.throws[0].snap, true);
});

test('a sideways drag that starts on the tyre leans it, ticking every 5 degrees, and the pose follows', () => {
  const { r, layer, got } = rig();
  layer.fire('pointerdown', 195, 600, 0);
  for (let i = 1; i <= 20; i++) layer.fire('pointermove', 195 + i * 3, 600, i * 16);
  assert.ok(r.lean > 25 * DEG && r.lean <= LEAN_MAX, `leant ${r.lean / DEG} degrees`);
  assert.ok(got.ticks >= 5, `ticked ${got.ticks} times`);
  assert.ok(got.poses.length >= 5 && got.poses[got.poses.length - 1].tilt > 0, 'the path is shown for the lean as it changes');
  layer.fire('pointerup', 255, 600, 400);
  assert.equal(got.throws.length, 0, 'a lean is not a throw');
});

test('a drag in the sky turns the aim and carries on a little after letting go; a short tap asks for a spot', () => {
  const { r, layer, got } = rig();
  layer.fire('pointerdown', 100, 200, 0);
  for (let i = 1; i <= 10; i++) layer.fire('pointermove', 100 + i * 6, 200, i * 10);
  layer.fire('pointerup', 160, 200, 100);
  const after = r.aimYaw;
  assert.ok(after < 0, 'dragged right: aimed left');
  r.update(1 / 60);
  assert.ok(r.aimYaw < after, 'momentum carries it on');
  for (let i = 0; i < 300; i++) r.update(1 / 60);
  const settled = r.aimYaw; r.update(1 / 60);
  assert.equal(r.aimYaw, settled, 'and dies away');
  r.setTapSpot(true);
  layer.fire('pointerdown', 120, 300, 1000); layer.fire('pointerup', 123, 302, 1000 + TAP_MS - 20);
  assert.equal(got.taps.length, 1);
  layer.fire('pointerdown', 120, 300, 2000); layer.fire('pointerup', 120 + TAP_PX + 5, 300, 2050);
  assert.equal(got.taps.length, 1, 'moved too far: not a tap');
  r.setTapSpot(false);
  layer.fire('pointerdown', 120, 300, 3000); layer.fire('pointerup', 120, 300, 3050);
  assert.equal(got.taps.length, 1, 'tap-to-spot locked: nothing');
});

test('momentum does not care about the frame rate (rule 9)', () => {
  const run = (dt) => { const { r } = rig(); r.aimV = 0.5; for (let t = 0; t < 0.5 - 1e-9; t += dt) r.update(dt); return r.aimYaw; };
  const a = run(1 / 30), b = run(1 / 120);
  assert.ok(Math.abs(a - b) < 0.01, `${a} vs ${b}`);
});

test('the slingshot setting: pull down from the tyre and let go throws with the same struct', () => {
  const { r, layer, got } = rig();
  r.setSlingshot(true);
  layer.fire('pointerdown', 195, 600, 0);
  for (let i = 1; i <= 10; i++) layer.fire('pointermove', 195 - i * 3, 600 + i * 22, i * 16);
  layer.fire('pointerup', 165, 820, 200);
  assert.equal(got.throws.length, 1);
  const p = got.throws[0];
  for (const k of ['power', 'aimYaw', 'loft', 'tilt', 'yawOffset', 'spin', 'style']) assert.ok(k in p, k);
  assert.ok(p.power > 0.5 && p.aimYaw > 0, 'pulled down-left: a strong throw to the right');
});

test('while rolling a tap cycles the camera; off means nothing listens', () => {
  const { r, layer, got } = rig();
  r.setMode('run');
  layer.fire('pointerdown', 100, 100, 0); layer.fire('pointerup', 100, 100, 50);
  assert.equal(got.run, 1);
  r.setMode('off');
  assert.equal(layer.style.pointerEvents, 'none');
});

test('a slingshot pull that is cancelled, or let back under the threshold, puts the shown aim back (review 1.31)', () => {
  const { r, layer, got } = rig();
  r.setSlingshot(true);
  layer.fire('pointerdown', 195, 600, 0);
  for (let i = 1; i <= 10; i++) layer.fire('pointermove', 195 - i * 3, 600 + i * 22, i * 16);
  const pulled = got.poses[got.poses.length - 1];
  assert.ok(pulled.aimYaw > 0.05, 'the pull turned the shown aim');
  layer.fire('pointercancel', 165, 820, 200);
  const back = got.poses[got.poses.length - 1];
  assert.equal(back.aimYaw, r.aimYaw, 'cancelled: the pose is the rig\'s own aim again');
  assert.equal(got.throws.length, 0);
  // pull, then come back up under the threshold while still off to one side
  layer.fire('pointerdown', 195, 600, 300);
  for (let i = 1; i <= 10; i++) layer.fire('pointermove', 195 - i * 3, 600 + i * 22, 300 + i * 16);
  layer.fire('pointermove', 150, 604, 480);
  assert.equal(got.poses[got.poses.length - 1].aimYaw, r.aimYaw, 'under the threshold: no pull shown');
});

test('off the tyre (on the launch ramp or the hill below it) a sideways drag turns the aim like the sky; a flick up from there still throws', () => {
  const { r, layer, got } = rig();
  // beside and below the tyre at (195, 600), outside its lean reach: before 1.36 this leaned (or dragged the ramp)
  const leanTicks = got.ticks, poses = got.poses.length;
  stroke(layer, line(270, 650, 170, 650, 8));
  assert.equal(got.throws.length, 0, 'no throw');
  assert.equal(r.lean, 0, 'no lean');
  assert.equal(got.ticks, leanTicks);
  assert.ok(got.poses.length > poses && r.aimYaw > 0.05, `the aim swung (aimYaw ${r.aimYaw})`);
  // the same drag in the sky swings it the same way (momentum included)
  const a1 = r.aimYaw;
  r.setAim(0);
  stroke(layer, line(270, 200, 170, 200, 8));
  assert.ok(Math.abs(r.aimYaw - a1) < 0.05, `sky ${r.aimYaw} vs ramp ${a1}`);
  // held inside the limit, however far it goes
  r.setAim(0);
  stroke(layer, line(329, 650, -300, 650, 20));
  assert.ok(Math.abs(r.aimYaw) <= r.aimLimit + 1e-9);
  // a flick up from the same place below the tyre still throws (a thumb comes from below)
  r.setAim(0);
  stroke(layer, line(240, 700, 240, 480, 6), 8);
  assert.equal(got.throws.length, 1, 'a flick from below the tyre throws');
  // the tyre itself still leans and flicks
  stroke(layer, line(195, 600, 235, 600, 6));
  assert.ok(r.lean !== 0, 'a drag on the tyre still leans');
  stroke(layer, line(195, 600, 195, 380, 6), 8);
  assert.equal(got.throws.length, 2, 'and a flick on it still throws');
  assert.equal(r.on.onRampDrag, undefined);
});
