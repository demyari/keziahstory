// The settings screen's logic: the new settings, what each choice on the screen means, vibration (when, how strong,
// how often) and screen flashes (how strong, how often). The screen itself is checked in Chromium.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, SETTING_ROWS, loadSettings, defaultSettings, setSetting, choiceFor, settingFromText } from '../js/game/settings.js';
import { Haptics, HAPTIC_KINDS, MIN_GAP_MS, MAX_PER_SECOND } from '../js/game/haptics.js';
import { FlashLimiter, FLASH_GAP_MS } from '../js/game/flashes.js';

const mem = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };

test('the new settings: sound effects, flashes, vibration and motion, with calm defaults for a phone that asks', () => {
  for (const k of ['effects', 'flashes', 'vibration', 'motion', 'shake', 'music']) assert.ok(FIELDS[k], k);
  const d = defaultSettings();
  assert.deepEqual([d.effects, d.flashes, d.vibration, d.motion], [1, 1, 1, 1]);
  const c = defaultSettings({ reducedMotion: true });
  assert.equal(c.motion, 0, 'reduced motion asked for: less motion');
  assert.equal(c.shake, 0);
  assert.ok(c.flashes < 1, 'and softer flashes');
  assert.equal(c.effects, 1); assert.equal(c.vibration, 1);
  // a record written before these settings existed keeps working, and gets the new ones at their defaults
  const s = mem({ 'tyreroll.settings': JSON.stringify({ v: 1, shake: 0.5 }) });
  const got = loadSettings(s);
  assert.equal(got.shake, 0.5); assert.equal(got.effects, 1); assert.equal(got.motion, 1);
  assert.equal(setSetting(s, got, 'vibration', 0), 0);
  assert.equal(loadSettings(s).vibration, 0, 'stored');
  assert.equal(loadSettings(s).shake, 0.5, 'and nothing else changed');
  assert.equal(settingFromText('flashes', '0'), 0);
});

test('every row of the screen: a setting, two or three choices in range, short labels, and every value shows as one', () => {
  const seen = new Set();
  for (const row of SETTING_ROWS) {
    assert.ok(FIELDS[row.field], row.field); assert.ok(!seen.has(row.field)); seen.add(row.field);
    assert.ok(row.label && row.label.length <= 16, row.label);
    assert.ok(row.choices.length >= 2 && row.choices.length <= 3);
    const f = FIELDS[row.field];
    for (const [label, v] of row.choices) { assert.ok(label.length <= 8, label); assert.ok(v >= f.min && v <= f.max); }
    // (the values a choice can be, and anything in between, show as the nearest choice)
    for (let v = f.min; v <= f.max; v += 0.05) { const i = choiceFor(row, v); assert.ok(i >= 0 && i < row.choices.length); }
    for (const [, v] of row.choices) assert.equal(row.choices[choiceFor(row, v)][1], v);
  }
  for (const k of ['effects', 'music', 'shake', 'flashes', 'vibration', 'motion']) assert.ok(seen.has(k), `${k} is on the screen`);
});

function hap(opts = {}) {
  const sent = [];
  let t = 1000;
  const h = new Haptics({ backend: (prim, scale) => sent.push([prim, scale]), now: () => t, ...opts });
  return { h, sent, at: (ms) => { t = ms; } };
}

test('vibration: each kind of moment has its own feel, scaled; nothing when it is off or the phone cannot', () => {
  const { h, sent, at } = hap();
  for (const k of Object.keys(HAPTIC_KINDS)) { at(1000 + sent.length * 1000); assert.equal(h.play(k, 1), true, k); }
  assert.equal(sent.length, Object.keys(HAPTIC_KINDS).length);
  for (const [prim, scale] of sent) { assert.equal(typeof prim, 'string'); assert.ok(scale > 0 && scale <= 1); }
  at(99000); assert.equal(h.play('nonsense', 1), false);
  h.strength = 0; at(100000); assert.equal(h.play('land', 1), false, 'off');
  const none = new Haptics({ backend: null, now: () => 0 });
  assert.equal(none.supported, false); assert.equal(none.play('land', 1), false);
  assert.equal(hap().h.supported, true);
});

test('vibration: levels far enough apart to be felt, a soft bump is not felt at all, and the setting turns it down', () => {
  const { h, sent, at } = hap();
  const levels = [0.2, 0.5, 1].map((k, i) => { at(10000 + i * 1000); h.play('land', k); return sent[sent.length - 1][1]; });
  assert.ok(levels[1] / levels[0] >= 1.4 && levels[2] / levels[1] >= 1.4, `levels ${levels}`);
  const n = sent.length;
  at(20000); assert.equal(h.play('land', 0.05), false, 'too small to bother the hand');
  assert.equal(sent.length, n);
  h.strength = 0.6; at(21000); h.play('land', 1);
  assert.ok(sent[sent.length - 1][1] < levels[2], 'light is lighter');
  for (const bad of [NaN, -1, Infinity, '1']) { at(30000 + sent.length * 1000); assert.equal(h.play('land', bad), false, String(bad)); }
});

test('vibration: never closer than the least gap, never more than a handful a second, and a broken bridge breaks nothing', () => {
  const { h, sent, at } = hap();
  let t = 0;
  for (let i = 0; i < 400; i++) { t += 16; at(t); h.play('land', 1); }
  const times = []; // (re-run with a record of when each went)
  const r = hap(); let u = 0;
  for (let i = 0; i < 400; i++) { u += 16; r.at(u); if (r.h.play(i % 2 ? 'land' : 'hit', 1)) times.push(u); }
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= MIN_GAP_MS);
  for (let i = MAX_PER_SECOND; i < times.length; i++) assert.ok(times[i] - times[i - MAX_PER_SECOND] >= 1000, 'no more than that in any second');
  assert.ok(sent.length > 10, 'but it does go on');
  const was = console.error; console.error = () => {};
  try {
    const b = new Haptics({ backend: () => { throw new Error('bridge gone'); }, now: () => 5000 });
    assert.equal(b.play('land', 1), false);
  } finally { console.error = was; }
});

test('screen flashes: no more than three a second, and the setting softens or stops them', () => {
  const f = new FlashLimiter();
  assert.ok(FLASH_GAP_MS >= 334);
  const shown = [];
  for (let t = 0; t < 3000; t += 16) { const v = f.level(0.9, 1, t); if (v > 0) shown.push(t); }
  for (let i = 1; i < shown.length; i++) assert.ok(shown[i] - shown[i - 1] >= FLASH_GAP_MS);
  assert.ok(shown.length >= 8, 'flashes asked for still come, spaced out');
  const g = new FlashLimiter();
  assert.equal(g.level(0.8, 0, 0), 0, 'off');
  assert.ok(Math.abs(g.level(0.8, 0.5, 1000) - 0.4) < 1e-9, 'soft: half as strong');
  assert.equal(g.level(0.8, 1, 1100), 0, 'too soon');
  assert.equal(g.level(5, 1, 2000), 1, 'never past white');
  assert.equal(g.level(NaN, 1, 3000), 0);
});

test('text size: never bigger than the screen can hold (the layouts need 640 x 360 CSS px)', async () => {
  const { textZoom, UI_MIN_W, UI_MIN_H } = await import('../js/game/settings.js');
  assert.deepEqual([UI_MIN_W, UI_MIN_H], [640, 360]);
  assert.equal(textZoom(1, 915, 412), 1);
  const z = textZoom(1.5, 915, 412);
  assert.ok(z > 1 && z <= 412 / 360 + 1e-9, 'a common phone: as big as fits, not 1.5');
  assert.ok(915 / z >= 640 && 412 / z >= 360);
  assert.equal(textZoom(1.5, 1280, 720), 1.5, 'a tablet: the full size');
  assert.equal(textZoom(1.25, 640, 360), 1, 'the smallest phone: no room, normal size');
  assert.equal(textZoom(1.5, 412, 915), Math.min(1.5, 412 / 360), 'portrait: the short side counts as the width');
  for (const bad of [NaN, -1, 0, 9]) { const v = textZoom(bad, 915, 412); assert.ok(v >= 1 && v <= 1.5, String(bad)); }
  assert.equal(textZoom(1.5, 0, 0), 1, 'no size known yet: normal');
});
