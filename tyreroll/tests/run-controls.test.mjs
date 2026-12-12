// (1.42) Steer and brake while the tyre rolls: the physics (TyreBody._controls), the shell's run controls and their
// touch handling. Run: node --test tests/run-controls.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';

const PASTURE = { id: 'pasture', name: 'Pasture', mu: 0.55, rollRes: 0.05, restitution: 0.25, stiffness: 2e5, damping: 6e3, sinkage: 0.015, drag: 0, isWater: false };
function makeTerrain(hf, g = PASTURE) {
  const e = 0.05;
  return {
    waterLevel: -1e9, heightAt: (x, z) => hf(x, z), groundAt: () => g,
    sample(x, z, out) {
      const h = hf(x, z), gx = (hf(x + e, z) - hf(x - e, z)) / (2 * e), gz = (hf(x, z + e) - hf(x, z - e)) / (2 * e), l = Math.sqrt(gx * gx + 1 + gz * gz);
      out.h = h; out.nx = -gx / l; out.ny = 1 / l; out.nz = -gz / l; out.ground = g; out.waterY = -Infinity; out.rough = 0; return out;
    },
  };
}
const flat = makeTerrain(() => 0);
const incline = (deg) => { const t = Math.tan(deg * Math.PI / 180); return makeTerrain((x, z) => z * t); };   // (downhill is -Z)
const BIKE = () => buildWheelSpec('roadBike', 'bikeSpoked', 0);
const DUMP = () => buildWheelSpec('dumpTruck', 'tractorSteel', 0);

/** A tyre already rolling at `speed` toward -Z (yaw 0), turned by `yaw` (rad, positive = toward -X) and settled on the ground. */
function rolling(spec, speed, terrain = flat, yaw = 0) {
  const b = new TyreBody(spec);
  const R = spec.outerRadius;
  b.reset({ x: 0, y: terrain.heightAt(0, 0) + R - 0.005, z: 0 }, null, { x: 0, y: 0, z: -speed }, { x: -speed / R, y: 0, z: 0 });
  if (yaw) b._yaw(yaw);
  for (let i = 0; i < 12; i++) b.step(1 / 60, terrain, null);      // (onto the ground first: 0.2 s)
  return b;
}
const run = (b, s, terrain = flat, each = null) => { for (let i = 0, n = Math.round(s * 60); i < n; i++) { if (each) each(b, i / 60); b.step(1 / 60, terrain, null); } };
const state = (b) => [b.px, b.py, b.pz, b.vx, b.vy, b.vz, b.qx, b.qy, b.qz, b.qw, b.Lx, b.Ly, b.Lz];

test('steer 0 and brake 0: the controls are never touched and the roll is the same to the last bit', () => {
  const a = rolling(BIKE(), 8), b = rolling(BIKE(), 8);
  b._controls = () => { throw new Error('_controls ran with no hand on anything'); };
  run(a, 3); run(b, 3);
  const sa = state(a), sb = state(b);
  for (let i = 0; i < sa.length; i++) assert.ok(Math.abs(sa[i] - sb[i]) <= 1e-12, `${i}: ${sa[i]} vs ${sb[i]}`);
  assert.deepEqual([a.steer, a.brake, a._steer, a._brake], [0, 0, 0, 0]);
});

test('_yaw(th > 0) turns LEFT of travel, as seen from behind the tyre', () => {
  const b = new TyreBody(BIKE());
  b.reset({ x: 0, y: 1, z: 0 }, null, { x: 0, y: 0, z: -1 });
  b._yaw(0.1);
  assert.ok(b.vx < 0, 'rolling toward -Z, left is -X');
  b.reset({ x: 0, y: 1, z: 0 }, null, { x: 1, y: 0, z: 0 });
  b._yaw(0.1);
  assert.ok(b.vz < 0, 'rolling toward +X, left is -Z');
});

for (const [name, spec] of [['bike tyre', BIKE], ['dump truck tyre', DUMP]]) {
  test(`steering a ${name}: left goes left of travel, right goes right, both ways round; it stays upright`, () => {
    // toward -Z: left is -X; toward +X (yaw -90 degrees): left is -Z
    for (const [yaw, side] of [[0, (b) => b.px], [-Math.PI / 2, (b) => b.pz]]) {
      const ref = rolling(spec(), 8, flat, yaw); run(ref, 2.5);
      const out = {};
      for (const s of [-1, 1]) {
        const b = rolling(spec(), 8, flat, yaw);
        run(b, 2.5, flat, (t) => { t.steer = s; });
        out[s] = side(b) - side(ref);
        assert.ok(Math.abs(b.uy) < 0.3, `${name} steer ${s}: still upright (axle uy ${b.uy.toFixed(3)})`);
      }
      assert.ok(out[-1] < -0.5, `${name} yaw ${yaw}: left moved it ${out[-1].toFixed(2)} m (want left of travel)`);
      assert.ok(out[1] > 0.5, `${name} yaw ${yaw}: right moved it ${out[1].toFixed(2)} m (want right of travel)`);
    }
  });
}

test('steering is gentle: at 8 m/s a bike tyre held right for 2.5 s turns well under 90 degrees', () => {
  const b = rolling(BIKE(), 8);
  run(b, 2.5, flat, (t) => { t.steer = 1; });
  const turned = Math.atan2(b.vx, -b.vz);
  assert.ok(turned > 0.2 && turned < Math.PI / 2, `turned ${(turned * 180 / Math.PI).toFixed(1)} degrees`);
});

test('braking at speed is a gentle check, not a dead stop; held from 3 m/s on a slope it brings a dump truck to rest', () => {
  for (const spec of [BIKE, DUMP]) {
    const fast = rolling(spec(), 15), ref = rolling(spec(), 15);
    run(fast, 0.2, flat, (t) => { t.brake = 1; }); run(ref, 0.2);
    const lost = ref.stats.speed - fast.stats.speed;
    assert.ok(lost > 0.1 && lost < 1.2, `${spec().name}: lost ${lost.toFixed(2)} m/s in 0.2 s at 15 m/s`);
  }
  const hill = incline(6);
  for (const spec of [BIKE, DUMP]) {
    const b = rolling(spec(), 3, hill), ref = rolling(spec(), 3, hill);
    let tStop = -1;
    run(b, 6, hill, (t, s) => { t.brake = 1; if (tStop < 0 && t.stats.speed < 0.1) tStop = s; });
    run(ref, 6, hill);
    assert.ok(tStop >= 0 && tStop < 3, `${spec().name}: braked to rest at ${tStop} s`);
    assert.ok(b.stats.speed < 0.1, `${spec().name}: and held there (${b.stats.speed.toFixed(3)} m/s)`);
    assert.ok(ref.stats.speed > 2, `${spec().name}: unbraked it is still rolling (${ref.stats.speed.toFixed(2)} m/s)`);
  }
});

test('letting go eases the controls back to exactly 0, and settle() stops them acting', () => {
  const b = rolling(BIKE(), 8);
  run(b, 0.5, flat, (t) => { t.steer = -1; t.brake = 0.5; });
  assert.ok(b._steer < -0.9 && b._brake > 0.45);
  b.steer = 0; b.brake = 0;
  run(b, 1);
  assert.equal(b._steer, 0); assert.equal(b._brake, 0);
  b.steer = 1; b.settle();
  const vx = b.vx; b._controls(0.001);
  assert.equal(b._steer, 0); assert.equal(b.vx, vx, 'nothing turns a settling tyre');
  b.reset({ x: 0, y: 1, z: 0 }); assert.deepEqual([b.steer, b.brake, b._steer, b._brake], [0, 0, 0, 0], 'reset clears them');
});

// ------------------------------------------------------------------------------------------------ the controls
import { SHELL, hudFor, hudCount, HUD_CEILING } from '../js/ui/shellState.js';

test('run controls show only while my own tyre rolls, and are not one of the seven HUD slots', () => {
  assert.equal(hudFor(SHELL.ROLLING_CHASE, {}).runControls, true);
  assert.equal(hudFor(SHELL.ROLLING_CHASE, { watching: true }).runControls, false, 'never on the other player\'s go');
  assert.equal(hudFor(SHELL.ROLLING_CHASE, { rollOver: true }).runControls, false, 'not once my run is over (mpwait)');
  assert.equal(hudFor(SHELL.ROLLING_CHASE, { modal: true }).runControls, false);
  assert.equal(hudFor(SHELL.ROLLING_CHASE, { menu: true }).runControls, false);
  for (const s of [SHELL.READY_HILLTOP, SHELL.SHED_WORKBENCH, SHELL.RIDGE_OVERLOOK, SHELL.RUN_END_ORBIT]) assert.equal(hudFor(s, {}).runControls, false, s);
  assert.equal(HUD_CEILING, 7);
  assert.ok(hudCount(hudFor(SHELL.ROLLING_CHASE, {})) <= HUD_CEILING);
});

async function rig() {
  const { install } = await import('./lib/fakeDom.mjs');
  const dom = install();
  const { Shell } = await import('../js/ui/shell.js?' + Math.random());
  const root = document.createElement('div');
  document.body.appendChild(root);
  return { s: new Shell({ root, art: {}, on: {} }), dom };
}
const press = (dom, btn, type, id) => { const e = new dom.Event(type, { bubbles: true, pointerId: id, button: 0 }); btn.dispatchEvent(e); return e; };

test('two thumbs: left and BRAKE held together, each let go by its own finger; a pause lets go of everything', async () => {
  const { s, dom } = await rig();
  try {
    s.setView(SHELL.ROLLING_CHASE, {});
    assert.equal(s.runBox.classList.contains('is-off'), false, 'shown while rolling');
    assert.deepEqual({ ...s.runInput }, { steer: 0, brake: 0 });
    const d1 = press(dom, s.steerL, 'pointerdown', 1); press(dom, s.brakeBtn, 'pointerdown', 2);
    assert.ok(d1.defaultPrevented, 'no long-press selection');
    assert.deepEqual({ ...s.runInput }, { steer: -1, brake: 1 });
    assert.ok(s.steerL.classList.contains('is-held') && s.brakeBtn.classList.contains('is-held'));
    press(dom, s.steerL, 'pointerup', 2);                       // (another finger's up is not this one's)
    assert.equal(s.runInput.steer, -1);
    press(dom, s.steerL, 'pointerup', 1);
    assert.deepEqual({ ...s.runInput }, { steer: 0, brake: 1 });
    press(dom, s.steerR, 'pointerdown', 3);
    assert.deepEqual({ ...s.runInput }, { steer: 1, brake: 1 });
    press(dom, s.steerL, 'pointerdown', 4);
    assert.equal(s.runInput.steer, 0, 'both sides held: straight on');
    press(dom, s.steerL, 'pointercancel', 4);
    assert.equal(s.runInput.steer, 1);
    const input = s.runInput;
    s.openGear('pause', {});
    assert.deepEqual({ ...s.runInput }, { steer: 0, brake: 0 }, 'paused: nothing held');
    assert.equal(s.runInput, input, 'the same object every frame (rule 10)');
    assert.ok(!s.brakeBtn.classList.contains('is-held'));
    s.closeGear();
    press(dom, s.brakeBtn, 'pointerdown', 5);
    s.setView(SHELL.ROLLING_CHASE, { watching: true });
    assert.equal(s.runBox.classList.contains('is-off'), true, 'hidden while watching');
    assert.equal(s.runInput.brake, 0, 'hidden: let go');
    s.setView(SHELL.ROLLING_CHASE, {});
    press(dom, s.steerR, 'pointerdown', 6);
    window.dispatchEvent(new dom.Event('blur'));
    assert.equal(s.runInput.steer, 0, 'the window lost focus: let go');
    assert.equal(s.steerL.getAttribute('aria-label'), 'Steer left'); assert.equal(s.steerR.getAttribute('aria-label'), 'Steer right');
  } finally { dom.uninstall(); }
});

test('the run controls\' CSS: big enough, clear of the edges, BRAKE solid and the steer buttons faint, only transform and opacity animate', () => {
  const css = readFileSync(new URL('../css/game.css', import.meta.url), 'utf8');
  const sec = css.slice(css.indexOf('1.42: steer and BRAKE'));
  const rule = (sel) => { const m = sec.match(new RegExp('(?:^|\\n)' + sel.replace(/[.]/g, '\\.') + ' \\{([^}]*)\\}')); assert.ok(m, sel); return m[1]; };
  const px = (r, p) => { const m = r.match(new RegExp('(?:^|[;\\s])' + p + ':\\s*([\\d.]+)px')); return m ? +m[1] : 0; };
  const steer = rule('.sh-steer'), brake = rule('.sh-glass.sh-brake');
  assert.ok(px(steer, 'width') >= 60 && px(steer, 'height') >= 60, 'steer 60 x 60');
  assert.ok(px(brake, 'min-height') >= 64 && px(brake, 'min-width') >= 48, 'BRAKE 64 high: the primary action while rolling (rule 20)');
  assert.match(rule('.sh-steer-l'), /left: calc\(var\(--sh-sal\) \+ 14px\)/);
  assert.match(rule('.sh-steer-r'), /right: calc\(var\(--sh-sar\) \+ 14px\)/);
  assert.match(brake, /bottom: var\(--sh-sab\)/);
  assert.match(brake, /opacity: 1;/); assert.match(brake, /background: rgba\(13, 18, 28, 0\.93\)/);
  const op = +steer.match(/opacity: ([\d.]+)/)[1]; assert.ok(op < 0.6, `steer at rest ${op}`);
  let n = 0;
  for (const m of sec.matchAll(/transition:\s*([^;]+);/g)) { n++; for (const part of m[1].replace(/\([^)]*\)/g, '').split(',')) assert.match(part.trim(), /^(transform|opacity|none)\b/, `transition: ${m[1]}`); }
  assert.ok(n >= 4, `saw ${n} transitions`);
  assert.doesNotMatch(sec, /@keyframes/);
  for (const f of ['../js/ui/runControls.js', '../js/physics/tyreBody.js', '../js/ui/shell.js']) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /boost/i, f);
});

test('a controller steers with the left stick or the d-pad and brakes with the left trigger or d-pad down', async () => {
  const { padRun } = await import('../js/game/gamepad.js');
  const btns = (on = {}) => Array.from({ length: 17 }, (_, i) => ({ pressed: !!on[i], value: on[i] ? 1 : 0 }));
  const pad = (x, on) => ({ mapping: 'standard', axes: [x, 0, 0, 0], buttons: btns(on) });
  const out = { steer: 9, brake: 9 };
  assert.equal(padRun([pad(0.1)], out), out);
  assert.deepEqual(out, { steer: 0, brake: 0 }, 'inside the dead zone');
  padRun([pad(-1)], out); assert.equal(out.steer, -1);
  padRun([pad(0.625)], out); assert.ok(Math.abs(out.steer - 0.5) < 1e-9);
  padRun([pad(0, { 15: true, 6: true })], out); assert.deepEqual(out, { steer: 1, brake: 1 });
  padRun([pad(0, { 14: true, 13: true })], out); assert.deepEqual(out, { steer: -1, brake: 1 });
  padRun([null, { mapping: '', axes: [-1], buttons: btns({ 6: true }) }], out); assert.deepEqual(out, { steer: 0, brake: 0 }, 'not a standard pad');
});

test('main.js: the hands reach the tyre before every step of my run, and a braked stop ends the run quietly', () => {
  const src = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  const fn = src.match(/\nfunction applyRunInput\(\) \{\n([\s\S]*?)\n\}\n/);
  assert.ok(fn, 'applyRunInput is there');
  assert.match(fn[1], /state !== 'run' \|\| pauser\.paused \|\| endTimer >= 0 \|\| body\.settling\) \{ body\.steer = 0; body\.brake = 0; heldSteer = 0; heldBrake = 0; return; \}/, 'nothing held when not rolling, paused or over');
  assert.match(fn[1], /shell\.runInput/); assert.match(fn[1], /padRun\(/); assert.match(fn[1], /runKeys\.b/);
  // the frame loop and fastForward (the test hook) both read the hands just before body.step
  assert.equal((src.match(/applyRunInput\(\);\s*\n\s*body\.step\(/g) || []).length, 2);
  const ends = src.match(/\nfunction runEnds\(dt\) \{\n([\s\S]*?)\n\}\n/)[1];
  const braked = ends.indexOf('body.brake > 0.5 && runTime > 1.2');
  assert.ok(braked >= 0 && braked < ends.indexOf('endSay('), 'the braked stop is decided before "out of puff"');
  assert.match(ends, /endTimer = 0\.45; endReason = 'braked';\s*\n\s*if \(!body\.waterState\) body\.settle\(\);\s*\n\s*sfx\.ding\(\);/, 'settled, and heard');
  assert.match(ends, /body\.grounded \|\| body\.waterState === 'floating'/, 'on a deck or a bridge too');
  assert.doesNotMatch(ends, /why && !\(body\.brake/, 'a held brake does not hide "out of puff" (review: a crawl kept the run going)');
  assert.match(fn[1], /sfx\.play\('rubber'/); assert.match(fn[1], /sfx\.play\('swish'/);
  assert.match(src, /rollOver: !!\(f & 1024\)/, 'the shell is told when my roll is over (mpwait)');
  assert.match(src, /SHELL_STATES\.indexOf\(s\) \* 2048 \+ f/, 'the view key leaves room for the new flag');
});

test('review 1.42: the steer keys are the run\'s only while it rolls unpaused with no card over it (the arrows move round the Pause card)', async () => {
  const { runKey } = await import('../js/game/gamepad.js');
  assert.equal(runKey('ArrowLeft', 'ArrowLeft', { state: 'run' }), 'l');
  assert.equal(runKey('KeyD', 'd', { state: 'run' }), 'r');
  assert.equal(runKey('KeyS', 's', { state: 'run' }), 'b');
  assert.equal(runKey('ArrowDown', 'ArrowDown', { state: 'run' }), 'b');
  assert.equal(runKey('ArrowLeft', 'ArrowLeft', { state: 'run', paused: true }), null, 'paused');
  assert.equal(runKey('ArrowRight', 'ArrowRight', { state: 'run', overlay: true }), null, 'a card over the run');
  assert.equal(runKey('ArrowLeft', 'ArrowLeft', { state: 'aim' }), null);
  assert.equal(runKey('KeyA', 'a', { state: 'run', typing: true }), null);
  assert.equal(runKey('Enter', 'Enter', { state: 'run' }), null);
});

test('review 1.42: the brake is no stronger than the grip: held, a tyre still slides down a 50 degree face', () => {
  for (const spec of [BIKE, DUMP]) {
    const hill = incline(50);
    const b = rolling(spec(), 1, hill);
    run(b, 3, hill, (t) => { t.brake = 1; });
    assert.ok(b.stats.speed > 3, `${spec().name}: ${b.stats.speed.toFixed(2)} m/s after 3 s braked on 50 degrees`);
  }
});

test('review 1.42: steer and brake ease in and out the same at any substep (1 - exp(-rate dt), rule 9)', () => {
  const src = readFileSync(new URL('../js/physics/tyreBody.js', import.meta.url), 'utf8');
  assert.match(src, /this\._steer \+= \(ts - this\._steer\) \* \(1 - Math\.exp\(-H \/ STEER_TAU\)\)/);
  assert.match(src, /this\._brake \+= \(tb - this\._brake\) \* \(1 - Math\.exp\(-H \/ BRAKE_TAU\)\)/);
});
