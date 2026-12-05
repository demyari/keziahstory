// The boost shop: credits, the wallet, what each boost does to a tyre, and the two-player message.
// Run: node --test tests/boosts.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWheelSpec } from '../js/data/tyres.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { Scoring } from '../js/game/scoring.js';
import { Session, PROTOCOL } from '../js/net/session.js';
import { BOOSTS, MAX_PER_RUN, START_CREDITS, Wallet, BoostRunner, boostById, creditsFor } from '../js/game/boosts.js';

const PASTURE = { id: 'pasture', name: 'Pasture', mu: 0.55, rollRes: 0.05, restitution: 0.25, stiffness: 2e5, damping: 6e3, sinkage: 0.015, drag: 0, isWater: false };
const flat = {
  waterLevel: -1e9, heightAt: () => 0, groundAt: () => PASTURE,
  sample(x, z, out) { out.h = 0; out.nx = 0; out.ny = 1; out.nz = 0; out.ground = PASTURE; return out; },
};
const memStore = (init) => { const m = new Map(init ? [['tyreroll.wallet.v1', init]] : []); return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, JSON.parse(JSON.stringify(v))), m }; };
const carSpec = () => buildWheelSpec('car', 'alloy', 1);

/** A car wheel rolling toward -Z on flat pasture, with a runner. */
function rolling(speed = 8, o = {}) {
  const body = new TyreBody(o.spec || carSpec());
  body.applyLaunch({ speed, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: flat });
  const fx = [];
  const runner = new BoostRunner(body, { terrain: flat, onFx: (k, d) => fx.push([k, d]), ...o });
  return { body, runner, fx };
}
function run({ body, runner }, seconds, each) {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    runner.update(1 / 60);
    body.step(1 / 60, flat, null);
    assert.ok([body.position.x, body.position.y, body.position.z, body.velocity.x, body.velocity.y, body.velocity.z].every(Number.isFinite), 'stays finite');
    if (each) each(i / 60);
  }
}
const hspeed = (b) => Math.hypot(b.velocity.x, b.velocity.z);

test('credits: good runs pay, poor ones do not, with a little extra for a personal best or a win', () => {
  assert.equal(creditsFor(0), 0);
  assert.equal(creditsFor(250), 0);
  assert.equal(creditsFor(300), 1);
  assert.equal(creditsFor(1250), 4);
  assert.equal(creditsFor(1250, { personalBest: true }), 6);
  assert.equal(creditsFor(1250, { won: true }), 6);
  assert.equal(creditsFor(1e9), 20, 'capped');
  assert.equal(creditsFor(NaN), 0);
  assert.equal(creditsFor(0, { personalBest: true }), 0, 'a zero is not a best');
  // not expensive: one decent run buys any boost
  for (const b of BOOSTS) assert.ok(b.price >= 1 && b.price <= creditsFor(1500), `${b.id} is cheap`);
  assert.equal(new Set(BOOSTS.map((b) => b.id)).size, BOOSTS.length);
  for (const b of BOOSTS) assert.ok(b.name && b.icon && b.blurb && b.blurb.length <= 24, `${b.id} has a short label`);
});

test('wallet: starts with a few credits, buys, uses up, remembers, and survives rubbish in storage', () => {
  const store = memStore();
  const w = new Wallet(store);
  assert.equal(w.credits, START_CREDITS);
  assert.equal(w.held, 0);
  let changes = 0; w.onChange = () => changes++;
  assert.ok(w.buy('hop'));
  assert.equal(w.credits, START_CREDITS - boostById('hop').price);
  assert.equal(w.count('hop'), 1);
  assert.ok(!w.buy('nothing'), 'unknown boost');
  assert.ok(w.take('hop'));
  assert.ok(!w.take('hop'), 'none left');
  assert.equal(w.count('hop'), 0);
  // cannot go into debt
  while (w.buy('rocket')) { /* spend it all */ }
  assert.ok(w.credits < boostById('rocket').price && w.credits >= 0);
  const had = w.count('rocket');
  assert.equal(w.earn(5), 5);
  assert.equal(w.earn(-3), 0); assert.equal(w.earn(NaN), 0);
  assert.ok(changes >= 4);
  // a new wallet over the same storage has the same things
  const w2 = new Wallet(store);
  assert.equal(w2.credits, w.credits);
  assert.equal(w2.count('rocket'), had);
  // rubbish
  for (const bad of ['x', 7, { credits: -5, inv: { hop: 'lots', rocket: -2, shove: 1e9 } }, { credits: 'many' }]) {
    const w3 = new Wallet(memStore(bad));
    assert.ok(Number.isInteger(w3.credits) && w3.credits >= 0);
    for (const b of BOOSTS) assert.ok(Number.isInteger(w3.count(b.id)) && w3.count(b.id) >= 0 && w3.count(b.id) <= 99);
  }
  // storage that throws: still works for the session
  const w4 = new Wallet({ get() { throw new Error('no'); }, set() {} });
  assert.equal(w4.credits, START_CREDITS);
});

test('shove pushes the tyre the way it is going; hop lifts it, on the ground or in the air', () => {
  const a = rolling(6);
  run(a, 0.5);
  const v0 = hspeed(a.body), dir = a.body.velocity.z / v0;
  assert.ok(a.runner.use('shove'));
  assert.ok(hspeed(a.body) > v0 + 6, 'faster');
  assert.ok(a.body.velocity.z / hspeed(a.body) * dir > 0.99, 'same way');
  assert.ok(a.fx.some((f) => f[0] === 'use' && f[1].id === 'shove'));

  const b = rolling(6);
  run(b, 0.5);
  assert.ok(b.runner.use('hop'));
  let top = 0;
  run(b, 1.2, () => { top = Math.max(top, b.body.stats.heightAboveGround); });
  assert.ok(top > 1.2 && top < 4, `hop height ${top.toFixed(2)} m`);
  // mid-air: a second hop while falling stops the fall and goes up again
  const c = rolling(6);
  run(c, 0.3);
  c.runner.use('hop');
  let fell = false;
  run(c, 2, () => { if (!fell && c.body.velocity.y < -2 && c.body.stats.airborne) { fell = true; assert.ok(c.runner.use('hop')); assert.ok(c.body.velocity.y > 6); } });
  assert.ok(fell, 'it was falling when the second hop fired');
});

test('rocket: three seconds of thrust, then nothing; feather: a quarter gravity for five seconds', () => {
  const a = rolling(5), plain = rolling(5);
  run(a, 0.3); run(plain, 0.3);
  assert.ok(a.runner.use('rocket'));
  assert.ok(!a.runner.canUse('rocket'), 'not twice at once');
  run(a, 3.2); run(plain, 3.2);
  assert.ok(hspeed(a.body) > hspeed(plain.body) + 15, `rocket ${hspeed(a.body).toFixed(1)} vs ${hspeed(plain.body).toFixed(1)} m/s`);
  assert.equal(a.body.boostAx, 0); assert.equal(a.body.boostAz, 0); assert.equal(a.body.boostAy, 0);
  assert.ok(a.fx.some((f) => f[0] === 'thrust') && a.fx.some((f) => f[0] === 'end' && f[1].id === 'rocket'));
  assert.deepEqual(a.runner.active(), []);

  const f = rolling(6), g = rolling(6);
  for (const k of [f, g]) { run(k, 0.3); k.runner.use('hop'); }
  assert.ok(f.runner.use('feather') === false, 'a short pause between boosts');
  run(f, 0.5); run(g, 0.5);
  assert.ok(f.runner.use('feather'));
  assert.equal(f.body.gScale, 0.25);
  let airF = 0, airG = 0;
  run(f, 4, () => { if (f.body.stats.airborne) airF += 1 / 60; });
  run(g, 4, () => { if (g.body.stats.airborne) airG += 1 / 60; });
  assert.ok(airF > airG + 1, `floats: ${airF.toFixed(1)} s in the air vs ${airG.toFixed(1)} s`);
  run(f, 1.5);
  assert.equal(f.body.gScale, 1, 'gravity is back');
});

test('springs: the next three landings throw the tyre back up, then it is an ordinary tyre again', () => {
  const s = rolling(6);
  run(s, 0.4);
  assert.ok(s.runner.use('spring'));
  const tops = []; let top = 0, wasAir = false;
  s.body.onEvent = (type, data) => s.runner.onBodyEvent(type, data);
  run(s, 12, () => {
    const air = s.body.stats.airborne;
    if (air) top = Math.max(top, s.body.stats.heightAboveGround);
    if (!air && wasAir && top > 0.3) { tops.push(top); top = 0; }
    wasAir = air;
  });
  assert.equal(s.fx.filter((f) => f[0] === 'spring').length, 3, 'three sprung landings');
  assert.equal(s.runner.springs, 0);
  const big = tops.filter((t) => t > 1.2);
  assert.ok(big.length >= 3, `big bounces: ${tops.map((t) => t.toFixed(1)).join(', ')}`);
  assert.ok(Math.max(...tops) < 9.5, 'not into orbit');
});

test('get up: a tyre lying flat is back on its tread and rolling', () => {
  const k = rolling(6);
  run(k, 0.3);
  // knock it flat
  k.body.reset({ x: 0, y: 0.2, z: -5 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0 });
  k.runner.dir.x = 0; k.runner.dir.z = -1;
  run(k, 1.5);
  assert.ok(Math.abs(k.body.axis.y) > 0.9, 'lying flat');
  const d0 = k.body.stats.distance;
  assert.ok(k.runner.use('standup'));
  assert.ok(Math.abs(k.body.axis.y) < 0.05, 'axle level');
  assert.ok(k.body.velocity.z < -4.5, 'rolling on down the hill');
  run(k, 2);
  assert.ok(Math.abs(k.body.axis.y) < 0.5, 'still up two seconds later');
  assert.ok(k.body.position.z < -5 - 6, 'and it has gone somewhere');
  assert.ok(k.body.stats.distance >= d0, 'the run carries on (stats are kept)');
});

test('hoop magnet steers the tyre to the next hoop (and lifts it toward a sky hoop); taken hoops are ignored', () => {
  const hoop = { id: 'h1', x: 12, y: 0.6, z: -40, air: false, taken: false, takenBy: null };
  const behind = { id: 'h0', x: -3, y: 0.6, z: 20, air: false, taken: false, takenBy: null };
  const m = rolling(9, { targets: { list: [behind, hoop] } });
  const plain = rolling(9);
  run(m, 0.3); run(plain, 0.3);
  assert.ok(m.runner.use('magnet'));
  let near = Infinity;
  run(m, 5, () => { near = Math.min(near, Math.hypot(m.body.position.x - hoop.x, m.body.position.z - hoop.z)); });
  let nearPlain = Infinity;
  run(plain, 5, () => { nearPlain = Math.min(nearPlain, Math.hypot(plain.body.position.x - hoop.x, plain.body.position.z - hoop.z)); });
  assert.ok(near < 1.2, `through the hoop: ${near.toFixed(2)} m off`);
  assert.ok(nearPlain > 8, `without it: ${nearPlain.toFixed(1)} m off`);
  // a hoop I have already been through does not pull; one the other player took still does
  const mine = rolling(9, { targets: { list: [{ ...hoop, taken: true, takenBy: 'me' }] } });
  run(mine, 0.3); mine.runner.use('magnet'); mine.runner.update(1 / 60);
  assert.equal(mine.body.boostAx, 0);
  const theirs = rolling(9, { targets: { list: [{ ...hoop, taken: true, takenBy: 'other' }] } });
  run(theirs, 0.3); theirs.runner.use('magnet'); theirs.runner.update(1 / 60);
  assert.ok(theirs.body.boostAx > 1);
  // a sky hoop: it lifts
  const sky = rolling(9, { targets: { list: [{ id: 's', x: 0, y: 6, z: -30, air: true, taken: false, takenBy: null }] } });
  run(sky, 0.3); sky.runner.use('hop'); run(sky, 0.5); sky.runner.use('magnet');
  let top = 0;
  run(sky, 3, () => { top = Math.max(top, sky.body.position.y); });
  assert.ok(top > 3.5, `rose to ${top.toFixed(1)} m`);
});

test('gold rush doubles what hits and hoops pay while it runs', () => {
  const spec = carSpec();
  const scoring = new Scoring({ tyreSpec: spec, site: { id: 'x', difficulty: 1 } });
  const g = rolling(8, { scoring });
  const before = scoring.onTarget({ id: 'a', name: 'Hoop', points: 200 });
  assert.equal(before.points, 200);
  assert.ok(g.runner.use('gold'));
  assert.equal(scoring.boostMult, 2);
  assert.equal(scoring.onTarget({ id: 'b', name: 'Hoop', points: 200 }).points, 400);
  run(g, 10.2);
  assert.equal(scoring.boostMult, 1);
  assert.equal(scoring.onTarget({ id: 'c', name: 'Hoop', points: 200 }).points, 200);
});

test('three boosts a run, no more; nothing for a sunk tyre; stop() switches everything off', () => {
  const r = rolling(6);
  run(r, 0.3);
  assert.equal(r.runner.left, MAX_PER_RUN);
  assert.ok(r.runner.use('shove')); run(r, 0.5);
  assert.ok(!r.runner.use('teleport'), 'unknown');
  assert.ok(r.runner.use('rocket')); run(r, 0.5);
  assert.ok(r.runner.use('feather')); run(r, 0.5);
  assert.equal(r.runner.left, 0);
  assert.ok(!r.runner.use('hop'), 'used up');
  r.runner.stop();
  assert.equal(r.body.boostAx, 0); assert.equal(r.body.gScale, 1);
  assert.deepEqual(r.runner.active(), []);
  const s = rolling(6);
  s.body.waterState = 'sunk';
  assert.ok(!s.runner.use('hop'));
  // every boost can be fired without upsetting the physics
  for (const b of BOOSTS) {
    const k = rolling(7, { targets: { list: [{ id: 'h', x: 4, y: 0.6, z: -30, air: false, taken: false, takenBy: null }] } });
    k.body.onEvent = (type, data) => k.runner.onBodyEvent(type, data);
    run(k, 0.4);
    assert.ok(k.runner.use(b.id), b.id);
    run(k, 6);
    assert.ok(k.body.position.y > -0.5 && k.body.position.y < 40, `${b.id}: height ${k.body.position.y.toFixed(1)}`);
    assert.ok(hspeed(k.body) < 60, `${b.id}: speed`);
  }
});

test('a stopped tyre can be shoved off again', () => {
  const r = rolling(1.5);
  let stopped = false;
  run(r, 20, () => { if (r.body.state === 'stopped') stopped = true; });
  assert.ok(stopped, 'it stopped');
  assert.ok(r.runner.use('shove'));
  assert.notEqual(r.body.state, 'stopped');
  const z0 = r.body.position.z, x0 = r.body.position.x;
  run(r, 1.5);
  assert.ok(Math.hypot(r.body.position.x - x0, r.body.position.z - z0) > 3, 'moving again');
});

test('two players: a fired boost is announced to the other phone during the run, and only then', async () => {
  const mk = () => ({ onOpen: null, onMessage: null, onClose: null, open: false, other: null,
    host() { return Promise.resolve({ port: 1, ips: ['10.0.0.1'] }); },
    join() { this.open = true; this.other.open = true; this.other.onOpen('peer'); this.onOpen('peer'); return Promise.resolve(); },
    send(m) { const o = this.other, copy = JSON.parse(JSON.stringify(m)); queueMicrotask(() => o.onMessage && o.open && o.onMessage(copy)); },
    close() { this.open = false; } });
  const ta = mk(), tb = mk(); ta.other = tb; tb.other = ta;
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const noTimers = { setInterval: () => 0, clearInterval: () => {} };
  const got = { host: [], join: [] };
  const host = new Session(ta, { onPeerBoost: (id) => got.host.push(id) }, noTimers);
  const join = new Session(tb, { onPeerBoost: (id) => got.join.push(id) }, noTimers);
  assert.ok(PROTOCOL >= 3);
  await host.host(1); await join.join('10.0.0.1', 1); await tick();
  host.setSite('trig'); host.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'alloy' }); join.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'alloy' });
  await tick();
  assert.equal(host.phase, 'aim');
  host.sendBoost('rocket');                       // not running yet: nothing is sent
  await tick();
  assert.deepEqual(got.join, []);
  host.throwNow(); join.throwNow(); await tick();
  assert.equal(host.phase, 'run'); assert.equal(join.phase, 'run');
  host.sendBoost('rocket'); join.sendBoost('hop');
  await tick();
  assert.deepEqual(got.join, ['rocket']); assert.deepEqual(got.host, ['hop']);
  // junk is dropped
  tb.send({ t: 'boost', pv: PROTOCOL, id: 42 }); tb.send({ t: 'boost', pv: PROTOCOL, id: 'x'.repeat(40) }); tb.send({ t: 'boost', pv: PROTOCOL });
  await tick();
  assert.deepEqual(got.host, ['hop']);
  // the run goes on to the results as before
  host.finish({ total: 900 }); join.finish({ total: 1200 }); await tick();
  assert.equal(host.phase, 'results'); assert.equal(join.phase, 'results');
});
