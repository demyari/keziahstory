// node --test tests/ambience.test.mjs — the sound of the place (audio/ambience.js, and its loops in audio/sfx.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gust, swell, seaNear, SheepCalls, BAA_MIN, BAA_MAX, BAA_RANGE, SWELL_S } from '../js/audio/ambience.js';
import { FakeAudioContext } from './lib/fakeAudio.mjs';
import { Sfx } from '../js/audio/sfx.js';

test('the breeze comes and goes slowly, and a wave comes in about every 7.5 s', () => {
  let lo = 1, hi = 0, jump = 0, prev = gust(0);
  for (let t = 0; t < 120; t += 1 / 60) {
    const g = gust(t);
    assert.ok(g >= 0 && g <= 1);
    lo = Math.min(lo, g); hi = Math.max(hi, g);
    jump = Math.max(jump, Math.abs(g - prev)); prev = g;
  }
  assert.ok(hi - lo > 0.4, 'it does come and go');
  assert.ok(jump < 0.02, 'never a jump from one frame to the next (a buzz)');
  assert.ok(swell(SWELL_S / 4) > 0.95 && swell(SWELL_S * 0.75) < 0.05);
  assert.equal(gust(NaN), 0.5); assert.equal(swell(Infinity), 0);
});

test('the sea is heard where the land around is under the water, not inland', () => {
  const coast = (x) => (x < -100 ? -5 : 20);          // the sea to the west of x = -100
  assert.equal(seaNear(coast, 1500, 0, 0), 0, 'far inland: nothing');
  const shore = seaNear(coast, -100, 0, 0), near = seaNear(coast, 0, 0, 0), far = seaNear(coast, 500, 0, 0);
  assert.ok(shore > 0.6, `on the beach ${shore}`);
  assert.ok(near > far && far > 0, `nearer is louder ${near} > ${far}`);
  assert.equal(seaNear(() => -50, 0, 0, 0), 1, 'out at sea: at most 1');
  assert.equal(seaNear(null, 0, 0, 0), 0);
  assert.equal(seaNear(coast, NaN, 0, 0), 0);
  assert.equal(seaNear(() => NaN, 0, 0, 0), 0, 'heights that are not numbers are dry land');
});

test('a sheep calls out now and then: the nearest standing one in earshot, never a dead one, never in a rush', () => {
  let r = 0;
  const calls = new SheepCalls(() => (r = (r + 0.37) % 1));
  const flock = [{ kind: 'sheep', x: 30, z: 0 }, { kind: 'sheep', x: 10, z: 0, dead: true }, { kind: 'cow', x: 2, z: 0 }, { kind: 'sheep', x: 40, z: 5 }];
  const heard = [];
  for (let t = 0; t < 120; t += 1 / 30) { const s = calls.update(1 / 30, flock, 0, 0); if (s) heard.push([t, s]); }
  assert.ok(heard.length >= 120 / BAA_MAX - 1 && heard.length <= 120 / BAA_MIN + 1, `${heard.length} in two minutes`);
  for (const [, s] of heard) assert.equal(s, flock[0]);
  for (let i = 1; i < heard.length; i++) assert.ok(heard[i][0] - heard[i - 1][0] >= BAA_MIN - 0.05);
  // none near enough, none at all, rubbish in: nothing (and no throw)
  const quiet = new SheepCalls(() => 0);
  let any = null;
  for (let t = 0; t < 60; t += 0.5) any = any || quiet.update(0.5, [{ kind: 'sheep', x: BAA_RANGE + 5, z: 0 }], 0, 0) || quiet.update(0.5, [], 0, 0) || quiet.update(NaN, null, NaN, 0);
  assert.equal(any, null);
  // a long stall (the app was away) is one call, not a burst
  const burst = new SheepCalls(() => 0.5);
  let n = 0; for (let i = 0; i < 5; i++) if (burst.update(60, flock, 0, 0)) n++;
  assert.ok(n <= 1, `${n} calls after a stall`);
});

function make() {
  FakeAudioContext.startState = 'running'; FakeAudioContext.failNext = 0;
  return new Sfx({ AudioContextClass: FakeAudioContext });
}

test('the breeze and the sea play on their own level, follow the setting, and go quiet when asked (pause, menus off)', () => {
  const sfx = make();
  assert.ok(sfx.ambBus, 'a bus of its own');
  sfx.ambience(1 / 60, 0, true);
  assert.ok(sfx.breezeGain.gain.target > 0, 'a breeze');
  assert.equal(sfx.seaGain.gain.target, 0, 'no sea inland');
  sfx.ambience(1 / 60, 1, true);
  assert.ok(sfx.seaGain.gain.target > 0, 'the sea on the coast');
  sfx.ambience(1 / 60, 1, false);
  assert.equal(sfx.breezeGain.gain.target, 0); assert.equal(sfx.seaGain.gain.target, 0);
  sfx.setAmbience(0.5);
  assert.equal(sfx.ambBus.gain.target, 0.5);
  sfx.setAmbience(NaN);
  assert.ok(Number.isFinite(sfx.ambBus.gain.target));
  sfx.ambience(NaN, NaN, true);       // (no throw, nothing counted as an error)
  assert.equal(sfx.stats.errors, 0);
  // silence() (pause) stops it too
  sfx.ambience(1 / 60, 1, true); sfx.silence();
  assert.equal(sfx.breezeGain.gain.target, 0); assert.equal(sfx.seaGain.gain.target, 0);
});

test('the ambience survives the context being made again (Android closed it) at the level it was set to', () => {
  const sfx = make();
  sfx.setAmbience(0.5);
  sfx.ctx = null; sfx.ok = false;
  sfx._create();
  assert.equal(sfx.ambBus.gain.value, 0.5);
});

test('the ambience setting covers the sheep too: off, none call; low, they are quieter (review 1)', () => {
  const flock = [{ kind: 'sheep', x: 10, z: 0 }];
  const off = new SheepCalls(() => 0.5);
  let n = 0;
  for (let t = 0; t < 120; t += 0.5) if (off.update(0.5, flock, 0, 0, 0)) n++;
  assert.equal(n, 0, 'setting off: no sheep');
  const sfx = make();
  sfx.ctx.takeStarted();
  sfx.ambientBaa(0);
  assert.equal(sfx.ctx.takeStarted().length, 0, 'level 0 plays nothing');
  sfx.ambientBaa(1);
  assert.equal(sfx.stats.played, 1, 'a background sheep plays');
});
