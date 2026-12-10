// node --test tests/khumbu130.test.mjs
// Nepal (the Khumbu, 1.30): the independent review's findings. The Twin Otter taxis and rolls on the ground (not through
// the apron's side, not floating) with nothing in its wings' way, and flies on out of sight into the haze instead of
// vanishing in open sky; a hit by it says so; the meltwater stream does not dam the Dudh Kosi; the field walls are
// walls (stood on the ground, crossing the runs like the contour walls); every square inside the edge wall has its
// things, and nothing is laid out behind the wall where no tyre can reach.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { RUNWAY } from '../js/world/terrain/ghandruk.js';
import { EDGE_WALL } from '../js/world/props/edgeWall.js';

const T = new Terrain(undefined, { area: 'ghandruk' });
const P = new Props(T);
const flight = T.features.find((f) => f.type === 'flightPath');
const pts = flight.points, ys = flight.ys;
const cum = [0];
for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z));
// the part on its wheels: from the apron to the runway's end
const lift = pts.findIndex((p, k) => k > 3 && p.z < RUNWAY.end - 1);
const INNER = EDGE_WALL.r - EDGE_WALL.half - 1;

test('the plane: on its wheels it is on the ground all the way (not through the apron\'s side, not floating)', () => {
  assert.ok(lift > 3, 'the path leaves the runway');
  let worst = 0, at = '';
  for (let k = 1; k <= lift; k++) {
    const a = pts[k - 1], b = pts[k];
    for (let u = 0; u <= 1; u += 0.05) {
      const x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u, y = ys[k - 1] + (ys[k] - ys[k - 1]) * u;
      if (z < RUNWAY.end) continue;
      const g = T.heightAt(x, z), e = Math.abs(y - g);
      if (e > worst) { worst = e; at = `${x.toFixed(0)},${z.toFixed(0)}: ${(y - g).toFixed(2)} m`; }
    }
  }
  assert.ok(worst <= 0.12, `the wheels are ${at} from the ground`);
  // (and in the air, always over the ground)
  // (every 2 m along the way, not only at the path's points, which are tens of metres apart up there)
  for (let k = lift + 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
    for (let q = 0; q <= n; q++) {
      const u = q / n, x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u, y = ys[k - 1] + (ys[k] - ys[k - 1]) * u;
      if (Math.max(Math.abs(x), Math.abs(z)) > 1020) continue;
      assert.ok(y >= T.heightAt(x, z) + 0.5, `in the ground at ${x.toFixed(0)},${z.toFixed(0)}: ${(y - T.heightAt(x, z)).toFixed(2)} m`);
    }
  }
});

test('the plane: nothing stands where its wings (20 m across) go while it is on the ground', () => {
  // where it is low enough to hit something: every metre of the legs on the ground, and of the first leg in the air while it
  // is under 3 m up (past the runway's foot the ground drops away beneath it)
  const low = [];
  for (let k = 1; k <= lift; k++) {
    const a = pts[k - 1], b = pts[k], L = Math.hypot(b.x - a.x, b.z - a.z);
    for (let u = 0; u <= 1; u += 1 / Math.max(1, Math.ceil(L))) {
      const x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u, y = ys[k - 1] + (ys[k] - ys[k - 1]) * u;
      if (k < lift || y - T.heightAt(x, z) < 3) low.push([x, z]);
    }
  }
  const near = (x, z) => { let d = Infinity; for (const [px, pz] of low) d = Math.min(d, Math.hypot(x - px, z - pz)); return d; };
  const bad = [];
  for (const o of P.stuff.list) {
    if (o.T.flush) continue;                       // (set into the runway: the wheels roll over them)
    const r = Math.max(o.T.body ? (o.T.body[0] === 'cyl' ? o.T.body[1] : Math.hypot(o.T.body[1], o.T.body[3])) : 0.5, 0.3) * (o.sx || 1);
    if (near(o.x0, o.z0) < 10.5 + r) bad.push(`${o.type} ${o.x0.toFixed(0)},${o.z0.toFixed(0)}`);
  }
  for (const f of P.footprints) if (near(f.x, f.z) < 10.5 + (f.r || 0)) bad.push(`building ${f.x.toFixed(0)},${f.z.toFixed(0)}`);
  for (const a of P.animals.list) if (near(a.x, a.z) < 11) bad.push(`animal ${a.x.toFixed(0)},${a.z.toFixed(0)}`);
  assert.deepEqual(bad.slice(0, 12), [], `${bad.length} things in the plane's way`);
});

test('the plane flies on out of sight into the haze: it is hidden only where no one on the map can see it', () => {
  const Tr = P.traffic, v = Tr.list.find((q) => q.kind === 'plane' || (q.S && q.S.fly));
  assert.ok(v, 'there is a plane');
  const fogFar = 4200;
  let hid = 0, flips = 0, last = null;
  for (let t = 0; t < 2400; t += 0.5) {
    Tr._place(v, t);
    if (last != null && last !== v.away) flips++;
    last = v.away;
    if (v.away) {
      hid++;
      // (the nearest a player can stand: anywhere inside the edge wall)
      const nx = Math.max(-INNER, Math.min(INNER, v.x)), nz = Math.max(-INNER, Math.min(INNER, v.z));
      const d = Math.hypot(v.x - nx, v.z - nz, v.y);
      assert.ok(d >= fogFar, `hidden at ${v.x.toFixed(0)},${v.z.toFixed(0)}, ${v.y.toFixed(0)} m up: only ${d.toFixed(0)} m from the map, inside the fog's reach`);
    }
  }
  assert.ok(hid > 0 && flips >= 2, 'it does go out of sight to turn round');
});

test('a hit by the plane says it was the plane, not the bullet train', () => {
  const Tr = P.traffic, v = Tr.list.find((q) => q.S && q.S.fly);
  const ev = [];
  const was = P._event;
  P._event = (type, d) => ev.push({ type, d });
  try { v.cool = 0; Tr._honk(v, { x: v.x + 3, z: v.z, vx: 0, vz: 0 }); } finally { P._event = was; }
  const d = ev.find((e) => e.type === 'traffic').d;
  assert.ok(d.plane && !d.train, JSON.stringify({ plane: d.plane, train: d.train }));
});

test('the meltwater stream runs into the Dudh Kosi without damming it', () => {
  const river = T.features.find((f) => f.type === 'river');
  const rp = river.points.filter((p) => Math.abs(p.x) < 1000);
  let worst = -Infinity, at = '';
  for (let k = 1; k < rp.length; k++) for (let u = 0; u < 1; u += 0.25) {
    const x = rp[k - 1].x + (rp[k].x - rp[k - 1].x) * u, z = rp[k - 1].z + (rp[k].z - rp[k - 1].z) * u, g = T.heightAt(x, z);
    if (g > worst) { worst = g; at = `${x.toFixed(0)},${z.toFixed(0)}`; }
  }
  assert.ok(worst < -0.8, `the river's middle is ${worst.toFixed(2)} m at ${at} (dry, or nearly)`);
});

test('the field walls are walls: laid as wall lines (so they stand on the ground and count across the runs)', () => {
  const fieldWalls = (P.wallLines || []).filter((l) => /Potato field|Yak pen/.test(l.name || ''));
  const kinds = new Set((P.khumbuFields || []).map((f) => f.type));
  assert.ok(kinds.has('potato') && kinds.has('yakPen'));
  assert.ok(fieldWalls.length >= (P.khumbuFields || []).filter((f) => f.type === 'potato' || f.type === 'yakPen').length, `${fieldWalls.length} wall lines round the fields`);
  // (no field wall piece set down on its own outside the wall lines)
  const spans = new Set((P.wallSpans || []).map((q) => Math.round((q.a.x + q.b.x) * 5) + ',' + Math.round((q.a.z + q.b.z) * 5)));
  const loose = P.stuff.list.filter((o) => /Wall/.test(o.type) && !spans.has(Math.round(o.x0 * 10) + ',' + Math.round(o.z0 * 10)));
  assert.equal(loose.length, 0, `${loose.length} wall pieces set down one at a time (e.g. ${loose[0] && loose[0].type} at ${loose[0] && loose[0].x0.toFixed(0)},${loose[0] && loose[0].z0.toFixed(0)})`);
});

test('every square inside the edge wall has its own things, and nothing is laid out behind the wall', () => {
  const behind = P.stuff.list.filter((o) => Math.max(Math.abs(o.x0), Math.abs(o.z0)) > INNER);
  assert.equal(behind.length, 0, `${behind.length} things behind the edge wall (e.g. ${behind[0] && behind[0].type} at ${behind[0] && behind[0].x0.toFixed(0)},${behind[0] && behind[0].z0.toFixed(0)})`);
  const key = (x, z) => Math.floor((x + 1000) / 100) * 100 + Math.floor((z + 1000) / 100);
  const any = new Map(), sp = new Map(), bm = new Map(), add = (m, x, z) => m.set(key(x, z), (m.get(key(x, z)) || 0) + 1);
  for (const f of T.features) if (f.type === 'kicker') add(sp, f.x, f.z);
  for (const o of P.stuff.list) {
    if (/Wall/.test(o.type)) continue;
    const Z = o.T.zone;
    add(any, o.x0, o.z0);
    if ((Z && (Z.vy || Z.push || Z.slow > 1)) || o.T.bounce) add(sp, o.x0, o.z0);
    if (o.T.boom || o.T.rocket) add(bm, o.x0, o.z0);
  }
  for (const a of P.animals.list) add(any, a.x, a.z);
  const short = [];
  for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) {
    const x = -1000 + i * 100 + 50, z = -1000 + j * 100 + 50;
    let land = 0;
    for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) { const px = x - 40 + a * 20, pz = z - 40 + b * 20; if (Math.max(Math.abs(px), Math.abs(pz)) < INNER && T.heightAt(px, pz) > 0.5) land++; }
    if (land < 8) continue;
    const k = i * 100 + j, n = any.get(k) || 0, s = sp.get(k) || 0, b = bm.get(k) || 0;
    if (n < 10 || s < 2 || b < 2) short.push(`(${x},${z}) ${n}/${s}/${b}`);
  }
  assert.deepEqual(short, [], 'squares short of things / speed / bangs');
});

test('the rafts on the Dudh Kosi never run through each other', () => {
  const Tr = P.traffic, rafts = Tr.list.filter((v) => v.kind === 'raft');
  assert.ok(rafts.length >= 2);
  let worst = Infinity;
  for (let t = 0; t < 2000; t += 0.25) {
    for (const v of rafts) Tr._place(v, t);
    for (let a = 0; a < rafts.length; a++) for (let b = a + 1; b < rafts.length; b++) {
      if (rafts[a].away || rafts[b].away) continue;
      worst = Math.min(worst, Math.hypot(rafts[a].x - rafts[b].x, rafts[a].z - rafts[b].z));
    }
  }
  assert.ok(worst >= 5, `two rafts come within ${worst.toFixed(2)} m of each other`);
});

test('the walls round the potato fields and yak pens are really built (not left as plans)', () => {
  const len = (pts) => { let L = 0; for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z); return L; };
  for (const name of ['Potato field wall', 'Yak pen wall']) {
    const planned = (P.wallLines || []).filter((l) => l.name === name).reduce((t, l) => t + len(l.pts), 0);
    const laid = (P.wallSpans || []).filter((q) => q.name === name).reduce((t, q) => t + Math.hypot(q.b.x - q.a.x, q.b.z - q.a.z), 0);
    assert.ok(planned > 500 && laid >= 0.8 * planned, `${name}: ${laid.toFixed(0)} m laid of ${planned.toFixed(0)} m planned`);
  }
});

test('no other wall runs across a walled field or a yak pen', () => {
  const bad = [];
  for (const f of P.khumbuFields.filter((q) => q.type === 'potato' || q.type === 'yakPen')) {
    const R = (f.type === 'yakPen' ? Math.min(f.hw, f.hd) - 2 : Math.min(f.hw, f.hd)) - 1;
    for (const q of P.wallSpans || []) {
      if (q.name === 'Potato field wall' || q.name === 'Yak pen wall') continue;
      const mx = (q.a.x + q.b.x) / 2, mz = (q.a.z + q.b.z) / 2;
      if (Math.hypot(mx - f.x, mz - f.z) < R) bad.push(`${q.name} in the ${f.type} at ${f.x.toFixed(0)},${f.z.toFixed(0)}`);
    }
  }
  assert.deepEqual([...new Set(bad)].slice(0, 8), []);
});

// ---------------------------------------------------------------- the second review (the set pieces)
const ex = P.khumbuExtras;
const pitch = P.stuff.list.find((o) => o.type === 'cricketPitch');

test('the cricket pitch lies on level ground: neither end in the air or in the ground, the stumps on top of it', () => {
  assert.ok(pitch && ex.cricket, 'there is a cricket pitch');
  const yaw = pitch.yaw0, ax = Math.sin(yaw), az = Math.cos(yaw);
  const yc = T.heightAt(pitch.x0, pitch.z0);
  for (const e of [-11, 11]) {
    const g = T.heightAt(pitch.x0 + ax * e, pitch.z0 + az * e);
    assert.ok(Math.abs(g - yc) <= 0.2, `the ground ${e > 0 ? '+' : '-'} end of the pitch is ${(g - yc).toFixed(2)} m from its middle`);
  }
  for (const s of P.stuff.list.filter((o) => o.type === 'stump')) assert.ok(s.base >= pitch.base - 0.15, `a stump stands ${(pitch.base - s.base).toFixed(2)} m under the pitch`);
});

test('the batsmen, the bowler and the keeper face along the pitch', () => {
  const yaw = pitch.yaw0, ax = Math.sin(yaw), az = Math.cos(yaw);
  const onPitch = P.animals.list.filter((q) => (q.look === 'cricketer' || q.look === 'umpire') && Math.hypot(q.x0 - pitch.x0, q.z0 - pitch.z0) < 15);
  assert.ok(onPitch.length >= 5, 'the batsmen, bowler, keeper and umpire are there');
  for (const a of onPitch) {
    // (a person's yaw y faces (cos y, -sin y): yaw 0 faces +X)
    const fx = Math.cos(a.yaw0), fz = -Math.sin(a.yaw0);
    assert.ok(Math.abs(fx * ax + fz * az) > 0.95, `the ${a.look} at ${a.x0},${a.z0} faces across the pitch`);
  }
});

test('the sight screens face the batsmen, and no wall runs through the cricket ground', () => {
  const yaw = pitch.yaw0, ax = Math.sin(yaw), az = Math.cos(yaw);
  const screens = P.stuff.list.filter((o) => o.type === 'sightScreen' && Math.hypot(o.x0 - pitch.x0, o.z0 - pitch.z0) < 40);
  assert.ok(screens.length === 2);
  // (a screen is wide along its local X: (cos yaw, -sin yaw) must lie across the pitch)
  for (const s of screens) assert.ok(Math.abs(Math.cos(s.yaw0) * ax - Math.sin(s.yaw0) * az) < 0.1, 'a sight screen stands edge-on to the batsman');
  const near = (P.wallSpans || []).filter((q) => Math.hypot((q.a.x + q.b.x) / 2 - pitch.x0, (q.a.z + q.b.z) / 2 - pitch.z0) < 34);
  assert.deepEqual(near.map((q) => q.name).slice(0, 4), []);
});

test('the plane\'s speed is how fast it really goes (in the air it flies faster than it taxis)', () => {
  const Tr = P.traffic, v = Tr.list.find((q) => q.kind === 'plane');
  let fast = 0;
  for (let t = 0; t < 600; t += 0.5) { Tr._place(v, t); if (!v.away) fast = Math.max(fast, Math.hypot(v.vx, v.vz)); }
  assert.ok(fast > 1.8 * v.speed, `its fastest is ${fast.toFixed(1)} m/s, its taxiing speed ${v.speed}`);
});
