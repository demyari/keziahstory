// The phone-to-phone link's JavaScript side, against a stand-in for the Android bridge (NetBridge.kt).
// Run: node --test tests/transport.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = globalThis;
const { NativeTransport, DEFAULT_PORT } = await import('../js/net/transport.js');
const { Session } = await import('../js/net/session.js');

/** Two fake phones joined by an in-memory wire, speaking the same events the Kotlin bridge emits. */
function fakePhones() {
  const phones = [];
  const mk = (ip) => {
    const ph = { ip, listening: 0, peer: null, events: null, bridge: null, calls: [] };
    ph.bridge = {
      localIps: () => JSON.stringify([ip]),
      host(port) { ph.calls.push(['host', port]); ph.listening = port; return JSON.stringify({ ok: true, port, ips: [ip] }); },
      join(addr, port) {
        ph.calls.push(['join', addr, port]);
        const target = phones.find((p) => p.ip === addr && p.listening === port && !p.peer);
        queueMicrotask(() => {
          if (!target) { ph.events('error', 'failed to connect to ' + addr); return; }
          ph.peer = target; target.peer = ph;
          target.events('open', ph.ip); ph.events('open', target.ip);
        });
      },
      send(line) { const to = ph.peer; if (to) queueMicrotask(() => to.peer === ph && to.events('message', line)); },
      close() { const to = ph.peer; ph.peer = null; ph.listening = 0; if (to && to.peer === ph) { to.peer = null; queueMicrotask(() => to.events('close', 'connection lost')); } },
    };
    phones.push(ph);
    return ph;
  };
  return { mk };
}
/** NativeTransport installs window.tyreNetEvent; with two in one process, capture each one's handler. */
function transportFor(ph) {
  const t = new NativeTransport(ph.bridge);
  ph.events = globalThis.tyreNetEvent;
  return t;
}
const tick = () => new Promise((r) => setTimeout(r, 5));
const noTimers = { setInterval: () => 0, clearInterval: () => {} };

test('host listens, joiner connects by IP, messages arrive parsed, closing is reported', async () => {
  const net = fakePhones();
  const a = net.mk('192.168.1.10'), b = net.mk('192.168.1.11');
  const ta = transportFor(a), tb = transportFor(b);
  const got = { a: [], b: [], closed: null, opened: [] };
  ta.onOpen = (addr) => got.opened.push(['a', addr]); tb.onOpen = (addr) => got.opened.push(['b', addr]);
  ta.onMessage = (m) => got.a.push(m); tb.onMessage = (m) => got.b.push(m);
  ta.onClose = (r) => { got.closed = r; };

  const info = await ta.host();
  assert.equal(info.port, DEFAULT_PORT); assert.deepEqual(info.ips, ['192.168.1.10']);
  await tb.join('192.168.1.10');
  await tick();
  assert.deepEqual(got.opened.sort(), [['a', '192.168.1.11'], ['b', '192.168.1.10']]);
  ta.send({ t: 'site', siteId: 'trig' }); tb.send({ t: 's', p: [1, 2, 3] });
  await tick();
  assert.deepEqual(got.b, [{ t: 'site', siteId: 'trig' }]); assert.deepEqual(got.a, [{ t: 's', p: [1, 2, 3] }]);
  // junk on the wire is dropped, not thrown
  a.events('message', 'not json'); a.events('message', '"a string"'); a.events('message', '42');
  assert.equal(got.a.length, 1);
  tb.close();
  await tick();
  assert.equal(got.closed, 'connection lost');
});

test('joining an address nobody is hosting on fails cleanly', async () => {
  const net = fakePhones();
  const b = net.mk('192.168.1.11');
  const tb = transportFor(b);
  await assert.rejects(() => tb.join('192.168.1.99'), /failed to connect/);
  assert.equal(tb.open, false);
});

test('a host that cannot listen reports why', async () => {
  const t = new NativeTransport({ host: () => JSON.stringify({ ok: false, error: 'Address already in use' }), close() {}, send() {}, join() {}, localIps: () => '[]' });
  await assert.rejects(() => t.host(), /already in use/);
});

test('a whole round runs over the phone link', async () => {
  const net = fakePhones();
  const a = net.mk('10.0.0.1'), b = net.mk('10.0.0.2');
  const ta = transportFor(a), tb = transportFor(b);
  const ev = { a: [], b: [] };
  const cb = (k) => new Proxy({}, { get: (_, name) => (...args) => ev[k].push([name, ...args]) });
  const host = new Session(ta, cb('a'), noTimers), join = new Session(tb, cb('b'), noTimers);
  await host.host(); await join.join('10.0.0.1'); await tick();
  host.setSite('gully'); await tick();
  join.setReady({ tyreId: 'mtb', sizeIndex: 0, rimId: 'bikeSpoked' });
  host.setReady({ tyreId: 'car', sizeIndex: 1, rimId: 'none' });
  await tick(); await tick();
  assert.equal(host.phase, 'aim'); assert.equal(join.phase, 'aim');
  host.throwNow(); join.throwNow(); await tick(); await tick();
  assert.equal(host.phase, 'run'); assert.equal(join.phase, 'run');
  host.finish({ total: 10 }); join.finish({ total: 20 }); await tick(); await tick();
  assert.equal(host.phase, 'results'); assert.equal(join.phase, 'results');
});
