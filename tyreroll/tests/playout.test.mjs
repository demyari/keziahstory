// Drawing the other player's tyre: measured against a tyre whose true path is known, over links with delay,
// jitter, loss, reordering and stalls. The v1.15 method is run through the same measurements to show what changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Playout, LINK, FL, cleanSample } from '../js/net/playout.js';
import { makeTruth, makeSamples, carry, watch, LINKS } from './lib/netsim.mjs';
import { TYRES, rimsFor, buildWheelSpec } from '../js/data/tyres.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { Terrain } from '../js/world/terrain.js';

const truth = makeTruth({ speed: 22 });
const run = (id, kind) => {
  const L = LINKS[id], link = LINK[L.link];
  const del = kind === 'old'
    ? carry(makeSamples(truth, { sendMs: L.sendOld }), { ...L.net, ordered: true, rto: L.net.rto || 200 })
    : carry(makeSamples(truth, { sendMs: link.sendMs }), L.net);
  return watch(del, truth, kind, link);
};

for (const id of Object.keys(LINKS)) {
  test(`${LINKS[id].label}: the watched tyre moves evenly and stays on its true path`, () => {
    const m = run(id, 'new');
    assert.ok(m.frames > 500);
    assert.ok(m.posRms < 0.05, `typical path error ${m.posRms.toFixed(3)} m`);
    assert.ok(m.posMax < 0.25, `worst path error ${m.posMax.toFixed(3)} m`);
    assert.ok(m.stepWorst < 0.12, `worst single-frame lurch ${m.stepWorst.toFixed(3)} m (a frame of travel is 0.37 m)`);
    assert.equal(m.stalls, 0, 'frames in which a moving tyre stood still');
    assert.equal(m.backwards, 0, 'frames in which time ran backwards');
    assert.ok(m.spinMax < 8, `worst wheel-turn error ${m.spinMax.toFixed(1)} degrees in a frame`);
  });
}

test('the v1.15 method fails the same measurements on anything but Wi-Fi (this is what "laggy to watch" was)', () => {
  for (const id of ['direct', 'directBad', 'relay']) {
    const m = run(id, 'old');
    assert.ok(m.stepWorst > 1, `${id}: lurch ${m.stepWorst.toFixed(2)} m`);
    assert.ok(m.stalls > 5, `${id}: stalls ${m.stalls}`);
    assert.ok(m.spinMax > 90, `${id}: wheel ${m.spinMax.toFixed(0)} degrees`);
  }
  assert.ok(run('wifi', 'old').spinMax > 90, 'the wheel aliased even on Wi-Fi');
});

test('how far behind the picture runs stays within what the link was given', () => {
  assert.ok(run('wifi', 'new').behindMs < 130);
  assert.ok(run('direct', 'new').behindMs < 330);
  assert.ok(run('relay', 'new').behindMs < 900);
});

test('updates that arrive out of order or twice are put in their place, not drawn out of order', () => {
  const samples = makeSamples(truth, { sendMs: 33, seconds: 6 });
  const del = carry(samples, { delay: 50, jitter: 70, loss: 0 });      // jitter larger than the send interval: reordering
  let swaps = 0; for (let i = 1; i < del.length; i++) if (del[i].s.k < del[i - 1].s.k) swaps++;
  assert.ok(swaps > 10, 'the test link really does reorder');
  const dup = []; for (const d of del) { dup.push(d); if (d.s.k % 3 === 0) dup.push(d); }
  const m = watch(dup, truth, 'new', LINK.direct, { seconds: 6 });
  assert.ok(m.posMax < 0.25); assert.equal(m.backwards, 0); assert.equal(m.stalls, 0);
  assert.ok(m.drawer.stats.duplicate > 10);
});

test('when updates stop, the tyre coasts briefly and waits; when they return it carries on without a lurch', () => {
  const samples = makeSamples(truth, { sendMs: 33, seconds: 8 });
  const del = carry(samples, { delay: 40, jitter: 10, loss: 0 }).map((d) => (d.s.k > 3000 && d.s.k < 3900 ? { ...d, at: 123456 + 3900 + 45 + (d.s.k - 3000) * 0.02 } : d)).sort((a, b) => a.at - b.at);
  const m = watch(del, truth, 'new', LINK.direct, { seconds: 8 });
  assert.ok(m.drawer.stats.starvedFrames > 10, 'it did run out');
  assert.equal(m.backwards, 0);
  assert.ok(m.stepWorst < 0.45, `lurch ${m.stepWorst.toFixed(2)} m`);       // it may stand still (one frame of travel), never jump
  assert.ok(m.posMax < 0.5, `path error ${m.posMax.toFixed(2)} m`);              // coasting can miss a bounce by about a frame of travel
});

test('if the sender was paused for seconds, the picture re-bases instead of staying seconds behind', () => {
  const samples = makeSamples(truth, { sendMs: 33, seconds: 10 });
  // the sender's clock stops for 3 s (app in the background), then carries on: everything after arrives 3 s "late"
  const del = carry(samples, { delay: 40, jitter: 10, loss: 0 }).map((d) => (d.s.k > 4000 ? { ...d, at: d.at + 3000 } : d));
  const po = new Playout(LINK.direct);
  let di = 0, o = null;
  for (let now = 123456; now < 123456 + 13000; now += 1000 / 60) {
    while (di < del.length && del[di].at <= now) { po.push(del[di].s, del[di].at); di++; }
    o = po.update(now);
  }
  assert.ok(o.ok);
  assert.ok(po.buf[po.buf.length - 1].k - o.k < 400, 'playing close behind the newest update again');
});

test('a jump (out of a cave) is a jump: the tyre is not drawn dashing across the hill', () => {
  const po = new Playout(LINK.direct);
  const s = (k, x, fl = 0) => ({ k, p: [x, 10, 0], v: [10, 0, 0], q: [0, 0, 0, 1], w: [0, 0, -30], fl });
  let now = 1000;
  for (let k = 0; k <= 400; k += 33) po.push(s(k, k / 100), now + k);
  for (let k = 433; k <= 900; k += 33) po.push(s(k, 500 + k / 100, k === 433 ? FL.JUMP : 0), now + k);
  let maxStep = 0, prev = null, seenFar = false, between = 0;
  for (let t = now; t < now + 1100; t += 1000 / 60) {
    const o = po.update(t); if (!o.ok) continue;
    if (prev !== null) { const d = Math.abs(o.p[0] - prev); if (d > 1 && d < 400) between++; maxStep = Math.max(maxStep, d); }
    if (o.p[0] > 400) seenFar = true;
    prev = o.p[0];
  }
  assert.ok(seenFar); assert.equal(between, 0, 'no frames part-way across');
});

test('nothing from the network is used unchecked', () => {
  const good = { k: 100, p: [1, 2, 3], v: [1, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 1], fl: 1 };
  assert.ok(cleanSample(good));
  for (const bad of [null, {}, { ...good, k: NaN }, { ...good, k: -5 }, { ...good, p: [1, 2] }, { ...good, p: [1, NaN, 3] }, { ...good, p: [1e9, 0, 0] },
    { ...good, v: [1000, 0, 0] }, { ...good, q: [0, 0, 0, 0] }, { ...good, q: [0, 0, 0] }, { ...good, w: 'x' }, { ...good, q: [9, 9, 9, 9] }, { ...good, p: 'abc' }]) {
    assert.equal(cleanSample(bad), null, JSON.stringify(bad));
  }
  assert.equal(cleanSample({ ...good, fl: 4095 }).fl, 63, 'unknown flag bits are dropped');
  const po = new Playout(LINK.direct);
  assert.equal(po.push({ ...good, p: [NaN, 0, 0] }, 1000), false);
  assert.equal(po.update(1016).ok, false);
});

test('running costs no memory: no objects are made per frame once the buffer is full', () => {
  const po = new Playout(LINK.direct);
  const samples = makeSamples(truth, { sendMs: 33, seconds: 8 });
  for (let i = 0; i < 80; i++) po.push(samples[i], 1000 + samples[i].k + 40);
  const out = po.update(1000 + samples[79].k);
  const before = po.buf.length;
  for (let i = 80; i < 200; i++) { po.push(samples[i], 1000 + samples[i].k + 40); assert.equal(po.update(1000 + samples[i].k), out); }
  assert.equal(po.buf.length, before);
  assert.ok(po._pool.length <= 2, 'samples are recycled');
});

test('the real tyre: turning a sample at its sent spin rate lands on the next sample (the convention matches the physics)', () => {
  const terrain = new Terrain();
  const t = TYRES.find((x) => x.id === 'car'), spec = buildWheelSpec('car', rimsFor('car')[0].id, 0);
  const site = terrain.launchSites.find((s) => s.id === 'trig');
  const b = new TyreBody(spec);
  b.applyLaunch({ power: 0.8, aimYaw: 0, spin: 0.3, lean: 0, position: site.position, heading: site.heading, terrain });
  const snap = (k) => ({ k, p: [b.position.x, b.position.y, b.position.z], v: [b.velocity.x, b.velocity.y, b.velocity.z], q: [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w], w: [b.angularVelocity.x, b.angularVelocity.y, b.angularVelocity.z], fl: b.stats.airborne ? FL.AIR : 0 });
  const frames = [];
  for (let i = 0; i < 60 * 8; i++) { b.step(1 / 60, terrain, null); frames.push(snap(Math.round((i + 1) * 1000 / 60))); }
  // send every second frame; ask the playout for the frames in between and compare with what the physics really did
  const po = new Playout({ sendMs: 33, startDelay: 100, minDelay: 100, maxDelay: 100 });
  let worstDeg = 0, worstPos = 0, fast = 0;
  for (let i = 1; i < frames.length; i += 2) po.push(frames[i], frames[i].k + 5);
  for (let i = 12; i < frames.length - 12; i += 2) {
    // place the playback clock exactly on an unsent frame
    po.playK = frames[i].k - 1000 / 60; po.lastNow = 0; po.base = 0; po.delay = 100;
    const o = po.update(1000 / 60 + 1e-9 + 0);          // advances by one frame at rate ~1
    po.playK = frames[i].k;
    const s0 = frames[i - 1], s1 = frames[i + 1], tr = frames[i];
    const T = (s1.k - s0.k) / 1000;
    // (direct check of the curve at the unsent frame's time)
    const u = (tr.k - s0.k) / (s1.k - s0.k);
    const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u, h01 = -2 * u ** 3 + 3 * u ** 2, h11 = u ** 3 - u ** 2;
    const px = [0, 1, 2].map((a) => h00 * s0.p[a] + h10 * T * s0.v[a] + h01 * s1.p[a] + h11 * T * s1.v[a]);
    worstPos = Math.max(worstPos, Math.hypot(px[0] - tr.p[0], px[1] - tr.p[1], px[2] - tr.p[2]));
    const speed = Math.hypot(tr.v[0], tr.v[1], tr.v[2]); if (speed > 12) fast++;
    void o;
  }
  // orientation through the real Playout, over the whole run
  const po2 = new Playout({ sendMs: 33, startDelay: 100, minDelay: 100, maxDelay: 100 });
  let fi = 1;
  for (let now = 0; now < frames[frames.length - 1].k; now += 1000 / 60) {
    while (fi < frames.length && frames[fi].k + 5 <= now) { po2.push(frames[fi], frames[fi].k + 5); fi += 2; }
    const o = po2.update(now); if (!o.ok || o.starved) continue;
    // the true orientation at o.k: the frame nearest (frames are 16.7 ms apart; allow for that in the bound)
    const j = Math.round(o.k * 60 / 1000) - 1; if (j < 2 || j >= frames.length) continue;
    if (Math.abs(frames[j].k - o.k) > 1.5) continue;
    const q = frames[j].q, d = Math.abs(q[0] * o.q[0] + q[1] * o.q[1] + q[2] * o.q[2] + q[3] * o.q[3]);
    worstDeg = Math.max(worstDeg, 2 * Math.acos(Math.min(1, d)) * 180 / Math.PI);
  }
  assert.ok(fast > 20, 'the run got up to speed');
  assert.ok(worstPos < 0.05, `curve against real physics: ${worstPos.toFixed(3)} m`);
  assert.ok(worstDeg < 12, `orientation against real physics: ${worstDeg.toFixed(1)} degrees`);
  void t;
});

test('events from the network are checked before use: bad ones are dropped, odd fields are clamped', async () => {
  const { cleanEvent } = await import('../js/net/playout.js');
  assert.equal(cleanEvent(null), null);
  assert.equal(cleanEvent({ e: 'zz', k: 5 }), null, 'unknown kind');
  assert.equal(cleanEvent({ e: 'b', k: NaN }), null);
  assert.equal(cleanEvent({ e: 'b', k: -1 }), null);
  assert.equal(cleanEvent({ e: 'b', k: 1e12 }), null);
  assert.equal(cleanEvent({ e: 'b', k: '100' }), null, 'a string is not a time');
  const b = cleanEvent({ e: 'b', k: 100, i: 99, h: 1e9, g: 'mud<script>' });
  assert.deepEqual(b, { e: 'b', k: 100, i: 1.5, h: 50, g: 'mudscript' });
  const b2 = cleanEvent({ e: 'b', k: 100, i: 'loud', h: null, g: 7 });
  assert.deepEqual(b2, { e: 'b', k: 100, i: 0.5, h: 0, g: '' });
  const a = cleanEvent({ e: 'a', k: 7, kind: 'fence!!', label: 'x'.repeat(500), pts: 1e12, combo: {}, own: 1 });
  assert.equal(a.kind, 'fence'); assert.equal(a.label.length, 60); assert.equal(a.pts, 100000); assert.equal(a.combo, ''); assert.equal(a.own, true);
  assert.equal(cleanEvent({ e: 'a', k: 7, label: 5 }).label, '');
  assert.deepEqual(cleanEvent({ e: 's', k: 3, i: -4 }), { e: 's', k: 3, i: 0 });
});

test('the event queue plays each event once, when the picture reaches its moment, and drops what is far too late', async () => {
  const { EventQueue } = await import('../js/net/playout.js');
  const q = new EventQueue(4);
  const played = [];
  const play = (ev, late) => played.push([ev.k, late]);
  assert.equal(q.push({ e: 'b', k: 500, i: 1 }), true);
  assert.equal(q.push({ e: 'x', k: 500 }), false);
  q.push({ e: 's', k: 300, i: 1 }); q.push({ e: 'r', k: 900, i: 1 });
  q.play(250, 400, play); assert.deepEqual(played, []);
  q.play(320, 400, play); assert.deepEqual(played, [[300, 20]]);
  q.play(520, 400, play); assert.deepEqual(played, [[300, 20], [500, 20]]);
  q.play(520, 400, play); assert.equal(played.length, 2, 'not twice');
  q.play(2000, 400, play); assert.equal(played.length, 2, 'more than 400 ms late: not played');
  assert.equal(q.length, 0); assert.equal(q.stats.dropped, 1); assert.equal(q.stats.played, 2);
  // a flood cannot grow the queue without limit
  for (let i = 0; i < 20; i++) q.push({ e: 'b', k: 5000 + i });
  assert.equal(q.length, 4);
  q.reset(); assert.equal(q.length, 0);
});
