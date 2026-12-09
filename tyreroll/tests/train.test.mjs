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

test('watching (two-player), the train still flings nothing by itself: the thrower\'s phone says', () => {
  fresh();
  props.puppet = true;
  try {
    const v = trains[1];
    assert.equal(v.collider.onGive(v.collider, 1, 0, 30), false);
    assert.equal(v.state, 'drive');
  } finally { fresh(); }
});
