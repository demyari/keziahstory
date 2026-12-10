// node --test tests/train.test.mjs
// The bullet train (1.28, Fuji): two shinkansen run along the embankment across the bottom of the hill, one each way.
// Nothing stops them: a tyre that meets one is flung, never the train. It always scores.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { RAIL } from '../js/world/terrain/kumano.js';
import { EDGE_WALL } from '../js/world/props/edgeWall.js';

const terrain = new Terrain(undefined, { area: 'kumano' });
const props = new Props(terrain);
const T = props.traffic;
const trains = T.list.filter((v) => v.kind === 'train');
const record = (P) => { const ev = []; P.onEvent = (type, d) => ev.push({ type, d }); return ev; };
const fresh = () => { props.reset(); props.onEvent = null; props.tyre = null; props.puppet = false; };
const touch = (v, relSpeed, nx, nz) => v.collider.onContact.call(v.collider, { relSpeed, normal: { x: nx, y: 0, z: nz } });

test('two bullet trains run the embankment, one each way, on the top of it, out of sight past the edge wall', () => {
  fresh();
  assert.equal(trains.length, 2, T.list.map((v) => v.kind).join(' '));
  assert.ok(trains.every((v) => v.collider.hx >= 30), 'a long train, not a car');
  // over three minutes: on the embankment top when in sight (within its half width of the line, at the rail's height),
  // both ways, and fast
  const seen = new Set(), dt = 1 / 10;
  let inSight = 0;
  for (let t = 0; t < 180; t += dt) {
    props.update(dt);
    for (const v of trains) {
      if (v.away) continue;
      inSight++;
      assert.ok(Math.abs(v.z - RAIL.z(v.x)) < RAIL.hw, `off the line at (${v.x.toFixed(0)}, ${v.z.toFixed(0)})`);
      assert.ok(Math.abs(v.y - RAIL.y) < 0.6, `not on the track: y ${v.y.toFixed(2)}`);
      if (Math.abs(v.x) < 600) seen.add(Math.sign(v.vx));
      // (the turn round is out of sight: a train in sight is always going full speed)
      assert.ok(Math.hypot(v.vx, v.vz) > 25, `crawling in sight at x ${v.x.toFixed(0)}`);
    }
  }
  assert.ok(inSight > 0, 'never in sight');
  assert.deepEqual([...seen].sort(), [-1, 1], 'both ways');
  // and the turn happens beyond the wall, the whole train past it
  assert.ok(trains.every((v) => v.route.len > 2 * (EDGE_WALL.gate + v.collider.hx)), 'the line runs on past the wall');
});

test('nothing stops the bullet train: the tyre is flung, the train never breaks, and it always scores', () => {
  fresh();
  const ev = record(props);
  const v = trains[0];
  // somewhere in sight
  for (let i = 0; i < 2000 && (v.away || Math.abs(v.x) > 500); i++) props.update(0.1);
  assert.ok(!v.away);
  props.tyre = { x: v.x - v.dz * 2, y: v.y + 0.5, z: v.z + v.dx * 2, r: 0.35, vx: 0, vz: 0, speed: 0 };
  // a hit as hard as any (it would blow up a car), and the give-way the physics asks for
  touch(v, 30, v.dz, -v.dx);
  assert.equal(v.collider.onGive(v.collider, 1, 0, 30), false, 'it does not give way');
  props.update(0.02);
  assert.equal(v.state, 'drive', 'still running');
  assert.equal(v.collider.broken, false);
  assert.ok(!ev.some((e) => e.d.what === 'wreck' || e.d.what === 'boom'), 'no wreck');
  const hit = ev.find((e) => e.type === 'traffic' && e.d.what === 'honk');
  assert.ok(hit, 'it hit the tyre');
  assert.ok(hit.d.ky >= 8, `flung up: ky ${hit.d.ky}`);
  assert.ok(Math.hypot(hit.d.kx, hit.d.kz) >= 20, `flung away: ${Math.hypot(hit.d.kx, hit.d.kz).toFixed(1)} m/s`);
  assert.ok(hit.d.train, 'told it was the train (its own horn)');
  assert.equal(hit.d.award && hit.d.award.key, 'trainHit');
  // the train coming into a still tyre scores too (a car only scores when the tyre did the hitting)
  fresh();
  const ev2 = record(props);
  props.update(0.02);
  touch(v, 0.5, v.dz, -v.dx);
  props.update(0.02);
  const hit2 = ev2.find((e) => e.d.what === 'honk');
  assert.ok(hit2 && hit2.d.award && hit2.d.award.key === 'trainHit', 'scored when the train did the hitting');
  props.onEvent = null;
});

test('a train that has hit the tyre is passed through for the rest of its pass only, then solid again (and on a new round)', () => {
  // (review of 1.28: the old check here, that onGive says no while watching, could not fail: it says no whatever)
  fresh();
  const v = trains[1];
  for (let i = 0; i < 2000 && (v.away || Math.abs(v.x) > 500); i++) props.update(0.1);
  props.tyre = { x: v.x, y: v.y + 0.5, z: v.z, r: 0.35, vx: 0, vz: 0, speed: 0 };
  touch(v, 5, v.dz, -v.dx);
  props.update(0.02);
  assert.equal(v.collider.ghost, true, 'passed through once it has hit');
  const pass = (2 * v.collider.hx) / v.speed;
  props.update(Math.min(0.05, pass / 4));
  assert.equal(v.collider.ghost, true, 'still, while it goes by');
  for (let t = 0; t < pass + 1.5; t += 0.05) props.update(0.05);
  assert.equal(v.collider.ghost, false, 'solid again once it has gone by');
  touch(v, 5, v.dz, -v.dx); props.update(0.02);
  assert.equal(v.collider.ghost, true);
  fresh();
  assert.equal(v.collider.ghost, false, 'a new round starts it solid');
});

// review (1.28): a tyre lying still in the train's lane was pinned under the train's box for the whole pass and paid
// twice. Run the real tyre physics: the train must throw it clear, once, and pay once.
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';

test('a tyre lying in the lane is thrown clear by the train, once, and paid once', () => {
  fresh();
  const v = trains[0];
  let t0 = 0;
  for (; t0 < 600; t0 += 0.05) { T._place(v, t0); if (!v.away && v.vx > 0 && v.x > -400 && v.x < -380) break; }
  assert.ok(t0 < 600, 'found the train going east');
  T.t = t0;
  for (const w of T.list) T._place(w, t0);
  props._rebuildDynamic();
  // in its lane (left of the way it goes: -z), 120 m ahead
  const x = v.x + 120, z = RAIL.z(x) - 2.2;
  const b = new TyreBody(buildWheelSpec('car', 'carAlloy', 1));
  b.applyThrow({ power: 0.2, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 0, position: { x, y: terrain.heightAt(x, z), z }, heading: 0, terrain });
  b.kick(-b.velocity.x, 0, -b.velocity.z);
  const ts = { x, y: 0, z, r: 0.4, vx: 0, vz: 0, speed: 0 };
  props.tyre = ts;
  const hits = [];
  props.onEvent = (type, d) => { if (type === 'traffic' && d.what === 'honk') { hits.push(d); b.kick(d.kx, d.ky, d.kz); } };
  const dt = 1 / 60;
  let maxOff = 0, maxUp = 0, maxSpeed = 0;
  try {
    for (let i = 0; i < 8 / dt; i++) {
      b.step(dt, terrain, props);
      ts.x = b.position.x; ts.y = b.position.y; ts.z = b.position.z; ts.vx = b.velocity.x; ts.vz = b.velocity.z; ts.speed = Math.hypot(ts.vx, ts.vz);
      props.update(dt);
      if (hits.length) {
        maxOff = Math.max(maxOff, Math.abs(b.position.z - RAIL.z(b.position.x)));
        maxUp = Math.max(maxUp, b.position.y - RAIL.y);
        maxSpeed = Math.max(maxSpeed, Math.hypot(b.velocity.x, b.velocity.z));
      }
    }
  } finally { props.onEvent = null; props.tyre = null; }
  assert.ok(hits.length >= 1, 'the train hit it');
  assert.equal(hits.filter((d) => d.award).length, 1, `paid ${hits.filter((d) => d.award).length} times`);
  assert.ok(maxSpeed > 25, `thrown, not pinned: fastest ${maxSpeed.toFixed(1)} m/s after the hit`);
  assert.ok(maxUp > 2, `thrown up: ${maxUp.toFixed(2)} m over the rail`);
  assert.ok(maxOff > RAIL.hw + 2, `thrown off the track: ${maxOff.toFixed(1)} m from the line`);
});

// review (1.28): both trains share the line and speed; with a free start each, 3% of rounds drew them through each other
test('the two trains never run inside each other, and pass going opposite ways, whatever the round seed', () => {
  fresh();
  const [a, b] = trains;
  let opposite = 0, rounds = 0;
  for (let s = 1; s <= 400; s++) {
    T.setSeed(s * 7919);
    let sawOpp = false;
    for (let t = 0; t < 150; t += 0.5) {
      T._place(a, t); T._place(b, t);
      if (a.away || b.away) continue;
      if (Math.sign(a.vx) === Math.sign(b.vx)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 2 * a.collider.hx + 20, `seed ${s * 7919}: the trains run inside each other at t ${t}`);
      else sawOpp = true;
    }
    rounds++; if (sawOpp) opposite++;
  }
  assert.ok(opposite / rounds > 0.9, `both in sight going opposite ways in only ${opposite} of ${rounds} rounds`);
  fresh();
});
