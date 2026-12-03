// Taking turns: the watcher's phone draws the other player's tyre from its stream, and a stand-in body follows it so
// the watcher's fences react to it. Run: node --test tests/turns.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { RampSet, launchRampDef } from '../js/world/ramps.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';
import { throwLimits } from '../js/physics/throw.js';

test('a stand-in that follows a streamed tyre breaks about the same fences as the real tyre did', () => {
  const terrain = new Terrain();
  const site = terrain.launchSites[0];
  terrain.setRamps(new RampSet(terrain, [launchRampDef(site, 0)]));
  const spec = buildWheelSpec('car', 'alloy', 0);
  const A = new Props(terrain, 1), B = new Props(terrain, 1);
  const evA = {}, evB = {};
  A.onEvent = (t) => { evA[t] = (evA[t] || 0) + 1; }; B.onEvent = (t) => { evB[t] = (evB[t] || 0) + 1; };
  // the thrower's phone: a real run, sampled 12 times a second as it is sent to the other phone
  const body = new TyreBody(spec), lim = throwLimits(spec);
  const stand = { x: site.position.x, y: terrain.heightAt(site.position.x, site.position.z), z: site.position.z };
  body.applyThrow({ power: 0.9, aimYaw: 0, loft: lim.canLift ? 0.06 : 0, tilt: 0, yawOffset: 0, spin: 0.8, position: stand, heading: site.heading, terrain });
  const stream = [];
  for (let i = 0; i < 60 * 40 && body.state !== 'stopped'; i++) {
    body.step(1 / 60, terrain, A); A.update(1 / 60);
    if (i % 5 === 0) stream.push({ t: i / 60, p: [body.position.x, body.position.y, body.position.z], q: [body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w] });
  }
  assert.ok((evA.wireBreak || 0) >= 3, `the real run breaks some wires: ${JSON.stringify(evA)}`);
  // the watcher's phone: blend between samples, velocity from the change in position, and drive the stand-in with it
  const pup = new TyreBody(spec);
  const stats0 = JSON.stringify(pup.stats.distance);
  let last = null;
  const mix = (a, b, k) => a + (b - a) * k;
  for (let f = 0; f / 60 < stream[stream.length - 1].t; f++) {
    const t = f / 60; let i = 1; while (i < stream.length - 1 && stream[i].t < t) i++;
    const s0 = stream[i - 1], s1 = stream[i], k = Math.min(1, Math.max(0, (t - s0.t) / (s1.t - s0.t)));
    const p = { x: mix(s0.p[0], s1.p[0], k), y: mix(s0.p[1], s1.p[1], k), z: mix(s0.p[2], s1.p[2], k) };
    const q = { x: mix(s0.q[0], s1.q[0], k), y: mix(s0.q[1], s1.q[1], k), z: mix(s0.q[2], s1.q[2], k), w: mix(s0.q[3], s1.q[3], k) };
    const v = last ? { x: (p.x - last.x) * 60, y: (p.y - last.y) * 60, z: (p.z - last.z) * 60 } : { x: 0, y: 0, z: 0 };
    last = p;
    pup.puppet(p, q, v);
    assert.ok(Math.abs(pup.position.x - p.x) < 1e-9 && Math.abs(pup.position.z - p.z) < 1e-9, 'it is put exactly where the stream says');
    pup.step(1 / 60, terrain, B); B.update(1 / 60);
    assert.ok([pup.position.x, pup.position.y, pup.position.z, pup.velocity.x, pup.velocity.y, pup.velocity.z].every(Number.isFinite), 'stays finite');
  }
  const real = evA.wireBreak || 0, seen = evB.wireBreak || 0;
  assert.ok(seen >= real * 0.6 && seen <= real * 1.5 + 1, `wires broken: real ${real}, watcher ${seen}`);
  assert.ok(stats0 !== undefined);
  terrain.setRamps(null);
});

test('the stand-in ignores rubbish from the stream and cannot be turned into a cannonball', () => {
  const b = new TyreBody(buildWheelSpec('car', 'alloy', 0));
  b.puppet({ x: 1, y: 2, z: 3 }, { x: 0, y: 0, z: -Math.SQRT1_2, w: Math.SQRT1_2 }, { x: 0, y: 0, z: -5 });
  const at = { ...b.position };
  b.puppet({ x: NaN, y: 2, z: 3 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0 });
  b.puppet({ x: 9, y: 2, z: 3 }, { x: 0, y: 0, z: 0, w: 0 }, { x: 0, y: 0, z: 0 });
  b.puppet({ x: 9, y: 2, z: 3 }, { x: 0, y: 0, z: 0, w: 1 }, { x: Infinity, y: 0, z: 0 });
  assert.deepEqual({ ...b.position }, at, 'bad samples change nothing');
  b.puppet({ x: 1, y: 2, z: 3 }, { x: 0, y: 0, z: 0, w: 2 }, { x: 0, y: 0, z: -5000 });
  assert.ok(Math.hypot(b.velocity.x, b.velocity.y, b.velocity.z) <= 80.001, 'speed is capped');
  assert.ok(Math.abs(Math.hypot(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w) - 1) < 1e-9, 'rotation is normalised');
});
