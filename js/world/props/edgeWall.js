// The wall round the edge of the map. The land is drawn in detail to 1024 m from the middle and is a rough ring past
// that, so a tyre that got out there rolled off the edge of the detail and could end up under the far land. A big
// wall now stands all the way round, EDGE_WALL.r from the middle (a square, like the map), and nothing gets past it:
// its pieces are plain boxes with no mass, nothing to break and no score, so they hold whatever hits them, and they
// reach far higher than they are drawn, so a tyre flying over the top is stopped too.
//
//   const W = buildEdgeWall(props)   -> { mesh, pieces, gates }   (props.edgeWall; the colliders are kind 'edgeWall')
//   EDGE_WALL = { r, half, H, gate } centre line, half its thickness, how high it stands above the ground, and how far
//                                    from the middle a gateway's dark face stands (traffic goes from sight there)
//
// It follows the ground, buried 3 m at its foot so no daylight shows under it on a slope, and stands H above the
// ground, or at least 1.2 m out of the sea where it runs through water (a low breakwater there, so the sea still
// looks like the sea). Where a road meets it there is a dark gateway the traffic drives into (traffic.js); the tyre
// still cannot get through. Its look fits each place: a concrete wall with a timber cap in Awhitu, a rock
// revetment in the Sounds, castle stonework with a white plaster wall and a tiled cap in Kumano, a dry-stone wall
// under slate in Ghandruk. One mesh, one draw call; built once, nothing per frame.
import { THREE, GeoBuilder, materials } from './util.js';

export const EDGE_WALL = { r: 975, half: 1.5, H: 7, gate: 975 - 1.5 - 1.75 };

const SEG = 16;             // m along the wall per piece
const FOOT = 3;             // m buried
const ABOVE = 120;          // m the pieces reach above what is drawn (a tyre flying over is stopped too)
const SEA_TOP = 1.2;        // m out of the water at least
const ROCKY = { mu: 0.7, restitution: 0.3, stiffness: 2.0e6, damping: 1.2e4 };

const hash = (n) => { const v = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };

// Cross-sections: polygons in (across, up), across from the wall's middle (+ = outward, away from the play area),
// up from the ground line at that point (the wall's top is at H; 0 is the ground; below 0 is buried). Each part is
// drawn along the wall with its own colour; `vary` shades it a little piece by piece (stones, panels).
const H = EDGE_WALL.H, h = EDGE_WALL.half;
const LOOKS = {
  nz: [
    { poly: [[-h, -FOOT], [-h + 0.25, H - 0.55], [h, H - 0.55], [h, -FOOT]], color: 0x9c9a93, vary: 0.06 },                 // precast concrete panels
    { poly: [[-h + 0.1, H - 0.55], [-h + 0.1, H], [h + 0.1, H], [h + 0.1, H - 0.55]], color: 0x5f4a35, vary: 0.05 },      // timber capping
  ],
  sounds: [
    { poly: [[-h - 1.6, -FOOT], [-h - 0.2, H - 0.4], [-h + 0.6, H], [h + 0.4, H - 0.2], [h + 1.4, -FOOT]], color: 0x9a958a, vary: 0.14 }, // piled rock
  ],
  kumano: [
    { poly: [[-h - 1.3, -FOOT], [-h - 0.05, H - 2.0], [h, H - 2.0], [h, -FOOT]], color: 0x9d988c, vary: 0.12 },               // battered stone base (ishigaki)
    { poly: [[-h + 0.35, H - 2.0], [-h + 0.35, H - 0.55], [h - 0.35, H - 0.55], [h - 0.35, H - 2.0]], color: 0xece8de, vary: 0.02 }, // white plaster wall
    { poly: [[-h - 0.15, H - 0.6], [0, H], [h + 0.15, H - 0.6], [0, H - 0.45]], color: 0x41464e, vary: 0.04 },            // tiled cap
  ],
  ghandruk: [
    { poly: [[-h - 0.6, -FOOT], [-h - 0.1, H - 0.45], [h + 0.1, H - 0.45], [h + 0.6, -FOOT]], color: 0xb0a48e, vary: 0.13 },  // dry stone
    { poly: [[-h - 0.45, H - 0.45], [-h - 0.45, H - 0.25], [0, H], [h + 0.45, H - 0.25], [h + 0.45, H - 0.45]], color: 0x6e737a, vary: 0.06 }, // slate cap
  ],
};
// (face: where a tyre meets it, across from the middle: the foot of a sloping face)
LOOKS.nz.face = -h; LOOKS.sounds.face = -h - 1.2; LOOKS.kumano.face = -h - 1.0; LOOKS.ghandruk.face = -h - 0.45;
const GATE = 0x14161a;      // the dark of a gateway

/** The four sides as (start, along) in world x/z: side k runs along `t` from -L to +L at distance r, outward `o`. */
function sides(r) {
  const L = r + EDGE_WALL.half;
  return [
    { ox: 1, oz: 0, ax: 0, az: 1, L, at: (t) => [r, t] },      // +X
    { ox: -1, oz: 0, ax: 0, az: -1, L, at: (t) => [-r, -t] },  // -X
    { ox: 0, oz: 1, ax: -1, az: 0, L, at: (t) => [-t, r] },    // +Z
    { ox: 0, oz: -1, ax: 1, az: 0, L, at: (t) => [t, -r] },    // -Z
  ];
}

export function buildEdgeWall(P) {
  const T = P.terrain, kit = P.kit || 'nz';
  const look = LOOKS[kit] || LOOKS.nz;
  const sea = Number.isFinite(T.waterLevel) ? T.waterLevel : 0;
  const gb = new GeoBuilder();
  const pieces = [], gates = [];
  const r = EDGE_WALL.r;
  // the ground line the wall stands on at (x, z): the ground, or a little under the sea's top where it is water
  const groundLine = (x, z) => {
    const g = T.heightAt(x, z), w = T.waterLevelAt ? T.waterLevelAt(x, z) : -Infinity;
    return w > -Infinity ? Math.max(g, (w > sea ? w : sea) + SEA_TOP - H) : g;
  };
  const roadAt = (x, z) => !!(T.isRoad && T.isRoad(x, z));
  let si = 0;
  for (const S of sides(r)) {
    si++;
    // where roads come to it on the inside (a gateway each: centre and half width along the wall)
    const inner = r - EDGE_WALL.half - 1;
    let run = null;
    for (let t = -S.L; t <= S.L; t += 1) {
      const [x, z] = S.at(t);
      if (roadAt(x - S.ox * (r - inner), z - S.oz * (r - inner))) { if (!run) run = { a: t, b: t }; else run.b = t; }
      else if (run) { gates.push({ side: si, t: (run.a + run.b) / 2, hw: Math.max(3, (run.b - run.a) / 2 + 1.5), S }); run = null; }
    }
    if (run) gates.push({ side: si, t: (run.a + run.b) / 2, hw: Math.max(3, (run.b - run.a) / 2 + 1.5), S });
    const n = Math.ceil((2 * S.L) / SEG), len = (2 * S.L) / n;
    for (let k = 0; k < n; k++) {
      const t0 = -S.L + k * len, t1 = t0 + len, tm = (t0 + t1) / 2;
      const [x0, z0] = S.at(t0), [x1, z1] = S.at(t1), [xm, zm] = S.at(tm);
      // the ground under the piece: its two ends, its middle, and both faces
      const g0 = Math.min(groundLine(x0 - S.ox * h, z0 - S.oz * h), groundLine(x0 + S.ox * h, z0 + S.oz * h));
      const g1 = Math.min(groundLine(x1 - S.ox * h, z1 - S.oz * h), groundLine(x1 + S.ox * h, z1 + S.oz * h));
      const gm = Math.min(groundLine(xm - S.ox * h, zm - S.oz * h), groundLine(xm + S.ox * h, zm + S.oz * h));
      // (its foot goes 3 m into the real ground or seabed, wherever that is lowest under it)
      let real = Infinity;
      for (const [x, z] of [[x0, z0], [xm, zm], [x1, z1]]) for (const u of [look.face, h]) real = Math.min(real, T.heightAt(x + S.ox * u, z + S.oz * u));
      const low = Math.min(g0, g1, gm, real) - FOOT, top = Math.max(g0, g1, gm) + H;
      // the collider: the whole piece from its inside face out, and far above it (local x along the wall)
      const uc = (look.face + h) / 2;
      const c = P.addCollider({
        type: 'box', cx: xm + S.ox * uc, cz: zm + S.oz * uc, cy: (low + top + ABOVE) / 2, hx: len / 2 + 0.05, hy: (top + ABOVE - low) / 2, hz: (h - look.face) / 2,
        yaw: Math.atan2(-S.az, S.ax), mass: Infinity, material: { ...ROCKY }, stiffness: ROCKY.stiffness, damping: ROCKY.damping,
        kind: 'edgeWall', name: 'Edge wall', broken: false, award: false,
      });
      pieces.push(c);
      // drawn: each part's cross-section along the piece, the ground line sheared in from end to end
      const gate = gates.find((G) => G.S === S && Math.abs(G.t - tm) < G.hw + len / 2);
      for (let pi = 0; pi < look.length; pi++) {
        const part = look[pi];
        const v = part.vary ? 1 - part.vary + 2 * part.vary * hash(k * 31 + si * 977 + pi * 7) : 1;
        const col = new THREE.Color(part.color).multiplyScalar(v).getHex();
        extrude(gb, part.poly, S, t0, t1, g0, g1, col, low);
      }
      if (gate) gateway(gb, S, gate, t0, t1, g0, g1);
    }
  }
  const geo = gb.build();
  const mesh = new THREE.Mesh(geo, materials().lambertDouble);
  mesh.name = 'edgeWall';
  mesh.matrixAutoUpdate = false;
  return { mesh, pieces, gates: gates.map((G) => ({ side: G.side, t: G.t, hw: G.hw })), triangles: geo.attributes.position.count / 3 };
}

/** One part's cross-section drawn along a piece from t0 to t1 (its ground line g0 to g1); what is buried goes down to `low`. */
function extrude(gb, poly, S, t0, t1, g0, g1, color, low) {
  const [ax, az] = S.at(t0), [bx, bz] = S.at(t1);
  const P = (x, z, g, u, v) => [x + S.ox * u, v < 0 ? low : g + v, z + S.oz * u];
  let vMin = Infinity; for (const q of poly) vMin = Math.min(vMin, q[1]);
  for (let i = 0; i < poly.length; i++) {
    const [u0, v0] = poly[i], [u1, v1] = poly[(i + 1) % poly.length];
    if (v0 < 0 && v1 < 0) continue;                        // (the bottom, under the ground)
    if (v0 === vMin && v1 === vMin && vMin >= 0) continue;  // (the underside of a part sitting on the one below: never seen)
    // quad: (t0, p0) (t0, p1) (t1, p1) (t1, p0), wound so its face points out of the polygon
    const A = P(ax, az, g0, u0, v0), B = P(ax, az, g0, u1, v1), C = P(bx, bz, g1, u1, v1), D = P(bx, bz, g1, u0, v0);
    gb.quad(A, B, C, D, color);
  }
}

/** A dark gateway on the inside face where a road meets the wall (the traffic goes in and away; the tyre cannot). */
function gateway(gb, S, G, t0, t1, g0, g1) {
  const a = Math.max(t0, G.t - G.hw), b = Math.min(t1, G.t + G.hw);
  if (b <= a) return;
  const f0 = (a - t0) / (t1 - t0), f1 = (b - t0) / (t1 - t0);
  const ga = g0 + (g1 - g0) * f0, gbb = g0 + (g1 - g0) * f1;
  const [ax, az] = S.at(a), [bx, bz] = S.at(b), u = EDGE_WALL.gate - EDGE_WALL.r, top = Math.min(5, EDGE_WALL.H - 1.2);
  // (out in front of the inside face: the batter of the wall is drawn behind it)
  const p = (x, z, g, y) => [x + S.ox * u, g + y, z + S.oz * u];
  gb.quad(p(ax, az, ga, -0.2), p(ax, az, ga, top), p(bx, bz, gbb, top), p(bx, bz, gbb, -0.2), GATE);
}
