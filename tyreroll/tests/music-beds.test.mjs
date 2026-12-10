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
  assert.equal(music.lp.frequency.target, 650);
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

test('a dud in overdrive still ends at 0.55x (not 0.55 of the sped-up rate)', async () => {
  const { music, sig, step } = await rig();
  sig.scene = 'roll'; sig.speed = 40; step(4);
  const deck = music.deck;
  assert.ok(music.dir.clock.rate(music.ctx.currentTime) > 1.1, 'sped up first');
  music.finish('dud');
  for (const x of deck.src) assert.ok(near(x.playbackRate.evs.at(-1).v, RECORD_RATE), `ends at ${x.playbackRate.evs.at(-1).v}`);
});

test('the finish stinger lets go of its gain when it has played (one node a medal would leak)', async () => {
  const { music, sig, step, ctx } = await rig();
  sig.scene = 'roll'; sig.speed = 10; step(2);
  ctx.takeStarted();
  music.finish('fanfare'); step(0.2);
  const src = bedSrc(ctx).find((x) => !x.loop);
  const g = src.out && src.out[0];
  assert.ok(g, 'it went through its own gain');
  src.onended && src.onended({ target: src });
  assert.equal((g.out || []).length, 0, 'the gain is disconnected too');
});

test('a dead stop counts as a dud only against a wall or a building, not a trough, a fence or a sheep', async () => {
  const scene = await import('../js/audio/musicScene.js');
  assert.equal(typeof scene.isWallHit, 'function');
  for (const k of ['edgeWall', 'house', 'woolshed', 'shed', 'shrine', 'gompa', 'wall', 'pagoda', 'lighthouse']) assert.ok(scene.isWallHit(k, 9), k);
  for (const k of ['trough', 'post', 'gate', 'tree', 'bale', 'person', 'traffic', 'tunnel', 'bridge', 'rock', 'trig', 'ute', undefined, '']) assert.ok(!scene.isWallHit(k, 20), String(k));
  // every building the world really makes (the kinds its colliders carry), so the list cannot drift from the map
  const fs = await import('node:fs'), path = await import('node:path');
  const dir = new URL('../js/world/', import.meta.url).pathname, kinds = new Set();
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.js')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/collider\('([a-zA-Z]+)'/g)) kinds.add(m[1]); } };
  walk(dir);
  assert.ok(kinds.size >= 6, [...kinds].join(' '));
  for (const k of kinds) if (!['trig', 'ute'].includes(k)) assert.ok(scene.isWallHit(k, 9), `the world's '${k}' is a building`);
  assert.ok(!scene.isWallHit('building', 5), 'a soft bump is not a smash');
  assert.ok(!scene.isWallHit('building', NaN));
});

test('going to Kumano puts its tune at the front of the queue, ahead of pieces not yet made', async () => {
  const { music } = await rig();
  music.busy = true;                                   // (a job in hand: nothing else starts until it is done)
  music.queue.push('menu/later1', 'roll/later2');
  music._need('rollJp');
  assert.deepEqual(music.queue.slice(0, 6).map((k) => k.split('/')[0]), Array(6).fill('rollJp'), music.queue.join(' '));
  assert.deepEqual(music.queue.slice(6), ['menu/later1', 'roll/later2']);
  music.queue.length = 0; music.busy = false;
});

test('back and forth between places: the tune of the place the game is in now is made first', async () => {
  const { music } = await rig();
  music.busy = true;
  music._need('rollNp'); music._need('rollJp'); music._need('rollNp');
  assert.deepEqual(music.queue.slice(0, 6).map((k) => k.split('/')[0]), Array(6).fill('rollNp'), music.queue.join(' '));
  music.queue.length = 0; music.busy = false;
});

test('Japan and Nepal: their recorded pair is fetched only when the game goes there, crossfades like NZ, and the band fills in if a file is missing', async () => {
  const JP = { ...BEDS, rollJp: 'jc.mp3', rollJpOd: 'jo.mp3', rollNp: 'nc.mp3', rollNpOd: 'no.mp3' };
  SECS['jc.mp3'] = 32; SECS['jo.mp3'] = 40; SECS['nc.mp3'] = 32; SECS['no.mp3'] = 40;
  const { music, sig, step, ctx, asked } = await rig({ beds: JP, fail: ['no.mp3'] });
  assert.ok(!asked.includes('jc.mp3') && !asked.includes('nc.mp3'), 'not fetched at the start');
  sig.area = 'kumano'; step(0.3);
  await new Promise((r) => setTimeout(r, 0)); step(0.3);
  assert.ok(asked.includes('jc.mp3') && asked.includes('jo.mp3'), 'Kumano: its pair');
  assert.ok(![1, 2].includes(music.state['rollJp/drums']), 'and the band does not make its own Kumano tune');
  ctx.takeStarted(); step(0.5);
  assert.equal(music.deck.song, 'rollJp'); assert.equal(music.deck.bed, true);
  sig.scene = 'roll'; sig.speed = 30; step(2);
  assert.equal(music.dir.mix, 1);
  assert.ok(near(music.deck.gain[1].gain.target, BED_GAIN.rollJpOd), 'overdrive up');
  assert.ok(near(music.deck.gain[0].gain.target, 0), 'cruise down');
  // Ghandruk: its pair is fetched, Kumano's let go; its overdrive file is missing, so the cruise bed stays up
  sig.scene = 'aim'; sig.speed = 0; sig.area = 'ghandruk'; step(6);
  await new Promise((r) => setTimeout(r, 0)); step(0.5);
  assert.ok(asked.includes('nc.mp3'));
  assert.equal(music.bed.rollJp, undefined, 'Kumano\'s beds are let go');
  assert.equal(music.deck.song, 'rollNp'); assert.equal(music.deck.bed, true);
  sig.scene = 'roll'; sig.speed = 30; step(2);
  assert.ok(near(music.deck.gain[0].gain.target, BED_GAIN.rollNp), 'no overdrive bed: the cruise bed stays up, never silence');
});
