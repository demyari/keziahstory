// The band (musicSynth.js) and the playing of the music on top of the sound engine (music.js), against the stand-in
// Web Audio in tests/lib/fakeAudio.mjs. What the tunes are and what the director decides is in music.test.mjs; what
// it sounds like in a real browser is measured by tools/music-check.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeAudioContext, FakeOfflineAudioContext, reaches } from './lib/fakeAudio.mjs';
import { Sfx } from '../js/audio/sfx.js';
import { Music, MUSIC_BASE } from '../js/audio/music.js';
import { DRUM_NAMES, INST_NAMES, noiseData, play, render } from '../js/audio/musicSynth.js';
import { SONGS, STINGERS, MUSIC_RATE, eventsOf, songSecs } from '../js/audio/songs.js';
import { LAYERS, TAPE_SECS } from '../js/audio/musicDirector.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const everything = () => [
  ...Object.entries(SONGS).flatMap(([s, song]) => Object.entries(song.stems).map(([n, def]) => ({ key: s + '/' + n, def, bpm: song.bpm, loop: true, secs: songSecs(song) }))),
  ...Object.entries(STINGERS).map(([n, def]) => ({ key: 'sting/' + n, def, bpm: def.bpm, loop: false, secs: Math.max(...def.parts.map((p) => (p.hits || p.bars).length)) * 16 * 60 / def.bpm / 4 })),
];

// ------------------------------------------------------------------------------------------------ the band

test('band: every drum and instrument the tunes ask for exists', () => {
  for (const { key, def } of everything()) {
    for (const e of eventsOf(def)) assert.ok((e.kind === 'drum' ? DRUM_NAMES : INST_NAMES).includes(e.name), `${key}: no ${e.kind} called ${e.name}`);
  }
});

test('band: the noise is the same every time, and is noise', () => {
  const a = noiseData(), b = noiseData();
  assert.equal(a.length, MUSIC_RATE);
  assert.deepEqual(a, b);
  let sum = 0, min = 1, max = -1;
  for (const v of a) { sum += v; if (v < min) min = v; if (v > max) max = v; }
  assert.ok(min >= -1 && max <= 1 && min < -0.99 && max > 0.99, `range ${min}..${max}`);
  assert.ok(Math.abs(sum / a.length) < 0.02, 'no offset');
});

test('band: every note of every layer is heard, starts on time, and is switched off again before the tail ends', async () => {
  for (const { key, def, bpm, secs } of everything()) {
    const off = new FakeOfflineAudioContext(1, 1000, MUSIC_RATE);
    const S = { ctx: off, out: off.createGain(), noise: off.createBuffer(1, MUSIC_RATE, MUSIC_RATE) };
    S.out.connect(off.destination);
    const n = play(S, def, bpm);
    assert.equal(n, eventsOf(def).length, key);
    assert.ok(n > 0, key + ' has notes');
    const buf = await off.startRendering();
    assert.equal(buf.heard, buf.sources, `${key}: ${buf.sources - buf.heard} sources go nowhere`);
    let last = 0;
    for (const src of off.started) {
      assert.ok(src.startedAt >= 0 && src.startedAt < secs, `${key}: a source starts at ${src.startedAt}`);
      assert.ok(src.stoppedAt > src.startedAt, `${key}: a ${src.kind} is never stopped`);
      if (src.stoppedAt > last) last = src.stoppedAt;
    }
    // (the tail is 1.5 s: anything still sounding after it would be cut off with a click where the loop turns over)
    assert.ok(last <= secs + 1.5, `${key}: something sounds until ${last.toFixed(2)} s, the tail ends at ${(secs + 1.5).toFixed(2)}`);
  }
});

test('band: no setting is ever asked to be something that is not a number (the fake throws, as a browser does)', () => {
  for (const { def, bpm } of everything()) {
    const off = new FakeOfflineAudioContext(1, 1000, MUSIC_RATE);
    const S = { ctx: off, out: off.createGain(), noise: off.createBuffer(1, MUSIC_RATE, MUSIC_RATE) };
    assert.doesNotThrow(() => play(S, def, bpm));
  }
});

// An offline context whose rendering is a known signal, to check what render() does with it.
function signalOAC(fill) {
  return class extends FakeOfflineAudioContext {
    startRendering() {
      const buf = this.createBuffer(1, this.length, this.sampleRate);
      fill(buf.getChannelData(0), this.length);
      return Promise.resolve(buf);
    }
  };
}

test('band: a layer comes out exactly as long as its tune, with its tail folded back onto its start', async () => {
  const song = SONGS.roll, L = Math.round(songSecs(song) * MUSIC_RATE), tail = Math.round(1.5 * MUSIC_RATE);
  let asked = 0;
  // body 0.1 everywhere, tail 0.05: after folding the first 1.5 s are 0.15 and the rest 0.1
  const OAC = signalOAC((d, n) => { asked = n; for (let i = 0; i < n; i++) d[i] = i < L ? 0.1 : 0.05; });
  const r = await render(OAC, song.stems.bass, song.bpm, true);
  assert.equal(asked, L + tail, 'rendered with a tail');
  assert.equal(r.data.length, L, 'a whole number of bars, to the sample');
  assert.equal(L, 307200);
  assert.equal(r.rate, MUSIC_RATE);
  assert.ok(near(r.data[0] / r.data[L - 1], 1.5, 1e-5), 'the tail was added to the start');
  assert.ok(near(r.data[tail - 1] / r.data[tail], 1.5, 1e-5), 'and stops where it should');
  // brought to the layer's own level as an average
  let sq = 0;
  for (let i = 0; i < L; i++) sq += r.data[i] * r.data[i];
  assert.ok(near(Math.sqrt(sq / L), song.stems.bass.level, 1e-4), `rms ${Math.sqrt(sq / L)}`);
  assert.ok(near(r.rms, song.stems.bass.level, 1e-4));
  // drums are set by their loudest moment instead (an average says little about hits with silence between)
  const dr = await render(OAC, song.stems.drums, song.bpm, true);
  assert.ok(near(dr.peak, song.stems.drums.peak, 1e-6), `peak ${dr.peak}`);
  assert.ok(near(Math.max(...dr.data.subarray(0, 1000)), 0.9, 1e-6));
});

test('band: a stinger keeps its tail, ends on silence and is set by its peak; nothing is ever pushed past 0.9', async () => {
  const def = STINGERS.hit, n0 = Math.round(16 * (60 / def.bpm / 4) * MUSIC_RATE) + Math.round(1.5 * MUSIC_RATE);
  const r = await render(signalOAC((d, n) => { for (let i = 0; i < n; i++) d[i] = 0.01 * Math.sin(i * 0.3); d[100] = 0.02; }), def, def.bpm, false);
  assert.equal(r.data.length, n0);
  assert.ok(near(r.peak, def.level * 4, 1e-6), `peak ${r.peak}`);
  assert.equal(r.data[n0 - 1], 0, 'the last sample is silence');
  assert.ok(Math.abs(r.data[n0 - 200]) < Math.abs(r.data[n0 - 400]) + 1e-3);
  // a spiky layer: its average would ask for more than there is room for
  const song = SONGS.roll;
  const spiky = await render(signalOAC((d, n) => { d[5000] = 1; d[9000] = -1; }), song.stems.bass, song.bpm, true);
  assert.ok(near(spiky.peak, 0.9, 1e-6), `peak ${spiky.peak}`);
  // and silence stays silence (no division by nothing)
  const quiet = await render(signalOAC(() => {}), song.stems.bass, song.bpm, true);
  assert.equal(quiet.peak, 0);
  assert.ok(quiet.data.every((v) => v === 0));
});

test('band: a rendering that fails is reported, not thrown', async () => {
  FakeOfflineAudioContext.mode = 'reject';
  await assert.rejects(render(FakeOfflineAudioContext, SONGS.menu.stems.lead, 100, true));
  FakeOfflineAudioContext.mode = 'throw';
  await assert.rejects(render(FakeOfflineAudioContext, SONGS.menu.stems.lead, 100, true));
  FakeOfflineAudioContext.mode = 'ok';
});

// ------------------------------------------------------------------------------------------------ playing

class MusicOAC extends FakeOfflineAudioContext {
  static plan2 = null; static n = 0;
  startRendering() {
    const k = MusicOAC.n++;
    if (MusicOAC.plan2 && MusicOAC.plan2(k) === 'reject') return Promise.reject(new Error('render failed'));
    return super.startRendering();
  }
}

/** A sound engine with music on it. `ready`: wait for everything to be rendered first. */
async function rig({ volume = 1, ready = true, plan = null } = {}) {
  FakeAudioContext.startState = 'running'; FakeAudioContext.failNext = 0; FakeOfflineAudioContext.mode = 'ok';
  MusicOAC.plan2 = plan; MusicOAC.n = 0;
  const sfx = new Sfx({ AudioContextClass: FakeAudioContext });
  sfx._OAC = MusicOAC;
  const music = new Music(sfx, { volume, sync: true });
  if (ready) await music.whenReady();
  const sig = { scene: 'title', speed: 0, air: false, fire: false, water: false };
  const step = (secs, dt = 1 / 60) => { for (let t = 0; t < secs - 1e-9; t += dt) { sfx.ctx.currentTime += dt; music.update(dt, sig); } };
  return { sfx, music, sig, step, ctx: sfx.ctx };
}
// (the music's own sources are the ones playing 24 kHz buffers: the engine's own loops and sounds are at 48 kHz)
const mine = (s) => s.kind === 'buffer' && s.buffer && s.buffer.sampleRate === MUSIC_RATE;
const loops = (ctx) => ctx.takeStarted().filter((s) => mine(s) && s.loop);
const shots = (ctx) => ctx.takeStarted().filter((s) => mine(s) && !s.loop);

test('music: everything is rendered once, in the order it is needed, at 24 kHz and to the sample', async () => {
  const { music } = await rig();
  const r = music.report();
  assert.equal(r.ready, 17); assert.equal(r.of, 17); assert.equal(r.failed, 0); assert.equal(r.busy, false);
  assert.equal(music.buf.menu.length, 3); assert.equal(music.buf.roll.length, 6);
  for (const b of music.buf.roll) { assert.equal(b.length, 307200); assert.equal(b.sampleRate, 24000); }
  for (const b of music.buf.menu) assert.equal(b.length, 460800);
  assert.deepEqual(Object.keys(music.buf.sting), ['go', 'hit', 'button', 'baa', 'slide', 'fanfare', 'sad', 'crash']);
  // 6 x 1.23 MB + 3 x 1.84 MB + the stingers
  assert.ok(r.mb > 12 && r.mb < 16, `${r.mb} MB`);
  assert.equal(MusicOAC.n, 17, 'nothing rendered twice');
  // (the Japanese and Nepali tunes are not made until the game goes there)
  assert.deepEqual(music.buf.rollJp, []); assert.deepEqual(music.buf.rollNp, []);
});

test('music: the title screen starts the waiting tune: three layers, together, looping, through the master', async () => {
  const { sfx, music, step, ctx } = await rig();
  ctx.takeStarted();
  step(0.1);
  const s = loops(ctx);
  assert.equal(s.length, 3);
  assert.ok(s.every((x) => x.startedAt === s[0].startedAt && x.offset === 0), 'all at the same moment, from the top');
  assert.ok(s.every((x) => reaches(x, sfx.master) && reaches(x, music.hp) && reaches(x, music.out)), 'through the filters, the music volume and the master');
  assert.ok(reaches(sfx.master, ctx.destination));
  assert.deepEqual(s.map((x) => x.buffer), music.buf.menu);
  assert.equal(music.report().tune, 'menu');
  assert.equal(music.report().layers, '111');
  assert.ok(near(music.out.gain.value, MUSIC_BASE));
});

test('music: the menus drop the whistler; layers fade, they are not switched; the pad tiptoes on the roll tune (1.33)', async () => {
  const { music, sig, step, ctx } = await rig();
  step(0.1);
  const g = music.deck.gain.map((n) => n.gain);
  assert.deepEqual(g.map((p) => p.value), [1, 1, 1]);
  sig.scene = 'menu'; step(0.1);
  assert.equal(g[2].target, 0); assert.equal(g[2].evs.at(-1).kind, 'target');
  assert.equal(g[1].evs.length, 0, 'a layer that does not change is left alone');
  const before = g[2].events;
  step(1);
  assert.equal(g[2].events, before, 'asked once, not every frame');
  sig.scene = 'title'; step(0.1);
  assert.equal(g[2].target, 1);
  assert.equal(loops(ctx).length, 3, 'the same tune throughout: it was started once');
  // the pad: the roll tune, drums and bass, at half volume through a 550 Hz low-pass
  sig.scene = 'aim'; step(0.5);
  assert.equal(music.deck.song, 'roll');
  assert.equal(loops(ctx).length, 6);
  assert.deepEqual(music.deck.gain.map((n) => n.gain.value), [1, 1, 0, 0, 0, 0]);
  assert.equal(music.deck.trim.gain.value, 0.5);
  assert.equal(music.lp.frequency.target, 550);
  assert.ok(reaches(music.deck.src[0], music.deck.trim) && reaches(music.deck.trim, music.hp));
});

test('music: the flick opens the tiptoe into the band with a crash, without starting again; from a menu the roll tune starts', async () => {
  const { music, sig, step, ctx } = await rig();
  sig.scene = 'aim'; step(0.5);
  const deck = music.deck;
  ctx.takeStarted();
  sig.scene = 'roll'; sig.speed = 8; step(1 / 60);
  const all = ctx.takeStarted().filter(mine);
  assert.equal(all.filter((s) => s.loop).length, 0, 'the same tune goes on');
  assert.equal(music.deck, deck);
  const one = all.filter((s) => !s.loop);
  assert.equal(one.length, 1); assert.equal(one[0].buffer, music.buf.sting.go);
  assert.ok(one[0].startedAt - ctx.currentTime < 0.1, 'within a tenth of a second (rule 15)');
  assert.equal(deck.trim.gain.target, 1, 'full volume');
  assert.equal(music.lp.frequency.target, 20000, 'and open');
  assert.deepEqual(deck.gain.slice(0, 3).map((n) => n.gain.target ?? n.gain.value), [1, 1, 1], 'drums, bass and the rest of the kit');
  // fast: overdrive brings the lead and the mayhem layer
  sig.speed = 30; step(3);
  assert.equal(deck.gain[4].gain.target, 1);
  assert.equal(deck.gain[5].gain.target, 1);
  assert.equal(music.report().layers, '111111');
  assert.equal(music.report().od, true);
  // from a menu: cut, and the roll tune starts on its crash
  const m = await rig();
  m.sig.scene = 'menu'; m.step(0.5);
  const old = m.music.deck;
  m.ctx.takeStarted();
  m.sig.scene = 'roll'; m.sig.speed = 8; m.step(1 / 60);
  const s2 = m.ctx.takeStarted().filter(mine), L = s2.filter((s) => s.loop);
  assert.equal(L.length, 6, 'all six layers start, loud or not, so that they stay in step');
  assert.ok(L.every((x) => x.startedAt === L[0].startedAt));
  assert.equal(s2.filter((s) => !s.loop)[0].startedAt, L[0].startedAt, 'the crash lands on the first beat');
  assert.ok(old.src.every((s) => s.stoppedAt > 0 && s.stoppedAt - m.ctx.currentTime < 0.2), 'the waiting tune is cut short');
  m.step(2);
  assert.equal(old.bus.out.length, 0, 'unplugged once silent');
  assert.equal(m.music.dying.length, 0);
});

test('music: speed changes are ramps on every layer alike, up to 1.18x; big air sweeps the low-pass to 600 Hz, the landing slams it open', async () => {
  const { music, sig, step } = await rig();
  sig.scene = 'roll'; sig.speed = 30; step(3);
  const rates = music.deck.src.map((s) => s.playbackRate);
  assert.ok(rates.every((p) => p.evs.length >= 2 && p.evs.at(-1).kind === 'lin'));
  assert.ok(rates.every((p) => p.evs.at(-1).v === rates[0].evs.at(-1).v && p.evs.at(-1).t === rates[0].evs.at(-1).t), 'the same for all');
  assert.equal(rates[0].evs.at(-1).v, 1.11, '30 m/s: 1 + 0.18 x 14/22');
  assert.equal(music.hp.frequency.evs.length, 0, 'the high-pass is left alone');
  sig.air = true; step(0.5);
  assert.equal(music.lp.frequency.target, 600);
  assert.equal(music.deck.gain[0].gain.target, 0, 'the drums duck out');
  const n = music.lp.frequency.events;
  step(0.3);
  assert.equal(music.lp.frequency.events, n, 'asked once');
  sig.air = false; step(1 / 60);
  const last = music.lp.frequency.evs.at(-1);
  assert.equal(last.kind, 'set', 'slammed, not glided'); assert.equal(last.v, 20000);
  assert.equal(music.deck.gain[0].gain.target, 1);
  assert.ok(shots(music.ctx).some((x) => x.buffer === music.buf.sting.crash), 'with the crash');
  sig.water = true; step(0.1);
  assert.equal(music.lp.frequency.target, 500);
  sig.water = false; step(0.1);
  assert.equal(music.lp.frequency.target, 20000);
});

test('music: an explosion plays an orchestra hit in the chord of the moment and dips the tune under it', async () => {
  const { music, sig, step, ctx } = await rig();
  sig.scene = 'roll'; sig.speed = 12; step(2.6);     // bar 2 of the roll tune is E; bar 3 is D
  ctx.takeStarted();
  music.bump('big');
  let s = shots(ctx);
  assert.equal(s.length, 1); assert.equal(s[0].buffer, music.buf.sting.hit);
  assert.ok(s[0].startedAt >= ctx.currentTime && s[0].startedAt - ctx.currentTime < 0.25, 'on the next half beat');
  assert.ok(reaches(s[0], music.out) && !reaches(s[0], music.hp), 'stingers are not dipped or filtered');
  assert.equal(typeof s[0].onended, 'function', 'unplugged when it has played');
  const bus = music.deck.bus.gain;
  assert.deepEqual(bus.evs.map((e) => e.v), [0.45, 1], 'down, and back up');
  assert.ok(bus.evs[1].t > bus.evs[0].t);
  // over a D chord the same hit is played two semitones lower (and as fast as the tune is going: see music-review.test.mjs)
  step(1.6);
  music.bump('big');
  s = shots(ctx);
  assert.equal(s.length, 1);
  assert.ok(near(s[0].playbackRate.value, Math.pow(2, -2 / 12) * music.dir.clock.rate(s[0].startedAt), 1e-9), `rate ${s[0].playbackRate.value}`);
  // an animal gets the flock
  step(1.2);
  music.bump('animal');
  s = shots(ctx);
  assert.equal(s[0].buffer, music.buf.sting.baa);
  // small things only add to the excitement
  step(1);
  music.bump('small');
  assert.equal(shots(ctx).length, 0);
});

test('music: the end of a run winds the tune down like a record, plays the ending, and the waiting tune comes back after it', async () => {
  for (const how of ['button', 'fanfare', 'sad']) {
    const { music, sig, step, ctx } = await rig();
    sig.scene = 'roll'; sig.speed = 20; step(2);
    const deck = music.deck, t = ctx.currentTime;
    ctx.takeStarted();
    music.finish(how);
    assert.equal(music.deck, null);
    for (const src of deck.src) {
      const e = src.playbackRate.evs.at(-1);
      assert.equal(e.kind, 'lin'); assert.equal(e.v, 0.45); assert.ok(near(e.t, t + TAPE_SECS));
      assert.ok(src.stoppedAt >= t + TAPE_SECS, 'not stopped before it has wound down');
    }
    assert.equal(deck.bus.gain.target, 0);
    const s = shots(ctx);
    assert.equal(s.length, 1); assert.equal(s[0].buffer, music.buf.sting[how]);
    assert.ok(s[0].startedAt > t && s[0].startedAt < t + TAPE_SECS);
    assert.equal(s[0].playbackRate.value, 1, 'endings are played as written');
    sig.scene = 'menu'; sig.speed = 0;
    step(2.5);
    assert.equal(loops(ctx).length, 0, 'nothing starts over the ending');
    step(3);
    assert.equal(loops(ctx).length, 3, 'then the waiting tune');
    assert.equal(music.report().tune, 'menu');
  }
});

test('music: nothing is made per frame once a tune is playing', async () => {
  const { music, sig, step, ctx } = await rig();
  sig.scene = 'roll'; sig.speed = 14; step(3);
  const nodes = ctx.nodes.length;
  step(5);
  assert.equal(ctx.nodes.length, nodes, 'no node made while the tune just plays');
  assert.equal(music.report().errors, 0);
});

// ------------------------------------------------------------------------------------------------ when things go wrong

test('music: a layer that was not rendered in time joins where the others have got to, at their speed', async () => {
  const { sfx, music, sig, step, ctx } = await rig({ ready: false, volume: 0 });
  // render by hand, one job at a time
  music.vol = 1; music.out.gain.value = MUSIC_BASE;
  for (const [kind, name] of [['roll', 'drums'], ['roll', 'bass']]) { music.state[kind + '/' + name] = 1; music.queue.push(kind + '/' + name); }
  music.busy = true; music._next();
  await music.whenReady();
  assert.equal(music.report().ready, 2);
  ctx.takeStarted();
  sig.scene = 'roll'; sig.speed = 30; step(2.03);
  assert.equal(loops(ctx).length, 2, 'what is ready plays');
  assert.match(music.report().layers, /^11[01]\?[01]\?[01]\?[01]\?$/, 'the report marks the layers that are not there');
  assert.equal(music.report().missed, 1, 'the crash was not ready: counted, not thrown');
  // the organ arrives late
  music.state['roll/organ'] = 1; music.queue.push('roll/organ'); music.busy = true; music._next();
  await music.whenReady();
  const s = loops(ctx);
  assert.equal(s.length, 1);
  assert.equal(s[0].buffer, music.buf.roll[3]);
  const when = s[0].startedAt, clock = music.dir.clock;
  assert.ok(when > ctx.currentTime && when < ctx.currentTime + 0.1);
  assert.ok(near(s[0].offset, clock.pos(when) % songSecs(SONGS.roll), 1e-9), `offset ${s[0].offset}, the tune is at ${clock.pos(when)}`);
  assert.ok(s[0].offset > 1.9, 'not from the top');
  // ... at the speed the others are playing, and following the change of speed they are in the middle of
  const ev = s[0].playbackRate.evs, others = music.deck.src[0].playbackRate.evs;
  assert.ok(near(ev[0].v, clock.rate(when), 1e-12));
  if (when < clock.t1) { assert.equal(ev.at(-1).kind, 'lin'); assert.equal(ev.at(-1).v, others.at(-1).v); assert.equal(ev.at(-1).t, others.at(-1).t); }
  assert.equal(music.report().joined, 1);
  assert.equal(music.dir.gains[3], 1);
  assert.equal(music.deck.gain[3].gain.value, 0); assert.equal(music.deck.gain[3].gain.target, 1, 'it comes up to as loud as the director wants it now');
  // a layer of the other tune arriving now joins nothing
  music.state['menu/lead'] = 1; music.queue.push('menu/lead'); music.busy = true; music._next();
  await music.whenReady();
  assert.equal(loops(ctx).length, 0);
  assert.ok(sfx.ok);
});

test('music: a layer that cannot be rendered is left out; the rest plays', async () => {
  const { music, step, ctx } = await rig({ plan: (n) => (n === 1 || n === 8 ? 'reject' : 'ok') });   // menu/chords and the hit
  const r = music.report();
  assert.equal(r.failed, 2); assert.equal(r.ready, 15);
  assert.match(r.lastError, /render sting\/hit/);
  ctx.takeStarted();
  step(0.1);
  assert.equal(loops(ctx).length, 2);
  assert.equal(music.report().layers, '11?1');
  assert.equal(music.report().errors, 0);
});

test('music: Android closes the audio and the engine makes a new one: the music starts again on it', async () => {
  const { sfx, music, sig, step } = await rig();
  sig.scene = 'menu'; step(1);
  const old = sfx.ctx, out = music.out;
  old._set('closed');
  assert.ok(sfx.ensureRunning('test'));
  assert.notEqual(sfx.ctx, old);
  const ctx = sfx.ctx;
  ctx.currentTime = 0.01;
  music.update(1 / 60, sig);
  assert.equal(music.ctx, ctx);
  assert.notEqual(music.out, out);
  const s = loops(ctx);
  assert.equal(s.length, 3, 'the tune is started again on the new context');
  assert.ok(s.every((x) => reaches(x, sfx.master) && reaches(x, ctx.destination)));
  assert.ok(s.every((x) => x.startedAt >= 0 && x.startedAt < 0.2), 'on the new clock, which starts again at nothing');
  assert.equal(MusicOAC.n, 17, 'what was rendered is kept: nothing is rendered again');
  assert.equal(music.report().errors, 0);
});

test('music: while the audio is paused nothing breaks, and it carries on from where it was', async () => {
  const { sfx, music, sig, step, ctx } = await rig();
  sig.scene = 'roll'; sig.speed = 20; step(2);
  ctx.state = 'suspended';
  const t = ctx.currentTime, nodes = ctx.nodes.length;
  for (let i = 0; i < 120; i++) music.update(1 / 60, sig);          // two seconds of frames, the audio clock standing still
  assert.equal(ctx.currentTime, t);
  assert.equal(music.report().tune, 'roll');
  assert.equal(ctx.nodes.length, nodes, 'no pile of new sources while paused');
  ctx.state = 'running';
  step(1);
  assert.equal(music.report().errors, 0);
  assert.equal(loops(ctx).length, 6, 'the same six sources as before: it was not started again');
  assert.ok(sfx.ok);
});

test('music: no sound engine at all is not an error', () => {
  const sfx = new Sfx({});
  assert.equal(sfx.ok, false);
  const music = new Music(sfx);
  const sig = { scene: 'roll', speed: 10, air: false, fire: false, water: false };
  assert.doesNotThrow(() => { music.update(1 / 60, sig); music.bump('big'); music.finish('button'); music.setVolume(0.5); music.report(); });
  assert.equal(music.report().tune, 'none');
});

// ------------------------------------------------------------------------------------------------ the setting

test('music setting: off means nothing is rendered and nothing plays; turning it on starts the tune of the moment', async () => {
  const { music, sig, step, ctx } = await rig({ volume: 0 });
  assert.equal(MusicOAC.n, 0, 'nothing rendered');
  assert.equal(music.report().mb, 0);
  ctx.takeStarted();
  sig.scene = 'menu'; step(1);
  music.bump('big'); music.finish('button');
  assert.equal(ctx.takeStarted().filter(mine).length, 0);
  assert.equal(music.out.gain.value, 0);
  music.setVolume(0.5);
  await music.whenReady();
  assert.equal(MusicOAC.n, 17);
  step(0.1);
  assert.equal(loops(ctx).length, 3);
  assert.equal(music.out.gain.target, 0.5 * MUSIC_BASE);
  music.setVolume(1);
  assert.equal(music.out.gain.target, MUSIC_BASE);
  assert.equal(MusicOAC.n, 17);
});

test('music setting: turning it off fades the tune out and stops it; back on starts it afresh', async () => {
  const { music, sig, step, ctx } = await rig();
  sig.scene = 'menu'; step(1);
  const deck = music.deck;
  music.setVolume(0);
  assert.equal(music.out.gain.target, 0);
  assert.equal(music.deck, null);
  assert.ok(deck.src.every((s) => s.stoppedAt > ctx.currentTime && s.stoppedAt < ctx.currentTime + 1));
  ctx.takeStarted();
  step(2);
  assert.equal(ctx.takeStarted().filter(mine).length, 0);
  assert.equal(music.report().tune, 'none');
  music.setVolume(1);
  step(0.1);
  assert.equal(loops(ctx).length, 3);
});

test('music: muting the game mutes the music with it (it plays through the same master)', async () => {
  const { sfx, music, step } = await rig();
  step(0.1);
  sfx.setMuted(true);
  assert.equal(sfx.master.gain.target, 0);
  assert.ok(reaches(music.out, sfx.master));
  assert.equal(LAYERS.menu.length, 3);
});

test('music: a hidden page is silent at once, whatever the system does with its audio; shown again it comes back', async () => {
  const { sfx, music, step, ctx } = await rig();
  step(0.5);
  music.setVisible(false);
  assert.equal(music.out.gain.target, 0);
  assert.ok(music.out.gain.evs.at(-1).t >= ctx.currentTime - 1e-9);
  // the setting changed while hidden does not make it sound
  music.setVolume(0.5);
  assert.equal(music.out.gain.target, 0);
  // a new audio engine made while hidden starts silent too
  ctx._set('closed'); sfx.ensureRunning('test');
  step(0); music.update(1 / 60, { scene: 'menu', speed: 0, air: false, fire: false, water: false });
  assert.equal(music.ctx, sfx.ctx);
  assert.equal(music.out.gain.value, 0);
  music.setVisible(true);
  assert.equal(music.out.gain.target, 0.5 * MUSIC_BASE);
  assert.equal(music.report().errors, 0);
});
