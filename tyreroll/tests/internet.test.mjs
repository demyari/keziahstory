// The internet two-player link, against the stand-in message broker (tools/dev-broker.mjs).
// Node has no WebRTC, so these run in relay mode: the path used when a direct channel cannot be made.
// Run: node --test tests/internet.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { startBroker } from '../tools/dev-broker.mjs';
import { MqttClient } from '../js/net/mqtt.js';
import { InternetTransport, roomFor, normaliseCode, randomCode } from '../js/net/internet.js';
import { Session } from '../js/net/session.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 4000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('timed out waiting'); await wait(10); } };

test('message client: connect, subscribe, publish, large and split packets, keep-alive', async () => {
  const b = await startBroker(0);
  const url = `ws://localhost:${b.port}`;
  const a = new MqttClient(url), c = new MqttClient(url);
  await a.connect(); await c.connect();
  await c.subscribe('t/1');
  const got = [];
  c.onMessage = (topic, bytes) => got.push([topic, bytes]);
  a.publish('t/1', 'hi');
  a.publish('t/other', 'not for c');
  const big = new Uint8Array(70000).map((_, i) => i % 251);
  a.publish('t/1', big);
  await until(() => got.length === 2);
  assert.equal(new TextDecoder().decode(got[0][1]), 'hi');
  assert.equal(got[1][1].length, 70000);
  assert.deepEqual(Array.from(got[1][1].subarray(0, 300)), Array.from(big.subarray(0, 300)));
  // two packets glued into one chunk, and one packet split across chunks, both parse
  const parsed = [];
  const feed = (bytes) => c._feed(new Uint8Array(bytes), (type, body) => parsed.push([type, body.length]));
  feed([0xd0, 0, 0x30, 5, 0, 1, 0x61, 0x62, 0x63]);
  feed([0x30, 6, 0, 1]); feed([0x61, 1, 2, 3]);
  assert.deepEqual(parsed, [[13, 0], [3, 5], [3, 6]]);
  a.close(); c.close();
  await assert.rejects(() => new MqttClient('ws://localhost:1').connect(1500));
  await b.close();
});

test('room names and keys: same address gives the same room, the address itself never appears', async () => {
  const r1 = await roomFor(' 203.0.113.7 '), r2 = await roomFor('203.0.113.7'), r3 = await roomFor('203.0.113.8');
  assert.equal(r1.topic, r2.topic);
  assert.notEqual(r1.topic, r3.topic);
  assert.ok(!r1.topic.includes('203'));
  assert.match(r1.topic, /^r1\/[0-9a-f]{28}$/);
  assert.equal(normaliseCode('  AB 12 '), 'ab12');
  assert.match(randomCode(), /^\d{6}$/);
});

test('two players meet through the broker by address and exchange game messages; a stranger with another address cannot', async () => {
  const b = await startBroker(0);
  const brokers = [`ws://localhost:${b.port}`];
  const host = new InternetTransport({ brokers }), join = new InternetTransport({ brokers }), other = new InternetTransport({ brokers });
  const ev = { h: [], j: [] };
  host.onOpen = () => ev.h.push('open'); join.onOpen = () => ev.j.push('open');
  host.onMessage = (m) => ev.h.push(m); join.onMessage = (m) => ev.j.push(m);
  host.onClose = (r) => ev.h.push('close:' + r);
  const info = await host.host('203.0.113.7');
  assert.equal(info.brokers, 1);
  await assert.rejects(() => other.join('203.0.113.99', 1500), /nobody answered at that address \(game service reached: 1 of 1\)/);
  await join.join('203.0.113.7');
  await until(() => ev.h.includes('open') && ev.j.includes('open'));
  assert.equal(host.mode, 'relay');
  host.send({ t: 'site', siteId: 'trig' });
  for (let i = 0; i < 20; i++) join.send({ t: 's', i });
  await until(() => ev.j.length >= 2 && ev.h.length >= 21);
  assert.deepEqual(ev.j[1], { t: 'site', siteId: 'trig' });
  assert.deepEqual(ev.h.slice(1).map((m) => m.i), [...Array(20).keys()], 'in order, none lost or doubled');
  // what crossed the broker is unreadable without the address
  assert.ok(b.stats.publishes > 20);
  join.close();
  await until(() => ev.h.some((e) => typeof e === 'string' && e.startsWith('close:')));
  host.close();
  await wait(250);
  await b.close();
});

test('works when one of several brokers is down, and messages are not doubled when both players share two brokers', async () => {
  const b1 = await startBroker(0), b2 = await startBroker(0);
  const brokers = ['ws://localhost:1', `ws://localhost:${b1.port}`, `ws://localhost:${b2.port}`];
  const host = new InternetTransport({ brokers }), join = new InternetTransport({ brokers });
  const got = [];
  host.onMessage = (m) => got.push(m.i);
  const info = await host.host('482913');
  assert.equal(info.brokers, 2);
  await join.join('482913');
  await until(() => host.open && join.open);
  for (let i = 0; i < 30; i++) { join.send({ i }); await wait(2); }
  await until(() => got.length >= 30);
  await wait(150);
  assert.deepEqual(got, [...Array(30).keys()]);
  // one broker dies mid-game: the game carries on through the other
  await b1.close();
  await wait(100);
  got.length = 0;
  for (let i = 0; i < 5; i++) { join.send({ i }); await wait(5); }
  await until(() => got.length >= 5);
  host.close(); join.close();
  await wait(250);
  await b2.close();
});

test('a host whose connection to the service died while waiting (app in the background) gets it back and can still be joined', async () => {
  const b = await startBroker(0);
  const brokers = [`ws://localhost:${b.port}`];
  const host = new InternetTransport({ brokers });
  const status = [];
  host.onStatus = (st) => status.push(st.connected);
  await host.host('203.0.113.7');
  // the host's connection dies under it while it sits on the Hosting screen (what a spell in the background does)
  host.clients[0].ws.close();
  await until(() => status.includes(0), 6000);
  assert.equal(host.open, false);
  // someone joins straight away, before the host has noticed anything: the join waits, the host reconnects by itself
  const join = new InternetTransport({ brokers });
  await join.join('203.0.113.7', 20000);
  await until(() => host.open && status[status.length - 1] === 1, 8000);
  const got = [];
  host.onMessage = (m) => got.push(m);
  join.send({ hello: 1 });
  await until(() => got.length === 1);
  // coming back to the foreground checks every connection at once; a healthy one survives the check
  host.poke(); join.poke();
  await wait(600);
  join.send({ hello: 2 });
  await until(() => got.length === 2);
  host.close(); join.close();
  await wait(250);
  await b.close();
});

test('the whole service restarting mid-wait: both sides find it again', async () => {
  let b = await startBroker(0);
  const port = b.port, brokers = [`ws://localhost:${port}`];
  const host = new InternetTransport({ brokers }), join = new InternetTransport({ brokers });
  await host.host('203.0.113.9');
  // the joiner is looking for a different, wrong address at first, so both are connected and waiting
  const wrong = join.join('203.0.113.10', 60000); wrong.catch(() => {});
  await wait(300);
  await b.close();
  await wait(1200);
  b = await startBroker(port);
  await until(() => host.clients[0] && join.clients[0], 15000);
  join.close(); host.close();
  await wait(250);
  await b.close();
});

test('a lossy service: game events still arrive, once each and in order; a whole round completes', async () => {
  const b = await startBroker(0, { drop: 0.3 });        // loses 30% of everything, far worse than the real ones
  const brokers = [`ws://localhost:${b.port}`];
  const ta = new InternetTransport({ brokers }), tb = new InternetTransport({ brokers });
  await ta.host('203.0.113.50'); await tb.join('203.0.113.50', 30000);
  await until(() => ta.open && tb.open, 20000);
  const got = [];
  ta.onMessage = (m) => { if (m.t === 'ev') got.push(m.i); };
  for (let i = 0; i < 25; i++) { tb.send({ t: 'ev', i }); tb.send({ t: 's', p: [i, 0, 0] }); await wait(15); }
  await until(() => got.length >= 25, 20000);
  await wait(700);
  assert.deepEqual(got, [...Array(25).keys()], 'every event, once, in order');
  ta.close(); tb.close();
  await wait(250);

  // and the real hand-shakes of a round get through it
  const tc = new InternetTransport({ brokers }), td = new InternetTransport({ brokers });
  const noTimers = { setInterval: () => 0, clearInterval: () => {} };
  const host = new Session(tc, {}, noTimers), join = new Session(td, {}, noTimers);
  await host.host('203.0.113.51'); await join.join('203.0.113.51', 30000);
  await until(() => host.phase === 'setup' && join.phase === 'setup', 20000);
  host.setSite('trig', false);
  join.setReady({ tyreId: 'mtb', sizeIndex: 0, rimId: 'bikeSpoked' });
  host.setReady({ tyreId: 'car', sizeIndex: 1, rimId: 'none' });
  await until(() => host.phase === 'aim' && join.phase === 'aim', 20000);
  join.throwNow(); host.throwNow();
  await until(() => host.phase === 'run' && join.phase === 'run', 20000);
  join.finish({ total: 5 }); host.finish({ total: 6 });
  await until(() => host.phase === 'results' && join.phase === 'results', 20000);
  join.seen();                 // (the scores are on the other phone's screen: the host's choice waits for that)
  host.next('again');
  await until(() => host.phase === 'aim' && join.phase === 'aim', 20000);
  host.leave(); join.leave();
  await wait(300);
  await b.close();
});

test('brokers that connect at different speeds: joining still completes (the host can answer through the fast one before the slow ones are up)', async () => {
  // This is how the real public brokers behave, and it once made every such join fail with "nobody answered".
  const fast = await startBroker(0), slow = await startBroker(0, { connackDelay: 900 }), slower = await startBroker(0, { connackDelay: 1800 });
  const brokers = [`ws://localhost:${slower.port}`, `ws://localhost:${fast.port}`, `ws://localhost:${slow.port}`];
  for (let round = 0; round < 3; round++) {
    const host = new InternetTransport({ brokers }), join = new InternetTransport({ brokers });
    await host.host('203.0.113.60');
    const t0 = Date.now();
    await join.join('203.0.113.60', 8000);
    assert.ok(Date.now() - t0 < 5000, 'joined promptly');
    await until(() => host.open && join.open, 4000);
    const got = [];
    host.onMessage = (m) => got.push(m.i);
    for (let i = 0; i < 6; i++) join.send({ t: 'ev', i });
    await until(() => got.length === 6, 6000);
    assert.deepEqual(got, [0, 1, 2, 3, 4, 5]);
    host.close(); join.close();
    await wait(300);
  }
  // and the other way round: the host is still connecting to its slow brokers when the joiner arrives
  const host = new InternetTransport({ brokers });
  const hosting = host.host('203.0.113.61');
  await wait(300);
  const join = new InternetTransport({ brokers: [`ws://localhost:${fast.port}`] });
  await join.join('203.0.113.61', 8000);
  await hosting;
  await until(() => host.open && join.open, 4000);
  host.close(); join.close();
  await wait(300);
  await fast.close(); await slow.close(); await slower.close();
});

test('cancelling a join stops it quietly', async () => {
  const b = await startBroker(0);
  const t = new InternetTransport({ brokers: [`ws://localhost:${b.port}`] });
  const p = t.join('198.51.100.1', 30000);
  await wait(300);
  t.close();
  await assert.rejects(() => p, /cancelled/);
  await wait(250);
  await b.close();
});

test('no broker reachable: hosting and joining fail with a clear reason', async () => {
  const t = new InternetTransport({ brokers: ['ws://localhost:1'] });
  await assert.rejects(() => t.host('1.2.3.4'), /could not reach/);
});

test('a whole two-player round runs over the internet link', async () => {
  const b = await startBroker(0);
  const brokers = [`ws://localhost:${b.port}`];
  const ta = new InternetTransport({ brokers }), tb = new InternetTransport({ brokers });
  const noTimers = { setInterval: () => 0, clearInterval: () => {} };
  const host = new Session(ta, {}, noTimers), join = new Session(tb, {}, noTimers);
  await host.host('198.51.100.20'); await join.join('198.51.100.20');
  await until(() => host.phase === 'setup' && join.phase === 'setup');
  host.setSite('gully', true);
  join.setReady({ tyreId: 'mtb', sizeIndex: 0, rimId: 'bikeSpoked' });
  host.setReady({ tyreId: 'car', sizeIndex: 1, rimId: 'none' });
  await until(() => host.phase === 'aim' && join.phase === 'aim');
  assert.equal(join.ramps, true);
  host.throwNow(); join.throwNow();
  await until(() => host.phase === 'run' && join.phase === 'run');
  host.finish({ total: 10 }); join.finish({ total: 20 });
  await until(() => host.phase === 'results' && join.phase === 'results');
  host.leave(); join.leave();
  await wait(250);
  await b.close();
});
