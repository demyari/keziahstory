#!/usr/bin/env node
// Is everything built on the hill standing properly on it? (1.34) Builds every area as the game does (headless: no
// three.js drawing, no DOM) and checks every building, shed, deck, shrine, torii, parked vehicle, fence post and the
// traffic driving about:
//   (a) plumb: nothing built is tipped (pitch 0, roll 0), and no building's collider is either
//   (b) no wall is buried: each floor stands at or above the highest ground under its footprint (5 x 5 grid); a
//       'footing' (a bridge tower's) may be buried, it must only reach FOOT.plinth below the lowest ground
//   (c) nothing floats: every post and stilt goes into the ground under it, every plinth below the lowest ground under
//       it, every parked vehicle's wheels sit on the ground (within 6 cm), fence posts stand on the ground plumb and
//       sunk 0.25 m, traffic keeps roll 0 with no wheel or bumper in the road
//   and no graded bench changes a launch spot's own ground (10 m round it, against a build with nothing graded).
//
//   node tools/check-prop-placement.mjs [--area awhitu|kumano|ghandruk|kenepuru] [--json]
// Exits 1 when anything fails. Report per area: what was checked, and each failure (first 40).
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { AREAS } from '../js/world/areas.js';
import { footprint, FOOT } from '../js/world/props/footing.js';
import { EMBED } from '../js/world/props/fences.js';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const only = args.includes('--area') ? args[args.indexOf('--area') + 1] : null;
const asJson = args.includes('--json');
const BUILT = new Set(['house', 'woolshed', 'shed', 'shrine', 'gompa', 'pagoda', 'stupa', 'lighthouse', 'torii', 'ute', 'tank', 'trig', 'building']);
const TOL = 0.01;            // m: what counts as level with the ground
const WHEEL = 0.06;          // m: a parked wheel this far off the ground floats (or is buried)

export function checkArea(id) {
  const T = new Terrain(undefined, { area: id });
  const P = new Props(T);
  const fails = [], counts = { structures: 0, sheds: 0, posts: 0, vehicles: 0, wheels: 0, fencePosts: 0, colliders: 0, traffic: 0, trafficSamples: 0, pads: T.pads.length, spots: T.launchSites.length };
  const fail = (what, o, msg) => fails.push({ what, x: Math.round(o.x), z: Math.round(o.z), msg });
  for (const r of P.placements || []) {
    // (a)
    if (r.pitch !== 0 || r.roll !== 0) fail(r.kind, r, `tipped: pitch ${r.pitch} roll ${r.roll}`);
    if (r.cls === 'vehicle' || r.cls === 'shed') {
      counts[r.cls === 'shed' ? 'sheds' : 'vehicles']++;
      for (const w of r.wheels || []) {
        counts.wheels++;
        const g = T.heightAt(w.x, w.z);
        if (w.y > g + WHEEL) fail(r.kind, r, `${r.cls === 'shed' ? 'corner' : 'wheel'} floats ${(w.y - g).toFixed(2)} m over the ground`);
        if (w.y < g - WHEEL) fail(r.kind, r, `${r.cls === 'shed' ? 'corner' : 'wheel'} buried ${(g - w.y).toFixed(2)} m`);
      }
      continue;
    }
    counts.structures++;
    // (b) the floor over the highest ground under the whole footprint (bench and deck included)
    const fp = footprint(T, r.cx ?? r.x, r.cz ?? r.z, r.yaw, r.hx, r.hz);
    if (r.cls !== 'marker' && r.cls !== 'footing' && r.floor < fp.hi - TOL) fail(r.kind, r, `floor ${(fp.hi - r.floor).toFixed(2)} m below the highest ground under it`);
    // (c)
    if ((r.cls === 'stone' || r.cls === 'footing') && r.bottom > fp.lo - FOOT.plinth + TOL) fail(r.kind, r, `plinth stops ${(r.bottom - fp.lo).toFixed(2)} m from the lowest ground (want ${-FOOT.plinth})`);
    for (const q of r.posts || []) {
      counts.posts++;
      const g = T.heightAt(q.x, q.z);
      if (q.bottom > g - FOOT.sink + TOL) fail(r.kind, q, `post foot ${(q.bottom - g).toFixed(2)} m from the ground (want ${-FOOT.sink})`);
      if (q.top < g - TOL) fail(r.kind, q, `post top buried ${(g - q.top).toFixed(2)} m`);
    }
  }
  // (a) the colliders of everything built
  for (const c of P.colliders || P.static?.all?.() || []) {
    if (!c || !BUILT.has(c.kind)) continue;
    counts.colliders++;
    if ((c.pitch || 0) !== 0 || (c.roll || 0) !== 0) fail(c.kind, { x: c.cx ?? c.x, z: c.cz ?? c.z }, 'collider tipped');
  }
  // fence posts: on the ground, plumb, sunk EMBED
  for (const p of P.fences.posts) {
    counts.fencePosts++;
    const g = T.heightAt(p.x, p.z);
    if (Math.abs(p.y - g) > TOL) fail('fence post', p, `stands ${(p.y - g).toFixed(2)} m off the ground`);
    if ((p.theta || 0) !== 0) fail('fence post', p, `leans ${p.theta}`);
  }
  if (EMBED < FOOT.fenceSink - 1e-9) fails.push({ what: 'fence posts', x: 0, z: 0, msg: `sunk ${EMBED} m, want ${FOOT.fenceSink}` });
  // traffic: drive it for a minute and look at every vehicle every half second
  const tr = P.traffic, dt = 1 / 30;
  if (tr && tr.list.length) {
    counts.traffic = tr.list.length;
    for (let k = 0; k < 1800; k++) {
      tr.update(dt, null);
      if (k % 15) continue;
      for (const v of tr.list) {
        if (v.away || v.S.boat || v.S.rail) continue;
        counts.trafficSamples++;
        if (v.roll !== 0) fail(v.kind, v, `traffic rolled ${v.roll.toFixed(3)}`);
        const S = v.S, sp = Math.sin(v.pitch), cp = Math.cos(v.pitch), b = S.hz * 0.9;
        const pts = [[S.hx * 0.66, 0, 'wheel'], [-S.hx * 0.66, 0, 'wheel'], [S.hx, 0.22, 'bumper'], [-S.hx, 0.22, 'bumper']];
        for (const [a, up, part] of pts) for (const s of [-1, 1]) {
          const x = v.x + v.dx * a * cp + v.dz * b * s, z = v.z + v.dz * a * cp - v.dx * b * s, y = v.y + a * sp + up * cp;
          const g = T.heightAt(x, z);
          if (y < g - 0.02) fail(v.kind, v, `${part} ${(g - y).toFixed(2)} m into the road`);
        }
      }
    }
  }
  // every launch spot's own ground just as it was before anything was graded (12 m round it), against a fresh build
  const T0 = new Terrain(undefined, { area: id });
  for (const st of T.launchSites) {
    let worst = 0;
    for (let r = 0; r <= 10; r += 2.5) for (let a = 0; a < 16; a++) {
      const x = st.position.x + r * Math.cos(a * Math.PI / 8), z = st.position.z + r * Math.sin(a * Math.PI / 8);
      worst = Math.max(worst, Math.abs(T.groundHeightAt(x, z) - T0.groundHeightAt(x, z)));
      if (r === 0) break;
    }
    if (worst > 1e-6) fail('spot ' + st.id, st.position, `ground moved ${worst.toFixed(3)} m by a bench`);
  }
  return { id, counts, fails };
}

function main() {
  const ids = AREAS.map((a) => a.id).filter((id) => !only || id === only);
  let bad = 0;
  const out = [];
  for (const id of ids) {
    const r = checkArea(id);
    out.push(r);
    bad += r.fails.length;
    if (asJson) continue;
    const c = r.counts;
    console.log(`${id}: ${c.structures} structures (${c.posts} posts), ${c.vehicles} parked vehicles and ${c.sheds} small sheds (${c.wheels} wheels and corners), ${c.colliders} built colliders, ${c.fencePosts} fence posts, ${c.traffic} traffic (${c.trafficSamples} looks), ${c.pads} benches, ${c.spots} spots: ${r.fails.length ? r.fails.length + ' FAILED' : 'ok'}`);
    const seen = new Map();
    for (const f of r.fails) { const k = f.what + ': ' + f.msg.replace(/-?\d+(\.\d+)?/g, 'N'); seen.set(k, (seen.get(k) || 0) + 1); }
    for (const [k, n] of seen) console.log(`   ${n} x ${k}`);
    for (const f of r.fails.slice(0, 40)) console.log(`   - ${f.what} at (${f.x}, ${f.z}): ${f.msg}`);
  }
  if (asJson) console.log(JSON.stringify(out, null, 1));
  process.exit(bad ? 1 : 0);
}

// (run as a tool; imported by tests/placement.test.mjs for checkArea)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
