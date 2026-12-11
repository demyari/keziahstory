// node --test tests/traffic.test.mjs
// Moving life (1.17): cars and a ute on the sealed road, the farmer's quad and ute on the farm track, boats on the sea
// and the harbour (traffic.js), and people on the west beach (beach.js). Hit hard they blow up and the driver goes
// flying; nudged, they honk and shove the tyre off. Two-player: the watcher's traffic follows the thrower's clock and
// is told what blew up, never deciding by itself.
import { EDGE_WALL } from '../js/world/props/edgeWall.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { TRAFFIC_HARD, VEHICLE } from '../js/world/props/traffic.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';
import { Scoring } from '../js/game/scoring.js';
import { cleanEvent } from '../js/net/playout.js';
import { outcomeOf, cleanOutcome, applyOutcome, hillEvent, trafficClock } from '../js/net/propSync.js';
import { brokenOn } from '../js/net/propState.js';

const terrain = new Terrain();
const props = new Props(terrain);
const T = props.traffic;
const land = (v) => !v.S.boat;
const roadDist = (x, z, road) => {
  let best = Infinity;
  const p = road.pts;
  for (let i = 0; i + 1 < p.length; i++) {
    const ax = p[i].x, az = p[i].z, bx = p[i + 1].x - ax, bz = p[i + 1].z - az, l2 = bx * bx + bz * bz || 1;
    const u = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / l2));
    best = Math.min(best, Math.hypot(x - ax - bx * u, z - az - bz * u));
  }
  return best;
};
const sealed = props.roads.filter((r) => r.sealed), track = props.roads.filter((r) => !r.sealed);
const record = (P) => { const ev = []; P.onEvent = (type, d) => ev.push({ type, d }); return ev; };
const drive = (P, secs, dt = 1 / 30) => { for (let t = 0; t < secs; t += dt) P.update(dt); };
const fresh = () => { props.reset(); props.onEvent = null; props.tyre = null; props.puppet = false; };

test('there is traffic: cars on the sealed road, the farmer on the track, boats on the water, people on the sand', () => {
  fresh();
  const kinds = T.list.map((v) => v.kind);
  assert.ok(kinds.filter((k) => k === 'car').length >= 3, kinds.join(' '));
  assert.ok(kinds.includes('quad'), 'a farmer on a quad');
  assert.ok(T.list.filter((v) => v.S.boat).length >= 4, 'boats');
  for (const v of T.list) {
    if (v.S.boat) for (let s = 0; s < v.route.len; s += 10) assert.ok(terrain.heightAt(...at(v.route, s)) < props.waterLevel - 1, `${v.kind} on water`);
  }
  const people = props.animals.list.filter((a) => a.award && a.award.key === 'beachgoer');
  assert.ok(people.length >= 15, `${people.length} beachgoers`);
  for (const a of people) {
    const h = terrain.heightAt(a.x, a.z);
    assert.ok(h > props.waterLevel - 0.2 && h < props.waterLevel + 12, `on the sand, not in the sea or up the hill (${h.toFixed(1)})`);
    assert.ok(a.x < -700, 'the west beach');
  }
  // every vehicle has a solid box that can be hit and that does not score by itself
  for (const v of T.list) { assert.equal(v.collider.kind, 'traffic'); assert.equal(v.collider.award, false); assert.equal(v.collider._veh, v); }
});

function at(r, s) {
  // (a point on a route: the same sum as traffic.js routeAt, done by hand from its points)
  let acc = 0;
  for (let i = 0; i + 1 < r.pts.length; i++) {
    const a = r.pts[i], b = r.pts[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z);
    if (acc + l >= s) { const u = l ? (s - acc) / l : 0; return [a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u]; }
    acc += l;
  }
  const e = r.pts[r.pts.length - 1];
  return [e.x, e.z];
}

test('two minutes of driving: on the road, in a lane, clear of anything solid, and the boats stay afloat', () => {
  fresh();
  const out = [];
  let moved = 0, turned = 0, hid = 0;
  const start = T.list.map((v) => [v.x, v.z]), yaw0 = T.list.map((v) => v.yaw);
  for (let f = 0; f < 120 * 10; f++) {
    props.update(0.1);
    for (const v of T.list) {
      assert.ok(Number.isFinite(v.x + v.y + v.z + v.yaw), 'finite');
      // never spun round on the spot in a frame: at the end of a road it swings round over a few seconds
      const dy = Math.abs(((v.yaw - yaw0[v.idx]) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
      assert.ok(dy < 0.35, `${v.kind} turned ${dy.toFixed(2)} rad in 0.1 s at ${v.x.toFixed(0)},${v.z.toFixed(0)}`);
      if (dy > 0.05 && !v.S.boat) turned++;
      yaw0[v.idx] = v.yaw;
      // past the edge of the map: out of sight, and its box out of reach
      if (v.away) { hid++; assert.equal(v.mesh.visible, false); assert.ok(v.collider.cy < -1000); }
      else assert.equal(v.mesh.visible, true);
      if (v.S.boat) { assert.ok(terrain.heightAt(v.x, v.z) < props.waterLevel - 0.5, `${v.kind} aground at ${v.x.toFixed(0)},${v.z.toFixed(0)}`); continue; }
      const roads = v.lane ? sealed : track;
      const d = Math.min(...roads.map((r) => roadDist(v.x, v.z, r)));
      assert.ok(d < (v.lane ? 2.6 : 1.5), `${v.kind} ${d.toFixed(2)} m off its road`);
      assert.ok(Math.abs(v.y - terrain.heightAt(v.x, v.z)) < 0.35, 'on the ground (standing on its wheels: see the four-wheels test)');
      // nothing solid in its way (fences, the tanker, buildings): its middle is never inside another box. (Gone from sight
      // into a gateway in the edge wall, it is off the map: it drives on through the wall to the end of its road and back.)
      if (f % 5 || v.away) continue;
      assert.ok(Math.abs(v.x) < EDGE_WALL.gate && Math.abs(v.z) < EDGE_WALL.gate, `${v.kind} seen past the gateway at ${v.x.toFixed(1)},${v.z.toFixed(1)}`);
      const k = props.queryColliders(v.x, v.z, 2, out);
      for (let j = 0; j < k; j++) {
        const c = out[j];
        if (c === v.collider || c.type !== 'box' || c.kind === 'traffic' || c.broken || Math.max(c.hx, c.hz) < 1.2 || /gate/i.test(c.kind || '')) continue;
        const cs = Math.cos(c.yaw || 0), sn = Math.sin(c.yaw || 0), rx = v.x - c.cx, rz = v.z - c.cz;
        assert.ok(!(Math.abs(rx * cs - rz * sn) < c.hx && Math.abs(rx * sn + rz * cs) < c.hz), `${v.kind} drove into ${c.kind || c.name} at ${v.x.toFixed(1)},${v.z.toFixed(1)}`);
      }
    }
  }
  T.list.forEach((v, i) => { moved += Math.hypot(v.x - start[i][0], v.z - start[i][1]) > 20; });
  assert.ok(moved >= T.list.length - 1, `they move (${moved} of ${T.list.length})`);
  assert.ok(turned > 0 && hid > 0, `some turned round (${turned}) and some went off the map (${hid})`);
  // the collider goes where the vehicle is drawn
  // (its middle sits S.y up the body's own up axis, so a tipped vehicle's is a little off its wheels' point: exactly where is
  // checked by 'a vehicle tipped on a hill is solid where it is drawn')
  for (const v of T.list) {
    const off = v.S.y * (Math.abs(Math.sin(v.pitch || 0)) + Math.abs(Math.sin(v.roll || 0))) + 1e-9;
    assert.ok(Math.hypot(v.collider.cx - v.x, v.collider.cz - v.z) <= off); assert.equal(v.mesh.position.x, v.x);
  }
});

test('where they are is a sum of the roll and the clock: the same on two phones, different on another roll', () => {
  fresh();
  const B = new Props(terrain);
  props.shuffle(12345); B.shuffle(12345);
  T.setClock(37.5); B.traffic.setClock(37.5);         // (more than 3 s out: both snap to it)
  props.update(0.02); B.update(0.02);
  T.list.forEach((v, i) => { const w = B.traffic.list[i]; assert.ok(Math.hypot(v.x - w.x, v.z - w.z) < 1e-9, v.kind); });
  B.shuffle(999); B.traffic.setClock(37.5);
  B.update(0.02);
  const same = T.list.filter((v, i) => Math.hypot(v.x - B.traffic.list[i].x, v.z - B.traffic.list[i].z) < 1).length;
  assert.ok(same <= 1, 'another roll puts them somewhere else');
  // a watcher a second behind catches up smoothly (no jump) and agrees within a couple of seconds
  B.shuffle(12345); B.traffic.reset(); props.traffic.reset();
  drive(props, 5); drive(B, 4.4);
  assert.ok(T.t - B.traffic.t > 0.5 && T.t - B.traffic.t < 1, 'a little behind (less than the jump)');
  const v = B.traffic.list[0];
  let px = v.x, pz = v.z, jump = 0;
  for (let f = 0; f < 120; f++) {
    props.update(1 / 30);
    hillEvent(B, cleanEvent({ e: 'v', k: f, t: trafficClock(props) }), true, null, { told: 0, refused: 0 });
    B.update(1 / 30);
    jump = Math.max(jump, Math.hypot(v.x - px, v.z - pz)); px = v.x; pz = v.z;
  }
  assert.ok(Math.abs(T.t - B.traffic.t) < 0.05, `caught up (${(T.t - B.traffic.t).toFixed(3)} s)`);
  assert.ok(jump < v.speed * 1.6 / 30 + 0.05, `no jump: ${jump.toFixed(2)} m in a frame`);
  // not while the tyre is not away, and never a silly clock
  const t0 = B.traffic.t;
  hillEvent(B, { e: 'v', k: 1, t: t0 + 100 }, false, null, {});
  B.update(0.001);
  assert.ok(Math.abs(B.traffic.t - t0) < 0.01);
  for (const t of [-1, 36001, NaN, '5', null, Infinity]) assert.equal(cleanEvent({ e: 'v', k: 1, t }), null, String(t));
  assert.equal(B.traffic.setClock(-5), false);
  assert.equal(B.traffic.setClock(Infinity), false);
});

/** Put a vehicle somewhere it can be hit: freeze the clock by hand and touch its box as physics would. */
function touch(v, relSpeed, nx, nz) { v.collider.onContact.call(v.collider, { relSpeed, normal: { x: nx, y: 0, z: nz } }); }

test('a nudge gets a honk and a shove off the road; a hard hit blows it up and throws the driver clear', () => {
  fresh();
  const ev = record(props);
  const v = T.list.find((w) => w.kind === 'car');
  props.update(0.02);
  props.tyre = { x: v.x - v.dz * 2, y: v.y + 0.5, z: v.z + v.dx * 2, r: 0.35, vx: 0, vz: 0, speed: 0 };
  touch(v, 3, v.dz, -v.dx);
  props.update(0.02);
  const honk = ev.find((e) => e.type === 'traffic' && e.d.what === 'honk');
  assert.ok(honk, 'honked');
  assert.equal(v.state, 'drive', 'a nudge does not wreck it');
  // the shove sends the tyre away from the car (the normal points from the tyre into the car)
  assert.ok(honk.d.kx * -v.dz + honk.d.kz * v.dx > 4, 'pushed away');
  assert.ok(honk.d.ky > 0 && honk.d.award && honk.d.award.key === 'honked');
  // the horn cools down: touching it again at once does nothing new
  touch(v, 3, v.dz, -v.dx); props.update(0.02);
  assert.equal(ev.filter((e) => e.d.what === 'honk').length, 1);
  // honks score twice and then only shove
  for (let i = 0; i < 3; i++) { drive(props, 1.7); touch(v, 3, v.dz, -v.dx); props.update(0.02); }
  const honks = ev.filter((e) => e.d.what === 'honk');
  assert.equal(honks.length, 4);
  assert.equal(honks.filter((e) => e.d.award).length, 2, 'only the first two honks score');

  // hitting the back of a car going away from the tyre at nearly the same speed is a nudge
  touch(v, v.speed + 3, v.dx, v.dz); props.update(0.02);
  assert.equal(v.state, 'drive', 'caught up from behind: a nudge');
  ev.length = 0;
  touch(v, TRAFFIC_HARD + 3, -v.dz, v.dx);          // (into its side: the car is not drawing away from the tyre)
  props.update(0.02);
  const what = ev.map((e) => e.type + ':' + e.d.what);
  assert.deepEqual(what.sort(), ['stuff:boom', 'traffic:fly', 'traffic:wreck'].sort());
  assert.equal(v.collider.broken, true);
  assert.equal(v.state, 'wreck');
  const boom = ev.find((e) => e.type === 'stuff').d;
  assert.ok(boom.boom === VEHICLE.car.boom && boom.fire === true, 'a car bang shoves and lights the tyre like a drum');
  // it scores: the car, and the driver going flying
  const s = new Scoring({ tyreSpec: buildWheelSpec('car', 'steel', 1), site: props.sites[0] });
  s.startThrow?.();
  const got = ev.map((e) => s.onPropEvent(e.type, e.d)).filter(Boolean);
  assert.ok(got.some((a) => a.kind === VEHICLE.car.award.key), JSON.stringify(got.map((a) => a.kind)));
  assert.ok(got.some((a) => a.kind === 'driverFly'));
  // it flies, comes down once or twice and lies there on its roof; the driver lands, lies there a moment, and gets up
  let sawDown = false;
  for (let t = 0; t < 8; t += 1 / 30) { props.update(1 / 30); if (v.dState === 'down') sawDown = true; }
  assert.equal(v.state, 'dead');
  assert.ok(Math.abs(v.y - terrain.heightAt(v.x, v.z) - (v.S.y + v.S.hy)) < 1e-6, "upside down, its roof on the ground");
  assert.ok(sawDown, 'the driver lay on the ground for a moment');
  assert.equal(v.dState, 'up', 'then got up: thrown, not hurt');
  assert.ok(Math.abs(v.dy - Math.max(terrain.heightAt(v.dx0, v.dz0), props.waterLevel || 0)) < 0.02, 'standing on the ground');
  assert.ok(Math.abs(v.driver.rotation.x) < 1e-6 && Math.abs(v.driver.rotation.z) < 1e-6, 'upright');
  v.driver.geometry.computeBoundingBox();
  assert.ok(v.driver.geometry.boundingBox.max.y > 1.6, 'a standing figure, not the seated one');
  // hit again it does nothing more
  ev.length = 0; touch(v, 20, 1, 0); props.update(0.02);
  assert.equal(ev.length, 0);
  // a new roll puts it all back
  props.reset();
  assert.equal(v.state, 'drive'); assert.equal(v.collider.broken, false); assert.equal(v.dState, 'in'); assert.equal(v.honks, 0);
  assert.equal(v.mesh.visible, true);
  v.driver.geometry.computeBoundingBox();
  assert.ok(v.driver.geometry.boundingBox.max.y < 1.6, 'back in the seat');
  // (review: a driver thrown into the sea floats there, lying; nobody stands up on the water)
  const sea = { x: 0, z: -950 };
  assert.ok(terrain.heightAt(sea.x, sea.z) < (props.waterLevel || 0) - 1, 'that spot is sea');
  v.dState = 'down'; v.dt = 0; v.dx0 = sea.x; v.dz0 = sea.z; v.dy = props.waterLevel || 0;
  for (let t = 0; t < 5; t += 1 / 30) props.update(1 / 30);
  assert.equal(v.dState, 'down', 'still lying on the water');
});

test('a boat sinks instead of lying on its roof, and does not light anything', () => {
  fresh();
  const ev = record(props);
  const v = T.list.find((w) => w.kind === 'yacht');
  props.update(0.02);
  touch(v, 15, 0, 1);
  props.update(0.02);
  const boom = ev.find((e) => e.type === 'stuff').d;
  assert.equal(boom.fire, false);
  assert.ok(ev.find((e) => e.d.what === 'wreck').d.award.key === 'yachtBoom');
  drive(props, 10);
  assert.equal(v.state, 'sink');
  assert.equal(v.mesh.visible, false, 'gone under');
  assert.ok(v.y < props.waterLevel - 1);
  fresh();
  assert.equal(v.mesh.visible, true);
});

test('two-player: the watcher never blows anything up by itself, and is told what did', () => {
  fresh();
  const B = new Props(terrain);
  B.puppet = true;
  const evB = record(B);
  const ev = record(props);
  props.update(0.02); B.update(0.02);
  const v = T.list.find((w) => w.kind === 'quad'), w = B.traffic.list[v.idx];
  touch(w, 30, 1, 0); B.update(0.02);
  assert.equal(w.state, 'drive', 'a puppet only honks');
  assert.ok(!evB.some((e) => e.d.what === 'wreck' || e.type === 'stuff'));
  touch(v, 30, 0.6, 0.8); props.update(0.02);
  const sent = ev.map((e) => outcomeOf(e.type, e.d)).filter(Boolean);
  assert.equal(sent.length, 1, 'one message: the wreck (the bang and the driver follow from it)');
  const msg = cleanOutcome(JSON.parse(JSON.stringify(sent[0])));
  assert.deepEqual(msg.ty + msg.w, 'ewreck');
  const stats = { told: 0, refused: 0 };
  evB.length = 0;
  assert.equal(applyOutcome(B, msg, stats), true);
  assert.equal(applyOutcome(B, msg, stats), false, 'only once');
  B.update(0.001);
  assert.equal(w.state, 'wreck');
  assert.deepEqual(brokenOn(B).extras, brokenOn(props).extras);
  assert.deepEqual(brokenOn(B).extras, ['traffic:' + v.idx]);
  // the watcher sees and hears it, but nobody there scores for it
  const told = evB.filter((e) => e.d.what === 'wreck' || e.d.what === 'fly' || e.type === 'stuff');
  assert.equal(told.length, 3);
  for (const e of told) assert.ok(e.d.told, `${e.type}:${e.d.what} is told (main.js scores nothing told)`);
  for (const e of told) if (e.type === 'traffic') assert.ok(!e.d.award, `${e.d.what} carries no award`);
  // a wreck message about something that is not a vehicle is refused
  const fence = props.colliders.find((c) => c.type === 'wire');
  assert.equal(applyOutcome(B, cleanOutcome({ ty: 'e', id: fence.id, w: 'wreck', a: [1, 0] }), stats), false);
  assert.equal(applyOutcome(B, cleanOutcome({ ty: 'e', id: 999999, w: 'wreck', a: [1, 0] }), stats), false);
  // when the turn passes, a wreck still burning was the other player's: hitting it scores nobody
  props.disownFires();
  assert.equal(v.ns, true);
});

test('a real tyre: rolled gently into a car it is honked at; thrown hard into one it blows up', () => {
  const spec = buildWheelSpec('car', 'steel', 1);
  const hit = (speed) => {
    fresh();
    const ev = record(props);
    const v = T.list.find((w) => w.kind === 'car');
    props.update(0.02);
    // stop the traffic where it is (the clock runs backwards as fast as it goes forwards)
    const t0 = T.t;
    // start 6 m to the side of the car, rolling straight at its door
    const sx = -v.dz, sz = v.dx;                  // (its right)
    const body = new TyreBody(spec);
    const x = v.x + sx * 6, z = v.z + sz * 6;
    body.warp(x, terrain.heightAt(x, z) + body.R + 0.05, z, -sx, -sz, speed);
    for (let f = 0; f < 90; f++) {
      body.step(1 / 60, terrain, props);
      T.t = t0;                                    // (the car stands still for this)
      props.tyre = { x: body.position.x, y: body.position.y, z: body.position.z, r: body.R, vx: body.velocity.x, vz: body.velocity.z, speed: Math.hypot(body.velocity.x, body.velocity.z) };
      props.update(1 / 60);
      if (ev.some((e) => e.type === 'traffic')) break;
    }
    return { v, ev, body };
  };
  const soft = hit(4);
  assert.ok(soft.ev.some((e) => e.d.what === 'honk'), soft.ev.map((e) => e.type + ':' + e.d.what).join() || 'nothing happened');
  assert.equal(soft.v.state, 'drive');
  const hard = hit(14);
  assert.ok(hard.ev.some((e) => e.d.what === 'wreck'), hard.ev.map((e) => e.type + ':' + e.d.what).join() || 'nothing happened');
  assert.equal(hard.v.state, 'wreck');
  fresh();
});

// ---------------------------------------------------------------------------------------------- review findings (1.17b)
import * as THREE from '../vendor/three.module.min.js';

test('a car that runs into a tyre lying in its road honks and shoves it: the tyre did not hit it (any frame rate)', () => {
  const spec = buildWheelSpec('car', 'steel', 1);
  for (const fps of [60, 30, 20]) {
    fresh();
    const ev = record(props);
    props.update(0.02);
    const v = T.list.find((w) => w.kind === 'car' && !w.away && Math.hypot(w.vx, w.vz) > 1 && Math.abs(w.x) < 900);
    const x = v.x + v.dx * 12, z = v.z + v.dz * 12;
    const body = new TyreBody(spec);
    body.warp(x, terrain.heightAt(x, z) + body.R + 0.02, z, v.dz, -v.dx, 0.01);
    let touched = false;
    for (let f = 0; f < fps * 3 && v.state === 'drive'; f++) {
      body.step(1 / fps, terrain, props);
      props.tyre = { x: body.position.x, y: body.position.y, z: body.position.z, r: body.R, vx: body.velocity.x, vz: body.velocity.z };
      props.update(1 / fps);
      if (ev.some((e) => e.type === 'traffic')) touched = true;
    }
    assert.ok(touched, `${fps} fps: the car reached the tyre`);
    assert.equal(v.state, 'drive', `${fps} fps: ${ev.map((e) => e.type + ':' + e.d.what).join(' ')}`);
    assert.ok(ev.some((e) => e.d.what === 'honk'), `${fps} fps: honked`);
    assert.ok(!ev.some((e) => e.d.what === 'honk' && e.d.award), `${fps} fps: the player did nothing, so it scores nothing`);
  }
  fresh();
});

test('two-player: a wreck the watcher is told of lights nothing there (the thrower says what caught fire)', () => {
  fresh();
  const B = new Props(terrain);
  B.puppet = true;
  B.update(0.02);
  const w = B.traffic.list.find((v) => v.kind === 'car');
  const it = B.fire.items.find((i) => !i.lit && !i.burnt && !i.gone);
  w.x = it.x + 3; w.z = it.z;
  const before = B.fire.items.filter((i) => i.lit).length;
  assert.equal(applyOutcome(B, cleanOutcome({ ty: 'e', id: w.collider.id, w: 'wreck', a: [1, 0] }), { told: 0, refused: 0 }), true);
  B.update(0.02);
  assert.equal(B.fire.items.filter((i) => i.lit).length, before);
});

test('a wreck lies on its roof on top of the ground, and the driver lies on it, not in it', () => {
  const box = new THREE.Box3();
  for (const kind of ['car', 'ute', 'quad']) {
    fresh();
    const v = T.list.find((w) => w.kind === kind && !w.away);
    props.update(0.02);
    touch(v, 15, -v.dz, v.dx);
    drive(props, 10);
    assert.equal(v.state, 'dead', kind);
    v.mesh.updateMatrixWorld(true);
    box.setFromObject(v.mesh);
    const g = terrain.heightAt(v.x, v.z);
    assert.ok(box.min.y > g - 0.35 && box.max.y > g + 0.8, `${kind}: from ${(box.min.y - g).toFixed(2)} to ${(box.max.y - g).toFixed(2)} m above the ground`);
    v.driver.updateMatrixWorld(true);
    box.setFromObject(v.driver);
    const gd = terrain.heightAt(v.dx0, v.dz0);
    assert.ok(box.min.y > gd - 0.15, `${kind} driver: ${(box.min.y - gd).toFixed(2)} m`);
  }
  fresh();
});

test('vehicles never drive through each other, going the same way or meeting round the tanker', () => {
  // (where they are is a sum of the seed and the clock: every place over a whole cycle of the road, for many seeds)
  const B = new Props(terrain);
  const TR = B.traffic, L = TR.list;
  const road = L.find((v) => v.lane).route, V = L.find((v) => v.lane).speed;
  const cycle = (2 * road.len + 2 * V * 3) / V;
  let worst = Infinity, at = '';
  for (let seed = 1; seed <= 60; seed++) {
    TR.setSeed(seed * 7919);
    for (let t = 0; t < cycle; t += 0.1) {
      for (const v of L) TR._place(v, t);
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
        const a = L[i], b = L[j];
        if (a.away || b.away) continue;
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d < worst) { worst = d; at = `seed ${seed}, ${t.toFixed(1)} s: ${a.kind} and ${b.kind} at ${a.x.toFixed(0)},${a.z.toFixed(0)}`; }
      }
    }
  }
  assert.ok(worst > 3, `closest ${worst.toFixed(2)} m (${at})`);
});

test('rolling into an oncoming car: the two speeds add up (a slow tyre and a fast car is a hard hit)', () => {
  fresh();
  props.update(0.02);
  const v = T.list.find((w) => w.kind === 'car' && !w.away && Math.hypot(w.vx, w.vz) > 1);
  // the tyre at 6 m/s head-on: the normal (tyre into car) points against the car's way
  touch(v, 6, -v.dx, -v.dz);
  props.update(0.02);
  assert.equal(v.state, 'wreck', 'closing at 22 m/s');
  fresh();
  props.update(0.02);
  // but a tyre barely moving (1 m/s) that the car runs into is still the car's doing
  touch(v, 1, -v.dx, -v.dz);
  props.update(0.02);
  assert.equal(v.state, 'drive');
  fresh();
});

test('every player gets the honk points: a turn passing starts them again', () => {
  fresh();
  const v = T.list.find((w) => w.kind === 'car');
  v.honks = 2;
  props.disownFires();
  assert.equal(v.honks, 0);
  fresh();
});

// (1.34, the owner's spec: moving traffic follows the road's pitch only and is never leant over sideways (roll 0), and
// no bumper is buried. Where a road falls away across a bend, the downhill wheels stand off the road by that fall:
// the test holds each wheel to its own axle's cross-fall, so no wheel floats for any other reason)
test('road vehicles stand on the road on a hill: tipped with it, never leant over, nothing buried', () => {
  fresh();
  let worst = 0, worstWhat = '', steep = 0, rolled = 0, rest = 0, restWhat = '';
  for (let t = 0; t < 240; t += 0.7) {
    T.t = t;
    for (const v of T.list) {
      if (!land(v)) continue;
      T._place(v, t); T._write(v);
      if (v.away) continue;
      v.mesh.updateMatrixWorld(true);
      rolled = Math.max(rolled, Math.abs(v.roll || 0), Math.abs(v.mesh.rotation.x));
      const S = v.S, a = S.hx * 0.66, b = S.hz * 0.9;
      const at = (lx, ly, lz) => v.mesh.localToWorld(Object.assign(v.mesh.position.clone(), { x: lx, y: ly, z: lz }));
      const ground = (lx, ly, lz) => { const p = at(lx, ly, lz); return p.y - terrain.heightAt(p.x, p.z); };
      // the bottoms of the four wheels: none under the road; each off it by no more than its axle's own cross-fall
      let low = Infinity;
      for (const lx of [a, -a]) {
        const dL = ground(lx, 0, b), dR = ground(lx, 0, -b);
        const pL = at(lx, 0, b), pR = at(lx, 0, -b), fall = Math.abs(terrain.heightAt(pL.x, pL.z) - terrain.heightAt(pR.x, pR.z));
        for (const [d, lz] of [[dL, b], [dR, -b]]) {
          low = Math.min(low, d);
          const over = d < 0 ? -d : Math.max(0, d - 0.03 - fall - 0.12);
          if (over > Math.abs(worst)) { worst = d < 0 ? d : over; worstWhat = `${v.kind} wheel (${lx.toFixed(1)}, ${lz.toFixed(1)}) ${d.toFixed(2)} m off the road (axle cross-fall ${fall.toFixed(2)} m) at t ${t.toFixed(1)}`; }
        }
      }
      // and it rests on the road: its lowest wheel is on it
      if (low - 0.03 > rest) { rest = low - 0.03; restWhat = `${v.kind}: lowest wheel ${low.toFixed(2)} m over the road at t ${t.toFixed(1)}`; }
      // and the nose and tail stay above the road
      for (const lx of [S.hx, -S.hx]) { const d = ground(lx, 0.25, 0); if (d < 0) { worst = Math.min(worst, d); worstWhat = `${v.kind} end buried ${d.toFixed(2)} m`; } }
      steep = Math.max(steep, Math.abs(v.pitch || 0));
    }
  }
  assert.ok(Math.abs(worst) < 0.05, worstWhat);
  assert.ok(rest < 0.12, restWhat);
  assert.equal(rolled, 0, 'never leant over sideways');
  assert.ok(steep > 0.05, `the roads do go up and down (steepest pitch ${steep.toFixed(3)} rad)`);
});

test('a vehicle tipped on a hill is solid where it is drawn: its collider tips with it', () => {
  fresh();
  let steepest = null, worst = 0;
  for (let t = 0; t < 240; t += 0.7) {
    T.t = t;
    for (const v of T.list) {
      if (!land(v)) continue;
      T._place(v, t); T._write(v);
      if (v.away) continue;
      v.mesh.updateMatrixWorld(true);
      const S = v.S, c = v.collider;
      // the collider box's eight corners against the drawn body's: box centre S.y up the body, half sizes hx hy hz
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        const drawn = v.mesh.localToWorld(v.mesh.position.clone().set(sx * S.hx, S.y + sy * S.hy, sz * S.hz));
        // the same corner from the collider's own numbers (YXZ: yaw, roll, pitch)
        const e = new v.mesh.rotation.constructor(c.roll || 0, c.yaw, c.pitch || 0, 'YXZ');
        const solid = drawn.clone().set(sx * S.hx, sy * S.hy, sz * S.hz).applyEuler(e).add(drawn.clone().set(c.cx, c.cy, c.cz));
        worst = Math.max(worst, drawn.distanceTo(solid));
      }
      if (!steepest || Math.abs(v.pitch) > Math.abs(steepest)) steepest = v.pitch;
    }
  }
  assert.ok(Math.abs(steepest) > 0.05, 'there are slopes');
  assert.ok(worst < 0.02, `collider corner ${worst.toFixed(2)} m from the drawn body's`);
});
