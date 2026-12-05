// Sound, second set: faults an independent review found in the voices, and checks that a sound played from memory
// can actually be heard (connected all the way to the output, at the right moment, at the right loudness).
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeAudioContext, FakeOfflineAudioContext, reaches } from './lib/fakeAudio.mjs';
import { Sfx, RECIPES, lengthOf } from '../js/audio/sfx.js';

const flush = () => new Promise((r) => setTimeout(r, 0));
function fresh({ offline = true } = {}) {
  FakeAudioContext.startState = 'running'; FakeAudioContext.failNext = 0;
  FakeOfflineAudioContext.mode = 'ok'; FakeOfflineAudioContext.plan = null; FakeOfflineAudioContext.asked = 0;
  // (a phone with no offline renderer at all: null would fall back to the global, which Node does not have)
  const sfx = new Sfx({ AudioContextClass: FakeAudioContext, OfflineAudioContextClass: offline ? FakeOfflineAudioContext : null });
  sfx._rand = () => 0.5;
  return sfx;
}
async function warm(which = 'all') {
  const sfx = fresh();
  await sfx.warm(which);
  sfx.ctx.takeStarted();
  return sfx;
}
const DETAIL = ['straw', 'flap', 'swish', 'rattle', 'cans', 'squeak', 'clink', 'sizzle', 'leaves', 'creak', 'warble', 'oink', 'bleat', 'hum', 'quack', 'squawk'];
const voiceOf = (sfx, name) => sfx.voices.filter((v) => v.name === name).sort((a, b) => b.t0 - a.t0)[0];

// ---------------------------------------------------------------- faults

test('after the audio engine is closed and made again, sounds play at once (not at the old clock\'s time)', () => {
  const sfx = fresh({ offline: false });
  sfx.ctx.currentTime = 1200;                    // twenty minutes into a session
  sfx.thud(1); sfx.baa();
  sfx.unlock();                                  // (the first touch of the session)
  const old = sfx.ctx;
  old.state = 'closed';
  for (let i = 0; i < 3; i++) {
    sfx.thud(1); sfx.baa();
    assert.notEqual(sfx.ctx, old, 'a new engine was made');
    sfx.ctx.currentTime += 0.5;
  }
  const starts = sfx.ctx.takeStarted().filter((n) => n.startedAt !== undefined).map((n) => n.startedAt);
  assert.ok(starts.length >= 6, 'every one of them started something');
  assert.ok(Math.max(...starts) < 2, `none was put off to the old clock: latest start ${Math.max(...starts)}`);
  assert.equal(sfx.stats.merged, 0);
  assert.equal(sfx.stats.played, 8);
  for (const v of sfx.voices) assert.equal(v.gain.ctx, sfx.ctx, 'the voices belong to the new engine');
  // and the silent "unlock" sound is made again for the new engine
  const before = sfx.ctx.started.length;
  sfx.unlock();
  assert.equal(sfx.ctx.started.length, before + 1);
});

test('a phone that cannot render offline: a pile of long sounds never silences a score sound, a launch or an explosion', () => {
  const sfx = fresh({ offline: false });
  // the sixteen longest sounds that are not themselves big moments, all within a few hundredths of a second
  const long = Object.keys(RECIPES).filter((n) => RECIPES[n].prio < 3).sort((a, b) => lengthOf(b, 1) - lengthOf(a, 1)).slice(0, 16);
  assert.ok(lengthOf(long[15], 1) > 0.6, `the shortest of them lasts ${lengthOf(long[15], 1).toFixed(2)} s`);
  for (const n of long) { sfx.play(n, 1); sfx.ctx.currentTime += 0.001; }
  sfx.ctx.currentTime += 0.3;
  sfx.ctx.takeStarted();
  const before = sfx.stats.played;
  sfx.ding(1); sfx.whoosh(1); sfx.play('boom', 1);
  assert.equal(sfx.stats.played - before, 3, `played ${sfx.stats.played - before} of 3 (dropped ${sfx.stats.dropped})`);
  assert.ok(sfx.ctx.takeStarted().length >= 4, 'and they made sound');
});

test('sounds played the slow way are still limited, and counted when they are turned away', () => {
  const sfx = fresh({ offline: false });
  let asked = 0;
  for (let round = 0; round < 3; round++) for (const n of DETAIL) { sfx.play(n, 1); asked++; sfx.ctx.currentTime += 0.001; }
  const s = sfx.stats;
  assert.equal(s.played + s.merged + s.dropped + s.culled + s.errors, asked, 'every request is accounted for');
  assert.ok(s.dropped > 0, 'the pile was limited');
  assert.ok(sfx.voicesBusy() <= 16 && sfx.voicesBusy() >= 12, `sounding at once: ${sfx.voicesBusy()}`);
});

test('first use of many sounds at once does not cost the score sound its voice', async () => {
  const sfx = await warm('core');
  const rare = Object.keys(RECIPES).filter((n) => !RECIPES[n].core && RECIPES[n].prio < 3).slice(0, 16);
  assert.equal(rare.length, 16);
  for (const n of rare) { sfx.play(n, 1); sfx.ctx.currentTime += 0.001; }
  await sfx.warm([]);
  sfx.ding(1);
  assert.equal(sfx.stats.dropped, 0);
  assert.equal(voiceOf(sfx, 'ding').src.kind, 'buffer');
});

test('a score ding played the slow way still rises in pitch with its level', () => {
  const freqs = (level) => {
    const sfx = fresh({ offline: false });
    sfx.ctx.takeStarted();
    sfx.ding(level);
    return sfx.ctx.takeStarted().filter((n) => n.kind === 'osc').map((n) => n.frequency.evs[0].v);
  };
  const low = freqs(0), high = freqs(6);
  assert.ok(Math.abs(low[0] - 880) < 1, `level 0 is ${low[0]} Hz`);
  assert.ok(Math.abs(high[0] - 1760) < 2, `level 6 is ${high[0]} Hz, an octave up`);
  assert.ok(Math.abs(high[1] / low[1] - 2) < 0.01, 'the overtone moves with it');
});

test('a voice taken over before its sound had started keeps nothing of that sound\'s place', async () => {
  const sfx = await warm();
  sfx.listener(0, 0, 0, 1, 0);
  // fourteen voices held by big moments
  for (let i = 0; i < 14; i++) { sfx.play('boom', 1); sfx.ctx.currentTime += 0.26; sfx.voices.forEach((v) => { if (v.name === 'boom') v.t1 = 1e9; }); }
  assert.equal(sfx.voices.filter((v) => v.name === 'boom').length, 14);
  // two clinks off to the right; the second is put off a little so that they are heard as two
  sfx.at(9, 0, 0); sfx.play('clink', 1); sfx.play('clink', 1); sfx.here();
  const late = sfx.voices.filter((v) => v.name === 'clink').sort((a, b) => b.t0 - a.t0)[0];
  assert.ok(late.t0 > sfx.ctx.currentTime + 0.03, 'the second clink has not started yet');
  assert.ok(late.pan.pan.valueAt(late.t0) > 0.5);
  // before it starts, two impacts off to the left need the voices
  sfx.ctx.currentTime += 0.01;
  sfx.at(-9, 0, 0); sfx.play('china', 1); sfx.play('glass', 1); sfx.here();
  assert.equal(sfx.stats.stolen, 2);
  for (const name of ['china', 'glass']) {
    const v = voiceOf(sfx, name);
    for (const dt of [0, 0.02, 0.05, 0.2]) assert.ok(v.pan.pan.valueAt(v.t0 + dt) < -0.5, `${name} is on the left ${dt} s in (${v.pan.pan.valueAt(v.t0 + dt)})`);
  }
});

test('a long hiss is not cut short by where in the noise it happened to start', () => {
  const sfx = fresh({ offline: false });
  sfx.ctx.takeStarted();
  sfx.play('douse', 1); sfx.cheer(true);
  const noises = sfx.ctx.takeStarted().filter((n) => n.kind === 'buffer');
  assert.ok(noises.length >= 2);
  for (const n of noises) {
    const room = n.buffer.duration - n.offset, wanted = n.stoppedAt - n.startedAt;
    assert.ok(n.loop || room >= wanted, `asked to play ${wanted.toFixed(2)} s with ${room.toFixed(2)} s of noise left and no loop`);
  }
});

test('the count of sounds in memory does not include renderings thrown away when a sibling failed', async () => {
  FakeAudioContext.startState = 'running'; FakeOfflineAudioContext.mode = 'ok'; FakeOfflineAudioContext.asked = 0;
  FakeOfflineAudioContext.plan = (n) => (n % 5 === 4 ? 'reject' : 'ok');
  const sfx = new Sfx({ AudioContextClass: FakeAudioContext, OfflineAudioContextClass: FakeOfflineAudioContext });
  await sfx.warm('all');
  FakeOfflineAudioContext.plan = null;
  const bank = sfx.bank;
  let kept = 0, bytes = 0;
  for (const name in bank.buf) {
    if (!bank.buf[name]) { assert.equal(bank.state[name], 3); continue; }
    assert.equal(bank.state[name], 2, name);
    for (const level of bank.buf[name]) for (const b of level) { kept++; bytes += b.length * 4; }
  }
  const r = sfx.report().bank;
  assert.ok(r.failed > 0 && r.ready > 0);
  assert.equal(r.buffers, kept);
  assert.equal(bank.bytes, bytes);
});

// ---------------------------------------------------------------- can it be heard?

test('a sound from memory goes through its voice (loudness, then place) to the output', async () => {
  const sfx = await warm();
  sfx.twang(0.8);
  const src = sfx.ctx.takeStarted()[0], v = voiceOf(sfx, 'twang');
  assert.equal(v.src, src);
  assert.deepEqual(src.out, [v.gain], 'the source feeds the voice and nothing else');
  assert.deepEqual(v.gain.out, [v.pan]);
  assert.ok(reaches(v.pan, sfx.oneBus) && reaches(sfx.oneBus, sfx.master) && reaches(sfx.master, sfx.ctx.destination));
  assert.ok(reaches(src, sfx.ctx.destination));
});

test('what is rendered into memory is the whole recipe, at the engine\'s own sample rate', async () => {
  const sfx = await warm();
  let n = 0;
  for (const name in sfx.bank.buf) for (const level of sfx.bank.buf[name]) for (const b of level) {
    n++;
    assert.equal(b.sampleRate, sfx.ctx.sampleRate, name);
    assert.ok(b.sources > 0, name + ' has no sound sources');
    assert.equal(b.heard, b.sources, `${name}: ${b.sources - b.heard} of its ${b.sources} sources never reach the output`);
  }
  assert.ok(n >= Object.keys(RECIPES).length);
});

test('a voice is at the sound\'s loudness when the sound starts, also straight after being taken from another sound', async () => {
  const sfx = await warm();
  sfx.listener(0, 0, 0, 1, 0);
  sfx.at(20, 0, 0); sfx.thud(1); sfx.here();
  const v = voiceOf(sfx, 'thud');
  assert.ok(Math.abs(v.gain.gain.valueAt(v.t0) - 0.5) < 1e-9, `at 20 m it is half as loud (${v.gain.gain.valueAt(v.t0)})`);
  // fill up, then take a voice
  const s2 = await warm();
  for (const n of DETAIL) { s2.play(n, 1); s2.ctx.currentTime += 0.001; }
  const victim = s2.voices.find((x) => x.name === 'straw'), old = victim.src;
  s2.play('boom', 1);
  const now = s2.ctx.currentTime;
  assert.equal(victim.name, 'boom');
  const fade = victim.gain.gain.evs.find((e) => e.kind === 'target' && e.v === 0 && Math.abs(e.t - now) < 1e-9);
  assert.ok(fade, 'the old sound is faded, not chopped');
  assert.ok(old.stoppedAt > now && old.stoppedAt <= now + 0.03, 'and stopped a moment later');
  assert.ok(victim.t0 >= old.stoppedAt, 'the new sound starts after the old one has stopped');
  assert.equal(victim.gain.gain.valueAt(victim.t0), 1, 'and the voice is back at full loudness for it');
});

test('a voice is busy for as long as its sound really lasts, at the pitch it is played at', async () => {
  const sfx = await warm();
  sfx.ding(0);
  const a = voiceOf(sfx, 'ding'), lenA = a.t1 - a.t0, dur = a.src.buffer.duration;
  assert.ok(Math.abs(lenA - (dur + 0.02)) < 1e-6, `${lenA} against a ${dur} s sound`);
  sfx.ctx.currentTime += 5;
  sfx.ding(6);                                   // an octave up: half as long
  const b = voiceOf(sfx, 'ding');
  assert.ok(Math.abs((b.t1 - b.t0) - (dur / 2 + 0.02)) < 1e-6, `${b.t1 - b.t0} at double speed`);
  assert.equal(sfx.voicesBusy(), 1);
  sfx.ctx.currentTime += dur / 2 + 0.03;
  assert.equal(sfx.voicesBusy(), 0);
});

test('a finished sound is disconnected from its voice', async () => {
  const sfx = await warm();
  sfx.thud(1);
  const src = sfx.ctx.takeStarted()[0];
  assert.equal(typeof src.onended, 'function');
  src.onended({ target: src });
  assert.equal(src.out.length, 0);
});

test('played the slow way, a sound is still quieter far away, and counts as a sound in the air', () => {
  const peakOf = (x) => {
    const sfx = fresh({ offline: false });
    sfx.listener(0, 0, 0, 1, 0);
    const from = sfx.ctx.nodes.length;
    sfx.at(x, 0, 0); sfx.play('glass', 0.8); sfx.here();
    assert.equal(sfx.voicesBusy(), 1);
    assert.equal(sfx.stats.live, 1);
    return Math.max(...sfx.ctx.nodes.slice(from).filter((n) => n.kind === 'gain').map((n) => n.gain.peak()));
  };
  const near = peakOf(5), far = peakOf(40);
  assert.ok(Math.abs(far / near - 0.25) < 0.01, `at 40 m it is a quarter as loud as up close (${(far / near).toFixed(3)})`);
});

test('the ninth sound asked for while audio is paused is counted as lost', () => {
  FakeAudioContext.startState = 'suspended';
  const sfx = new Sfx({ AudioContextClass: FakeAudioContext });
  FakeAudioContext.startState = 'running';
  sfx.ctx.resumeMode = 'stay';
  for (let i = 0; i < 9; i++) sfx.play(DETAIL[i], 1);
  assert.equal(sfx.report().waiting, 8);
  assert.equal(sfx.stats.dropped, 1);
});

test('waiting sounds that go stale while audio stays paused are counted as lost by the watchdog', () => {
  FakeAudioContext.startState = 'suspended';
  const sfx = new Sfx({ AudioContextClass: FakeAudioContext });
  FakeAudioContext.startState = 'running';
  sfx.ctx.resumeMode = 'stay';
  let now = 1000; sfx._now = () => now;
  sfx.thud(1); sfx.baa();
  now += 2000;
  sfx.tick();
  assert.equal(sfx.report().waiting, 0);
  assert.equal(sfx.stats.dropped, 2);
});

test('what goes through a left-right panner is turned up to make up for it; without panners nothing is', () => {
  const sfx = fresh();
  assert.ok(Math.abs(sfx.oneBus.gain.value - Math.SQRT2) < 1e-9);
  const post = sfx.loopPan.out[0];
  assert.ok(Math.abs(post.gain.value - Math.SQRT2) < 1e-9, 'the rolling and wind loops too');
  class NoPan extends FakeAudioContext {}
  NoPan.prototype.createStereoPanner = undefined;
  const plain = new Sfx({ AudioContextClass: NoPan });
  assert.equal(plain.oneBus.gain.value, 1);
  assert.equal(plain.loopOut.out[0].gain.value, 1);
});

test('score and result sounds are never placed in the world, and leave the place as it was', async () => {
  const sfx = await warm();
  sfx.listener(0, 0, 0, 1, 0);
  sfx.at(200, 0, 0);
  sfx.ding(2); sfx.cheer(); sfx.cheer(true);
  for (const name of ['ding', 'cheer', 'cheerBig']) {
    const v = voiceOf(sfx, name);
    assert.ok(v, name);
    assert.ok(v.gain.gain.valueAt(v.t0) > 0.8, `${name} is at full loudness (${v.gain.gain.valueAt(v.t0)})`);
    assert.equal(v.pan.pan.valueAt(v.t0), 0, name + ' is in the middle');
  }
  sfx.thud(1);
  assert.ok(voiceOf(sfx, 'thud').gain.gain.valueAt(voiceOf(sfx, 'thud').t0) < 0.1, 'the place set before them still holds');
});

test('if one rendering of a sound fails, none of its renderings is kept and it is played the slow way', async () => {
  FakeAudioContext.startState = 'running'; FakeOfflineAudioContext.mode = 'ok'; FakeOfflineAudioContext.asked = 0;
  FakeOfflineAudioContext.plan = (n) => (n === 1 ? 'reject' : 'ok');      // the second of thud's three levels
  const sfx = new Sfx({ AudioContextClass: FakeAudioContext, OfflineAudioContextClass: FakeOfflineAudioContext });
  await sfx.warm(['thud']);
  FakeOfflineAudioContext.plan = null;
  assert.equal(sfx.bank.state.thud, 3);
  assert.equal(sfx.bank.buf.thud, null);
  sfx.ctx.takeStarted();
  sfx.thud(1);
  assert.equal(sfx.stats.live, 1);
  assert.ok(sfx.ctx.takeStarted().some((n) => n.kind === 'osc'));
});
