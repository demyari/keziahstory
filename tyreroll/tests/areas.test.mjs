// The places (world/areas.js) and what stands on them: each area builds its own hill and its own things, the same
// seed lays out the same hill twice, every new kind of thing is named, drawn, scored and actually used somewhere,
// every place has its barrels, and every launch spot has its planned data (ramps, hoops, ends, medals).
import { SUN_DIR } from '../js/render/light.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AREAS, ALL_SITE_IDS, areaOfSite } from '../js/world/areas.js';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { STUFF, AREA_STUFF_IDS } from '../js/world/props/stuffData.js';
import { ROAM_KITS } from '../js/world/props/kits.js';
import { RAMP_DATA } from '../js/world/rampData.js';
import { TARGET_DATA } from '../js/game/targetData.js';
import { END_DATA } from '../js/world/props/endData.js';
import { SPOT_MEDALS } from '../js/data/spotMedals.js';
import { segsCross } from '../js/world/props/util.js';
import { Scoring } from '../js/game/scoring.js';

const built = new Map();
const world = (id) => {
  if (!built.has(id)) { const T = new Terrain(undefined, { area: id }); built.set(id, { T, P: new Props(T) }); }
  return built.get(id);
};
const countOf = (P, type) => P.stuff.list.filter((o) => o.type === type).length;
// what stands across the hills: wire spans (Awhitu, the Sounds) and wall pieces (Japan and Nepal, props/kits.js
// buildWalls). n: how many 5 m wire spans' worth of fence each is.
const barriers = (P) => [...P.fences.spans.filter((s) => s.type === 'wire').map((q) => ({ a: q.a, b: q.b, name: q.line && q.line.name, n: 1 })),
  ...(P.wallSpans || []).map((q) => ({ a: q.a, b: q.b, name: q.name, n: Math.hypot(q.b.x - q.a.x, q.b.z - q.a.z) / 5 }))];

test('every area has its own launch spots, and every spot belongs to one area', () => {
  const ids = AREAS.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(ALL_SITE_IDS).size, ALL_SITE_IDS.length, 'a spot id is used twice');
  for (const a of AREAS) for (const s of a.siteIds) assert.equal(areaOfSite(s), a.id);
  for (const id of ['kumano', 'ghandruk', 'kenepuru']) {
    const { T } = world(id);
    assert.deepEqual(T.launchSites.map((s) => s.id).filter((s) => s !== 'bigAir').sort(), AREAS.find((a) => a.id === id).siteIds.filter((s) => s !== 'bigAir').sort());
  }
});

test('every new kind of thing has a name, a model and a score', () => {
  assert.ok(AREA_STUFF_IDS.length >= 20);
  for (const k of AREA_STUFF_IDS) {
    const t = STUFF[k];
    assert.ok(t.name && typeof t.name === 'string', k + ' has no name');
    assert.ok(Array.isArray(t.parts) && t.parts.length > 0, k + ' has no parts');
    assert.ok(t.award || t.awards, k + ' scores nothing');
  }
});

test('every new kind of thing stands somewhere in one of the new places (laid out or dealt down the hill)', () => {
  const used = new Set();
  for (const id of ['kumano', 'ghandruk', 'kenepuru']) {
    const { P } = world(id);
    for (const o of P.stuff.list) used.add(o.type);
    const kit = ROAM_KITS[AREAS.find((a) => a.id === id).kit];
    if (kit) for (const k of Object.keys(kit.pool)) used.add(k);
  }
  const unused = AREA_STUFF_IDS.filter((k) => !used.has(k));
  assert.deepEqual(unused, []);
});

test('barrels everywhere: every place has plenty of red drums', () => {
  for (const a of AREAS) {
    const { P } = world(a.id);
    P.shuffle(7, a.siteIds[0]);
    assert.ok(countOf(P, 'redDrum') >= 40, `${a.id}: only ${countOf(P, 'redDrum')} red drums`);
  }
});

test('the same seed lays out the same hill, and deals the same loose stuff each roll (both phones see one hill)', () => {
  for (const id of ['kumano', 'ghandruk', 'kenepuru']) {
    const sig = (P) => P.stuff.list.filter((o) => !o.roam).map((o) => `${o.type}${o.x0.toFixed(2)},${o.z0.toFixed(2)}`).join('|') + '#' + P.trees.trees.length + '#' + P.animals.list.length;
    // what the roll deals: every roaming thing that is out, and where (review 12: the part two phones must agree on every round)
    const deal = (P, seed, site) => { P.shuffle(seed, site); return P.stuff.list.filter((o) => o.roam && !o.out).map((o) => `${o.type}${o.x0.toFixed(2)},${o.z0.toFixed(2)}`).join('|'); };
    const a = world(id).P, T2 = new Terrain(undefined, { area: id }), b = new Props(T2);
    assert.equal(sig(b), sig(a), id + ' laid out differently the second time');
    const site = T2.launchSites[1].id;
    const da = deal(a, 4242, site), db = deal(b, 4242, site);
    assert.ok(da.length > 1000, id + ': nothing dealt');
    assert.equal(db, da, id + ' dealt the loose stuff differently');
    assert.notEqual(deal(a, 4243, site), da, id + ': another roll dealt the same');
  }
});

test('the Sounds: the jetty runs out over the water, the baches look at the sea, the mussel floats are afloat', () => {
  const { T, P } = world('kenepuru');
  const J = P.bay.jetty;
  assert.ok(J, 'no jetty');
  assert.ok(T.heightAt(J.x, J.z) > -1.5, 'the jetty does not start at the shore');
  assert.ok(T.heightAt(J.x1, J.z1) < -2, 'the jetty does not end over the water');
  assert.ok(P.bay.baches.length >= 6);
  // (out of the front door, local +Z, the sea within 250 m: review 12)
  for (const h of P.bay.baches) {
    let wet = false;
    for (let d = 5; d <= 250 && !wet; d += 5) wet = T.heightAt(h.x + Math.sin(h.yaw) * d, h.z + Math.cos(h.yaw) * d) < 0;
    assert.ok(wet, `the bach at ${h.x}, ${h.z} does not look at the sea`);
  }
  const floats = P.stuff.list.filter((o) => o.type === 'musselBuoy');
  assert.ok(floats.length >= 60);
  for (const o of floats) assert.ok(T.heightAt(o.x0, o.z0) < -1, 'a mussel float is on dry land');
  assert.ok(P.trees.trees.filter((t) => t.species === 'pine').length > 300, 'no pine block');
  assert.ok(P.trees.trees.filter((t) => t.species === 'beech').length > 100, 'no beech in the bush');
  assert.ok(countOf(P, 'pineStump') > 50 && countOf(P, 'logPile') > 4, 'no clear-fell');
  assert.ok(P.animals.list.some((a) => a.look === 'weka'), 'no weka');
});

test("Awhitu's farm has none of the other places' things laid out on it", () => {
  const { P } = world('awhitu');
  assert.equal(P.kit, 'nz');
  assert.equal(P.bay, undefined);
  const set = new Set(P.stuff.list.filter((o) => !o.roam).map((o) => o.type));
  for (const k of AREA_STUFF_IDS) assert.ok(!set.has(k), k + ' laid out at Awhitu');
});

test('fences to smash below every spot in every place (the game is about fences: Kumano had 0.7 km off the runs, Ghandruk none)', () => {
  for (const a of AREAS) {
    const { T, P } = world(a.id);
    const spans = barriers(P);
    T.launchSites.forEach((s, i) => {
      if (s.bigAir || s.id === 'msClearfell' || s.id === 'msRoad' || ['lighthouse', 'hamiltonsGap', 'wreckers'].includes(s.id)) return;   // (the clear-fell, the road and the beach and dune runs are meant to be open)
      // where the tyres go: down the fall line (it bends away from the spot's heading on some hills), 15-500 m out
      const fl = P.fallLines[i].filter((p) => p.s >= 15 && p.s <= 500);
      const n = Math.round(spans.filter((q) => {
        const mx = (q.a.x + q.b.x) / 2, mz = (q.a.z + q.b.z) / 2;
        return fl.some((p) => (p.x - mx) ** 2 + (p.z - mz) ** 2 < 100 * 100);
      }).reduce((t, q) => t + q.n, 0));
      // (as many as Awhitu's least fenced farm runs have, ~100 over 500 m; fewer for a run that is in the sea sooner)
      const len = Math.min(500, P.fallLines[i][P.fallLines[i].length - 1].s) - 15, need = Math.round(80 * len / 485);
      assert.ok(n >= need, `${s.id}: only ${n} fence spans within 100 m of the ${len + 15} m below it (want ${need})`);
    });
  }
});

// where each fence span or wall piece crosses a spot's fall line: [{ s (m down the line), drop (m below the top), name }]
// (one crossing per line: a wall's pieces either side of where it crosses are the same wall)
const crossings = (T, P, i) => {
  const fl = P.fallLines[i], y0 = T.heightAt(fl[0].x, fl[0].z), out = [];
  for (const q of barriers(P)) {
    for (let k = 1; k < fl.length; k++) {
      const a = fl[k - 1], b = fl[k];
      if (segsCross(a.x, a.z, b.x, b.z, q.a.x, q.a.z, q.b.x, q.b.z)) { out.push({ s: b.s, drop: y0 - T.heightAt(b.x, b.z), name: q.name }); break; }
    }
  }
  out.sort((u, v) => u.s - v.s);
  return out.filter((c, k) => k === 0 || c.s - out[k - 1].s > 3);
};

test('the fences cross the runs (not only run beside them): at least two across every fenced fall line in 15-500 m', () => {
  for (const id of ['kumano', 'ghandruk']) {
    const { T, P } = world(id);
    T.launchSites.forEach((s, i) => {
      if (s.bigAir) return;
      const n = crossings(T, P, i).filter((c) => c.s >= 15 && c.s <= 500).length;
      assert.ok(n >= 2, `${s.id}: ${n} fences across its fall line`);
    });
  }
});

test('no fence across a run before the hill has dropped 35 m (Kumano\'s gentle tops: a fence at 90 m stopped half the throws dead at 30 km/h)', () => {
  for (const id of ['kumano', 'ghandruk']) {
    const { T, P } = world(id);
    T.launchSites.forEach((s, i) => {
      if (s.bigAir) return;
      const first = crossings(T, P, i).find((c) => c.s >= 15);
      if (first) assert.ok(first.drop >= 35, `${s.id}: the ${first.name} crosses at ${first.s} m, only ${first.drop.toFixed(0)} m below the top`);
    });
  }
});

test('Japan and Nepal have walls of their own, not NZ wire fences (user: "should be rock walls and what not to fit the country")', () => {
  const want = { kumano: ['stoneWall', 'bambooFence'], ghandruk: ['dryStoneWall', 'fieldWall'] };
  for (const a of ['kumano', 'ghandruk']) {
    const { P } = world(a);
    assert.equal(P.fences.spans.filter((q) => q.type === 'wire').length, 0, `${a} still has wire fences`);
    for (const k of want[a]) assert.ok(countOf(P, k) > 500, `${a}: only ${countOf(P, k)} pieces of ${k}`);
    // every piece breaks, and says so with a score and a sound
    for (const k of want[a]) { const t = STUFF[k]; assert.ok(t.smash && t.smash.J > 0 && t.award && t.award.pts > 0 && t.snd, k); }
  }
});

test('a wall piece stands on the ground: its footing reaches below the ground at both ends and its top stays above it', () => {
  for (const a of ['kumano', 'ghandruk']) {
    const { T, P } = world(a);
    let n = 0;
    for (const o of P.stuff.list) {
      if (!/Wall|bamboo/.test(o.type) || (n++ % 7)) continue;
      const half = 1.2 * o.sx, cx = Math.cos(o.yaw), cz = -Math.sin(o.yaw), top = o.base + 2 * o.hy;
      for (const e of [-1, 1]) {
        const g = T.heightAt(o.x0 + cx * half * e, o.z0 + cz * half * e);
        assert.ok(o.base - 0.45 <= g + 1e-6, `${a} ${o.type} at ${o.x0.toFixed(0)},${o.z0.toFixed(0)}: the ground is ${(o.base - g).toFixed(2)} m below its foot (its footing goes 0.4-0.5 m down)`);
        assert.ok(top - g >= 0.15, `${a} ${o.type} at ${o.x0.toFixed(0)},${o.z0.toFixed(0)}: buried (${(top - g).toFixed(2)} m showing)`);
      }
    }
  }
});

test('every spot in the new places points down the hill at its feet, not across it (Japan: the tyre kept turning left down the terraces)', () => {
  // the ground over the first 150 m in front of each spot (the road and trail spots follow their road) must fall within
  // 12 degrees, on average, of the way the spot faces. (Spots were aimed at a point far down the valley, up to 40-60
  // degrees off the ground's own fall; on terraces the treads look level, so the turn toward the real fall looked wrong.)
  for (const id of ['kumano', 'ghandruk', 'kenepuru']) {
    const { T } = world(id);
    for (const s of T.launchSites) {
      if (s.road || s.bigAir) continue;
      const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading);
      let sum = 0, n = 0;
      for (let d = 15; d <= 150; d += 5) {
        const x = s.position.x + fx * d, z = s.position.z + fz * d, e = 8;
        const gx = (T.heightAt(x + e, z) - T.heightAt(x - e, z)) / (2 * e), gz = (T.heightAt(x, z + e) - T.heightAt(x, z - e)) / (2 * e);
        if (Math.hypot(gx, gz) < 0.05) continue;
        let a = Math.atan2(gx, gz) - s.heading;
        while (a > Math.PI) a -= 2 * Math.PI;
        while (a < -Math.PI) a += 2 * Math.PI;
        sum += a; n++;
      }
      const skew = (sum / n) * 180 / Math.PI;
      assert.ok(Math.abs(skew) <= 12, `${s.id}: the ground falls ${skew.toFixed(0)} degrees to the ${skew > 0 ? 'left' : 'right'} of where it points`);
    }
  }
});

test('every launch spot has its ramps, hoops, run ends and medals planned', () => {
  for (const id of ALL_SITE_IDS) {
    // (at least one: a spot with none shows nothing when Ramps is on, and still takes the medals away, review 1.23)
    assert.ok(Array.isArray(RAMP_DATA[id]) && RAMP_DATA[id].length > 0, id + ': no ramps (node tools/plan-ramps.mjs --area=...)');
    assert.ok(Array.isArray(TARGET_DATA[id]) && TARGET_DATA[id].length > 0, id + ': no hoops (node tools/plan-targets.mjs --area=...)');
    assert.ok(Array.isArray(END_DATA[id]) && END_DATA[id].length > 0, id + ': no run ends (node tools/plan-ends.mjs --area=...)');
    const m = SPOT_MEDALS[id];
    assert.ok(Array.isArray(m) && m.length === 3 && m[0] < m[1] && m[1] < m[2], id + ': no medals (node tools/spot-scores.cjs)');
  }
});

test('the bridges can be rolled across: a sloping deck, no step between planks, no wall at the end (review 12)', () => {
  for (const id of ['kumano', 'ghandruk']) {
    const { T, P } = world(id);
    const deck = P.colliders.filter((c) => c.kind === 'bridge');
    assert.ok(deck.length >= 4, id + ': no bridge');
    // the top of the deck at either end of each plank (local +X runs from the first bank to the second)
    const ends = deck.map((c) => {
      const p = c.pitch || 0, top = (lx) => ({ x: c.cx + Math.cos(c.yaw) * lx * Math.cos(p), z: c.cz - Math.sin(c.yaw) * lx * Math.cos(p), y: c.cy + lx * Math.sin(p) + c.hy * Math.cos(p) });
      return [top(-c.hx), top(c.hx)];
    });
    for (let i = 1; i < ends.length; i++) assert.ok(Math.abs(ends[i][0].y - ends[i - 1][1].y) < 0.15, `${id}: a ${Math.abs(ends[i][0].y - ends[i - 1][1].y).toFixed(2)} m step between planks ${i - 1} and ${i}`);
    for (const e of [ends[0][0], ends[ends.length - 1][1]]) {
      const lip = e.y - T.heightAt(e.x, e.z);
      assert.ok(lip < 0.45, `${id}: the deck starts ${lip.toFixed(2)} m above the bank`);
    }
  }
});

test('Kumano: the shrine looks down its torii path, and every village house looks at the road (review 12)', () => {
  const { T } = world('kumano');
  const front = (yaw) => [Math.sin(yaw), Math.cos(yaw)];           // a building's front (its local +Z)
  const sh = T.features.find((f) => f.type === 'shrineSite'), row = T.features.find((f) => f.type === 'toriiRow');
  const g = row.gates[0], [fx, fz] = front(sh.yaw), L = Math.hypot(g.x - sh.x, g.z - sh.z);
  assert.ok((fx * (g.x - sh.x) + fz * (g.z - sh.z)) / L > 0.8, 'the shrine turns its back on the torii');
  const road = T.features.find((f) => f.type === 'road' && /valley/i.test(f.name)) || T.features.find((f) => f.type === 'road');
  const pts = road.points.map((p) => (Array.isArray(p) ? { x: p[0], z: p[p.length - 1] } : p));
  for (const h of T.features.find((f) => f.type === 'village').houses) {
    let best = null;
    for (const p of pts) { const d = Math.hypot(p.x - h.x, p.z - h.z); if (!best || d < best.d) best = { d, p }; }
    const [hx, hz] = front(h.yaw);
    assert.ok((hx * (best.p.x - h.x) + hz * (best.p.z - h.z)) / best.d > 0.3, `the house at ${h.x}, ${h.z} turns its back on the road`);
  }
});

test("the trees' baked shade falls away from that place's own sun (review 12)", () => {
  for (const id of ['awhitu', 'kumano']) {
    const { T, P } = world(id);
    const sun = (T.look && T.look.sky && T.look.sky.sunDir) || SUN_DIR;
    const l = Math.hypot(sun[0], sun[2]);
    assert.ok(Math.abs(P.shade.dir[0] + sun[0] / l) < 1e-6 && Math.abs(P.shade.dir[1] + sun[2] / l) < 1e-6, id + ': the shade is pulled the wrong way');
  }
});

test("Ghandruk: a tyre hits the stupa's stepped base, not only its dome (review 12)", () => {
  const { P } = world('ghandruk');
  const st = P.colliders.filter((c) => c.kind === 'stupa');
  assert.ok(st.length > 0, 'no stupa');
  const big = st.filter((c) => c.type === 'box' && c.hx >= 4.4 && c.hz >= 4.4);
  assert.ok(big.length >= 1, 'the 9 m base has no collider of its own');
});

// (user, after 1.25: "I hate the steps on the Nepal and Japan maps, they are boring, the tyre bounces constantly and misses
// every object". 1.26 took the terraces out and put a set piece every 45-70 m down each run.)
const lineAt = (fl, s) => {
  for (let k = 1; k < fl.length; k++) if (fl[k].s >= s) { const a = fl[k - 1], b = fl[k], t = (s - a.s) / ((b.s - a.s) || 1); return [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t]; }
  return null;
};
test('Japan and Nepal: no terrace steps down any run (the ground bends no more sharply than on Awhitu)', () => {
  // A kink: the height 1 m before and after a point, against the point itself (|h(s-1) - 2h(s) + h(s+1)|) over 0.3 m.
  // 1.25's terraced runs had 100-154 of them in 40-400 m and bends of up to 1.8 m; Awhitu's busiest run has 40, its sharpest 0.97.
  for (const id of ['kumano', 'ghandruk']) {
    const { T, P } = world(id);
    // (the Toll Road's cliff is a sheer drop on purpose: "sheer drops are fine", the user, 1.26. The ground within 12 m of its
    // guard rail is left out here; highway.test.mjs checks that the cliff really drops 10 m or more.)
    const hw = T.features.find((f) => f.type === 'highway');
    const atCliff = (x, z) => !!hw && hw.rail.some((q) => Math.hypot(q.x - x, q.z - z) < 12);
    P.fallLines.forEach((fl, si) => {
      if (!fl || fl.length < 2) return;
      const end = Math.min(fl[fl.length - 1].s, 400);
      let worst = 0, kinks = 0;
      for (let s = 40; s + 1 < end; s += 0.5) {
        const a = lineAt(fl, s - 1), b = lineAt(fl, s), c = lineAt(fl, s + 1);
        if (!a || !c) break;
        if (atCliff(b[0], b[1])) continue;
        const k = Math.abs(T.heightAt(a[0], a[1]) - 2 * T.heightAt(b[0], b[1]) + T.heightAt(c[0], c[1]));
        worst = Math.max(worst, k); if (k > 0.3) kinks++;
      }
      const sid = T.launchSites[si].id;
      assert.ok(kinks <= 30, `${sid}: ${kinks} kinks`);
      assert.ok(worst < 0.8, `${sid}: a ${worst.toFixed(2)} m bend`);
    });
  }
});

test('Japan and Nepal: something to hit on every run, not only the walls (30 things or more within 6 m of each line, 30-400 m down)', () => {
  // (1.25: 3-19 on most of them; Awhitu's runs have 7-92)
  for (const id of ['kumano', 'ghandruk']) {
    const { T, P } = world(id);
    P.fallLines.forEach((fl, si) => {
      if (!fl || fl.length < 2 || T.launchSites[si].road) return;       // (the road spots run down a road: nothing stands on it)
      let near = 0;
      for (const o of P.stuff.list) {
        if (/Wall|Fence/.test(o.type)) continue;
        let d = 1e9, s = 0;
        for (const q of fl) { const e = Math.hypot(q.x - o.x, q.z - o.z); if (e < d) { d = e; s = q.s; } }
        if (d < 6 && s > 30 && s < 400) near++;
      }
      assert.ok(near >= 30, `${T.launchSites[si].id}: ${near} things by the run`);
    });
  }
});

test('Japan and Nepal: a wall gives way to a rolling tyre about as an Awhitu fence does (a stronger one ended most runs at the second wall)', () => {
  for (const k of ['stoneWall', 'dryStoneWall', 'fieldWall', 'bambooFence']) assert.ok(STUFF[k].smash.J <= 30, `${k} J ${STUFF[k].smash.J}`);
});
