// The player's settings record: defaults, what a reduced-motion phone starts with, and bad data in storage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS_KEY, SETTINGS_VERSION, FIELDS, defaultSettings, loadSettings, saveSettings, setSetting } from '../js/game/settings.js';

function store(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, m };
}

test('with nothing stored, shake is full; on a phone that asks for reduced motion it starts off', () => {
  assert.equal(loadSettings(store()).shake, 1);
  assert.equal(loadSettings(store(), { reducedMotion: true }).shake, 0);
  assert.deepEqual(defaultSettings(), { shake: 1 });
});

test('what the player chose is kept, and wins over the reduced-motion default', () => {
  const st = store(), s = loadSettings(st, { reducedMotion: true });
  assert.equal(setSetting(st, s, 'shake', 0.5), 0.5);
  assert.equal(loadSettings(st, { reducedMotion: true }).shake, 0.5);
  assert.equal(loadSettings(st).shake, 0.5);
  assert.equal(JSON.parse(st.m.get(SETTINGS_KEY)).v, SETTINGS_VERSION);
});

test('values are held to their range, and nonsense is not stored', () => {
  const st = store(), s = loadSettings(st);
  assert.equal(setSetting(st, s, 'shake', 7), 1);
  assert.equal(setSetting(st, s, 'shake', -2), 0);
  assert.equal(setSetting(st, s, 'shake', NaN), 0, 'not a number: the setting stays as it was');
  assert.equal(setSetting(st, s, 'shake', '0.5'), 0, 'a string is not a number');
  assert.equal(setSetting(st, s, 'nothing', 1), undefined);
  assert.ok(!('nothing' in s));
});

test('bad data in storage gives the defaults and never throws', () => {
  for (const raw of ['', 'not json', 'null', '[]', '7', '{"v":1,"shake":"lots"}', '{"v":1,"shake":null}', '{"shake":0.2}', '{"v":0,"shake":0.2}', `{"v":${SETTINGS_VERSION + 1},"shake":0.2}`]) {
    assert.equal(loadSettings(store({ [SETTINGS_KEY]: raw })).shake, 1, raw);
  }
  assert.equal(loadSettings(store({ [SETTINGS_KEY]: '{"v":1,"shake":55}' })).shake, 1, 'out of range is clamped');
  assert.equal(loadSettings(store({ [SETTINGS_KEY]: '{"v":1,"shake":0.25,"old":3}' })).shake, 0.25, 'unknown fields are ignored');
  const broken = { getItem() { throw new Error('no storage'); }, setItem() { throw new Error('no storage'); } };
  assert.equal(loadSettings(broken).shake, 1);
  assert.equal(saveSettings(broken, { shake: 0.5 }), false);
  const s = loadSettings(broken);
  assert.equal(setSetting(broken, s, 'shake', 0.5), 0.5, 'the setting still changes for this session');
});

test('a record from before a setting existed takes that setting\'s default', () => {
  const s = loadSettings(store({ [SETTINGS_KEY]: '{"v":1}' }), { reducedMotion: true });
  assert.equal(s.shake, FIELDS.shake.calm);
});
