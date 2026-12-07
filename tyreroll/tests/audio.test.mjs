// The sound module must not lose sounds because Android paused the audio, must not hide its own failures,
// and must keep its energy where a phone speaker can play it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeAudioContext, FakeOfflineAudioContext } from './lib/fakeAudio.mjs';
import { Sfx, RECIPES, lengthOf } from '../js/audio/sfx.js';

const flush = () => new Promise((r) => setTimeout(r, 0));
function make(startState = 'running') {
  FakeAudioContext.startState = startState; FakeAudioContext.failNext = 0;
  const sfx = new Sfx({ AudioContextClass: FakeAudioContext });
  FakeAudioContext.startState = 'running';
  if (sfx.ctx) sfx.ctx.takeStarted();
  return sfx;
}

test('a sound plays when the context is running', () => {
  const sfx = make();
  sfx.thud(0.6);
  assert.ok(sfx.ctx.takeStarted().length >= 1);
  assert.equal(sfx.stats.played, 1);
});

test('a sound asked for while audio is suspended asks for audio back and plays when it returns', async () => {
  const sfx = make('suspended');
  sfx.thud(0.6);
  assert.equal(sfx.ctx.resumeCalls, 1, 'resume was asked for');
  assert.equal(sfx.ctx.takeStarted().length, 0, 'nothing can play yet');
  await flush();
  assert.equal(sfx.ctx.state, 'running');
  assert.ok(sfx.ctx.takeStarted().length >= 1, 'the waiting sound played once audio came back');
  assert.equal(sfx.stats.played, 1);
  assert.equal(sfx.stats.late, 1);
});

test('a waiting sound that has gone stale is counted as dropped, not played late', async () => {
  const sfx = make('suspended');
  sfx.ctx.resumeMode = 'stay';
  let now = 1000;
  sfx._now = () => now;
  sfx.thud(0.6);
  now += 900;                       // audio comes back nearly a second later: a thud now would be wrong
  sfx.ctx._set('running');
  assert.equal(sfx.ctx.takeStarted().length, 0);
  assert.equal(sfx.stats.dropped, 1);
  assert.equal(sfx.stats.played, 0);
});

test('a refused resume is caught and counted', async () => {
  const sfx = make('interrupted');
  sfx.ctx.resumeMode = 'reject';
  sfx.ensureRunning('test');
  sfx.unlock();
  await flush(); await flush();
  assert.ok(sfx.stats.resumeFails >= 1);
  assert.equal(sfx.ctx.state, 'interrupted');
});

test('the context is asked to resume when its state changes away from running', async () => {
  const sfx = make();
  sfx.ctx.resumeMode = 'stay';
  sfx.ctx._set('suspended');
  assert.ok(sfx.ctx.resumeCalls >= 1);
});

test('the once-a-second watchdog brings a suspended context back, and leaves a running one alone', async () => {
  const sfx = make();
  for (let i = 0; i < 200; i++) sfx.tick(1 / 60);
  assert.equal(sfx.ctx.resumeCalls, 0);
  sfx.ctx.resumeMode = 'stay'; sfx.ctx._set('suspended');
  const before = sfx.ctx.resumeCalls;
  sfx.ctx.resumeMode = 'ok';
  for (let i = 0; i < 70; i++) sfx.tick(1 / 60);
  assert.ok(sfx.ctx.resumeCalls > before);
  await flush();
  assert.equal(sfx.ctx.state, 'running');
});

test('the watchdog does not fight a page that is hidden', () => {
  const sfx = make('suspended');
  sfx.ctx.resumeMode = 'stay';
  sfx.setVisible(false);
  const before = sfx.ctx.resumeCalls;
  for (let i = 0; i < 200; i++) sfx.tick(1 / 60);
  assert.equal(sfx.ctx.resumeCalls, before);
});

test('a value that is not a number still makes a sound, and is counted', () => {
  const sfx = make();
  sfx.thud(NaN); sfx.clang(undefined); sfx.splash(Infinity); sfx.twang(NaN);
  assert.ok(sfx.ctx.takeStarted().length >= 4);
  assert.equal(sfx.stats.errors, 0, sfx.stats.lastError);
  sfx.rolling(NaN, 'pasture', false, NaN); sfx.wind(NaN);
  assert.equal(sfx.stats.errors, 0, sfx.stats.lastError);
});

test('an error inside a sound is counted and kept, not hidden', () => {
  const sfx = make();
  RECIPES.broken = { gap: 0, prio: 2, make: () => { throw new Error('boom'); } };
  try {
    sfx.play('broken', 1);
    assert.equal(sfx.stats.errors, 1);
    assert.match(sfx.stats.lastError, /boom/);
    assert.equal(sfx.stats.played, 0);
  } finally { delete RECIPES.broken; }
});

test('if audio could not be created, the next request tries again', () => {
  FakeAudioContext.failNext = 1; FakeAudioContext.startState = 'running';
  const sfx = new Sfx({ AudioContextClass: FakeAudioContext });
  assert.equal(sfx.ok, false);
  sfx.ensureRunning('gesture');
  assert.equal(sfx.ok, true);
  sfx.ctx.takeStarted();
  sfx.thud(0.5);
  assert.ok(sfx.ctx.takeStarted().length >= 1);
});

test('everything passes a high-pass filter before the compressor, so bass a phone cannot play does not duck the rest', () => {
  const sfx = make();
  const hp = sfx.master.out[0];
  assert.equal(hp.kind, 'biquad'); assert.equal(hp.type, 'highpass');
  assert.ok(hp.frequency.value >= 100 && hp.frequency.value <= 160);
  assert.equal(hp.out[0].kind, 'compressor');
  assert.equal(hp.out[0].out[0], sfx.ctx.destination);
});

test('muting is not counted as a failure, and nothing plays', () => {
  const sfx = make();
  sfx.setMuted(true);
  sfx.thud(0.5);
  assert.equal(sfx.ctx.takeStarted().length, 0);
  assert.equal(sfx.stats.dropped, 0);
});

test('report() describes the audio for the diagnostics panel', () => {
  const sfx = make();
  sfx.thud(0.5);
  const r = sfx.report();
  assert.equal(r.state, 'running'); assert.equal(r.sampleRate, 48000); assert.equal(r.played, 1);
  assert.ok('dropped' in r && 'errors' in r && 'resumes' in r && 'outputLatencyMs' in r);
});

// ---------------------------------------------------------------- one-shots from memory, voices, position (5.2 steps 4 and 5)
// A phone that can render offline: every one-shot is rendered once and then played from memory.
async function warm(startState = 'running') {
  FakeAudioContext.startState = startState; FakeAudioContext.failNext = 0; FakeOfflineAudioContext.mode = 'ok';
  const sfx = new Sfx({ AudioContextClass: FakeAudioContext, OfflineAudioContextClass: FakeOfflineAudioContext });
  FakeAudioContext.startState = 'running';
  if (sfx.warm) await sfx.warm('all');
  sfx._rand = () => 0.5;
  sfx.ctx.takeStarted();
  return sfx;
}
const nodesNow = (sfx) => sfx.ctx.nodes.length;

test('five sheep hit in the same instant make three bleats, not one and not five', async () => {
  const sfx = await warm();
  for (let i = 0; i < 5; i++) sfx.baa();
  assert.equal(sfx.stats.played, 3);
  const starts = sfx.ctx.takeStarted().map((n) => n.startedAt).sort((a, b) => a - b);
  assert.equal(starts.length, 3, 'one source each');
  assert.ok(starts[1] - starts[0] >= 0.03 && starts[2] - starts[1] >= 0.03, 'spread out, so they are heard as three: ' + starts);
  assert.ok(starts[2] - starts[0] < 0.25, 'but still at the moment it happened');
  assert.equal(sfx.stats.dropped, 0, 'the two that were folded in are not counted as lost');
});

test('hitting a fence does no synthesis at the moment of impact: one buffer source, no new buffer, no oscillators', async () => {
  const sfx = await warm();
  const nodes = nodesNow(sfx), bufs = sfx.ctx.buffersMade || 0;
  sfx.twang(0.8);
  const started = sfx.ctx.takeStarted();
  assert.equal(started.length, 1);
  assert.equal(started[0].kind, 'buffer');
  assert.equal((sfx.ctx.buffersMade || 0) - bufs, 0, 'the 1.4 s string is not computed again');
  assert.ok(nodesNow(sfx) - nodes <= 1, 'only the source is new: ' + (nodesNow(sfx) - nodes) + ' nodes made');
  sfx.crack(0.8); sfx.play('glass', 1);
  assert.equal(sfx.ctx.takeStarted().length, 2, 'crack and glass are one source each too');
});

test('before a sound is in memory it is played as a recipe, and counted as such; afterwards from memory', async () => {
  FakeAudioContext.startState = 'running'; FakeOfflineAudioContext.mode = 'ok';
  const sfx = new Sfx({ AudioContextClass: FakeAudioContext, OfflineAudioContextClass: FakeOfflineAudioContext });
  sfx.ctx.takeStarted();
  sfx.play('geyser', 1);                               // (not one of the sounds rendered at start-up)
  const first = sfx.ctx.takeStarted();
  assert.ok(first.length >= 2 && first.some((n) => n.kind === 'osc'), 'the recipe itself was played');
  assert.equal(sfx.stats.played, 1); assert.equal(sfx.stats.live, 1);
  await sfx.warm([]);                                  // (wait for whatever is being rendered)
  sfx.ctx.currentTime += 5;
  sfx.play('geyser', 1);
  const second = sfx.ctx.takeStarted();
  assert.equal(second.length, 1); assert.equal(second[0].kind, 'buffer');
  assert.equal(sfx.stats.live, 1, 'the second time it came from memory');
});

test('a phone that cannot render offline still plays every sound, as recipes', async () => {
  for (const mode of ['throw', 'reject']) {
    FakeOfflineAudioContext.mode = mode;
    const sfx = new Sfx({ AudioContextClass: FakeAudioContext, OfflineAudioContextClass: FakeOfflineAudioContext });
    await sfx.warm('core');
    FakeOfflineAudioContext.mode = 'ok';
    sfx.ctx.takeStarted();
    sfx.thud(0.8); sfx.twang(0.8); sfx.play('glass', 1);
    assert.equal(sfx.stats.played, 3, mode);
    assert.equal(sfx.stats.live, 3, mode);
    assert.ok(sfx.ctx.takeStarted().length >= 6, mode);
    assert.ok(sfx.report().bank.failed > 0, mode + ': the failure is on show');
    assert.equal(sfx.report().bank.ready, 0, mode);
    assert.equal(sfx.stats.errors, 0, 'and it is not counted as a sound that failed to play');
  }
  FakeOfflineAudioContext.mode = 'ok';
});

test('no more than 16 one-shots sound at once, and the ones cut short are the least important, oldest first', async () => {
  const sfx = await warm();
  const detail = ['straw', 'flap', 'swish', 'rattle', 'cans', 'squeak', 'clink', 'sizzle', 'leaves', 'creak', 'warble', 'oink', 'bleat', 'hum', 'quack', 'squawk'];
  for (const n of detail) { sfx.play(n, 1); sfx.ctx.currentTime += 0.001; }
  assert.equal(sfx.voicesBusy(), 16);
  const first = sfx.voices.find((v) => v.name === 'straw'), src = first.src;
  sfx.play('boom', 1);
  assert.equal(sfx.voicesBusy(), 16);
  assert.equal(sfx.stats.stolen, 1); assert.equal(sfx.stats.dropped, 0);
  assert.ok(src.stoppedAt !== undefined && src.stoppedAt - sfx.ctx.currentTime < 0.03, 'the oldest detail sound was faded out');
  assert.equal(first.name, 'boom');
  assert.ok(first.t0 >= sfx.ctx.currentTime + 0.015, 'the new sound starts once the old one has faded');
  // fill every voice with big moments: a detail sound then has nowhere to go and is counted as lost, not hidden
  const sfx2 = await warm();
  for (let i = 0; i < 16; i++) { sfx2.play('boom', 1); sfx2.ctx.currentTime += 0.26; sfx2.voices.forEach((v) => { if (v.name) v.t1 = 1e9; }); }
  sfx2.play('leaves', 1);
  assert.equal(sfx2.stats.dropped, 1);
  assert.equal(sfx2.voices.filter((v) => v.name === 'boom').length, 16, 'no explosion was cut for a rustle');
  sfx2.play('thud', 1);
  assert.equal(sfx2.stats.dropped, 2, 'an impact does not cut an explosion either');
  sfx2.ding(1);
  assert.equal(sfx2.stats.dropped, 2); assert.equal(sfx2.stats.stolen, 1, 'a score sound takes the oldest explosion');
});

test('a sound that is still called for every frame (the plane overhead) is one sound, not a pile of them', async () => {
  const sfx = await warm();
  for (let i = 0; i < 60; i++) { sfx.play('plane', 0.5); sfx.ctx.currentTime += 1 / 60; }
  assert.equal(sfx.stats.played, 2, 'once at the start and once 0.7 s later');
  assert.equal(sfx.stats.merged, 58);
});

test('intensity picks the nearest rendering and sets the loudness', async () => {
  const sfx = await warm();
  const bufOf = (k) => { sfx.ctx.currentTime += 1; sfx.thud(k); return sfx.ctx.takeStarted()[0]; };
  const soft = bufOf(0.2), mid = bufOf(0.7), hard = bufOf(1);
  assert.notEqual(soft.buffer, mid.buffer); assert.notEqual(mid.buffer, hard.buffer);
  assert.ok(soft.buffer.duration < hard.buffer.duration, 'a hard landing rings longer');
  const gainOf = (name, k) => { sfx.ctx.currentTime += 1; sfx.play(name, k); return sfx.voices.find((x) => x.name === name && x.t0 > sfx.ctx.currentTime - 0.01).gain.gain.last; };
  // a recipe whose loudness follows intensity, rendered at 0.8: 1 is louder, 0.2 much quieter
  assert.ok(Math.abs(gainOf('glass', 0.8) - 1) < 1e-9);
  assert.ok(gainOf('glass', 1) > 1.1 && gainOf('glass', 0.2) < 0.5);
  // a recipe that ignores intensity is full at 1 and turned down below it
  assert.ok(Math.abs(gainOf('boom', 1) - 1) < 1e-9); assert.ok(gainOf('boom', 0.6) < 0.75);
  // the plane's loudness is its nearness
  assert.ok(Math.abs(gainOf('plane', 0.12) - 0.15) < 1e-9);
});

test('where a sound is: quieter with distance, to the side it is on, and not started at all beyond earshot', async () => {
  const sfx = await warm();
  const heard = (x, z, name = 'glass') => {
    sfx.ctx.currentTime += 1;
    sfx.at(x, 0, z).play(name, name === 'glass' ? 0.8 : 1); sfx.here();      // (glass is rendered at 0.8: no change of loudness)
    const v = sfx.voices.find((q) => q.name === name && q.t0 > sfx.ctx.currentTime - 0.01);
    return v ? { g: v.gain.gain.last, pan: v.pan.pan.last } : null;
  };
  sfx.listener(0, 0, 0, 1, 0);                         // camera at the origin, its right-hand side along +x
  const near = heard(0, -5), far = heard(0, -60), right = heard(30, -1), left = heard(-30, -1);
  assert.ok(Math.abs(near.g - 1) < 1e-9 && near.pan === 0, 'close by: full volume, in the middle');
  assert.ok(far.g < 0.2 && far.g > 0.1, 'sixty metres off is about a sixth as loud: ' + far.g);
  assert.ok(right.pan > 0.5 && right.pan <= 0.75, 'to the right: ' + right.pan);
  assert.ok(left.pan < -0.5 && left.pan >= -0.75, 'to the left: ' + left.pan);
  assert.equal(Math.abs(right.pan), Math.abs(left.pan));
  const played = sfx.stats.played;
  assert.equal(heard(0, -400), null, 'too far to hear: not started');
  assert.equal(sfx.stats.played, played); assert.equal(sfx.stats.culled, 1); assert.equal(sfx.stats.dropped, 0);
  const bang = heard(0, -400, 'boom');
  assert.ok(bang && bang.g >= 0.12 - 1e-9 && bang.g < 0.2, 'an explosion is heard from anywhere');
  // turn the camera round: what was on the right is now on the left
  sfx.listener(0, 0, 0, -1, 0);
  assert.ok(heard(30, -1).pan < -0.5);
  // not placed, or no camera known: full volume in the middle
  sfx.ctx.currentTime += 1; sfx.play('glass', 0.8);
  const plain = sfx.voices.find((q) => q.name === 'glass' && q.t0 > sfx.ctx.currentTime - 0.01);
  assert.ok(Math.abs(plain.gain.gain.last - 1) < 1e-9); assert.equal(plain.pan.pan.last, 0);
  // score sounds are never in the world
  sfx.ctx.currentTime += 1; sfx.at(500, 0, 0).ding(1);
  const ding = sfx.voices.find((q) => q.name === 'ding');
  assert.ok(Math.abs(ding.gain.gain.last - 1) < 1e-9, 'a ding asked for while a place is set is still at full volume');
  assert.equal(sfx._placed, true, 'and the place is still set for what follows');
  sfx.at(NaN, 0, 0); assert.equal(sfx._placed, false, 'a place that is not a number is no place');
});

test('a sound kept while audio was paused still comes from where it happened', async () => {
  const sfx = await warm('suspended');
  sfx.listener(0, 0, 0, 1, 0);
  sfx.at(40, 0, 0).play('glass', 1); sfx.here();
  assert.equal(sfx.stats.played, 0);
  await flush();
  assert.equal(sfx.stats.played, 1); assert.equal(sfx.stats.late, 1);
  const v = sfx.voices.find((q) => q.name === 'glass');
  assert.ok(v.gain.gain.last < 0.3 && v.pan.pan.last > 0.5);
  assert.equal(sfx._placed, false, 'and what is asked for next is not put there too');
});

test('repeats of a sound differ: another rendering, a slightly different pitch and loudness', async () => {
  const sfx = await warm();
  let n = 0; const seq = [0.1, 0.9, 0.3, 0.7, 0.2, 0.8, 0.6, 0.4];
  sfx._rand = () => seq[n++ % seq.length];
  const got = [];
  for (let i = 0; i < 6; i++) { sfx.ctx.currentTime += 1; sfx.twang(0.8); const s = sfx.ctx.takeStarted()[0]; got.push({ buf: s.buffer, rate: s.playbackRate.value }); }
  assert.equal(new Set(got.map((g) => g.buf)).size, 3, 'three renderings of the twang, used in turn');
  for (let i = 1; i < got.length; i++) assert.notEqual(got[i].buf, got[i - 1].buf, 'never the same one twice running');
  assert.ok(new Set(got.map((g) => g.rate)).size >= 4);
  for (const g of got) assert.ok(g.rate > Math.pow(2, -1 / 12) && g.rate < Math.pow(2, 1 / 12), 'within a semitone: ' + g.rate);
  // a tune is not detuned, and the ding's pitch is its level
  sfx.ctx.currentTime += 1; sfx.ding(0); const d0 = sfx.ctx.takeStarted()[0].playbackRate.value;
  sfx.ctx.currentTime += 1; sfx.ding(6); const d6 = sfx.ctx.takeStarted()[0].playbackRate.value;
  assert.equal(d0, 1); assert.ok(Math.abs(d6 - 2) < 1e-9);
});

test('every recipe ends inside the length it is rendered at, and none is rendered much longer than it lasts', () => {
  const sfx = make();
  for (const name of Object.keys(RECIPES)) {
    const rec = RECIPES[name];
    for (const k of rec.lv || [0.8]) {
      const len = lengthOf(name, k);
      assert.ok(len > 0.05 && len < 3.6, name + ' ' + len);
      let worst = 0;
      for (let i = 0; i < 25; i++) {
        const before = sfx.ctx.nodes.length;
        rec.make(sfx, 0, k);
        for (const nd of sfx.ctx.nodes.slice(before)) if (nd.stoppedAt > worst) worst = nd.stoppedAt;
        sfx.ctx.nodes.length = before;
      }
      assert.ok(worst <= len + 1e-9, `${name} at ${k}: runs to ${worst.toFixed(3)} s but is rendered for ${len.toFixed(3)} s`);
      assert.ok(len - worst < 0.45, `${name} at ${k}: rendered for ${len.toFixed(3)} s but only lasts ${worst.toFixed(3)} s`);
    }
  }
});

test('the rolling sound is where the tyre is', () => {
  const sfx = make();
  sfx.listener(0, 0, 0, 1, 0);
  sfx.tyreAt(40, 0, -1); sfx.rolling(12, 'pasture', false, 0.4);
  assert.ok(sfx.loopOut.gain.target < 0.3 && sfx.loopPan.pan.target > 0.5);
  sfx.tyreAt(0, 0, -6); sfx.rolling(12, 'pasture', false, 0.4);
  assert.equal(sfx.loopOut.gain.target, 1); assert.equal(sfx.loopPan.pan.target, 0);
  sfx.tyreAt(NaN, 0, 0); sfx.rolling(12, 'pasture', false, 0.4);
  assert.equal(sfx.loopOut.gain.target, 1, 'no known place: as before');
});

test('report() says what is in memory and how busy the voices are', async () => {
  const sfx = await warm();
  const r = sfx.report();
  assert.equal(r.bank.can, true); assert.equal(r.bank.failed, 0);
  assert.equal(r.bank.ready, Object.keys(RECIPES).length);
  assert.ok(r.bank.buffers >= r.bank.ready && r.bank.mb > 1);
  sfx.thud(0.5); sfx.play('glass', 1);
  assert.equal(sfx.report().voices, 2); assert.equal(sfx.report().maxVoices, 32);      // (16 from memory and 16 played live)
  for (const k of ['merged', 'culled', 'stolen', 'live']) assert.ok(k in r, k);
});

test('slow motion pitches the world\'s sounds down while it lasts; the card, the chime and the tunes keep their pitch', async () => {
  const sfx = await warm();
  sfx._rand = () => 0.5;                                      // (no random detune: the pitch is the pitch asked for)
  sfx.ctx.currentTime += 1; sfx.thud(0.8); const r1 = sfx.ctx.takeStarted()[0].playbackRate.value;
  sfx.timePitch = 0.7;
  sfx.ctx.currentTime += 1; sfx.thud(0.8); const r2 = sfx.ctx.takeStarted()[0].playbackRate.value;
  assert.ok(Math.abs(r2 / r1 - 0.7) < 1e-9, `a thud in slow motion: ${r2} against ${r1}`);
  sfx.ctx.currentTime += 1; sfx.ding(0); assert.equal(sfx.ctx.takeStarted()[0].playbackRate.value, 1, 'the ding is the interface: not slowed');
  sfx.ctx.currentTime += 1; sfx.ui('record'); const ui = sfx.ctx.takeStarted(); assert.ok(ui.length && ui.every((s) => s.playbackRate.value === 1), 'the card\'s sounds are not slowed');
  for (const bad of [NaN, 0, -1, 5]) { sfx.timePitch = bad; sfx.ctx.currentTime += 1; sfx.thud(0.8); const r = sfx.ctx.takeStarted()[0].playbackRate.value; assert.ok(r >= 0.5 * r1 - 1e-9 && r <= r1 + 1e-9, `timePitch ${bad} gives ${r}`); }
});

test('held silent (another Android app has the sound) stays silent when the context has to be made again', () => {
  const sfx = make();
  sfx.setHeld(true);
  sfx.ctx.state = 'closed';
  sfx.ensureRunning('test');
  assert.equal(sfx.master.gain.value, 0, 'the new engine starts silent while held');
  sfx.setHeld(false);
  assert.ok(sfx.held === false);
});
