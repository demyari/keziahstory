// Two-player, taking turns: the faults an independent review found in the first version of the hill sync, each as
// a test that failed before its fix. Run: node --test tests/propsync-review.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { RampSet, launchRampDef } from '../js/world/ramps.js';
import { EventQueue, cleanEvent } from '../js/net/playout.js';
import { brokenOn, brokenCount } from '../js/net/propState.js';
import * as sync from '../js/net/propSync.js';
import { roll } from './lib/twohills.mjs';

const { ContactTap, cleanContacts, cleanOutcome, cleanAnimals, replayContacts, outcomeOf, steerAnimals, REC } = sync;

const terrain = new Terrain();
const A = new Props(terrain, 1), B = new Props(terrain, 1);
const newStats = () => ({ sent: 0, contacts: 0, refused: 0, skipped: 0, moved: 0, told: 0, clamped: 0 });
const centre = (c) => (c.type === 'cylinder' ? { x: c.x, y: (c.y0 + c.y1) / 2, z: c.z } : c.type === 'wire' ? { x: (c.ax + c.bx) / 2, y: (c.ay + c.by) / 2, z: (c.az + c.bz) / 2 } : { x: c.cx, y: c.cy, z: c.cz });

/** A hard shove on one thing on hill P, recorded as the tyre physics would report it (n substeps of 1 ms). */
function shove(P, c, tap, { F = 6000, n = 30, nx = 1, ny = 0, nz = 0, rs = 12, pen = 0.05, at = null } = {}) {
  const info = { force: F, impulse: F * 0.001, dt: 0.001, relSpeed: rs, penetration: pen, point: at || centre(c), normal: { x: nx, y: ny, z: nz }, tyreVelocity: { x: nx * rs, y: 0, z: nz * rs }, collider: c };
  for (let i = 0; i < n && !c.broken; i++) { c.onContact(info); if (tap) tap.add(c, info); }
}

/**
 * Hill A is the thrower's, hill B the watcher's, joined by the same queue and the same checks as in the game.
 * L.tyre is where the watcher's picture has the thrower's tyre (set it to where the shove is).
 */
function linked({ puppet = true, outcomes = true, contacts = true, fly = false, max, reset = true } = {}) {
  if (reset) { A.reset(); B.reset(); }
  const tap = new ContactTap(), q = new EventQueue(max), stats = newStats();
  const L = { clock: 0, tap, q, stats, kinds: {}, told: [], bEv: [], aEv: [], tyre: { x: 0, y: 0, z: 0, vx: 0, vz: 0 } };
  const send = (m) => q.push(JSON.parse(JSON.stringify(m)));
  L.flush = () => { const f = tap.take(); if (f && contacts) send({ e: 'c', k: L.clock, c: f }); };
  A.onEvent = (type, d) => {
    const key = type === 'stuff' ? 'stuff:' + d.what : type; L.kinds[key] = (L.kinds[key] || 0) + 1; L.aEv.push(d);
    const o = outcomeOf(type, d);
    if (o && outcomes) { L.flush(); send({ e: 'o', k: L.clock, ...o }); }
  };
  B.onEvent = (type, d) => { L.bEv.push(d); if (d.told) L.told.push(type === 'stuff' ? 'stuff:' + d.what : type); };
  B.puppet = puppet;
  L.step = (n = 1, dt = 1 / 60) => {
    for (let i = 0; i < n; i++) {
      L.clock += 17;
      A.update(dt); L.flush();
      if (fly) { const s = sync.planeFrac(A); if (s >= 0) send({ e: 'f', k: L.clock, s }); }
      q.play(L.clock, 400, (ev, late) => sync.hillEvent(B, ev, true, L.tyre, stats, late));
      B.update(dt);
    }
  };
  L.at = (c) => { const p = centre(c); L.tyre.x = p.x; L.tyre.y = p.y; L.tyre.z = p.z; };
  L.end = () => { B.puppet = false; A.onEvent = B.onEvent = null; A.tyre = B.tyre = null; };
  return L;
}

// ------------------------------------------------------------------------------------------------ the recorder
test('a touch too light to survive rounding is left out, instead of spoiling the whole message for the other phone', () => {
  const tap = new ContactTap();
  const wire = A.fences.wireColliders[0], post = A.fences.posts.find((p) => p.collider).collider;
  const light = { force: 0.3, impulse: 0.0003, dt: 0.001, relSpeed: 0.1, penetration: 0.0001, point: centre(wire), normal: { x: 1, y: 0, z: 0 }, tyreVelocity: { x: 0, y: 0, z: 0 } };
  tap.add(wire, light);
  assert.equal(tap.take(), null, 'a feather touch alone: nothing worth sending');
  tap.add(wire, light);
  tap.add(post, { ...light, force: 900, impulse: 0.9, point: centre(post) });
  const flat = tap.take();
  assert.equal(flat.length, REC, 'only the real push is sent');
  assert.ok(cleanContacts(JSON.parse(JSON.stringify(flat))), 'and the other phone accepts it');
});

// ------------------------------------------------------------------------------------------------ the queue
const contactMsg = (k) => ({ e: 'c', k, c: [1, 1, 5, 500, 0.01, 3, 10, 5, 10, 1, 0, 0, 0, 0, 0, 0] });
const outcomeMsg = (k, id = 5) => ({ e: 'o', k, ty: 'g', id, a: [] });
const bounce = (k) => ({ e: 'b', k, i: 0.5 });

test('a full queue never loses what must happen: a thud makes way for it, and with no thuds left the queue grows', () => {
  const q = new EventQueue(8);
  for (let i = 0; i < 8; i++) assert.ok(q.push(bounce(100 + i)));
  // the news that something broke is stamped later than everything waiting: it must still get in
  assert.ok(q.push(outcomeMsg(9000)), 'an outcome is kept although the queue is full and it is the furthest ahead');
  assert.equal(q.length, 8);
  assert.equal(q.q.filter((e) => e.e === 'b').length, 7, 'one thud made way');
  for (let i = 0; i < 7; i++) assert.ok(q.push(contactMsg(9001 + i)));
  assert.equal(q.q.filter((e) => e.e === 'b').length, 0, 'the thuds went first');
  // nothing left but things that must happen: more of them still get in
  for (let i = 0; i < 20; i++) assert.ok(q.push(outcomeMsg(9100 + i, 10 + i)), 'outcome ' + i);
  assert.equal(q.length, 28);
  // and a thud does not push any of them out, however early it is stamped
  assert.equal(q.push(bounce(1)), false);
  assert.equal(q.q.filter((e) => e.e === 'o').length, 21);
  assert.equal(q.q.filter((e) => e.e === 'c').length, 7);
  const played = [];
  q.play(99999, 400, (ev) => played.push(ev.e));
  assert.equal(played.length, 28, 'and every one of them is played');
});

test('the queue has a hard limit all the same: past it, the event furthest in the future makes way and is counted', () => {
  const q = new EventQueue(4, 8);
  for (let i = 0; i < 8; i++) assert.ok(q.push(outcomeMsg(100 + i, 1 + i)));
  assert.equal(q.push(outcomeMsg(4e9, 99)), false, 'stamped years ahead: refused');
  assert.ok(q.push(outcomeMsg(50, 98)), 'an earlier one takes the place of the latest');
  assert.equal(q.length, 8);
  assert.equal(q.stats.lost, 2);
  assert.ok(!q.q.some((e) => e.k === 107));
});

test('a roll through a queue far too small for it still leaves the two hills the same', () => {
  const site = terrain.launchSites.find((s) => s.id === 'homestead');
  terrain.setRamps(new RampSet(terrain, [launchRampDef(site, 0)]));
  try {
    const r = roll({ terrain, site, A, B, tyre: 'earthmover', rim: 'tractorSteel', deal: 33, aimYaw: 0.25, delay: 12, queueMax: 3 });
    assert.ok(brokenCount(r.a) > 3, 'the roll broke things: ' + JSON.stringify(r.a));
    assert.deepEqual(r.b, r.a);
    assert.equal(r.queue.lost, 0);
  } finally { terrain.setRamps(null); }
});

// ------------------------------------------------------------------------------------------------ jack-knife
test('a rig jack-knifes the same way on both phones, and the way is not left to Math.random', () => {
  const jack = A.stuff.list.find((o) => !o.off && o.collider && o.T.jack && o.T.jack.main);
  const real = Math.random, rngA = A.stuff.rng, rngB = B.stuff.rng;
  try {
    for (const want of [1, -1]) {
      // each phone's own dice would say the opposite of the other's
      A.stuff.rng = Object.assign(Object.create(rngA), { chance: () => want === 1 });
      B.stuff.rng = Object.assign(Object.create(rngB), { chance: () => want !== 1 });
      Math.random = () => (want === 1 ? 0.9 : 0.1);
      const L = linked();
      L.at(jack.collider);
      shove(A, jack.collider, L.tap, { F: 200000, n: 60 });
      L.step(20);
      L.end();
      const a = brokenOn(A), b = brokenOn(B);
      assert.ok(a.jack.length >= 1, 'it jack-knifed');
      assert.ok(a.jack.every((id) => Math.sign(id) === want), `the thrower's own seeded dice chose the way (${want}): ${a.jack}`);
      assert.deepEqual(b.jack, a.jack, 'and the watcher was told which way');
    }
  } finally { Math.random = real; A.stuff.rng = rngA; B.stuff.rng = rngB; }
});

// ------------------------------------------------------------------------------------------------ plane and balloon
test('the top-dressing plane: watching, it is not shot down until the thrower\'s phone says so, and then it comes down in the same place', () => {
  const pa = A.extras.plane, pb = B.extras.plane;
  assert.ok(pa && pb, 'this hill has a plane');
  for (const mode of ['both', 'outcomes only', 'contacts only']) {
    const L = linked({ outcomes: mode !== 'contacts only', contacts: mode !== 'outcomes only' });
    pb.s = (pa.s + 700) % pb.len;          // (each phone's plane flies on its own clock: here they are 700 m apart)
    L.step(2);
    L.at(pa.collider);
    const sHit = pa.s;
    shove(A, pa.collider, L.tap, { F: 30000, n: 30 });
    L.step(3);
    assert.equal(pa.state, 'down', mode);
    if (mode === 'contacts only') {
      assert.equal(pb.state, 'fly', 'the pushes alone do not bring it down on the watching phone');
      assert.ok(L.stats.contacts > 0, 'though it felt them');
      let d = Math.abs(pb.s - sHit); d = Math.min(d, pb.len - d);
      assert.ok(d < 6 && L.stats.moved >= 1, `and it was hit where the thrower's phone has it: this phone's plane is put there (${d.toFixed(1)} m along the loop)`);
      assert.deepEqual(brokenOn(B).extras, []);
    } else {
      assert.equal(pb.state, 'down', mode + ': told, it comes down');
      assert.ok(Math.hypot(pa.x - pb.x, pa.y - pb.y, pa.z - pb.z) < 3, `${mode}: in the same place (${Math.hypot(pa.x - pb.x, pa.z - pb.z).toFixed(1)} m apart)`);
      assert.ok(Math.hypot(pa.vx - pb.vx, pa.vz - pb.vz) < 0.5, `${mode}: knocked the same way (${(pa.vx - pb.vx).toFixed(2)}, ${(pa.vz - pb.vz).toFixed(2)} m/s apart)`);
      assert.deepEqual(brokenOn(B).extras, brokenOn(A).extras);
      assert.deepEqual(brokenOn(A).extras, ['plane']);
      assert.ok(L.told.includes('planeDown'), 'and nobody on the watching phone scores for it');
    }
    assert.equal(L.stats.refused, 0, mode);
    L.end();
  }
});

test('the plane is in the same part of the sky on both phones while a turn is watched', () => {
  const pa = A.extras.plane, pb = B.extras.plane;
  const L = linked({ fly: true });
  pb.s = (pa.s + 700) % pb.len;
  L.step(30);
  let d = Math.abs(pa.s - pb.s); d = Math.min(d, pa.len - d);
  assert.ok(d < 1.5, `the watcher's plane is where the thrower's is (${d.toFixed(2)} m along the loop)`);
  L.end();
  assert.equal(cleanEvent({ e: 'f', k: 10, s: 1.5 }), null);
  assert.equal(cleanEvent({ e: 'f', k: 10, s: -0.1 }), null);
  assert.equal(cleanEvent({ e: 'f', k: 10, s: 'x' }), null);
  assert.deepEqual(cleanEvent({ e: 'f', k: 10, s: 0.25, extra: 1 }), { e: 'f', k: 10, s: 0.25 });
});

test('the hot-air balloon: popped or cut loose on the watcher\'s hill only when told, and the same way', () => {
  const ba = A.extras.balloon, bb = B.extras.balloon;
  assert.ok(ba && bb, 'this hill has a balloon');
  for (const [what, part, n] of [['pop', 'envelope', { x: 1, y: 0, z: 0 }], ['loose', 'basket', { x: 0, y: 0, z: 1 }]]) {
    for (const outcomes of [true, false]) {
      const L = linked({ outcomes });
      L.at(ba[part]);
      shove(A, ba[part], L.tap, { F: 3000, n: 30, nx: n.x, nz: n.z });
      L.step(3);
      assert.equal(ba.state, what);
      if (outcomes) {
        assert.equal(bb.state, what, 'told: the same on the watcher\'s hill');
        assert.deepEqual([bb.ox, bb.oz], [ba.ox, ba.oz], 'and it drifts off the same way');
        assert.deepEqual(brokenOn(B).extras, ['balloon:' + what]);
        assert.ok(bb.envelope.broken && bb.basket.broken);
      } else {
        assert.equal(bb.state, 'tied', 'not told: it stays tied down');
        assert.ok(L.stats.contacts > 0);
      }
      assert.equal(L.stats.refused, 0);
      L.end();
    }
  }
});

// ------------------------------------------------------------------------------------------------ fire
/** A thing that burns with at least two more in reach of its flames. */
function tinder(P) {
  const F = P.fire;
  return F.items.find((it) => !it.gone && F.items.filter((o) => o !== it && !o.gone && Math.hypot(o.x - it.x, o.z - it.z) < it.r + o.r + 1.6).length >= 2);
}

test('fire: watching, nothing catches by itself, and what the thrower\'s fire reaches burns here too', () => {
  const it = tinder(A), n = A.fire.items.indexOf(it), itB = B.fire.items[n];
  assert.ok(it && itB && itB.x === it.x && itB.z === it.z, 'the same thing on both hills');
  // a burning tyre parked on it, on a watching phone that is told nothing
  B.reset(); B.puppet = true;
  B.tyre = { x: itB.x, y: itB.y + 0.4, z: itB.z, r: 0.5, vx: 0, vz: 0, speed: 0, onFire: true };
  for (let i = 0; i < 10; i++) B.update(1 / 60);
  assert.equal(itB.lit, false, 'watching: it waits to be told');
  B.puppet = false;
  for (let i = 0; i < 3; i++) B.update(1 / 60);
  assert.equal(itB.lit, true, 'deciding for itself, the same tyre lights it (so the line above is the rule at work)');
  B.tyre = null;

  const L = linked();
  assert.ok(A.fire.ignite(it, true));
  L.step(60 * 14);
  const a = brokenOn(A), b = brokenOn(B);
  assert.ok(a.burnt.length >= 3, 'it spread on the thrower\'s hill: ' + a.burnt);
  assert.deepEqual(b.burnt, a.burnt, 'and to the same things on the watcher\'s');
  assert.deepEqual(b.charred, a.charred);
  assert.deepEqual(b, a);
  assert.ok(L.told.filter((t) => t === 'burn').length >= 3, 'each one was told');
  assert.equal(L.stats.refused, 0);
  L.end();
});

test('fire: stuff left as a charred heap is charred on both hills', () => {
  const o = A.stuff.list.find((q) => !q.off && q.fl && q.collider && q.T.burnDown !== false);
  assert.ok(o, 'this hill has stuff that burns down');
  const L = linked();
  assert.ok(A.fire.ignite(o.fl, true));
  L.step(Math.ceil((o.fl.secs + 1) * 60));
  const a = brokenOn(A), b = brokenOn(B);
  assert.ok(a.charred.includes(o.id), 'charred on the thrower\'s hill');
  assert.deepEqual(b.charred, a.charred);
  assert.deepEqual(b, a);
  L.end();
});

test('fire: an animal alight on the thrower\'s hill is alight on the watcher\'s, and one roasted there is roasted here', () => {
  const pick = (P, i) => P.animals.list[i];
  const ia = A.animals.list.findIndex((a) => a.S.burns && !a.hidden && !a.night && !a.dead);
  const ir = A.animals.list.findIndex((a, i) => i !== ia && !a.hidden && !a.night && !a.dead);
  const L = linked();
  assert.ok(A.animals._light(pick(A, ia), true));
  A.animals._roast(pick(A, ir));
  L.step(3);
  assert.ok(pick(B, ia).fireT > 0, 'alight on the watcher\'s hill');
  assert.equal(pick(B, ir).roast, true, 'roasted on the watcher\'s hill');
  assert.ok(L.told.includes('animalFire') && L.told.includes('roast'));
  L.step(60 * 9);
  const a = brokenOn(A), b = brokenOn(B);
  assert.ok(a.roast.includes(ia) && a.roast.includes(ir));
  assert.deepEqual(b.roast, a.roast);
  assert.deepEqual(b.burnt, a.burnt, 'and whatever it ran into');
  L.end();
  // a burning tyre against an animal: on a phone playing by itself it is lit or roasted; on a watching phone that
  // is told nothing, neither
  for (const watching of [false, true]) {
    B.reset(); B.puppet = watching;
    const s = pick(B, ia);
    B.tyre = { x: s.x, y: s.cy, z: s.z, r: 0.5, vx: 3, vz: 0, speed: 3, onFire: true };
    shove(B, s.collider, null, { F: 6000, n: 30, rs: 3 });        // (enough to count as a hit: 180 N s)
    for (let i = 0; i < 5; i++) B.update(1 / 60);
    if (watching) assert.ok(!(s.fireT > 0) && !s.roast, 'watching: it waits to be told');
    else assert.ok(s.fireT > 0 || s.roast, 'by itself, the same shove from a burning tyre sets it alight');
    B.puppet = false; B.tyre = null;
  }
  // an animal standing in burning grass: the same
  for (const watching of [false, true]) {
    B.reset(); B.puppet = watching;
    const s = pick(B, ia), had = B.hot;
    B.hot = [{ x: s.x, z: s.z, t: 30 }];
    for (let i = 0; i < 30 && !(s.fireT > 0); i++) { B.hot[0].x = s.x; B.hot[0].z = s.z; B.update(1 / 60); }
    if (watching) assert.ok(!(s.fireT > 0), 'watching: an animal in burning grass is not alight until the other phone says so');
    else assert.ok(s.fireT > 0, 'by itself, an animal in burning grass catches');
    B.puppet = false; B.hot = had;
  }
  B.reset();
});

test('fire: the next thrower does not score for the fire the last thrower left burning', () => {
  const it = tinder(A);
  const awards = (evs) => evs.filter((d) => (d.type === 'burn' || d.type === 'roast' || d.type === 'animalFire') && d.award);
  const fires = (evs) => evs.filter((d) => d.type === 'burn' || d.type === 'roast' || d.type === 'animalFire');
  const L = linked();
  assert.ok(A.fire.ignite(it, true));
  const sheep = A.animals.list.findIndex((a) => a.S.burns && !a.hidden && !a.night && !a.dead);
  assert.ok(A.animals._light(A.animals.list[sheep], true));
  L.step(30);                              // half a second: it has not spread yet
  assert.ok(B.fire.burning.length >= 1 && B.animals.list[sheep].fireT > 0);
  // the turns change: the watcher's own tyre goes, and from here its phone decides for itself
  A.onEvent = null;
  B.puppet = false; B.disownFires();
  L.bEv.length = 0;
  for (let i = 0; i < 60 * 12; i++) B.update(1 / 60);
  assert.ok(fires(L.bEv).length >= 2, 'the fire went on spreading on that phone: ' + fires(L.bEv).map((d) => d.type));
  assert.deepEqual(awards(L.bEv).map((d) => d.type + ' ' + d.award.pts), [], 'and nothing it did scored');
  // a fire the new thrower's own tyre starts does score, and so does what it spreads to
  const mine = B.fire.items.find((o) => !o.lit && !o.burnt && !o.gone && B.fire.items.some((p) => p !== o && !p.lit && !p.burnt && !p.gone && Math.hypot(p.x - o.x, p.z - o.z) < o.r + p.r + 1.6));
  L.bEv.length = 0;
  assert.ok(B.fire.ignite(mine, true));
  for (let i = 0; i < 60 * 3; i++) B.update(1 / 60);
  assert.ok(awards(L.bEv).length >= 2, 'their own fire and its spread score: ' + awards(L.bEv).map((d) => d.award.key));
  // ... until the turn passes on again: what is burning then is disowned, however it was lit
  const again = B.fire.items.find((o) => !o.lit && !o.burnt && !o.gone && B.fire.items.some((p) => p !== o && !p.lit && !p.burnt && !p.gone && Math.hypot(p.x - o.x, p.z - o.z) < o.r + p.r + 1.6));
  const cow = B.animals.list.find((a) => a.S.burns && !a.hidden && !a.night && !a.dead && !a.roast && !(a.fireT > 0));
  assert.ok(B.fire.ignite(again, true) && B.animals._light(cow, true));
  B.update(1 / 60);                        // (the news of those two goes out: they were this player's, and scored)
  B.disownFires();
  L.bEv.length = 0;
  for (let i = 0; i < 60 * 9; i++) B.update(1 / 60);
  assert.ok(fires(L.bEv).some((d) => d.type === 'burn') && fires(L.bEv).some((d) => d.type === 'roast'), 'it spread, and the animal was cooked');
  assert.deepEqual(awards(L.bEv).map((d) => d.type), []);
  L.end();
});

test('fire: what the other phone says is alight is alight here, past this phone\'s own limit on how much may burn at once', () => {
  B.reset(); B.puppet = true;
  const stats = newStats();
  const items = B.fire.items.filter((it) => !it.gone).slice(0, 44);
  for (const it of items) sync.applyOutcome(B, cleanOutcome({ ty: 'f', id: it.n }), stats);
  assert.equal(items.filter((it) => it.lit).length, 44);
  const stock = B.animals.list.filter((a) => a.S.burns && !a.dead).slice(0, 20);
  for (const a of stock) sync.applyOutcome(B, cleanOutcome({ ty: 'b', id: a.collider.id }), stats);
  assert.equal(stock.filter((a) => a.fireT > 0).length, 20);
  assert.equal(stats.told, 64); assert.equal(stats.refused, 0);
  // an id this hill has no such thing for
  assert.equal(sync.applyOutcome(B, cleanOutcome({ ty: 'f', id: B.fire.items.length + 5 }), stats), false);
  assert.equal(sync.applyOutcome(B, cleanOutcome({ ty: 'b', id: B.fences.posts.find((p) => p.collider).collider.id }), stats), false);
  assert.equal(sync.applyOutcome(B, cleanOutcome({ ty: 'e', id: B.fences.posts.find((p) => p.collider).collider.id, w: 'pop' }), stats), false);
  assert.equal(stats.refused, 3);
  B.puppet = false; B.reset();
});

// ------------------------------------------------------------------------------------------------ hostile messages
const rec = (id, o = {}) => { const r = [id, 30, 180, 6000, 0.05, 12, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]; for (const k in o) r[+k] = o[k]; return r; };

test('positions from the network are held to the hill, not to a hundred kilometres', () => {
  assert.ok(terrain.size / 2 < sync.HILL && sync.HILL < terrain.size, 'the limit is a little past the edge of the land');
  const ok = rec(1, { 6: 10, 7: 5, 8: 10 });
  assert.ok(cleanContacts(ok));
  for (const [k, v] of [[6, 5000], [8, -5000], [7, 5000], [13, 5000], [14, -5000]]) assert.equal(cleanContacts(rec(1, { 6: 10, 7: 5, 8: 10, [k]: v })), null, `field ${k} = ${v}`);
  assert.ok(cleanAnimals([1, 10, 10, 0]));
  assert.equal(cleanAnimals([1, 5000, 10, 0]), null);
  assert.equal(cleanAnimals([1, 10, -5000, 0]), null);
});

test('a contact far from where the watched tyre is cannot move anything: an animal or a bale stays where it was', () => {
  B.reset(); B.puppet = true;
  const sheep = B.animals.list.find((a) => !a.hidden && !a.night && !a.dead), bale = B.stuff.list.find((o) => !o.off && o.collider && Number.isFinite(o.T.mass) && o.state === 'rest');
  for (const [name, thing, c] of [['animal', sheep, sheep.collider], ['bale', bale, bale.collider]]) {
    const x0 = thing.x, z0 = thing.z, stats = newStats();
    // the message says the thing is 600 m away and was hit there; the tyre this phone is watching is beside the thing
    const flat = cleanContacts(rec(c.id, { 6: x0 + 600, 7: 5, 8: z0 + 600, 13: x0 + 600, 14: z0 + 600, 15: 2 }));
    assert.ok(flat, 'the numbers are each in range');
    replayContacts(B, flat, { x: x0, z: z0, vx: 0, vz: 0 }, stats);
    assert.deepEqual([thing.x, thing.z], [x0, z0], name + ': not moved');
    assert.deepEqual([stats.refused, stats.moved, stats.contacts], [1, 0, 0], name);
    // with no picture of their tyre at all there is nothing to check a contact against: refused
    const near = cleanContacts(rec(c.id, { 6: x0, 7: 5, 8: z0, 13: x0, 14: z0, 15: 2 }));
    replayContacts(B, near, null, stats);
    assert.equal(stats.refused, 2, name);
    // beside the watched tyre it is felt
    replayContacts(B, near, { x: x0 + 1, z: z0, vx: 0, vz: 0 }, stats);
    assert.equal(stats.contacts, 1, name);
    // (one that is played late: see the test of the trail, further down)
    const s2 = newStats(), far = cleanContacts(rec(c.id, { 6: x0, 7: 5, 8: z0, 13: x0, 14: z0, 15: 2 }));
    replayContacts(B, far, { x: x0 + 600, z: z0, vx: 0, vz: 0 }, s2, 1e9);
    assert.equal(s2.refused, 1, name + ': no lateness excuses 600 m');
  }
  // the animals near the tyre are led about; one said to be across the hill is not
  const st = newStats(), a = sheep;
  steerAnimals(B, cleanAnimals([a.collider.id, a.x + 500, a.z, 0]), st, { x: a.x, z: a.z });
  assert.equal(st.refused, 1);
  assert.ok(!(a.netT > 0), 'it was not sent walking');
  steerAnimals(B, cleanAnimals([a.collider.id, a.x + 5, a.z, 0]), st, { x: a.x, z: a.z });
  assert.ok(a.netT > 0);
  B.puppet = false;
});

test('the largest push a message may claim does not fling a light thing off the hill', () => {
  B.reset(); B.puppet = true;
  const bale = B.stuff.list.find((o) => !o.off && o.collider && Number.isFinite(o.T.mass) && o.T.mass < 60 && o.state === 'rest' && !o.T.rocket);
  const sheep = B.animals.list.find((a) => !a.hidden && !a.night && !a.dead);
  for (const [name, thing, c] of [['light thing', bale, bale.collider], ['animal', sheep, sheep.collider]]) {
    const x0 = thing.x, z0 = thing.z, stats = newStats();
    const flat = cleanContacts(rec(c.id, { 1: 1000, 2: 1e6, 3: 1e8, 5: 500, 6: x0, 7: thing.y ?? thing.cy ?? 5, 8: z0, 13: x0, 14: z0, 15: 2 }));
    assert.ok(flat);
    replayContacts(B, flat, { x: x0, z: z0, vx: 400, vz: 0 }, stats);
    let far = 0;
    for (let i = 0; i < 120; i++) { B.update(1 / 60); far = Math.max(far, Math.hypot(thing.x - x0, thing.z - z0)); assert.ok(Number.isFinite(thing.x) && Number.isFinite(thing.z), name); }
    assert.ok(far < 120, `${name}: ${far.toFixed(0)} m in two seconds`);
  }
  B.puppet = false;
});

// ------------------------------------------------------------------------------------------------ rounds and turns
test('contacts are felt only while their tyre is away; what broke is acted on whenever it arrives', () => {
  B.reset(); B.puppet = false;
  const wire = B.fences.wireColliders.find((c) => !c.broken), p = centre(wire), stats = newStats();
  const flat = cleanContacts(rec(wire.id, { 2: 300, 3: 60000, 4: 0.4, 6: p.x, 7: p.y, 8: p.z }));
  const tyre = { x: p.x, z: p.z, vx: 0, vz: 0 };
  // their turn is over (or they are still aiming): a contact that turns up now is from before, and is left alone
  assert.equal(sync.hillEvent(B, { e: 'c', k: 1, c: flat }, false, tyre, stats, 0), true);
  assert.equal(stats.contacts, 0);
  assert.equal(brokenCount(brokenOn(B)), 0, 'this phone is deciding for itself now: a replayed push would have broken the wire');
  assert.equal(sync.hillEvent(B, { e: 'n', k: 1, a: [B.animals.list[0].collider.id, p.x, p.z, 0] }, false, tyre, stats, 0), true);
  assert.ok(!(B.animals.list[0].netT > 0));
  // what broke is news whenever it comes
  assert.equal(sync.hillEvent(B, cleanEvent({ e: 'o', k: 1, ty: 'w', id: wire.id, a: [0.5] }), false, tyre, stats, 0), true);
  assert.equal(brokenOn(B).wires.length, 1);
  assert.equal(sync.hillEvent(B, { e: 'b', k: 1, i: 0.5 }, true, tyre, stats, 0), false, 'a thud is not the hill\'s business');
});

// ------------------------------------------------------------------------------------------------ directions
test('a thing pushed over exactly along an axis falls that way on the watcher\'s hill too', () => {
  B.reset();
  const top = B.stuff.list.find((o) => !o.off && o.T.topple && !o.fell);
  assert.equal(B.stuff.force(top, 'topple', 0, 1), true);
  assert.deepEqual([top.fall.dx, top.fall.dz], [0, 1]);
  const post = B.fences.posts.find((p) => !p.strainer && !p.open && p.collider && !p.collider.broken);
  post.pkx = 0.7; post.pkz = 0.7;       // (whatever this phone last felt on it)
  assert.equal(B.fences.forceSnap(post.collider, 0, -1), true);
  assert.deepEqual([post.sx, post.sz], [0, -1]);
  const tree = B.trees.trees.find((t) => t.fellJ && t.collider && !t.collider.broken);
  assert.equal(B.trees.forceFell(tree.collider, 0, 1), true);
  assert.deepEqual([tree.dx, tree.dz], [0, 1]);
  B.reset();
});

test('outcomes from the network: directions are made unit length, a missing one stays missing, a wire\'s break point is held to the wire', () => {
  const dir = cleanOutcome({ ty: 'p', id: 3, a: [0.6, 0.6] });
  assert.ok(Math.abs(Math.hypot(dir.a[0], dir.a[1]) - 1) < 1e-9);
  assert.deepEqual(cleanOutcome({ ty: 't', id: 3, a: [] }).a.slice(0, 2), [0, 0]);
  assert.deepEqual(cleanOutcome({ ty: 't', id: 3, a: [0, 0] }).a.slice(0, 2), [0, 0]);
  assert.equal(cleanOutcome({ ty: 'w', id: 3, a: [-0.5] }).a[0], 0);
  assert.equal(cleanOutcome({ ty: 'w', id: 3, a: [0.25] }).a[0], 0.25);
  // the new kinds
  assert.ok(cleanOutcome({ ty: 'e', id: 3, w: 'plane', a: [0.5, 0.3, -0.2] }));
  assert.equal(cleanOutcome({ ty: 'e', id: 3, w: 'plane', a: [1.5, 0, 0] }), null);
  assert.equal(cleanOutcome({ ty: 'e', id: 3, w: 'zeppelin', a: [] }), null);
  assert.ok(cleanOutcome({ ty: 'e', id: 3, w: 'loose', a: [0.3, -0.2] }));
  assert.ok(cleanOutcome({ ty: 'f', id: 3 }) && cleanOutcome({ ty: 'b', id: 3 }) && cleanOutcome({ ty: 'r', id: 3 }));
  assert.equal(cleanOutcome({ ty: 's', id: 3, w: 'jack', a: [-1] }).a[0], -1);
  assert.equal(cleanOutcome({ ty: 'fb', id: 3 }), null);
  assert.equal(cleanOutcome({ ty: 'f', id: 0 }), null);
});

// ------------------------------------------------------------------ after the second independent review
const boomers = (P) => P.stuff.list.filter((o) => o.T.boom && !o.off && !o.gone && o.collider);
const told = (P, o, w = 'boom') => sync.applyOutcome(P, cleanEvent({ e: 'o', k: 1, ...cleanOutcome({ ty: 's', id: o.id, w, a: [0, 0, 0] }) }), newStats());
const noRandom = (fn) => { const was = Math.random; Math.random = () => { throw new Error('Math.random was used'); }; try { return fn(); } finally { Math.random = was; } };

test('an explosion this phone is told about lights nothing by itself: only what the thrower\'s phone says caught', () => {
  A.reset(); B.reset();
  // something that goes bang with something that burns inside its blast, the same thing on both hills
  const pick = (P) => boomers(P).find((o) => P.fire.items.some((it) => !it.gone && !it.lit && Math.hypot(it.x - o.x, it.z - o.z) < (o.T.boom.r || 5) - 0.5));
  const oa = pick(A);
  assert.ok(oa, 'this hill has a drum or bottle beside something that burns');
  const ob = B.stuff.list[oa.id - 1];
  // playing alone, the blast lights it
  A.stuff._boom(oa);
  assert.ok(A.fire.burning.length >= 1, 'alone: the blast sets fire to what is beside it');
  // told (watching, and also when the news comes after the watching is over), it does not
  for (const watching of [true, false]) {
    B.reset(); B.puppet = watching;
    assert.equal(told(B, ob), true);
    assert.equal(ob.gone, true);
    assert.equal(B.fire.burning.length, 0, `${watching ? 'watching' : 'after watching'}: it waits to be told what caught`);
    B.puppet = false;
  }
  A.reset(); B.reset();
});

test('a chain of explosions the last thrower set off scores nothing for the next thrower; one they set off themselves does', () => {
  const chain = (P) => boomers(P).find((o) => boomers(P).some((q) => q !== o && Math.hypot(q.x - o.x, q.z - o.z) < (o.T.boom.r || 5) * 0.85));
  const booms = (evs) => evs.filter((d) => d.type === 'stuff' && d.what === 'boom');
  for (const whose of ['theirs', 'theirs, heard after letting go', 'mine']) {
    B.reset();
    const o = chain(B), ev = [];
    assert.ok(o, 'this hill has two things that go bang within reach of each other');
    B.onEvent = (type, d) => ev.push({ type, ...d });
    if (whose === 'theirs') {
      B.puppet = true;
      told(B, o);                              // the other phone: this one blew (its neighbours are now on a fuse)
      B.puppet = false; B.disownFires();       // ... and now it is this phone's throw
    } else if (whose !== 'mine') { B.puppet = false; told(B, o); }   // (the news of the blast came just after they let go)
    else B.stuff._boom(o);
    ev.length = 0;
    for (let i = 0; i < 60 * 4; i++) B.update(1 / 60);
    // (the first blast's own news is still in the list, marked as told; what follows it is decided on this phone)
    assert.ok(booms(ev).filter((d) => !d.told).length >= 1, whose + ': the neighbours went up, by this phone\'s own clock');
    assert.ok(ev.some((d) => d.type === 'stuff' && d.what === 'knock'), whose + ': and things were thrown about');
    const paid = ev.filter((d) => d.award).map((d) => d.type + ':' + (d.what || '') + ' ' + d.award.pts);
    if (whose !== 'mine') assert.deepEqual(paid, [], whose + ': none of it is this player\'s doing');
    else assert.ok(booms(ev).some((d) => d.award), 'their own chain scores');
    B.onEvent = null;
  }
  B.reset();
});

test('a plane the last thrower shot down scores nothing for the next thrower when it lands and sets the grass alight', () => {
  for (const whose of ['theirs', 'theirs, heard after letting go', 'mine']) {
    B.reset();
    const pl = B.extras.plane, it = B.fire.items.find((o) => !o.gone), ev = [];
    B.onEvent = (type, d) => ev.push({ type, ...d });
    if (whose !== 'mine') {
      B.puppet = whose === 'theirs';
      sync.applyOutcome(B, cleanEvent({ e: 'o', k: 1, ...cleanOutcome({ ty: 'e', id: pl.collider.id, w: 'plane', a: [0.25, 1, 0] }) }), newStats());
      if (whose === 'theirs') { B.puppet = false; B.disownFires(); }
    } else B.extras._planeDown(pl, 1, 0);
    assert.equal(pl.state, 'down');
    // (put it just above something that burns, so that the crash is known to light something)
    pl.x = it.x; pl.z = it.z; pl.y = terrain.heightAt(it.x, it.z) + 1.5; pl.vx = pl.vz = 0; pl.vy = -5;
    ev.length = 0;
    for (let i = 0; i < 30 && pl.state === 'down'; i++) B.update(1 / 60);
    const burns = ev.filter((d) => d.type === 'burn');
    assert.ok(burns.length >= 1, whose + ': the wreck set something alight');
    if (whose !== 'mine') assert.deepEqual(burns.filter((d) => d.award).length, 0, whose + ': not this player\'s plane, not this player\'s fire');
    else assert.ok(burns.some((d) => d.award), 'their own plane\'s fire scores');
    B.onEvent = null;
  }
  B.reset();
});

test('a contact cannot fetch a thing from across the hill: the thing has to be near where the message says it is', () => {
  B.reset(); B.puppet = true;
  const sheep = B.animals.list.find((a) => !a.hidden && !a.night && !a.dead), bale = B.stuff.list.find((o) => !o.off && o.collider && Number.isFinite(o.T.mass) && o.state === 'rest');
  for (const [name, thing, c] of [['animal', sheep, sheep.collider], ['bale', bale, bale.collider]]) {
    const x0 = thing.x, z0 = thing.z, stats = newStats();
    // the watched tyre is 600 m from the thing; the message says the thing is beside the tyre and was hit there
    const tx = x0 + 600 * Math.sign(-x0 || 1), tz = z0;
    const flat = cleanContacts(rec(c.id, { 6: tx, 7: 5, 8: tz, 13: tx, 14: tz, 15: 2 }));
    assert.ok(flat, 'the numbers are each in range');
    replayContacts(B, flat, { x: tx, z: tz, vx: 0, vz: 0 }, stats);
    assert.deepEqual([thing.x, thing.z], [x0, z0], name + ': not fetched');
    assert.deepEqual([stats.refused, stats.moved, stats.contacts], [1, 0, 0], name);
    // a few metres out (the two phones never agree to the centimetre) is put right, as before
    const near = cleanContacts(rec(c.id, { 6: x0 + 3, 7: 5, 8: z0, 13: x0 + 3, 14: z0, 15: 2 }));
    replayContacts(B, near, { x: x0 + 3, z: z0, vx: 0, vz: 0 }, stats);
    assert.deepEqual([stats.moved, stats.contacts], [1, 1], name);
  }
  B.puppet = false; B.reset();
});

test('a late contact is checked against where the watched tyre really was, not against a distance the sender can stretch', () => {
  B.reset(); B.puppet = true;
  const wire = B.fences.wireColliders.find((c) => !c.broken), p = centre(wire);
  const flat = cleanContacts(rec(wire.id, { 2: 1, 3: 200, 4: 0.01, 6: p.x, 7: p.y, 8: p.z }));
  // the watched tyre passed the wire a second ago and is now 30 m on (drawn 60 times a second)
  const trail = new sync.Trail();
  for (let i = 0; i <= 60; i++) trail.push(p.x + i * 0.5, p.z, 10000 + i * 1000 / 60);
  const now = { x: p.x + 30, z: p.z, vx: 30, vz: 0, k: 11000, trail };
  let st = newStats();
  replayContacts(B, flat, now, st, 0);
  assert.equal(st.refused, 1, 'said to be happening now, 30 m from the tyre: refused');
  st = newStats(); replayContacts(B, flat, now, st, 1000);
  assert.equal(st.contacts, 1, 'a second late: the tyre was there a second ago');
  st = newStats(); replayContacts(B, flat, now, st, 150);
  assert.equal(st.refused, 1, '0.15 s late: 0.15 s ago the tyre was already 25 m past the wire, and that is where it is checked');
  // a tyre that was never near the wire: no lateness the sender claims makes up for it
  const other = new sync.Trail();
  for (let i = 0; i <= 60; i++) other.push(p.x + 250 + i * 0.5, p.z, 10000 + i * 1000 / 60);
  const far = { x: p.x + 280, z: p.z, vx: 30, vz: 0, k: 11000, trail: other };
  for (const late of [500, 2000, 1e9]) { st = newStats(); replayContacts(B, flat, far, st, late); assert.equal(st.refused, 1, `250 m off, "late" by ${late} ms`); }
  // the lateness claimed is the time looked at, not a licence for anywhere the tyre has been since: here the tyre
  // passed the wire a tenth of a second ago, and the message says the touch was a second ago (it was 27 m short then)
  const since = new sync.Trail();
  for (let i = 0; i <= 60; i++) since.push(p.x - 27 + i * 0.5, p.z, 10000 + i * 1000 / 60);
  st = newStats(); replayContacts(B, flat, { x: p.x + 3, z: p.z, vx: 30, vz: 0, k: 11000, trail: since }, st, 1000);
  assert.equal(st.refused, 1, 'a second ago it was not there yet');
  // nothing is felt more than 2 s late, even though the trail still holds the place
  const long = new sync.Trail();
  for (let i = 0; i <= 180; i++) long.push(p.x + i * 0.5, p.z, 10000 + i * 1000 / 60);
  assert.equal(long.near(p.x, p.z, 20, 10120, 240), true, '(the trail does still hold where it was 3 s ago)');
  st = newStats(); replayContacts(B, flat, { x: p.x + 90, z: p.z, vx: 30, vz: 0, k: 13000, trail: long }, st, 3000);
  assert.equal(st.refused, 1, '3 s late');
  st = newStats(); replayContacts(B, flat, { x: p.x + 90, z: p.z, vx: 30, vz: 0, k: 13000, trail: long }, st, 3000 - 1000);
  assert.equal(st.refused, 1, '2 s late: 2 s ago it was 30 m past the wire');
  const two = new sync.Trail();
  for (let i = 0; i <= 120; i++) two.push(p.x + i * 0.5, p.z, 10000 + i * 1000 / 60);
  st = newStats(); replayContacts(B, flat, { x: p.x + 60, z: p.z, vx: 30, vz: 0, k: 12000, trail: two }, st, 2000);
  assert.equal(st.contacts, 1, 'exactly 2 s late, and it was there 2 s ago: still felt');
  // and with no trail kept, a late contact is refused wherever the tyre is; one that is not late has to be where it is now
  st = newStats(); replayContacts(B, flat, { x: p.x + 60, z: p.z, vx: 0, vz: 0 }, st, 500);
  assert.equal(st.refused, 1);
  st = newStats(); replayContacts(B, flat, { x: p.x, z: p.z, vx: 0, vz: 0 }, st, 500);
  assert.equal(st.refused, 1, 'late, no trail: where it was then is not known');
  st = newStats(); replayContacts(B, flat, { x: p.x, z: p.z, vx: 0, vz: 0 }, st, 0);
  assert.equal(st.contacts, 1, 'on time, beside the tyre');
  // a new round: the clock starts again, and the last round's places are not kept
  const again = new sync.Trail();
  for (let i = 0; i <= 60; i++) again.push(p.x + i * 0.1, p.z, 10000 + i * 1000 / 60);
  again.push(p.x + 500, p.z, 400);
  assert.equal(again.near(p.x, p.z, 20, 11000, 2000), false, 'the last round is forgotten');
  assert.equal(again.near(p.x + 500, p.z, 20, 400, 100), true, 'and the new one is being kept');
  // on a phone drawing two frames a second the places are far apart: between them the tyre is taken to have gone straight
  const slow = new sync.Trail();
  slow.push(p.x - 12, p.z + 3, 10000); slow.push(p.x + 12, p.z + 3, 10500);
  st = newStats(); replayContacts(B, flat, { x: p.x + 12, z: p.z + 3, vx: 48, vz: 0, k: 10500, trail: slow }, st, 250);
  assert.equal(st.contacts, 1, 'the wire is beside the line between two frames');
  assert.equal(slow.near(p.x, p.z + 3, 5, 10100, 50), false, 'at the time asked about it was not yet there (it was 7 to 10 m short)');
  assert.equal(slow.near(p.x, p.z + 3, 5, 10260, 50), true, 'and a quarter of a second later it was passing');
  // ... but not across a jump through a cave: the tyre was never in between
  const cave = new sync.Trail();
  cave.push(p.x - 60, p.z, 10000); cave.push(p.x + 60, p.z, 10033);
  st = newStats(); replayContacts(B, flat, { x: p.x + 60, z: p.z, vx: 0, vz: 0, k: 10033, trail: cave }, st, 16);
  assert.equal(st.refused, 1, 'between the two ends of a cave');
  // the trail forgets: what it holds is the last few seconds only, however long the run
  const t2 = new sync.Trail();
  for (let i = 0; i < 100000; i++) t2.push(i * 0.5, 0, i * 16);
  assert.equal(t2.near(0, 0, 20, 100000 * 16, 1e9), false, 'the start of a long run is no longer held');
  assert.equal(t2.near(99999 * 0.5, 0, 20, 100000 * 16, 100), true);
  t2.clear();
  assert.equal(t2.near(99999 * 0.5, 0, 20, 100000 * 16, 100), false);
  B.puppet = false; B.reset();
});

test('fuses, and things knocked off a stack, come from the hill\'s own generator, not Math.random', () => {
  // (flying bits and sparks may use Math.random: they are looks. What decides when the next drum blows, and where a
  // crate lands, may not.) The hill's generator is held at one value and Math.random at two others in turn.
  const S = B.stuff, next = S.rng.next, was = Math.random;
  const outcome = (r) => {
    B.reset(); B.puppet = false;
    Math.random = () => r; S.rng.next = () => 0.5;
    try {
      const o = boomers(B).find((x) => boomers(B).some((q) => q !== x && Math.hypot(q.x - x.x, q.z - x.z) < (x.T.boom.r || 5) * 0.85));
      S._boom(o);
      const fuses = S.list.filter((q) => q.fuse > 0).map((q) => q.fuse - (q.T.boom.delay || 0));
      const st = S.list.find((q) => q.group && q.group.some((g) => g !== q && !g.gone && g.state === 'rest'));
      assert.ok(st, 'this hill has a stack');
      S._topple(st);
      const thrown = st.group.filter((g) => g !== st && g.state === 'fly').map((g) => [g.vx, g.vz, g.wx, g.wz]);
      return { fuses, thrown };
    } finally { Math.random = was; S.rng.next = next; }
  };
  const a = outcome(0.05), b = outcome(0.95);
  assert.ok(a.fuses.length >= 1 && a.thrown.length >= 1);
  assert.deepEqual(a, b, 'the same whatever Math.random gives');
  for (const f of a.fuses) assert.ok(Math.abs(f - (0.18 + 0.5 * 0.35)) < 1e-9, 'a fuse is 0.18 s plus up to 0.35 s from the hill\'s generator');
  B.reset();
});

test('things knocked off a stack by something that is not this player\'s doing are not theirs either', () => {
  B.reset(); B.puppet = false;
  const S = B.stuff, st = S.list.find((q) => q.group && q.group.some((g) => g !== q && !g.gone && g.state === 'rest'));
  assert.ok(st, 'this hill has a stack');
  for (const ns of [true, false]) {
    B.reset(); st.ns = ns;
    S._topple(st);
    const off = st.group.filter((g) => g !== st && g.state === 'fly');
    assert.ok(off.length >= 1);
    assert.deepEqual(off.map((g) => g.ns), off.map(() => ns));
  }
  B.reset();
});

test('fire that is not this player\'s stays not theirs through an animal: one that walks into it, and what that animal then lights', () => {
  B.reset(); B.puppet = false;
  const ev = [];
  B.onEvent = (type, d) => ev.push({ type, ...d });
  const it = tinder(B);
  assert.ok(B.fire.ignite(it, true));
  B.update(1 / 60);
  B.disownFires();
  ev.length = 0;
  const a = B.animals.list.find((q) => q.S.burns && !q.hidden && !q.night && !q.dead);
  for (let i = 0; i < 40 && !(a.fireT > 0); i++) { a.x = it.x; a.z = it.z; B.update(1 / 60); }
  assert.ok(a.fireT > 0, 'it caught');
  assert.equal(a.ns, true, 'from a fire that was not this player\'s');
  // ... and it runs into something else that burns
  const next = B.fire.items.find((o) => !o.lit && !o.burnt && !o.gone && Math.hypot(o.x - it.x, o.z - it.z) > 40);
  for (let i = 0; i < 40 && !next.lit; i++) { a.x = next.x; a.z = next.z; a.fireT = Math.max(a.fireT, 2); B.update(1 / 60); }
  assert.equal(next.lit, true, 'the burning animal lit it');
  assert.equal(next.ns, true);
  assert.deepEqual(ev.filter((d) => d.award && (d.type === 'burn' || d.type === 'animalFire' || d.type === 'roast')).map((d) => d.type), []);
  B.onEvent = null; B.reset();
});

test('the plane\'s place is taken from the other phone only while a run is being watched', () => {
  B.reset(); B.puppet = false;
  const pl = B.extras.plane, s0 = pl.s, st = newStats();
  assert.equal(sync.hillEvent(B, { e: 'f', k: 1, s: (s0 / pl.len + 0.5) % 1 }, false, null, st, 0), true);
  assert.equal(pl.s, s0, 'not watching: left alone');
  assert.equal(sync.hillEvent(B, { e: 'f', k: 1, s: (s0 / pl.len + 0.5) % 1 }, true, null, st, 0), true);
  assert.notEqual(pl.s, s0, 'watching: put where the other phone has it');
  B.reset();
});

test('a thing the last thrower left on a fuse is the next thrower\'s once their own tyre hits it; a touch this phone is only told about does not make it so', () => {
  const pays = (o) => (o.T.awards && o.T.awards.boom) || o.T.award;
  for (const how of ['own tyre', 'told touch']) {
    B.reset(); B.puppet = false;
    const o = boomers(B).find((q) => pays(q) && Number.isFinite(q.T.boom.J ?? 0)), ev = [];
    assert.ok(o, 'this hill has something that goes bang when hit and pays for it');
    // the last thrower's blast lit its fuse; then this player let go
    o.fuse = 30; B.stuff._wake(o);
    B.disownFires();
    assert.equal(o.ns, true, 'still on a fuse when the turn changed: not this player\'s');
    B.onEvent = (type, d) => ev.push({ type, ...d });
    if (how === 'own tyre') {
      shove(B, o.collider, null, { F: 60000, n: 2000 });       // this player's own tyre, hard enough to set it off
      assert.equal(o.ns, false, 'their own tyre hit it: theirs from here');
      assert.equal(o.gone, true);
      B.update(1 / 60);                                        // (events are handed out on the next update)
      assert.ok(ev.some((d) => d.type === 'stuff' && d.what === 'boom' && d.id === 'st' + o.id && d.award), 'and it pays');
    } else {
      B.puppet = true;                                         // watching again: the touch is the other tyre's, replayed
      shove(B, o.collider, null, { F: 60000, n: 200 });
      assert.equal(o.ns, true, 'a replayed touch is not this player\'s');
      B.puppet = false;
    }
    B.onEvent = null;
  }
  B.reset();
});

test('a gas bottle still flying when the turn changes blows up for nobody; one this player sent off pays', () => {
  for (const whose of ['theirs', 'mine']) {
    B.reset(); B.puppet = whose === 'theirs';
    const o = B.stuff.list.find((q) => q.T.rocket && !q.off && !q.gone && q.collider && q.state === 'rest'), ev = [];
    assert.ok(o, 'this hill has a gas bottle');
    B.onEvent = (type, d) => ev.push({ type, ...d });
    shove(B, o.collider, null, { F: 9000, n: 60 });           // (watching: the other tyre's touch, replayed; or this player's own)
    B.update(1 / 60);
    assert.ok(o.rocket > 0 && o.state === 'fly', 'off it goes');
    if (whose === 'theirs') { B.puppet = false; B.disownFires(); assert.equal(o.ns, true, 'in the air when the turn changed'); }
    const still = B.stuff.list.find((q) => q.state === 'rest' && !q.off && !q.gone && q.fuse === 0 && !q.fall);
    assert.equal(still.ns, false, 'something lying still is nobody\'s');
    ev.length = 0;
    for (let i = 0; i < 60 * 4 && !o.gone; i++) B.update(1 / 60);
    const boom = ev.find((d) => d.type === 'stuff' && d.what === 'boom' && d.id === 'st' + o.id);
    assert.ok(boom, whose + ': it blew up by this phone\'s own clock');
    if (whose === 'theirs') assert.equal(boom.award, undefined, 'not this player\'s doing');
    else assert.ok(boom.award, 'their own bottle pays');
    B.onEvent = null; B.puppet = false;
  }
  B.reset();
});

test('a giant thing still toppling when the turn changes flattens things for nobody; one this player pushed over pays', () => {
  for (const whose of ['theirs', 'mine']) {
    B.reset(); B.puppet = whose === 'theirs';
    const S = B.stuff, o = S.list.find((q) => q.T.topple && !q.off && !q.gone && !q.fell), ev = [];
    assert.ok(o, 'this hill has something tall that falls over');
    // something that breaks and pays, and an animal that bursts, lying where it will land (it falls towards +x)
    const under = S.list.find((q) => q !== o && q.T.smash && !q.off && !q.gone && ((q.T.awards && q.T.awards.smash) || q.T.award));
    const beast = B.animals.list.find((a) => !a.hidden && !a.night && !a.dead && (a.S.popSpeed || Number.isFinite(a.S.popDv)));
    assert.ok(under && beast);
    under.x = o.x + 3; under.z = o.z; beast.x = o.x + 4.5; beast.z = o.z;
    B.onEvent = (type, d) => ev.push({ type, ...d });
    if (whose === 'theirs') {
      assert.equal(told(B, o, 'topple'), true);              // the other phone: it is going over
      assert.equal(o.ns, true, 'told: not this phone\'s doing');
      B.puppet = false; B.disownFires();                     // ... and before it lands, it is this phone's throw
      assert.equal(o.ns, true);
    } else S._fall(o, 1, 0);
    ev.length = 0;
    for (let i = 0; i < 60 * 6 && o.fall; i++) B.update(1 / 60);
    assert.equal(o.fall, null, 'it landed');
    const smash = ev.find((d) => d.type === 'stuff' && d.what === 'smash' && d.id === 'st' + under.id), pop = ev.find((d) => d.exploded);
    assert.ok(smash, whose + ': what was under it is flattened');
    assert.ok(pop, whose + ': and so is the animal');
    if (whose === 'theirs') assert.deepEqual([smash.award, pop.award], [undefined, undefined], 'none of it is this player\'s doing');
    else assert.ok(smash.award && pop.award, 'their own pays');
    B.onEvent = null; B.puppet = false;
  }
  B.reset();
});

test('the plane on its way down when the turn changes is not the next thrower\'s; one still flying is nobody\'s', () => {
  B.reset(); B.puppet = false;
  const pl = B.extras.plane;
  B.disownFires();
  assert.equal(pl.ns, false, 'flying: nothing to disown');
  B.extras._planeDown(pl, 1, 0);
  assert.equal(pl.ns, false, 'brought down by this phone\'s own tyre');
  B.disownFires();
  assert.equal(pl.ns, true, 'still falling when the turn changed');
  B.reset();
  assert.equal(B.extras.plane.ns, false, 'a new round starts clean');
  const o = boomers(B)[0];
  o.fuse = 5; B.stuff._wake(o); B.disownFires();
  assert.equal(o.ns, true);
  const tall = B.stuff.list.find((q) => q.T.topple && !q.off && !q.gone && !q.fell);
  B.stuff._fall(tall, 1, 0);
  assert.equal(tall.ns, false, 'pushed over by this phone\'s own tyre');
  B.disownFires();
  assert.equal(tall.ns, true, 'still toppling when the turn changed');
  B.reset();
  assert.equal(o.ns, false, 'and so does a thing that was on a fuse');
});
