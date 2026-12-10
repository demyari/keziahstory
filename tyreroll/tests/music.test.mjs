// The music: the tunes as data, and the director that decides what the music does. Run: node --test tests/music.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { SONGS, STINGERS, MUSIC_RATE, midiOf, hzOf, parseBars, parseHits, eventsOf, stepSamples, stepSecs, songSteps, songSecs, rootAt, shiftTo, pitchClass } from '../js/audio/songs.js';
import { Director, RateClock, LAYERS, MAX_LAYERS, END_HOLD, TAPE_SECS, TIPTOE_HZ, TIPTOE_TRIM, TIPTOE_RATE, DRY_HZ, AIR_HZ, AIR_AFTER, RATE_MAX, RECORD_RATE, RECORD_SECS, DUD_METRES } from '../js/audio/musicDirector.js';

const PCN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// ------------------------------------------------------------------------------------------------ the tunes
test('note names: A4 is 440 Hz, middle C is 60, sharps and flats, and nonsense is refused', () => {
  assert.equal(midiOf('A4'), 69); assert.equal(midiOf('C4'), 60); assert.equal(midiOf('G#3'), 56); assert.equal(midiOf('Bb2'), 46);
  assert.equal(hzOf(69), 440);
  assert.ok(Math.abs(hzOf(midiOf('E2')) - 82.41) < 0.01);
  assert.throws(() => midiOf('H2')); assert.throws(() => midiOf('E'));
});

test('a bar that does not add up to four beats is refused, and so is a token that cannot be read', () => {
  assert.equal(parseBars(['E4:4 .:4 [E3,G3]!:8']).length, 2);
  assert.deepEqual(parseBars(['.:8 E4?:8'])[0], { step: 8, len: 8, notes: [64], vel: 0.55 });
  assert.equal(parseBars(['.:16', 'E4:16'])[0].step, 16, 'the second bar starts at step 16');
  assert.throws(() => parseBars(['E4:4 .:4']), /8 steps long/);
  assert.throws(() => parseBars(['E4:4 x:12']), /cannot read/);
  assert.throws(() => parseHits(['x...']), /long/);
  assert.throws(() => parseHits(['x..q............']));
  assert.deepEqual(parseHits(['X..............o']).map((h) => [h.step, h.vel]), [[0, 1], [15, 0.45]]);
});

test('every part of every tune and stinger reads, fits its tune, and every layer the director names exists', () => {
  for (const [id, song] of Object.entries(SONGS)) {
    assert.deepEqual(Object.keys(song.stems), LAYERS[id], id + ': the layers, in the director\'s order');
    assert.ok(LAYERS[id].length <= MAX_LAYERS);
    assert.equal(song.chords.length, song.bars);
    for (const [name, def] of Object.entries(song.stems)) {
      const ev = eventsOf(def);
      assert.ok(ev.length > 0, `${id}/${name} has notes`);
      for (const e of ev) assert.ok(e.step >= 0 && e.step + e.len <= songSteps(song), `${id}/${name}: a note at step ${e.step} runs past the end`);
      for (const p of def.parts) assert.equal((p.hits || p.bars).length, song.bars, `${id}/${name}: one string per bar`);
      assert.ok(def.peak ? def.peak > 0 && def.peak <= 0.9 && def.level == null : def.level > 0 && def.level <= 0.2, `${id}/${name}: one way of saying how loud`);
      assert.ok(Math.abs(def.pan) <= 0.5);
    }
  }
  for (const [id, st] of Object.entries(STINGERS)) {
    assert.ok(eventsOf(st).length > 0, id);
    assert.ok(pitchClass(st.root) != null && st.level > 0 && st.level <= 0.25, id);
  }
});

test('a step is a whole number of samples, so a loop is too and the layers cannot drift apart', () => {
  for (const song of Object.values(SONGS)) {
    const n = stepSamples(song);
    assert.equal(n, Math.round(n), `${song.name}: ${n} samples a step at ${MUSIC_RATE} Hz`);
    assert.equal(songSecs(song) * MUSIC_RATE, songSteps(song) * n);
  }
  assert.equal(stepSecs(SONGS.roll), 0.1); assert.equal(songSecs(SONGS.roll), 12.8);
  assert.ok(Math.abs(songSecs(SONGS.menu) - 19.2) < 1e-9);
});

test('no wrong notes: every note belongs to the chord of its half bar (or is one of the passing notes that chord allows)', () => {
  for (const [id, song] of Object.entries(SONGS)) {
    for (const [name, def] of Object.entries(song.stems)) {
      for (const e of eventsOf(def)) {
        if (e.kind !== 'inst') continue;
        const bar = Math.floor(e.step / 16), half = e.step % 16 < 8 ? 0 : 1, chord = song.chords[bar][half];
        const ok = song.scale[chord].split(' ');
        for (const n of e.notes) assert.ok(ok.includes(PCN[n % 12]), `${id}/${name} bar ${bar + 1} step ${e.step % 16}: ${PCN[n % 12]} over ${chord}`);
      }
    }
  }
});

test('the bass and the tuba put the root of the chord on the first beat of every bar, and the bass on every chord change', () => {
  for (const [id, stem, part] of [['roll', 'bass', 0], ['menu', 'rhythm', 0]]) {
    const song = SONGS[id], notes = parseBars(song.stems[stem].parts[part].bars);
    for (let bar = 0; bar < song.bars; bar++) for (const half of [0, 1]) {
      if (half && song.chords[bar][1] === song.chords[bar][0]) continue;
      const n = notes.find((x) => x.step === bar * 16 + half * 8);
      assert.ok(n, `${id} bar ${bar + 1}: a note on the chord change`);
      assert.equal(PCN[n.notes[0] % 12], song.chords[bar][half], `${id} bar ${bar + 1}`);
    }
  }
});

test('the melodies stay where a kazoo and a whistler can sing them, and nothing in the bass is too low to be heard at all', () => {
  const range = (id, stem, part) => { const n = parseBars(SONGS[id].stems[stem].parts[part].bars).flatMap((x) => x.notes); return [Math.min(...n), Math.max(...n)]; };
  const [lo1, hi1] = range('roll', 'lead', 0); assert.ok(lo1 >= midiOf('E4') && hi1 <= midiOf('A5'));
  const [lo2, hi2] = range('menu', 'lead', 0); assert.ok(lo2 >= midiOf('E4') && hi2 <= midiOf('B5'));
  // (the phone's speaker plays next to nothing below 130 Hz: a bass note is heard by its overtones, and the second
  // overtone of anything from D2 up is above that)
  const [lo3] = range('roll', 'bass', 0); assert.ok(2 * hzOf(lo3) >= 130, 'the bass');
  const [lo4] = range('menu', 'rhythm', 0); assert.ok(2 * hzOf(lo4) >= 130, 'the tuba');
});

test('which chord is sounding, and how far to move a stinger to sit on it', () => {
  const R = SONGS.roll;
  assert.equal(rootAt(R, 0), pitchClass('E')); assert.equal(rootAt(R, 2 * 16), pitchClass('D')); assert.equal(rootAt(R, 3 * 16 + 15), pitchClass('A'));
  assert.equal(rootAt(R, 6 * 16), pitchClass('G')); assert.equal(rootAt(R, 6 * 16 + 8), pitchClass('A')); assert.equal(rootAt(R, 7 * 16), pitchClass('B'));
  assert.equal(rootAt(R, 8 * 16 + 3), pitchClass('E'), 'round the loop'); assert.equal(rootAt(R, -1), pitchClass('B'));
  const E = pitchClass('E');
  assert.equal(shiftTo(E, E), 0); assert.equal(shiftTo(E, pitchClass('D')), -2); assert.equal(shiftTo(E, pitchClass('G')), 3);
  assert.equal(shiftTo(E, pitchClass('A')), 5); assert.equal(shiftTo(E, pitchClass('B')), -5);
  for (let to = 0; to < 12; to++) { const d = shiftTo(E, to); assert.ok(d >= -6 && d <= 5); assert.equal((((E + d) % 12) + 12) % 12, to); }
});

// ------------------------------------------------------------------------------------------------ the clock
test('the place in a tune is known exactly while its speed is being changed', () => {
  const c = new RateClock();
  c.reset(10);
  assert.equal(c.pos(10), 0); assert.equal(c.pos(12.5), 2.5); assert.equal(c.pos(9), -1, 'before it starts');
  c.ramp(12, 1.1, 2);                      // from 12 s, go to 1.1 times the speed over 2 s
  assert.equal(c.rate(12), 1); assert.ok(Math.abs(c.rate(13) - 1.05) < 1e-12); assert.equal(c.rate(14), 1.1); assert.equal(c.rate(20), 1.1);
  // against adding it up in small steps
  let p = 2, t = 12;
  for (let i = 0; i < 300000; i++) { const h = 1e-5; p += c.rate(t + h / 2) * h; t += h; }
  assert.ok(Math.abs(c.pos(15) - p) < 1e-6, `${c.pos(15)} against ${p}`);
  assert.ok(Math.abs(c.pos(13) - (2 + 1 + 0.025)) < 1e-12, 'half way up the ramp');
  // a second change in the middle of the first
  c.ramp(13, 0.9, 1);
  assert.ok(Math.abs(c.rate(13) - 1.05) < 1e-12, 'it starts from the speed it had reached');
  assert.ok(Math.abs(c.pos(14) - (3.025 + (1.05 + 0.9) / 2)) < 1e-12);
  // and the way back: when will the tune reach a place?
  for (const target of [3.1, 3.5, 4.0, 9.0]) { const w = c.when(13, target); assert.ok(Math.abs(c.pos(w) - target) < 1e-9, 'at ' + target); }
  c.ramp(20, 0.5, 0);
  assert.equal(c.rate(20), 0.5, 'a change in no time at all');
});

// ------------------------------------------------------------------------------------------------ the director
const sig = (scene, o = {}) => ({ scene, speed: 0, air: false, fire: false, water: false, ...o });
/** Run the director for `secs` at `fps`, collecting what it asks for. Returns the commands issued. */
function run(d, t, secs, s, fps = 60, cmds = []) {
  const n = Math.round(secs * fps), dt = 1 / fps;
  for (let i = 0; i < n; i++) { t.now += dt; d.update(dt, t.now, typeof s === 'function' ? s(t.now) : s); d.drain((c) => cmds.push({ ...c })); }
  return cmds;
}
const layers = (d) => Array.from(d.gains).join('');

test('before the roll: the waiting tune on the title and menus; on the pad the place\'s chase tune tiptoes (1.33)', () => {
  const d = new Director(), t = { now: 5 };
  assert.deepEqual(run(d, t, 0.5, sig('off')), [], 'nothing while the game is loading');
  assert.equal(d.song, ''); assert.equal(layers(d), '000000');
  const c = run(d, t, 1, sig('title'));
  assert.deepEqual(c.map((x) => x.op + ' ' + x.name), ['start menu']);
  assert.ok(c[0].at > 5.5 && c[0].at < 5.6, 'a moment after it was asked for');
  assert.equal(layers(d), '111000');
  assert.deepEqual(run(d, t, 1, sig('menu')), [], 'the garage: the same tune goes on');
  assert.equal(layers(d), '110000', 'without the whistler');
  // the pad: the roll tune of the place, drums and bass only, half volume, muffled at 650 Hz and a sneaky 0.94x
  const a = run(d, t, 1, sig('aim', { area: 'awhitu' }));
  assert.deepEqual(a.map((x) => x.op + ' ' + x.name), ['stop fade', 'start roll', 'rate ']);
  assert.equal(a[2].to, TIPTOE_RATE);
  assert.equal(layers(d), '110000'); assert.equal(d.lp, TIPTOE_HZ); assert.equal(d.trim, TIPTOE_TRIM); assert.equal(d.rate, TIPTOE_RATE);
  assert.equal(TIPTOE_HZ, 650); assert.equal(TIPTOE_TRIM, 0.5); assert.equal(TIPTOE_RATE, 0.94);
  assert.deepEqual(run(d, t, 1, sig('aim', { area: 'awhitu' })), [], 'and it goes on, started once');
  // another place: its own tune
  const k = run(d, t, 1, sig('aim', { area: 'kumano' }));
  assert.deepEqual(k.map((x) => x.op + ' ' + x.name).filter((x) => x !== 'rate '), ['stop fade', 'start rollJp']);
  assert.equal(d.theme, 'jp');
  run(d, t, 1, sig('aim', { area: 'ghandruk' }));
  assert.equal(d.song, 'rollNp');
  run(d, t, 1, sig('aim', { area: 'kenepuru' }));
  assert.equal(d.song, 'roll', 'Kenepuru is NZ too');
  run(d, t, 1, sig('title'));
  assert.equal(layers(d), '111000'); assert.equal(d.lp, DRY_HZ); assert.equal(d.trim, 1);
  const off = run(d, t, 0.1, sig('off'));
  assert.deepEqual(off.map((x) => x.op + ' ' + x.name), ['stop fade']);
  assert.equal(d.song, '');
});

test('the throw: the tiptoe opens straight into the full band at 1.0x, on a crash, without starting again', () => {
  const d = new Director(), t = { now: 0 };
  run(d, t, 2, sig('aim', { area: 'awhitu' }));
  const startAt = d.startAt;
  assert.equal(d.rate, TIPTOE_RATE, 'tiptoeing at 0.94x');
  const c = run(d, t, 1 / 60, sig('roll', { speed: 12, area: 'awhitu' }));
  assert.deepEqual(c.map((x) => x.op + ' ' + x.name), ['rate ', 'sting go'], 'snapped to 1.00x, then the crash');
  assert.equal(c[0].to, 1); assert.ok(c[0].secs <= 0.06, 'a snap, not a glide');
  assert.ok(c[1].at - t.now > 0 && c[1].at - t.now < 0.1, 'within a tenth of a second of the throw (rule 15)');
  assert.equal(d.startAt, startAt, 'the same tune carries on');
  assert.equal(layers(d), '111000', 'drums, bass and the rest of the kit from the first bar; the others have to be earned');
  assert.equal(d.lp, DRY_HZ); assert.equal(d.trim, 1); assert.equal(d.rate, 1);
  // from the menu (no tiptoe playing), the menu tune is cut and the roll tune starts on the crash
  const m = new Director(), tm = { now: 0 };
  run(m, tm, 2, sig('menu'));
  const cm = run(m, tm, 1 / 60, sig('roll', { speed: 12, area: 'kumano' }));
  assert.deepEqual(cm.map((x) => x.op + ' ' + x.name), ['stop cut', 'start rollJp', 'sting go']);
  assert.equal(cm[1].at, cm[2].at, 'the crash is on the first beat');
});

test('rolling: slow is drums and bass, fast brings the tune, and only things happening bring the cowbell and the sheep', () => {
  const d = new Director(), t = { now: 0 };
  run(d, t, 0.1, sig('roll', { speed: 2 }));
  run(d, t, 12, sig('roll', { speed: 2 }));
  assert.equal(layers(d), '110000', 'crawling');
  run(d, t, 4, sig('roll', { speed: 14 }));
  assert.equal(layers(d), '111000', '50 km/h');
  run(d, t, 4, sig('roll', { speed: 30 }));
  assert.equal(layers(d), '111111', 'flat out is overdrive (1.33): the panic layer comes in with the lead');
  assert.ok(d.level > 0.7 && d.level < 0.8);
  run(d, t, 4, sig('roll', { speed: 10 }));
  assert.ok(!d.od && d.gains[5] === 0, 'out of overdrive: the panic layer goes again');
  for (let i = 0; i < 3; i++) { d.bump('small', t.now); d.drain(() => {}); run(d, t, 0.3, sig('roll', { speed: 30 })); }
  assert.equal(layers(d), '111111', 'three things hit in a second');
  run(d, t, 40, sig('roll', { speed: 1 }));
  assert.equal(layers(d), '110000', 'and it all dies away when the tyre does');
  // a burning tyre keeps the band going however slowly it rolls
  run(d, t, 6, sig('roll', { speed: 1, fire: true }));
  assert.equal(layers(d), '111110');
});

test('a layer does not flutter in and out when the excitement sits at its threshold', () => {
  const d = new Director(), t = { now: 0 };
  run(d, t, 0.1, sig('roll', { speed: 3 }));
  run(d, t, 20, sig('roll', { speed: 3 }));
  let flips = 0, was = d.gains[3];
  // the speed wobbles around the one at which the organ comes in (0.36 of the way: about 15 m/s)
  run(d, t, 30, (now) => { if (d.gains[3] !== was) { flips++; was = d.gains[3]; } return sig('roll', { speed: 15 + 1.2 * Math.sin(now * 3) }); });
  assert.ok(flips <= 1, `the organ switched ${flips} times`);
  assert.equal(d.gains[3], 1);
});

test('the same run sounds the same at 30 frames a second and at 144 (rule 9)', () => {
  const at = (fps) => { const d = new Director(), t = { now: 0 }; run(d, t, 0.1, sig('roll', { speed: 3 }), fps); run(d, t, 3, sig('roll', { speed: 25 }), fps); d.bump('big', t.now); d.drain(() => {}); run(d, t, 2, sig('roll', { speed: 8 }), fps); return d; };
  const a = at(30), b = at(144);
  assert.ok(Math.abs(a.level - b.level) < 0.01, `${a.level} and ${b.level}`);
  assert.equal(layers(a), layers(b));
});

test('big air: after 0.35 s the music is swept down to 600 Hz and the drums drop out; the landing slams it open with a crash', () => {
  const d = new Director(), t = { now: 0 };
  run(d, t, 3, sig('roll', { speed: 20 }));
  assert.equal(d.lp, DRY_HZ); assert.equal(d.hp, 20);
  let c = run(d, t, 0.25, sig('roll', { speed: 20, air: true }));
  assert.equal(d.lp, DRY_HZ, 'a hop: nothing');
  c = run(d, t, 0.12, sig('roll', { speed: 20, air: true }));
  assert.equal(d.lp, AIR_HZ, 'past 0.35 s up: muffled'); assert.equal(AIR_HZ, 600); assert.equal(AIR_AFTER, 0.35);
  assert.equal(d.gains[0], 0, 'the drums are out'); assert.equal(d.gains[2], 0, 'and the kit');
  assert.equal(d.gains[1], 1, 'the bass stays');
  c = run(d, t, 2, sig('roll', { speed: 20, air: true }));
  assert.deepEqual(c.filter((x) => x.op === 'sting').map((x) => x.name), ['slide'], 'one whistle, however long the flight');
  const heat = d.heat;
  c = run(d, t, 1 / 60, sig('roll', { speed: 20 }));
  assert.equal(d.lp, DRY_HZ, 'down: open at once');
  assert.deepEqual(c.map((x) => x.op + ' ' + x.name), ['slam ', 'sting crash'], 'the slam and the crash, in the same frame');
  assert.ok(c[1].at - t.now >= 0 && c[1].at - t.now < 0.05, 'at once, not on the next beat');
  assert.equal(d.gains[0], 1, 'drums back');
  assert.ok(d.heat > heat, 'and a landing like that is exciting');
  // a short hop lands on nothing
  run(d, t, 3, sig('roll', { speed: 20 }));
  run(d, t, 0.3, sig('roll', { speed: 20, air: true }));
  c = run(d, t, 0.5, sig('roll', { speed: 20 }));
  assert.deepEqual(c.filter((x) => x.op === 'sting' || x.op === 'slam'), []);
  // in the water it is all muffled
  run(d, t, 0.1, sig('roll', { speed: 2, water: true }));
  assert.equal(d.lp, 500);
  run(d, t, 0.1, sig('menu'));
  assert.equal(d.lp, DRY_HZ); assert.equal(d.hp, 20);
});

test('a stinger lands on the next half beat of the tune and on the chord of that moment, even while the tune is speeding up', () => {
  const d = new Director(), t = { now: 0 };
  run(d, t, 0.05, sig('roll', { speed: 5 }));
  const start = d.startAt, grid = 0.2;
  // in each bar of the tune in turn (the chords are E E D A E E G-A B), something blows up
  const want = [0, 0, -2, 5, 0, 0, 3, -5];
  for (let bar = 0; bar < 8; bar++) {
    while (d.clock.pos(t.now) < bar * 1.6 + 0.53) run(d, t, 1 / 60, sig('roll', { speed: 5 + bar * 4 }));
    d.bump('big', t.now);
    const c = []; d.drain((x) => c.push({ ...x }));
    assert.deepEqual(c.map((x) => x.op + ' ' + x.name), ['sting hit', 'duck '], 'bar ' + (bar + 1));
    const p = d.clock.pos(c[0].at);
    assert.ok(Math.abs(p / grid - Math.round(p / grid)) < 1e-6, `bar ${bar + 1}: at ${p} s of the tune`);
    assert.ok(c[0].at - t.now >= 0.02 && c[0].at - t.now <= 0.26, 'the next half beat, and not so close that it cannot be got ready');
    assert.equal(c[0].shift, want[bar], 'bar ' + (bar + 1));
  }
  assert.ok(d.rate > 1.02, 'the tune was speeding up throughout');
  assert.ok(start > 0);
});

test('stingers do not pile up: one for a burst of events, and the sheep wait their turn', () => {
  const d = new Director(), t = { now: 0 };
  run(d, t, 2, sig('roll', { speed: 10 }));
  const c = [];
  for (let i = 0; i < 5; i++) { d.bump('animal', t.now); d.drain((x) => c.push({ ...x })); run(d, t, 0.05, sig('roll', { speed: 10 }), 60, c); }
  assert.deepEqual(c.filter((x) => x.op === 'sting').map((x) => x.name), ['baa'], 'five sheep in a quarter of a second: one comment');
  // an explosion half a second later is important enough to be let through; a sheep is not
  run(d, t, 0.25, sig('roll', { speed: 10 }));
  d.bump('animal', t.now); d.bump('big', t.now);
  const e = []; d.drain((x) => e.push(x.op + ' ' + x.name));
  assert.deepEqual(e, ['sting hit', 'duck ']);
  d.bump('big', t.now);
  d.drain((x) => e.push(x.op));
  assert.equal(e.length, 2, 'but not two hits on top of each other');
  // nothing at all outside a roll
  const m = new Director(), tm = { now: 0 };
  run(m, tm, 1, sig('title'));
  m.bump('big', tm.now); m.finish('none', tm.now);
  let n = 0; m.drain(() => n++);
  assert.equal(n, 0); assert.equal(m.heat, 0); assert.equal(m.song, 'menu');
});

test('two players: the results can come after the roll tune has gone; the ending is still played, over nothing', () => {
  const d = new Director(), t = { now: 0 };
  run(d, t, 3, sig('roll', { speed: 15 }));
  d.finish('none', t.now);                         // my tyre has stopped; theirs is still going
  const a = []; d.drain((x) => a.push(x.op + ' ' + x.name));
  assert.deepEqual(a, ['stop tape']);
  const c = run(d, t, 4, sig('aim'));              // waiting on the pad: the tiptoe (at 0.94x)
  assert.deepEqual(c.map((x) => x.op + ' ' + x.name), ['start roll', 'rate ']);
  assert.equal(layers(d), '110000');
  d.finish('fanfare', t.now);                      // both scores are in, and I won
  const e = []; d.drain((x) => e.push({ ...x }));
  assert.deepEqual(e.map((x) => x.op + ' ' + x.name), ['stop fade', 'sting fanfare']);
  assert.ok(e[1].at > t.now && e[1].at - t.now < 0.3 && e[1].shift === 0);
  assert.equal(d.song, '');
  const after = run(d, t, 3, sig('menu'));
  assert.equal(after.length, 0, 'nothing starts over the fanfare');
  assert.deepEqual(run(d, t, 1.5, sig('menu')).map((x) => x.op + ' ' + x.name), ['start menu']);
});

test('overdrive: from 16 m/s or a x3 combo the chase crosses over, and speeds up with the tyre, 1.00x to 1.18x, in steps', () => {
  const d = new Director(), t = { now: 0 };
  run(d, t, 1, sig('roll', { speed: 2 }));
  assert.equal(d.rate, 1); assert.equal(d.od, false); assert.equal(d.mix, 0);
  run(d, t, 1, sig('roll', { speed: 15.9 }));
  assert.equal(d.od, false, 'below 16 m/s: cruise'); assert.equal(d.rate, 1, 'cruise is 1.0x');
  const c = run(d, t, 6, (now) => sig('roll', { speed: Math.min(45, 16 + (now - 2) * 6) }));
  assert.equal(d.od, true); assert.equal(d.mix, 1, 'crossed into the overdrive');
  const r = c.filter((x) => x.op === 'rate');
  assert.ok(r.length >= 3 && r.length <= 12, `${r.length} changes`);
  for (let i = 1; i < r.length; i++) assert.ok(r[i].at - r[i - 1].at >= 0.5 - 1e-9);
  for (const x of r) { assert.equal(x.secs, 1); assert.ok(Math.abs(x.to * 100 - Math.round(x.to * 100)) < 1e-9); assert.ok(x.to >= 1 && x.to <= RATE_MAX); }
  run(d, t, 2, sig('roll', { speed: 60 }));
  assert.equal(d.rate, 1.18, '38 m/s and over: 1.18x, and no more'); assert.equal(RATE_MAX, 1.18);
  assert.ok(Math.abs(d.clock.rate(t.now) - 1.18) < 1e-9, 'and the clock knows');
  run(d, t, 2, sig('roll', { speed: 27 }));
  assert.equal(d.rate, 1.09, 'half way: about half way');
  run(d, t, 2, sig('roll', { speed: 14 }));
  assert.equal(d.od, true, 'it stays in overdrive down to 13 m/s (no flapping)');
  run(d, t, 2, sig('roll', { speed: 12 }));
  assert.equal(d.od, false); assert.equal(d.mix, 0); assert.equal(d.rate, 1);
  // a combo of 3 is overdrive at any speed, at 1.0x
  run(d, t, 1, sig('roll', { speed: 5, combo: 3 }));
  assert.equal(d.od, true); assert.equal(d.rate, 1); assert.equal(d.gains[5], 1);
  run(d, t, 1, sig('roll', { speed: 5, combo: 1 }));
  assert.equal(d.od, false);
  // and back on the pad, the tune goes back to its own speed
  run(d, t, 2, sig('roll', { speed: 60 }));
  run(d, t, 2, sig('aim'));
  assert.equal(d.rate, TIPTOE_RATE, 'and on the pad it tiptoes again, at 0.94x');
});

test('the end of a run: the tune winds down, the ending plays, and the waiting tune comes back only after it', () => {
  for (const how of ['button', 'fanfare', 'sad']) {
    const d = new Director(), t = { now: 0 };
    run(d, t, 5, sig('roll', { speed: 10 }));
    d.finish(how, t.now);
    const c = []; d.drain((x) => c.push({ ...x }));
    assert.deepEqual(c.map((x) => x.op + ' ' + x.name), ['stop tape', 'sting ' + how], 'no recorded finish yet: the band\'s own');
    assert.ok(Math.abs(c[1].at - (t.now + TAPE_SECS * 0.6)) < 1e-9, 'the ending comes in as the tune runs down');
    assert.equal(c[1].shift, 0);
    assert.equal(d.song, ''); assert.equal(layers(d), '000000');
    const t0 = t.now;
    const quiet = run(d, t, END_HOLD[how] - 0.1, sig('menu'));
    assert.deepEqual(quiet, [], how + ': nothing over the ending');
    const back = run(d, t, 0.3, sig('menu'));
    assert.deepEqual(back.map((x) => x.op + ' ' + x.name), ['start menu']);
    assert.ok(back[0].at - t0 >= END_HOLD[how]);
    assert.equal(layers(d), '110000');
  }
  // throwing again before the ending is over starts the roll tune at once (and the ending is hushed)
  const d = new Director(), t = { now: 0 };
  run(d, t, 5, sig('roll', { speed: 10 }));
  d.finish('sad', t.now); d.drain(() => {});
  run(d, t, 0.5, sig('menu'));
  const c = run(d, t, 1 / 60, sig('roll', { speed: 10 }));
  assert.deepEqual(c.map((x) => x.op + ' ' + x.name), ['hush ', 'start roll', 'sting go']);
  // an ending nobody asked for by name is no ending, just a short gap
  const e = new Director(), te = { now: 0 };
  run(e, te, 2, sig('roll', { speed: 10 }));
  e.finish('none', te.now);
  const ce = []; e.drain((x) => ce.push(x.op + ' ' + x.name));
  assert.deepEqual(ce, ['stop tape']);
});

test('a medal or a best plays the recorded run-finish stinger once it is there; a dud record-slows to 0.55x in 0.45 s and fades', () => {
  const d = new Director(), t = { now: 0 };
  d.recorded.finish = 4.83;
  run(d, t, 5, sig('roll', { speed: 10 }));
  d.finish('fanfare', t.now);
  const c = []; d.drain((x) => c.push({ ...x }));
  assert.deepEqual(c.map((x) => x.op + ' ' + x.name), ['stop fade', 'sting finish']);
  assert.ok(c[1].at - t.now > 0 && c[1].at - t.now < 0.2, 'straight away');
  assert.deepEqual(run(d, t, 4.9, sig('aim')), [], 'nothing over the whole stinger');
  assert.deepEqual(run(d, t, 0.5, sig('aim')).map((x) => x.op + ' ' + x.name), ['start roll'], 'then the tiptoe');
  // a dud: no ending, the record slows and fades
  const u = new Director(), tu = { now: 0 };
  run(u, tu, 3, sig('roll', { speed: 10 }));
  u.finish('dud', tu.now);
  const cu = []; u.drain((x) => cu.push(x.op + ' ' + x.name));
  assert.deepEqual(cu, ['stop record']);
  assert.equal(RECORD_RATE, 0.55); assert.equal(RECORD_SECS, 0.45); assert.equal(DUD_METRES, 40);
  assert.deepEqual(run(u, tu, END_HOLD.dud - 0.05, sig('aim')), []);
  assert.deepEqual(run(u, tu, 0.2, sig('aim')).map((x) => x.op + ' ' + x.name), ['start roll']);
});

test('leaving a roll without finishing it fades the tune and goes back to the waiting one', () => {
  const d = new Director(), t = { now: 0 };
  run(d, t, 3, sig('roll', { speed: 10 }));
  const c = run(d, t, 1 / 60, sig('title'));
  assert.deepEqual(c.map((x) => x.op + ' ' + x.name), ['stop fade', 'start menu']);
  assert.equal(layers(d), '111000');
});

test('when the sound engine has been made again, the tune of the moment starts afresh', () => {
  const d = new Director(), t = { now: 100 };
  run(d, t, 3, sig('roll', { speed: 10 }));
  d.lost();
  t.now = 0.2;                              // (a new engine's clock starts again from nothing)
  const c = run(d, t, 1 / 60, sig('roll', { speed: 10 }));
  assert.deepEqual(c.map((x) => x.op + ' ' + x.name), ['start roll', 'sting go']);
  assert.ok(c[0].at > 0.2 && c[0].at < 0.3);
});

test('nothing is made while the music plays: the same few command objects are used again and again, and never more than there are', () => {
  const d = new Director(), t = { now: 0 }, mine = d.cmds.slice(), g = d.gains;
  run(d, t, 1, sig('title'));
  for (let i = 0; i < 2000; i++) {
    t.now += 1 / 60;
    d.update(1 / 60, t.now, sig('roll', { speed: 10 + 10 * Math.sin(i / 50), air: i % 300 > 200 }));
    if (i % 7 === 0) d.bump(i % 2 ? 'big' : 'animal', t.now);
    assert.ok(d.n <= d.cmds.length);
    d.drain((c) => assert.ok(mine.includes(c)));
  }
  assert.equal(d.gains, g);
  // not drained at all: the list fills, the rest is counted and nothing breaks
  for (let i = 0; i < 100; i++) { t.now += 0.6; d.bump('big', t.now); }
  assert.equal(d.n, d.cmds.length); assert.ok(d.stats.skipped > 0);
});
