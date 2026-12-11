// node --test tests/props.test.mjs   (Node 22)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Props, WIRE } from '../js/world/props.js';

// whole-map totals for everything that is not ground; what is on screen at once is far less (see the culling test)
// (the whole map, with nothing culled: what is drawn at once is a fraction of it, see mayhem.test.mjs)
const TRI_BUDGET = 440000, CALL_BUDGET = 450;      // the whole map, nothing culled (v1.15: ~378k and ~417; in view it is about half the draw calls). 1.18: +5 kinds of loose stuff, one draw call each (so 450; the game's own map measured 451 with a sixth, the trolley, which the fill now goes without). 1.27 graphics stage D: 420k, by decision (built houses: weatherboards, ridged iron, framed windows; the farm measured 402,710; draw calls unchanged). Clean-Slate M3 (1.31): 440k, by the user's decision (2026-12-10: the spec's budget no longer applies; report the numbers, do not cut content): sheep and cattle are icosahedron puffs, ~220 triangles each; the map measured 424,346
const FILL_TRI_BUDGET = 25000;                     // 1.18: the stuff spread over the rest of the farm (roam.js: thousands of things) on top of that, counted as the game draws it (only near the eye and the tyre), from the worst place on the map (worstView)

// ---------------------------------------------------------------- stand-in terrain (contract shape)
function smooth(t) { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }
class StandInTerrain {
  constructor({ features = true } = {}) {
    this.waterLevel = 0;
    this.launchSites = [
      { id: 'summit', name: 'Summit', description: '', position: { x: 0, y: this.heightAt(0, 700), z: 700 }, heading: 0, difficulty: 1 },
      { id: 'east', name: 'East', description: '', position: { x: 220, y: this.heightAt(220, 640), z: 640 }, heading: -0.4, difficulty: 2 },
    ];
    for (const s of this.launchSites) s.position.y = this.heightAt(s.position.x, s.position.z);
    this.features = features ? this._features() : [];
  }
  heightAt(x, z) {
    const s = (z + 800) / 1600;
    return -6 + 196 * smooth(s) + 5 * Math.sin(x / 90) * Math.cos(z / 110) * smooth((z + 560) / 200);
  }
  sample(x, z, out) {
    const e = 1;
    out.h = this.heightAt(x, z);
    const gx = (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e);
    const gz = (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
    const l = Math.hypot(gx, 1, gz);
    out.nx = -gx / l; out.ny = 1 / l; out.nz = -gz / l;
    out.ground = out.h < this.waterLevel ? { id: 'water', isWater: true } : { id: 'pasture', isWater: false };
    return out;
  }
  groundAt(x, z) { return this.sample(x, z, {}).ground; }
  _features() {
    const f = [];
    for (const s of this.launchSites) {
      f.push({ type: 'clearZone', siteId: s.id, x: s.position.x, z: s.position.z, r: 26 });
      f.push({ type: 'launchLane', siteId: s.id, x0: s.position.x, z0: s.position.z, x1: s.position.x - Math.sin(s.heading) * 45, z1: s.position.z - Math.cos(s.heading) * 45, width: 14 });
    }
    // 3 x 4 paddocks sharing edges
    const xs = [-420, -150, 120, 400], zs = [-460, -300, -100, 150, 400];
    let id = 0;
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
      const poly = [{ x: xs[i], z: zs[j] }, { x: xs[i + 1], z: zs[j] }, { x: xs[i + 1], z: zs[j + 1] }, { x: xs[i], z: zs[j + 1] }];
      f.push({ type: 'paddock', id: `p${id}`, name: `Paddock ${id}`, polygon: poly, grass: 'short', stock: j === 0 ? 'cattle' : 'sheep' });
      f.push({ type: 'gate', name: 'Farm gate', x: (xs[i] + xs[i + 1]) / 2, z: zs[j], yaw: Math.PI / 2, width: 3.6, onRoad: false, paddock: `p${id}` });
      f.push({ type: 'troughSite', x: xs[i] + 30, z: zs[j + 1] - 12, yaw: 0, paddock: `p${id}` });
      id++;
    }
    const road = []; for (let x = -900; x <= 900; x += 10) road.push({ x, z: -500 + 8 * Math.sin(x / 200) });
    f.push({ type: 'road', name: 'Awhitu Road', surface: 'sealed', points: road, width: 7.2, shoulder: 1.2 });
    const track = []; for (let k = 0; k <= 60; k++) track.push({ x: 300 + 40 * Math.sin(k / 8), z: -508 + k * 18 });
    f.push({ type: 'road', name: 'Woolshed track', surface: 'gravel', points: track, width: 4.8 });
    f.push({ type: 'shelterbelt', name: 'Pines', species: 'pine', points: [{ x: -440, z: -100 }, { x: -440, z: 300 }] });
    f.push({ type: 'shelterbelt', name: 'Macrocarpas', species: 'macrocarpa', points: [{ x: 420, z: -300 }, { x: 600, z: -300 }] });
    const pohu = []; for (let x = -500; x <= 500; x += 30) pohu.push({ x, z: -585 });
    f.push({ type: 'treeLine', name: 'Pōhutukawa', species: 'pohutukawa', points: pohu });
    f.push({ type: 'bush', name: 'Gorse', x: -300, z: 450, r: 35 });
    f.push({ type: 'trig', name: 'Trig beacon', x: 4, z: 734 });
    f.push({ type: 'woolshedSite', name: 'Woolshed', x: 200, z: 230, yaw: 0.3, w: 24, d: 14, yards: { x: 170, z: 222, r: 13 } });
    f.push({ type: 'farmhouseSite', name: 'Farmhouse', x: -250, z: -420, yaw: 0, w: 16, d: 12, letterbox: { x: -228, z: -493 } });
    f.push({ type: 'pond', name: 'Farm dam', x: 60, z: 40, r: 18, waterY: 60 });
    f.push({ type: 'outcrop', name: 'Papa outcrop', x: 520, z: 500, r: 9 });
    return f;
  }
}

function clearZones(terrain) {
  const z = [];
  for (const f of terrain.features) if (f.type === 'clearZone') z.push({ x: f.x, z: f.z, r: f.r });
  for (const s of terrain.launchSites) if (s.clearZone) z.push({ x: s.position.x, z: s.position.z, r: s.clearZone.r ?? s.clearZone.radius ?? 20 });
  return z;
}

/**
 * The whole map's triangles without the farm fill (as the budget counted before 1.18), and the farm fill's own (roam.js)
 * as the game draws it: only what is near the camera or the tyre (stuff.packAround, which stuff.cull calls in the
 * game). Every 160 m over the map is tried as the eye, with the tyre there or 300 m off: the worst one.
 */
function worstView(p) {
  let fill = 0, drawCalls = 0, at = null;
  // (the tyre where the eye is, and 300 m off it every way: the camera on the hilltop with the tyre down the hill)
  for (let x = -960; x <= 960; x += 160) for (let z = -960; z <= 960; z += 160) {
    for (const [dx, dz] of [[0, 0], [300, 0], [-300, 0], [0, 300], [0, -300]]) {
      p.stuff.packAround(x, z, x + dx, z + dz);
      const t = fillTriangles(p);
      if (t > fill) { fill = t; at = [x, z, x + dx, z + dz]; }
      drawCalls = Math.max(drawCalls, p.stats().drawCalls);
    }
  }
  p.stuff.packAround(NaN, NaN, NaN, NaN);
  // the whole map with none of the farm fill, which is what the budget counted before 1.18
  const triangles = p.stats().triangles - fillTriangles(p);
  return { triangles, fill, drawCalls, at };
}
/** The triangles of the farm fill (roam.js) that are drawn just now. */
function fillTriangles(p) {
  let t = 0;
  for (const m of p.stuff.meshes.values()) {
    if (!m.userData.items || !m.visible) continue;
    const g = m.geometry, per = (g.index ? g.index.count : g.attributes.position.count) / 3;
    for (const o of m.userData.items) if (o.fill && o.inst < m.count) t += per;
  }
  return t;
}
/** A collider that is in the world: not one of the loose things put away for this roll (roam.js), which are broken. */
const live = (c) => !(c._o && c._o.out);

function colliderPoints(c) {
  switch (c.type) {
    case 'cylinder': return [[c.x, c.z]];
    case 'sphere': return [[c.cx, c.cz]];
    case 'box': return [[c.cx, c.cz]];
    case 'wire': return [[c.ax, c.az], [c.bx, c.bz], [(c.ax + c.bx) / 2, (c.az + c.bz) / 2]];
    default: return [];
  }
}

const terrain = new StandInTerrain();
const props = new Props(terrain, 42);
const out = [];

function wiresOf(p) { return p.colliders.filter(c => c.kind === 'wire'); }
function midOf(c) { return { x: (c.ax + c.bx) / 2, y: (c.ay + c.by) / 2, z: (c.az + c.bz) / 2 }; }
// horizontal unit normal of a wire span (used as the push direction: tyre on the −n side pushing toward +n)
function normalOf(c) { const dx = c.bx - c.ax, dz = c.bz - c.az, l = Math.hypot(dx, dz); return { x: -dz / l, y: 0, z: dx / l }; }
function contact(c, force, extra = {}) {
  c.onContact({ force, impulse: force * 0.001, point: extra.point || midOf(c), normal: extra.normal || normalOf(c), relSpeed: 5, dt: 0.001 });
}
function step(p, seconds, dt = 1 / 60) { for (let t = 0; t < seconds; t += dt) p.update(dt); }

// ---------------------------------------------------------------- tests
test('builds with a stand-in terrain', () => {
  const s = props.stats();
  assert.ok(props.mesh && props.mesh.isObject3D);
  assert.ok(s.spans > 100, `spans ${s.spans}`);
  assert.ok(s.wires >= s.spans * 7, 'at least 7 wires per span');
  assert.ok(s.sheep > 50 && s.sheep <= 130, `sheep ${s.sheep}`);
  assert.ok(s.cattle > 5 && s.cattle <= 30, `cattle ${s.cattle}`);
  assert.ok(s.trees > 20 && s.trees <= 900, `trees ${s.trees}`);
  assert.ok(s.gates > 0, 'gates placed');
  assert.ok(s.cattleStops >= 1, 'cattle stop at the farm entrance');
  assert.ok(s.letterboxes >= 1, 'letterbox on the road');
  for (const k of ['woolshed', 'ute', 'trig', 'trough', 'bale', 'pole', 'post', 'wire', 'gate', 'tree', 'sheep', 'cow', 'letterbox', 'quad'])
    assert.ok(props.colliders.some(c => c.kind === k), `has a ${k}`);
  for (const c of props.colliders) {
    assert.ok(typeof c.name === 'string' && c.name.length > 0, 'name');
    assert.ok(Number.isInteger(c.id), 'id');
    assert.ok(c.material && Number.isFinite(c.material.mu) && Number.isFinite(c.material.stiffness), `material on ${c.kind}`);
    assert.equal(typeof c.onContact, 'function');
    assert.ok(c.mass === Infinity || c.mass > 0);
  }
});

test('triangle and draw-call budgets', () => {
  const s = { ...props.stats(), ...worstView(props) };
  // (everything on the map at once: the junk, tents and so on are drawn in 384 m blocks and switched off out of sight)
  assert.ok(s.triangles <= TRI_BUDGET, `triangles ${s.triangles}`);
  assert.ok(s.fill <= FILL_TRI_BUDGET, `farm fill triangles ${s.fill} (eye, tyre at ${s.at})`);
  assert.ok(s.drawCalls <= CALL_BUDGET, `draw calls ${s.drawCalls}`);
  assert.ok(s.spans <= 6000 && s.trees <= 900 && s.sheep <= 130 && s.cattle <= 30);
});

test('deterministic from seed', () => {
  const a = new Props(terrain, 7), b = new Props(terrain, 7);
  assert.equal(a.colliders.length, b.colliders.length);
  const pa = a.colliders.filter(c => c.kind === 'sheep').map(c => c.cx.toFixed(3) + c.cz.toFixed(3)).join();
  const pb = b.colliders.filter(c => c.kind === 'sheep').map(c => c.cx.toFixed(3) + c.cz.toFixed(3)).join();
  assert.equal(pa, pb);
});

test('queryColliders finds a known post and returns 0 far away', () => {
  const post = props.colliders.find(c => c.kind === 'post' && c.type === 'cylinder');
  const n = props.queryColliders(post.x + 0.3, post.z - 0.2, 1.0, out);
  assert.ok(n > 0);
  assert.ok(out.slice(0, n).includes(post), 'post found');
  // no duplicates
  assert.equal(new Set(out.slice(0, n)).size, n);
  assert.equal(props.queryColliders(1000, -1000, 2, out), 0);
  // wires near the post are found too
  assert.ok(out.slice(0, props.queryColliders(post.x, post.z, 1.5, out)).some(c => c.kind === 'wire'));
});

test('no collider inside a launch clear zone', () => {
  const zones = clearZones(terrain);
  assert.ok(zones.length >= 2);
  for (const c of props.colliders) {
    if (!live(c)) continue;
    for (const [x, z] of colliderPoints(c)) {
      for (const cz of zones) assert.ok(Math.hypot(x - cz.x, z - cz.z) >= cz.r, `${c.kind} ${c.name} at (${x.toFixed(1)}, ${z.toFixed(1)}) inside clear zone`);
    }
  }
});

test('everything snapped to terrain height', () => {
  for (const c of props.colliders) {
    if (c.kind === 'post' && c.type === 'cylinder') assert.ok(Math.abs(c.y0 + 0.2 - terrain.heightAt(c.x, c.z)) < 0.05);
    if (c.kind === 'tree') assert.ok(Math.abs(c.y0 + 0.3 - terrain.heightAt(c.x, c.z)) < 0.05);
  }
});

test('wire stiffness ≈ 4T/L at rest and break force is realistic', () => {
  for (const c of wiresOf(props).slice(0, 50)) {
    const L = Math.hypot(c.bx - c.ax, c.bz - c.az);
    assert.ok(Math.abs(c.stiffness - 4 * c.tension / L) / c.stiffness < 0.1, `k ${c.stiffness} vs 4T/L`);
    // game tuning (WIRE.LS) makes wires give way at ~1–2 kN mid-span; physically ~3 kN
    assert.ok(c.breakForce > 1000 && c.breakForce < 9000, `breakForce ${c.breakForce}`);
    assert.ok(c.damping > 0);
  }
});

test('wire deflects under a contact, twangs, then recovers', () => {
  props.reset();
  const c = wiresOf(props).find(w => w.name.startsWith('No. 8'));
  const sys = props.fences;
  const w = c._w;
  // the tyre pushes the wire 0.35 m deep over 30 ms (physics: F = k·pen, reports pen)
  for (let i = 1; i <= 30; i++) {
    const pen = 0.2 * i / 30;
    c.onContact({ force: c.stiffness * pen, impulse: c.stiffness * pen * 0.001, point: midOf(c), normal: normalOf(c), relSpeed: 10, dt: 0.001, penetration: pen });
  }
  props.update(1 / 60);
  const d0 = sys.wireDeflection(w);
  assert.ok(d0 > 0.1, `deflected ${d0}`);
  const pn = normalOf(c);
  assert.ok(sys.wDx[w] * pn.x + sys.wDz[w] * pn.z > 0.1, 'bulges in the push direction (info.normal)');
  assert.ok(!c.broken);
  // rendered geometry moved too
  const sp = sys.spans[sys.wSpan[w]];
  const v = (sp.v0 + (w - sp.w0) * 12 + 6) * 3;
  const P = sys.wirePos;
  const m = midOf(c);
  assert.ok(Math.hypot(P[v] - m.x, P[v + 2] - m.z) > 0.1, 'line vertices bulge');
  // stiffness stiffened with stretch
  assert.ok(c.tension > WIRE.T0);
  // released: oscillates (sign change) and decays within a few seconds
  let signFlip = false;
  const n = normalOf(c);
  const sgn0 = Math.sign(sys.wDx[w] * n.x + sys.wDz[w] * n.z);
  for (let t = 0; t < 0.5; t += 1 / 60) {
    props.update(1 / 60);
    const s = Math.sign(sys.wDx[w] * n.x + sys.wDz[w] * n.z);
    if (s && s !== sgn0) signFlip = true;
  }
  assert.ok(signFlip, 'wire twangs back through rest');
  step(props, 3);
  assert.ok(sys.wireDeflection(w) < 0.005, `recovered ${sys.wireDeflection(w)}`);
  assert.ok(Math.abs(c.stiffness - 4 * c.tension / Math.hypot(c.bx - c.ax, c.bz - c.az)) < 1, 'stiffness relaxed');
});

test('force above breakForce breaks the wire; run goes slack; event fired', () => {
  props.reset();
  const events = [];
  props.onEvent = (type, data) => events.push({ type, data });
  const c = wiresOf(props)[5];
  contact(c, c.breakForce * 1.3);
  assert.equal(c.broken, true);
  props.update(1 / 60);
  assert.ok(events.some(e => e.type === 'wireBreak' && e.data.collider === c));
  // broken wire not returned by the broad phase
  const m = midOf(c);
  const n = props.queryColliders(m.x, m.z, 1, out);
  assert.ok(!out.slice(0, n).includes(c));
  // same strained run is now slack
  const sys = props.fences;
  const run = sys.runs[sys.wRun[c._w]];
  assert.ok(run.slack && run.wires.length >= 1);
  props.onEvent = null;
});

test('posts lean (permanently) under a big shove and snap above the breaking moment', () => {
  props.reset();
  const events = [];
  props.onEvent = (type) => events.push(type);
  const posts = props.colliders.filter(c => c.kind === 'post' && c._post && !c._post.strainer);
  const a = posts[10], b = posts[40];
  const n = { x: 1, y: 0, z: 0 };
  for (let i = 0; i < 25; i++) a.onContact({ force: 8000, impulse: 8, point: { x: a.x, y: a.y0 + 0.2 + 0.5, z: a.z }, normal: n, relSpeed: 6, dt: 0.001 });
  step(props, 3);
  const lean = Math.hypot(a._post.lx, a._post.lz);
  assert.ok(lean > 0.005 && lean < 0.6, `permanent lean ${lean}`);
  assert.ok(!a.broken && !events.includes('postSnap'));
  b.onContact({ force: 40000, impulse: 40, point: { x: b.x, y: b.y0 + 0.2 + 0.6, z: b.z }, normal: n, relSpeed: 12, dt: 0.001 });
  step(props, 1);
  assert.ok(b.broken, 'snapped');
  assert.ok(events.includes('postSnap'));
  assert.ok(Math.hypot(b._post.lx, b._post.lz) > 0.3, 'snapped post falls over');
  props.reset();
  assert.equal(b.broken, false);
  assert.equal(Math.hypot(a._post.lx, a._post.lz), 0);
  props.onEvent = null;
});

test('reset() restores wires, posts, animals and loose props', () => {
  const c = wiresOf(props)[12];
  const before = { ax: c.ax, ay: c.ay, az: c.az, k: c.stiffness };
  contact(c, c.breakForce * 2);
  const sheep = props.colliders.find(k => k.kind === 'sheep');
  const s0 = { x: sheep._a.x0, z: sheep._a.z0 };
  sheep.onContact({ force: 3e4, impulse: 250, point: { x: sheep.cx - 0.4, y: sheep.cy, z: sheep.cz }, normal: { x: 1, y: 0, z: 0 }, relSpeed: 8, dt: 0.001 });
  step(props, 0.5);
  props.reset();
  assert.equal(c.broken, false);
  assert.ok(Math.abs(c.ax - before.ax) < 1e-6 && Math.abs(c.ay - before.ay) < 1e-6);
  assert.ok(Math.abs(c.stiffness - before.k) < 1e-6);
  assert.equal(props.fences.wireDeflection(c._w), 0);
  assert.ok(Math.hypot(sheep.cx - s0.x, sheep.cz - s0.z) < 1e-6);
});

test('sheep hit with an impulse is bowled, moves, and gets up later', () => {
  props.reset();
  const events = [];
  props.onEvent = (type, d) => events.push({ type, d });
  const sheep = props.colliders.find(k => k.kind === 'sheep');
  const a = sheep._a;
  const x0 = sheep.cx, z0 = sheep.cz;
  sheep.onContact({ force: 2e4, impulse: 200, point: { x: x0 - 0.45, y: sheep.cy, z: z0 }, normal: { x: 1, y: 0, z: 0 }, relSpeed: 7, dt: 0.001 });
  props.update(1 / 60);
  assert.equal(a.state, 'tumble');
  assert.ok(events.some(e => e.type === 'sheepHit' && e.d.bowled));
  step(props, 0.3);
  assert.ok(sheep.cx - x0 > 0.3, `knocked along +x: ${sheep.cx - x0}`);
  step(props, 6);
  assert.notEqual(a.state, 'tumble');
  assert.ok(Math.abs(sheep.cy - (terrain.heightAt(sheep.cx, sheep.cz) + 0.62)) < 0.05 || a.state === 'down' || a.state === 'getup');
  // cow is much heavier: same impulse barely moves it
  const cow = props.colliders.find(k => k.kind === 'cow');
  const cx0 = cow.cx;
  cow.onContact({ force: 2e4, impulse: 200, point: { x: cow.cx - 0.8, y: cow.cy, z: cow.cz }, normal: { x: 1, y: 0, z: 0 }, relSpeed: 7, dt: 0.001 });
  props.update(1 / 60);
  assert.ok(Math.abs(cow.cx - cx0) < 0.3);
  assert.ok(events.some(e => e.type === 'cowHit'));
  props.onEvent = null;
});

test('letterbox gets launched; bale gets shoved', () => {
  props.reset();
  const events = [];
  props.onEvent = (type) => events.push(type);
  const lb = props.colliders.find(k => k.kind === 'letterbox');
  const y0 = lb.cy;
  lb.onContact({ force: 5000, impulse: 60, point: { x: lb.cx, y: lb.cy, z: lb.cz }, normal: { x: 0, y: 0, z: -1 }, relSpeed: 8, dt: 0.001 });
  step(props, 0.15);
  assert.ok(events.includes('letterboxLaunched'));
  assert.ok(lb.cy > y0 || Math.hypot(lb.cz) > 0, 'airborne');
  const bale = props.colliders.find(k => k.kind === 'bale');
  const bx = bale.x;
  bale.onContact({ force: 1e4, impulse: 1500, point: { x: bale.x - 0.6, y: bale.y0 + 0.6, z: bale.z }, normal: { x: 1, y: 0, z: 0 }, relSpeed: 8, dt: 0.001 });
  step(props, 1);
  assert.ok(bale.x - bx > 0.2, `bale slid ${bale.x - bx}`);
  props.reset();
  assert.ok(Math.abs(bale.x - bx) < 1e-9 && Math.abs(lb.cy - y0) < 1e-9);
  props.onEvent = null;
});

test('penalty-spring sim, a contact that does not say the tyre\'s mass (the force rule): a light wheel is caught, a truck tyre breaks through', () => {
  // emulate the physics contract: F = k·pen + c·penRate along the wire normal, 1 kHz, report via onContact
  function run(mass, speed) {
    props.reset();
    const c = wiresOf(props).find(w => w.name.startsWith('No. 8') && Math.abs(w.by - w.ay) < 0.5);
    const n = normalOf(c);
    const m = midOf(c);
    const R = 0.35;
    // tyre centre starts 1 m on the +n side, moving toward the wire
    let x = m.x + n.x * (R + 0.3), z = m.z + n.z * (R + 0.3), v = -speed;
    let s = R + 0.3; // signed distance along n from the (straight) wire
    let prevPen = 0;
    for (let i = 0; i < 3000; i++) {
      const pen = R - s;
      if (pen > 0 && !c.broken) {
        const rate = (pen - prevPen) / 0.001;
        const F = Math.max(0, c.stiffness * pen + c.damping * rate);
        c.onContact({ force: F, impulse: F * 0.001, point: m, normal: { x: -n.x, y: 0, z: -n.z }, relSpeed: Math.abs(v), dt: 0.001, penetration: pen });
        v += (F / mass) * 0.001;
        prevPen = pen;
      } else prevPen = 0;
      s += v * 0.001;
      if (i % 16 === 0) props.update(0.016);
      if (s > R + 0.5 || s < -R - 1) break;
    }
    return { v, broken: c.broken, s };
  }
  const light = run(2, 6);
  assert.equal(light.broken, false, 'a light bike wheel does not break a wire');
  assert.ok(light.v > 0, `flung back (v=${light.v.toFixed(2)})`);
  const truck = run(160, 12);
  assert.equal(truck.broken, true, 'truck tyre snaps the wire');
  assert.ok(truck.v < -8, `keeps most of its speed (${truck.v.toFixed(2)})`);
});

test('every tyre breaks through a fence, losing a share of its speed, however many wires or spans it meets, at any frame rate (1.24, the player\'s call)', () => {
  // `k` wires each of `spans` neighbouring spans of one fence line (two spans: either side of a post)
  function pickWires(k, spans) {
    const sys = props.fences;
    for (const first of wiresOf(props).filter(w => w.name.startsWith('No. 8') && Math.abs(w.by - w.ay) < 0.5)) {
      const sp = sys.spans[sys.wSpan[first._w]];
      const next = sp.b.spans.find(o => o !== sp && o.line === sp.line && o.type === 'wire');
      if (spans > 1 && !next) continue;
      const pick = (span) => wiresOf(props).filter(w => sys.spans[sys.wSpan[w._w]] === span).slice(0, k);
      const ws = spans > 1 ? [...pick(sp), ...pick(next)] : pick(sp);
      if (ws.length === k * spans) return ws;
    }
    assert.fail('no such fence');
  }
  // the physics contract as above, with the tyre's mass and the body (its physics clock) reported, as TyreBody does.
  // `ws`: the wires met; wire i is first touched `gap`·i seconds after the first (as a tyre meets one after another);
  // the fences are updated every `frame` seconds (60 Hz, 120 Hz, or hit-stop: a frame with no physics in it)
  function run(mass, speed, { k = 1, spans = 1, gap = 0, frame = 1 / 60, stall = 0 } = {}) {
    props.reset();
    const sys = props.fences;
    const ws = pickWires(k, spans);
    const c = ws[0], n = normalOf(c), m = midOf(c), R = 0.35;
    const body = { simTime: 0 };
    let v = -speed, s = R + 0.3, prevPen = 0, nextFrame = frame, t0 = null;
    for (let i = 0; i < 3000; i++) {
      const pen = R - s;
      if (pen > 0) {
        if (t0 === null) t0 = body.simTime;
        const rate = (pen - prevPen) / 0.001;
        ws.forEach((w, j) => {
          if (w.broken || body.simTime - t0 < gap * j) return;
          const F = Math.max(0, w.stiffness * pen + w.damping * rate);
          w.onContact({ force: F, impulse: F * 0.001, point: m, normal: { x: -n.x, y: 0, z: -n.z }, relSpeed: Math.max(0, rate), dt: 0.001, penetration: pen, tyreMass: mass, body });
          v += (F / mass) * 0.001;
        });
        prevPen = pen;
      } else prevPen = 0;
      s += v * 0.001;
      body.simTime += 0.001;
      if (body.simTime >= nextFrame) {
        props.update(frame); nextFrame += frame;
        for (let q = 0; q < stall; q++) props.update(frame);     // frames that ran no physics (hit-stop)
      }
      if (s > R + 0.5 || s < -R - 1) break;
    }
    return { v, broken: ws.every(w => w.broken), kept: -v / speed };
  }
  const ok = (r, what, heavy = false) => {
    assert.ok(r.broken, `${what}: breaks through`);
    // (about 60 %: 40 % is taken. A light wheel pressed by four wires in the same millisecond loses a little more)
    // Release Phase 1: a heavy tyre no longer pays 40 % (that pinned the bug: up to 7 kN·s off an earthmover on one
    // fence). The wires' own break load and WIRE.MAX_PASS_J cap what it pays; it keeps nearly all of its speed.
    if (heavy) assert.ok(r.kept > 0.75, `${what}: keeps ${(100 * r.kept).toFixed(0)} % of its speed`);
    else assert.ok(r.kept > 0.4 && r.kept < 0.75, `${what}: keeps ${(100 * r.kept).toFixed(0)} % of its speed`);
  };
  for (const [what, mass, speed] of [['bike wheel', 1.2, 9], ['bike wheel, slower', 1.2, 4], ['car tyre', 9, 9], ['car wheel', 18, 6], ['truck tyre', 160, 9]]) {
    const heavy = mass > 80;
    for (const k of [1, 3]) ok(run(mass, speed, { k }), `${what} at ${speed} m/s through ${k} wire(s)`, heavy);
    ok(run(mass, speed, { k: 2, spans: 2 }), `${what} at ${speed} m/s pressing on two spans at once`, heavy);
  }
  // review 1.24: wires met one after another, 14 ms apart, on a 120 Hz screen or through hit-stop frames
  for (const [mass, speed] of [[1.2, 3], [1.2, 4], [1.2, 9], [9, 6]]) {
    for (const frame of [1 / 30, 1 / 60, 1 / 120, 1 / 144]) ok(run(mass, speed, { k: 3, gap: 0.014, frame }), `${mass} kg at ${speed} m/s, wires 14 ms apart, ${Math.round(1 / frame)} Hz`);
    ok(run(mass, speed, { k: 3, gap: 0.004, stall: 5 }), `${mass} kg at ${speed} m/s through hit-stop frames`);
  }
  // barely moving, a tyre is stopped as before
  assert.equal(run(1.2, 1.5).broken, false, 'a bike wheel at walking pace does not break it');
  props.reset();
});

test('the tally of what a fence takes: a second fence line straight after pays again; a slow graze does not pay for a bump (review 1.24)', () => {
  const sys = props.fences;
  /** One push of `mass` kg at `speed` m/s into wires `ws` (all of them from the first touch), on `body`'s clock. */
  function push(ws, mass, speed, body) {
    const c = ws[0], n = normalOf(c), m = midOf(c), R = 0.35;
    let v = -speed, s = R + 0.01, prevPen = 0;
    for (let i = 0; i < 3000; i++) {
      const pen = R - s;
      if (pen > 0) {
        const rate = (pen - prevPen) / 0.001;
        for (const w of ws) {
          if (w.broken) continue;
          const F = Math.max(0, w.stiffness * pen + w.damping * rate);
          w.onContact({ force: F, impulse: F * 0.001, point: midOf(w), normal: { x: -n.x, y: 0, z: -n.z }, relSpeed: Math.max(0, rate), dt: 0.001, penetration: pen, tyreMass: mass, body });
          v += (F / mass) * 0.001;
        }
        prevPen = pen;
      } else prevPen = 0;
      s += v * 0.001; body.simTime += 0.001;
      if (i % 16 === 0) props.update(0.016);
      if (s > R + 0.5 || s < -R - 1 || ws.every(w => w.broken)) break;     // (through: the next fence can follow at once)
    }
    return { v, kept: -v / speed, broken: ws.every(w => w.broken) };
  }
  const lines = [];
  for (const w of wiresOf(props).filter(w => w.name.startsWith('No. 8') && Math.abs(w.by - w.ay) < 0.5)) {
    const sp = sys.spans[sys.wSpan[w._w]];
    if (!lines.some(l => l.line === sp.line)) lines.push({ line: sp.line, ws: wiresOf(props).filter(o => sys.spans[sys.wSpan[o._w]] === sp).slice(0, 2) });
    if (lines.length >= 2) break;
  }
  // one tyre through two fence lines, the second 0.05 s after the first (its body's clock runs on between them)
  props.reset();
  const body = { simTime: 0 };
  const a = push(lines[0].ws, 9, 9, body);
  body.simTime += 0.05;
  const b = push(lines[1].ws, 9, a.kept * 9, body);
  assert.ok(a.broken && b.broken, 'both give way');
  assert.ok(b.kept > 0.4 && b.kept < 0.75, `the second fence takes its share too: keeps ${(100 * b.kept).toFixed(0)} %`);
  // a slow graze along a fence (1 m/s into it for 0.2 s), then a 6 m/s bump into the same wires: the bump pays its share
  props.reset();
  const g = { simTime: 0 };
  const ws = lines[0].ws;
  for (let i = 0; i < 200; i++) {
    for (const w of ws) w.onContact({ force: 300, impulse: 0.3, point: midOf(w), normal: { x: 1, y: 0, z: 0 }, relSpeed: 0.2, dt: 0.001, penetration: 0.02, tyreMass: 9, body: g });
    g.simTime += 0.001;
    if (i % 16 === 0) props.update(0.016);
  }
  assert.ok(!ws.some(w => w.broken), 'the graze breaks nothing');
  const bump = push(ws, 9, 6, g);
  assert.ok(bump.broken && bump.kept < 0.75, `the bump goes through and pays: keeps ${(100 * bump.kept).toFixed(0)} %`);
  // a contact that says the tyre's mass but not its body (no clock): the force rule, as for any other contact
  props.reset();
  const light = push(lines[0].ws.slice(0, 1), 2, 6, { simTime: NaN });
  assert.equal(light.broken, false, 'no clock: a light wheel is caught as before');
  props.reset();
});

test('update/query allocate nothing per call in steady state (smoke)', () => {
  props.reset();
  for (let i = 0; i < 1000; i++) props.queryColliders((i % 50) * 10 - 250, 100, 2, out);
  step(props, 0.5);
});

test('degrades gracefully with no features', () => {
  const bare = new StandInTerrain({ features: false });
  const p = new Props(bare, 3);
  const s = { ...p.stats(), ...worstView(p) };
  assert.ok(s.spans > 50, `synth fences ${s.spans}`);
  assert.ok(s.sheep > 20);
  assert.ok(s.triangles <= TRI_BUDGET && s.fill <= FILL_TRI_BUDGET && s.drawCalls <= CALL_BUDGET);
  for (const c of p.colliders) if (live(c)) for (const [x, z] of colliderPoints(c)) for (const site of bare.launchSites) {
    assert.ok(Math.hypot(x - site.position.x, z - site.position.z) >= 20, `${c.kind} in default clear zone`);
  }
  // a fence crosses each popular line (something to hit)
  assert.ok(p.colliders.some(c => c.kind === 'wire' && /Cross fence|fence/.test(c.name)));
  p.update(1 / 60);
});

test('builds on the real Terrain (skipped if terrain.js is not available)', async (t) => {
  let Terrain;
  try { ({ Terrain } = await import('../js/world/terrain.js')); } catch (e) { t.skip(`terrain.js not importable: ${e.message}`); return; }
  let terr;
  try { terr = new Terrain(1); } catch (e) { t.skip(`Terrain failed to construct: ${e.message}`); return; }
  const p = new Props(terr, 1);
  const s = { ...p.stats(), ...worstView(p) };
  // and the map the game builds (main.js: its own triangle budget and the default seed)
  const g = new Props(new Terrain(undefined, { triangleBudget: 88000 })), gs = worstView(g);
  assert.ok(gs.triangles <= TRI_BUDGET, `the game's map: triangles ${gs.triangles}`);
  assert.ok(gs.fill <= FILL_TRI_BUDGET, `the game's map: farm fill triangles ${gs.fill} (eye, tyre at ${gs.at})`);
  assert.ok(gs.drawCalls <= CALL_BUDGET, `the game's map: draw calls ${gs.drawCalls}`);
  assert.ok(s.spans > 200, `spans ${s.spans}`);
  assert.ok(s.triangles <= TRI_BUDGET, `triangles ${s.triangles}`);
  assert.ok(s.fill <= FILL_TRI_BUDGET, `farm fill triangles ${s.fill} (eye, tyre at ${s.at})`);
  assert.ok(s.drawCalls <= CALL_BUDGET, `draw calls ${s.drawCalls}`);
  const zones = [];
  for (const f of terr.features) if (f.type === 'clearZone') zones.push(f);
  for (const c of p.colliders) if (live(c)) for (const [x, z] of colliderPoints(c)) for (const cz of zones) {
    assert.ok(Math.hypot(x - cz.x, z - cz.z) >= cz.r, `${c.kind} inside clear zone ${cz.siteId}`);
  }
  for (let i = 0; i < 30; i++) p.update(1 / 60);
});

test('the things that mostly sit still: when a few move, only those are moved in the grid, and every query finds what a full rebuild would (1.18 review)', () => {
  const p = new Props(new StandInTerrain(), 42);
  p.update(1 / 60);
  // move a handful of loose things a long way (as a roll would), a frame at a time
  const S = p.stuff, movers = S.list.filter((o) => o.roam && !o.out && o.collider).slice(0, 12);
  assert.ok(movers.length === 12, 'some loose stuff to move');
  const where = (pp, x, z) => { const r = []; const n = pp.queryColliders(x, z, 6, r); return r.slice(0, n).map((c) => c.id).sort((a, b) => a - b).join(','); };
  const spots = [];
  for (let f = 0; f < 5; f++) {
    for (const [i, o] of movers.entries()) { o.x += 9 + i; o.z -= 7; S._sync(o); spots.push([o.x, o.z]); }
    p._rebuildDynamic();
  }
  assert.equal(p.slowDirty, false);
  for (const o of movers) spots.push([o.x0, o.z0]);                    // (and where they were: gone from there)
  const quick = spots.map(([x, z]) => where(p, x, z));
  p.slowDirty = true; p._rebuildDynamic();                              // the full rebuild, to compare with
  const full = spots.map(([x, z]) => where(p, x, z));
  assert.deepEqual(quick, full);
  for (const o of movers) assert.ok(where(p, o.x, o.z).split(',').includes(String(o.collider.id)), 'found where it is now');
  // and the full rebuild leaves out what is put away (it is never hit, and it all sat in one square)
  for (const c of p.slow.cells.flat().filter(Boolean)) assert.ok(!(c._o && c._o.out), 'nothing put away is in the grid');
});
