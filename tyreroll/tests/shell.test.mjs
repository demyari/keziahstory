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
test('never more than six HUD elements, in any state (1.35: rank, gear, menu, shed, stance, map)', () => {
  const all = { shed: true, stance: true, overlook: true, coldBoot: true, rampButton: true };
  for (const s of SHELL_STATES) assert.ok(hudCount(hudFor(s, all)) <= HUD_CEILING, s);
  assert.equal(HUD_CEILING, 6);
  assert.equal(hudCount(hudFor(SHELL.READY_HILLTOP, all)), 6);
});
test('first-time player (1.35): every button is there from run 0, and the finger prompt with them', () => {
  const h = hudFor(SHELL.READY_HILLTOP, { ftue: true, shed: true, stance: true, coldBoot: true });
  assert.equal(hudCount(h), 6);
  for (const k of ['rank', 'gear', 'menu', 'shed', 'stance', 'map', 'rampButton', 'finger']) assert.equal(h[k], true, k);
});
test('Release Phase 2: no mission card on the pad, in any state, first run or not', () => {
  for (const s of SHELL_STATES) for (const f of [{}, { ftue: true, coldBoot: true }, { watching: true }]) assert.equal(hudFor(s, f).nextCard, false, s);
});
test('the Main Menu (1.35): its own buttons over the hill, nothing of the HUD under it; a sheet over it hides it', () => {
  const h = hudFor(SHELL.READY_HILLTOP, { menu: true, coldBoot: true, ftue: true });
  assert.equal(h.mainMenu, true);
  assert.equal(hudCount(h), 0);
  assert.equal(h.rampButton, false); assert.equal(h.finger, false); assert.equal(h.wordmark, false);
  assert.equal(hudFor(SHELL.READY_HILLTOP, { menu: true, modal: true }).mainMenu, false);
  assert.equal(hudFor(SHELL.READY_HILLTOP, {}).mainMenu, false);
  // the Menu button: on the pad and on a result card, never in two-player
  assert.equal(hudFor(SHELL.READY_HILLTOP, {}).menu, true);
  assert.equal(hudFor(SHELL.RUN_END_ORBIT, {}).menu, true);
  assert.equal(hudFor(SHELL.READY_HILLTOP, { twoPlayer: true }).menu, false);
});
test('rolling: only distance and the pause button', () => {
  const h = hudFor(SHELL.ROLLING_CHASE, { shed: true, stance: true });
  assert.deepEqual(Object.keys(h).filter((k) => h[k]).sort(), ['distance', 'gear']);
});
test('stance chip always on the pad (1.35); shed and map hidden in two-player', () => {
  assert.equal(hudFor(SHELL.READY_HILLTOP, { stance: false }).stance, true);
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

// ---- Release Phase 2: the real overlay in a fake DOM: the Lug-Nut pill, no mission card, no Rank Road ----
async function shellRig(on = {}) {
  const { install } = await import('./lib/fakeDom.mjs');
  const dom = install();
  const { Shell } = await import('../js/ui/shell.js?' + Math.random());
  const root = document.createElement('div');
  document.body.appendChild(root);
  return { s: new Shell({ root, art: {}, on }), dom, root };
}
const all = (n, out = []) => { out.push(n); for (const c of n.children || []) all(c, out); return out; };

test('the top-left pill shows only the Lug-Nut count and opens the Shed on its looks', async () => {
  const calls = [];
  const { s, dom, root } = await shellRig({ onLugNuts: () => calls.push('lug'), onRankRoad: () => calls.push('road') });
  try {
    s.setWallet({ coins: 1234, affordable: true });
    assert.equal(s.rankPill.textContent.trim(), '1,234');
    assert.doesNotMatch(s.rankPill.textContent, /rank/i);
    assert.equal(s.rankPill.getAttribute('aria-label'), 'Lug-Nuts — open Shed cosmetics');
    assert.equal(s.shedDot.hidden, false);
    s.rankPill.click();
    assert.deepEqual(calls, ['lug']);
    for (const gone of ['nextCard', 'roadCard', 'roadScrim', 'openRoad', 'closeRoad', 'setNext', 'endMissions', 'missionList', 'rankBadge']) assert.equal(s[gone], undefined, `${gone} is gone`);
    assert.equal(all(root).filter((n) => /sh-next|sh-road|sh-missions/.test(n.className || '')).length, 0, 'nothing of the missions or the Rank Road in the DOM');
    assert.equal(s.handleBack(), false);
  } finally { dom.uninstall(); }
});

test('the run-end card says the Lug-Nuts earned, with no mission rows', async () => {
  const { s, dom } = await shellRig();
  try {
    s.showEnd({ distance: 180, total: 1250, headline: 'Sweet as', medal: { id: 'gold', name: 'Gold' }, medalArt: '', coins: 21, missions: [{ text: 'old', done: true }] });
    assert.match(s.endCoins.textContent, /\+21 Lug-Nuts/);
    assert.match(s.endScore.textContent, /1,250 pts/);
    assert.equal(all(s.endCard).filter((n) => /sh-mission/.test(n.className || '')).length, 0);
    s.showEnd({ distance: 3, total: 0, coins: 0 });
    assert.match(s.endCoins.textContent, /No Lug-Nuts this time/);
  } finally { dom.uninstall(); }
});

test('Settings has no Active missions heading', async () => {
  const { s, dom } = await shellRig();
  try {
    s.openGear('home', { quick: [], more: [] });
    assert.doesNotMatch(s.gearCard.textContent, /mission/i);
    assert.doesNotMatch(s.gearBtn.getAttribute('aria-label'), /mission/i);
  } finally { dom.uninstall(); }
});

test('review (Phase 2): the About text names no ranks or missions; the Lug-Nut pill is not on a two-player pad', async () => {
  const { readFileSync } = await import('node:fs');
  const about = readFileSync(new URL('../js/ui/aboutSection.js', import.meta.url), 'utf8');
  const texts = [...about.matchAll(/text: '([^']*)'/g)].map((m) => m[1]).join(' | ');
  assert.doesNotMatch(texts, /\brank|mission/i);
  assert.equal(hudFor(SHELL.READY_HILLTOP, { twoPlayer: true }).rank, false, 'nothing to spend in two-player: no pill to tap');
  assert.equal(hudFor(SHELL.READY_HILLTOP, {}).rank, true);
});
