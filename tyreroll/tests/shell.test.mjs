import test from 'node:test';
import assert from 'node:assert/strict';
import { SHELL, SHELL_STATES, ShellMachine, hudFor, hudCount, HUD_CEILING, shellOf, TRANSITIONS } from '../js/ui/shellState.js';
import { critStep, SHELL_OMEGA, SHELL_MOVE_S, readyOffsets } from '../js/render/cameraRig.js';

test('five shell states, each with somewhere to go', () => {
  assert.deepEqual(SHELL_STATES, ['READY_HILLTOP', 'SHED_WORKBENCH', 'RIDGE_OVERLOOK', 'ROLLING_CHASE', 'RUN_END_ORBIT']);
  for (const s of SHELL_STATES) assert.ok(TRANSITIONS[s].length > 0, s);
});
test('the machine refuses moves that are not allowed', () => {
  const m = new ShellMachine();
  const seen = [];
  m.onChange = (n, p) => seen.push(`${p}>${n}`);
  assert.equal(m.go(SHELL.RUN_END_ORBIT), false);
  assert.equal(m.state, SHELL.READY_HILLTOP);
  assert.equal(m.go(SHELL.SHED_WORKBENCH), true);
  assert.equal(m.go(SHELL.RIDGE_OVERLOOK), false);       // shed -> map must go via the pad
  assert.equal(m.go(SHELL.READY_HILLTOP), true);
  assert.equal(m.go(SHELL.ROLLING_CHASE), true);
  assert.equal(m.go(SHELL.RUN_END_ORBIT), true);
  assert.equal(m.go(SHELL.READY_HILLTOP), true);          // ROLL AGAIN
  assert.deepEqual(seen, ['READY_HILLTOP>SHED_WORKBENCH', 'SHED_WORKBENCH>READY_HILLTOP', 'READY_HILLTOP>ROLLING_CHASE', 'ROLLING_CHASE>RUN_END_ORBIT', 'RUN_END_ORBIT>READY_HILLTOP']);
});
test('never more than five HUD elements, in any state, with everything unlocked', () => {
  const all = { shed: true, stance: true, overlook: true, coldBoot: true, rampButton: true };
  for (const s of SHELL_STATES) assert.ok(hudCount(hudFor(s, all)) <= HUD_CEILING, s);
  assert.equal(hudCount(hudFor(SHELL.READY_HILLTOP, all)), 5);
});
test('first-time player: zero buttons, only the finger prompt', () => {
  const h = hudFor(SHELL.READY_HILLTOP, { ftue: true, shed: true, stance: true, coldBoot: true });
  assert.equal(hudCount(h), 0);
  assert.equal(h.finger, true);
  assert.equal(h.rampButton, false);
});
test('rolling: only distance and the pause button', () => {
  const h = hudFor(SHELL.ROLLING_CHASE, { shed: true, stance: true });
  assert.deepEqual(Object.keys(h).filter((k) => h[k]).sort(), ['distance', 'gear']);
});
test('stance chip only when unlocked; shed and map hidden in two-player', () => {
  assert.equal(hudFor(SHELL.READY_HILLTOP, { stance: false }).stance, false);
  const mp = hudFor(SHELL.READY_HILLTOP, { shed: true, twoPlayer: true });
  assert.equal(mp.shed, false); assert.equal(mp.map, false);
});
test('game states map onto shell states', () => {
  assert.equal(shellOf('aim'), SHELL.READY_HILLTOP);
  assert.equal(shellOf('run'), SHELL.ROLLING_CHASE);
  assert.equal(shellOf('result'), SHELL.RUN_END_ORBIT);
  assert.equal(shellOf('shed'), SHELL.SHED_WORKBENCH);
  assert.equal(shellOf('overlook'), SHELL.RIDGE_OVERLOOK);
});
test('critically damped camera spring: 0.55 s gets most of the way, never overshoots, frame-rate independent', () => {
  const run = (n) => { const v = [0], dt = 0.6 / n; let x = 0, max = 0; for (let i = 0; i < n; i++) { x = critStep(x, 10, v, 0, SHELL_OMEGA, dt); max = Math.max(max, x); } return { x, max }; };
  const a = run(36), b = run(18), c = run(12);       // 60, 30 and 20 frames a second over 0.6 s
  const at = (() => { const v = [0]; let x = 0; for (let i = 0; i < 33; i++) x = critStep(x, 10, v, 0, SHELL_OMEGA, SHELL_MOVE_S / 33); return x; })();
  assert.ok(at > 9.5, at);
  assert.ok(a.x > 9.5 && a.x < 10, a.x);
  assert.ok(a.max <= 10 + 1e-9);
  assert.ok(Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.x - c.x) < 1e-6);
});
test('ready view (1.34): 4.8 m behind and 3.6 m above the pad for a car tyre', () => {
  assert.deepEqual(readyOffsets(0.35), { back: 4.8, up: 3.6 });
  const big = readyOffsets(1.6);
  assert.ok(big.back > 4.8 && big.up > 3.6);
});
test('under a sheet of its own (the 1v1 lobby) the shell shows nothing to tap (review 1.31)', () => {
  const all = { shed: true, stance: true, overlook: true, rampButton: true };
  assert.equal(hudCount(hudFor(SHELL.READY_HILLTOP, { ...all, modal: true })), 0);
  assert.equal(hudFor(SHELL.READY_HILLTOP, { ...all, modal: true }).rampButton, false);
  assert.ok(hudCount(hudFor(SHELL.READY_HILLTOP, all)) > 0);
});

test('the gear card opened without a mode still closes (capture 1.31: it stayed up through the run)', async () => {
  const { Shell } = await import('../js/ui/shell.js');
  const node = () => ({ hidden: true, inert: false, style: {}, textContent: '', classList: { add() {}, remove() {} }, offsetWidth: 0, querySelector: () => null, contains: () => true, replaceChildren() {} });
  const s = { gearTitle: node(), gearRun: node(), aboutBox: node(), gearCard: node(), gearScrim: node(), refreshGear() {}, forceCloseSettings: Shell.prototype.forceCloseSettings };
  Shell.prototype.openGear.call(s, undefined, {});
  assert.equal(s.gearCard.hidden, false);
  assert.equal(Shell.prototype.closeGear.call(s), true);
  assert.equal(s.gearCard.hidden, true);
});
