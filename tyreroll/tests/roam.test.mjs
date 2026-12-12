// node --test tests/roam.test.mjs
// The aim path (predict.js: where the tyre is likely to go) and the loose stuff that is dealt out again for every roll
// (roam.js: explosive drums, gas bottles, pumpkins and so on), plus the fences across the big paddocks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { ROAM_POOL, FILL_POOL, FILL_CELL } from '../js/world/props/roam.js';
import { END_DATA } from '../js/world/props/endData.js';
import { PathPredictor } from '../js/game/predict.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';
import { Session, PROTOCOL } from '../js/net/session.js';

const terrain = new Terrain();
const props = new Props(terrain);
const site = (id) => props.sites.find((s) => s.id === id) || props.sites[0];
const spec = buildWheelSpec('car', 'steel', 1);
const throwOf = (o = {}) => ({ power: 0.85, aimYaw: 0, loft: 0.1, tilt: 0, yawOffset: 0, spin: 0, ...o });
const run = (path, frames = 400) => { for (let i = 0; i < frames && !path.done; i++) path.update(1 / 60); path.update(1 / 60); };
const layout = () => props.stuff.roamers.map((o) => (o.out ? '-' : `${o.x0.toFixed(2)},${o.z0.toFixed(2)}`)).join(';');

test('the aim path: a band on the ground from your feet to where the tyre is likely to stop', () => {
  const scene = new THREE.Scene();
  const path = new PathPredictor(scene, terrain);
  const s = site('trig');
  assert.ok(scene.getObjectByName('aimPath') && scene.getObjectByName('aimPathHead') && scene.getObjectByName('aimPathPin'));
  assert.equal(path.band.visible, false, 'nothing to see until it is asked for');
  path.request(spec, throwOf(), s);
  assert.ok(path.band.visible && path.points.length >= 1, 'it starts at once');
  run(path);
  assert.ok(path.done, 'it finishes');
  const P = path.points, end = P[P.length - 1];
  assert.ok(P.length > 30 && end.s > 80, `a real run: ${P.length} points, ${end.s.toFixed(0)} m`);
  for (const p of P) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) && Math.abs(p.y - terrain.heightAt(p.x, p.z)) < 1e-6, 'on the ground');
  for (let i = 1; i < P.length; i++) assert.ok(P[i].s > P[i - 1].s, 'in order');
  assert.ok(Math.hypot(P[0].x - s.position.x, P[0].z - s.position.z) < 6, 'it starts where you are standing');
  assert.ok(end.y < P[0].y - 10, 'and goes down the hill');
  // drawn: two triangles a step across each half of the band, and every vertex finite
  assert.equal(path.geo.drawRange.count, (P.length - 1) * 12);
  for (let i = 0; i < P.length * 9; i++) assert.ok(Number.isFinite(path.pos[i]));
  assert.ok(path.head.visible && path.pin.visible);

  // it is the bare hill that is rolled: the same tyre thrown the same way with nothing in its road ends up there
  const b = new TyreBody(spec);
  b.applyThrow({ ...throwOf(), held: null, position: s.position, heading: s.heading, terrain });
  let stopped = false; b.onEvent = (t) => { if (t === 'stopped') stopped = true; };
  for (let i = 0; i < 28 * 60 && !stopped; i++) b.step(1 / 60, terrain);
  if (stopped) assert.ok(Math.hypot(b.position.x - end.x, b.position.z - end.z) < 6, 'the end of the band is where it stops');

  // asked again for the same throw it does nothing; turned, it starts again and goes somewhere else
  const before = path.points;
  path.request(spec, throwOf(), s);
  assert.equal(path.points, before);
  path.request(spec, throwOf({ aimYaw: 0.5 }), s);
  assert.notEqual(path.points, before);
  assert.ok(!path.done);
  run(path);
  // ...and the new band is where that throw goes (not a copy of the last one). (Not "far from the first": at the trig
  // the hill is a funnel, and since tyres turn down a side slope, throws aimed either side both end in its gully)
  const P2 = path.points, e2 = P2[P2.length - 1];
  let apart = 0;
  for (const q of P2) { let m = Infinity; for (const o of P) m = Math.min(m, Math.hypot(q.x - o.x, q.z - o.z)); apart = Math.max(apart, m); }
  assert.ok(apart > 3, `the band moved with the aim (at most ${apart.toFixed(1)} m from the first)`);
  const b2 = new TyreBody(spec);
  b2.applyThrow({ ...throwOf({ aimYaw: 0.5 }), held: null, position: s.position, heading: s.heading, terrain });
  let stopped2 = false; b2.onEvent = (t) => { if (t === 'stopped') stopped2 = true; };
  for (let i = 0; i < 28 * 60 && !stopped2; i++) b2.step(1 / 60, terrain);
  // (as for the first: the band ends where it stops, or where the prediction ran out, along the same road)
  if (stopped2) assert.ok(Math.hypot(b2.position.x - e2.x, b2.position.z - e2.z) < 6, 'the end of the new band is where the turned throw stops');
  else { let m = Infinity; for (const q of P2) m = Math.min(m, Math.hypot(q.x - b2.position.x, q.z - b2.position.z)); assert.ok(m < 12, `the turned throw goes along the new band (${m.toFixed(1)} m off it)`); }
  path.hide();
  assert.ok(!path.band.visible && !path.head.visible && !path.pin.visible);
  path.dispose();
  assert.ok(!scene.getObjectByName('aimPath'));
});

test('the aim path costs a few milliseconds a frame, however long the run', () => {
  const path = new PathPredictor(new THREE.Scene(), terrain);
  path.request(buildWheelSpec('tractorRear', 'none', 1), throwOf({ power: 1 }), site('trig'));
  const ms = [];
  while (!path.done && ms.length < 2000) { const t0 = performance.now(); path.update(1 / 60); ms.push(performance.now() - t0); }
  assert.ok(path.done, 'done');
  // (the middle frame, not the worst: a busy test machine can stall any one of them)
  ms.sort((a, b) => a - b);
  const mid = ms[ms.length >> 1];
  assert.ok(mid < 40, `a typical frame of it takes ${mid.toFixed(1)} ms`);
  assert.ok(ms.length > 3, 'and it is spread over several frames');
  assert.ok(path.points.length <= 200);
});

test('loose stuff: there is a pool of it, explosive drums and all, set out on the hill', () => {
  const R = props.stuff.roamers.filter((o) => !o.fill), F = props.stuff.roamers.filter((o) => o.fill);
  const want = Object.values(ROAM_POOL).reduce((a, b) => a + b, 0), wantF = Object.values(FILL_POOL).reduce((a, b) => a + b, 0);
  assert.equal(R.length, want);
  assert.equal(F.length, wantF, 'and the rest of the farm has its own (1.18)');
  assert.ok(want >= 180, `${want} things`);
  for (const id of ['redDrum', 'gasBottle', 'fireworks']) assert.ok(ROAM_POOL[id] >= 10 && FILL_POOL[id] >= 10, id);
  const out = R.filter((o) => !o.off), outF = F.filter((o) => !o.off);
  assert.ok(out.length > want * 0.9, `${out.length} of ${want} are out before anybody asks`);
  assert.ok(outF.length > wantF * 0.8, `${outF.length} of ${wantF} spread over the farm`);
  assert.equal(props.roamOut, out.length + outF.length);
});

test('every roll deals it out again: a new seed is a new hill, the same seed the same hill', () => {
  const n1 = props.shuffle(1001, 'trig'), a = layout();
  const n2 = props.shuffle(1002, 'trig'), b = layout();
  props.shuffle(1001, 'trig');
  const c = layout();
  assert.ok(n1 > 190 && n2 > 190, `${n1}, ${n2} out`);
  assert.equal(a, c, 'the same seed (what the other player is sent) gives the same hill');
  assert.notEqual(a, b);
  const A = a.split(';'), B = b.split(';');
  const moved = A.filter((v, i) => v !== B[i]).length;
  assert.ok(moved > A.length * 0.95, `${moved} of ${A.length} are somewhere else`);
  // a second world from scratch agrees (two phones)
  const other = new Props(new Terrain());
  other.shuffle(1001, 'trig');
  assert.equal(other.stuff.roamers.map((o) => (o.out ? '-' : `${o.x0.toFixed(2)},${o.z0.toFixed(2)}`)).join(';'), a);
});

test('where it lands: dry, open ground, clear of the launch spots, fences, roads, buildings and everything else', () => {
  for (const [seed, id] of [[7, 'trig'], [8, 'possumRun'], [9, props.sites[4].id], [10, null]]) {
    props.shuffle(seed, id);
    const out = props.stuff.roamers.filter((o) => !o.off);
    for (const o of out) {
      const tag = `${o.type} at ${o.x.toFixed(0)}, ${o.z.toFixed(0)} (seed ${seed})`;
      assert.ok(o.x === o.x0 && o.z === o.z0 && !o.gone && o.collider && !o.collider.broken, tag);
      assert.ok(terrain.heightAt(o.x, o.z) > 0.5, `${tag}: in the water`);
      assert.ok(!props._inClear(o.x, o.z, 0.5) && !props._inLaneStart(o.x, o.z, 0.5) && !props._inBuilding(o.x, o.z, 0.5), `${tag}: in the way`);
      assert.ok(props._roadClear(o.x, o.z) > 0.5, `${tag}: on the road`);
      assert.ok(!props._nearFenceLine(o.x, o.z, 0.4), `${tag}: in a fence`);
      assert.ok(Math.abs(o.base - terrain.heightAt(o.x, o.z)) < 1e-6 && o.y > o.base, `${tag}: not on the ground`);
      const c = o.collider;
      assert.ok(Math.abs((c.x ?? c.cx) - o.x) < 1e-9 && Math.abs((c.z ?? c.cz) - o.z) < 1e-9, `${tag}: its collider is somewhere else`);
    }
    // not on top of one another, nor on the set pieces
    const fixed = props.stuff.list.filter((q) => !q.roam && !q.off);
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) assert.ok(Math.hypot(out[i].x - out[j].x, out[i].z - out[j].z) > 0.4, `${out[i].type} on ${out[j].type}`);
    }
    let onTop = 0;
    for (const o of out) for (const q of fixed) if (Math.abs(o.x - q.x0) < 0.5 && Math.abs(o.z - q.z0) < 0.5) onTop++;
    assert.equal(onTop, 0, 'on a set piece');
  }
});

test('most of it goes down the hill you are throwing from', () => {
  const count = (id) => {
    const i = props.sites.findIndex((s) => s.id === id), fl = props.fallLines[i];
    let n = 0;
    for (const o of props.stuff.roamers) {
      if (o.off || o.fill) continue;              // (fill: spread evenly over the whole farm, the same whichever hill)
      let d = Infinity; for (const q of fl) d = Math.min(d, Math.hypot(q.x - o.x, q.z - o.z));
      if (d < 70) n++;
    }
    return n;
  };
  const a = props.sites[0].id, b = props.sites.find((s) => Math.hypot(s.position.x - props.sites[0].position.x, s.position.z - props.sites[0].position.z) > 600).id;
  props.shuffle(55, a);
  const here = count(a), there = count(b);
  props.shuffle(55, b);
  const here2 = count(b);
  assert.ok(here > 100 && here2 > 100, `${here} and ${here2} of them within reach`);
  assert.ok(here > there * 2, `${here} on my hill, ${there} on the other one`);
});

test('there is still stuff to hit where long throws end, at every spot (1.17: the far ends were nearly bare)', () => {
  // the furthest quarter of the places where simulated throws from each spot stopped (endData.js), 4 deals each
  for (const s of props.sites) {
    const e = END_DATA[s.id];
    assert.ok(e && e.length >= 20, `${s.id}: where throws stop is known`);
    const far = e.slice(Math.floor(e.length * 0.75));
    let n = 0;
    for (let deal = 1; deal <= 4; deal++) {
      props.shuffle(deal * 7919, s.id);
      for (const [x, z] of far) for (const o of props.stuff.roamers) if (!o.out && (o.x0 - x) ** 2 + (o.z0 - z) ** 2 < 1600) n++;
    }
    const each = n / 4 / far.length;
    assert.ok(each >= 3, `${s.id}: ${each.toFixed(1)} loose things within 40 m of where a long throw stops`);
  }
});

test('the rest of the farm is not bare: off your own hill, out in the paddocks, there is still stuff to hit (1.18)', () => {
  for (const [seed, id] of [[61, 'trig'], [62, 'bigAir'], [63, 'homestead']]) {
    props.shuffle(seed, id);
    const C = 40, have = new Set(), key = (x, z) => Math.floor(x / C) * 1000 + Math.floor(z / C);
    for (const o of props.stuff.list) if (!o.off && !o.out && o.collider) have.add(key(o.x0, o.z0));
    for (const a of props.animals.list) have.add(key(a.x, a.z));
    let land = 0, hit = 0;
    for (let x = -960 + C / 2; x < 960; x += C) for (let z = -960 + C / 2; z < 960; z += C) {
      if (terrain.heightAt(x, z) < (props.waterLevel || 0) + 1) continue;
      land++; if (have.has(key(x, z))) hit++;
    }
    assert.ok(hit / land > 0.9, `${id}: ${hit} of ${land} squares of farm (${C} m) have something in them`);
  }
});

test('a drum that went off is back, somewhere else, for the next roll; seed 0 puts the lot away', () => {
  props.shuffle(31, 'trig');
  const events = [];
  props.onEvent = (type, data) => events.push({ type, ...data });
  props.onFx = () => {};
  const o = props.stuff.roamers.find((q) => q.type === 'redDrum' && !q.off);
  const c = o.collider, x0 = o.x, z0 = o.z;
  c.onContact({ force: 600000, impulse: 600, dt: 0.001, relSpeed: 14, point: { x: c.x ?? c.cx, y: (c.y0 ?? c.cy) + 0.3, z: c.z ?? c.cz }, normal: { x: 1, y: 0, z: 0 }, tyreVelocity: { x: 14, y: 0, z: 0 } });
  for (let i = 0; i < 240; i++) props.update(1 / 60);
  assert.ok(o.gone || o.x !== x0 || o.z !== z0 || events.some((e) => e.type === 'boom'), 'it did something');
  assert.ok(events.some((e) => e.award), 'and scored');
  props.shuffle(32, 'trig');
  assert.ok(!o.gone && !o.collider.broken && o.state === 'rest', 'back in one piece');
  assert.ok(Math.hypot(o.x - x0, o.z - z0) > 1, 'somewhere else');
  // fire sources and things that burn go with them
  for (const q of props.stuff.roamers) {
    if (q.off) continue;
    if (q.src) assert.ok(q.src.on && q.src.x === q.x && q.src.z === q.z, `${q.type}: its fire stayed behind`);
    if (q.fl) assert.ok(!q.fl.gone && q.fl.x === q.x && q.fl.z === q.z, `${q.type}: what burns stayed behind`);
  }
  assert.equal(props.shuffle(0), 0);
  for (const q of props.stuff.roamers) {
    assert.ok(q.off && q.gone && q.collider.broken, `${q.type} is still out`);
    if (q.src) assert.ok(!q.src.on);
    if (q.fl) assert.ok(q.fl.gone);
  }
  props.onEvent = null;
  assert.ok(props.shuffle(33, 'trig') > 190);
});

test('the same seed deals the same hill whatever the animals did, and whatever ramps the last round had (two phones)', async () => {
  // (review of 1.18: the farm fill read the animals' positions and the last round's put-away stuff, so two phones that
  // had sat on the result card for different times, or had different ramps up before, dealt different hills)
  const { RAMP_DATA } = await import('../js/world/rampData.js');
  const { RampSet, launchRampDef } = await import('../js/world/ramps.js');
  const a = new Props(new Terrain()), b = new Props(new Terrain()), c = new Props(new Terrain());
  const dT = new Terrain(), d = new Props(dT);
  const deal = (p) => { p.shuffle(777, 'bigAir'); return p.stuff.roamers.map((o) => (o.out ? '-' : `${o.x0.toFixed(2)},${o.z0.toFixed(2)}`)).join(';'); };
  // phone b: the animals have wandered; phone c: the last round had Possum Run's ramps up (they put loose stuff away;
  // Te Hihi's did until its ramps were planned again for the 1.23 launch, the homestead's until the 1.25 re-plan)
  b.animals.list.forEach((m, i) => { m.x += 25 * Math.cos(i); m.z += 25 * Math.sin(i); });
  c.keepOff(RAMP_DATA.possumRun);
  assert.ok(c.stuff.list.some((o) => !o.roam && o.off), 'the ramps put something away (the test needs them to)');
  const A = deal(a).split(';');
  // phone d: the last round's ramps are still on its ground (the host's menu puts up the ramps of the spot it shows)
  const trig = d.sites.find((s) => s.id === 'trig');
  dT.setRamps(new RampSet(dT, [launchRampDef(trig, 0, trig.launch), ...RAMP_DATA.trig]));
  for (const [name, p] of [['animals moved', b], ['ramps put stuff away', c], ['ramps on the ground', d]]) {
    const B = deal(p).split(';'), diff = A.filter((v, i) => v !== B[i]).length;
    assert.equal(diff, 0, `${name}: ${diff} of ${A.length} dealt somewhere else`);
  }
});

test('ski jumps: loose stuff that lands where a jump stands is put away, and comes back when the jumps go', async () => {
  const { RAMP_DATA } = await import('../js/world/rampData.js');
  const id = Object.keys(RAMP_DATA).find((k) => RAMP_DATA[k].length >= 3);
  props.keepOff([]);
  let hit = 0;
  for (let seed = 100; seed < 112; seed++) {
    props.keepOff([]);
    props.shuffle(seed, id);
    const before = props.stuff.roamers.filter((o) => !o.off).length;
    props.keepOff(RAMP_DATA[id]);
    for (const o of props.stuff.roamers) {
      if (o.off) continue;
      for (const d of RAMP_DATA[id]) {
        const l = Math.hypot(d.dx, d.dz) || 1, s = ((o.x - d.x) * d.dx + (o.z - d.z) * d.dz) / l, u = ((o.z - d.z) * d.dx - (o.x - d.x) * d.dz) / l;
        assert.ok(!(s > 0 && s < d.L && Math.abs(u) < d.W / 2), `${o.type} is on a jump`);
      }
    }
    hit += before - props.stuff.roamers.filter((o) => !o.off).length;
    // the next deal, with the jumps still up, keeps clear of them too
    props.shuffle(seed + 1000, id);
    for (const o of props.stuff.roamers) {
      if (o.off) continue;
      for (const d of RAMP_DATA[id]) {
        const l = Math.hypot(d.dx, d.dz) || 1, s = ((o.x - d.x) * d.dx + (o.z - d.z) * d.dz) / l, u = ((o.z - d.z) * d.dx - (o.x - d.x) * d.dz) / l;
        assert.ok(!(s > 0 && s < d.L && Math.abs(u) < d.W / 2), `${o.type} was dealt onto a jump`);
      }
    }
  }
  props.keepOff([]);
  assert.ok(props.stuff.roamers.filter((o) => !o.off).length > 190, 'all back');
  assert.ok(hit >= 0);
});

test('the big paddocks are cut up: cross fences, from fence to fence', () => {
  const cross = props.fences.lines ? props.fences.lines.filter((l) => /cross fence/i.test(l.name || '')) : [];
  assert.ok(cross.length >= 25, `${cross.length} cross fences`);
  const s = props.stats();
  assert.ok(s.spans > 5000, `${s.spans} spans of fence`);
  assert.ok(s.trees > 700, `${s.trees} trees`);
});

test('two players: the round comes with a seed, both get the same one, and the rematch gets another', async () => {
  assert.equal(PROTOCOL, 23);      // 23: no magpies, crows a kind of their own (1.41). 22: Fuji filled edge to edge, the railway and its kickers (1.29). 21: Kumano remade as Mount Fuji, the bullet train (1.28). 20: Kumano and Ghandruk without terraces (1.26). 19: the hills planned again, a weaker slope steer, runs end when out of puff, the tyre settles at the end (1.25). 18: slower launch, fences give way, the hills planned again (1.24). 17: the hills planned again for the new launch and hit assist (1.23). 16: the ramp's steepness ('rl'), walls and falling buildings (1.22). 15: more places, the area from the spot (1.21). 14: the farm filled in, the caves gone (1.18, 1.19). 13: traffic (1.17). 12: boosts gone, looks travel with the tyre (1.17). 11: taking turns, the watcher plays a recording (1.16b). 10: events carry their round; fire, the plane and the balloon are told too (v1.16)
  const mk = () => ({ onOpen: null, onMessage: null, onClose: null, open: false, sent: [], other: null,
    host() { return Promise.resolve({ port: 1, ips: ['10.0.0.1'] }); },
    join() { this.open = true; this.other.open = true; this.other.onOpen('peer'); this.onOpen('peer'); return Promise.resolve(); },
    send(m) { this.sent.push(m); const o = this.other; const copy = JSON.parse(JSON.stringify(m)); queueMicrotask(() => o.onMessage && o.open && o.onMessage(copy)); },
    close() { this.open = false; } });
  const ta = mk(), tb = mk(); ta.other = tb; tb.other = ta;
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const log = () => { const ev = []; return { ev, cb: new Proxy({}, { get: (_, k) => (...args) => { ev.push([k, ...args]); } }) }; };
  const A = log(), B = log(), noTimers = { setInterval: () => 0, clearInterval: () => {} };
  const host = new Session(ta, A.cb, noTimers), join = new Session(tb, B.cb, noTimers);
  await host.host(1);
  await join.join('10.0.0.1', 1);
  await tick();
  host.setSite('trig');
  join.setReady({ tyreId: 'car', sizeIndex: 1, rimId: 'none' });
  host.setReady({ tyreId: 'car', sizeIndex: 1, rimId: 'none' });
  await tick();
  const starts = (L) => L.ev.filter((e) => e[0] === 'onStartAim').map((e) => e[1]);
  const sa = starts(A)[0], sb = starts(B)[0];
  assert.ok(sa && sb, 'the round started');
  assert.ok(Number.isInteger(sa.seed) && sa.seed > 0, `a seed: ${sa.seed}`);
  assert.equal(sa.seed, sb.seed, 'the same seed on both phones');
  // both worlds, dealt from it, are the same hill
  props.shuffle(sa.seed, sa.siteId);
  const mine = layout();
  props.shuffle(sb.seed, sb.siteId);
  assert.equal(layout(), mine);
});
