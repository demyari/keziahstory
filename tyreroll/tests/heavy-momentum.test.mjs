// Release Phase 1: heavy tyres carry their momentum. A 700 kg earthmover goes through a wire fence and a wooden post
// as through paper, out-rolls a bike tyre down the hill, and the Shed's tyres are thrown at their proper sizes.
// Each check here failed on the build before (1.36, commit 42ec692): numbers in docs/RELEASE-ROADMAP.md.
// Run: node --test tests/heavy-momentum.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props, WIRE } from '../js/world/props.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec, wheelModelFor, GARAGE_WHEEL_MODELS } from '../js/data/tyres.js';
import { freshProgress, shedTyre } from '../js/game/progression.js';
import { throwSelection, cleanPicks, shedSizeIndex } from '../js/game/selection.js';
import { RunEnd, slowSpeedFor } from '../js/game/runEnd.js';
import { simulateThrows } from '../tools/lib/throws.mjs';

const terrain = new Terrain();             // Awhitu
const props = new Props(terrain, 42);      // (fixed seed)

/** The selection the game throws for shed tyre `id` (equipped, default picks). */
function selFor(id, picks = cleanPicks({})) {
  const prog = { ...freshProgress(), equipped: id, owned: [`tyre:${id}`] };
  return throwSelection(prog, picks, 'trig');
}
const specFor = (id) => { const s = selFor(id); return buildWheelSpec(s.tyreId, s.rimId, s.sizeIndex); };

// ---------------------------------------------------------------- the wire fence
const wires = props.colliders.filter((c) => c.kind === 'wire');
const midOf = (c) => ({ x: (c.ax + c.bx) / 2, y: (c.ay + c.by) / 2, z: (c.az + c.bz) / 2 });
const normalOf = (c) => { const dx = c.bx - c.ax, dz = c.bz - c.az, l = Math.hypot(dx, dz); return { x: -dz / l, y: 0, z: dx / l }; };
function sevenWireSpan() {
  const sys = props.fences;
  for (const w of wires) {
    const sp = sys.spans[sys.wSpan[w._w]];
    if (sp.nWires !== 7) continue;
    const ws = wires.filter((o) => sys.spans[sys.wSpan[o._w]] === sp);
    if (ws.length === 7) return ws;
  }
  assert.fail('no 7-wire paddock fence on Awhitu');
}
/** A tyre of `mass` kg and radius R pressing into all 7 wires of one span at `speed`, by the physics contract (as in
 *  props.test.mjs): the wires are told force, penetration, the tyre's mass and its clock every 1 ms substep, and the
 *  fences are updated every 16 ms frame. Returns the speed lost and the impulse the wires took. */
function crossFence(mass, R, speed) {
  props.reset();
  const ws = sevenWireSpan(), n = normalOf(ws[0]);
  const body = { simTime: 0 };
  let v = -speed, s = R + 0.05, prev = 0, J = 0;
  for (let i = 0; i < 4000; i++) {
    const pen = R - s;
    if (pen > 0) {
      const rate = (pen - prev) / 0.001;
      for (const w of ws) {
        if (w.broken) continue;
        const F = Math.max(0, w.stiffness * pen + w.damping * rate);
        w.onContact({ force: F, impulse: F * 0.001, point: midOf(w), normal: { x: -n.x, y: 0, z: -n.z }, relSpeed: Math.max(0, rate), dt: 0.001, penetration: pen, tyreMass: mass, body });
        v += (F / mass) * 0.001; J += F * 0.001;
      }
      prev = pen;
    } else prev = 0;
    s += v * 0.001; body.simTime += 0.001;
    if (i % 16 === 15) props.update(0.016);
    if (s < -R - 0.5) break;
  }
  const broken = ws.every((w) => w.broken);
  props.reset();
  return { loss: speed + v, J, broken };
}

test('a heavy tyre crosses a 7-wire paddock fence at 15 m/s losing under 2 m/s; a road bike still breaks through', () => {
  for (const id of ['tractorLug', 'earthmover', 'dumpTruck']) {
    const s = specFor(id);
    for (const speed of [15, 4]) {
      const r = crossFence(s.mass, s.outerRadius, speed);
      assert.ok(r.broken, `${id} at ${speed} m/s: through`);
      assert.ok(r.loss < 2.0, `${id} (${s.mass.toFixed(0)} kg) at ${speed} m/s lost ${r.loss.toFixed(2)} m/s`);
      assert.ok(r.J < 450, `${id} at ${speed} m/s: the wires took ${r.J.toFixed(0)} N·s`);
    }
  }
  const bike = specFor('roadBike');
  const b = crossFence(bike.mass, bike.outerRadius, 15);
  assert.ok(b.broken && b.loss > 0, `road bike: through, losing ${b.loss.toFixed(1)} m/s`);
  assert.equal(WIRE.MAX_PASS_J, 400, 'the per-pass cap');
});

// ---------------------------------------------------------------- the wooden post
test('an earthmover snaps a wooden line post inside the contact substeps, for under 400 N·s', () => {
  props.reset();
  const post = props.colliders.find((c) => c.kind === 'post' && c._post && !c._post.strainer);
  const p = post._post;
  const hit = (mass, speed, h) => {
    props.reset();
    let v = speed, pen = 0, J = 0, i = 0;
    for (; i < 300 && !post.broken && v > 0; i++) {       // (no props.update in between: snapping must not wait for it)
      pen += v * 0.001;
      const F = 4e5 * pen;
      v -= (F / mass) * 0.001; J += F * 0.001;
      post.onContact({ force: F, impulse: F * 0.001, point: { x: post.x - 0.3, y: p.y + h, z: post.z }, normal: { x: 1, y: 0, z: 0 }, relSpeed: v, dt: 0.001, penetration: pen, tyreMass: mass });
    }
    return { broken: post.broken, J, substeps: i };
  };
  const em = specFor('earthmover');
  const r = hit(em.mass, 15, em.outerRadius);
  assert.ok(r.broken, `earthmover: the post snapped (${r.substeps} substeps, ${r.J.toFixed(0)} N·s)`);
  assert.ok(r.J < 400 && r.substeps < 16, `within the frame's substeps: ${r.substeps} ms, ${r.J.toFixed(0)} N·s`);
  // a bike wheel bumping it at a jog does not
  const bk = hit(1.1, 3, 0.33);
  assert.ok(!bk.broken, 'a 1.1 kg bike wheel at 3 m/s leaves it standing');
  props.reset();
});

// ---------------------------------------------------------------- giving way pays no more than the thing's own strength
test('a heavy tyre pays no more than a give-way thing\'s breakJ; a light tyre keeps its break-through assist', () => {
  const G = { id: 'rigid', name: 'Rigid', mu: 0.9, rollRes: 0, restitution: 0.5, stiffness: 3e6, damping: 1e4, sinkage: 0, drag: 0, isWater: false };
  const flat = { waterLevel: -1e9, heightAt: () => 0, groundAt: () => G, sample(x, z, o) { o.h = 0; o.nx = 0; o.ny = 1; o.nz = 0; o.ground = G; return o; } };
  const go = (spec, breakJ) => {
    let J = 0, gave = 0;
    const wall = { type: 'box', cx: 0, cy: 1.5, cz: -6, hx: 3, hy: 1.5, hz: 0.3, yaw: 0, material: { mu: 0.5, restitution: 0.2, stiffness: 5e6 }, mass: Infinity,
      kind: 'shed', name: 'Test shed', broken: false, giveFrac: 0.25, breakJ,
      onContact(i) { J += i.impulse > 0 ? i.impulse : i.force * i.dt; }, onGive(c) { gave++; c.broken = true; return true; } };
    const props1 = { queryColliders(x, z, r, out) { out[0] = wall; out.length = 1; return 1; } };
    const b = new TyreBody(spec);
    b.applyLaunch({ speed: 9, position: { x: 0, y: 0, z: 0 }, heading: 0, terrain: flat });
    const v0 = () => Math.hypot(b.velocity.x, b.velocity.z);
    for (let i = 0; i < 30 && b.position.z > -4; i++) b.step(1 / 60, flat, props1);
    const before = v0();
    for (let i = 0; i < 60; i++) b.step(1 / 60, flat, props1);
    return { J, gave, loss: before - v0() };
  };
  const em = go(specFor('earthmover'), 150);
  assert.equal(em.gave, 1, 'the shed gives way');
  // (1.36 charged it m (0.25 v + 0.5): ~2,770 N·s. One 1 ms substep of a 120 kN push can overshoot by ~120 N·s.)
  assert.ok(em.J < 150 * 2, `earthmover paid ${em.J.toFixed(0)} N·s for a 150 N·s shed`);
  assert.ok(em.loss < 0.6, `earthmover lost ${em.loss.toFixed(2)} m/s through it`);
  const bike = specFor('roadBike');
  const bk = go(bike, 150);
  assert.equal(bk.gave, 1, 'a bike tyre still gets through');
  assert.ok(bk.J < bike.mass * (0.25 * 9 + 0.5) * 1.3, `road bike paid ${bk.J.toFixed(1)} N·s (its own give share)`);
});

test('trees, buildings and smashable stuff say how much they take to break (breakJ)', () => {
  const tree = props.colliders.find((c) => c.kind === 'tree' && c._t && c._t.fellJ > 0);
  assert.equal(tree.breakJ, tree._t.fellJ);
  const w = props.wrecks.list[0];
  assert.ok(w.colliders.every((c) => c.breakJ === w.J));
});

// ---------------------------------------------------------------- run end
test('a heavy tyre is not "out of puff" at 3 m/s; a light one is', () => {
  assert.equal(slowSpeedFor(987), 2.2);
  assert.equal(slowSpeedFor(36), 3.0);
  assert.equal(slowSpeedFor(1.1), 4);
  const run = (mass, speed) => { const e = new RunEnd(); for (let i = 1; i <= 40 * 60; i++) { const w = e.step(1 / 60, i / 60, speed, mass); if (w) return w; } return null; };
  assert.equal(run(987, 2.9), null, 'earthmover at 2.9 m/s rolls on');
  assert.equal(run(987, 2.0), 'slow', 'earthmover at 2 m/s is done');
  assert.equal(run(1.1, 3.9), 'slow', 'road bike at 3.9 m/s is done');
  assert.equal(run(undefined, 3.9), 'slow', '(mass not given: as before)');
});

// ---------------------------------------------------------------- sizes
test('Shed tyres are thrown at their own sizes, and the .glb wheels still resolve', () => {
  assert.ok(specFor('mudder').mass > 15, `mudder ${specFor('mudder').mass.toFixed(1)} kg`);
  assert.ok(specFor('aircraft').mass > 100, `aircraft ${specFor('aircraft').mass.toFixed(1)} kg`);
  assert.ok(specFor('semiSlick').mass > 25, `semi-slick ${specFor('semiSlick').mass.toFixed(1)} kg`);
  assert.ok(specFor('forklift').mass > 50 && specFor('roadRadial').mass > 15);
  assert.ok(specFor('earthmover').mass > 900 && specFor('dumpTruck').mass > 1200 && specFor('tractorLug').mass > 300);
  for (const id of Object.keys(GARAGE_WHEEL_MODELS)) {
    const s = selFor(id);
    assert.ok(wheelModelFor(id, s.rimId), `${id} on ${s.rimId} is drawn with ${GARAGE_WHEEL_MODELS[id].model}`);
  }
  // a size picked in the shed wins; nonsense is dropped
  const picks = cleanPicks({ sizes: { mudder: 0, aircraft: 99, bogus: 1, earthmover: '2' } });
  assert.deepEqual(picks.sizes, { mudder: 0 });
  assert.equal(selFor('mudder', picks).sizeIndex, 0);
  assert.equal(selFor('aircraft', picks).sizeIndex, 2);
  assert.equal(shedSizeIndex(shedTyre('barrow'), picks), 0);
});

// ---------------------------------------------------------------- the hill
test('full-power throws from Awhitu trig: tractor, earthmover and dump truck roll far, at least as far as a bike or ute tyre', () => {
  const site = terrain.launchSites.find((s) => s.id === 'trig');
  const ids = ['tractorLug', 'earthmover', 'dumpTruck', 'roadBike', 'roadRadial'];
  const wheels = ids.map((id) => { const s = selFor(id); return [s.tyreId, s.rimId, s.sizeIndex]; });
  const runs = simulateThrows(terrain, props, site, { wheels, aims: [0], powers: [1], seconds: 120 });
  props.reset();
  const d = Object.fromEntries(ids.map((id, i) => [id, runs[i].dist]));
  const light = Math.max(d.roadBike, d.roadRadial);
  for (const id of ['tractorLug', 'earthmover', 'dumpTruck']) {
    assert.ok(d[id] > 228 && d[id] >= light, `${id} rolled ${d[id].toFixed(0)} m (bike ${d.roadBike.toFixed(0)}, ute ${d.roadRadial.toFixed(0)})`);
  }
});

// review of Phase 1: a post's breaking blow is counted over the tyre's contact, on the tyre's own clock, not per frame
test('a post snaps after the same push at any frame length (counted on the tyre\'s clock)', () => {
  const post = props.colliders.find((c) => c.kind === 'post' && c._post && !c._post.strainer);
  const p = post._post;
  /** A steady 2 kN push 1 m up the post (2 kN·m, under the breaking moment) for `ms` ms; fences updated every `frame` s. */
  const push = (ms, frame) => {
    props.reset();
    const body = { simTime: 0 };
    let at = -1;
    for (let i = 0; i < ms; i++) {
      post.onContact({ force: 2000, impulse: 2, point: { x: post.x - 0.1, y: p.y + 1, z: post.z }, normal: { x: 1, y: 0, z: 0 }, relSpeed: 0.5, dt: 0.001, penetration: 0.01, tyreMass: 100, body });
      body.simTime += 0.001;
      if (at < 0 && post.broken) at = i;
      if ((i + 1) % Math.round(frame * 1000) === 0) props.update(frame);
    }
    props.reset();
    return at;
  };
  for (const frame of [1 / 60, 0.05, 0.2]) {
    assert.equal(push(110, frame), -1, `220 N·m·s leaves it standing (${frame.toFixed(3)} s frames)`);
    const at = push(200, frame);
    assert.ok(at >= 125 && at <= 135, `400 N·m·s snaps it at ~130 ms whatever the frame (${frame.toFixed(3)} s frames): ${at} ms`);
  }
});
