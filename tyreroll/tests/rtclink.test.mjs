// The direct (WebRTC) link and its hand-over to and from the relay, with a stand-in for the browser's
// RTCPeerConnection and the real stand-in broker. Run: node --test tests/rtclink.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { startBroker } from '../tools/dev-broker.mjs';
import { InternetTransport, randomCode } from '../js/net/internet.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 6000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('timed out waiting'); await wait(10); } };

// ---- a stand-in RTCPeerConnection: channels with the same id on the two newest connections are joined
class FakeDC {
  constructor(pc, label, id) { this.pc = pc; this.label = label; this.id = id; this.readyState = 'connecting'; this.bufferedAmount = 0; this.sent = 0; }
  send(s) {
    if (this.readyState !== 'open') throw new Error('not open');
    this.sent++;
    if (this.pc.dead) return;                                   // the path has died; the browser has not said so yet
    const other = this.pc.other && this.pc.other.dcs.find((d) => d.id === this.id);
    if (other) setTimeout(() => { if (other.readyState === 'open' && other.onmessage) other.onmessage({ data: s }); }, 1);
  }
  close() { if (this.readyState === 'closed') return; this.readyState = 'closed'; if (this.onclose) this.onclose(); }
}
class FakePC {
  constructor() { this.connectionState = 'new'; this.iceConnectionState = 'new'; this.remoteDescription = null; this.localDescription = null; this.dcs = []; this.dead = false; this.other = null; FakePC.made.push(this); }
  createDataChannel(label, o) { const d = new FakeDC(this, label, o.id); this.dcs.push(d); return d; }
  createOffer() { return Promise.resolve({ type: 'offer', sdp: 'o' }); }
  createAnswer() { return Promise.resolve({ type: 'answer', sdp: 'a' }); }
  setLocalDescription(d) { this.localDescription = d; return Promise.resolve(); }
  setRemoteDescription(d) { this.remoteDescription = d; return Promise.resolve(); }
  addIceCandidate() { return Promise.resolve(); }
  close() { this.connectionState = 'closed'; for (const d of this.dcs) { d.onclose = null; d.readyState = 'closed'; } }
  /** the browser reports the path as failed */
  fail() { this.connectionState = 'failed'; if (this.onconnectionstatechange) this.onconnectionstatechange(); }
}
FakePC.made = [];
/** join two connections and open their channels, as when the phones have found a path */
function connect(a, b) {
  a.other = b; b.other = a; a.connectionState = b.connectionState = 'connected';
  for (const pc of [a, b]) for (const d of pc.dcs) { d.readyState = 'open'; if (d.onopen) d.onopen(); }
}

async function pair(t) {
  globalThis.RTCPeerConnection = FakePC;
  FakePC.made = [];
  const b = await startBroker(0);
  const brokers = [`ws://localhost:${b.port}`];
  const host = new InternetTransport({ brokers }), join = new InternetTransport({ brokers });
  const got = { host: [], join: [] }, modes = { host: [], join: [] };
  host.onMessage = (m) => got.host.push(m); join.onMessage = (m) => got.join.push(m);
  host.onMode = (m) => modes.host.push(m); join.onMode = (m) => modes.join.push(m);
  const code = randomCode() + randomCode();
  await host.host(code); await join.join(code, 5000);
  await until(() => host.open && join.open);
  t.after(async () => { host.close(); join.close(); delete globalThis.RTCPeerConnection; await b.close(); });
  /** wait until both sides have a connection for the host's current attempt, then join them up */
  const up = async () => {
    await until(() => host.pc && join.pc && host.pc.remoteDescription && join.rtc.attempt === host.rtc.attempt && join.pc.localDescription);
    connect(host.pc, join.pc);
    await until(() => host.mode === 'direct' && join.mode === 'direct');
  };
  return { host, join, got, modes, up, broker: b };
}
const kinds = (list) => list.map((m) => m.t + (m.i === undefined ? '' : m.i));

test('the direct link comes up, and game messages and positions each use their own channel', async (t) => {
  const { host, join, got, up } = await pair(t);
  await up();
  host.send({ t: 'ready', i: 1 }); host.send({ t: 's', k: 5 });
  await until(() => got.join.length === 2);
  assert.deepEqual(kinds(got.join).sort(), ['ready1', 's']);
  const [game, state] = [host.pc.dcs.find((d) => d.id === 0), host.pc.dcs.find((d) => d.id === 1)];
  assert.equal(state.sent, 1, 'the position went down the channel that never waits');
  assert.ok(game.sent >= 1);
  assert.equal(host.report().rtc.state, 'connected');
});

test('a must-arrive message written to a direct link that has silently died still arrives, once, through the relay', async (t) => {
  const { host, join, got, up } = await pair(t);
  await up();
  join.pc.dead = true; host.pc.dead = true;                     // the path is gone; both browsers still say "open"
  join.send({ t: 'throw' });
  join.send({ t: 'done', i: 7 });
  await wait(100);
  assert.equal(got.host.length, 0, 'nothing can have arrived yet');
  // the browsers never say the link is dead: the re-send has to try the relay as well, by itself
  await until(() => got.host.length >= 2, 3000);
  assert.equal(join.mode, 'direct', 'the link is still believed to be up');
  await wait(1200);                                             // (and no second copy turns up after more re-sends)
  assert.deepEqual(kinds(got.host), ['throw', 'done7']);
});

test('a message nobody acknowledges ends the game with a reason instead of being forgotten', async (t) => {
  const { host, join, got } = await pair(t);
  let closed = null;
  join.onClose = (why) => { closed = why; };
  join.maxTries = 3;                                            // (40 in the game: 20 s)
  join._publish = () => {};                                     // nothing this phone says gets out any more
  join.send({ t: 'throw' });
  await until(() => closed !== null, 4000);
  assert.match(String(closed), /not answering|stopped/i);
  assert.equal(join.open, false);
  assert.equal(got.host.length, 0);
  assert.equal(join._resend, null, 'and it stops trying');
});

test('a message numbered far ahead of what is expected is refused: it is not kept, and what follows still arrives', async (t) => {
  const { host, join, got } = await pair(t);
  for (let i = 0; i < 400; i++) join._publish({ k: 'g', d: { t: 'junk', i }, r: 5000 + i }, true);
  join._publish({ k: 'g', d: { t: 'junk' }, r: 2 ** 40 }, true);
  join._publish({ k: 'g', d: { t: 'junk' }, r: 1.5 }, true);
  await wait(300);
  assert.equal(host._held.size, 0, 'nothing is kept waiting for numbers that will never come');
  join.send({ t: 'throw' }); join.send({ t: 'done', i: 1 });
  await until(() => got.host.length >= 2);
  assert.deepEqual(kinds(got.host), ['throw', 'done1']);
  // a gap inside the window is still waited for (that is how order is kept)
  join._publish({ k: 'g', d: { t: 'later' }, r: 5 }, true);
  await wait(200);
  assert.equal(host._held.size, 1);
  assert.equal(got.host.length, 2);
});

test('a dead link the browser never reports is not written to for ever: what is sent after the loss goes by relay', async (t) => {
  const { host, join, got, up } = await pair(t);
  await up();
  const old = join.pc.dcs.find((d) => d.id === 0);
  join.pc.dead = true; host.pc.dead = true;
  join.pc.fail();                                               // only the joiner's browser notices
  const before = old.sent;
  join.send({ t: 'ev', i: 1 });
  await until(() => got.host.length === 1);
  assert.equal(old.sent, before, 'not written to the dead channel');
  // and the host, whose own browser has noticed nothing, is told, so it stops sending positions into the dead link
  await until(() => host.mode === 'relay');
  host.send({ t: 's', k: 9 });
  await until(() => got.join.some((m) => m.t === 's' && m.k === 9));
});

test('must-arrive messages keep their order across a switch from the relay to the direct link', async (t) => {
  const { host, join, got, up } = await pair(t);
  // the relay loses the first copy of 'throw'
  const real = join._publish.bind(join); let lost = 0;
  join._publish = (m, all) => { if (m.k === 'g' && m.d && m.d.t === 'throw' && lost++ === 0) return; real(m, all); };
  join.send({ t: 'throw' });
  await up();                                                   // the direct link comes up before the re-send
  join.send({ t: 'done', i: 3 });
  await until(() => got.host.length >= 2);
  await wait(700);
  assert.deepEqual(kinds(got.host), ['throw', 'done3']);
});

test('when the host starts again, the joiner is relayed (and says so) until the new link is up', async (t) => {
  const { host, join, modes, up } = await pair(t);
  await up();
  assert.equal(modes.join.at(-1), 'direct');
  host.pc.fail();                                               // the host notices first and will offer again
  await until(() => host.rtc.attempt === 2 && join.rtc.attempt === 2, 8000);
  assert.equal(join.mode, 'relay'); assert.equal(modes.join.at(-1), 'relay');
  await up();
  assert.equal(modes.join.at(-1), 'direct'); assert.equal(modes.host.at(-1), 'direct');
});

test('a link given up on cannot come back to life, and one drop counts as one failed try', async (t) => {
  const { host, join, up } = await pair(t);
  await until(() => host.pc && join.pc);
  const pc1 = host.pc, j1 = join.pc;
  host._rtcLost('answered, but no path between the phones was found', pc1);     // what the 15 s timer does
  assert.equal(host.rtc.fails, 1);
  connect(pc1, j1);                                             // ...and then the old one "connects" after all
  assert.equal(host.mode, 'relay', 'the abandoned link must not switch the game to direct');
  pc1.fail(); for (const d of pc1.dcs) if (d.onclose) d.onclose();              // late reports about the old link
  assert.equal(host.rtc.fails, 1, 'counted once');
  await until(() => host.rtc.attempt === 2, 4000);
  await up();                                                   // the second try works normally
  assert.equal(host.rtc.fails, 0, 'the count starts again from the last time it worked');
  // a working link dropping: the failure report and the channel closing are one drop, not two
  const pc2 = host.pc;
  pc2.fail(); for (const d of pc2.dcs) if (d.onclose) d.onclose();
  assert.equal(host.rtc.fails, 1);
});

test('set-up messages from the other side are range-checked: a wild attempt number does not block later offers', async (t) => {
  const { host, join, up } = await pair(t);
  await until(() => join.rtc.attempt === 1);
  join._onRtc({ a: 2147483647, sdp: { type: 'offer', sdp: 'o' } });
  join._onRtc({ a: -5, sdp: { type: 'offer', sdp: 'o' } });
  join._onRtc({ a: 1.5, ice: { candidate: 'x' } });
  assert.equal(join.rtc.attempt, 1);
  await up();
  assert.equal(host.mode, 'direct');
});
