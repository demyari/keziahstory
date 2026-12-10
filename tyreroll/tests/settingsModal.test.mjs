// Settings must never trap the player (playtest bug, 2026-12-10). Two parts:
//  1. the modal's own logic (ui/settingsModal.js): every setting toggled in every state the card can open over, with
//     a setting that throws, and each of the four ways out: the card always closes and the input comes back as it was;
//  2. the real overlay (ui/shell.js) in a small fake DOM: the ✕, the backdrop, Escape and Android's Back each close it,
//     even when the game's own handler throws, and the closed backdrop no longer takes touches.
// Run: node --test tests/settingsModal.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { install } from './lib/fakeDom.mjs';
import { SettingsModal, SETTINGS_EXITS, RETURN_STATES, returnStateOf, inputModeFor, guard } from '../js/ui/settingsModal.js';

const SETTINGS = ['music', 'voice', 'vibration', 'slingshot', 'graphics', 'sandbox', 'careerReset', 'sfx', 'ambience', 'shake', 'flashes', 'motion', 'textSize', 'turns', 'ramp'];

/** A modal wired to a fake game that records what it did. */
function rig({ throwOn = null, hideThrows = false, restoreThrows = false } = {}) {
  const log = { shown: 0, hidden: 0, resumed: 0, input: [], settings: [] };
  const m = new SettingsModal({
    show: () => { log.shown++; },
    hide: () => { log.hidden++; if (hideThrows) throw new Error('hide broke'); },
    input: { off: () => log.input.push('off'), restore: (rs) => { if (restoreThrows) throw new Error('touch broke'); log.input.push(inputModeFor(rs)); } },
    resume: () => { log.resumed++; },
  });
  const set = (k, v) => m.run(k, () => { if (throwOn === k || throwOn === '*') throw new Error(k + ' broke'); log.settings.push(k + '=' + v); });
  return { m, log, set };
}

test('the state under the card is the real one (never "SETTINGS"), and opening twice keeps it', () => {
  assert.equal(returnStateOf({ state: 'aim' }), 'READY_HILLTOP');
  assert.equal(returnStateOf({ state: 'shed' }), 'SHED_WORKBENCH');
  assert.equal(returnStateOf({ state: 'overlook' }), 'RIDGE_OVERLOOK');
  assert.equal(returnStateOf({ state: 'run', paused: true }), 'PAUSED_ROLL');
  assert.equal(returnStateOf({ state: 'result' }), 'RUN_END_ORBIT');
  const { m } = rig();
  m.open('home', 'SHED_WORKBENCH');
  m.open('home', 'SETTINGS');               // (a second open, as a double tap would)
  m.open('home', 'READY_HILLTOP');
  assert.equal(m.returnState, 'SHED_WORKBENCH');
  assert.equal(m.forceClose('x'), 'SHED_WORKBENCH');
});

test('every setting, in every state, with every way out: Settings closes and the input comes back', () => {
  for (const under of RETURN_STATES) {
    for (const exit of SETTINGS_EXITS) {
      for (const throwOn of [null, ...SETTINGS]) {
        const { m, log, set } = rig({ throwOn });
        const err = console.error; console.error = () => {};
        try {
          m.open(under === 'PAUSED_ROLL' ? 'pause' : 'home', under);
          for (const k of SETTINGS) for (const v of [0, 1, 2]) assert.doesNotThrow(() => set(k, v), `${k} must not throw out of the card`);
          assert.equal(m.isOpen, true);
          m.exit(exit);
        } finally { console.error = err; }
        assert.equal(m.isOpen, false, `${under} ${exit} ${throwOn}: closed`);
        assert.equal(log.hidden, 1);
        assert.equal(log.input[log.input.length - 1], inputModeFor(under), `${under} ${exit}: input back`);
        assert.equal(log.resumed, under === 'PAUSED_ROLL' ? 1 : 0, `${under} ${exit}: a paused run carries on when its card closes`);
      }
    }
  }
});

test('a broken view or a broken touch layer still ends with the card closed', () => {
  for (const o of [{ hideThrows: true }, { restoreThrows: true }, { hideThrows: true, restoreThrows: true }]) {
    const { m } = rig(o);
    const err = console.error; console.error = () => {};
    try { m.open('pause', 'PAUSED_ROLL'); assert.doesNotThrow(() => m.exit('x')); } finally { console.error = err; }
    assert.equal(m.isOpen, false);
    assert.equal(m.returnState, null);
  }
  assert.equal(guard('x', () => { throw new Error('no'); }, 7, () => {}), 7);
  assert.equal(guard('x', () => 3), 3);
});

test('input modes: aim on the pad, roll in a paused run, the shed\'s own, nothing on the end card', () => {
  assert.equal(inputModeFor('READY_HILLTOP'), 'aim');
  assert.equal(inputModeFor('PAUSED_ROLL'), 'run');
  assert.equal(inputModeFor('SHED_WORKBENCH'), 'shed');
  assert.equal(inputModeFor('RIDGE_OVERLOOK'), 'off');
  assert.equal(inputModeFor('RUN_END_ORBIT'), 'off');
  assert.equal(inputModeFor('READY_HILLTOP', { aimReady: false }), 'off');
});

// ---- the real overlay ----
async function shellRig(on = {}) {
  const dom = install();
  const { Shell } = await import('../js/ui/shell.js?' + Math.random());
  const root = document.createElement('div');
  document.body.appendChild(root);
  const calls = [];
  const s = new Shell({ root, art: {}, on: { onSettingsExit: (mode, why) => calls.push(why), ...on } });
  return { s, dom, calls };
}
const model = { missions: [], quick: [{ key: 'music', label: 'Music', options: [['Off', 0], ['On', 1]], value: 1 }], more: [] };

for (const exit of SETTINGS_EXITS) {
  for (const mode of ['home', 'pause']) {
    test(`overlay: ${exit} closes the ${mode} card, and the closed backdrop takes no touches`, async () => {
      const { s, dom, calls } = await shellRig({ onSettingsExit: () => { throw new Error('the game\'s handler broke'); } });
      const err = console.error; console.error = () => {};
      try {
        s.openGear(mode, model);
        assert.equal(s.gearCard.hidden, false); assert.equal(s.gearScrim.hidden, false);
        assert.notEqual(s.gearScrim.style.pointerEvents, 'none', 'open: the backdrop catches taps');
        if (exit === 'x') assert.equal(s.gearCard.querySelector('.sh-close').click(), true);
        else if (exit === 'backdrop') assert.equal(s.gearScrim.click(), true);
        else if (exit === 'escape') assert.equal(dom.key('Escape').defaultPrevented, true);
        else assert.equal(s.handleBack(), true);
      } finally { console.error = err; dom.uninstall(); }
      assert.equal(s.gearMode, null, 'closed');
      assert.equal(s.gearCard.hidden, true); assert.equal(s.gearScrim.hidden, true);
      assert.equal(s.gearScrim.style.pointerEvents, 'none');
      assert.equal(s.gearCard.classList.contains('is-in'), false);
      void calls;
    });
  }
}

test('overlay: the game hears which way out was taken, the pause card included (it must resume the run)', async () => {
  const { s, dom, calls } = await shellRig();
  try {
    for (const exit of SETTINGS_EXITS) {
      s.openGear('pause', model);
      if (exit === 'x') s.gearCard.querySelector('.sh-close').click();
      else if (exit === 'backdrop') s.gearScrim.click();
      else if (exit === 'escape') dom.key('Escape');
      else s.handleBack();
    }
    assert.deepEqual(calls, SETTINGS_EXITS);
    // nothing open: Escape is left to the game, and Back says it did nothing
    const e = dom.key('Escape');
    assert.equal(e.defaultPrevented, false);
    assert.equal(s.handleBack(), false);
  } finally { dom.uninstall(); }
});

test('overlay: a setting whose handler throws leaves the card working, and a second open keeps one card', async () => {
  const { s, dom } = await shellRig({ onSetting: () => { throw new Error('music broke'); } });
  const err = console.error; console.error = () => {};
  try {
    s.openGear('home', model);
    const opt = s.gearCard.querySelector('.sh-seg-opt');
    assert.doesNotThrow(() => opt.click());
    s.openGear('home', model);
    assert.equal(s.gearMode, 'home');
    s.gearCard.querySelector('.sh-close').click();
    assert.equal(s.gearCard.hidden, true);
  } finally { console.error = err; dom.uninstall(); }
});

test('the ✕ is a 48 px button above the card\'s scrolling body', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../css/game.css', import.meta.url), 'utf8');
  const rule = /\.sh-gearcard \.sh-close\s*\{([^}]*)\}/.exec(css);
  assert.ok(rule, 'a rule of its own');
  assert.match(rule[1], /z-index:\s*\d+/);
  assert.match(rule[1], /pointer-events:\s*auto/);
  assert.match(rule[1], /min-width:\s*48px/); assert.match(rule[1], /min-height:\s*48px/);
});

test('a card that cannot be built is never left half open: the input comes back and Settings is closed', () => {
  const calls = [];
  const m = new SettingsModal({
    show: () => { throw new Error('gearModel broke'); },
    hide: (why) => calls.push('hide:' + why),
    input: { off: () => calls.push('off'), restore: (rs) => calls.push('restore:' + rs) },
    log: () => {},
  });
  m.open('home', 'READY_HILLTOP');
  assert.equal(m.isOpen, false, 'not left open with nothing on screen');
  assert.equal(calls[calls.length - 1], 'restore:READY_HILLTOP', 'the touch layer is back');
  assert.ok(calls.includes('hide:show-failed'));
});

test('closing gives the input of the state the game is in now (a run that ended under the card), and every way out is heard', () => {
  let now = 'PAUSED_ROLL';
  for (const ex of SETTINGS_EXITS) {
    const calls = [];
    const m = new SettingsModal({ now: () => now, sound: () => calls.push('pop'), input: { restore: (rs) => calls.push('restore:' + rs) }, log: () => {} });
    now = 'PAUSED_ROLL';
    m.open('home', 'PAUSED_ROLL');               // (a two-player run: the card opens over it, it cannot pause)
    now = 'RUN_END_ORBIT';                        // the run ended while the card was open
    m.exit(ex);
    assert.deepEqual(calls, ['pop', 'restore:RUN_END_ORBIT'], ex);
  }
  const quiet = [];
  const m = new SettingsModal({ sound: () => quiet.push('pop'), show: () => { throw new Error('x'); }, log: () => {} });
  m.open('home', 'READY_HILLTOP');
  assert.deepEqual(quiet, [], 'a card that never showed makes no closing sound');
});
