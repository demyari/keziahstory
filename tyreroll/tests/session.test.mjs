// Two-player session logic over a fake pair of transports. Run: node --test tests/session.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../js/net/session.js';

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
  host.next('again');
  await tick();
  assert.equal(host.phase, 'aim'); assert.equal(join.phase, 'aim');
  assert.equal(host.round, 2); assert.equal(join.round, 2);
  assert.equal(join.mine.thrown, false);

  // host wants a new spot: both back to set-up, picks cleared
  host.throwNow(); join.throwNow(); await tick();
  host.finish({ total: 1 }); join.finish({ total: 2 }); await tick();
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
  tb.send({ t: 'start', siteId: 'gully', sels: { host: { tyreId: 'a' }, join: { tyreId: 'b' } }, round: 9 });
  tb.send({ t: 'go', delay: 0 }); tb.send({ t: 'nonsense' }); tb.send({ nope: 1 }); tb.send(null);
  await tick();
  assert.equal(host.phase, 'setup'); assert.equal(host.siteId, null);
  ta.send({ t: 'done', result: { total: '12abc', headline: 5 } });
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
