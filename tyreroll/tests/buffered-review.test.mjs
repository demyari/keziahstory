// Tyre Roll: Awhitu — what the independent review of the watcher's recording found, each as a test that failed first.
//   1. the round changing hands while the other phone is still watching the recording
//   2. the thrower's phone standing still for a while (a glance at another app, a long hitch)
//   3. what a relayed game costs the public brokers
//   4. a thrower whose frames are long
//   5. the edges of the gate and of the recording that nothing was testing
import test from 'node:test';
import assert from 'node:assert/strict';
import { Playout, LINK, FL, cleanSample, nextStamp } from '../js/net/playout.js';
import { Session, PROTOCOL, PACK_MAX, EV_MAX, HELD_MAX, NEXT_WAIT_MS } from '../js/net/session.js';
import { TurnGate } from '../js/net/turnGate.js';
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
  h.hold(20000, 6500, 500);
  assert.equal(h.update(7000, 6100), false, 'the first go\'s patience (6 s) is not the limit any more');
  assert.equal(h.update(7000, 500 + 13500 + 3000), true);
  assert.equal(ran, 1); assert.equal(h.stats.gaveUp, 1);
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
