// The bullet train line on its embankment (terrain/kumano.js 'railway' and 'station'), drawn: two tracks (concrete
// sleepers every 2 m, a pair of rails on each, 1.435 m apart), the overhead wire over each track, and along the
// station the yellow tactile strip at the platform's edge. The masts that hold the wire up, the platform's roofs and
// everything on the platform are stuff (stuffAreas.js: they can be knocked down); the trains are traffic.js's (lanes
// ±2.2 m, the 'railway' feature's y). Pure layout: the static parts go into the props' StaticBuilder.
//
//   layoutRailway(P, railFeature, stationFeature, K, sb) -> { masts: [{ x, z, yaw }], station: {...} | null }
import { featurePoints } from './util.js';

const BED = 0x77736c, PLATFORM = 0xb4b0a8, SLEEPER = 0x8e8a82, RAIL_TOP = 0xc8ccd0, RAIL_SIDE = 0x5a4a3e, WIRE = 0x2a2c30, TACTILE = 0xf2c21a, EDGE = 0xe8e6e0;
const LANE = 2.2, GAUGE = 1.435, REACH = 1010;

/** Two triangles facing up (whichever way round the four points were given). */
function upQuad(gb, a, b, c, d, color) {
  const n = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  if (n >= 0) gb.quad(a, b, c, d, color); else gb.quad(a, d, c, b, color);
}

export function layoutRailway(P, f, st, K, sb) {
  const pts = f && featurePoints(f);
  if (!pts || pts.length < 2) return { masts: [], station: null };
  const gb = sb.gb, Y = f.y;
  // resample along the line every 2 m (the feature's points are about 8 m apart: review 1.29), inside the edge walls
  const line = [];
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k], b = pts[k + 1], n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 2));
    for (let i = 0; i < n; i++) { const t = i / n; line.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }); }
  }
  line.push(pts[pts.length - 1]);
  for (let k = line.length - 1; k >= 0; k--) if (Math.abs(line[k].x) > REACH) line.splice(k, 1);
  const frame = (i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: line[i].x, z: line[i].z, tx: (b.x - a.x) / L, tz: (b.z - a.z) / L, nx: -(b.z - a.z) / L, nz: (b.x - a.x) / L };
  };
  const F = line.map((_, i) => frame(i));
  const off = (q, u, y) => [q.x + q.nx * u, y, q.z + q.nz * u];
  // ---- the trackbed: a grey slab under both tracks, edge to edge of the embankment's top
  for (let i = 0; i + 1 < F.length; i += 2) {
    const p = F[i], q = F[Math.min(i + 2, F.length - 1)], u = f.hw - 0.15, y = Y + 0.04;
    upQuad(gb, off(p, -u, y), off(p, u, y), off(q, u, y), off(q, -u, y), BED);
  }
  // ---- sleepers: a concrete slab across each track every 2 m (tops only: the ballast hides their sides)
  for (let i = 0; i < F.length; i++) {
    const q = F[i];
    for (const lane of [-LANE, LANE]) {
      const h = 0.13, w = 1.25, t = 0.12;
      const a = [q.x + q.nx * (lane - w) - q.tx * t, Y + h, q.z + q.nz * (lane - w) - q.tz * t];
      const b = [q.x + q.nx * (lane + w) - q.tx * t, Y + h, q.z + q.nz * (lane + w) - q.tz * t];
      const c = [q.x + q.nx * (lane + w) + q.tx * t, Y + h, q.z + q.nz * (lane + w) + q.tz * t];
      const d = [q.x + q.nx * (lane - w) + q.tx * t, Y + h, q.z + q.nz * (lane - w) + q.tz * t];
      upQuad(gb, a, b, c, d, SLEEPER);
    }
  }
  // ---- rails: a steel ribbon on top and its outer side, every 4 m; and the contact wire over each track
  for (let i = 0; i + 1 < F.length; i += 2) {
    const p = F[i], q = F[Math.min(i + 2, F.length - 1)];
    for (const lane of [-LANE, LANE]) {
      for (const s of [-1, 1]) {
        const u = lane + s * GAUGE / 2, top = Y + 0.3, w = 0.04;
        upQuad(gb, off(p, u - w, top), off(p, u + w, top), off(q, u + w, top), off(q, u - w, top), RAIL_TOP);
        const uo = u + s * w;
        gb.quad(off(p, uo, Y + 0.14), off(q, uo, Y + 0.14), off(q, uo, top), off(p, uo, top), RAIL_SIDE);
        gb.quad(off(q, uo, Y + 0.14), off(p, uo, Y + 0.14), off(p, uo, top), off(q, uo, top), RAIL_SIDE);
      }
      // (a thin dark ribbon, seen edge on from below and as a line from the side)
      const wy = Y + 5.3;
      gb.quad(off(p, lane, wy - 0.05), off(q, lane, wy - 0.05), off(q, lane, wy + 0.05), off(p, lane, wy + 0.05), WIRE);
      gb.quad(off(q, lane, wy - 0.05), off(p, lane, wy - 0.05), off(p, lane, wy + 0.05), off(q, lane, wy + 0.05), WIRE);
      gb.quad(off(p, lane, wy + 1.1), off(q, lane, wy + 1.1), off(q, lane, wy + 1.16), off(p, lane, wy + 1.16), WIRE);     // (the catenary above it)
      gb.quad(off(q, lane, wy + 1.1), off(p, lane, wy + 1.1), off(p, lane, wy + 1.16), off(q, lane, wy + 1.16), WIRE);
    }
  }
  // ---- the masts: one each side every 50 m, its arm reaching over its own track (stuff: they fall when hit hard)
  const masts = [];
  let run = 0;
  for (let i = 1; i < F.length; i++) {
    run += Math.hypot(F[i].x - F[i - 1].x, F[i].z - F[i - 1].z);
    if (run < 50) continue;
    run = 0;
    const q = F[i];
    for (const s of [-1, 1]) {
      const u = s * (f.hw - 0.4);
      // (the arm points along the mast's local +x: toward the middle of the line)
      masts.push({ x: q.x + q.nx * u, z: q.z + q.nz * u, yaw: Math.atan2(q.nz * s, -q.nx * s) });
    }
  }
  // ---- the station: the platform's yellow tactile strip and white edge, along the uphill side
  let station = null;
  if (st) {
    const along = F.filter((q) => q.x >= st.x0 + 4 && q.x <= st.x1 - 4);
    // (the platform is on the uphill side: whichever of ±n points up the hill)
    const up = along.length ? Math.sign(along[0].nz || 1) : 1;
    // (the ground rises from the trackbed to the platform over a few metres (the hill is a 2 m grid): the concrete
    // follows it exactly, so what is drawn is what the tyre rolls on, and the edge strips sit where the deck is level)
    const E = st.hw + 3.4, gy = (x, z) => K.T.heightAt(x, z) + 0.04;
    const onG = (q, u) => { const x = q.x + q.nx * u, z = q.z + q.nz * u; return [x, gy(x, z), z]; };
    for (let i = 0; i + 1 < along.length; i += 2) {
      const p = along[i], q = along[Math.min(i + 2, along.length - 1)], y = st.y + 0.03;
      upQuad(gb, off(p, up * E, y - 0.01), off(p, up * (st.hw + st.w * 0.92), y - 0.01), off(q, up * (st.hw + st.w * 0.92), y - 0.01), off(q, up * E, y - 0.01), PLATFORM);
      const us = [st.hw + 0.05, st.hw + 0.9, st.hw + 1.7, st.hw + 2.5, E];
      for (let k = 0; k + 1 < us.length; k++) upQuad(gb, onG(p, up * us[k]), onG(p, up * us[k + 1]), onG(q, up * us[k + 1]), onG(q, up * us[k]), PLATFORM);
      upQuad(gb, off(p, up * E, y), off(p, up * (E + 0.2), y), off(q, up * (E + 0.2), y), off(q, up * E, y), EDGE);
      upQuad(gb, off(p, up * (E + 0.7), y), off(p, up * (E + 1.0), y), off(q, up * (E + 1.0), y), off(q, up * (E + 0.7), y), TACTILE);
    }
    station = { pts: along, up, y: st.y, hw: st.hw, w: st.w, name: st.name };
  }
  return { masts, station };
}
