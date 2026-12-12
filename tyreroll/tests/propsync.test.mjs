// Two-player, taking turns: what the thrower's tyre does to the hill happens on the watcher's hill too.
// Run: node --test tests/propsync.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { RampSet, launchRampDef } from '../js/world/ramps.js';
import { EventQueue, cleanEvent } from '../js/net/playout.js';
import { ContactTap, cleanContacts, cleanOutcome, cleanAnimals, replayContacts, outcomeOf, applyOutcome, nearbyAnimals, steerAnimals, REC, MAX_RECS, MAX_ANIMALS } from '../js/net/propSync.js';
import { roll, broken, count } from './lib/twohills.mjs';

// one hill, two copies of everything on it (building them is the slow part)
const terrain = new Terrain();
const A = new Props(terrain, 1), B = new Props(terrain, 1);
const siteOf = (id) => terrain.launchSites.find((s) => s.id === id);
function onSite(id, fn) {
  const site = siteOf(id);
  terrain.setRamps(new RampSet(terrain, [launchRampDef(site, 0)]));
  try { return fn(site); } finally { terrain.setRamps(null); }
}
const newStats = () => ({ sent: 0, contacts: 0, refused: 0, skipped: 0, moved: 0, told: 0 });
/** The watched tyre drawn at the place a contact record says it touched (a contact has to be where the tyre is). */
const by = (flat, vx = 0, vz = 0) => ({ x: flat[6], z: flat[8], vx, vz });
function seeded(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** A hard shove on one thing on hill P, recorded as the tyre physics would report it (n substeps of 1 ms). */
function shove(P, c, tap, { F = 6000, n = 30, nx = 1, ny = 0, nz = 0, rs = 12, pen = 0.05, at = null } = {}) {
  const ctr = c.type === 'cylinder' ? { x: c.x, y: (c.y0 + c.y1) / 2, z: c.z } : c.type === 'wire' ? { x: (c.ax + c.bx) / 2, y: (c.ay + c.by) / 2, z: (c.az + c.bz) / 2 } : { x: c.cx, y: c.cy, z: c.cz };
  const info = { force: F, impulse: F * 0.001, dt: 0.001, relSpeed: rs, penetration: pen, point: at || ctr, normal: { x: nx, y: ny, z: nz }, tyreVelocity: { x: nx * rs, y: 0, z: nz * rs }, collider: c };
  for (let i = 0; i < n && !c.broken; i++) { c.onContact(info); tap.add(c, info); }
}

/** Shove one thing on hill A, send what the game would send, and let hill B hear it. Returns { a, b, kinds, stats }. */
function tellOne(c, how, frames = 20, { outcomes = true, puppet = true } = {}) {
  A.reset(); B.reset();
  const tap = new ContactTap(), q = new EventQueue(), stats = newStats(), kinds = {}, told = [];
  let clock = 0;
  const send = (m) => q.push(JSON.parse(JSON.stringify(m)));
  const flush = () => { const f = tap.take(); if (f) send({ e: 'c', k: clock, c: f }); };
  A.onEvent = (type, d) => { const key = type === 'stuff' ? 'stuff:' + d.what : type; kinds[key] = (kinds[key] || 0) + 1; const o = outcomeOf(type, d); if (o && outcomes) { flush(); send({ e: 'o', k: clock, ...o }); } };
  B.onEvent = (type, d) => { if (d.told) told.push(type === 'stuff' ? 'stuff:' + d.what : type); };
  B.puppet = puppet;
  const play = (ev) => { if (ev.e === 'c') replayContacts(B, ev.c, by(ev.c), stats); else if (ev.e === 'o') applyOutcome(B, ev, stats); };
  for (let i = 0; i < frames; i++) {
    clock = i * 17;
    if (i === 0) shove(A, c, tap, how);
    A.update(1 / 60); flush();
    q.play(clock, 400, play);
    B.update(1 / 60);
  }
  B.puppet = false; A.onEvent = B.onEvent = null;
  return { a: broken(A), b: broken(B), kinds, stats, told };
}

// ------------------------------------------------------------------------------------------------ whole rolls
const ROLLS = [
  ['trig', 'earthmover', 'tractorSteel', 3, -0.4],       // wires, posts, a crate (aimed left since tyres turn down side slopes, 1.22)
  ['homestead', 'earthmover', 'tractorSteel', 33, 0.25], // crates smashed, gas bottles, fire, the bull
  ['campChaos', 'earthmover', 'tractorSteel', 7, -0.1], // tents flattened (1.34: the caravans' benches moved the camp's ground; was aim 0.3;
                                                       // 1.37: the earthmover keeps its speed through the fences and rolled past
                                                       // the tents at -0.2; -0.1 flattens four)
  ['switchback', 'earthmover', 'tractorSteel', 7, 0.76], // a dead tree felled (1.25: in place of a show-day roll that only broke wire;
                                                         // 1.41: after the rolls before it, 0.64 no longer fells it once the magpies are off the hill)
  ['harbourView', 'earthmover', 'tractorSteel', 3, 0],   // an explosion, a zone
  ['harbourView', 'earthmover', 'tractorSteel', 3, -0.2], // something you roll onto (a zone; 1.25 re-plan: in place of switchback's)
  ['homestead', 'earthmover', 'tractorSteel', 7, -0.1],  // crates smashed (1.26: the trig roll's one smash moved when Japan's ramps
                                                         // stopped keeping people off Awhitu's paddocks, then harbourView's when
                                                         // trees started giving way like buildings)
  // (1.23 and again 1.24: the launch, the fences and the re-planned hoops and ramps changed where throws go, so the rolls
  // are picked again to cover every kind of thing broken. 1.25: the weaker slope steer moved them again, and the camp
  // roll no longer reaches its tree; after the re-plan of
  // ramps and hoops, switchback's zone roll misses it. The checks below are the same.)
];

test('after a real roll the watcher\'s hill has exactly the same things broken as the thrower\'s', () => {
  const seen = {};
  for (const [siteId, tyre, rim, deal, aimYaw] of ROLLS) {
    const rnd = seeded(deal * 31 + 5);
    const r = onSite(siteId, (site) => roll({ terrain, site, tyre, rim, deal, aimYaw, A, B, secs: 45, delay: 12, lose: () => rnd() < 0.3 }));
    assert.ok(count(r.a) > 0, `${siteId}: the roll breaks something: ${JSON.stringify(r.kinds)}`);
    assert.deepEqual(r.b, r.a, `${siteId} ${tyre}: same things broken on both hills`);
    assert.equal(r.stats.refused, 0, `${siteId}: nothing the thrower said was refused`);
    assert.equal(r.queue.refused, 0, `${siteId}: every message passed the checks`);
    assert.ok(r.stats.contacts > 0 && r.sent.c > 0 && r.sent.o > 0);
    for (const k in r.kinds) seen[k] = (seen[k] || 0) + r.kinds[k];
  }
  for (const k of ['wireBreak', 'postSnap', 'treeFelled', 'stuff:smash', 'stuff:boom', 'stuff:squash', 'stuff:zone', 'stuff:knock'])
    assert.ok(seen[k] > 0, `these rolls include ${k}: ${JSON.stringify(seen)}`);
});

test('the same roll with nothing told leaves the watcher\'s hill whole (the test above is measuring the telling)', () => {
  const [siteId, tyre, rim, deal, aimYaw] = ROLLS[0];
  const r = onSite(siteId, (site) => roll({ terrain, site, tyre, rim, deal, aimYaw, A, B, secs: 45, tell: false }));
  assert.ok(count(r.a) > 20);
  assert.equal(count(r.b), 0);
});

test('watching, a phone never decides by itself that something broke: contacts alone break nothing', () => {
  const [siteId, tyre, rim, deal, aimYaw] = ROLLS[0];
  const r = onSite(siteId, (site) => roll({ terrain, site, tyre, rim, deal, aimYaw, A, B, secs: 45, outcomes: false }));
  assert.ok(count(r.a) > 20 && r.stats.contacts > 50, 'the watcher felt every push');
  assert.equal(count(r.b), 0, `nothing broke on its own: ${JSON.stringify(r.b)}`);
});

test('what broke is enough by itself: with every contact message missing the hills still end the same', () => {
  const [siteId, tyre, rim, deal, aimYaw] = ROLLS[1];
  const r = onSite(siteId, (site) => roll({ terrain, site, tyre, rim, deal, aimYaw, A, B, secs: 45, contacts: false }));
  assert.ok(count(r.a) > 10);
  assert.deepEqual(r.b, r.a);
});

test('the second turn starts on the hill the first turn left: a second roll over the wreckage still ends the same', () => {
  onSite('trig', (site) => {
    const one = roll({ terrain, site, tyre: 'earthmover', rim: 'tractorSteel', deal: 7, A, B, secs: 45, delay: 6 });
    assert.deepEqual(one.b, one.a);
    // now the other player throws: their phone (B) has the real tyre and A watches
    const two = roll({ terrain, site, tyre: 'tractorRear', rim: 'tractorSteel', deal: 7, aimYaw: 0.12, A: B, B: A, keep: true, secs: 45, delay: 6 });
    assert.ok(count(two.a) > count(one.a), `the second roll breaks more: ${count(one.a)} then ${count(two.a)}`);
    assert.deepEqual(two.b, two.a);
    assert.equal(A.puppet, false); assert.equal(B.puppet, false);
  });
});

// ------------------------------------------------------------------------------------------------ one kind at a time
test('each kind of breakage is told and happens: wire, post, gate, tree, smash, explosion, squash, topple, jack-knife, building, animal', () => {
  const F = A.fences, S = A.stuff;
  const wire = F.wireColliders.find((c) => !c.broken);
  const post = F.posts.find((p) => !p.strainer && !p.open && p.collider && !p.collider.broken);
  const gate = F.gates[0];
  const tree = A.trees.trees.find((t) => t.fellJ && t.collider && !t.collider.broken);
  const stuff = (pred) => S.list.find((o) => !o.off && o.collider && !o.collider.broken && pred(o.T));
  const smash = stuff((T) => T.smash && T.smash.J > 0 && !T.boom), boom = stuff((T) => T.boom && !T.rocket), squash = stuff((T) => T.squash && !T.smash && !T.boom);
  const topple = stuff((T) => T.topple), jack = stuff((T) => T.jack && T.jack.main);
  const sheep = A.animals.list.find((a) => a.kind === 'sheep' && !a.hidden), hen = A.animals.list.find((a) => a.S.popSpeed && !a.hidden && !a.night);
  const cases = [
    ['wireBreak', wire, { F: 60000, n: 5, pen: 0.4 }, (b) => b.wires.length >= 1],
    ['postSnap', post.collider, { F: 400000, n: 20, at: { x: post.x, y: post.y + 0.9, z: post.z } }, (b) => b.posts.length === 1],
    ['gateBurst', gate.collider, { F: 30000, n: 40, at: { x: gate.collider.cx + 1, y: gate.collider.cy, z: gate.collider.cz + 1 } }, (b) => b.gates.length === 1],
    ['treeFelled', tree.collider, { F: 2000000, n: 60 }, (b) => b.trees.length === 1],
    ['stuff:smash', smash.collider, { F: 80000, n: 60 }, (b) => b.smashed.includes(smash.id)],
    ['stuff:boom', boom.collider, { F: 80000, n: 60 }, (b) => b.smashed.includes(boom.id)],
    ['stuff:squash', squash.collider, { F: 3000, n: 5, ny: -1, nx: 0 }, (b) => b.squashed.includes(squash.id)],
    ['stuff:topple', topple.collider, { F: 200000, n: 60 }, (b) => b.fell.includes(topple.id)],
    ['stuff:jack', jack.collider, { F: 200000, n: 60 }, (b) => b.jack.some((id) => Math.abs(id) === jack.id)],
    ['stuff:collapse', A.wrecks.list[0].colliders[0], { F: 400000, n: 30 }, (b) => b.buildings.includes(A.wrecks.list[0].id)],
    ['sheepPop', sheep.collider, { F: 60000, n: 40, rs: 30 }, (b) => b.dead.length === 1],
    ['chickenPop', hen.collider, { F: 3000, n: 10, rs: 30 }, (b) => b.dead.length === 1],
  ];
  for (const [kind, c, how, check] of cases) {
    const frames = kind === 'stuff:boom' ? 90 : 20;      // (what else goes up a moment later is told too)
    const r = tellOne(c, how, frames);
    const said = kind.endsWith('Pop') ? Object.keys(r.kinds).some((k) => k.endsWith('Pop')) : r.kinds[kind] > 0;
    assert.ok(said, `${kind}: it happens on the thrower's hill: ${JSON.stringify(r.kinds)}`);
    assert.ok(check(r.a), `${kind}: broken on the thrower's hill: ${JSON.stringify(r.a)}`);
    assert.deepEqual(r.b, r.a, `${kind}: and the same on the watcher's`);
    assert.ok(r.told.length >= 1, `${kind}: the watcher's hill says it was told (nobody there scores for it)`);
    assert.equal(r.stats.refused, 0, kind);
    // the pushes alone, with no word of what broke: watching, nothing breaks; not watching, the same pushes do break it
    const alone = tellOne(c, how, frames, { outcomes: false });
    assert.ok(check(alone.a), kind);
    assert.ok(alone.stats.contacts > 0, `${kind}: the watcher's hill felt the push`);
    assert.equal(count(alone.b), 0, `${kind}: watching, it did not break by itself: ${JSON.stringify(alone.b)}`);
    if (!kind.endsWith('Pop')) {       // (an animal is hit where it stands on each hill, and they wander: not a like-for-like push)
      const free = tellOne(c, how, frames, { outcomes: false, puppet: false });
      assert.ok(check(free.b), `${kind}: the same pushes break it on a hill that decides for itself (so the line above is the rule at work): ${JSON.stringify(free.b)}`);
    }
  }
});

test('watching, a thing that goes off when the tyre is on it waits to be told', () => {
  B.reset();
  const o = B.stuff.zones.find((z) => !z.off && !z.gone && !z.T.zone.minSpeed && !z.T.zone.hmin);
  assert.ok(o, 'the hill has such a thing');
  const R = 0.4, said = [];
  B.onEvent = (type, d) => { if (type === 'stuff') said.push(d.what + (d.told ? ' (told)' : '')); };
  B.tyre = { x: o.x, y: o.base + R, z: o.z, r: R, vx: 3, vz: 0, speed: 3, onFire: false };
  B.puppet = true;
  for (let i = 0; i < 30; i++) B.update(1 / 60);
  assert.deepEqual(said, [], 'the watched tyre sat on it for half a second and it did nothing');
  // told: it goes off, marked as told
  const stats = newStats();
  assert.equal(applyOutcome(B, cleanOutcome({ ty: 's', id: o.id, w: 'zone', a: [] }), stats), true);
  for (let i = 0; i < 30; i++) B.update(1 / 60);
  assert.deepEqual(said, ['zone (told)'], 'once, when told, and not again by itself');
  // and on a hill that decides for itself the same tyre sets it off
  B.puppet = false; B.reset(); said.length = 0;
  B.tyre = { x: o.x, y: o.base + R, z: o.z, r: R, vx: 3, vz: 0, speed: 3, onFire: false };
  for (let i = 0; i < 30 && !said.length; i++) B.update(1 / 60);
  assert.equal(said[0], 'zone');
  B.onEvent = null; B.tyre = null; B.reset();
});

test('a thing that was told is not told twice, and an outcome for a thing this phone does not have is refused', () => {
  B.reset();
  const stats = newStats();
  const wire = B.fences.wireColliders.find((c) => !c.broken);
  const ev = cleanOutcome({ ty: 'w', id: wire.id, a: [0.5] });
  assert.equal(applyOutcome(B, ev, stats), true);
  assert.equal(applyOutcome(B, ev, stats), false, 'already broken');
  assert.equal(stats.told, 1);
  assert.equal(applyOutcome(B, cleanOutcome({ ty: 'w', id: 999999, a: [0.5] }), stats), false);
  // a wire's id sent as if it were a gate, a tree, an animal
  for (const ty of ['g', 't', 'a', 'p']) assert.equal(applyOutcome(B, cleanOutcome({ ty, id: wire.id, a: [1, 0] }), stats), false, ty);
  assert.equal(stats.refused, 5);
  assert.equal(B._told, false, 'the told mark is taken off again');
  B.reset();
});

test('when the game is not watching, things break by themselves as they always did', () => {
  A.reset();
  assert.equal(A.puppet, false);
  const wire = A.fences.wireColliders.find((c) => !c.broken);
  shove(A, wire, new ContactTap(), { F: 60000, n: 5, pen: 0.4 });
  assert.equal(wire.broken, true);
  A.reset();
  A.puppet = true;
  const wire2 = A.fences.wireColliders.find((c) => !c.broken);
  shove(A, wire2, new ContactTap(), { F: 60000, n: 5, pen: 0.4 });
  assert.equal(wire2.broken, false, 'watching: it waits to be told');
  A.puppet = false; A.reset();
});

// ------------------------------------------------------------------------------------------------ the recorder
test('the recorder adds up a contact: total push, peak force, deepest dent, last point, and forgets it once taken', () => {
  A.reset();
  const tap = new ContactTap();
  const c = A.stuff.list.find((o) => o.collider && !o.off && Number.isFinite(o.T.mass)).collider;
  const info = { force: 100, impulse: 0.1, dt: 0.001, relSpeed: 3, penetration: 0.01, point: { x: 1, y: 2, z: 3 }, normal: { x: 0, y: 0, z: 1 }, tyreVelocity: { x: 0, y: -4, z: 5 } };
  tap.add(c, info);
  tap.add(c, { ...info, force: 300, impulse: 0.3, relSpeed: 7, penetration: 0.03, point: { x: 4, y: 5, z: 6 } });
  tap.add(c, { ...info, force: 0, impulse: 0 });           // (the physics reports zero once the push is spent)
  const f = tap.take();
  assert.equal(f.length, REC);
  assert.deepEqual(f.slice(0, 13), [c.id, 2, 0.4, 300, 0.03, 7, 4, 5, 6, 0, 0, 1, -4]);
  assert.equal(tap.take(), null, 'nothing left');
  assert.deepEqual(cleanContacts(f), f, 'what it makes passes the check on the other phone');
});

test('the recorder has room for 24 things at once and counts what it had to leave out', () => {
  const tap = new ContactTap();
  const info = { force: 100, impulse: 0.1, dt: 0.001, relSpeed: 3, penetration: 0.01, point: { x: 1, y: 2, z: 3 }, normal: { x: 0, y: 0, z: 1 } };
  for (let i = 0; i < 30; i++) tap.add(A.colliders[i], info);
  assert.equal(tap.dropped, 6);
  const f = tap.take();
  assert.equal(f.length, 24 * REC);
  assert.equal(cleanContacts(f), null, 'too long for one message');
  assert.ok(cleanContacts(f.slice(0, REC * MAX_RECS)), 'so the game sends it as two');
});

// ------------------------------------------------------------------------------------------------ the checks
const good = () => [5, 3, 1.2, 400, 0.02, 4, 10, 20, 30, 0, 0, 1, -2, 10, 30, 2];

test('contacts from the network: anything wrong and the whole message is refused', () => {
  assert.deepEqual(cleanContacts(good()), good());
  const bad = (i, v) => { const a = good(); a[i] = v; return a; };
  const cases = { 'not a list': 'x', empty: [], 'short': good().slice(1), 'too many': new Array(REC * (MAX_RECS + 1)).fill(1),
    'id 0': bad(0, 0), 'id 1.5': bad(0, 1.5), 'id huge': bad(0, 1e9), 'n 0': bad(1, 0), 'n huge': bad(1, 5000), 'J negative': bad(2, -1), 'J huge': bad(2, 1e9),
    'F zero': bad(3, 0), 'F text': bad(3, '400'), 'dent negative': bad(4, -0.1), 'dent huge': bad(4, 50), 'speed NaN': bad(5, NaN), 'speed huge': bad(5, 1e4),
    'point far': bad(6, 1e7), 'point infinite': bad(8, Infinity), 'normal zero': [...good().slice(0, 9), 0, 0, 0, ...good().slice(12)], 'normal long': bad(11, 9),
    'vy huge': bad(12, 1e4), 'centre far': bad(13, -1e7), 'flags 9': bad(15, 9), 'flags 0.5': bad(15, 0.5), 'null inside': bad(4, null) };
  for (const [name, a] of Object.entries(cases)) assert.equal(cleanContacts(a), null, name);
  // through the event queue, as the game receives it
  assert.ok(cleanEvent({ e: 'c', k: 100, c: good() }));
  assert.equal(cleanEvent({ e: 'c', k: 100, c: bad(3, 0) }), null);
  assert.equal(cleanEvent({ e: 'c', k: 100 }), null);
  assert.equal(cleanEvent({ e: 'c', k: 'now', c: good() }), null);
});

test('outcomes from the network are checked: kind, id, the word, the numbers', () => {
  assert.deepEqual(cleanOutcome({ ty: 'w', id: 7, a: [0.4] }), { ty: 'w', id: 7, w: '', a: [0.4, 0, 0] });
  assert.deepEqual(cleanOutcome({ ty: 's', id: 7, w: 'boom' }), { ty: 's', id: 7, w: 'boom', a: [0, 0, 0] });
  for (const m of [null, {}, { ty: 'q', id: 1 }, { ty: 'ws', id: 1 }, { ty: 'w', id: '1' }, { ty: 'w', id: 0 }, { ty: 'w', id: 1.5 }, { ty: 'w', id: 1e7 },
    { ty: 's', id: 1, w: 'knock' }, { ty: 's', id: 1 }, { ty: 's', id: 1, w: 'constructor' }, { ty: 'p', id: 1, a: [5, 0] }, { ty: 'p', id: 1, a: [NaN, 0] }, { ty: 'p', id: 1, a: [0, 0, 0, 0] }, { ty: 'p', id: 1, a: ['1', 0] }])
    assert.equal(cleanOutcome(m), null, JSON.stringify(m));
  assert.ok(cleanEvent({ e: 'o', k: 5, ty: 't', id: 3, a: [1, 0] }));
  assert.equal(cleanEvent({ e: 'o', k: 5, ty: 't', id: -3 }), null);
});

test('a contact that claims to touch something nowhere near it is refused and changes nothing', () => {
  B.reset(); B.puppet = true;
  const stats = newStats();
  const post = B.fences.posts.find((p) => !p.strainer && p.collider);
  const far = [post.collider.id, 20, 500, 400000, 0.05, 10, post.x + 80, post.y + 0.8, post.z, 1, 0, 0, 0, post.x, post.z, 2];
  replayContacts(B, cleanContacts(far), by(far), stats);
  assert.equal(stats.refused, 1); assert.equal(stats.contacts, 0);
  const near = far.slice(); near[6] = post.x;
  replayContacts(B, cleanContacts(near), by(near), stats);
  assert.equal(stats.contacts, 1);
  // an id this hill does not have
  replayContacts(B, cleanContacts([B.colliders.length + 50, ...near.slice(1)]), by(near), stats);
  assert.equal(stats.refused, 2);
  B.puppet = false; B.reset();
});

// ------------------------------------------------------------------------------------------------ animals
test('the watcher\'s animals are led to where the thrower\'s are: walked if near, put there if far, and it wears off', () => {
  A.reset(); B.reset();
  const stats = newStats();
  const ia = A.animals.list.findIndex((a) => a.kind === 'sheep' && !a.hidden);
  const a = A.animals.list[ia], b = B.animals.list[ia];
  a.x += 3; a.z += 2; a.state = 'walk';
  const flat = nearbyAnimals(A, a.x, a.z, 45);
  assert.ok(flat.length >= 4 && flat.length <= 4 * MAX_ANIMALS && flat[0] === a.collider.id, 'nearest first');
  const sent = cleanAnimals(JSON.parse(JSON.stringify(flat)));
  assert.deepEqual(sent, flat);
  steerAnimals(B, sent, stats, { x: a.x, z: a.z });
  const d0 = Math.hypot(b.x - a.x, b.z - a.z);
  for (let i = 0; i < 12; i++) B.update(1 / 60);
  const d1 = Math.hypot(b.x - a.x, b.z - a.z);
  assert.ok(d0 > 3 && d1 < d0 * 0.4 && d1 > 0.01, `it walks most of the way in 0.2 s, without jumping: ${d0.toFixed(2)} -> ${d1.toFixed(2)}`);
  assert.ok(Math.hypot(b.collider.cx - b.x, b.collider.cz - b.z) < 1e-9, 'what the tyre would hit moves with it');
  // far away: it is simply there
  a.x += 40;
  steerAnimals(B, cleanAnimals(nearbyAnimals(A, a.x, a.z, 45)), stats, { x: a.x, z: a.z });
  B.update(1 / 60);
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) < 0.05);
  // no more news: it goes back to minding its own business (it is not held)
  for (let i = 0; i < 60; i++) B.update(1 / 60);
  assert.ok(!(b.netT > 0));
  // rubbish
  for (const bad of [null, [], [1, 2, 3], [1.5, 0, 0, 0], [1, NaN, 0, 0], [1, 1e7, 0, 0], [0, 0, 0, 0], new Array(4 * (MAX_ANIMALS + 1)).fill(1)]) assert.equal(cleanAnimals(bad), null, JSON.stringify(bad));
  steerAnimals(B, [B.fences.posts[0].collider.id, 0, 0, 0], stats, { x: 0, z: 0 });      // (an id that is not an animal)
  assert.equal(stats.refused, 1);
  A.reset(); B.reset();
});

test('an animal the thrower\'s tyre hits is hit where the thrower\'s phone has it, wherever it had wandered here', () => {
  A.reset(); B.reset();
  const ia = A.animals.list.findIndex((a) => a.kind === 'cow' && !a.hidden);
  const a = A.animals.list[ia], b = B.animals.list[ia];
  b.x += 6; b.z -= 4; B.animals._stand(b);                    // it has wandered off on the watcher's phone
  const r = (() => {
    const tap = new ContactTap(), stats = newStats();
    shove(A, a.collider, tap, { F: 8000, n: 30, rs: 3 });
    B.puppet = true;
    const flat = cleanContacts(JSON.parse(JSON.stringify(tap.take())));
    replayContacts(B, flat, by(flat, 3, 0), stats);
    return stats;
  })();
  assert.equal(r.moved, 1); assert.equal(r.contacts, 1);
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) < 0.01, 'it is where the thrower\'s phone has it');
  A.update(1 / 60); B.update(1 / 60);
  assert.equal(b.state, a.state, 'and it goes the same way');
  assert.ok(Math.hypot(b.vx - a.vx, b.vz - a.vz) < 0.2 * Math.max(1, Math.hypot(a.vx, a.vz)), 'at about the same speed');
  B.puppet = false; A.reset(); B.reset();
});

test('a thing the tyre bowls out of its way ends up in the same place on both phones (1.26 review: 10 m apart)', async () => {
  const { Terrain } = await import('../js/world/terrain.js');
  const { Props } = await import('../js/world/props.js');
  const { TyreBody } = await import('../js/physics/tyreBody.js');
  const { buildWheelSpec } = await import('../js/data/tyres.js');
  const { ContactTap, cleanContacts, replayContacts, outcomeOf, applyOutcome } = await import('../js/net/propSync.js');
  const T = new Terrain(undefined, { area: 'kumano' });
  const A = new Props(T, 1), B = new Props(T, 1);
  const fl = A.fallLines[0], at = (s) => fl.reduce((a, p) => (Math.abs(p.s - s) < Math.abs(a.s - s) ? p : a));
  const p0 = at(8), p1 = at(30), L = Math.hypot(p1.x - p0.x, p1.z - p0.z), ax = (p1.x - p0.x) / L, az = (p1.z - p0.z) / L;
  // where the thing goes: in the tyre's way 26 m or more out, at the first place a dry run has it rolling on the ground
  // (1.28: down Fuji's steeper first run the tyre is still bouncing at 26 m and sails clean over a hay bale there)
  let ox = p0.x + ax * 26, oz = p0.z + az * 26;
  {
    A.reset();
    const b = new TyreBody(buildWheelSpec('car', 'carAlloy', 1));
    b.applyThrow({ power: 0.5, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 0, position: { x: p0.x, y: T.heightAt(p0.x, p0.z), z: p0.z }, heading: Math.atan2(ax, az), terrain: T });
    b.kick(ax * 13 - b.velocity.x, 0, az * 13 - b.velocity.z);
    let run = 0;
    for (let i = 0; i < 300; i++) {
      b.step(1 / 60, T, A); A.update(1 / 60);
      run = b.contact.active ? run + 1 : 0;
      if (run >= 6 && Math.hypot(b.position.x - p0.x, b.position.z - p0.z) >= 26) {
        const v = Math.hypot(b.vx, b.vz) || 1;
        ox = b.position.x + b.vx / v * 3; oz = b.position.z + b.vz / v * 3;
        break;
      }
    }
    A.reset();
  }
  for (const type of ['hayBale', 'vendingMachine']) {
    const oa = A.stuff.add(type, ox, oz, Math.atan2(ax, az)), ob = B.stuff.add(type, ox, oz, Math.atan2(ax, az));
    A.reset(); B.reset(); B.puppet = true;
    const tap = new ContactTap(), stats = { contacts: 0, refused: 0, skipped: 0, moved: 0, told: 0 };
    A.onEvent = (ty, d) => { const o = outcomeOf(ty, d); if (o) applyOutcome(B, JSON.parse(JSON.stringify({ e: 'o', k: 0, ...o })), stats); };
    const b = new TyreBody(buildWheelSpec('car', 'carAlloy', 1));
    b.onPropContact = (c, info) => tap.add(c, info);
    b.applyThrow({ power: 0.5, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 0, position: { x: p0.x, y: T.heightAt(p0.x, p0.z), z: p0.z }, heading: Math.atan2(ax, az), terrain: T });
    b.kick(ax * 13 - b.velocity.x, 0, az * 13 - b.velocity.z);
    for (let i = 0; i < 300; i++) {
      b.step(1 / 60, T, A); A.update(1 / 60);
      const f = tap.take();
      if (f) replayContacts(B, cleanContacts(JSON.parse(JSON.stringify(f))), { x: b.position.x, z: b.position.z, vx: b.vx, vz: b.vz }, stats);
      B.update(1 / 60);
    }
    const moved = Math.hypot(oa.x - ox, oa.z - oz), apart = Math.hypot(oa.x - ob.x, oa.z - ob.z);
    assert.ok(moved > 2, `${type}: the tyre did not bowl it (moved ${moved.toFixed(2)} m): the test proves nothing`);
    assert.ok(apart < 0.5, `${type}: moved ${moved.toFixed(2)} m on the thrower's phone, ${apart.toFixed(2)} m from there on the watcher's`);
    B.puppet = false;
    for (const [P, o] of [[A, oa], [B, ob]]) { o.off = true; o.collider.broken = true; P.stuff.list.splice(P.stuff.list.indexOf(o), 1); }
  }
});
