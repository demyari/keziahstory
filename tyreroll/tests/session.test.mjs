// Two-player session logic over a fake pair of transports. Run: node --test tests/session.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Session, PROTOCOL } from '../js/net/session.js';
const V = PROTOCOL;     // forged messages below speak the right version, so they are refused for what they say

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

test('full round: host picks spot then tyre, joiner picks tyre, both throw, both finish, rematch', async () => {
  const [ta, tb] = pair();
  const A = log(), B = log();
  const host = new Session(ta, A.cb, noTimers), join = new Session(tb, B.cb, noTimers);
  await host.host(1);
  assert.equal(host.phase, 'waiting');
  await join.join('10.0.0.1', 1);
  await tick();
  assert.equal(host.phase, 'setup'); assert.equal(join.phase, 'setup');
  assert.ok(A.ev.some((e) => e[0] === 'onPeer')); assert.ok(B.ev.some((e) => e[0] === 'onPeer'));

  // joiner is ready first, before the host has even picked a spot: nothing starts yet
  join.setReady({ tyreId: 'car', sizeIndex: 1, rimId: 'none' });
  await tick();
  assert.equal(host.phase, 'setup');
  host.setSite('trig');
  await tick();
  assert.equal(join.siteId, 'trig');
  assert.ok(B.ev.some((e) => e[0] === 'onSite' && e[1] === 'trig'));
  host.setReady({ tyreId: 'truck', sizeIndex: 0, rimId: 'truckSteel' });
  await tick();
  assert.equal(host.phase, 'aim'); assert.equal(join.phase, 'aim');
  const sa = A.ev.find((e) => e[0] === 'onStartAim')[1], sb = B.ev.find((e) => e[0] === 'onStartAim')[1];
  assert.equal(sa.mine.tyreId, 'truck'); assert.equal(sa.theirs.tyreId, 'car');
  assert.equal(sb.mine.tyreId, 'car'); assert.equal(sb.theirs.tyreId, 'truck');
  assert.equal(sb.siteId, 'trig');

  // one throw alone does not launch anybody
  join.throwNow();
  await tick();
  assert.equal(host.phase, 'aim'); assert.equal(join.phase, 'aim');
  assert.ok(A.ev.some((e) => e[0] === 'onPeerThrown'));
  assert.ok(!A.ev.some((e) => e[0] === 'onGo') && !B.ev.some((e) => e[0] === 'onGo'));
  host.throwNow();
  await tick();
  assert.equal(host.phase, 'run'); assert.equal(join.phase, 'run');
  const ga = A.ev.find((e) => e[0] === 'onGo')[1], gb = B.ev.find((e) => e[0] === 'onGo')[1];
  assert.equal(ga, gb, 'both get the same countdown');

  // state streaming and target hits reach the other side
  host.sendState({ p: [1, 2, 3], q: [0, 0, 0, 1], v: 5 });
  join.sendHit('t2');
  await tick();
  assert.deepEqual(B.ev.find((e) => e[0] === 'onPeerState')[1].p, [1, 2, 3]);
  assert.equal(A.ev.find((e) => e[0] === 'onPeerHit')[1], 't2');

  // results only when both tyres have stopped
  host.finish({ total: 900, headline: 'Sweet as', distance: 400 });
  await tick();
  assert.equal(host.phase, 'run');
  assert.ok(B.ev.some((e) => e[0] === 'onPeerDone'));
  join.finish({ total: 1200, headline: 'Chur', distance: 520 });
  await tick();
  assert.equal(host.phase, 'results'); assert.equal(join.phase, 'results');
  const ra = A.ev.find((e) => e[0] === 'onBothDone')[1], rb = B.ev.find((e) => e[0] === 'onBothDone')[1];
  assert.equal(ra.mine.total, 900); assert.equal(ra.theirs.total, 1200);
  assert.equal(rb.mine.total, 1200); assert.equal(rb.theirs.total, 900);

  // host says again: both go back to aiming with the same picks, a new round number
  // (each game says when the scores are on its screen; the host's choice waits for the other phone's: see
  // tests/buffered-review.test.mjs)
  join.seen(); host.seen(); await tick();
  host.next('again');
  await tick();
  assert.equal(host.phase, 'aim'); assert.equal(join.phase, 'aim');
  assert.equal(host.round, 2); assert.equal(join.round, 2);
  assert.equal(join.mine.thrown, false);

  // host wants a new spot: both back to set-up, picks cleared
  host.throwNow(); join.throwNow(); await tick();
  host.finish({ total: 1 }); join.finish({ total: 2 }); await tick();
  join.seen(); await tick();
  host.next('sites');
  await tick();
  assert.equal(host.phase, 'setup'); assert.equal(join.phase, 'setup');
  assert.equal(host.siteId, null); assert.equal(host.mine.sel, null); assert.equal(join.mine.sel, null);
  assert.ok(B.ev.some((e) => e[0] === 'onNext' && e[1] === 'sites'));
});

test('the joiner cannot drive the flow, and junk messages are ignored', async () => {
  const [ta, tb] = pair();
  const A = log(), B = log();
  const host = new Session(ta, A.cb, noTimers), join = new Session(tb, B.cb, noTimers);
  await host.host(1); await join.join('x', 1); await tick();
  join.setSite('gully'); join.next('again');
  tb.send({ t: 'start', pv: V, siteId: 'gully', sels: { host: { tyreId: 'a' }, join: { tyreId: 'b' } }, round: 9 });
  tb.send({ t: 'go', pv: V, delay: 0 }); tb.send({ t: 'nonsense', pv: V }); tb.send({ nope: 1 }); tb.send(null);
  await tick();
  assert.equal(host.phase, 'setup'); assert.equal(host.siteId, null);
  ta.send({ t: 'done', pv: V, result: { total: '12abc', headline: 5 } });
  await tick();
  assert.equal(join.theirs.done.total, 0);
});

test('leaving or losing the connection ends the session on both sides', async () => {
  const [ta, tb] = pair();
  const A = log(), B = log();
  const host = new Session(ta, A.cb, noTimers), join = new Session(tb, B.cb, noTimers);
  await host.host(1); await join.join('x', 1); await tick();
  join.leave();
  await tick();
  assert.equal(join.phase, 'idle');
  // the fake transport stops delivering once closed, so simulate what a real socket reports
  ta.onClose('connection lost');
  assert.equal(host.phase, 'idle');
  assert.ok(A.ev.some((e) => e[0] === 'onClosed'));
});

// ---- taking turns ----
async function connected() {
  const [ta, tb] = pair();
  const A = log(), B = log();
  const host = new Session(ta, A.cb, noTimers), join = new Session(tb, B.cb, noTimers);
  await host.host(1); await join.join('10.0.0.1', 1); await tick();
  return { host, join, A, B, ta, tb };
}
const names = (L) => L.ev.map((e) => e[0]);
const last = (L, name) => [...L.ev].reverse().find((e) => e[0] === name);

test('taking turns: the host throws while the joiner watches, then they swap, then both see the scores', async () => {
  const { host, join, A, B } = await connected();
  host.setSite('trig', false, true);
  host.setReady({ tyreId: 'truck', sizeIndex: 0, rimId: 'truckSteel' }); join.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'alloy' });
  await tick();
  const sa = last(A, 'onStartAim')[1], sb = last(B, 'onStartAim')[1];
  assert.equal(sa.turns, true); assert.equal(sb.turns, true);
  assert.equal(sa.myTurn, true, 'the host goes first in round one'); assert.equal(sb.myTurn, false);
  assert.equal(host.turn, 'mine'); assert.equal(join.turn, 'theirs');

  // the one whose turn it is not cannot throw
  join.throwNow(); await tick();
  assert.equal(join.mine.thrown, false);
  assert.ok(!names(A).includes('onPeerThrown'));

  // the host throws: it goes straight away, no waiting for the other
  host.throwNow();
  assert.equal(host.phase, 'run');
  assert.deepEqual(last(A, 'onGo').slice(1), [0]);
  await tick();
  assert.ok(names(B).includes('onPeerThrown'));
  assert.equal(join.phase, 'run');
  assert.ok(!names(B).includes('onGo'), 'the watcher is not launched');

  // stream, hits and boosts reach the watcher during the turn
  host.sendState({ p: [1, 2, 3], q: [0, 0, 0, 1], v: 5 }); host.sendHit('t1'); host.sendBoost('hop');
  await tick();
  // (taking turns, states arrive in bundles: tests/buffered-watch.test.mjs)
  assert.ok(names(B).includes('onPeerStates') && names(B).includes('onPeerHit') && names(B).includes('onPeerBoost'));

  // the host's tyre stops: the turn passes
  host.finish({ total: 1500, headline: 'Good', distance: 300 });
  assert.equal(host.turn, 'theirs');
  assert.deepEqual(last(A, 'onTurn').slice(1), [false, null]);
  await tick();
  assert.equal(join.turn, 'mine');
  const t = last(B, 'onTurn');
  assert.equal(t[1], true); assert.equal(t[2].total, 1500);
  assert.ok(!names(A).includes('onBothDone') && !names(B).includes('onBothDone'));
  host.throwNow(); await tick();                       // the host has had their go
  assert.equal(names(B).filter((n) => n === 'onPeerThrown').length, 1);

  // the joiner throws and finishes
  join.throwNow();
  assert.deepEqual(last(B, 'onGo').slice(1), [0]);
  await tick();
  assert.equal(names(A).filter((n) => n === 'onPeerThrown').length, 1);
  join.sendBoost('rocket'); await tick();
  assert.deepEqual(last(A, 'onPeerBoost').slice(1), ['rocket']);
  join.finish({ total: 900 });
  await tick();
  assert.equal(host.phase, 'results'); assert.equal(join.phase, 'results');
  assert.equal(last(A, 'onBothDone')[1].theirs.total, 900); assert.equal(last(B, 'onBothDone')[1].theirs.total, 1500);

  // rematch: the other player goes first this time
  join.seen(); await tick();
  host.next('again'); await tick();
  assert.equal(host.phase, 'aim'); assert.equal(join.phase, 'aim');
  assert.equal(last(A, 'onStartAim')[1].myTurn, false); assert.equal(last(B, 'onStartAim')[1].myTurn, true);
  assert.equal(host.turn, 'theirs'); assert.equal(join.turn, 'mine');
  host.throwNow(); await tick();
  assert.equal(host.mine.thrown, false);
  join.throwNow(); await tick();
  assert.equal(host.phase, 'run');
  join.finish({ total: 10 }); await tick();
  assert.equal(host.turn, 'mine');
  host.throwNow(); host.finish({ total: 20 }); await tick();
  assert.equal(join.phase, 'results');
});

test('taking turns: out-of-turn messages from the other phone are ignored; the switch travels with the spot', async () => {
  const { host, join, A, B, tb } = await connected();
  host.setSite('trig', true, true); await tick();
  assert.equal(join.turns, true); assert.equal(join.ramps, true);
  host.setSite('trig', true, false); await tick();
  assert.equal(join.turns, false);
  host.setSite('trig', false, true);
  host.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'alloy' }); join.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'alloy' });
  await tick();
  // it is the host's turn: a 'throw' or 'done' from the joiner does nothing
  tb.send({ t: 'throw', pv: V }); tb.send({ t: 'done', pv: V, result: { total: 99999 } });
  await tick();
  assert.equal(host.theirs.thrown, false); assert.equal(host.theirs.done, null);
  assert.ok(!names(A).includes('onPeerThrown') && !names(A).includes('onTurn'));
  assert.equal(host.phase, 'aim');
});

test('both at once still works when the switch is off, in the same game as a turns round', async () => {
  const { host, join, A, B } = await connected();
  host.setSite('trig', false, false);
  host.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'alloy' }); join.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'alloy' });
  await tick();
  assert.equal(last(A, 'onStartAim')[1].turns, false);
  assert.equal(host.turn, null); assert.equal(join.turn, null);
  join.throwNow(); await tick();
  assert.equal(join.phase, 'aim', 'held until both have thrown');
  host.throwNow(); await tick();
  assert.equal(host.phase, 'run'); assert.equal(join.phase, 'run');
  host.finish({ total: 1 }); await tick();
  assert.ok(!names(A).includes('onTurn') && !names(B).includes('onTurn'));
  join.finish({ total: 2 }); await tick();
  assert.equal(host.phase, 'results');
});

test('chat: a line of text reaches the other player at any point in the game, cleaned up', async () => {
  const { host, join, A, B, tb } = await connected();
  assert.equal(host.sendChat('  hello\n there  '), 'hello there');
  await tick();
  assert.deepEqual(last(B, 'onChat').slice(1), ['hello there']);
  assert.equal(join.sendChat(''), ''); assert.equal(join.sendChat('   '), ''); assert.equal(join.sendChat(42), '');
  assert.equal(join.sendChat('x'.repeat(500)).length, 120);
  await tick();
  assert.equal(last(A, 'onChat')[1].length, 120);
  // junk from the wire
  const n = names(A).filter((x) => x === 'onChat').length;
  tb.send({ t: 'chat', pv: V, text: { a: 1 } }); tb.send({ t: 'chat', pv: V }); tb.send({ t: 'chat', pv: V, text: '\u0000\u0007' });
  tb.send({ t: 'chat', pv: V, text: '<b>hi</b>' + 'y'.repeat(300) });
  await tick();
  assert.equal(names(A).filter((x) => x === 'onChat').length, n + 1);
  assert.equal(last(A, 'onChat')[1].length, 120);
  // during a run and on the results
  host.setSite('trig', false, true);
  host.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'alloy' }); join.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'alloy' });
  await tick();
  join.sendChat('go on then'); host.throwNow(); host.sendChat('watch this');
  await tick();
  assert.equal(last(A, 'onChat')[1], 'go on then'); assert.equal(last(B, 'onChat')[1], 'watch this');
  // nothing is sent once the game is over
  host.leave();
  assert.equal(host.sendChat('anyone?'), '');
});

test('events (a bounce, an award) reach the other player during a run, in order, and not before a round', async () => {
  const [ta, tb] = pair();
  const A = log(), B = log();
  const host = new Session(ta, A.cb, noTimers), join = new Session(tb, B.cb, noTimers);
  await host.host(1); await join.join('10.0.0.1', 1); await tick();
  host.sendEvent({ k: 10, e: 'b', i: 0.5 });          // nobody is rolling yet: nothing is sent
  await tick();
  assert.ok(!B.ev.some((e) => e[0] === 'onPeerEvent'));
  host.setSite('trig'); join.setReady({ tyreId: 'car', sizeIndex: 1, rimId: 'none' }); host.setReady({ tyreId: 'car', sizeIndex: 1, rimId: 'none' });
  await tick();
  join.throwNow(); host.throwNow(); await tick();
  assert.equal(host.phase, 'run');
  host.sendEvent({ k: 1200, e: 'b', i: 0.7, h: 2.5, g: 'pasture' });
  host.sendEvent({ k: 1300, e: 'a', kind: 'fence', label: 'Twanged a fence wire!', pts: 25 });
  await tick();
  const got = B.ev.filter((e) => e[0] === 'onPeerEvent').map((e) => e[1]);
  assert.equal(got.length, 2);
  assert.deepEqual([got[0].k, got[0].e, got[1].k, got[1].e], [1200, 'b', 1300, 'a']);
  assert.equal(got[1].label, 'Twanged a fence wire!');
});

test('every message says which version of the rules it speaks; one that does not is not acted on', async () => {
  const [ta, tb] = pair();
  const A = log(), B = log();
  const host = new Session(ta, A.cb, noTimers), join = new Session(tb, B.cb, noTimers);
  await host.host(1); await join.join('10.0.0.1', 1); await tick();
  host.setSite('trig'); host.sendChat('hello'); await tick();
  assert.ok(ta.sent.length >= 3);
  for (const m of ta.sent) assert.equal(m.pv, PROTOCOL, `a "${m.t}" message carries the version`);
  // a message from some other version (an old build sends none at all) changes nothing
  const before = B.ev.length;
  tb.onMessage({ t: 'site', siteId: 'beach', ramps: true });
  tb.onMessage({ t: 'site', siteId: 'beach', ramps: true, pv: PROTOCOL + 1 });
  tb.onMessage({ t: 'chat', text: 'from the past', pv: PROTOCOL - 1 });
  assert.equal(join.siteId, 'trig');
  assert.equal(B.ev.length, before, 'nothing was passed to the game');
  assert.equal(join.stats.wrongVersion, 3);
});

test('two different versions do not start a game: both are told which phone needs the update, and the session ends', async () => {
  const [ta, tb] = pair();
  const A = log(), B = log();
  const host = new Session(ta, A.cb, noTimers), join = new Session(tb, B.cb, noTimers);
  await host.host(1);
  // the joiner is an older build: it says hello with an older number and tags nothing else
  join._send = function (m) { if (this.connected) this.t.send(m.t === 'hello' ? { ...m, v: PROTOCOL - 1 } : (({ pv, ...rest }) => rest)(m)); };
  await join.join('10.0.0.1', 1); await tick();
  join.setReady({ tyreId: 'car', sizeIndex: 1, rimId: 'none' }); await tick();
  const mis = A.ev.find((e) => e[0] === 'onVersionMismatch');
  assert.ok(mis, 'the newer phone is told');
  assert.equal(mis[1].theirsIsOlder, true);
  const closed = A.ev.find((e) => e[0] === 'onClosed');
  assert.ok(closed, 'and the session ends there instead of carrying on half-working');
  assert.match(String(closed[1]), /update/i);
  assert.equal(host.connected, false);
  assert.equal(host.phase, 'idle');
  // the older phone hears that the other one left (v1.15 shows its own "different versions" message on our hello)
  assert.ok(tb.open === false || B.ev.some((e) => e[0] === 'onClosed'));
});

test('a tyre update arrives exactly as it was sent: the version tag does not touch its own fields (v is velocity)', async () => {
  const [ta, tb] = pair();
  const A = log(), B = log();
  const host = new Session(ta, A.cb, noTimers), join = new Session(tb, B.cb, noTimers);
  await host.host(1); await join.join('10.0.0.1', 1); await tick();
  host.setSite('trig'); host.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'none' }); join.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'none' });
  await tick();
  assert.equal(host.phase, 'aim');
  const update = { k: 1234, sk: 1200, p: [1, 2, 3], q: [0, 0, 0, 1], v: [4.5, -1, 20], w: [0, 3, 0], fl: 1, d: 12, sc: 300, a: 0.1, g: 'pasture' };
  host.sendState({ ...update });
  await tick();
  const got = B.ev.find((e) => e[0] === 'onPeerState');
  assert.ok(got, 'the update reached the game');
  for (const key of Object.keys(update)) assert.deepEqual(got[1][key], update[key], `field "${key}"`);
  // and it passes the same check the game puts every update through
  const { cleanSample } = await import('../js/net/playout.js');
  assert.ok(cleanSample(got[1]), 'the game accepts it');
  assert.equal(join.stats.wrongVersion, 0);
});

test('a hoop hit and a boost say when they happened on the sender\'s clock, and odd ones are not passed on', async () => {
  const [ta, tb] = pair();
  const A = log(), B = log();
  const host = new Session(ta, A.cb, noTimers), join = new Session(tb, B.cb, noTimers);
  await host.host(1); await join.join('10.0.0.1', 1); await tick();
  host.setSite('trig'); host.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'none' }); join.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'none' });
  await tick(); host.throwNow(); join.throwNow(); await tick();
  assert.equal(host.phase, 'run');
  host.sendHit('t2', 4321); host.sendBoost('hop', 5000); host.sendHit('t3');
  await tick();
  const hits = B.ev.filter((e) => e[0] === 'onPeerHit'), boosts = B.ev.filter((e) => e[0] === 'onPeerBoost');
  assert.deepEqual(hits.map((e) => e.slice(1)), [['t2', 4321], ['t3']]);
  assert.deepEqual(boosts.map((e) => e.slice(1)), [['hop', 5000]]);
  ta.send({ t: 'hit', pv: V, id: { a: 1 } }); ta.send({ t: 'hit', pv: V, id: 'y'.repeat(40) }); ta.send({ t: 'hit', pv: V });
  await tick();
  assert.equal(B.ev.filter((e) => e[0] === 'onPeerHit').length, 2, 'a hit with no proper id is dropped');
});

test('every real hoop on every spot, taken by one player, reaches the other and is accepted to wait for the picture', async () => {
  const { Terrain } = await import('../js/world/terrain.js');
  const { planTargets } = await import('../js/game/targets.js');
  const { EventQueue } = await import('../js/net/playout.js');
  const terrain = new Terrain();
  const ids = terrain.launchSites.flatMap((site) => planTargets(terrain, site).map((t) => t.id));
  assert.ok(ids.length > 20, `hoops found: ${ids.length}`);
  const [ta, tb] = pair();
  const A = log(), B = log();
  const host = new Session(ta, A.cb, noTimers), join = new Session(tb, B.cb, noTimers);
  await host.host(1); await join.join('10.0.0.1', 1); await tick();
  host.setSite('trig'); host.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'none' }); join.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'none' });
  await tick(); host.throwNow(); join.throwNow(); await tick();
  ids.forEach((id, i) => host.sendHit(id, 1000 + i));
  await tick();
  const hits = B.ev.filter((e) => e[0] === 'onPeerHit');
  assert.deepEqual(hits.map((e) => e[1]), ids, 'each one reached the game');
  const q = new EventQueue(ids.length + 4);
  const refused = hits.filter((e) => !q.push({ e: 'h', id: e[1], k: e[2] })).map((e) => e[1]);
  assert.deepEqual(refused, [], 'and each is accepted to wait for the picture');
});

test('a hit or a boost with a time that is not a time is passed on without one', async () => {
  const [ta, tb] = pair();
  const A = log(), B = log();
  const host = new Session(ta, A.cb, noTimers), join = new Session(tb, B.cb, noTimers);
  await host.host(1); await join.join('10.0.0.1', 1); await tick();
  host.setSite('trig'); host.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'none' }); join.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'none' });
  await tick(); host.throwNow(); join.throwNow(); await tick();
  for (const k of ['soon', -5, 1e12, NaN, null, { a: 1 }]) { ta.send({ t: 'hit', pv: V, id: 'trig-t1', k }); ta.send({ t: 'boost', pv: V, id: 'hop', k }); }
  await tick();
  const got = B.ev.filter((e) => e[0] === 'onPeerHit' || e[0] === 'onPeerBoost');
  assert.equal(got.length, 12);
  for (const e of got) assert.equal(e.length, 2, `${e[0]} was passed a time: ${JSON.stringify(e[2])}`);
});

test('an event says which round it belongs to, and one left over from another round is not acted on', async () => {
  const [ta, tb] = pair();
  const A = log(), B = log();
  const host = new Session(ta, A.cb, noTimers), join = new Session(tb, B.cb, noTimers);
  await host.host(1); await join.join('10.0.0.1', 1); await tick();
  host.setSite('trig'); join.setReady({ tyreId: 'car', sizeIndex: 1, rimId: 'none' }); host.setReady({ tyreId: 'car', sizeIndex: 1, rimId: 'none' });
  await tick();
  join.throwNow(); host.throwNow(); await tick();
  assert.equal(host.phase, 'run'); assert.equal(host.round, 1); assert.equal(join.round, 1);
  join.sendEvent({ k: 900, e: 'o', ty: 'g', id: 5, a: [] });
  await tick();
  const got = () => A.ev.filter((e) => e[0] === 'onPeerEvent').map((e) => e[1]);
  assert.equal(got().length, 1);
  assert.equal(got()[0].r, 1, 'it carries the round');
  // what a slow link might still deliver from the round before, and one from a sender that does not say
  tb.send({ t: 'ev', pv: V, k: 950, e: 'o', ty: 'g', id: 6, a: [], r: 0 });
  tb.send({ t: 'ev', pv: V, k: 960, e: 'o', ty: 'g', id: 7, a: [] });
  tb.send({ t: 'ev', pv: V, k: 970, e: 'o', ty: 'g', id: 8, a: [], r: '1' });
  await tick();
  assert.equal(got().length, 1, 'none of them was passed on');
  assert.equal(host.stats.stale, 3);
});
