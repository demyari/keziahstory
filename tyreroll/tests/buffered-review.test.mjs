// Tyre Roll: Awhitu — what the independent review of the watcher's recording found, each as a test that failed first.
//   1. the round changing hands while the other phone is still watching the recording
//   2. the thrower's phone standing still for a while (a glance at another app, a long hitch)
//   3. what a relayed game costs the public brokers
//   4. a thrower whose frames are long
//   5. the edges of the gate and of the recording that nothing was testing
import test from 'node:test';
import assert from 'node:assert/strict';
import { Playout, LINK, FL, cleanSample, nextStamp } from '../js/net/playout.js';
import { Session, PROTOCOL, PACK_MAX, EV_MAX, HELD_MAX, NEXT_WAIT_MS, CARD_MS, cleanSel } from '../js/net/session.js';
import { TurnGate, GATE_GRACE_MS, GATE_MAX_MS } from '../js/net/turnGate.js';
import { buildWheelSpec, pressureRange, rimsFor, TYRES } from '../js/data/tyres.js';
import { makeTruth, makeSamples, rng } from './lib/netsim.mjs';

const SKEW = 123456, FRAME = 1000 / 60;

// ---- two real Sessions joined by a link that delivers everything, in order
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
function log() { const ev = []; return { ev, cb: new Proxy({}, { get: (_, k) => (...args) => { ev.push([k, ...args]); } }) }; }
const names = (ev, from = 0) => ev.slice(from).map((e) => e[0]).filter((n) => n !== 'onPhase');
const st = (k, fl = 0) => ({ k, sk: k, p: [k / 100, 1, 0], v: [1, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl });
async function game(turns, clock = { t: 1e6 }) {
  const [ta, tb] = pair(), A = log(), B = log(), ticks = [];
  const opts = { setInterval: (f) => { ticks.push(f); return ticks.length; }, clearInterval: () => {}, now: () => clock.t };
  const host = new Session(ta, A.cb, opts), join = new Session(tb, B.cb, opts);
  await host.host(1); await join.join('10.0.0.1', 1); await tick();
  join.setReady({ tyreId: 'car', sizeIndex: 1, rimId: 'none' });
  host.setSite('trig', false, turns);
  host.setReady({ tyreId: 'truck', sizeIndex: 0, rimId: 'truckSteel' });
  await tick();
  return { ta, tb, A, B, host, join, clock, ticks };
}
/** Play the round out: both tyres thrown and stopped, so both Sessions are at the results. */
async function playRound(g) {
  const { host, join } = g;
  if (host.turns) {
    const [first, second] = host.turn === 'mine' ? [host, join] : [join, host];
    first.throwNow(); await tick(); first.finish({ total: 100 }, 5000); await tick();
    second.throwNow(); await tick(); second.finish({ total: 200 }, 9000); await tick();
  } else {
    host.throwNow(); join.throwNow(); await tick();
    host.finish({ total: 100 }, 5000); join.finish({ total: 200 }, 6000); await tick();
  }
  assert.equal(host.phase, 'results'); assert.equal(join.phase, 'results');
}
const sentTypes = (t, from = 0) => t.sent.slice(from).map((m) => m.t).filter((x) => x !== 'p');

// =====================================================================================================================
// 1. The round changes hands
// =====================================================================================================================

for (const turns of [true, false]) {
  test(`${turns ? 'taking turns' : 'both at once'}: the host's "Again!" waits until the other phone has shown the scores`, async () => {
    const g = await game(turns);
    await playRound(g);
    const from = g.ta.sent.length, a0 = g.A.ev.length;
    assert.equal(g.host.next('again'), false, 'it does not go yet');
    await tick();
    assert.deepEqual(sentTypes(g.ta, from), [], 'nothing was said to the other phone');
    assert.equal(g.host.round, 1); assert.equal(g.host.phase, 'results');
    assert.deepEqual(g.A.ev.slice(a0), [['onNextWaiting', true]], 'the host is told it is waiting');
    g.join.seen(); await tick();                      // (the other phone: the scores are on its screen)
    assert.deepEqual(sentTypes(g.ta, from), ['next', 'start']);
    assert.equal(g.host.round, 2); assert.equal(g.join.round, 2);
    assert.equal(g.join.phase, 'aim');
    assert.ok(names(g.A.ev, a0).includes('onNextWaiting') && g.A.ev.slice(a0).some((e) => e[0] === 'onNextWaiting' && e[1] === false), 'and told when the wait is over');
  });
}

test('when the other phone has already shown the scores, the host\'s choice goes at once', async () => {
  const g = await game(true);
  await playRound(g);
  g.join.seen(); await tick();
  const a0 = g.A.ev.length;
  assert.equal(g.host.next('garage'), true);
  await tick();
  assert.deepEqual(names(g.A.ev, a0), ['onNext']);
  assert.deepEqual(names(g.B.ev).slice(-1), ['onNext']);
});

test('a second choice made while waiting replaces the first', async () => {
  const g = await game(true);
  await playRound(g);
  g.host.next('again'); g.host.next('sites');
  const b0 = g.B.ev.length;
  g.join.seen(); await tick();
  assert.equal(g.host.round, 1, 'no new round was started');
  assert.deepEqual(g.B.ev.slice(b0).filter((e) => e[0] === 'onNext'), [['onNext', 'sites']]);
});

test('"the scores are up" means this round\'s scores: one left over from another round, or said too early, counts for nothing', async () => {
  const g = await game(true);
  // (too early: nobody has thrown)
  g.join.seen(); await tick();
  assert.equal(g.tb.sent.filter((m) => m.t === 'seen').length, 0, 'it is not even sent before the results');
  g.tb.send({ t: 'seen', pv: PROTOCOL, r: 1 }); await tick();
  await playRound(g);
  assert.equal(g.host.next('again'), false, 'an early one did not count');
  g.tb.send({ t: 'seen', pv: PROTOCOL, r: 7 }); g.tb.send({ t: 'seen', pv: PROTOCOL }); g.tb.send({ t: 'seen', pv: PROTOCOL, r: '1' }); await tick();
  assert.equal(g.host.round, 1, 'nor one from another round, nor one that does not say');
  g.tb.send({ t: 'seen', pv: PROTOCOL, r: 1 }); await tick();
  assert.equal(g.host.round, 2);
});

test('the host does not wait for ever: after long enough its choice goes anyway', async () => {
  const g = await game(true);
  await playRound(g);
  assert.ok(NEXT_WAIT_MS >= 31000, 'longer than the gate on the other phone can hold (30 s)');
  assert.equal(g.host.next('again'), false);
  const pass = async (ms) => { for (let t = 0; t < ms; t += 1000) { g.clock.t += 1000; for (const f of g.ticks) f(); await tick(); } };   // (keep-alives pass both ways)
  await pass(NEXT_WAIT_MS - 1000);
  assert.equal(g.host.round, 1, 'not yet');
  assert.equal(g.host.phase, 'results');
  await pass(1000);
  assert.equal(g.host.round, 2, 'the keep-alive tick let it go');
  // and pressed after that long, it does not wait at all
  const h = await game(true);
  await playRound(h);
  h.clock.t += NEXT_WAIT_MS;
  assert.equal(h.host.next('again'), true);
});

test('a new round that arrives while this phone is still watching the last one waits, whole and in order, until the scores have been shown', async () => {
  const g = await game(true);
  await playRound(g);                                  // round 1: the host first
  g.join.seen(); g.host.seen(); await tick();
  g.host.next('again'); await tick();
  assert.equal(g.join.round, 2);
  await playRound(g);                                  // round 2: the joiner first, the host second...
  // ...so the host has the scores at once, while the other phone is still watching its recording of the host's go.
  // The host waits (that the other phone showed round 1's scores says nothing about round 2's); here it has waited as
  // long as it will, and goes.
  assert.equal(g.host.next('again'), false);
  g.clock.t += NEXT_WAIT_MS;
  const b0 = g.B.ev.length;
  assert.equal(g.host.next('again'), true);
  assert.equal(g.host.round, 3); assert.equal(g.host.turn, 'mine', 'round 3: the host throws first');
  g.host.sendState(st(1000, FL.AIM), 1);
  g.host.throwNow();
  g.host.sendEvent({ e: 'b', k: 1010, i: 0.5, h: 1, g: 'pasture' });
  for (let k = 1033; k < 1130; k += 33) g.host.sendState(st(k), 3, 33);
  g.host.sendChat('hurry up');
  await tick();
  assert.equal(g.join.round, 2, 'the other phone is still in the round it is watching');
  assert.equal(g.join.phase, 'results');
  assert.deepEqual(names(g.B.ev, b0), ['onChat'], 'nothing of the new round has reached its game (talk still gets through)');
  g.join.seen(); await tick();
  assert.equal(g.join.round, 3); assert.equal(g.join.theirs.thrown, true);
  assert.deepEqual(names(g.B.ev, b0), ['onChat', 'onStartAim', 'onPeerStates', 'onPeerThrown', 'onPeerEvent', 'onPeerStates'], 'then all of it, in the order it was sent');
  const states = g.B.ev.slice(b0).filter((e) => e[0] === 'onPeerStates').flatMap((e) => e[1].map((s) => s.k));
  assert.deepEqual(states, [1000, 1033, 1066, 1099], 'with every update of the new go');
});

test('the host\'s other choices are kept the same way, and its leaving is not kept at all', async () => {
  const g = await game(true);
  await playRound(g);
  g.clock.t += NEXT_WAIT_MS;
  const b0 = g.B.ev.length;
  assert.equal(g.host.next('garage'), true);
  await tick();
  assert.deepEqual(names(g.B.ev, b0), [], 'the scores have not been shown: the tyre shed can wait');
  assert.equal(g.join.phase, 'results');
  g.join.seen(); await tick();
  assert.deepEqual(g.B.ev.slice(b0).filter((e) => e[0] === 'onNext'), [['onNext', 'garage']]);
  // the host leaves while a new round is being kept: that is acted on at once
  const h = await game(true);
  await playRound(h);
  h.clock.t += NEXT_WAIT_MS;
  h.host.next('again'); await tick();
  assert.equal(h.join.round, 1);
  h.host.leave(); await tick();
  assert.equal(h.join.phase, 'idle');
  assert.deepEqual(h.B.ev[h.B.ev.length - 1], ['onClosed', 'the other player left']);
});

test('a new round whose "next" never came is kept all the same', async () => {
  const g = await game(true);
  await playRound(g);
  const b0 = g.B.ev.length;
  // (the host's choice went missing; what starts the round did not)
  g.ta.send({ t: 'start', pv: PROTOCOL, siteId: 'trig', ramps: false, sels: { host: g.host.mine.sel, join: g.join.mine.sel }, round: 2, turns: true, first: 'join', seed: 7 });
  await tick();
  assert.equal(g.join.round, 1); assert.equal(g.join.phase, 'results');
  assert.deepEqual(names(g.B.ev, b0), [], 'the scores have not been shown yet');
  g.join.seen(); await tick();
  assert.equal(g.join.round, 2); assert.equal(g.join.phase, 'aim');
});

test('what happened at the end of one round is not sent as part of the next', async () => {
  const g = await game(true);
  await playRound(g);
  g.join.seen(); await tick();
  // (the other phone's hill is still settling behind the scores: something breaks, and no update follows it in time)
  g.join.sendEvent({ e: 'o', k: 9500, ty: 'p', id: 3, a: [1, 0] });
  const from = g.tb.sent.length;
  g.host.next('again'); await tick();
  assert.equal(g.join.round, 2);
  g.join.sendState(st(100, FL.AIM), 1);
  const sb = g.tb.sent.slice(from).filter((m) => m.t === 'sb');
  assert.deepEqual(sb.map((m) => [m.r, m.b.length, m.e ? m.e.length : 0]), [[2, 1, 0]]);
});

test('what is held does not grow without end: past the limit it is let through as it is', async () => {
  const g = await game(true);
  await playRound(g);
  g.clock.t += NEXT_WAIT_MS;
  g.host.next('again');
  for (let i = 0; i < HELD_MAX + 5; i++) g.ta.send({ t: 'chatx', pv: PROTOCOL });      // (anything at all)
  await tick();
  assert.equal(g.join.round, 2, 'the new round was let in');
  assert.equal(g.join.phase, 'aim');
});

test('an update from the round before is not drawn in this one', async () => {
  for (const turns of [true, false]) {
    const g = await game(turns);
    await playRound(g);
    g.join.seen(); await tick();
    // the other phone's resting tyre is still being sent as the host starts round 2
    g.join.sendState(st(9100, FL.REST), 1);
    g.host.next('again');
    const a0 = g.A.ev.length;
    await tick();
    assert.equal(g.host.round, 2);
    assert.deepEqual(names(g.A.ev, a0).filter((n) => n === 'onPeerState' || n === 'onPeerStates'), [], `${turns ? 'bundle' : 'update'} of round 1 dropped`);
    assert.ok(g.host.stats.stale >= 1);
    g.join.sendState(st(100, FL.AIM), 1); await tick();
    assert.equal(names(g.A.ev, a0).filter((n) => n === 'onPeerState' || n === 'onPeerStates').length, 1, 'one of round 2 is drawn');
  }
});

// =====================================================================================================================
// 3. What a relayed game costs
// =====================================================================================================================

test('through the relay a recording is 15 samples a second, three to a message (30 a second on a direct link)', () => {
  assert.deepEqual([LINK.relay.turns.sendMs, LINK.relay.turns.pack], [66, 3]);
  assert.deepEqual([LINK.lan.turns.sendMs, LINK.lan.turns.pack], [33, 3]);
  assert.deepEqual([LINK.direct.turns.sendMs, LINK.direct.turns.pack], [33, 3]);
  const po = new Playout(LINK.relay); po.configure(LINK.relay, true);
  assert.equal(po.sendMs, 198, 'the buffer covers one message');
});

test('taking turns, what happened to the tyre travels in the same message as where it was', async () => {
  const g = await game(true);
  g.host.throwNow(); await tick();
  const from = g.ta.sent.length, b0 = g.B.ev.length;
  g.host.sendState(st(100), 3, 33);
  g.host.sendEvent({ e: 'b', k: 110, i: 0.5, h: 1, g: 'pasture' });
  g.host.sendState(st(133), 3, 33);
  g.host.sendEvent({ e: 's', k: 140, i: 0.4 });
  g.host.sendState(st(166), 3, 33);
  await tick();
  const sent = g.ta.sent.slice(from);
  assert.deepEqual(sent.map((m) => m.t), ['sb'], 'one message, where there were three');
  assert.deepEqual(sent[0].b.map((s) => s.k), [100, 133, 166]);
  assert.deepEqual(sent[0].e.map((e) => [e.e, e.k]), [['b', 110], ['s', 140]]);
  assert.equal(sent[0].r, 1, 'and says which round it belongs to');
  // the watcher is given the events first: they are waiting when the picture gets to them
  assert.deepEqual(names(g.B.ev, b0), ['onPeerEvent', 'onPeerEvent', 'onPeerStates']);
});

test('anything else that must arrive goes after what was waiting, never before it', async () => {
  const g = await game(true);
  g.host.throwNow(); await tick();
  const from = g.ta.sent.length;
  g.host.sendState(st(100), 3, 33);
  g.host.sendEvent({ e: 'b', k: 110, i: 0.5, h: 1, g: 'pasture' });
  g.host.sendHit('trig-t1', 120);
  g.host.sendEvent({ e: 's', k: 130, i: 0.4 });
  g.host.sendBoost('nitro', 140);
  g.host.sendEvent({ e: 'a', k: 150, kind: 'air', label: 'Big air', pts: 50 });
  g.host.finish({ total: 5 }, 160);
  await tick();
  assert.deepEqual(sentTypes(g.ta, from), ['sb', 'hit', 'sb', 'boost', 'sb', 'done']);
  assert.deepEqual(g.ta.sent.slice(from).filter((m) => m.t === 'sb').map((m) => [m.b.length, m.e ? m.e.length : 0]), [[1, 1], [0, 1], [0, 1]]);
  // keep-alives do not hurry a bundle out
  const h = await game(true);
  h.host.throwNow(); await tick();
  const f2 = h.ta.sent.length;
  h.host.sendState(st(100), 3, 33);
  for (const f of h.ticks) f();
  assert.deepEqual(h.ta.sent.slice(f2).map((m) => m.t).filter((t) => t === 'sb'), []);
});

test('a burst of events does not make one huge message', async () => {
  const g = await game(true);
  g.host.throwNow(); await tick();
  const from = g.ta.sent.length, b0 = g.B.ev.length;
  for (let i = 0; i < EV_MAX * 2 + 3; i++) g.host.sendEvent({ e: 'o', k: 200 + i, ty: 'p', id: i, a: [1, 0] });
  g.host.sendState(st(300), 1);
  await tick();
  const sbs = g.ta.sent.slice(from).filter((m) => m.t === 'sb');
  assert.deepEqual(sbs.map((m) => m.e.length), [EV_MAX, EV_MAX, 3]);
  assert.equal(g.B.ev.slice(b0).filter((e) => e[0] === 'onPeerEvent').length, EV_MAX * 2 + 3, 'and every one arrives');
  // contacts are the big ones (192 numbers): a few of those are a message by themselves
  const f2 = g.ta.sent.length;
  for (let i = 0; i < 12; i++) g.host.sendEvent({ e: 'c', k: 400 + i, c: new Array(192).fill(1.234) });
  g.host.flushState();
  const sizes = g.ta.sent.slice(f2).map((m) => JSON.stringify(m).length);
  assert.ok(sizes.length >= 3 && Math.max(...sizes) < 9000, `no message over 9 kB: ${sizes}`);
});

test('a bundle from the network is checked: its round, the size of both lists, and that it carries something', async () => {
  const g = await game(true);
  g.host.throwNow(); await tick();
  const b0 = g.B.ev.length, stale0 = g.join.stats.stale;
  const ev = { e: 's', k: 5, i: 0.4 };
  const bad = [
    { b: [st(1)] },                                                   // no round
    { r: 2, b: [st(1)] },                                             // another round
    { r: 1, b: [], e: [] }, { r: 1 }, { r: 1, b: 'x' },               // nothing in it
    { r: 1, b: Array.from({ length: PACK_MAX + 1 }, (_, i) => st(i)) },
    { r: 1, b: [st(1)], e: Array.from({ length: EV_MAX + 1 }, () => ev) },
    { r: 1, b: [st(1)], e: 'x' },
  ];
  for (const m of bad) g.ta.send({ t: 'sb', pv: PROTOCOL, ...m });
  await tick();
  assert.deepEqual(names(g.B.ev, b0), []);
  assert.equal(g.join.stats.stale - stale0, bad.length);
  g.ta.send({ t: 'sb', pv: PROTOCOL, r: 1, e: [ev, null, 7, ev] }); await tick();
  assert.deepEqual(names(g.B.ev, b0), ['onPeerEvent', 'onPeerEvent'], 'events alone are fine; what is not an event at all is passed over');
  assert.equal(g.B.ev[g.B.ev.length - 1][1].r, 1, 'each is marked with the round, as before');
});

test('both at once nothing changes: events go one at a time, updates on the quick path', async () => {
  const g = await game(false);
  g.host.throwNow(); g.join.throwNow(); await tick();
  const from = g.ta.sent.length;
  g.host.sendState(st(100), 3, 33);
  g.host.sendEvent({ e: 'b', k: 110, i: 0.5, h: 1, g: 'pasture' });
  assert.deepEqual(sentTypes(g.ta, from), ['s', 'ev']);
  assert.equal(g.ta.sent[from].r, 1);
});

// =====================================================================================================================
// 4. A thrower whose frames are long
// =====================================================================================================================

/** The messages a real Session makes of these samples. */
async function bundled(samples, mode) {
  const g = await game(true);
  g.host.throwNow(); await tick();
  const T = LINK[mode].turns, from = g.ta.sent.length;
  for (const s of samples) g.host.sendState(s, T.pack, T.sendMs);
  g.host.flushState();
  return g.ta.sent.slice(from).filter((m) => m.t === 'sb').map((m) => ({ sent: m.b[m.b.length - 1].k, list: m.b }));
}

test('a bundle is closed by time as well as by count: a slow phone does not make the watcher wait for three long frames', async () => {
  const truth = makeTruth({ speed: 22 });
  const gaps = {};
  for (const fps of [60, 30, 20, 12, 8]) {
    const samples = makeSamples(truth, { sendMs: 28, seconds: 10, frameMs: 1000 / fps });      // (the game samples a few ms early: main.js mpStream)
    const msgs = await bundled(samples, 'lan');
    assert.equal(msgs.reduce((n, m) => n + m.list.length, 0), samples.length, 'every sample is sent');
    let worst = 0; for (let i = 1; i < msgs.length; i++) worst = Math.max(worst, msgs[i].sent - msgs[i - 1].sent);
    gaps[fps] = { worst, per: samples.length / msgs.length };
  }
  assert.ok(gaps[60].per > 2.7 && gaps[30].per > 2.7, `at 60 and 30 frames a second, still three to a message: ${JSON.stringify(gaps)}`);
  assert.ok(gaps[12].worst < 180, `at 12 frames a second a message at least every 180 ms, where it was up to 290: ${gaps[12].worst}`);
  assert.ok(gaps[20].worst < 175 && gaps[8].worst < 190, JSON.stringify(gaps));
});

test('watching a thrower at 12 frames a second, the recording does not keep stopping to wait', async () => {
  const truth = makeTruth({ speed: 22 });
  for (const [mode, net] of [['lan', { delay: 8, jitter: 10 }], ['direct', { delay: 60, jitter: 50 }]]) {
    const samples = makeSamples(truth, { sendMs: LINK[mode].turns.sendMs - 5, seconds: 20, frameMs: 1000 / 12 });
    const msgs = await bundled(samples, mode);
    const r = rng(5); let release = 0;
    const dl = msgs.map((m) => { let at = m.sent + net.delay + net.jitter * r(); if (at < release) at = release + 0.01; release = at; return { ...m, at: at + SKEW }; });
    const po = new Playout(LINK[mode]); po.configure(LINK[mode], true);
    let di = 0, held = 0, frames = 0;
    for (let now = SKEW; now < SKEW + 20000; now += FRAME) {
      while (di < dl.length && dl[di].at <= now) { const d = dl[di++]; for (let i = d.list.length - 1; i >= 0; i--) po.push(d.list[i], d.at, i === d.list.length - 1); }
      const o = po.update(now);
      if (!o.ok || now - SKEW < 5000 || now - SKEW > 19000) continue;
      frames++; if (o.held) held++;
    }
    assert.ok(frames > 800);
    assert.equal(held, 0, `${mode}: frames spent waiting`);
  }
});

// =====================================================================================================================
// 2. The thrower's phone stands still for a while
// =====================================================================================================================

const truth20 = makeTruth({ speed: 20 });
/**
 * The thrower's stream as their phone makes it: stamped with real time (k), and with the game time that passed (sk),
 * which is 50 ms at most for one frame however long the frame took. awayAim / awayRoll: ms the page was stopped while
 * aiming / 3 s into the roll. hitch, every: a long frame of `hitch` ms every `every` ms of the roll. plainSk: an older
 * sender that does not say the game time.
 */
function stream({ awayAim = 0, awayRoll = 0, hitch = 0, every = 2000, rollSecs = 10, plainSk = false } = {}) {
  const msgs = [];
  let k = 0, sk = 0;
  const mk = (o) => { const s = { k: Math.round(k), sk: Math.round(sk), ...o }; if (plainSk) delete s.sk; return s; };
  const aim = (n) => { for (let i = 0; i < n; i++) { msgs.push({ sent: k, list: [mk({ p: [0, 101, 0], v: [0, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl: FL.AIM })] }); k += 250; sk += 250; } };
  aim(8);
  if (awayAim) { k += awayAim; sk += 50; }
  aim(4);
  const throwK = k;
  msgs.push({ sent: k, list: [mk({ p: [0, 101, 0], v: [0, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl: FL.AIM })] });
  let pack = [], g = 0, gone = false, nextHitch = every;
  const stops = [];                     // [from, to] on the thrower's clock: their screen was frozen
  while (g < rollSecs * 1000) {
    g += 33.4; k += 33.4; sk += 33.4;
    if (awayRoll && !gone && g > 3000) { gone = true; stops.push([k, k + awayRoll]); k += awayRoll; sk += 50; g += 50; }
    if (hitch && g >= nextHitch) { nextHitch += every; stops.push([k, k + hitch]); k += hitch; sk += 50; g += 50; }
    const t = truth20(g / 1000);
    pack.push(mk({ p: t.p.map((x) => +x.toFixed(3)), v: t.v.map((x) => +x.toFixed(2)), q: t.q.map((x) => +x.toFixed(4)), w: t.w.map((x) => +x.toFixed(2)), fl: t.air ? FL.AIR : 0, g }));
    if (pack.length === 3) { msgs.push({ sent: k, list: pack }); pack = []; }
  }
  const t = truth20(g / 1000), doneK = Math.round(k);
  pack.push(mk({ p: t.p.map((x) => +x.toFixed(3)), v: [0, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl: FL.REST }));
  msgs.push({ sent: k, list: pack, done: doneK });
  for (let i = 1; i < 60; i++) { k += 250; sk += 250; msgs.push({ sent: k, list: [mk({ p: t.p.map((x) => +x.toFixed(3)), v: [0, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl: FL.REST })] }); }
  return { msgs, throwK, doneK, stops };
}
/** Watch it over a perfect 30 ms link, as main.js does: the recording, and the gate that holds the turn. */
function watchStream(opt, { recording = true, lat = 30 } = {}) {
  const { msgs, throwK, doneK, stops } = stream(opt);
  const po = new Playout(LINK.lan); po.configure(LINK.lan, recording);
  const gate = new TurnGate();
  const r = { throwK, doneK, seenThrowLate: NaN, behindNearEnd: NaN, turnLate: NaN, creep: 0, waited: 0, worstStep: 0, frames: 0, gaveUp: 0, shown: 0, worstErr: 0, leastBehind: Infinity, heldAfter: 0 };
  let di = 0, doneAt = NaN, prev = null, turnAt = NaN, nowMs = 0;
  for (let now = SKEW; now < SKEW + 150000; now += FRAME) {
    nowMs = now - SKEW;
    while (di < msgs.length && msgs[di].sent + lat <= nowMs) {
      const d = msgs[di++];
      for (let i = d.list.length - 1; i >= 0; i--) po.push(d.list[i], now, i === d.list.length - 1);
      if (d.done) { doneAt = nowMs; gate.hold(d.done, po.playK, now); if (!gate.defer(() => { turnAt = nowMs; })) turnAt = nowMs; }
    }
    if (gate.holding) gate.update(po.out.ok ? po.playK : NaN, now);
    const o = po.update(now);
    if (!o.ok) continue;
    if (!(r.seenThrowLate === r.seenThrowLate) && o.k > throwK + 34) r.seenThrowLate = nowMs - (throwK + lat);
    if (o.k > throwK + 34 && o.k < doneK) {
      r.frames++;
      const moved = prev ? Math.hypot(o.p[0] - prev[0], o.p[1] - prev[1], o.p[2] - prev[2]) : 1;
      if (moved > r.worstStep) r.worstStep = moved;
      // a tyre that is rolling on their phone, drawn all but still here, with nothing said about waiting
      if (o.held) r.waited++; else if (moved < 0.02) r.creep++;
      // (how close to the newest news it ever played, and waiting it did when their phone was not standing still)
      if (nowMs - (o.k + lat) < r.leastBehind) r.leastBehind = nowMs - (o.k + lat);
      if (o.held && !stops.some(([from, to]) => nowMs >= from && nowMs <= to + lat + 400)) r.heldAfter++;
      if (o.k > doneK - 3000 && !(r.behindNearEnd === r.behindNearEnd)) r.behindNearEnd = nowMs - (o.k + lat);
    }
    prev = o.p.slice();
    if (turnAt === turnAt) { r.turnLate = turnAt - doneAt; break; }
  }
  r.gaveUp = gate.stats.gaveUp; r.stops = stops;
  return r;
}

test('the thrower\'s page stops for five seconds mid-roll: the watcher waits with it, then carries on its usual distance behind', () => {
  const plain = watchStream({});
  assert.ok(plain.behindNearEnd < 500 && plain.turnLate < 500 && plain.creep === 0, `an ordinary roll first: ${JSON.stringify(plain)}`);
  const r = watchStream({ awayRoll: 5000 });
  assert.ok(r.behindNearEnd < plain.behindNearEnd + 150, `three seconds from the end it is ${Math.round(r.behindNearEnd)} ms behind (an ordinary roll: ${Math.round(plain.behindNearEnd)}; it was 4.6 s)`);
  assert.ok(r.turnLate < plain.turnLate + 150, `and the turn comes ${Math.round(r.turnLate)} ms after their tyre stopped`);
  assert.ok(r.waited > 250, `while their phone stood still it said it was waiting (${r.waited} frames)`);
  assert.ok(r.creep < 40, `and it did not draw a rolling tyre creeping along for seconds: ${r.creep} frames`);
  assert.ok(r.worstStep < 0.9, `nothing was jumped over: the furthest it moved in a frame was ${r.worstStep.toFixed(2)} m (a third of a metre is a frame at this speed)`);
  assert.equal(r.gaveUp, 0);
});

test('when their phone comes back, the recording does not run up to the newest news: it keeps its usual distance, and does not run dry', () => {
  const plain = watchStream({});
  for (const away of [5000, 15000]) {
    const r = watchStream({ awayRoll: away });
    assert.ok(r.leastBehind > plain.leastBehind - 20, `away ${away} ms: the closest it came to the newest news was ${Math.round(r.leastBehind)} ms (an ordinary roll: ${Math.round(plain.leastBehind)})`);
    assert.equal(r.heldAfter, 0, 'and once their phone was back it did not have to wait for it again');
  }
});

test('... and fifteen seconds is no different', () => {
  const plain = watchStream({}), r = watchStream({ awayRoll: 15000 });
  assert.ok(r.behindNearEnd < plain.behindNearEnd + 150 && r.turnLate < plain.turnLate + 150 && r.creep < 40 && r.worstStep < 0.9, JSON.stringify(r));
});

test('the thrower looks at another app while aiming, comes back and throws: the watcher sees the throw when it happens', () => {
  const plain = watchStream({});
  for (const away of [10000, 30000]) {
    const r = watchStream({ awayAim: away });
    assert.ok(r.seenThrowLate < plain.seenThrowLate + 150, `away ${away / 1000} s: the throw is seen ${Math.round(r.seenThrowLate)} ms after the news of it (an ordinary one: ${Math.round(plain.seenThrowLate)})`);
    assert.ok(r.behindNearEnd < plain.behindNearEnd + 150);
  }
});

test('a phone that hitches for half a second every two seconds does not leave the watcher further and further behind', () => {
  const plain = watchStream({ rollSecs: 30 });
  for (const hitch of [300, 500, 1000]) {
    const r = watchStream({ hitch, every: 2000, rollSecs: 30 });
    assert.ok(r.behindNearEnd < plain.behindNearEnd + 200, `hitches of ${hitch} ms: ${Math.round(r.behindNearEnd)} ms behind near the end (an ordinary roll: ${Math.round(plain.behindNearEnd)})`);
    assert.ok(r.worstStep < 0.9, `nothing jumped over (${r.worstStep.toFixed(2)} m)`);
    assert.equal(r.gaveUp, 0);
  }
});

test('what the tyre did while their phone was catching up is played at its true speed, not smeared over the stop', () => {
  // one long frame of a second: the game did 50 ms of work in it. Drawn: still for the stop, then those 50 ms as they were.
  const po = new Playout(LINK.lan); po.configure(LINK.lan, true);
  const a = truth20(1), b = truth20(1.05);
  const s = (k, sk, t) => ({ k, sk, p: t.p, v: t.v, q: t.q, w: t.w, fl: 0 });
  po.push(s(1000, 1000, a), SKEW + 1000);
  po.push(s(2000, 1050, b), SKEW + 2000);
  po.push(s(2033, 1083, truth20(1.083)), SKEW + 2033);
  const at = (k) => { po.playK = k; po.lastNow = NaN; po.base = 0; po.delay = 0; return po.update(k); };      // (draw this moment of their clock)
  const o1 = at(1400);
  assert.ok(Math.hypot(o1.p[0] - a.p[0], o1.p[1] - a.p[1], o1.p[2] - a.p[2]) < 1e-6, 'during the stop it is where it stopped');
  assert.deepEqual(o1.v, [0, 0, 0]);
  const mid = truth20(1.025), o2 = at(1975);
  assert.ok(Math.hypot(o2.p[0] - mid.p[0], o2.p[1] - mid.p[1], o2.p[2] - mid.p[2]) < 0.02, 'halfway through the 50 ms it is where it truly was');
  assert.ok(Math.abs(o2.v[0] - mid.v[0]) < 1.5, `moving at its true speed (${o2.v[0].toFixed(1)} against ${mid.v[0].toFixed(1)} m/s)`);
});

test('a sender that does not say how much game time passed is played as before, and so is the live picture', () => {
  const old = watchStream({ awayRoll: 5000, plainSk: true });
  assert.ok(old.behindNearEnd > 4000, 'no game time, no way to tell a stop from slow going: the five seconds are played as sent');
  // the same stop as the test above, drawn 400 ms into it
  const a = truth20(1), b = truth20(1.05);
  const s = (k, sk, t) => { const m = { k, p: t.p, v: t.v, q: t.q, w: t.w, fl: 0 }; if (sk != null) m.sk = sk; return m; };
  const moved = (recording, withSk) => {
    const po = new Playout(LINK.lan); po.configure(LINK.lan, recording);
    po.push(s(1000, withSk ? 1000 : null, a), SKEW + 1000); po.push(s(2000, withSk ? 1050 : null, b), SKEW + 2000);
    po.playK = 1400; po.lastNow = NaN; po.base = 0; po.delay = 0;
    const o = po.update(1400);
    return Math.hypot(o.p[0] - a.p[0], o.p[1] - a.p[1], o.p[2] - a.p[2]);
  };
  assert.ok(moved(true, true) < 1e-6, 'the recording, told the game time: still');
  assert.ok(moved(true, false) > 0.1, 'the recording, not told: on its way, as before');
  assert.ok(moved(false, true) > 0.1, 'both at once is not a recording: it is not touched by this');
});

// =====================================================================================================================
// 5. Edges nothing was testing
// =====================================================================================================================

test('the gate: a stopping time that is not a number is nothing to wait for', () => {
  for (const k of [undefined, null, NaN, '9000', Infinity]) {
    const g = new TurnGate();
    assert.equal(g.hold(k, 5000, 1000), false, String(k));
    assert.equal(g.holding, false);
    assert.equal(g.defer(() => {}), false);
  }
  const g = new TurnGate();
  assert.equal(g.hold(9000, undefined, 1000), false);
  assert.equal(g.hold(9000, 5000, 1000), true);
});

test('the gate: a later stopping time moves it on; an earlier one does not bring it back', () => {
  const g = new TurnGate(), did = [];
  g.hold(9000, 6000, 0); g.defer(() => did.push('scores of the first go'));
  g.hold(20000, 6500, 500); g.defer(() => did.push('my turn after the second'));
  g.hold(4000, 6600, 600);
  assert.equal(g.update(9000, 3000), false, 'the first moment is not enough any more');
  assert.deepEqual(did, []);
  assert.equal(g.update(19999, 14000), false);
  assert.equal(g.update(20000, 14016), true);
  assert.deepEqual(did, ['scores of the first go', 'my turn after the second']);
  // and the time it will wait at most moves with it
  const h = new TurnGate(); let ran = 0;
  h.hold(9000, 6000, 0); h.defer(() => ran++);
  let t = 0, let1 = -1;
  for (; t < 500; t += 10) h.update(6400, t);
  h.hold(20000, 6500, 500);
  // (the recording now plays slower than their clock, 0.9x: 15.1 s to get to the second stop. The first go's
  // patience, 6 s, would have given up on it)
  for (; t <= 40000 && let1 < 0; t += 10) if (h.update(6400 + 0.9 * (t - 500), t)) let1 = t;
  assert.ok(Math.abs(let1 - (500 + (20000 - 6400) / 0.9)) <= 20, `the first go's patience is not the limit any more: it is what the second needs (it let go at ${let1})`);
  assert.equal(ran, 1); assert.equal(h.stats.gaveUp, 0);
});

test('the gate: once cleared, what was put aside is never run', () => {
  const g = new TurnGate(); let ran = 0;
  g.hold(9000, 6000, 0); g.defer(() => ran++); g.defer(() => ran++);
  g.clear();
  assert.equal(g.holding, false);
  g.hold(9000, 6000, 0);
  assert.equal(g.update(9000, 100), true);
  assert.equal(ran, 0);
});

const still = (k, fl) => ({ k, sk: k, p: [1, 2, 3], v: [0, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl });
test('the recording: out of updates on a tyre that is at rest, or still in the hand, is not "waiting for their phone"', () => {
  for (const fl of [FL.REST, FL.AIM, 0]) {
    const po = new Playout(LINK.lan); po.configure(LINK.lan, true);
    po.push(still(0, fl), SKEW); po.push(still(250, fl), SKEW + 250);
    let held = 0;
    for (let now = SKEW; now < SKEW + 3000; now += FRAME) { const o = po.update(now); if (o.ok && o.held) held++; }
    if (fl) { assert.equal(held, 0, `flags ${fl}`); assert.equal(po.stats.holds, 0); }
    else assert.ok(held > 100, 'a rolling tyre that stops arriving is waited for');
  }
});

test('the recording: only the newest update of a bundle says how late the link is', () => {
  // a perfect link: bundles of three arrive 20 ms after their newest sample was made
  const mk = (clockAll) => {
    const po = new Playout(LINK.lan); po.configure(LINK.lan, true);
    for (let k = 0; k < 10000; k += 100) for (let j = 2; j >= 0; j--) po.push(st(k + j * 33), SKEW + k + 66 + 20, clockAll || j === 2);
    return po;
  };
  const po = mk(false);
  assert.ok(po.jitter < 0.5, `a steady link measures as steady: ${po.jitter.toFixed(2)} ms`);
  assert.ok(Math.abs(po.base - (SKEW + 20)) < 0.5, 'and its lateness as 20 ms');
  assert.ok(po.peak < 1);
  const all = mk(true);
  assert.ok(all.jitter > 10 && all.peak > 30, 'whereas every one of them counted would call it a jittery, late one');
});

test('the recording: what has been played is let go (a long go does not pile up)', () => {
  const po = new Playout(LINK.lan); po.configure(LINK.lan, true);
  let most = 0, k = 0;
  for (let now = SKEW; now < SKEW + 120000; now += FRAME) {
    while (k <= now - SKEW - 20) { po.push(st(k), now); k += 33; }
    po.update(now);
    if (po.buf.length > most) most = po.buf.length;
  }
  assert.ok(most < 40, `never more than a second or so waiting: ${most}`);
  assert.equal(po.stats.lost, 0);
});

test('the recording: a new round starts with nothing left over from the last', () => {
  const po = new Playout(LINK.lan); po.configure(LINK.lan, true);
  po.push({ ...still(100, FL.AIM), a: 0.5, d: 77, sc: 900, g: 'mud' }, 1000);
  po.update(1500);
  assert.deepEqual([po.out.a, po.out.d, po.out.sc, po.out.g], [0.5, 77, 900, 'mud']);
  po.reset();
  assert.ok(Number.isNaN(po.out.a));
  assert.deepEqual([po.out.d, po.out.sc, po.out.g, po.out.fl, po.out.ok], [0, 0, '', 0, false]);
});

test('two updates made in the same frame do not share a stamp (the second was being thrown away as a copy)', () => {
  assert.equal(nextStamp(5000.4, NaN), 5000);
  assert.equal(nextStamp(5000.4, 4990), 5000);
  assert.equal(nextStamp(5000.4, 5000), 5001, 'the tyre\'s last update, made in the frame it stopped');
  assert.equal(nextStamp(5000.4, 5003), 5004);
  const po = new Playout(LINK.lan); po.configure(LINK.lan, true);
  let last = NaN;
  const a = (last = nextStamp(5000.4, last)), b = (last = nextStamp(5000.4, last));
  assert.equal(po.push(st(a, 0), SKEW + a), true);
  assert.equal(po.push(st(b, FL.REST), SKEW + a), true, 'the one that says it has stopped is kept');
  assert.equal(po.stats.duplicate, 0);
});

test('an update can say the tyre is in the water (the watcher\'s music and sound go under with it)', () => {
  assert.equal(FL.WET, 64);
  const good = st(100);
  assert.equal(cleanSample({ ...good, fl: FL.WET | FL.AIR }).fl, FL.WET | FL.AIR);
  assert.equal(cleanSample({ ...good, fl: 4095 }).fl, 127, 'bits that mean nothing are still dropped');
});

// =====================================================================================================================
// 6. After the second review
// =====================================================================================================================

/** One go as a watcher gets it: aim, a roll at 20 m/s, the stop. Each message says when it arrives. */
function plainGo({ mode = 'lan', lat = 20, rollMs = 12000, awayAt = 0, away = 0, stallFrom = 0, stall = 0 } = {}) {
  const T = LINK[mode].turns, msgs = [];
  let k = 0, sk = 0, x = 0, pack = [];
  const mk = (fl) => ({ k: Math.round(k), sk: Math.round(sk), p: [+x.toFixed(3), 1, 0], v: fl ? [0, 0, 0] : [20, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl });
  for (let i = 0; i < 4; i++) { msgs.push({ sent: k, list: [mk(FL.AIM)] }); k += 250; sk += 250; }
  msgs.push({ sent: k, list: [mk(FL.AIM)] });
  const throwK = k, stops = [];
  let g = 0, gone = false;
  while (g < rollMs) {
    let frame = T.sendMs, game = T.sendMs;
    if (away && !gone && g >= awayAt) { gone = true; stops.push([Math.round(k), Math.round(k + away)]); frame += away; game = 50; }
    k += frame; sk += game; g += game; x += 20 * game / 1000;
    pack.push(mk(0));
    if (pack.length === T.pack || frame > T.sendMs * 2) { msgs.push({ sent: k, list: pack }); pack = []; }
  }
  k += 1; pack.push(mk(FL.REST)); msgs.push({ sent: k, list: pack });
  const doneK = Math.round(k);
  for (let i = 0; i < 40; i++) { k += 250; sk += 250; msgs.push({ sent: k, list: [mk(FL.REST)] }); }
  // the link: for `stall` ms from `stallFrom` after the throw nothing arrives; it all comes together afterwards, in order
  const q0 = throwK + stallFrom, q1 = q0 + stall;
  let last = 0;
  for (const m of msgs) { let at = m.sent + lat; if (stall && m.sent >= q0 && at < q1) at = q1; if (at <= last) at = last + 0.01; last = at; m.at = at; }
  return { msgs, throwK, doneK, stops, mode };
}
/** Draw it, frames starting `firstFrame` ms in. How much of the roll was never drawn (their phone standing still is not roll)? */
function drawGo(go, { firstFrame = 0 } = {}) {
  const { msgs, throwK, doneK, stops, mode } = go;
  const po = new Playout(LINK[mode]); po.configure(LINK[mode], true); po.reset();
  const stopped = (a, b) => stops.reduce((n, [from, to]) => n + Math.max(0, Math.min(b, to) - Math.max(a, from)), 0);
  let di = 0, prevK = NaN, prevX = NaN, neverDrawn = 0, jump = 0, first = NaN, end = false;
  const feed = (now) => { while (di < msgs.length && msgs[di].at <= now) { const d = msgs[di++]; for (let i = d.list.length - 1; i >= 0; i--) po.push(d.list[i], SKEW + d.at, i === d.list.length - 1); } };
  for (let now = firstFrame; now < firstFrame + 90000 && !end; now += FRAME) {
    feed(now);
    const o = po.update(SKEW + now);
    if (!o.ok) continue;
    if (!(first === first)) { first = o.k; if (o.k > throwK) neverDrawn += o.k - throwK; }
    else if (o.k > throwK && prevK < doneK) {
      const moving = (Math.min(o.k, doneK) - Math.max(prevK, throwK)) - stopped(prevK, o.k);
      if (moving > FRAME * 2.2 + 5) { neverDrawn += moving; jump = Math.max(jump, Math.abs(o.p[0] - prevX)); }
    }
    prevK = o.k; prevX = o.p[0];
    if (o.k >= doneK) end = true;
  }
  return { neverDrawn: Math.round(neverDrawn), jump, first, end, po, report: po.report() };
}

test('a recording starts at the beginning of what it has, however late the watcher\'s first frame is', () => {
  for (const late of [0, 3000, 10000]) {
    const go = plainGo({}), r = drawGo(go, { firstFrame: go.throwK + late });
    assert.ok(r.end, 'it got to the end');
    assert.equal(r.neverDrawn, 0, `first frame ${late} ms after the throw: ${r.neverDrawn} ms of the roll was never drawn (it began at ${Math.round(r.first - go.throwK)} ms into the go)`);
    assert.equal(r.report.skippedMs, 0, 'and its own count of what it passed over agrees');
    assert.equal(r.report.lost + r.report.refused + r.report.late, 0);
  }
});

test('where a recording is, before it has drawn anything: at the start of what it holds', () => {
  const po = new Playout(LINK.lan); po.configure(LINK.lan, true); po.reset();
  assert.ok(Number.isNaN(po.where()), 'nothing yet');
  po.push(st(5000, FL.AIM), SKEW + 5020); po.push(st(5250), SKEW + 5270); po.push(st(5283), SKEW + 5303);
  assert.equal(po.where(), 5000);
  // the news that their tyre has stopped comes before this phone has drawn a frame of the go: the turn waits for it
  const gate = new TurnGate();
  assert.equal(gate.hold(9000, po.where(), 0), true);
  for (let now = 5400; now < 6400; now += FRAME) po.update(SKEW + now);
  assert.ok(po.playK > 5100, 'it is playing');
  assert.equal(po.where(), po.playK);
  assert.equal(gate.update(po.where(), 16), false, 'and goes on waiting while the recording plays');
  po.reset();
  assert.ok(Number.isNaN(po.where()));
});

test('the link goes quiet while the thrower\'s phone stands still: when it all arrives nothing is thrown away', () => {
  const cases = [
    ['link quiet 6 s, their phone never stops', { mode: 'relay', lat: 180, stallFrom: 3000, stall: 6000 }],
    ['their phone away 3 s, link fine', { mode: 'relay', lat: 180, awayAt: 5000, away: 3000 }],
    ['link quiet 6 s, their phone away 3 s inside it (relay)', { mode: 'relay', lat: 180, stallFrom: 3000, stall: 6000, awayAt: 5000, away: 3000 }],
    ['the same on a direct link', { mode: 'direct', lat: 60, stallFrom: 3000, stall: 6000, awayAt: 5000, away: 3000 }],
    ['link quiet 4 s, away 2.5 s inside it', { mode: 'relay', lat: 180, stallFrom: 3000, stall: 4000, awayAt: 4000, away: 2500 }],
    ['link quiet 12 s from the throw, away 3 s at 8 s', { mode: 'relay', lat: 180, stallFrom: 500, stall: 12000, awayAt: 8000, away: 3000 }],
  ];
  for (const [name, opt] of cases) {
    const r = drawGo(plainGo(opt));
    assert.ok(r.end, `${name}: it got to the end`);
    assert.equal(r.neverDrawn, 0, `${name}: ${r.neverDrawn} ms of rolling never drawn (the tyre jumped ${r.jump.toFixed(1)} m)`);
    assert.equal(r.report.refused, 0, `${name}: updates refused`);
    assert.equal(r.report.skippedMs, 0, `${name}: its own count`);
  }
});

test('the live picture (both at once) still refuses an update stamped seconds ahead', () => {
  const po = new Playout(LINK.lan); po.configure(LINK.lan, false);
  for (let k = 0; k < 2000; k += 33) po.push(st(k), SKEW + k + 20);
  assert.equal(po.push(st(60000), SKEW + 2053), false);
  assert.equal(po.stats.refused, 1);
});

test('the scores stay up a while before a phone says it has shown them, and time the page was not drawing does not count', async () => {
  assert.ok(CARD_MS >= 2000 && CARD_MS + GATE_GRACE_MS < NEXT_WAIT_MS, 'long enough to read; and the host outwaits the card and a stuck recording together');
  const g = await game(true);
  g.join.frame(16); g.join.scoresShown(); g.join.frame(16); await tick();            // (not at the scores: it starts nothing)
  await playRound(g);
  for (let t = 0; t < CARD_MS * 2; t += 16) g.join.frame(16);
  await tick();
  assert.equal(g.tb.sent.filter((m) => m.t === 'seen').length, 0, 'said too early, it counts for nothing once the scores do come');
  const from = g.ta.sent.length;
  g.join.scoresShown();
  assert.equal(g.host.next('again'), false, 'the host is quick: its choice waits');
  for (let t = 16; t < CARD_MS - 20; t += 16) g.join.frame(16);
  await tick();
  assert.equal(g.tb.sent.filter((m) => m.t === 'seen').length, 0, 'not said yet');
  assert.equal(g.join.phase, 'results'); assert.equal(g.host.round, 1);
  g.join.frame(16); g.join.frame(16); g.join.frame(16); await tick();
  assert.equal(g.tb.sent.filter((m) => m.t === 'seen').length, 1, 'said once the card has been up long enough');
  assert.deepEqual(sentTypes(g.ta, from), ['next', 'start']);
  assert.equal(g.join.round, 2);
  g.join.frame(5000); await tick();
  assert.equal(g.tb.sent.filter((m) => m.t === 'seen').length, 1, 'and only once');
  // a page that was not drawing (one frame, seconds long): that is not time the player had to read the card
  const h = await game(true);
  await playRound(h);
  h.join.scoresShown();
  h.join.frame(60000); await tick();
  assert.equal(h.tb.sent.filter((m) => m.t === 'seen').length, 0);
  // and a countdown left over from one round says nothing in the next
  const j = await game(true);
  await playRound(j);
  j.join.scoresShown(); j.join.seen(); j.host.next('again'); await tick();
  await playRound(j);
  for (let t = 0; t < CARD_MS * 2; t += 16) j.join.frame(16);
  await tick();
  assert.equal(j.tb.sent.filter((m) => m.t === 'seen').length, 1, 'round 2\'s card was never shown: nothing said');
});

test('a new round kept for a phone that was away is let in from a frame, not from inside the showing of the scores', async () => {
  const g = await game(true);
  await playRound(g);
  g.clock.t += NEXT_WAIT_MS;
  g.host.next('again'); await tick();
  const b0 = g.B.ev.length;
  g.join.scoresShown();                              // (the game: the card is going up)
  assert.equal(g.join.round, 1, 'the card is not replaced by the new round in the same breath');
  assert.deepEqual(names(g.B.ev, b0), []);
  for (let t = 0; t <= CARD_MS + 32; t += 16) g.join.frame(16);
  assert.equal(g.join.round, 2);
  assert.deepEqual(names(g.B.ev, b0), ['onStartAim']);
});

test('what the other phone says its score was is kept within sane numbers', async () => {
  const g = await game(true);
  g.host.throwNow(); await tick();
  // (as the text of a message gives them: 1e999 reads as infinity. Straight to the session, as a real link hands it over)
  g.tb.onMessage(JSON.parse('{"t":"done","pv":' + PROTOCOL + ',"k":5000,"result":{"total":1e999,"distance":1e999,"topSpeed":1e999,"targets":1e999,"headline":7,"tyreName":{"a":1}}}'));
  await tick();
  const d = g.join.theirs.done;
  assert.ok(d, 'it still counts as their tyre having stopped');
  for (const f of ['total', 'distance', 'topSpeed', 'targets']) assert.ok(Number.isFinite(d[f]) && d[f] >= 0 && d[f] <= 1e7, `${f}: ${d[f]}`);
  assert.equal(typeof d.headline, 'string'); assert.equal(typeof d.tyreName, 'string');
  const h = await game(true);
  h.host.throwNow(); await tick();
  h.tb.onMessage(JSON.parse('{"t":"done","pv":' + PROTOCOL + ',"k":5000,"result":{"total":-50,"distance":"far","topSpeed":-1e999,"targets":-3}}')); await tick();
  assert.deepEqual([h.join.theirs.done.total, h.join.theirs.done.distance, h.join.theirs.done.topSpeed, h.join.theirs.done.targets], [-50, 0, 0, 0],
    'a score below zero is a real score (a magpie swoop is -75): it is not turned into 0');
});

test('a "start" is only taken for the next round, with a real spot and two real tyre choices', async () => {
  const g = await game(true);
  const sels = { host: g.host.mine.sel, join: g.join.mine.sel }, b0 = g.B.ev.length;
  const start = (o) => ({ t: 'start', pv: PROTOCOL, siteId: 'trig', ramps: false, sels, round: 2, turns: true, first: 'join', seed: 7, ...o });
  // (the round is under way: the host's tyre is rolling)
  g.host.throwNow(); await tick();
  for (const bad of [start({ round: 1 }), start({ round: -3 }), start({ round: 2.5 }), start({ round: '2' }), start({ round: 1e9 }), start({ round: 2 })]) g.ta.send(bad);
  await tick();
  assert.equal(g.join.round, 1); assert.equal(g.join.phase, 'run');
  assert.equal(g.join.theirs.thrown, true, 'a second "start" in the middle of a round does not wipe it');
  assert.deepEqual(names(g.B.ev, b0).filter((n) => n === 'onStartAim'), []);
  g.host.finish({ total: 100 }, 5000); await tick();
  g.join.throwNow(); await tick(); g.join.finish({ total: 200 }, 9000); await tick();
  g.join.seen(); await tick();
  const b1 = g.B.ev.length;
  // (at the scores, where a "start" is expected: still only the next round's)
  for (const bad of [start({ round: 1 }), start({ round: 0 }), start({ round: 2.5 }), start({ round: '2' }), start({ round: 1e9 }), start({ round: null })]) g.ta.send(bad);
  await tick();
  assert.equal(g.join.round, 1); assert.equal(g.join.phase, 'results', 'a round number that is not the next one starts nothing');
  for (const bad of [start({ siteId: 'x'.repeat(5000) }), start({ siteId: 7 }), start({ sels: { host: 7, join: sels.join } }), start({ sels: { host: sels.host, join: { tyreId: { a: 1 } } } }), start({ sels: null })]) g.ta.send(bad);
  await tick();
  assert.equal(g.join.round, 1, 'none of those started anything'); assert.equal(g.join.phase, 'results');
  g.ta.send(start({ sels: { host: { tyreId: 'truck', sizeIndex: 1e9, rimId: 'r'.repeat(5000), psi: 500, evil: 'x' }, join: sels.join } }));
  await tick();
  assert.equal(g.join.round, 2);
  const at = g.B.ev.slice(b1).find((e) => e[0] === 'onStartAim')[1];
  assert.deepEqual(Object.keys(at.theirs).sort(), ['psi', 'rimId', 'sizeIndex', 'tyreId'], 'only known fields');
  assert.ok(at.theirs.sizeIndex >= 0 && at.theirs.sizeIndex <= 31 && at.theirs.rimId.length <= 32 && at.theirs.psi <= 1.6, JSON.stringify(at.theirs).slice(0, 120));
});

test('names of things from the other phone are cut to a sane length', async () => {
  assert.equal(cleanSel({ tyreId: 't'.repeat(5000), sizeIndex: -4, rimId: 'r'.repeat(5000) }).tyreId.length, 32);
  assert.equal(cleanSel({ tyreId: 'car', sizeIndex: -4 }).sizeIndex, 0);
  const [ta, tb] = pair(), B = log();
  const opts = { setInterval: () => 1, clearInterval: () => {} };
  const host = new Session(ta, {}, opts), join = new Session(tb, B.cb, opts);
  await host.host(1); await join.join('10.0.0.1', 1); await tick();
  ta.send({ t: 'site', pv: PROTOCOL, siteId: 's'.repeat(5000) }); await tick();
  assert.deepEqual(B.ev.filter((e) => e[0] === 'onSite'), [], 'a spot with a name that long is not a spot');
  ta.send({ t: 'ready', pv: PROTOCOL, sel: { tyreId: 't'.repeat(5000), sizeIndex: 2, rimId: 'none' } }); await tick();
  assert.equal(B.ev.find((e) => e[0] === 'onPeerReady')[1].tyreId.length, 32);
});

test('"I am changing my tyre" said at the scores does not leave the host with nothing to press', async () => {
  const g = await game(true);
  await playRound(g);
  g.join.seen(); await tick();
  g.tb.send({ t: 'unready', pv: PROTOCOL }); await tick();
  const a0 = g.A.ev.length;
  assert.equal(g.host.next('again'), true);
  await tick();
  assert.equal(g.host.round, 2, 'the round starts: both tyres are still chosen');
  assert.ok(names(g.A.ev, a0).includes('onStartAim'));
});

test('the link dies while the host\'s choice is waiting: the game ends, and the choice goes nowhere', async () => {
  const g = await game(true);
  await playRound(g);
  const a0 = g.A.ev.length;
  assert.equal(g.host.next('again'), false);
  g.clock.t += NEXT_WAIT_MS + 1000;                    // (longer than both the silence allowed and the wait)
  g.ticks[0]();                                        // the host's own keep-alive tick; nothing has come from the other phone
  await tick();
  assert.equal(g.host.phase, 'idle');
  assert.equal(g.host.round, 1);
  assert.deepEqual(g.A.ev.slice(a0).filter((e) => e[0] !== 'onPhase'), [['onNextWaiting', true], ['onClosed', 'the other player stopped responding']]);
  assert.equal(g.host.next('again'), false, 'and pressing again does nothing');
});

test('a second choice while waiting does not say "waiting" twice; outside the scores a choice never waits', async () => {
  const g = await game(true);
  await playRound(g);
  const a0 = g.A.ev.length;
  g.host.next('again'); g.host.next('sites'); g.host.next('garage');
  assert.deepEqual(g.A.ev.slice(a0).filter((e) => e[0] === 'onNextWaiting'), [['onNextWaiting', true]]);
  const h = await game(true);                          // (in the middle of a round)
  assert.equal(h.host.phase, 'aim');
  assert.equal(h.host.next('garage'), true);
});

test('after letting a flood through, the next round is kept again as usual', async () => {
  const g = await game(true);
  await playRound(g);
  g.clock.t += NEXT_WAIT_MS;
  g.host.next('again');
  for (let i = 0; i < HELD_MAX + 5; i++) g.ta.send({ t: 'chatx', pv: PROTOCOL });
  await tick();
  assert.equal(g.join.round, 2);
  await playRound(g);
  g.clock.t += NEXT_WAIT_MS;
  g.host.next('again'); await tick();
  assert.equal(g.join.round, 2, 'round 3 waits for round 2\'s scores to be shown');
  g.join.seen(); await tick();
  assert.equal(g.join.round, 3);
});

test('what happened on the hill is only passed on during a round', async () => {
  const g = await game(true);
  await playRound(g);
  g.join.seen(); await tick();
  g.host.next('garage'); await tick();
  assert.equal(g.join.phase, 'setup');
  const b0 = g.B.ev.length;
  g.ta.send({ t: 'sb', pv: PROTOCOL, r: g.join.round, b: [], e: [{ e: 'b', k: 9000, i: 0.5, h: 1, g: 'pasture' }] }); await tick();
  assert.deepEqual(names(g.B.ev, b0).filter((n) => n === 'onPeerEvent'), []);
});

test('the gate: time in which this phone drew nothing is not time the recording had to get there', () => {
  // their tyre stopped; my recording has 2 s to go. Then this page draws nothing for a minute (another app in front).
  const g = new TurnGate(); let ran = 0;
  g.hold(9000, 7000, 0); g.defer(() => ran++);
  for (let t = 16; t < 500; t += 16) g.update(7000 + t, t);
  assert.equal(g.update(7500, 60500), false, 'back after a minute, the recording where it was: it is still waited for');
  assert.equal(ran, 0); assert.equal(g.stats.gaveUp, 0);
  let t = 60500, k = 7500;
  for (; k < 9000; t += 16, k += 16) assert.equal(g.update(k, t), false);
  assert.equal(g.update(9000, t), true);
  assert.equal(ran, 1); assert.equal(g.stats.gaveUp, 0);
});

test('a recording counts any of their time it passes over (it never should: this is what the two-page check reads)', () => {
  const go = plainGo({});
  const run = (jumpAt) => {
    const po = new Playout(LINK.lan); po.configure(LINK.lan, true); po.reset();
    let di = 0;
    for (let now = 0; now < 9000; now += FRAME) {
      while (di < go.msgs.length && go.msgs[di].at <= now) { const d = go.msgs[di++]; for (let i = d.list.length - 1; i >= 0; i--) po.push(d.list[i], SKEW + d.at, i === d.list.length - 1); }
      if (Math.abs(now - jumpAt) < FRAME / 2) po.playK += 200;         // (something moves its clock on, inside what it holds)
      po.update(SKEW + now);
    }
    return po;
  };
  assert.equal(run(-1).stats.skippedMs, 0, 'an ordinary go: nothing');
  const po = run(6000);
  assert.ok(po.stats.skippedMs > 150 && po.stats.skippedMs <= 200 && po.report().skippedMs === Math.round(po.stats.skippedMs), `it counted ${po.stats.skippedMs} ms of a 200 ms jump`);
  po.reset();
  assert.equal(po.stats.skippedMs, 0, 'a new round counts from nothing');
});

// ------------------------------------------------------------------------------- 7. after the third review
test('a score below zero reaches the other phone as it is, within sane numbers', async () => {
  for (const [sent, kept] of [[-63, -63], [-5e6, -1e6], [2e7, 1e7], ['-50', 0], [-Infinity, 0], [NaN, 0], [12.6, 13]]) {
    const g = await game(true);
    g.host.throwNow(); await tick();
    g.tb.onMessage({ t: 'done', pv: PROTOCOL, k: 5000, result: { total: sent } }); await tick();
    assert.equal(g.join.theirs.done.total, kept, `${sent}`);
  }
});

test('a tyre named like something every object has is not a tyre', async () => {
  const odd = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'];
  // the game's own lookups never find one (a modified phone could send it; it made specFor throw)
  for (const id of odd) {
    assert.deepEqual(buildWheelSpec(id, 'none', 0), buildWheelSpec(TYRES[0].id, 'none', 0), id);
    assert.deepEqual(pressureRange(id, 0), pressureRange(TYRES[0].id, 0), id);
    assert.deepEqual(rimsFor(id), [], id);
    assert.deepEqual(buildWheelSpec(TYRES[0].id, id, 0), buildWheelSpec(TYRES[0].id, 'none', 0), `rim ${id}`);
  }
  // and the other phone's message is refused before it gets there
  const [ta, tb] = pair(), B = log();
  const opts = { setInterval: () => 1, clearInterval: () => {} };
  const host = new Session(ta, {}, opts), join = new Session(tb, B.cb, opts);
  await host.host(1); await join.join('10.0.0.1', 1); await tick();
  for (const id of odd) ta.send({ t: 'ready', pv: PROTOCOL, sel: { tyreId: id, sizeIndex: 0, rimId: 'none' } });
  for (const id of ['car tyre', 'car<b>', 'car\n', '']) ta.send({ t: 'ready', pv: PROTOCOL, sel: { tyreId: id, sizeIndex: 0, rimId: 'none' } });   // (and an id is a word)
  ta.send({ t: 'ready', pv: PROTOCOL, sel: { tyreId: 'car', sizeIndex: 0, rimId: 'constructor' } });
  await tick();
  assert.deepEqual(B.ev.filter((e) => e[0] === 'onPeerReady'), []);
  const g = await game(true);
  await playRound(g);
  const sels = { host: g.host.mine.sel, join: g.join.mine.sel };
  for (const id of odd) g.ta.send({ t: 'start', pv: PROTOCOL, siteId: 'trig', ramps: false, sels: { host: sels.host, join: { ...sels.join, tyreId: id } }, round: 2, turns: true, first: 'join', seed: 7 });
  await tick();
  assert.equal(g.join.round, 1, 'no round starts with one');
});

test('a "go" whose delay is not a number starts the roll at once and throws nothing', async () => {
  for (const delay of [JSON.parse('{"toString":1,"valueOf":1}'), 'soon', null, [], -5, 1e9]) {
    const g = await game(false);
    const b0 = g.B.ev.length;
    g.ta.send({ t: 'go', pv: PROTOCOL, delay }); await tick();
    assert.equal(g.join.phase, 'run');
    const go = g.B.ev.slice(b0).find((e) => e[0] === 'onGo');
    assert.ok(go && go[1] >= 0 && go[1] <= 5000, `${JSON.stringify(delay)} -> ${go && go[1]}`);
  }
});

test('a "start" is not taken while a round is being aimed, and "unready" is not taken in a round', async () => {
  const g = await game(true);
  assert.equal(g.join.phase, 'aim');
  const sels = { host: g.host.mine.sel, join: g.join.mine.sel };
  g.ta.send({ t: 'start', pv: PROTOCOL, siteId: 'trig', ramps: false, sels, round: 2, turns: true, first: 'join', seed: 7 }); await tick();
  assert.equal(g.join.round, 1); assert.equal(g.join.phase, 'aim');
  for (const phase of ['aim', 'run']) {
    const h = await game(true);
    if (phase === 'run') { h.host.throwNow(); await tick(); }
    assert.equal(h.host.phase, phase);
    const before = h.host.theirs.sel;
    h.tb.send({ t: 'unready', pv: PROTOCOL }); await tick();
    assert.equal(h.host.theirs.sel, before, `${phase}: their tyre is still chosen`);
  }
});

test('the scores\' countdown: a page that draws a few long frames has not shown them for long', async () => {
  const g = await game(true);
  await playRound(g);
  g.join.scoresShown();
  for (let i = 0; i < 20; i++) g.join.frame(1250);           // (twenty frames, each over a second: 2 s counted at most)
  await tick();
  assert.equal(g.tb.sent.filter((m) => m.t === 'seen').length, 0);
  for (let i = 0; i < 6; i++) g.join.frame(100);
  await tick();
  assert.equal(g.tb.sent.filter((m) => m.t === 'seen').length, 1);
});

test('names that travel are cut: the headline and the tyre\'s name', async () => {
  const g = await game(true);
  g.host.throwNow(); await tick();
  g.tb.onMessage({ t: 'done', pv: PROTOCOL, k: 5000, result: { total: 5, headline: 'h'.repeat(5000), tyreName: 't'.repeat(5000) } }); await tick();
  assert.equal(g.join.theirs.done.headline.length, 80);
  assert.equal(g.join.theirs.done.tyreName.length, 60);
});

test('a recording\'s very first frame is the very first thing it holds (the aim before the throw too)', () => {
  for (const late of [0, 3000, 10000]) {
    const go = plainGo({}), r = drawGo(go, { firstFrame: go.throwK + late });
    assert.equal(r.first, go.msgs[0].list[0].k, `first frame ${late} ms after the throw`);
  }
});

test('the count of what a recording passed over sees small skips, and a skip on its first frame', () => {
  const go = plainGo({});
  const run = (jumpAt, by) => {
    const po = new Playout(LINK.lan); po.configure(LINK.lan, true); po.reset();
    let di = 0;
    for (let now = 0; now < 9000; now += FRAME) {
      while (di < go.msgs.length && go.msgs[di].at <= now) { const d = go.msgs[di++]; for (let i = d.list.length - 1; i >= 0; i--) po.push(d.list[i], SKEW + d.at, i === d.list.length - 1); }
      if (Math.abs(now - jumpAt) < FRAME / 2) po.playK += by;
      po.update(SKEW + now);
    }
    return po;
  };
  const small = run(6000, 60);
  assert.ok(small.stats.skippedMs > 20 && small.stats.skippedMs <= 60, `60 ms: counted ${small.stats.skippedMs}`);
  // a first frame that starts past the beginning of what it holds (what the review's mutant did) is counted too
  const po = new Playout(LINK.lan); po.configure(LINK.lan, true); po.reset();
  for (const m of go.msgs.slice(0, 12)) for (let i = m.list.length - 1; i >= 0; i--) po.push(m.list[i], SKEW + m.at, i === m.list.length - 1);
  const firstK = po.buf[0].k, real = Math.min;
  Math.min = (a, b) => (a === firstK || b === firstK ? Math.max(a, b) : real(a, b));       // (the mutant: it starts where it "should be")
  try { po.update(SKEW + 4000); } finally { Math.min = real; }
  assert.ok(po.playK > firstK + 100, 'the mutant did start late');
  assert.ok(po.stats.skippedMs >= po.playK - firstK - 1, `and the count saw it: ${po.stats.skippedMs} of ${po.playK - firstK}`);
});

test('the gate waits for a long go to play to its end, however long, while the recording moves', () => {
  for (const roll of [25000, 40000, 90000, 121600]) {
    const g = new TurnGate(); let ran = 0;
    const k = 2000 + roll;
    g.hold(k, 0, 0); g.defer(() => ran++);
    let t = 0, play = 0, let1 = -1;
    for (; t < 400000 && let1 < 0; t += FRAME) { play += FRAME * 1.06; if (g.update(play, t)) let1 = t; }
    assert.equal(ran, 1); assert.equal(g.stats.gaveUp, 0, `a ${roll / 1000} s roll is not cut off`);
    assert.ok(play >= k, 'it let go when the recording got there');
  }
  assert.ok(GATE_MAX_MS >= 2000 + 121600 + 1600 + GATE_GRACE_MS, 'the longest go there is fits');
});

test('the gate gives up on a recording that has stopped moving, long before its longest wait', () => {
  const g = new TurnGate(); let ran = 0;
  g.hold(100000, 0, 0); g.defer(() => ran++);
  let t = 0, play = 0, let1 = -1;
  for (; t < 5000; t += FRAME) { play += FRAME; g.update(play, t); }
  for (; t < 400000 && let1 < 0; t += FRAME) if (g.update(play, t)) let1 = t;
  assert.equal(ran, 1); assert.equal(g.stats.gaveUp, 1);
  assert.ok(let1 - 5000 <= GATE_GRACE_MS * 2 + 50, `stuck at ${Math.round(play)}: let go ${Math.round(let1 - 5000)} ms after it stopped moving`);
});

test('the gate: time a cleared gate spent stuck is not carried into the next hold', () => {
  const g = new TurnGate(); let ran = 0;
  g.hold(100000, 0, 0);
  for (let t = 0; t < GATE_GRACE_MS - 100; t += FRAME) g.update(0, t);    // stuck, nearly long enough to give up
  g.clear();
  g.hold(50000, 10, 5000); g.defer(() => ran++);
  for (let t = 5000, k = 10; t < 5000 + GATE_GRACE_MS - 200; t += FRAME) assert.equal(g.update(k, t), false, 'a new hold starts with nothing spent');
  assert.equal(ran, 0); assert.equal(g.stats.gaveUp, 0);
});
