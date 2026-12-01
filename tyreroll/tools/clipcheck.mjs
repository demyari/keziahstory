// Clipping audit: how far the tyre's RIGID shape dips below the physics surface (terrain.heightAt), on the real
// terrain, at rest per ground type, rolling at various speeds/slopes, and on landings.
// Usage: node tools/clipcheck.mjs [wheel,...]     wheels: bike, bareCar, car, truck, tractor (default all)
//
// pen  = max over a dense set of points on the rounded-cylinder shape of (local plane penetration), metres
// rep  = body.contact.deflection + body.contact.sink (what the renderer is told the squash is)
// tol  = max(1.5 * m g / k_tyre, 1 cm) (+ the ground's sink layer on soft ground)
import { buildWheelSpec } from '../js/data/tyres.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { Terrain } from '../js/world/terrain.js';
import { GROUND_LIST } from '../js/world/grounds.js';

const WHEELS = {
  bike: ['roadBike', 'bikeSpoked', 0],
  bareCar: ['car', 'none', 1],
  car: ['car', 'steel', 1],
  truck: ['truck', 'truckSteel', 1],
  tractor: ['tractorRear', 'tractorSteel', 0],
};
const only = process.argv[2] ? process.argv[2].split(',') : Object.keys(WHEELS);
const terrain = new Terrain();
const S = { h: 0, nx: 0, ny: 1, nz: 0, ground: null };

export const DEEP = { s: 0, psi: 0, rr: 0, full: false };
const BAD = [];
/** Rigid-shape penetration below the terrain (max over shape points), metres. */
export function rigidPen(b) {
  const ux = b.axis.x, uy = b.axis.y, uz = b.axis.z;
  let ex = uy * ux, ey = -1 + uy * uy, ez = uy * uz;   // -Y projected into the disc plane
  let el = Math.hypot(ex, ey, ez);
  if (el < 1e-3) { ex = 1 - ux * ux; ey = -ux * uy; ez = -ux * uz; el = Math.hypot(ex, ey, ez) || 1; }
  ex /= el; ey /= el; ez /= el;
  const fx = uy * ez - uz * ey, fy = uz * ex - ux * ez, fz = ux * ey - uy * ex;
  const { a, b: hb, rs } = b;
  let best = -Infinity;
  const c = b.position;
  for (const s of [-hb, -hb / 2, 0, hb / 2, hb]) {
    const full = (s === -hb || s === hb);
    const n = full ? 48 : 24;
    for (let k = 0; k < n; k++) {
      const psi = full ? (k / n) * 2 * Math.PI : (-90 + (180 * k) / (n - 1)) * Math.PI / 180;
      for (const rr of full ? [a, a * 0.6] : [a]) {
        const qx = c.x + s * ux + rr * (Math.cos(psi) * ex + Math.sin(psi) * fx);
        const qy = c.y + s * uy + rr * (Math.cos(psi) * ey + Math.sin(psi) * fy);
        const qz = c.z + s * uz + rr * (Math.cos(psi) * ez + Math.sin(psi) * fz);
        terrain.sample(qx, qz, S);
        const pen = rs - S.ny * (qy - S.h);
        if (pen > best) { best = pen; DEEP.s = s / (hb || 1); DEEP.psi = psi; DEEP.rr = rr / a; DEEP.full = full; }
      }
    }
  }
  return best;
}

function pct(arr, p) { if (!arr.length) return NaN; const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }
const mm = (v) => (Number.isFinite(v) ? (v * 1000).toFixed(1) : '-').padStart(7);

function findSpots() {
  const spots = {};
  for (let z = -900; z < 900; z += 7) {
    for (let x = -900; x < 900; x += 7) {
      const g = terrain.groundAt(x, z);
      if (g.isWater || spots[g.id]) continue;
      if (terrain.slopeAt(x, z) > 0.06) continue;
      let ok = true;
      for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4], [3, 3], [-3, -3]]) if (terrain.groundAt(x + dx, z + dz) !== g) ok = false;
      if (ok) spots[g.id] = { x, z };
    }
  }
  return spots;
}

const spots = findSpots();
for (const wname of only) {
  const spec = buildWheelSpec(...WHEELS[wname]);
  const tolBase = Math.max(1.5 * spec.mass * 9.81 / spec.radialStiffness, 0.01);
  console.log(`\n=== ${wname}: ${spec.name}  m=${spec.mass.toFixed(1)} kg  k=${(spec.radialStiffness / 1e3).toFixed(0)} kN/m  mg/k=${mm(spec.mass * 9.81 / spec.radialStiffness)} mm  tol=${mm(tolBase)} mm`);
  // ---- at rest per ground
  const restRows = [];
  for (const g of GROUND_LIST) {
    const sp = spots[g.id];
    if (!sp) continue;
    const b = new TyreBody(spec);
    b.applyLaunch({ speed: 0, position: { x: sp.x, y: terrain.heightAt(sp.x, sp.z), z: sp.z }, heading: 0, terrain });
    for (let i = 0; i < 180; i++) b.step(1 / 60, terrain);
    const pen = rigidPen(b);
    const rep = b.contact ? b.contact.deflection + b.contact.sink : NaN;
    restRows.push(`${g.id.padEnd(11)} pen ${mm(pen)}  rep ${mm(rep)}  defl ${mm(b.contact ? b.contact.deflection : NaN)}  sink ${mm(b.contact ? b.contact.sink : NaN)}  sinkage ${mm(g.sinkage)}  ${b.state} lean ${(b.lean * 57.3).toFixed(0)}deg slope ${(terrain.slopeAt(b.position.x, b.position.z)*57.3).toFixed(1)}`);
  }
  console.log('at rest (mm):\n  ' + restRows.join('\n  '));
  // ---- rolling runs from every launch site at three powers + bowled speeds on a pasture
  const buckets = {};
  const add = (key, pen, rep, tol) => {
    const bk = buckets[key] || (buckets[key] = { pen: [], ex: [], over: 0, n: 0 });
    bk.pen.push(pen); bk.n++;
    if (Number.isFinite(rep)) bk.ex.push(pen - rep);
    if (pen > tol) bk.over++;
  };
  for (const site of terrain.launchSites) {
    for (const speed of [5, 10, 20]) {
      const b = new TyreBody(spec);
      b.applyLaunch({ speed, position: site.position, heading: site.heading, terrain });
      let lastAir = 0, landT = -1;
      for (let i = 0; i < 60 * 25; i++) {
        b.step(1 / 60, terrain);
        if (b.state === 'stopped' || b.submerged > 0) break;
        if (b.stats.airborne) { lastAir = b.stats.airTime; continue; }
        if (lastAir > 0.12) { landT = b.simTime; lastAir = 0; }
        const g = b.ground; if (!g) continue;
        const v = b.stats.speed;
        const pen = rigidPen(b);
        const rep = b.contact ? b.contact.deflection + b.contact.sink : NaN;
        const firm = g.sinkage <= 0.02;
        const tol = tolBase + (firm ? g.sinkage : g.sinkage * 1.6);
        const slope = terrain.slopeAt(b.position.x, b.position.z);
        const landing = b.simTime - landT < 0.15;
        const sb = v < 3 ? 'v<3' : v < 7.5 ? 'v~5' : v < 15 ? 'v~10' : 'v>15';
        add(landing ? 'landing' : (firm ? 'firm ' : 'soft ') + sb, pen, rep, tol);
        if (process.env.CLIP_DEBUG && pen - rep > 0.02 && BAD.length < 6) BAD.push(`   contact: active=${b.contact.active} pt=(${b.contact.px.toFixed(2)},${b.contact.py.toFixed(2)},${b.contact.pz.toFixed(2)}) n=(${b.contact.nx.toFixed(2)},${b.contact.ny.toFixed(2)},${b.contact.nz.toFixed(2)}) defl=${(b.contact.deflection*1000).toFixed(0)} sink=${(b.contact.sink*1000).toFixed(0)} | deepest rigid pt psi=${(DEEP.psi*57.3).toFixed(0)} s=${DEEP.s} c=(${b.position.x.toFixed(2)},${b.position.y.toFixed(2)},${b.position.z.toFixed(2)}) h(c)=${terrain.heightAt(b.position.x,b.position.z).toFixed(2)} ground=${g.id} sinkLayer=${(b.sink*1000).toFixed(0)}`);
        if (process.env.CLIP_DEBUG && pen - rep > 0.02) BAD.push(`${landing ? 'L' : 'R'} ex=${((pen - rep) * 1000).toFixed(0)}mm s=${DEEP.s.toFixed(2)} psi=${(DEEP.psi * 57.3).toFixed(0)} rr=${DEEP.rr.toFixed(1)} lean=${(b.lean * 57.3).toFixed(0)} slope=${(slope * 57.3).toFixed(0)} v=${v.toFixed(1)} vy=${b.velocity.y.toFixed(1)} ${b.state}`);
        if (!landing && slope > 0.45) add('steep>24deg', pen, rep, tol);
      }
    }
  }
  if (process.env.CLIP_DEBUG) { console.log(BAD.slice(0, 40).join('\n')); BAD.length = 0; }
  console.log('rolling (mm):            n   p50     p95     p99     max   | pen-rep p50   p95    max  | >tol');
  for (const k of Object.keys(buckets).sort()) {
    const bk = buckets[k];
    console.log(`  ${k.padEnd(14)} ${String(bk.n).padStart(6)} ${mm(pct(bk.pen, 0.5))} ${mm(pct(bk.pen, 0.95))} ${mm(pct(bk.pen, 0.99))} ${mm(Math.max(...bk.pen))} | ${mm(pct(bk.ex, 0.5))} ${mm(pct(bk.ex, 0.95))} ${mm(bk.ex.length ? Math.max(...bk.ex) : NaN)} | ${(100 * bk.over / bk.n).toFixed(1)}%`);
  }
}
