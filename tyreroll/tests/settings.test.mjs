// The player's settings record: defaults, what a reduced-motion phone starts with, and bad data in storage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS_KEY, SETTINGS_VERSION, FIELDS, defaultSettings, loadSettings, saveSettings, setSetting, settingFromText } from '../js/game/settings.js';

function store(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, m };
}

test('with nothing stored, shake is full; on a phone that asks for reduced motion it starts off', () => {
  assert.equal(loadSettings(store()).shake, 1);
  assert.equal(loadSettings(store(), { reducedMotion: true }).shake, 0);
  assert.deepEqual(defaultSettings(), { shake: 1, music: 1, effects: 1, ambience: 1, flashes: 1, vibration: 1, motion: 1, textSize: 1, voice: 1 });
  assert.equal(loadSettings(store(), { reducedMotion: true }).music, 1, 'reduced motion says nothing about music');
});

test('music: full unless the player chose otherwise; stored with the shake, each on its own', () => {
  const st = store(), s = loadSettings(st);
  assert.equal(s.music, 1);
  assert.equal(setSetting(st, s, 'music', 0), 0);
  assert.equal(setSetting(st, s, 'shake', 0.5), 0.5);
  assert.deepEqual(loadSettings(st), { shake: 0.5, music: 0, effects: 1, ambience: 1, flashes: 1, vibration: 1, motion: 1, textSize: 1, voice: 1 });
  assert.equal(setSetting(st, s, 'music', 0.5), 0.5);
  assert.deepEqual(loadSettings(st), { shake: 0.5, music: 0.5, effects: 1, ambience: 1, flashes: 1, vibration: 1, motion: 1, textSize: 1, voice: 1 });
  assert.equal(settingFromText('music', '0'), 0);
  assert.equal(settingFromText('music', ''), undefined);
  // a record from before there was music: music takes its default
  assert.deepEqual(loadSettings(store({ [SETTINGS_KEY]: '{"v":1,"shake":0.25}' })), { shake: 0.25, music: 1, effects: 1, ambience: 1, flashes: 1, vibration: 1, motion: 1, textSize: 1, voice: 1 });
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

test('a name that is not a setting is refused, including names every object has', () => {
  const st = store(), s = loadSettings(st);
  for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    assert.equal(setSetting(st, s, name, 0.5), undefined, name);
    assert.ok(!Object.hasOwn(s, name), name + ' was written into the settings');
  }
  assert.deepEqual(Object.keys(s), ['shake', 'music', 'effects', 'ambience', 'flashes', 'vibration', 'motion', 'textSize', 'voice']);
  assert.equal(st.m.size, 0, 'and nothing is stored for it');
  setSetting(st, s, 'shake', NaN); setSetting(st, s, 'shake', '0.5'); setSetting(st, s, 'shake', null);
  assert.equal(st.m.size, 0, 'a value that is not a number stores nothing either (it would freeze the default in)');
  assert.equal(s.shake, 1);
});

test('loading with no options at all (null) gives the ordinary defaults', () => {
  assert.equal(loadSettings(store(), null).shake, 1);
  assert.deepEqual(defaultSettings(null), { shake: 1, music: 1, effects: 1, ambience: 1, flashes: 1, vibration: 1, motion: 1, textSize: 1, voice: 1 });
});

test('only what the player chose is stored: a default they never touched is not frozen in', () => {
  FIELDS.flash = { def: 1, min: 0, max: 1, calm: 0 };       // a second setting, as the settings screen will add
  try {
    const st = store(), s = loadSettings(st, { reducedMotion: true });
    assert.equal(s.flash, 0);
    setSetting(st, s, 'shake', 0.5);
    const rec = JSON.parse(st.m.get(SETTINGS_KEY));
    assert.deepEqual(rec, { v: SETTINGS_VERSION, shake: 0.5 }, 'flash was never chosen, so it is not in the record');
    assert.equal(loadSettings(st).flash, 1, 'reduced motion switched off again: the untouched setting follows it');
    assert.equal(loadSettings(st, { reducedMotion: true }).flash, 0);
    setSetting(st, s, 'flash', 0.25);                       // a second choice is added to the first, not instead of it
    assert.deepEqual(JSON.parse(st.m.get(SETTINGS_KEY)), { v: SETTINGS_VERSION, shake: 0.5, flash: 0.25 });
    // a stored record that is nonsense, or from a newer game, is replaced rather than merged into
    st.m.set(SETTINGS_KEY, '{"v":99,"shake":0.1,"flash":0.9}');
    setSetting(st, s, 'shake', 0.75);
    assert.deepEqual(JSON.parse(st.m.get(SETTINGS_KEY)), { v: SETTINGS_VERSION, shake: 0.75 });
    st.m.set(SETTINGS_KEY, '{"v":1,"shake":"lots","flash":0.9,"old":3}');
    setSetting(st, s, 'shake', 1);
    assert.deepEqual(JSON.parse(st.m.get(SETTINGS_KEY)), { v: SETTINGS_VERSION, shake: 1, flash: 0.9 }, 'bad and unknown fields are dropped');
  } finally { delete FIELDS.flash; }
});

test('a value from the address (?shake=) is a number in range or nothing: an empty one is ignored', () => {
  assert.equal(settingFromText('shake', '0.25'), 0.25);
  assert.equal(settingFromText('shake', '7'), 1);
  assert.equal(settingFromText('shake', '-1'), 0);
  assert.equal(settingFromText('shake', '0'), 0);
  for (const raw of ['', '   ', 'lots', null, undefined, 'NaN', 'Infinity']) assert.equal(settingFromText('shake', raw), undefined, String(raw));
  assert.equal(settingFromText('constructor', '1'), undefined);
});
