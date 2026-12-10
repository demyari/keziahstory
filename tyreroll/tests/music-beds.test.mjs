// 1.33: NZ's recorded chase (cruise and overdrive beds, crossfaded), the speed-up on beds, the recorded run-finish
// stinger, the dud's record-slow, and the Japanese and Nepali chase tunes made only when the game goes there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeAudioContext, FakeOfflineAudioContext, reaches } from './lib/fakeAudio.mjs';
import { Sfx } from '../js/audio/sfx.js';
import { Music, BED_GAIN } from '../js/audio/music.js';
import { RECORD_RATE, RECORD_SECS } from '../js/audio/musicDirector.js';
import { themeOf, ROLL_SONG } from '../js/audio/songs.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const BEDS = { menu: 'm.mp3', roll: 'assets/audio/music_nz_cruise.mp3', rollOd: 'assets/audio/music_nz_overdrive.mp3', finish: 'assets/audio/stinger_run_finish.mp3' };
const SECS = { 'm.mp3': 20, [BEDS.roll]: 32, [BEDS.rollOd]: 48, [BEDS.finish]: 4.83 };

async function rig({ beds = BEDS, fail = [] } = {}) {
  FakeAudioContext.startState = 'running'; FakeAudioContext.failNext = 0; FakeOfflineAudioContext.mode = 'ok';
  const sfx = new Sfx({ AudioContextClass: FakeAudioContext });
  sfx._OAC = FakeOfflineAudioContext;
  const asked = [];
  const loadBed = (url, ctx) => { asked.push(url); return fail.includes(url) ? Promise.reject(new Error('404')) : Promise.resolve(ctx.createBuffer(2, Math.round(SECS[url] * 1000), 1000)); };
  const music = new Music(sfx, { volume: 1, sync: true, beds, loadBed });
  await music.whenReady();
  await new Promise((r) => setTimeout(r, 0));
  const sig = { scene: 'aim', speed: 0, air: false, fire: false, water: false, combo: 0, area: 'awhitu' };
  const step = (secs, dt = 1 / 60) => { for (let t = 0; t < secs - 1e-9; t += dt) { sfx.ctx.currentTime += dt; music.update(dt, sig); } };
  return { sfx, music, sig, step, ctx: sfx.ctx, asked };
}
const bedSrc = (ctx) => ctx.takeStarted().filter((s) => s.kind === 'buffer' && s.buffer && s.buffer.sampleRate === 1000);

test('NZ: the cruise and overdrive beds start together on the pad and crossfade when the tyre goes into overdrive', async () => {
  const { music, sig, step, ctx, asked } = await rig();
  assert.deepEqual(asked.sort(), Object.values(BEDS).sort(), 'all four files are fetched');
  ctx.takeStarted();
  step(0.3);
  const d = music.deck;
  assert.equal(d.song, 'roll'); assert.equal(d.bed, true);
  const started = bedSrc(ctx);
  assert.equal(started.length, 2, 'cruise and overdrive');
  assert.equal(started[0].startedAt, started[1].startedAt, 'in step');
  assert.ok(started.every((s) => s.loop));
  assert.ok(near(d.gain[0].gain.target, BED_GAIN.roll), 'cruise up');
  assert.equal(d.gain[1].gain.target, 0, 'overdrive silent');
  assert.equal(d.trim.gain.value, 0.5, 'the pad: half volume');
  assert.equal(music.lp.frequency.target, 550);
  assert.ok(reaches(started[1], music.out));
  // the flick: cruise at full volume, 1.0x
  sig.scene = 'roll'; sig.speed = 10; step(1);
  assert.equal(d.trim.gain.target, 1);
  assert.equal(music.report().od, false);
  assert.ok(near(d.gain[0].gain.target, BED_GAIN.roll));
  // 16 m/s: overdrive comes up, cruise goes down, and both speed up together
  sig.speed = 30; step(2);
  assert.equal(music.report().od, true);
  assert.equal(d.gain[0].gain.target, 0);
  assert.ok(near(d.gain[1].gain.target, BED_GAIN.rollOd));
  for (const s of d.src) assert.equal(s.playbackRate.evs.at(-1).v, 1.11, 'the beds speed up too (1.33)');
  // a combo of 3 at a crawl is overdrive as well
  sig.speed = 4; step(2);
  assert.equal(music.report().od, false);
  sig.combo = 3; step(0.2);
  assert.equal(music.report().od, true);
  assert.equal(music.report().errors, 0);
});

test('NZ: with only the cruise bed (the overdrive file missing) the chase still plays, and still speeds up', async () => {
  const { music, sig, step, ctx } = await rig({ fail: [BEDS.rollOd] });
  ctx.takeStarted();
  sig.scene = 'roll'; sig.speed = 30; step(3);
  assert.equal(music.deck.bed, true);
  assert.equal(music.deck.src[1], null);
  assert.ok(near(music.deck.gain[0].gain.target, BED_GAIN.roll), 'cruise stays up: nothing to cross into');
  assert.equal(music.deck.src[0].playbackRate.evs.at(-1).v, 1.11);
  assert.match(music.report().lastError, /rollOd/);
  assert.equal(music.report().errors, 0);
});

test('a medal or a best plays stinger_run_finish.mp3; a dud record-slows to 0.55x over 0.45 s and then fades', async () => {
  const { music, sig, step, ctx } = await rig();
  assert.ok(near(music.dir.recorded.finish, 4.83));
  sig.scene = 'roll'; sig.speed = 10; step(3);
  ctx.takeStarted();
  music.finish('fanfare');
  step(0.2);
  const s = bedSrc(ctx).filter((x) => !x.loop);
  assert.equal(s.length, 1); assert.equal(s[0].buffer, music.bed.finish);
  assert.ok(reaches(s[0], music.endBus));
  // a dud: no ending, the record slows
  sig.scene = 'aim'; step(6);
  sig.scene = 'roll'; sig.speed = 10; step(2);
  const deck = music.deck, t = music.ctx.currentTime;
  ctx.takeStarted();
  music.finish('dud');
  for (const x of deck.src) {
    const last = x.playbackRate.evs.at(-1);
    assert.equal(last.kind, 'lin'); assert.ok(near(last.v, RECORD_RATE * 1)); assert.ok(near(last.t, t + RECORD_SECS));
  }
  assert.equal(deck.bus.gain.target, 0, 'then it fades');
  assert.equal(bedSrc(ctx).length, 0, 'and nothing else plays');
});

test('the places: Kumano and Ghandruk have their own chase tunes, made only when the game goes there', async () => {
  assert.equal(themeOf('awhitu'), 'nz'); assert.equal(themeOf('kenepuru'), 'nz'); assert.equal(themeOf('kumano'), 'jp'); assert.equal(themeOf('ghandruk'), 'np');
  assert.equal(themeOf('nowhere'), 'nz');
  assert.deepEqual(ROLL_SONG, { nz: 'roll', jp: 'rollJp', np: 'rollNp' });
  const { music, sig, step } = await rig();
  assert.equal(music.state['rollJp/drums'], undefined, 'not made at the start');
  sig.area = 'kumano'; step(0.2);
  assert.equal(music.dir.song, 'rollJp');
  await music.whenReady();
  assert.equal(music.buf.rollJp.filter(Boolean).length, 6, 'made once it was needed');
  step(0.2);
  assert.ok(music.deck.src.filter(Boolean).length >= 2, 'and it joins in');
  assert.equal(music.state['rollNp/drums'], undefined, 'Ghandruk\'s still not made');
  sig.area = 'ghandruk'; step(0.2);
  await music.whenReady();
  assert.equal(music.buf.rollNp.filter(Boolean).length, 6);
  assert.equal(music.report().failed, 0);
  assert.equal(music.report().errors, 0);
});

test('how a run ends: a medal or a best is the fanfare; under 40 m, nothing scored or a dead wall smash is a dud', async () => {
  const { finishHow, DUD_RUN_METRES } = await import('../js/audio/musicScene.js');
  assert.equal(DUD_RUN_METRES, 40);
  assert.equal(finishHow({ medal: true, total: 10, distance: 5 }), 'fanfare', 'a medal, however short');
  assert.equal(finishHow({ cheer: true, total: 900, distance: 300 }), 'fanfare', 'a best');
  assert.equal(finishHow({ total: 900, distance: 39.9 }), 'dud');
  assert.equal(finishHow({ total: 0, distance: 300 }), 'dud');
  assert.equal(finishHow({ total: 900, distance: 300, wallStop: true }), 'dud');
  assert.equal(finishHow({ total: 900, distance: 40 }), 'button');
  assert.equal(finishHow(null), 'button');
});
