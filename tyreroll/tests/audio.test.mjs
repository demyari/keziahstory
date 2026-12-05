// The sound module must not lose sounds because Android paused the audio, must not hide its own failures,
// and must keep its energy where a phone speaker can play it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeAudioContext } from './lib/fakeAudio.mjs';
import { Sfx } from '../js/audio/sfx.js';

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
  sfx._shot('broken', 0, () => { throw new Error('boom'); });
  assert.equal(sfx.stats.errors, 1);
  assert.match(sfx.stats.lastError, /boom/);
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
