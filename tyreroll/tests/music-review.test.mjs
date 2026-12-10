// What the independent review of the music found, as tests. Each of these failed before its fix (or, where the
// review found a test that could not fail, fails now when the code is broken in the way the review broke it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeAudioContext, FakeOfflineAudioContext, reaches } from './lib/fakeAudio.mjs';
import { Sfx } from '../js/audio/sfx.js';
import { Music, MUSIC_BASE } from '../js/audio/music.js';
import { SONGS, STINGERS, MUSIC_RATE, eventsOf } from '../js/audio/songs.js';
import { Director, LAYERS, END_HOLD } from '../js/audio/musicDirector.js';
import { musicScene, musicBump } from '../js/audio/musicScene.js';

const PCN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// ------------------------------------------------------------------------------------------------ the director
const sig = (scene, o = {}) => ({ scene, speed: 0, air: false, fire: false, water: false, ...o });
function run(d, t, secs, s, fps = 60, cmds = []) {
  const n = Math.round(secs * fps), dt = 1 / fps;
  for (let i = 0; i < n; i++) { t.now += dt; d.update(dt, t.now, typeof s === 'function' ? s(t.now) : s); d.drain((c) => cmds.push({ ...c })); }
  return cmds;
}
const names = (c) => c.map((x) => (x.op + ' ' + x.name).trim());
const stings = (c) => c.filter((x) => x.op === 'sting').map((x) => x.name);

test('a stinger over the tune is told the speed the tune has when it sounds, so that it is in tune with it', () => {
  const d = new Director(), t = { now: 0 };
  const first = run(d, t, 6, sig('roll', { speed: 40, fire: true }));
  assert.equal(first.find((x) => x.name === 'go').to, 1, 'the crash on the first beat: the tune has not sped up yet');
  assert.equal(d.rate, 1.18, 'flat out in overdrive (1.33)');
  d.bump('big', t.now);
  let c = []; d.drain((x) => c.push({ ...x }));
  assert.equal(c[0].name, 'hit');
  assert.ok(near(c[0].to, 1.18), `the hit is told ${c[0].to}`);
  run(d, t, 1.5, sig('roll', { speed: 40, fire: true }));
  d.bump('animal', t.now);
  c = []; d.drain((x) => c.push({ ...x }));
  assert.equal(c[0].name, 'baa'); assert.ok(near(c[0].to, 1.18));
  // in the middle of a change of speed: the speed at the moment the stinger sounds, not the one being headed for
  run(d, t, 4, sig('roll', { speed: 0 }));
  assert.equal(d.rate, 1);
  const up = run(d, t, 0.2, sig('roll', { speed: 40 }));
  assert.equal(up.filter((x) => x.op === 'rate').length, 1);
  d.bump('big', t.now);
  c = []; d.drain((x) => c.push({ ...x }));
  assert.equal(c[0].name, 'hit');
  assert.ok(c[0].to > 1.005 && c[0].to < 1.09, `mid-way: ${c[0].to}`);
  assert.ok(near(c[0].to, d.clock.rate(c[0].at)));
  // an ending is played as written
  d.finish('fanfare', t.now);
  c = []; d.drain((x) => c.push({ ...x }));
  assert.equal(c[1].name, 'fanfare'); assert.equal(c[1].to, 1); assert.equal(c[1].shift, 0);
});

test('a flight long enough for the slide whistle always lands on the crash, however soon after the whistle', () => {
  for (const secs of [1.02, 1.1, 1.2, 1.39, 1.6, 2.5]) {
    const d = new Director(), t = { now: 0 };
    run(d, t, 3, sig('roll', { speed: 20 }));
    const c = run(d, t, secs, sig('roll', { speed: 20, air: true }));
    run(d, t, 0.1, sig('roll', { speed: 20 }), 60, c);
    assert.deepEqual(stings(c), ['slide', 'crash'], `${secs} s in the air`);
  }
});

test('a landing is important: it is heard half a second after the sheep, where another sheep would not be', () => {
  const flight = (then) => {
    const d = new Director(), t = { now: 0 }, c = [];
    run(d, t, 3, sig('roll', { speed: 20 }));
    run(d, t, 0.45, sig('roll', { speed: 20, air: true }), 60, c);
    d.bump('animal', t.now); d.drain((x) => c.push({ ...x }));
    run(d, t, 0.5, sig('roll', { speed: 20, air: true }), 60, c);          // 0.95 s up: no whistle, but a landing worth a crash
    then(d, t, c);
    return stings(c);
  };
  assert.deepEqual(flight((d, t, c) => run(d, t, 0.1, sig('roll', { speed: 20 }), 60, c)), ['baa', 'crash']);
  assert.deepEqual(flight((d, t, c) => { d.bump('animal', t.now); d.drain((x) => c.push({ ...x })); }), ['baa'], 'a second sheep waits');
});

test('a throw while an ending is still playing hushes the ending; with no ending playing there is nothing to hush', () => {
  for (const how of ['button', 'fanfare', 'sad']) {
    const d = new Director(), t = { now: 0 };
    run(d, t, 5, sig('roll', { speed: 10 }));
    d.finish(how, t.now); d.drain(() => {});
    run(d, t, 0.8, sig('menu'));
    const c = run(d, t, 1 / 60, sig('roll', { speed: 10 }));
    assert.deepEqual(names(c), ['hush', 'start roll', 'sting go'], how);
    assert.ok(c[0].at <= c[1].at && c[0].at >= t.now - 1 / 60 - 1e-9, 'at once');
    // the waiting tune was back: it is cut, and the ending is long over
    run(d, t, 3, sig('roll', { speed: 10 }));
    d.finish(how, t.now); d.drain(() => {});
    run(d, t, END_HOLD[how] + 3, sig('menu'));
    assert.deepEqual(names(run(d, t, 1 / 60, sig('roll', { speed: 10 }))), ['stop cut', 'start roll', 'sting go'], how + ', later');
  }
  const d = new Director(), t = { now: 0 };
  run(d, t, 5, sig('roll', { speed: 10 }));
  d.finish('none', t.now); d.drain(() => {});
  run(d, t, 0.3, sig('aim'));
  assert.deepEqual(names(run(d, t, 1 / 60, sig('roll', { speed: 10 }))), ['start roll', 'sting go'], 'no ending was played');
});

test('the tune does not keep changing speed while the tyre sits at a speed between two of its steps', () => {
  // (in overdrive, 1.00x at 16 m/s to 1.18x at 38: 20.28 m/s is exactly between 1.03 and 1.04 times, 26.39 between
  // 1.08 and 1.09, 33.72 between 1.14 and 1.15)
  for (const mid of [20.2778, 26.3889, 33.7222]) {
    const d = new Director(), t = { now: 0 };
    run(d, t, 4, sig('roll', { speed: mid }));
    const c = run(d, t, 15, (now) => sig('roll', { speed: mid + 0.15 * Math.sin(now * 2.3) }));
    const n = c.filter((x) => x.op === 'rate').length;
    assert.ok(n <= 1, `${n} changes of speed in 15 s around ${mid} m/s`);
  }
  // ... and it still follows a real change, all the way
  const d = new Director(), t = { now: 0 };
  run(d, t, 4, sig('roll', { speed: 20.2778 }));
  run(d, t, 3, sig('roll', { speed: 40 }));
  assert.equal(d.rate, 1.18);
  run(d, t, 3, sig('roll', { speed: 21.5 }));
  assert.equal(d.rate, 1.05);
  run(d, t, 3, sig('roll', { speed: 1 }));
  assert.equal(d.rate, 1);
});

test('a layer that is in stays in when the excitement falls a little; one that is out does not come in for as little', () => {
  // 13.3 m/s gives an excitement of about 0.31: between where the organ goes out (0.26) and where it comes in (0.36)
  const down = new Director(), t1 = { now: 0 };
  run(down, t1, 6, sig('roll', { speed: 22 }));
  assert.equal(down.gains[3], 1, 'the organ is in at 22 m/s');
  run(down, t1, 60, sig('roll', { speed: 13.3 }));
  assert.ok(down.level > 0.27 && down.level < 0.35, `level ${down.level}`);
  assert.equal(down.gains[3], 1, 'and stays in');
  const up = new Director(), t2 = { now: 0 };
  run(up, t2, 0.1, sig('roll', { speed: 2 }));
  run(up, t2, 40, sig('roll', { speed: 2 }));
  assert.equal(up.gains[3], 0);
  run(up, t2, 60, sig('roll', { speed: 13.3 }));
  assert.ok(Math.abs(up.level - down.level) < 0.01, 'the same excitement');
  assert.equal(up.gains[3], 0, 'reached from below, the organ is still out');
});

// ------------------------------------------------------------------------------------------------ the notes
test('the stingers are in the key of the roll tune (the sad trombone alone slides down through a note outside it)', () => {
  const E_MAJOR = ['E', 'F#', 'G#', 'A', 'B', 'C#', 'D#'];
  for (const [name, def] of Object.entries(STINGERS)) {
    const ok = name === 'sad' ? [...E_MAJOR, 'D'] : E_MAJOR;
    for (const e of eventsOf(def)) {
      if (e.kind !== 'inst') continue;
      for (const n of e.notes) assert.ok(ok.includes(PCN[n % 12]), `${name}: ${PCN[n % 12]}`);
    }
  }
});

test('no two players of a tune are ever a semitone apart at the same moment', () => {
  const clashes = [];
  for (const [id, song] of Object.entries(SONGS)) {
    const at = [];        // step -> [{ pc, who }]
    for (const [stem, def] of Object.entries(song.stems)) {
      def.parts.forEach((p, k) => {
        if (!p.inst) return;
        for (const e of eventsOf({ parts: [p] })) for (let s = e.step; s < e.step + e.len; s++) for (const n of e.notes) (at[s] ||= []).push({ pc: n % 12, who: `${stem}/${p.inst}`, part: stem + k });
      });
    }
    at.forEach((list, s) => {
      for (const a of list) for (const b of list) {
        if (a.part >= b.part) continue;
        if ((a.pc - b.pc + 12) % 12 === 1 || (b.pc - a.pc + 12) % 12 === 1) clashes.push(`${id} bar ${Math.floor(s / 16) + 1} step ${s % 16}: ${PCN[a.pc]} (${a.who}) against ${PCN[b.pc]} (${b.who})`);
      }
    });
  }
  assert.deepEqual([...new Set(clashes)], []);
});

// ------------------------------------------------------------------------------------------------ which scene, which event
test('which music the moment calls for', () => {
  const g = (state, o = {}) => musicScene({ state, turns: false, watch: null, away: false, theirsThrown: false, ...o });
  assert.equal(g('boot'), 'off'); assert.equal(g('title'), 'title'); assert.equal(g('aim'), 'aim'); assert.equal(g('run'), 'roll');
  for (const s of ['garage', 'sites', 'result', 'lobby', 'anything else']) assert.equal(g(s), 'menu', s);
  // taking turns: their tyre is "away" when the picture shows it leave
  assert.equal(g('mpwatch', { turns: true, watch: 'aim' }), 'aim');
  assert.equal(g('mpwatch', { turns: true, watch: 'run', away: false }), 'aim', 'the news of the throw has come, the picture has not');
  assert.equal(g('mpwatch', { turns: true, watch: 'run', away: true }), 'roll');
  assert.equal(g('mpwait', { turns: true, watch: 'run', away: true }), 'roll');
  assert.equal(g('mpwait', { turns: true, watch: null, away: true, theirsThrown: true }), 'aim', 'my turn is over and theirs has not begun');
  // both at once: mine has stopped and theirs is still going: the roll goes on
  assert.equal(g('mpwait', { theirsThrown: true }), 'roll');
  assert.equal(g('mpwait', { theirsThrown: false }), 'aim', 'they are still aiming, or have stopped too');
  assert.equal(g('mpwatch', { theirsThrown: true }), 'aim');
});

test('what on the hill the music answers to', () => {
  assert.equal(musicBump('stuff', { what: 'boom' }), 'big');
  assert.equal(musicBump('stuff', { what: 'thud' }), '');
  assert.equal(musicBump('planeDown', {}), 'big');
  for (const t of ['sheepPop', 'cowPop', 'animalHit', 'bullHit', 'roast']) assert.equal(musicBump(t, {}), 'animal', t);
  for (const t of ['ignite', 'animalFire']) assert.equal(musicBump(t, {}), 'fire', t);
  for (const t of ['Popcorn', 'animalHitX', 'xbullHit', 'splash', '']) assert.equal(musicBump(t, {}), '', t);
  assert.equal(musicBump('stuff', null), '');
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
class NoPannerContext extends FakeAudioContext {}
NoPannerContext.prototype.createStereoPanner = undefined;

async function rig({ volume = 1, ready = true, plan = null, Ctx = FakeAudioContext } = {}) {
  FakeAudioContext.startState = 'running'; FakeAudioContext.failNext = 0; FakeOfflineAudioContext.mode = 'ok';
  MusicOAC.plan2 = plan; MusicOAC.n = 0;
  const sfx = new Sfx({ AudioContextClass: Ctx });
  sfx._OAC = MusicOAC;
  const music = new Music(sfx, { volume, sync: true });
  if (ready) await music.whenReady();
  const s = { scene: 'title', speed: 0, air: false, fire: false, water: false };
  const step = (secs, dt = 1 / 60) => { for (let t = 0; t < secs - 1e-9; t += dt) { sfx.ctx.currentTime += dt; music.update(dt, s); } };
  return { sfx, music, sig: s, step, ctx: sfx.ctx };
}
const mine = (s) => s.kind === 'buffer' && s.buffer && s.buffer.sampleRate === MUSIC_RATE;
const loops = (ctx) => ctx.takeStarted().filter((s) => mine(s) && s.loop);
const shots = (ctx) => ctx.takeStarted().filter((s) => mine(s) && !s.loop);
/** Render the named jobs only, by hand (a phone that has not got round to the rest yet). */
async function renderOnly(music, jobs) {
  for (const key of jobs) { music.state[key] = 1; music.queue.push(key); }
  music.busy = true; music._next();
  await music.whenReady();
}

test('music: a stinger over the tune is played at the tune\'s speed and on the tune\'s half beat', async () => {
  const { music, sig, step, ctx } = await rig();
  sig.scene = 'roll'; sig.speed = 40; sig.fire = true; step(6.5);
  assert.equal(music.report().rate, 1.18);
  ctx.takeStarted();
  music.bump('big');
  const s = shots(ctx);
  assert.equal(s.length, 1); assert.equal(s[0].buffer, music.buf.sting.hit);
  const clock = music.dir.clock, at = s[0].startedAt;
  // the same hit by itself would be 287 cents flat against a tune playing 18% fast
  const ratio = s[0].playbackRate.value / clock.rate(at);
  const semis = 12 * Math.log2(ratio);
  assert.ok(near(semis, Math.round(semis), 1e-6), `the hit is ${(semis - Math.round(semis)) * 100} cents off the tune`);
  assert.ok(near(clock.rate(at), 1.18));
  const p = clock.pos(at);
  assert.ok(near(p / 0.2, Math.round(p / 0.2), 1e-6), `it starts ${p} s into the tune: on a half beat`);
  assert.ok(at > ctx.currentTime, 'and not simply now');
});

test('music: a change of speed starts from the speed the tune has at that moment, on every layer, and takes a second', async () => {
  const { music, sig, step, ctx } = await rig();
  sig.scene = 'roll'; sig.speed = 2; step(1.5);
  const rates = music.deck.src.map((x) => x.playbackRate);
  assert.ok(rates.every((p) => p.evs.length === 0), 'no change yet');
  sig.speed = 40; step(1 / 60);
  const t0 = ctx.currentTime;
  for (const p of rates) {
    assert.deepEqual(p.evs.map((e) => e.kind), ['set', 'lin']);
    assert.equal(p.evs[0].v, 1); assert.ok(near(p.evs[0].t, t0));
    assert.equal(p.evs[1].v, 1.18); assert.ok(near(p.evs[1].t, t0 + 1));
  }
  // half a second on, back down: from the 1.09 it had got to
  step(0.5 - 1 / 60); sig.speed = 2; step(2 / 60);
  for (const p of rates) {
    const a = p.evs.at(-2), b = p.evs.at(-1);
    assert.equal(a.kind, 'set'); assert.equal(b.kind, 'lin');
    assert.ok(a.v > 1.08 && a.v < 1.10, `from ${a.v}`);
    assert.ok(near(a.v, 1 + 0.18 * (a.t - t0), 1e-9), 'the speed it had reached');
    assert.equal(b.v, 1); assert.ok(near(b.t, a.t + 1));
    assert.ok(p.evs.every((e) => e === a || e === b || e.t < a.t), 'the rest of the first change is called off');
  }
});

test('music: layers placed left or right are turned up by what the placing takes away; on a phone that cannot place them, nothing is', async () => {
  const { music, sig, step } = await rig();
  sig.scene = 'roll'; sig.speed = 10; step(0.1);
  let panned = 0;
  for (const song of ['roll']) {
    const deck = music.deck;
    LAYERS[song].forEach((name, i) => {
      const pan = SONGS[song].stems[name].pan || 0, g = deck.gain[i];
      if (!pan) { assert.deepEqual(g.out, [deck.bus], name + ': straight to the bus'); return; }
      panned++;
      assert.equal(g.out.length, 1);
      const p = g.out[0];
      assert.equal(p.kind, 'panner'); assert.equal(p.pan.value, pan);
      assert.equal(p.out.length, 1, name);
      const up = p.out[0];
      assert.notEqual(up, deck.bus, name + ': not straight to the bus');
      assert.equal(up.kind, 'gain'); assert.ok(near(up.gain.value, Math.SQRT2), `${name}: turned up by ${up.gain.value}`);
      assert.deepEqual(up.out, [deck.bus]);
    });
  }
  assert.equal(panned, 4);
  const plain = await rig({ Ctx: NoPannerContext });
  plain.sig.scene = 'roll'; plain.step(0.1);
  plain.music.deck.gain.forEach((g, i) => assert.deepEqual(g.out, [plain.music.deck.bus], LAYERS.roll[i]));
  assert.equal(plain.music.report().errors, 0);
});

test('music: a layer that arrives late comes in from silence, and follows a change of speed the others are in the middle of', async () => {
  const { music, sig, step, ctx } = await rig({ ready: false, volume: 0 });
  music.vol = 1; music.out.gain.value = MUSIC_BASE;
  await renderOnly(music, ['roll/drums', 'roll/bass']);
  sig.scene = 'roll'; sig.speed = 2; step(2);
  ctx.takeStarted();
  sig.speed = 40; step(0.2);                         // a change of speed has just begun (it takes a second)
  const clock = music.dir.clock;
  assert.ok(clock.t1 > ctx.currentTime + 0.5, 'in the middle of a change');
  await renderOnly(music, ['roll/kit']);              // (the kit is wanted from the first bar)
  const s = loops(ctx);
  assert.equal(s.length, 1); assert.equal(s[0].buffer, music.buf.roll[2]);
  const when = s[0].startedAt, g = music.deck.gain[2].gain;
  assert.equal(music.dir.gains[2], 1);
  assert.equal(g.value, 0, 'it starts silent');
  assert.equal(g.target, 1); assert.equal(g.evs.at(-1).kind, 'target'); assert.ok(near(g.evs.at(-1).t, when), 'and comes up from the moment it starts');
  assert.equal(music.deck.target[2], 1, 'the frame loop does not ask again');
  const n = g.events; step(0.1); assert.equal(g.events, n);
  const ev = s[0].playbackRate.evs, others = music.deck.src[0].playbackRate.evs;
  assert.deepEqual(ev.map((e) => e.kind), ['set', 'lin']);
  assert.ok(near(ev[0].v, clock.rate(when), 1e-12)); assert.ok(ev[0].v > 1 && ev[0].v < 1.05); assert.ok(near(ev[0].t, when));
  assert.equal(ev[1].v, others.at(-1).v); assert.equal(ev[1].t, others.at(-1).t);
  // layers that start with the tune start at full strength: the first beat is not faded in
  const full = await rig();
  full.sig.scene = 'roll'; full.sig.speed = 10; full.step(1 / 60);
  assert.deepEqual(full.music.deck.gain.map((x) => x.gain.value), [1, 1, 1, 0, 0, 0]);
  assert.ok(full.music.deck.gain.every((x) => x.gain.evs.length === 0));
});

test('music: a throw while the ending is playing fades the ending out and stops it; the next ending is heard in full', async () => {
  const { music, sig, step, ctx } = await rig();
  sig.scene = 'roll'; sig.speed = 20; step(2);
  ctx.takeStarted();
  music.finish('sad');
  const end = shots(ctx)[0];
  assert.equal(end.buffer, music.buf.sting.sad);
  assert.ok(reaches(end, music.out));
  sig.scene = 'menu'; step(1);
  assert.equal(end.stoppedAt, undefined, 'left to play');
  sig.scene = 'roll'; step(1 / 60);
  const now = ctx.currentTime;
  assert.ok(end.stoppedAt > now - 0.02 && end.stoppedAt < now + 0.3, `stopped at ${end.stoppedAt}, now ${now}`);
  const bus = end.out[0].gain;
  assert.equal(bus.target, 0, 'faded, not chopped');
  assert.ok(bus.evs.at(-1).t <= end.stoppedAt - 0.05);
  const all = ctx.takeStarted().filter(mine);
  assert.equal(all.filter((x) => !x.loop)[0].buffer, music.buf.sting.go, 'the crash of the new throw is not hushed with it');
  assert.ok(!reaches(all.filter((x) => !x.loop)[0], end.out[0]));
  // the run after: its ending goes through the same bus, open again
  step(3);
  music.finish('button');
  const e2 = shots(ctx)[0];
  assert.equal(e2.buffer, music.buf.sting.button);
  assert.equal(e2.out[0].gain, bus);
  assert.equal(bus.valueAt(e2.startedAt), 1);
  assert.equal(bus.evs.at(-1).kind, 'set');
  assert.equal(e2.stoppedAt, undefined);
  assert.equal(music.report().errors, 0);
});

test('music: an ending that has not been rendered yet is not waited for in silence', async () => {
  // the fanfare failed (job 14): a best run ends on the ordinary ending, and waits only as long as that takes
  let r = await rig({ plan: (n) => (n === 14 ? 'reject' : 'ok') });
  r.sig.scene = 'roll'; r.sig.speed = 20; r.step(2);
  r.ctx.takeStarted();
  r.music.finish('fanfare');
  let s = shots(r.ctx);
  assert.equal(s.length, 1); assert.equal(s[0].buffer, r.music.buf.sting.button);
  assert.equal(r.music.report().missed, 0);
  r.sig.scene = 'menu'; r.step(END_HOLD.button - 0.2);
  assert.equal(loops(r.ctx).length, 0);
  r.step(0.4);
  assert.equal(loops(r.ctx).length, 3);
  // no ending at all (jobs 9, 14 and 15): the waiting tune is back after the short gap
  r = await rig({ plan: (n) => (n === 9 || n === 14 || n === 15 ? 'reject' : 'ok') });
  r.sig.scene = 'roll'; r.sig.speed = 20; r.step(2);
  r.ctx.takeStarted();
  r.music.finish('sad');
  assert.equal(shots(r.ctx).length, 0);
  r.sig.scene = 'menu'; r.step(END_HOLD.none + 0.2);
  assert.equal(loops(r.ctx).length, 3, 'not ' + END_HOLD.sad + ' s of nothing');
  assert.equal(r.music.report().missed, 0);
});

test('music: what happens while the audio stands still is not saved up to be played all at once when it comes back', async () => {
  const { music, sig, step, ctx } = await rig();
  sig.scene = 'roll'; sig.speed = 20; step(2);
  const deck = music.deck;
  ctx.takeStarted();
  ctx.state = 'suspended';
  const frames = (n) => { for (let i = 0; i < n; i++) music.update(1 / 60, sig); };
  frames(30);
  music.bump('big'); music.bump('animal');
  frames(30);
  music.finish('sad');
  sig.scene = 'menu'; sig.speed = 0; frames(60);
  sig.scene = 'aim'; frames(60);
  assert.equal(ctx.takeStarted().filter(mine).length, 0, 'nothing is lined up while the clock stands still');
  assert.equal(music.deck, deck);
  assert.ok(deck.src.every((x) => x.stoppedAt === undefined));
  assert.equal(deck.bus.gain.evs.length, 0);
  // it comes back: the moment now is the pad, whose tune is the one left playing (1.33): it goes on, tiptoeing. No
  // ending, no orchestra hit: their moment has gone.
  ctx.state = 'running';
  step(0.5);
  const all = ctx.takeStarted().filter(mine);
  assert.equal(all.length, 0, 'nothing started');
  assert.ok(deck.src.every((x) => x.stoppedAt === undefined), 'nothing stopped');
  assert.equal(music.deck, deck);
  assert.equal(music.report().tune, 'roll'); assert.equal(music.report().layers, '110000'); assert.equal(music.report().trim, 0.5);
  assert.equal(music.report().errors, 0);
});

test('music: a context that says "suspended" while its clock moves on (rendering to memory, as the checking tool does) is directed as usual', async () => {
  const { music, sig, step, ctx } = await rig();
  ctx.state = 'suspended';
  ctx.takeStarted();
  sig.scene = 'roll'; sig.speed = 20; step(2);
  assert.equal(loops(ctx).length, 6);
  ctx.currentTime += 1 / 60;
  music.bump('big');
  assert.equal(shots(ctx).filter((x) => x.buffer === music.buf.sting.hit).length, 1);
  ctx.currentTime += 1 / 60;
  music.finish('button');
  assert.equal(shots(ctx)[0].buffer, music.buf.sting.button);
});

test('music setting: turned off, the tune that was fading is unplugged once it is silent', async () => {
  const { music, sig, step } = await rig();
  sig.scene = 'menu'; step(1);
  const deck = music.deck;
  music.setVolume(0);
  assert.equal(music.dying.length, 1);
  step(2);
  assert.equal(music.dying.length, 0);
  assert.equal(deck.bus.out.length, 0, 'unplugged');
});

test('music setting: turned off while the tunes are still being made, the making stops; turned on, it carries on and nothing is made twice', async () => {
  const { music, sig, step, ctx } = await rig({ ready: false });
  music.setVolume(0);
  await music.whenReady();
  const made = MusicOAC.n;
  assert.ok(made >= 1 && made <= 2, `${made} made before it noticed`);
  assert.equal(music.report().busy, false);
  ctx.takeStarted();
  sig.scene = 'menu'; step(0.5);
  assert.equal(ctx.takeStarted().filter(mine).length, 0);
  music.setVolume(1);
  await music.whenReady();
  assert.equal(MusicOAC.n, 17, 'each made once');
  assert.equal(music.report().ready, 17); assert.equal(music.report().failed, 0);
  step(0.2);
  assert.equal(loops(ctx).length, 3);
  assert.equal(music.report().layers, '110');
});
