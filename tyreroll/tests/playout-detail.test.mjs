// The playout, one behaviour at a time, each measured through the real Playout.update() against a tyre whose true
// path is known exactly. Each test here fails if the code it names is taken out (checked by taking it out).
// Run: node --test tests/playout-detail.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Playout, EventQueue, FL, cleanEvent } from '../js/net/playout.js';
import { makeTruth } from './lib/netsim.mjs';

const FIXED = (sendMs, delay = 150) => ({ sendMs, startDelay: delay, minDelay: delay, maxDelay: delay });
const truth = makeTruth({ speed: 22 });
const sample = (t, k = Math.round(t * 1000), extra = {}) => { const s = truth(t); return { k, p: s.p, v: s.v, q: s.q, w: s.w, fl: s.air ? FL.AIR : 0, ...extra }; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const angleDeg = (a, b) => { const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]); return 2 * Math.acos(Math.min(1, d)) * 180 / Math.PI; };
/** Feed `list` ([{ at, s }], arrival order) to a playout, draw at 60 Hz from t0 to t1 (ms), call each(o, now) per drawn frame. */
function play(po, list, t0, t1, each) {
  let i = 0;
  for (let now = t0; now < t1; now += 1000 / 60) {
    while (i < list.length && list[i].at <= now) { po.push(list[i].s, list[i].at); i++; }
    const o = po.update(now);
    if (o.ok) each(o, now);
  }
}
/** samples every sendMs of sender time over [0, seconds], each arriving `lat` ms after it was made */
const steady = (sendMs, seconds, lat = 20) => { const out = []; for (let k = 0; k <= seconds * 1000; k += sendMs) out.push({ at: 5000 + k + lat, s: sample(k / 1000, k) }); return out; };
/** one long throw through the air (8 s, no bounces): the true path between any two updates is a smooth arc */
const arc = (t) => ({ p: [20 * t, 100 + 39 * t - 4.905 * t * t, 3 * Math.sin(0.5 * t)], v: [20, 39 - 9.81 * t, 1.5 * Math.cos(0.5 * t)], q: [0, 0, 0, 1], w: [0, 0, 0] });
const arcSample = (t, k = Math.round(t * 1000), extra = {}) => { const a = arc(t); return { k, p: a.p, v: a.v, q: a.q, w: a.w, fl: FL.AIR, ...extra }; };
const arcSteady = (sendMs, seconds, lat = 20) => { const out = []; for (let k = 0; k <= seconds * 1000; k += sendMs) out.push({ at: 5000 + k + lat, s: arcSample(k / 1000, k) }); return out; };

test('between updates the tyre follows a curve through position and velocity: an arc keeps its top', () => {
  const sendMs = 250, list = arcSteady(sendMs, 8);
  let worst = 0, worstLine = 0, n = 0;
  play(new Playout(FIXED(sendMs, 350)), list, 5000, 13000, (o) => {
    const t = o.k / 1000;
    if (o.starved || o.k < 250 || o.k > 7750) return;
    n++;
    worst = Math.max(worst, dist(o.p, arc(t).p));
    // what a straight line between the same two updates would have drawn
    const k0 = Math.floor(o.k / sendMs) * sendMs, a = arc(k0 / 1000).p, b = arc((k0 + sendMs) / 1000).p, u = (o.k - k0) / sendMs;
    worstLine = Math.max(worstLine, dist([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u], arc(t).p));
  });
  assert.ok(n > 100, `${n} frames in the air`);
  assert.ok(worstLine > 0.05, `a straight line would be ${worstLine.toFixed(3)} m out (the test can tell the difference)`);
  assert.ok(worst < 0.02, `the curve is ${worst.toFixed(3)} m out`);
});

test('the velocity handed to the camera is the tyre\'s real velocity, not a difference of drawn positions', () => {
  let worst = 0, n = 0;
  play(new Playout(FIXED(100, 250)), arcSteady(100, 8), 5000, 13000, (o) => {
    const t = o.k / 1000; if (o.starved || o.k < 100 || o.k > 7900) return;
    n++; worst = Math.max(worst, dist(o.v, arc(t).v));
  });
  assert.ok(n > 100); assert.ok(worst < 0.1, `velocity ${worst.toFixed(2)} m/s out`);
});

test('the wheel turns at the sent spin rate between updates: no standing still or running backwards at speed', () => {
  // 22 m/s on a 0.33 m tyre is 67 radians a second: 6.7 radians (more than a full turn) between updates 100 ms apart
  let worst = 0, n = 0;
  play(new Playout(FIXED(100, 250)), steady(100, 8), 5000, 13000, (o) => {
    if (o.starved || o.k < 300) return;
    n++; worst = Math.max(worst, angleDeg(o.q, truth(o.k / 1000).q));
  });
  assert.ok(n > 300); assert.ok(worst < 3, `wheel ${worst.toFixed(1)} degrees out`);
});

test('an update that arrives after a later one is put in its place and used', () => {
  const po = new Playout(FIXED(33, 150));
  const s = (k) => ({ k, p: [k / 100, 10, 0], v: [10, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl: 0 });      // 10 m/s along x
  po.push(s(0), 1000); po.push(s(33), 1033); po.push(s(99), 1099); po.push(s(66), 1100); po.push(s(132), 1132);
  assert.deepEqual(po.buf.map((b) => b.k), [0, 33, 66, 99, 132]);
  let seen = 0;
  for (let now = 1150; now < 1280; now += 1000 / 60) {
    const o = po.update(now); if (!o.ok || o.k > 132) continue;
    seen++;
    assert.equal(o.starved, false);
    assert.ok(Math.abs(o.p[0] - o.k / 100) < 1e-6, `at ${o.k} ms drawn at ${o.p[0]}`);
  }
  assert.ok(seen >= 5);
  assert.equal(po.push(s(66), 1300), false, 'a repeat is not used twice'); assert.equal(po.stats.duplicate, 1);
});

test('after running out of updates, the tyre is eased back onto its path, not snapped there in one frame', () => {
  // 20 m/s, then it brakes hard to 5 m/s at t = 1 s while no updates are getting through: coasting overshoots
  const x = (t) => (t < 1 ? 20 * t : 20 + 5 * (t - 1)), v = (t) => (t < 1 ? 20 : 5);
  const list = [];
  for (let k = 0; k <= 3000; k += 33) list.push({ at: 5000 + k + 20 + (k > 1000 && k < 1500 ? 1500 - k : 0), s: { k, p: [x(k / 1000), 10, 0], v: [v(k / 1000), 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl: 0 } });
  list.sort((a, b) => a.at - b.at);
  const po = new Playout(FIXED(33, 100));
  let prev = null, worstBack = 0, starved = 0, endErr = 0;
  play(po, list, 5000, 8000, (o) => {
    if (o.starved) starved++;
    if (prev !== null) worstBack = Math.max(worstBack, prev - o.p[0]);
    prev = o.p[0];
    if (o.k > 2500) endErr = Math.max(endErr, Math.abs(o.p[0] - x(o.k / 1000)));
  });
  assert.ok(starved > 10, 'it did run out');
  assert.ok(worstBack < 0.45, `stepped back ${worstBack.toFixed(2)} m in one frame (the overshoot was about 1.5 m)`);
  assert.ok(endErr < 0.02, 'and it is back on the true path afterwards');
});

test('after a stall on the link the picture catches up within a couple of seconds, without a jump', () => {
  const list = steady(33, 12).map((d) => (d.s.k > 3000 && d.s.k <= 3600 ? { ...d, at: 5000 + 3620 + (d.s.k - 3000) * 0.01 } : d)).sort((a, b) => a.at - b.at);
  const po = new Playout(FIXED(33, 100));
  let behindAt = null, worstStep = 0, prev = null;
  play(po, list, 5000, 17000, (o, now) => {
    const want = now - 5000 - 20 - 100;                       // the sender time that should be on screen by now
    if (now > 5000 + 3620 + 2200 && behindAt === null) behindAt = want - o.k;
    if (prev) worstStep = Math.max(worstStep, dist(o.p, prev)); prev = o.p.slice();
  });
  assert.ok(behindAt !== null && behindAt < 60, `still ${behindAt && behindAt.toFixed(0)} ms behind 2.2 s after the stall`);
  assert.ok(worstStep < 22 * (1 / 60) * 1.8, `a frame moved ${worstStep.toFixed(2)} m (a frame of travel is 0.37 m)`);
});

test('an update flagged as just after a bounce: the tyre keeps falling until it lands, then leaves upwards', () => {
  // falling at 8 m/s, lands, leaves at +5 m/s; the first update after the bounce carries the outgoing velocity
  const s0 = { k: 1000, p: [0, 10.6, 0], v: [10, -8, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl: FL.AIR };
  const s1 = { k: 1066, p: [0.66, 10.06, 0], v: [10, 5, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl: FL.AIR | FL.IMPACT };
  const po = new Playout(FIXED(66, 100));
  po.push({ ...s0, k: 934, p: [-0.66, 11.1, 0] }, 2934); po.push(s0, 3000); po.push(s1, 3066); po.push({ ...s1, k: 1132, p: [1.32, 10.37, 0], fl: FL.AIR }, 3132);
  let checked = 0;
  for (let now = 3100; now < 3170; now += 4) {
    const o = po.update(now); if (!o.ok || o.k <= 1000 || o.k >= 1066) continue;
    checked++;
    assert.ok(o.v[1] < 0, `at ${o.k.toFixed(0)} ms it is still falling (vertical speed ${o.v[1].toFixed(1)})`);
    assert.ok(o.p[1] <= 10.6 + 1e-9 && o.p[1] >= 10.06 - 1e-9, 'between where it was and where it landed');
  }
  assert.ok(checked >= 5);
});

test('if the sender was paused for seconds (its clock stopped), the picture re-bases and stops waiting', () => {
  // the sender's clock stops for 3 s (app in the background), then carries on: everything after arrives 3 s "late"
  const list = steady(33, 10).map((d) => (d.s.k > 4000 ? { ...d, at: d.at + 3000 } : d));
  const po = new Playout(FIXED(33, 150));
  let lateStarved = 0, lateFrames = 0, lastBehind = 0;
  play(po, list, 5000, 5000 + 13000, (o, now) => {
    if (now > 5000 + 4000 + 3000 + 1500 && now < 5000 + 12900) { lateFrames++; if (o.starved) lateStarved++; lastBehind = po.buf[po.buf.length - 1].k - o.k; }
  });
  assert.ok(lateFrames > 200);
  assert.ok(lateStarved < 5, `${lateStarved} of ${lateFrames} frames were spent waiting after the pause`);
  assert.ok(lastBehind > 0 && lastBehind < 250, `drawing ${lastBehind.toFixed(0)} ms behind the newest update`);
});

test('a sender whose frames are long: updates say how much game time passed, and the picture follows the game', () => {
  // The game clamps a frame to 50 ms of game time. At 60 ms a frame the game runs slow; one 300 ms frame loses
  // a quarter of a second. Updates carry the real clock (k) and the game clock (sk).
  for (const [name, frame, hitchAt] of [['steady 60 ms frames', 60, -1], ['one 300 ms frame', 1000 / 60, 3000]]) {
    const list = []; const gameAt = [];                       // gameAt: [real ms, game ms] for every sender frame
    let real = 0, game = 0, hit = false;
    while (real < 8000) {
      let dt = frame; if (hitchAt > 0 && !hit && real >= hitchAt) { dt = 300; hit = true; }
      real += dt; game += Math.min(dt, 50);
      gameAt.push([real, game]);
      if (list.length === 0 || real - list[list.length - 1].s.k >= 33 - 5) list.push({ at: 5000 + real + 20, s: arcSample(game / 1000, Math.round(real), { sk: Math.round(game) }) });
    }
    const gameTime = (k) => { let i = 0; while (i < gameAt.length - 2 && gameAt[i + 1][0] < k) i++; const a = gameAt[i], b = gameAt[i + 1]; return a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (k - a[0]) / (b[0] - a[0]))); };
    const po = new Playout(FIXED(33, 150));
    let worst = 0, worstNear = 0, starved = 0, n = 0;
    play(po, list, 5000, 5000 + 7800, (o) => {
      if (o.k < 500) return;
      n++;
      if (o.starved) { starved++; return; }
      const e = dist(o.p, arc(gameTime(o.k) / 1000).p);
      // During the long frame nothing arrives: the watcher coasts 100 ms at speed, then is eased back. That
      // moment is judged on its own; everywhere else the picture must be on the path.
      if (hitchAt > 0 && o.k > hitchAt - 50 && o.k < hitchAt + 900) worstNear = Math.max(worstNear, e); else worst = Math.max(worst, e);
    });
    assert.ok(n > 350, name);
    assert.ok(starved < 25, `${name}: ${starved} of ${n} frames spent waiting`);
    assert.ok(worst < 0.03, `${name}: ${worst.toFixed(3)} m off the true path`);
    assert.ok(worstNear < 4.7, `${name}: ${worstNear.toFixed(2)} m out while recovering (coasting 100 ms at up to 44 m/s is 4.4 m)`);
  }
});

test('what a broken or hostile sender can do is bounded', () => {
  const s = (k, x) => ({ k, p: [x, 10, 0], v: [10, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl: 0 });
  // an update stamped far in the future must not become "the newest" for the rest of the round
  let po = new Playout(FIXED(33, 100));
  for (let k = 0; k <= 300; k += 33) po.push(s(k, k / 100), 1000 + k);
  assert.equal(po.push(s(3.9e9, 1), 1310), false, 'from the far future: refused');
  for (let k = 330; k <= 2000; k += 33) po.push(s(k, k / 100), 1000 + k);
  let o = null; for (let now = 1300; now < 3000; now += 1000 / 60) o = po.update(now);
  assert.ok(po.buf[po.buf.length - 1].k <= 2000);
  // two updates 5 ms and 29 m apart must not be drawn as a 5.8 km/s dash
  po = new Playout(FIXED(33, 100));
  po.push(s(0, 0), 1000); po.push(s(33, 0.33), 1033); po.push(s(38, 29.3), 1038); po.push(s(66, 29.6), 1066);
  let fastest = 0, between = 0, prev = null;
  for (let now = 1100; now < 1300; now += 1) { o = po.update(now); if (!o.ok) continue; fastest = Math.max(fastest, Math.hypot(o.v[0], o.v[1], o.v[2])); if (prev !== null && o.p[0] > 1 && o.p[0] < 28) between++; prev = o.p[0]; }
  assert.ok(fastest <= 400, `drawn speed ${fastest.toFixed(0)} m/s`);
  assert.equal(between, 0, 'a jump is a jump: no frames part-way across');
});

test('events: why a run ended (d) is a number 0-2 and nothing else (1.25)', () => {
  for (const w of [0, 1, 2]) assert.deepEqual(cleanEvent({ e: 'd', k: 5, w, junk: 1 }), { e: 'd', k: 5, w });
  for (const w of [3, -1, 1.5, NaN, Infinity, '1', null, undefined, [1], { w: 1 }]) assert.equal(cleanEvent({ e: 'd', k: 5, w }), null, String(w));
});

test('events: only the known kinds, as plain text; a queue full of far-future events does not shut out real ones', () => {
  for (const e of ['constructor', 'toString', '__proto__', 'hasOwnProperty', ['b'], ['a'], { b: 1 }, 1, null, undefined, 'bb', '']) assert.equal(cleanEvent({ e, k: 5 }), null, String(e));
  for (const e of ['b', 's', 'r', 'a']) assert.equal(cleanEvent({ e, k: 5 }).e, e);
  const q = new EventQueue(8);
  for (let i = 0; i < 8; i++) q.push({ e: 'b', k: 3e9 + i });       // never due
  assert.equal(q.push({ e: 'b', k: 1200, i: 1 }), true, 'a real event is still taken');
  assert.equal(q.length, 8);
  const played = []; q.play(1210, 400, (ev) => played.push(ev.k));
  assert.deepEqual(played, [1200]);
  q.reset(); assert.deepEqual(q.stats, { received: 0, played: 0, dropped: 0, refused: 0, lost: 0 }, 'a new round starts its counts again');
});

test('a new round starts the playout\'s counts again', () => {
  const po = new Playout(FIXED(33, 100));
  for (let k = 0; k <= 300; k += 33) po.push(sample(k / 1000, k), 1000 + k);
  po.update(1200); po.update(1900);
  assert.ok(po.stats.received > 5 && po.stats.frames === 2 && po.stats.starvedFrames >= 1);
  po.reset();
  assert.deepEqual([po.stats.received, po.stats.frames, po.stats.starvedFrames, po.stats.late, po.stats.duplicate, po.stats.snaps], [0, 0, 0, 0, 0, 0]);
});

test('a hoop taken waits for the picture like any event, but is never thrown away for being late', async () => {
  const { cleanEvent, EventQueue } = await import('../js/net/playout.js');
  assert.deepEqual(cleanEvent({ e: 'h', k: 500, id: 't2', junk: 1 }), { e: 'h', k: 500, id: 't2' });
  assert.equal(cleanEvent({ e: 'x', k: 500, id: 'rocket' }), null, 'boosts are gone: a boost event is not one');
  assert.equal(cleanEvent({ e: 'h', k: 500, id: 7 }), null, 'an id is a short word');
  assert.equal(cleanEvent({ e: 'h', k: 500, id: '' }), null);
  assert.equal(cleanEvent({ e: 'h', k: 500, id: 'x'.repeat(25) }), null);
  assert.equal(cleanEvent({ e: 'h', k: 500, id: 'trig t1<b>' }), null, 'only letters, digits, _ and -');
  assert.deepEqual(cleanEvent({ e: 'h', k: 500, id: 'woolshedRidge-t4' }), { e: 'h', k: 500, id: 'woolshedRidge-t4' });
  assert.equal(cleanEvent({ e: 'h', id: 't2' }), null, 'no time: the caller acts at once instead');
  const q = new EventQueue(8), played = [];
  q.push({ e: 'h', k: 1000, id: 't1' }); q.push({ e: 'b', k: 1000, i: 1, h: 1, g: 'mud' }); q.push({ e: 'h', k: 3000, id: 't9' });
  q.play(900, 400, (ev) => played.push(ev.e + (ev.id || '')));
  assert.deepEqual(played, [], 'not before the picture gets there');
  q.play(2000, 400, (ev) => played.push(ev.e + (ev.id || '')));
  assert.deepEqual(played, ['ht1'], 'the hoop is marked although a second late; the thud that late is not played');
  assert.equal(q.stats.dropped, 1);
  // the round ends with a hoop still waiting: it is handed over, not lost
  const left = [];
  q.flush((ev) => left.push(ev.e + ev.id));
  assert.deepEqual(left, ['ht9']);
  assert.equal(q.length, 0);
});

test('game time from the network is checked like everything else: nonsense is taken as "the game kept up"', async () => {
  const { cleanSample } = await import('../js/net/playout.js');
  const base = { k: 1000, p: [0, 0, 0], v: [1, 0, 0], q: [0, 0, 0, 1], w: [0, 5, 0], fl: 0 };
  for (const sk of ['900', NaN, -1, 1e12, null, {}, Infinity]) assert.equal(cleanSample({ ...base, sk }).sk, 1000, `sk ${String(sk)}`);
  assert.equal(cleanSample({ ...base, sk: 900 }).sk, 900);
  // and through the playout: a sender whose game time is text, runs backwards, stands still or races ahead
  for (const [name, skOf] of [['text', () => 'soon'], ['backwards', (k) => 5000 - k], ['standing still', () => 700], ['racing ahead', (k) => k * 10]]) {
    const po = new Playout(FIXED(33, 100));
    const list = []; for (let k = 0; k <= 3000; k += 33) list.push({ at: 5000 + k + 20, s: { k, sk: skOf(k), p: [k * 0.02, 10, 0], v: [20, 0, 0], q: [0, 0, 0, 1], w: [0, 0, -60], fl: 0 } });
    let n = 0, lastX = -Infinity;
    play(po, list, 5000, 8000, (o) => {
      if (o.starved || o.k < 100) return;                   // (before the first update's moment the tyre stands on it)
      n++;
      for (const v of [...o.p, ...o.v, ...o.q]) assert.ok(Number.isFinite(v), `${name}: a drawn number is not a number`);
      assert.ok(Math.abs(Math.hypot(...o.q) - 1) < 1e-6, `${name}: the orientation is a proper rotation`);
      // game time can only ever stretch or still the motion between two updates, never fling the tyre past them
      assert.ok(o.p[0] >= lastX - 1e-9, `${name}: drawn going backwards`);
      assert.ok(o.p[0] <= o.k * 0.02 + 0.7 && o.p[0] >= o.k * 0.02 - 0.7, `${name}: ${(o.p[0] - o.k * 0.02).toFixed(2)} m from the updates either side`);
      lastX = o.p[0];
    });
    assert.ok(n > 100, name);
  }
});

test('after a bounce on a slow sender, the velocity handed out is still how fast the drawn tyre moves', () => {
  // 66 ms of clock between the two updates but only 33 ms of game time (the sender's frames are long)
  const s0 = { k: 1000, sk: 500, p: [0, 10.3, 0], v: [10, -8, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl: FL.AIR };
  const s1 = { k: 1066, sk: 533, p: [0.33, 10.06, 0], v: [10, 5, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl: FL.AIR | FL.IMPACT };
  const po = new Playout(FIXED(66, 100));
  po.push({ ...s0, k: 934, sk: 467, p: [-0.33, 10.55, 0] }, 2934); po.push(s0, 3000); po.push(s1, 3066); po.push({ ...s1, k: 1132, sk: 566, p: [0.66, 10.22, 0], fl: FL.AIR }, 3132);
  let prev = null, checked = 0;
  for (let now = 3100; now < 3170; now += 2) {
    const o = po.update(now); if (!o.ok || o.k <= 1002 || o.k >= 1064) { prev = null; continue; }
    const cur = { k: o.k, p: [...o.p], v: [...o.v] };
    if (prev) {
      const dt = (cur.k - prev.k) / 1000;
      for (const a of [0, 1]) {
        const drawn = (cur.p[a] - prev.p[a]) / dt, said = (cur.v[a] + prev.v[a]) / 2;
        assert.ok(Math.abs(drawn - said) < 0.25, `axis ${a} at ${o.k.toFixed(0)} ms: drawn moving ${drawn.toFixed(2)} m/s, velocity says ${said.toFixed(2)}`);
      }
      checked++;
    }
    prev = cur;
  }
  assert.ok(checked >= 10, `checked ${checked}`);
});

test('a sender whose clock jumps seconds ahead: two updates are refused as "from the future", the third starts afresh', () => {
  // from 3 s on, every update is stamped 5 s later than it should be; they keep arriving at the usual pace
  const list = steady(33, 7).map((d) => (d.s.k >= 3000 ? { at: d.at, s: { ...d.s, k: d.s.k + 5000 } } : d));
  const po = new Playout(FIXED(33, 150));
  let refusedBefore = -1, n = 0, starved = 0, behind = 0, worst = 0;
  play(po, list, 5000, 5000 + 6900, (o, now) => {
    if (now < 5000 + 2900) { refusedBefore = po.stats.refused; return; }
    if (now < 5000 + 4500) return;                             // (the changeover itself)
    n++; if (o.starved) starved++;
    behind = po.buf[po.buf.length - 1].k - o.k;
    if (!o.starved) worst = Math.max(worst, dist(o.p, truth((o.k - 5000) / 1000).p));
  });
  assert.equal(refusedBefore, 0);
  assert.equal(po.stats.refused, 2, 'two refused, then believed');
  assert.ok(n > 100); assert.ok(starved < 5, `${starved} of ${n} frames waiting`);
  assert.ok(behind > 50 && behind < 300, `drawing ${behind.toFixed(0)} ms behind`);
  assert.ok(worst < 0.3, `${worst.toFixed(2)} m off the path after starting afresh`);
});

test('updates stamped far ahead that do not agree with each other never take over the clock', () => {
  const po = new Playout(FIXED(33, 150));
  const list = steady(33, 2);
  let i = 0;
  for (; i < list.length; i++) { po.push(list[i].s, list[i].at); po.update(list[i].at); }
  const now = list[list.length - 1].at;
  // three in a row, each "from the future", but years apart from one another: noise, not a clock that moved
  for (const k of [3.9e9, 1.2e9, 2.5e9, 3.1e9, 9e8]) po.push({ ...sample(2, k) }, now + 1);
  assert.equal(po.stats.refused, 5, 'all refused');
  assert.ok(po.buf[po.buf.length - 1].k <= 2000, 'the newest update in the buffer is still a real one');
  // real ones carry on as if nothing had happened
  assert.equal(po.push(sample(2.033, 2033), now + 34), true);
  const o = po.update(now + 34);
  assert.ok(o.ok && Math.abs((now + 34 - 5000) - o.k - 170) < 60, `still about 170 ms behind (${((now + 34 - 5000) - o.k).toFixed(0)})`);
});
