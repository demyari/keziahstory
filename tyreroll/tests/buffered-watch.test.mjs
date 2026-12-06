// Two-player, taking turns: the watcher plays a RECORDING of the other player's go, a little behind, and plays all of
// it. Nothing is skipped when the link stalls, nothing is raced through to catch up, no sound or score line is dropped
// for being late, and the turn does not change until the recording has reached the end. Each test that can be is run
// against the live way of drawing too (the way both-at-once still works), to show what the recording changes.
// Run: node --test tests/buffered-watch.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Playout, EventQueue, LINK, FL } from '../js/net/playout.js';
import { Session, PROTOCOL, PACK_MAX } from '../js/net/session.js';
import { TurnGate, GATE_GRACE_MS, GATE_MAX_MS } from '../js/net/turnGate.js';
import { makeTruth, makeSamples, rng } from './lib/netsim.mjs';

const SKEW = 123456;        // the two phones' clocks have nothing to do with each other
const truth = makeTruth({ speed: 22 });

/** Samples as the thrower sends them taking turns: `pack` at a time, each bundle leaving when its last sample is made. */
function bundles(samples, pack) {
  const out = [];
  for (let i = 0; i < samples.length; i += pack) { const list = samples.slice(i, i + pack); out.push({ sent: list[list.length - 1].k, list }); }
  return out;
}
/**
 * A link that delivers everything, in order (what the game's must-arrive path does): each message `delay` + jitter
 * late, never before the one in front, and nothing at all during a stall [from, to) on the sender's clock (ms).
 * Returns [{ at (receiver clock), ... }].
 */
function ordered(msgs, { delay = 40, jitter = 20, stalls = [], seed = 5 } = {}) {
  const r = rng(seed); let release = 0;
  return msgs.map((m) => {
    let at = m.sent + delay + jitter * r();
    for (const [from, to] of stalls) if (at >= from && at < to) at = to + r();
    if (at < release) at = release + 0.01;
    release = at;
    return { ...m, at: at + SKEW };
  });
}
/** Play deliveries at 60 frames a second. Returns one row a frame: { now, k, p, held, starved, d } once there is a picture. */
function play(po, deliveries, { seconds, events = null, evq = null, tooLate = Infinity, onEvent = null } = {}) {
  const rows = []; let di = 0, ei = 0;
  for (let now = SKEW; now < SKEW + seconds * 1000; now += 1000 / 60) {
    while (di < deliveries.length && deliveries[di].at <= now) {
      const d = deliveries[di++];
      if (d.list) for (let i = d.list.length - 1; i >= 0; i--) po.push(d.list[i], d.at, i === d.list.length - 1);     // newest first: it sets the clock
      else po.push(d.s, d.at);
    }
    if (events) while (ei < events.length && events[ei].at <= now) evq.push(events[ei++].ev);
    const o = po.update(now);
    if (!o.ok) continue;
    if (evq) evq.play(o.k, tooLate, (ev, late) => onEvent(ev, late, now));
    rows.push({ now: now - SKEW, k: o.k, p: o.p.slice(), held: o.held, starved: o.starved, d: o.d, sc: o.sc, fl: o.fl });
  }
  return rows;
}
const worstStep = (rows) => { let w = 0; for (let i = 1; i < rows.length; i++) w = Math.max(w, rows[i].k - rows[i - 1].k); return w; };
const worstError = (rows) => { let w = 0; for (const r of rows) { const t = truth(r.k / 1000); w = Math.max(w, Math.hypot(r.p[0] - t.p[0], r.p[1] - t.p[1], r.p[2] - t.p[2])); } return w; };
const behind = (rows, from, to) => { let s = 0, n = 0; for (const r of rows) if (r.now >= from && r.now < to) { s += r.now - r.k; n++; } return s / Math.max(1, n); };
const FRAME = 1000 / 60;

// ---------------------------------------------------------------------------------------------- the recording

for (const mode of ['lan', 'direct', 'relay']) {
  test(`${mode}: on an ordinary link the recording plays evenly, on the true path, never waiting`, () => {
    const T = LINK[mode].turns, net = { lan: { delay: 8, jitter: 10 }, direct: { delay: 60, jitter: 50 }, relay: { delay: 250, jitter: 200 } }[mode];
    const po = new Playout(LINK[mode]); po.configure(LINK[mode], true);
    assert.equal(po.recording, true);
    const rows = play(po, ordered(bundles(makeSamples(truth, { sendMs: T.sendMs, seconds: 14 }), T.pack), net), { seconds: 14 }).filter((r) => r.now > 2000 && r.now < 13000);
    assert.ok(rows.length > 600);
    assert.equal(rows.filter((r) => r.held).length, 0, 'frames spent waiting for the link');
    assert.ok(worstError(rows) < 0.25, `worst path error ${worstError(rows).toFixed(3)} m`);
    assert.ok(worstStep(rows) <= FRAME * 1.09, `time never runs more than a few percent fast: worst frame ${worstStep(rows).toFixed(1)} ms`);
    assert.ok(Math.min(...rows.map((r, i) => (i ? r.k - rows[i - 1].k : FRAME))) > FRAME * 0.9, 'or slow');
    const b = behind(rows, 4000, 13000);
    assert.ok(b >= T.minDelay && b < T.minDelay + net.delay + net.jitter * 2 + 300, `behind by ${b.toFixed(0)} ms`);
    assert.equal(po.stats.snaps, 0); assert.equal(po.stats.lost, 0); assert.equal(po.stats.late, 0);
  });
}

test('the link stalls for three seconds: the recording waits, then plays every moment of what it missed, from where it stopped', () => {
  const samples = makeSamples(truth, { sendMs: 33, seconds: 16 });
  const net = { delay: 60, jitter: 40, stalls: [[5000, 8000]] };
  const po = new Playout(LINK.direct); po.configure(LINK.direct, true);
  const rows = play(po, ordered(bundles(samples, 3), net), { seconds: 16 }).filter((r) => r.now > 2000 && r.now < 15500);
  const held = rows.filter((r) => r.held);
  assert.ok(held.length > 120 && held.length < 200, `it waited about 2.5 s (${held.length} frames)`);
  assert.equal(po.stats.holds, 1, 'one wait, not a stutter');
  // nothing skipped, nothing raced through, nothing run backwards
  assert.ok(worstStep(rows) <= FRAME * 1.09, `the most time one frame ever covered: ${worstStep(rows).toFixed(1)} ms (a frame is 16.7)`);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].k >= rows[i - 1].k);
  assert.ok(worstError(rows) < 0.25, `still on the true path: ${worstError(rows).toFixed(3)} m`);
  assert.equal(po.stats.snaps, 0); assert.equal(po.stats.late, 0); assert.equal(po.stats.lost, 0);
  // the price: it is further behind afterwards, and stays there rather than chase
  const before = behind(rows, 3000, 4800), after = behind(rows, 8500, 10000);
  assert.ok(before < 700, `before the stall, ${before.toFixed(0)} ms behind`);
  assert.ok(after > before + 1500, `after it, ${after.toFixed(0)} ms behind`);
  // while it waits it does not guess: the tyre stays exactly where the last update put it
  for (let i = 1; i < held.length; i++) assert.deepEqual(held[i].p, held[0].p);
});

test('... where the live picture (both at once) jumps three seconds ahead instead', () => {
  const samples = makeSamples(truth, { sendMs: 33, seconds: 16 });
  const dl = ordered(samples.map((s) => ({ sent: s.k, s })), { delay: 60, jitter: 40, stalls: [[5000, 8000]] });
  const po = new Playout(LINK.direct);
  const rows = play(po, dl, { seconds: 16 }).filter((r) => r.now > 2000 && r.now < 15500);
  assert.ok(po.stats.snaps >= 1);
  assert.ok(worstStep(rows) > 2000, `it skipped ${worstStep(rows).toFixed(0)} ms of the roll in one frame`);
});

test('ten seconds of updates arriving at once are all kept and all played (the live picture keeps two seconds)', () => {
  const samples = makeSamples(truth, { sendMs: 33, seconds: 26 });
  const po = new Playout(LINK.lan); po.configure(LINK.lan, true);
  const rows = play(po, ordered(bundles(samples, 3), { delay: 20, jitter: 10, stalls: [[4000, 14000]] }), { seconds: 26 }).filter((r) => r.now > 2000);
  assert.ok(worstStep(rows) <= FRAME * 1.09);
  assert.ok(worstError(rows) < 0.25);
  assert.equal(po.stats.lost, 0);
  assert.ok(rows[rows.length - 1].k > 15000, 'and it got well past the stall');
});

test('time lost to a stall is made up quickly while nothing is moving (they are aiming, or the tyre has stopped)', () => {
  const samples = makeSamples(truth, { sendMs: 33, seconds: 9 });
  const last = samples[samples.length - 1];
  // the tyre stops; from then on an update every quarter of a second says so
  for (let k = last.k + 250; k < 20000; k += 250) samples.push({ ...last, k, v: [0, 0, 0], w: [0, 0, 0], fl: FL.REST });
  const msgs = samples.map((s) => ({ sent: s.k, list: [s] }));
  const po = new Playout(LINK.direct); po.configure(LINK.direct, true);
  const rows = play(po, ordered(msgs, { delay: 60, jitter: 40, stalls: [[5000, 8000]] }), { seconds: 20 });
  const moving = behind(rows, 8500, 9500), stopped = behind(rows, 16000, 19000);
  assert.ok(moving > 2000, `still ${moving.toFixed(0)} ms behind while it rolls`);
  // (back to the distance it means to keep, which is longer for a while after a stall: the buffer has learnt)
  const end = rows[rows.length - 1];
  assert.ok(stopped < moving - 800 && end.now - end.k < po.stats.delayMs + 250, `${stopped.toFixed(0)} ms once it has stopped, ${(end.now - end.k).toFixed(0)} at the end (it means to keep ${po.stats.delayMs.toFixed(0)})`);
  // ... and the rolling part was not hurried to get there
  const roll = rows.filter((r) => r.k < last.k - 50 && r.now > 2000);
  assert.ok(worstStep(roll) <= FRAME * 1.09);
});

test('the distance and score shown belong to the moment being drawn, not to the latest news', () => {
  const samples = makeSamples(truth, { sendMs: 33, seconds: 6 }).map((s) => ({ ...s, d: Math.round(s.k / 10), sc: s.k, a: 0.25, g: 'mud' }));
  for (const rec of [true, false]) {
    const po = new Playout(LINK.relay); po.configure(LINK.relay, rec);
    const dl = rec ? ordered(bundles(samples, 6), { delay: 200, jitter: 50 }) : ordered(samples.map((s) => ({ sent: s.k, s })), { delay: 200, jitter: 50 });
    const rows = play(po, dl, { seconds: 6 }).filter((r) => r.now > 2500);
    assert.ok(rows.length > 100);
    for (const r of rows) {
      assert.ok(r.sc <= r.k && r.sc > r.k - 80, `score of ${r.sc} at ${r.k.toFixed(0)}`);
      assert.ok(Math.abs(r.d - r.k / 10) < 9);
    }
    assert.equal(po.out.a, 0.25); assert.equal(po.out.g, 'mud');
  }
  // junk in those fields is cleaned like everything else
  const po = new Playout(LINK.lan);
  po.push({ ...samples[0], d: 1e9, sc: 'lots', a: 9, g: '<b>x' }, 1000);
  const o = po.update(1500);
  assert.equal(o.d, 1e5); assert.equal(o.sc, 0); assert.equal(o.a, 0.7); assert.equal(o.g, 'bx');
});

test('a recording does not coast past its last update; the live picture still does (for a tenth of a second)', () => {
  const s = makeSamples(truth, { sendMs: 33, seconds: 2 });
  const at = (rec) => {
    const po = new Playout(LINK.lan); po.configure(LINK.lan, rec);
    for (const x of s) po.push(x, x.k + 10 + SKEW);
    let o = null;
    for (let now = SKEW; now < SKEW + 4000; now += FRAME) o = po.update(now);
    return { k: o.k, held: o.held, p: o.p.slice() };
  };
  const last = s[s.length - 1];
  const rec = at(true), live = at(false);
  assert.equal(rec.k, last.k); assert.equal(rec.held, true); assert.deepEqual(rec.p, last.p);
  assert.equal(live.k, last.k + 100); assert.equal(live.held, false);
});

// ---------------------------------------------------------------------------------------------- what happened

/** The thrower's events: a thud about every 300 ms, stamped when it happened, sent at once on the must-arrive path. */
const thuds = (seconds) => { const out = []; for (let k = 500; k < seconds * 1000; k += 290) out.push({ sent: k, ev: { e: 'b', k, i: 0.5, h: 1, g: 'pasture' } }); return out; };

test('every sound is played, each as the picture reaches its moment, however long the link stalled', () => {
  const samples = makeSamples(truth, { sendMs: 33, seconds: 16 });
  // one link carries both, in the order they were sent (bundles leave when their last sample is made)
  const all = [...bundles(samples, 3), ...thuds(15.5)].sort((a, b) => a.sent - b.sent);
  const dl = ordered(all, { delay: 60, jitter: 40, stalls: [[5000, 8000]] });
  const po = new Playout(LINK.direct); po.configure(LINK.direct, true);
  const evq = new EventQueue(); evq.limit(4096);
  const heard = [];
  play(po, dl.filter((d) => d.list), { seconds: 20, events: dl.filter((d) => d.ev), evq, onEvent: (ev, late) => heard.push({ k: ev.k, late }) });
  assert.equal(heard.length, thuds(15.5).length, 'all of them');
  assert.equal(evq.stats.dropped, 0);
  for (const h of heard) assert.ok(h.late >= 0 && h.late < 2 * FRAME, `the thud at ${h.k} was played ${h.late.toFixed(1)} ms after its moment`);
  for (let i = 1; i < heard.length; i++) assert.ok(heard[i].k > heard[i - 1].k, 'in order');
});

test('... where the live way drops the sounds a stall made late', () => {
  const samples = makeSamples(truth, { sendMs: 33, seconds: 16 });
  // positions on the quick path that may lose them; events on the path that re-sends, stalled for a second and a half
  const fast = samples.map((s) => ({ at: s.k + 40 + SKEW, s }));
  const ev = ordered(thuds(15.5), { delay: 60, jitter: 40, stalls: [[5000, 6500]] });
  const po = new Playout(LINK.direct), evq = new EventQueue();
  const heard = [];
  play(po, fast, { seconds: 17, events: ev, evq, tooLate: 400, onEvent: (e) => heard.push(e.k) });
  assert.ok(evq.stats.dropped >= 3, `dropped unplayed: ${evq.stats.dropped}`);
  assert.equal(heard.length + evq.stats.dropped, thuds(15.5).length);
});

test('the queue of things waiting for the picture can be made as long as a recording needs', () => {
  const q = new EventQueue();
  assert.equal(q.max, 192);
  q.limit(4096);
  for (let k = 0; k < 3000; k++) q.push({ e: 'b', k, i: 0.5, h: 0, g: '' });
  assert.equal(q.length, 3000); assert.equal(q.stats.refused, 0);
  let n = 0; q.play(1e9, Infinity, () => n++);
  assert.equal(n, 3000); assert.equal(q.stats.dropped, 0);
});

// ---------------------------------------------------------------------------------------------- the session

function pair() {
  const mk = () => ({ onOpen: null, onMessage: null, onClose: null, open: false, sent: [], other: null,
    host() { return Promise.resolve({ port: 1, ips: ['10.0.0.1'] }); },
    join() { this.open = true; this.other.open = true; this.other.onOpen('peer'); this.onOpen('peer'); return Promise.resolve(); },
    send(m) { this.sent.push(m); const o = this.other; const copy = JSON.parse(JSON.stringify(m)); queueMicrotask(() => o.onMessage && o.open && o.onMessage(copy)); },
    close() { this.open = false; } });
  const a = mk(), b = mk(); a.other = b; b.other = a;
  return [a, b];
}
const tick = () => new Promise((r) => setTimeout(r, 5));
const noTimers = { setInterval: () => 0, clearInterval: () => {} };
function log() { const ev = []; return { ev, cb: new Proxy({}, { get: (_, k) => (...args) => { ev.push([k, ...args]); } }) }; }
async function round(turns) {
  const [ta, tb] = pair(), A = log(), B = log();
  const host = new Session(ta, A.cb, noTimers), join = new Session(tb, B.cb, noTimers);
  await host.host(1); await join.join('10.0.0.1', 1); await tick();
  join.setReady({ tyreId: 'car', sizeIndex: 1, rimId: 'none' });
  host.setSite('trig', false, turns);
  host.setReady({ tyreId: 'truck', sizeIndex: 0, rimId: 'truckSteel' });
  await tick();
  return { ta, tb, A, B, host, join };
}
const st = (k) => ({ k, sk: k, p: [k, 1, 0], v: [1, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl: 0 });

test('taking turns, the thrower\'s states travel in bundles on the path that must arrive, complete before the news that the go is over', async () => {
  assert.ok(PROTOCOL >= 11);      // (bundles came in 11)
  const { ta, B, host } = await round(true);
  assert.equal(host.turn, 'mine');
  host.sendState(st(1), 1);                               // aiming: each goes at once
  host.throwNow();
  ta.sent.length = 0;
  for (let k = 10; k < 17; k++) host.sendState(st(k), 3);   // rolling: three at a time
  assert.deepEqual(ta.sent.map((m) => m.t + ':' + m.b.map((s) => s.k).join(',')), ['sb:10,11,12', 'sb:13,14,15']);
  host.finish({ total: 500 }, 16.4);
  assert.deepEqual(ta.sent.slice(2).map((m) => m.t), ['sb', 'done'], 'the one still waiting goes first');
  assert.deepEqual(ta.sent[2].b.map((s) => s.k), [16]);
  assert.equal(ta.sent[3].k, 16.4);
  for (const m of ta.sent) assert.equal(m.pv, PROTOCOL);
  await tick();
  const got = B.ev.filter((e) => e[0] === 'onPeerStates').map((e) => e[1].map((s) => s.k).join(','));
  assert.deepEqual(got, ['1', '10,11,12', '13,14,15', '16']);
  assert.equal(B.ev.filter((e) => e[0] === 'onPeerState').length, 0);
  const done = B.ev.find((e) => e[0] === 'onPeerDone');
  assert.equal(done[1].total, 500); assert.equal(done[2], 16.4);
  const order = B.ev.map((e) => e[0]).filter((n) => /States|Done|Turn/.test(n));
  assert.deepEqual(order.slice(-3), ['onPeerStates', 'onPeerDone', 'onTurn']);
});

test('both at once, states still go one at a time on the quick path, and a bundle means nothing', async () => {
  const { ta, tb, A, B, host, join } = await round(false);
  ta.sent.length = 0;
  host.sendState(st(5), 3); host.sendState(st(6), 3);
  assert.deepEqual(ta.sent.map((m) => m.t), ['s', 's']);
  join.t.send({ t: 'sb', pv: PROTOCOL, b: [st(1)] });
  await tick();
  assert.equal(A.ev.filter((e) => e[0] === 'onPeerStates').length, 0);
  assert.equal(host.stats.stale, 1);
  assert.equal(B.ev.filter((e) => e[0] === 'onPeerState').length, 2);
  void tb;
});

test('a bundle that is not a short list of states is not passed on; a go that ends without a time still ends', async () => {
  const { tb, A, B, host, join } = await round(true);
  host.throwNow(); await tick();
  const n = () => B.ev.filter((e) => e[0] === 'onPeerStates').length;
  for (const b of [null, 'x', {}, [], Array.from({ length: PACK_MAX + 1 }, (_, i) => st(i))]) host.t.send({ t: 'sb', pv: PROTOCOL, r: 1, b });
  await tick();
  assert.equal(n(), 0);
  host.t.send({ t: 'sb', pv: PROTOCOL, r: 1, b: Array.from({ length: PACK_MAX }, (_, i) => st(i)) });      // (r: the round; see buffered-review.test.mjs)
  await tick();
  assert.equal(n(), 1);
  // asking for more in a bundle than a bundle may carry sends at the limit
  host.t.sent.length = 0;
  for (let k = 0; k < PACK_MAX + 2; k++) host.sendState(st(k), 99);
  assert.equal(host.t.sent.length, 1); assert.equal(host.t.sent[0].b.length, PACK_MAX);
  host.t.send({ t: 'done', pv: PROTOCOL, result: { total: 7 }, k: 'soon' });
  await tick();
  const done = B.ev.find((e) => e[0] === 'onPeerDone');
  assert.equal(done.length, 2, 'no time passed on');
  assert.equal(join.turn, 'mine');
  void tb; void A;
});

test('states left waiting when a round ends do not turn up in the next one', async () => {
  const { ta, host, join } = await round(true);
  host.throwNow();
  host.sendState(st(1), 3);
  host.finish({ total: 1 }, 2); await tick();
  join.throwNow(); join.sendState(st(3), 3); join.finish({ total: 2 }, 4); await tick();
  assert.equal(host.phase, 'results');
  host.sendState(st(9), 3);                 // (the results screen: one more, left waiting)
  ta.sent.length = 0;
  join.seen(); await tick();                // (the other phone has shown the scores: the host's choice goes at once)
  host.next('again'); await tick();
  assert.equal(host.phase, 'aim');
  host.sendState(st(20), 1);
  // (the one left waiting goes out before the news of the new round, marked as last round's; nothing of it is in round 2)
  assert.deepEqual(ta.sent.filter((m) => m.t !== 'p').map((m) => (m.t === 'sb' ? `sb r${m.r} ${m.b.map((s) => s.k).join(',')}` : m.t)), ['sb r1 9', 'next', 'start', 'sb r2 20']);
});

// ---------------------------------------------------------------------------------------------- the gate

test('the turn does not change until the recording has reached the moment their tyre stopped', () => {
  const g = new TurnGate(), did = [];
  assert.equal(g.defer(() => did.push('early')), false, 'nothing held: do it now');
  assert.equal(g.hold(9000, 7200, 100000), true);        // their tyre stopped at 9000 on their clock; my recording is at 7200
  assert.equal(g.holding, true);
  assert.equal(g.defer(() => did.push('my turn')), true);
  assert.equal(g.defer(() => did.push('toast')), true);
  assert.equal(g.update(8000, 100800), false);
  assert.equal(g.update(8999.9, 101790), false);
  assert.deepEqual(did, []);
  assert.equal(g.update(9000, 101800), true);
  assert.deepEqual(did, ['my turn', 'toast'], 'in the order they came');
  assert.equal(g.holding, false);
  assert.equal(g.stats.lastWaitMs, 1800); assert.equal(g.stats.gaveUp, 0);
  assert.equal(g.defer(() => did.push('x')), false);
});

test('it does not wait when there is nothing to wait for, and never for ever', () => {
  const g = new TurnGate();
  assert.equal(g.hold(9000, 9000, 0), false, 'the recording is already there');
  assert.equal(g.hold(9000, NaN, 0), false, 'there is no picture');
  assert.equal(g.hold(NaN, 5000, 0), false, 'they did not say when');
  // the recording stops coming (their phone went away): it lets go once it has had the time it needed and some more
  const did = [];
  // (the time is counted in frames drawn: here one every 10 ms)
  const letsGoAfter = (playK, from, most) => { for (let t = 10; t <= most; t += 10) if (g.update(playK, from + t)) return t; return -1; };
  // (one that moves on and then stands still is given up on once it has stood still that long)
  g.hold(9000, 7000, 50000); g.defer(() => did.push('go'));
  assert.equal(letsGoAfter(7500, 50000, 60000), 10 + GATE_GRACE_MS);
  assert.deepEqual(did, ['go']); assert.equal(g.stats.gaveUp, 1);
  // however far behind it claims to be: one that stands still, after that long; one that crawls, after GATE_MAX_MS
  g.hold(1e9, 0, 0); g.defer(() => did.push('late'));
  assert.equal(letsGoAfter(1, 0, 90000), 10 + GATE_GRACE_MS);
  g.hold(1e9, 0, 0); g.defer(() => did.push('crawl'));
  let crawl = 0, at = -1;
  for (let t = 10; t <= 200000 && at < 0; t += 10) if (g.update(++crawl, t)) at = t;
  assert.equal(at, GATE_MAX_MS);
  // the picture going away lets go at once
  g.hold(9000, 7000, 0); g.defer(() => did.push('gone'));
  assert.equal(g.update(NaN, 1), true);
  assert.deepEqual(did, ['go', 'late', 'crawl', 'gone']);
});

test('what is let through can hold the gate again (their second go ends while the first ending is still playing); one that throws does not stop the rest', () => {
  const g = new TurnGate(), did = [];
  const was = console.error; console.error = () => {};
  try {
    g.hold(1000, 0, 0);
    g.defer(() => { throw new Error('boom'); });
    g.defer(() => { did.push('a'); g.hold(2000, 1000, 10); });
    g.defer(() => did.push('b'));
    assert.equal(g.update(1000, 10), true);
    assert.deepEqual(did, ['a'], 'b waits behind the new hold');
    assert.equal(g.holding, true);
    assert.equal(g.update(2000, 20), true);
    assert.deepEqual(did, ['a', 'b']);
  } finally { console.error = was; }
  g.hold(5000, 0, 0); g.defer(() => did.push('never'));
  g.clear();
  assert.equal(g.holding, false);
  assert.equal(g.update(9999, 99999), false);
  assert.deepEqual(did, ['a', 'b']);
});
