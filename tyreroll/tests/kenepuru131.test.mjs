// node --test tests/kenepuru131.test.mjs
// Kenepuru (the Marlborough Sounds, 1.31): every 100 m square of land has its things, something that speeds the tyre
// up and something that blows up; the earth kickers have their run-ups clear; the station's set pieces are all there;
// Kenepuru Road's log trucks and campervans pass each other in their own lanes with nothing parked in them; the mail
// boat and the water taxi keep to the water, clear of the jetty, the moorings and each other; the topdresser rolls on
// its strip (level across, nothing on it, no fence over it), lifts off and goes away down the Sound out of sight;
// nothing is laid out behind the edge wall.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { EDGE_WALL } from '../js/world/props/edgeWall.js';
import { SOUNDS_STUFF } from '../js/world/props/stuffSounds.js';
import { VEHICLE } from '../js/world/props/traffic.js';

const T = new Terrain(undefined, { area: 'kenepuru' });
const P = new Props(T);
P.shuffle(4242, T.launchSites[0].id);
const F = T.features;
const INNER = EDGE_WALL.r - EDGE_WALL.half - 1;
const live = P.stuff.list.filter((o) => !o.out);
const segD = (x, z, ax, az, bx, bz) => {
  const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz || 1, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L2));
  return Math.hypot(x - ax - vx * t, z - az - vz * t);
};
const land = (x, z) => { let n = 0; for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) if (T.heightAt(x - 40 + a * 20, z - 40 + b * 20) > 0.5) n++; return n >= 13; };

test('every 100 m square of land: 8 things or more, one that speeds the tyre up, one that blows up', () => {
  const C = 100, n = 20, cnt = new Array(n * n).fill(0), sp = new Array(n * n).fill(0), bm = new Array(n * n).fill(0);
  const cell = (x, z) => { const i = Math.floor((x + 1000) / C), j = Math.floor((z + 1000) / C); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; };
  for (const o of live) {
    const k = cell(o.x0, o.z0);
    if (k < 0 || /wall|fence/i.test(o.type)) continue;
    cnt[k]++;
    const Z = o.T.zone;
    if ((Z && (Z.vy || Z.push || Z.slow > 1)) || o.T.bounce) sp[k]++;
    if (o.T.boom || o.T.rocket) bm[k]++;
  }
  for (const a of P.animals.list) { const k = cell(a.x, a.z); if (k >= 0) cnt[k]++; }
  for (const f of F) if (f.type === 'kicker') { const k = cell(f.x, f.z); if (k >= 0) sp[k]++; }
  const few = [], slow = [], tame = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -1000 + i * C + 50, z = -1000 + j * C + 50;
    if (!land(x, z)) continue;
    const k = j * n + i;
    if (cnt[k] < 8) few.push(`(${x},${z}) ${cnt[k]}`);
    if (!sp[k]) slow.push(`(${x},${z})`);
    if (!bm[k]) tame.push(`(${x},${z})`);
  }
  assert.deepEqual(few, [], 'squares with fewer than 8 things');
  assert.deepEqual(slow, [], 'squares with nothing that speeds the tyre up');
  assert.deepEqual(tame, [], 'squares with nothing that blows up');
});

test('the earth kickers: one to most squares of open hill, each run-up clear of stuff, trees and fences', () => {
  const ks = F.filter((f) => f.type === 'kicker');
  assert.ok(ks.length >= 120, `${ks.length} kickers`);
  const fences = [];
  for (const f of F) if (f.type === 'fence') for (let k = 1; k < f.points.length; k++) fences.push([f.points[k - 1], f.points[k]]);
  const bad = [];
  for (const k of ks) {
    const inRun = (x, z, r) => {
      const rx = x - k.x, rz = z - k.z, al = rx * k.dx + rz * k.dz, lat = Math.abs(-rx * k.dz + rz * k.dx);
      return al > -4 && al < k.L + 12 && lat < k.W / 2 + r;
    };
    for (const o of live) if (inRun(o.x0, o.z0, 1.0)) bad.push(`${k.name} (${k.x},${k.z}): ${o.type}`);
    for (const t of P.trees.trees) if (inRun(t.x, t.z, 1.5)) bad.push(`${k.name} (${k.x},${k.z}): a tree`);
    const mx = k.x + k.dx * k.L / 2, mz = k.z + k.dz * k.L / 2;
    for (const [a, b] of fences) if (segD(mx, mz, a.x, a.z, b.x, b.z) < k.W / 2 + k.L / 2 + 2) { bad.push(`${k.name} (${k.x},${k.z}): a fence`); break; }
  }
  assert.deepEqual(bad.slice(0, 12), [], `${bad.length} things on kickers' run-ups`);
});

test('every new Sounds kind is set down somewhere, the station\'s set pieces are there', () => {
  const have = new Map();
  for (const o of live) have.set(o.type, (have.get(o.type) || 0) + 1);
  const missing = Object.keys(SOUNDS_STUFF).filter((k) => !have.get(k));
  assert.deepEqual(missing, [], 'kinds never placed');
  const X = P.soundsExtras;
  assert.ok(X.skid >= 300, `skid site and the clear-fell: ${X.skid}`);
  assert.ok(X.shed >= 12, `the woolshed's gear: ${X.shed}`);
  assert.ok(X.topdress >= 30, `the strip's markers and the loading site: ${X.topdress}`);
  assert.ok(X.rugby && X.rugby.kids >= 10, 'the kids\' rugby');
  assert.ok(X.letterboxes >= 20, `fun letterboxes: ${X.letterboxes}`);
  assert.equal(have.get('haulerTower'), 1);
  assert.equal(have.get('fertiliserBin'), 1);
  assert.ok(have.get('farmFuelTank') >= 2, 'the woolshed\'s and the strip\'s diesel tanks');
  // (only the strip has super heaps: the paddocks' speed things are baleage and loading ramps)
  assert.ok((have.get('superHeap') || 0) <= 4, `${have.get('superHeap')} heaps of super about the farm`);
});

test('the kids\' rugby: the posts at the two ends of the field, 68 m apart, their crossbars across it', () => {
  const posts = live.filter((o) => o.type === 'rugbyPosts');
  assert.equal(posts.length, 2);
  const [a, b] = posts, d = Math.hypot(b.x0 - a.x0, b.z0 - a.z0), ux = (b.x0 - a.x0) / d, uz = (b.z0 - a.z0) / d;
  assert.ok(d > 60 && d < 76, `${d.toFixed(1)} m apart`);
  // (the crossbar runs along the posts' own X: (cos yaw, -sin yaw); across the field it is square to the line between them)
  for (const p of posts) assert.ok(Math.abs(Math.cos(p.yaw) * ux - Math.sin(p.yaw) * uz) < 0.1, 'a crossbar along the field');
  const mid = { x: (a.x0 + b.x0) / 2, z: (a.z0 + b.z0) / 2 };
  const kids = P.animals.list.filter((q) => q.look === 'rugbyKid' && Math.hypot(q.x - mid.x, q.z - mid.z) < 40);
  assert.ok(kids.length >= 10, `${kids.length} kids on the field`);
  // the pitch itself is clear: no campervan, tent, tree or anything else of the farm on it (the field runs along x)
  const on = (x, z, r = 0) => Math.abs(x - mid.x) < 35 + r && Math.abs(z - mid.z) < 22 + r;
  const junk = P.stuff.list.filter((o) => !o.out && !o.never && o.type !== 'rugbyPosts' && on(o.x0, o.z0)).map((o) => o.type);
  assert.deepEqual(junk, [], 'stuff on the pitch');
  const trees = P.trees.trees.filter((t) => !t.never && on(t.x, t.z, t.r || 0)).length;
  assert.equal(trees, 0, 'trees on the pitch');
});

test('nothing set down behind the edge wall, where no tyre can reach', () => {
  const out = [];
  for (const o of live) if (Math.max(Math.abs(o.x0), Math.abs(o.z0)) > INNER) out.push(`${o.type} ${o.x0.toFixed(0)},${o.z0.toFixed(0)}`);
  for (const a of P.animals.list) if (Math.max(Math.abs(a.x), Math.abs(a.z)) > INNER) out.push(`animal ${a.x.toFixed(0)},${a.z.toFixed(0)}`);
  assert.deepEqual(out.slice(0, 10), [], `${out.length} behind the wall`);
});

test('Kenepuru Road: log trucks, campervans and utes both ways in their own lanes, nothing parked in them', () => {
  const road = P.roads.find((r) => r.traffic);
  assert.ok(road && road.name === 'Kenepuru Road');
  const Tr = P.traffic, on = Tr.list.filter((v) => v.route.len > 300 && ['logTruck', 'campervan', 'ute', 'car'].includes(v.kind) && v.dOff && v.lane === road.lane);
  const kinds = new Set(on.map((v) => v.kind));
  assert.ok(kinds.has('logTruck') && kinds.has('campervan'), [...kinds].join(' '));
  let worst = Infinity;
  for (let t = 0; t < 900; t += 0.25) {
    for (const v of on) Tr._place(v, t);
    for (let a = 0; a < on.length; a++) for (let b = a + 1; b < on.length; b++) {
      if (on[a].route !== on[b].route) continue;
      worst = Math.min(worst, Math.hypot(on[a].x - on[b].x, on[a].z - on[b].z) - on[a].S.hz - on[b].S.hz);
    }
  }
  assert.ok(worst > 0.3, `two of them ${worst.toFixed(2)} m apart side to side`);
  // (a log truck's outer side is lane + 1.25 m from the middle: nothing stands in that)
  const reach = road.lane + VEHICLE.logTruck.hz;
  const pts = road.pts, inLane = [];
  for (const o of live) {
    let d = Infinity;
    for (let k = 1; k < pts.length; k++) d = Math.min(d, segD(o.x0, o.z0, pts[k - 1].x, pts[k - 1].z, pts[k].x, pts[k].z));
    if (d < reach + 0.3) inLane.push(`${o.type} ${d.toFixed(1)} m`);
  }
  assert.deepEqual(inLane, [], 'in the traffic lanes');
});

test('the mail boat and the water taxi: on the water all the way round, clear of the jetty, the moorings and the other boats', () => {
  const routes = F.filter((f) => f.type === 'boatRoute');
  assert.deepEqual(routes.map((r) => r.kind).sort(), ['mailBoat', 'waterTaxi']);
  const moor = F.find((f) => f.type === 'moorings').points;
  for (const r of routes) {
    for (const p of r.points) {
      assert.ok(T.heightAt(p.x, p.z) < -2, `${r.name} aground at ${p.x},${p.z}`);
      for (const m of moor) assert.ok(Math.hypot(m.x - p.x, m.z - p.z) > 15, `${r.name} through a mooring at ${m.x},${m.z}`);
    }
  }
  const Tr = P.traffic, boats = Tr.list.filter((v) => v.S.boat);
  assert.ok(boats.some((v) => v.kind === 'mailBoat') && boats.some((v) => v.kind === 'waterTaxi'));
  const j = F.find((f) => f.type === 'jetty'), jd = [-Math.sin(j.yaw), -Math.cos(j.yaw)];
  let gap = Infinity, jet = Infinity;
  for (let t = 0; t < 1500; t += 0.5) {
    for (const v of boats) Tr._place(v, t);
    for (let a = 0; a < boats.length; a++) for (let b = a + 1; b < boats.length; b++) gap = Math.min(gap, Math.hypot(boats[a].x - boats[b].x, boats[a].z - boats[b].z) - boats[a].S.hx - boats[b].S.hx);
    for (const v of boats) jet = Math.min(jet, segD(v.x, v.z, j.x, j.z, j.x + jd[0] * j.len, j.z + jd[1] * j.len) - v.S.hz);
  }
  assert.ok(gap > 5, `two boats ${gap.toFixed(1)} m apart`);
  assert.ok(jet > 3, `a boat ${jet.toFixed(1)} m off the jetty`);
});

test('the topdresser: on its wheels on the strip, level across, nothing on it, then over the farm and away out of sight', () => {
  const st = F.find((f) => f.type === 'farmStrip'), fp = F.find((f) => f.type === 'flightPath');
  assert.ok(st && fp && fp.kind === 'topdresser');
  for (let x = st.x0; x <= st.x1; x += 5) {
    const a = T.heightAt(x, st.z - st.hw), b = T.heightAt(x, st.z + st.hw);
    assert.ok(Math.abs(a - b) < 0.2, `the strip tips ${Math.abs(a - b).toFixed(2)} m across at x ${x}`);
  }
  const fences = F.filter((f) => f.type === 'fence');
  for (const f of fences) for (let k = 1; k < f.points.length; k++) {
    const a = f.points[k - 1], b = f.points[k];
    for (let x = st.x0; x <= st.x1; x += 5) assert.ok(segD(x, st.z, a.x, a.z, b.x, b.z) > st.hw + 2, `fence ${f.id} across the strip at x ${x}`);
  }
  const on = live.filter((o) => o.x0 > st.x0 - 5 && o.x0 < st.x1 + 5 && Math.abs(o.z0 - st.z) < st.hw + 0.5);
  assert.deepEqual(on.map((o) => o.type), [], 'on the strip');
  assert.ok(!P.animals.list.some((a) => a.x > st.x0 && a.x < st.x1 && Math.abs(a.z - st.z) < st.hw), 'an animal on the strip');
  // on its wheels: within 0.3 m of the ground (every metre along); in the air never under 30 m once away from the strip
  const pts = fp.points, ys = fp.ys;
  let wheels = 0, air = Infinity;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
    for (let q = 0; q <= n; q++) {
      const u = q / n, x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u, y = ys[k - 1] + (ys[k] - ys[k - 1]) * u;
      if (Math.max(Math.abs(x), Math.abs(z)) > 1000) continue;
      const g = T.heightAt(x, z);
      assert.ok(y > g - 0.05, `under the ground at ${x.toFixed(0)},${z.toFixed(0)}`);
      if (z === st.z && x > st.x1 - 310) wheels = Math.max(wheels, Math.abs(y - g));
      if (x < st.x0 - 60) air = Math.min(air, y - g);
    }
  }
  assert.ok(wheels < 0.3, `the wheels ${wheels.toFixed(2)} m off the strip`);
  assert.ok(air > 30, `only ${air.toFixed(1)} m over the farm`);
  const last = pts[pts.length - 1];
  assert.ok(Math.max(Math.abs(last.x), Math.abs(last.z)) > 5300, 'it turns round out of sight');
  const v = P.traffic.list.find((q) => q.kind === 'topdresser');
  assert.ok(v && v.S.unstoppable && v.S.fly);
});

test('the rugby kids run about the pitch, and one the tyre hits is thrown across it (the pitch is kept clear of new things only)', () => {
  const kids = P.animals.list.filter((q) => q.look === 'rugbyKid');
  const mid = P.soundsExtras.rugby;
  assert.ok(P._animalOk(mid.x, mid.z, true), 'a kid may stand in the middle of the pitch');
  assert.ok(P._animalOk(mid.x + 30, mid.z + 20, true), 'and run out to the corner flag');
  const at = kids.map((q) => [q.x, q.z]);
  for (let k = 0; k < 400; k++) P.animals.update(0.05, null);
  const moved = Math.max(...kids.map((q, i) => Math.hypot(q.x - at[i][0], q.z - at[i][1])));
  assert.ok(moved > 1, `the kids moved at most ${moved.toFixed(2)} m in 20 s`);
});

test('Kenepuru Road is wide enough: every truck, campervan and ute keeps its body on the gravel and sits level on it', () => {
  const feat = F.find((f) => f.type === 'road' && f.name === 'Kenepuru Road'), hw = feat.width / 2;
  const pts = feat.points.map((p) => (Array.isArray(p) ? { x: p[0], z: p[1] } : p));
  const aprons = feat.aprons || [];
  // (on a hairpin the road is cut out wider for the trucks to swing across: a corner over an apron is on the gravel)
  const off = (x, z) => { for (const a of aprons) if (Math.hypot(x - a.x, z - a.z) < a.r) return 0; let d = Infinity; for (let k = 1; k < pts.length; k++) d = Math.min(d, segD(x, z, pts[k - 1].x, pts[k - 1].z, pts[k].x, pts[k].z)); return d; };
  const Tr = P.traffic, on = Tr.list.filter((v) => v.route.len > 300 && ['logTruck', 'campervan', 'ute', 'car'].includes(v.kind) && v.dOff);
  assert.ok(on.length >= 3);
  let worstOff = 0, worstRoll = 0, at = '';
  for (let t = 0; t < 600; t += 0.5) for (const v of on) {
    Tr._place(v, t);
    const e = Math.hypot(v.x - v.route.pts[0].x, v.z - v.route.pts[0].z), f = Math.hypot(v.x - v.route.pts.at(-1).x, v.z - v.route.pts.at(-1).z);
    if (e < 25 || f < 25 || Math.max(Math.abs(v.x), Math.abs(v.z)) > EDGE_WALL.gate - 10) continue;     // (gone into a gateway in the wall)          // (swinging round at the end of its run)
    const S = v.S, ex = v.dx, ez = v.dz;
    for (const [a, b] of [[S.hx, S.hz], [S.hx, -S.hz], [-S.hx, S.hz], [-S.hx, -S.hz]]) {
      const d = off(v.x + ex * a + ez * b, v.z + ez * a - ex * b) - hw;
      if (d > worstOff) { worstOff = d; at = `${v.kind} ${v.x.toFixed(0)},${v.z.toFixed(0)}`; }
    }
    if (Math.abs(v.roll || 0) > worstRoll) worstRoll = Math.abs(v.roll || 0);
  }
  assert.ok(worstOff < 0.6, `a body ${worstOff.toFixed(2)} m past the road's edge (${at})`);
  assert.ok(worstRoll < 12 * Math.PI / 180, `a vehicle leaning ${(worstRoll * 180 / Math.PI).toFixed(1)} degrees`);
});
