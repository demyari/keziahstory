// The page's side of the Android app: the haptics bridge it prefers (AndroidBridge), hits felt as hard as they were,
// and the sound suspended while the app is away. The Kotlin side is built by Gradle; how it feels in the hand is for
// the player to say.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Haptics, nativeHaptics, BRIDGE_CALL, HAPTIC_KINDS } from '../js/game/haptics.js';
import { impactFeel, impactBuzz, IMPULSE_FULL } from '../js/game/timeFx.js';
import { FakeAudioContext } from './lib/fakeAudio.mjs';
import { Sfx } from '../js/audio/sfx.js';

function bridge() {
  const calls = [];
  return { calls, AndroidBridge: { hapticTick: (s) => calls.push(['tick', s]), hapticLaunch: (s) => calls.push(['launch', s]), hapticImpact: (k) => calls.push(['impact', k]), hapticsSupported: () => true },
    TyreHaptics: { supported: () => true, play: (p, s) => calls.push(['old', p, s]) } };
}

test('haptics: AndroidBridge is preferred to TyreHaptics, and every kind of moment goes to one of its three calls', () => {
  const w = bridge();
  let t = 0;
  const h = new Haptics({ backend: nativeHaptics(w), now: () => (t += 1000) });
  for (const kind of Object.keys(HAPTIC_KINDS)) assert.ok(BRIDGE_CALL[kind], kind);
  h.play('throw', 1); h.play('ui', 1); h.play('hit', 0.9);
  assert.deepEqual(w.calls.map((c) => c[0]), ['launch', 'tick', 'impact']);
  assert.ok(!w.calls.some((c) => c[0] === 'old'));
});

test('haptics: an impact is sent at its own strength (not one of three levels), under the Vibration setting', () => {
  const w = bridge();
  let t = 0;
  const h = new Haptics({ backend: nativeHaptics(w), now: () => (t += 1000) });
  h.play('hit', 0.62);
  h.strength = 0.5;
  h.play('hit', 0.62);
  assert.ok(Math.abs(w.calls[0][1] - 0.62) < 1e-9, String(w.calls[0][1]));
  assert.ok(Math.abs(w.calls[1][1] - 0.31) < 1e-9, String(w.calls[1][1]));
  h.strength = 0;
  assert.equal(h.play('hit', 1), false);
});

test('haptics: without AndroidBridge the older bridge is used, and with neither nothing (never navigator.vibrate)', () => {
  const w = bridge();
  delete w.AndroidBridge;
  let t = 0;
  const h = new Haptics({ backend: nativeHaptics(w), now: () => (t += 1000) });
  h.play('hit', 1);
  assert.deepEqual(w.calls[0].slice(0, 2), ['old', 'click']);
  let buzzed = 0;
  assert.equal(nativeHaptics({ navigator: { vibrate: () => { buzzed++; } } }), null);
  assert.equal(buzzed, 0);
  assert.equal(nativeHaptics({ AndroidBridge: { ...bridge().AndroidBridge, hapticsSupported: () => false } }), null, 'a phone with no vibrator');
});

test('hits: felt as hard as the collision was (impulse, else the speed it sent the thing at)', () => {
  const f = impactFeel('sheepHit', {});
  const soft = impactBuzz(f, { impulse: 20 }), hard = impactBuzz(f, { impulse: IMPULSE_FULL * 2 });
  assert.ok(soft < hard, `${soft} < ${hard}`);
  assert.equal(hard, f.buzz);
  assert.ok(soft >= 0.45 * f.buzz - 1e-9);
  assert.ok(impactBuzz(impactFeel('letterboxLaunched', {}) || { buzz: 0.6 }, { speed: 2 }) < impactBuzz({ buzz: 0.6 }, { speed: 20 }));
  assert.equal(impactBuzz(f, {}), f.buzz, 'no measure: its kind\'s strength');
  assert.equal(impactBuzz(null, { impulse: 1 }), 0);
});

test('sound: hidden (the app paused) suspends the audio context; shown again resumes it', async () => {
  FakeAudioContext.startState = 'running'; FakeAudioContext.failNext = 0;
  const sfx = new Sfx({ AudioContextClass: FakeAudioContext });
  sfx.ensureRunning('test');
  const c = sfx.ctx;
  sfx.setVisible(false);
  await Promise.resolve(); await Promise.resolve();
  assert.equal(c.suspendCalls, 1);
  assert.equal(c.state, 'suspended');
  assert.equal(c.resumeCalls, 0, 'hidden: it does not ask for the sound back by itself');
  sfx.setVisible(true);
  await Promise.resolve(); await Promise.resolve();
  assert.equal(c.state, 'running');
});
