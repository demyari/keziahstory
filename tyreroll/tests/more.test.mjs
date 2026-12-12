// node --test tests/more.test.mjs
// The second lot of things on the hill: big things that fall over, the milk tanker, the cricket match, the wedding,
// bulls, crows (no magpies since 1.41), burning stock, the turbines, the top-dresser, the balloon, the flying foxes, the electric fences,
// the night stage and the damage bill.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { STUFF } from '../js/world/props/stuffData.js';
import { SPEC } from '../js/world/props/animals.js';
import { Scoring } from '../js/game/scoring.js';
import { AREAS } from '../js/world/areas.js';

const terrain = new Terrain();
const props = new Props(terrain);
const events = [];
props.onEvent = (type, data) => events.push({ type, ...data });
props.onFx = () => {};
const fresh = () => { props.setNight(false); props.tyre = null; props.reset(); props.update(1 / 60); events.length = 0; };
const step = (n = 1, each = null) => { for (let i = 0; i < n; i++) { if (each) each(i); props.update(1 / 60, props.tyre || undefined); } };
const hit = (c, impulse, o = {}) => c.onContact({ force: impulse * 1000, impulse, dt: 0.001, relSpeed: o.relSpeed ?? 10,
  point: o.point || { x: c.x ?? c.cx, y: (c.y0 ?? c.cy) + 0.3, z: c.z ?? c.cz }, normal: o.normal || { x: 1, y: 0, z: 0 }, tyreVelocity: o.v || { x: 10, y: 0, z: 0 } });
const first = (pred) => props.stuff.list.find((o) => o.collider && pred(o.T, o));
const ofType = (id) => props.stuff.list.filter((o) => o.type === id);
const tyreAt = (x, z, o = {}) => { const r = o.r ?? 0.32; return { x, y: (o.y ?? terrain.heightAt(x, z) + r), z, r, vx: o.vx ?? 8, vz: o.vz ?? 0, speed: o.speed ?? 8, onFire: !!o.onFire }; };
const ev = (type, pred = () => true) => events.find((e) => e.type === type && pred(e));
const animal = (pred) => props.animals.list.find((a) => !a.dead && pred(a));

test('the new things are all out there', () => {
  for (const id of ['hangi', 'bigBottle', 'bigCarrot', 'bigGumboot', 'tankerCab', 'tankerTrailer', 'petrolPump', 'fuelTank', 'servoCanopy', 'marquee', 'weddingCake',
    'banquetTable', 'cello', 'cricketPitch', 'stump', 'scoreboard', 'fleece', 'woolBale', 'shearingStand', 'zipStart', 'bullSign', 'shockSign']) {
    assert.ok(STUFF[id], id);
    assert.ok(props.stuff.count(id) > 0, `no ${id} anywhere`);
  }
  const n = (pred) => props.animals.list.filter(pred).length;
  assert.ok(n((a) => a.kind === 'bull') >= 3, 'bulls');
  assert.ok(n((a) => a.kind === 'possum') >= 15, 'possums');
  assert.ok(n((a) => a.kind === 'shorn') >= 4, 'shorn sheep');
  assert.ok(n((a) => a.look === 'bride') === 1 && n((a) => a.look === 'shearer') >= 2 && n((a) => a.look === 'umpire') >= 1, 'the wedding, the gang, the umpire');
  assert.ok(n((a) => a.look === 'looGuy') >= 3, 'somebody in the portaloos');
  const X = props.extras;
  assert.ok(X.turbines.length >= 4 && X.zips.length >= 1 && X.plane && X.balloon);
  assert.equal(ofType('stump').length % 3, 0, 'stumps come in threes');
  // exactly one of each of the big set pieces
  assert.equal(ofType('fuelTank').length, 1);
  assert.equal(ofType('weddingCake').length, 1);
  assert.equal(ofType('tankerTrailer').length, 1);
});

test('the night stage was fitted in afterwards: its launch pad and its lane are clear', () => {
  const site = terrain.launchSites.find((s) => s.id === 'possumRun');
  assert.ok(site && site.night && site.theme === 'night');
  const p = site.position;
  for (const o of props.stuff.list) assert.ok(o.never || Math.hypot(o.x - p.x, o.z - p.z) > 7, `${o.type} on the night stage's pad`);
  for (const c of props.colliders) {
    if (c.broken || c.air) continue;
    const x = c.x ?? c.cx, z = c.z ?? c.cz;
    if (!Number.isFinite(x)) continue;
    assert.ok(Math.hypot(x - p.x, z - p.z) > 5, `${c.kind} on the night stage's pad`);
  }
});

test('a big thing: a knock makes it clang, enough of a push and over it goes (once), flattening what is under it', () => {
  fresh();
  const o = first((T, q) => q.type === 'bigBottle' || q.type === 'bigCarrot' || q.type === 'bigGumboot');
  assert.ok(o && o.T.topple);
  hit(o.collider, 3);
  step(5);
  assert.ok(!ev('stuff', (e) => e.what === 'topple'), 'a tap does not fell it');
  hit(o.collider, o.T.topple.J * 1.5);
  step(2);
  const t = ev('stuff', (e) => e.what === 'topple');
  assert.ok(t && t.award && t.award.key === 'bigThing' && t.award.pts >= 400, 'toppled, with an award');
  assert.ok(t.cost > 1000, 'and a price');
  step(400);
  assert.ok(ev('stuff', (e) => e.what === 'thud' && e.id !== t.id || e.what === 'thud'), 'it lands');
  assert.equal(events.filter((e) => e.type === 'stuff' && e.what === 'topple').length, 1);
  assert.ok(o.fell);
  assert.ok(Math.hypot(o.lx, o.lz) > 1.2, 'lying down');
  hit(o.collider, o.T.topple.J * 3);
  step(30);
  assert.equal(events.filter((e) => e.type === 'stuff' && e.what === 'topple').length, 1, 'only once');
  fresh();
  assert.ok(!o.fell && Math.hypot(o.lx, o.lz) < 1e-6, 'standing again after reset');
});

test('the milk tanker jack-knifes: cab and trailer swing, one award', () => {
  fresh();
  const tr = ofType('tankerTrailer')[0], cab = ofType('tankerCab')[0];
  assert.ok(tr && cab && tr.group === cab.group, 'one rig');
  const x0 = tr.x, z0 = tr.z, q0 = tr.q.clone();
  hit(tr.collider, 400);
  step(240);
  const j = events.filter((e) => e.type === 'stuff' && e.what === 'jack');
  assert.equal(j.length, 1);
  assert.ok(j[0].award && j[0].award.pts >= 500 && j[0].cost > 10000);
  assert.ok(tr.jk && cab.jk);
  assert.ok(Math.hypot(tr.x - x0, tr.z - z0) > 0.5 || tr.q.angleTo(q0) > 0.2, 'it has moved');
  fresh();
  assert.ok(Math.hypot(tr.x - x0, tr.z - z0) < 1e-6 && tr.q.angleTo(q0) < 1e-6 && !tr.jk);
});

test('cricket: all three stumps is a bonus on top of each stump', () => {
  fresh();
  const s = ofType('stump')[0];
  assert.ok(s.set && s.set.length === 3);
  hit(s.set[0].collider, 80); hit(s.set[1].collider, 80);
  step(3);
  assert.ok(!ev('stuff', (e) => e.what === 'set'));
  hit(s.set[2].collider, 80);
  step(3);
  const b = ev('stuff', (e) => e.what === 'set');
  assert.ok(b && b.award.key === 'howzat' && b.award.pts === 500);
  assert.equal(events.filter((e) => e.type === 'stuff' && e.what === 'set').length, 1);
});

test('the long-drop fires the tyre out through the roof', () => {
  fresh();
  const o = ofType('longDrop')[0];
  hit(o.collider, 200);
  step(2);
  const e = ev('stuff', (q) => q.kind === 'longDrop' && q.what === 'smash');
  assert.ok(e && e.vy >= 10, 'smash carries an upward kick');
  assert.ok(e.award && e.award.pts === 300);
});

test('the hāngī is a zone that throws the tyre up in steam', () => {
  const T = STUFF.hangi;
  assert.ok(T.zone && T.zone.vy >= 8, 'kicks upward');
  fresh();
  const o = ofType('hangi')[0];
  props.tyre = tyreAt(o.x, o.z, { speed: 6 });
  step(3);
  assert.ok(ev('stuff', (e) => e.kind === 'hangi' && e.what === 'zone' && e.vy >= 8), 'the tyre set it off');
});

test('a portaloo with somebody in it: out they come', () => {
  fresh();
  const o = first((T, q) => q.type === 'portaloo' && q.inside && !props._nearFenceLine(q.x, q.z, 12));      // (one with room to run)
  assert.ok(o, 'an occupied portaloo');
  assert.ok(o.inside.hidden && o.inside.collider.broken, 'nobody to be seen');
  props.tyre = tyreAt(o.x - 2, o.z);
  hit(o.collider, 300);
  step(3);
  const e = ev('looRun');
  assert.ok(e && e.award.pts === 350);
  assert.ok(!o.inside.hidden && !o.inside.collider.broken);
  const x0 = o.inside.x, z0 = o.inside.z;
  step(90);
  assert.ok(Math.hypot(o.inside.x - x0, o.inside.z - z0) > 2, 'running');
  fresh();
  assert.ok(o.inside.hidden, 'back inside after reset');
});

test('the bull: it sees the tyre, charges, and tosses it', () => {
  fresh();
  const b = animal((a) => a.kind === 'bull');
  assert.ok(b && SPEC.bull.charge);
  // a tyre trundling past, 14 m off
  const t = props.tyre = tyreAt(b.x + 14, b.z, { vx: 0, vz: 3.5, speed: 3.5 });
  let tossed = null;
  step(600, () => {
    if (tossed) return;
    t.z += t.vz / 60; t.y = terrain.heightAt(t.x, t.z) + t.r;
    tossed = ev('bullHit');
  });
  assert.ok(ev('bullCharge'), 'it charged');
  assert.ok(tossed, 'and connected');
  assert.ok(Math.abs(Math.hypot(tossed.hx, tossed.hz) - 1) < 1e-6, 'with a direction to throw it');
  assert.equal(tossed.award.pts, 350);
});

// (1.41) the magpies are gone: nothing on any map swoops the tyre or takes points away
test('no magpie anywhere and nothing that swoops, in every place', () => {
  assert.equal(SPEC.magpie, undefined, 'no magpie kind');
  for (const [k, S] of Object.entries(SPEC)) assert.ok(!S.swoop, k + ' swoops');
  for (const A of AREAS) {
    const T = A.id === 'awhitu' ? terrain : new Terrain(undefined, { area: A.id });
    const P = A.id === 'awhitu' ? props : new Props(T);
    assert.equal(P.animals.list.filter((a) => a.kind === 'magpie').length, 0, A.id + ': magpies');
    assert.equal(P.animals.list.filter((a) => a.S.swoop).length, 0, A.id + ': swoopers');
  }
});

test('a crow flies off out of the way: no swoop, no points taken', () => {
  const T = new Terrain(undefined, { area: 'kumano' }), P = new Props(T);
  const evs = [];
  P.onEvent = (type, data) => evs.push({ type, ...data }); P.onFx = () => {};
  P.reset(); P.update(1 / 60);
  const c = P.animals.list.find((a) => a.kind === 'crow' && !a.dead && !a.hidden);
  assert.ok(c, 'crows in Japan');
  assert.equal(c.award.pts, 150);
  evs.length = 0;
  // the tyre rolls past 20 m off (inside the 32 m it takes to scare a crow)
  const t = P.tyre = { x: c.x - 20, y: 0, z: c.z + 20, r: 0.32, vx: 8, vz: 0, speed: 8, onFire: false };
  let fled = false, lift = 0;
  for (let i = 0; i < 240; i++) {
    t.x += t.vx / 60; t.y = T.heightAt(t.x, t.z) + t.r;
    P.update(1 / 60, t); fled ||= c.state === 'flee'; lift = Math.max(lift, c.lift);
  }
  assert.ok(fled, 'it fled');
  assert.ok(lift > 1, 'up into the air');
  assert.ok(!evs.some((e) => e.type === 'swoop' || e.type === 'magpie' || (e.award && e.award.pts < 0)), 'nothing taken');
});

test('a burning tyre sets a sheep alight; it runs, lights what it passes, and ends up cooked', () => {
  fresh();
  const s = animal((a) => a.kind === 'sheep' && !a.hidden);
  props.tyre = tyreAt(s.x, s.z, { onFire: true, speed: 9 });
  hit(s.collider, 25, { relSpeed: 2 });
  step(2);
  const e = ev('animalFire', (q) => q.byTyre);
  assert.ok(e && e.award.pts === 200, 'alight, by the tyre');
  assert.ok(s.fireT > 0);
  props.tyre = tyreAt(s.x + 300, s.z);
  const x0 = s.x, z0 = s.z;
  step(60 * 9);
  assert.ok(Math.hypot(s.x - x0, s.z - z0) > 3, 'it ran');
  assert.ok(!(s.fireT > 0) && s.roast, 'cooked');
});

test('grass the burning tyre left alight catches stock that stands in it', () => {
  fresh();
  const s = animal((a) => a.kind === 'sheep' && !a.hidden && !a.roast);
  props.tyre = tyreAt(s.x + 200, s.z);
  props.hot.push({ x: s.x, z: s.z, t: 30 });
  let lit = false;
  step(120, () => { props.hot[0].x = s.x; props.hot[0].z = s.z; lit = lit || s.fireT > 0; });
  assert.ok(lit, 'caught from the grass');
  assert.ok(ev('animalFire', (q) => !q.byTyre));
  fresh();
  assert.equal(props.hot.length, 0, 'reset clears the burning grass');
});

test('a wind turbine bats a tyre that gets among the blades; the tower is solid', () => {
  fresh();
  const t = props.extras.turbines[0];
  assert.ok(t.collider && t.L > 6 && t.w > 0);
  // hold the tyre in the rotor disc, half way out a blade's length, below the hub
  const y = t.hy - t.L * 0.55;
  props.tyre = { x: t.hx, y, z: t.hz, r: 0.4, vx: 0, vz: 0, speed: 5, onFire: false };
  step(400);
  const e = ev('bat');
  assert.ok(e, 'batted');
  assert.ok([e.kx, e.ky, e.kz].every(Number.isFinite) && Math.hypot(e.kx, e.ky, e.kz) > 4, 'with a real kick');
  assert.equal(e.award.pts, 350);
  const n = events.filter((q) => q.type === 'bat').length;
  assert.ok(n <= 400 / 60 / 0.9 + 1, 'not every frame');
});

test('the top-dresser flies a loop above the ground, and a hard enough hit brings it down', () => {
  fresh();
  const pl = props.extras.plane;
  let low = Infinity;
  for (const p of pl.path) low = Math.min(low, p.y - terrain.heightAt(p.x, p.z));
  assert.ok(low >= 6.9, `never lower than 7 m (${low.toFixed(1)})`);
  assert.ok(low < 12, 'but low enough to reach off a ramp');
  const x0 = pl.x, z0 = pl.z;
  step(120);
  assert.ok(Math.hypot(pl.x - x0, pl.z - z0) > 40, 'flying');
  assert.ok(Math.hypot(pl.collider.cx - pl.x, pl.collider.cz - pl.z) < 1e-6, 'its collider goes with it');
  hit(pl.collider, 120);
  step(2);
  const e = ev('planeDown');
  assert.ok(e && e.award.pts === 2500 && e.award.cost > 100000);
  step(60 * 14);
  assert.ok(ev('stuff', (q) => q.kind === 'plane' && q.what === 'boom'), 'and it comes down somewhere with a bang');
  assert.equal(pl.state, 'gone');
  fresh();
  assert.equal(pl.state, 'fly');
});

test('the balloon: hit the envelope and it pops; after a reset, hit the basket and off it floats', () => {
  fresh();
  const b = props.extras.balloon;
  hit(b.envelope, 20);
  step(2);
  assert.ok(ev('balloon', (e) => e.what === 'pop' && e.award.pts === 1200));
  fresh();
  hit(b.basket, 20);
  step(2);
  assert.ok(ev('balloon', (e) => e.what === 'loose' && e.award.pts === 700));
  assert.equal(events.filter((e) => e.type === 'balloon').length, 1);
});

test('flying foxes: each runs downhill, clear of the ground, from a platform the tyre can hook onto', () => {
  fresh();
  const zs = ofType('zipStart');
  assert.ok(zs.length >= 1);
  for (const o of zs) {
    const Z = o.zip;
    assert.ok(Z && Z.L > 40, 'a wire');
    assert.ok(Z.y0 - Z.y1 > 6, `drops ${(Z.y0 - Z.y1).toFixed(0)} m`);
    for (let i = 1; i < 20; i++) {
      const u = i / 20, x = Z.x0 + (Z.x1 - Z.x0) * u, z = Z.z0 + (Z.z1 - Z.z0) * u, y = Z.y0 + (Z.y1 - Z.y0) * u - 4 * Z.sag * u * (1 - u);
      assert.ok(y - terrain.heightAt(x, z) > 1.6, `wire ${(y - terrain.heightAt(x, z)).toFixed(1)} m off the ground at ${u}`);
    }
    events.length = 0;
    props.tyre = tyreAt(o.x, o.z, { speed: 8 });
    step(3);
    const e = ev('stuff', (q) => q.what === 'zone' && q.zip);
    assert.ok(e && e.zip === Z, 'the zone hands over the wire');
    props.tyre = null; step(2);
  }
});

test('electric fences: some wires are hot, and a hit on one says so', () => {
  fresh();
  const hot = props.colliders.filter((c) => c.hot);
  assert.ok(hot.length > 50, `${hot.length} hot wires`);
  assert.ok(ofType('shockSign').length >= 20, 'and signs to say so');
  const c = hot.find((q) => !q.broken);
  hit(c, 0.6, { relSpeed: 3 });
  step(2);
  const e = ev('wireHit', (q) => q.hot);
  assert.ok(e && e.award && e.award.key === 'zap' && e.award.pts > 0, 'zap');
});

test('night: possums are out only at night, and they stare', () => {
  fresh();
  const p = animal((a) => a.kind === 'possum' && a.night);
  assert.ok(p, 'a night possum');
  assert.ok(p.collider.broken, 'not about by day');
  props.setNight(true);
  assert.ok(props.night && !p.collider.broken, 'out at night');
  const t = props.tyre = tyreAt(p.x + 12, p.z, { vx: -4, vz: 0, speed: 4, onFire: true });
  step(60, () => { t.x -= 4 / 60; t.y = terrain.heightAt(t.x, t.z) + t.r; });
  assert.ok(ev('possumStare'), 'caught in the light');
  props.setNight(false);
  assert.ok(p.collider.broken);
});

test('the damage bill: what things cost adds up, the dearest is named, and it comes back from finish()', () => {
  const sc = new Scoring({ tyreId: 't', siteId: 'trig' });
  sc.onPropEvent('stuff', { kind: 'weddingCake', id: 'c1', name: 'Wedding cake', cost: 1800, award: { key: 'weddingCake', pts: 400, hit: 'x', line: 'Wedding cakes', destructive: true } });
  sc.onPropEvent('planeDown', { kind: 'plane', id: 'plane', name: 'Top-dressing plane', award: { key: 'plane', pts: 2500, hit: 'x', line: 'Planes', destructive: true, cost: 420000 } });
  sc.onPropEvent('stuff', { kind: 'pumpkin', id: 'p1', name: 'Pumpkin', award: { key: 'pumpkin', pts: 20, hit: 'x', line: 'Pumpkins', destructive: true } });
  assert.ok(sc.bill >= 421800, `bill ${sc.bill}`);
  const r = sc.finish({ distance: 100, maxSpeed: 10, airTime: 1, maxHeight: 1 }) || sc.finish();
  assert.ok(r.bill >= 421800);
  assert.ok(r.dearest && /plane/i.test(r.dearest.name) && r.dearest.cost === 420000);
});
