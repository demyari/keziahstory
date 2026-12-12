// How a building, a shed, a deck or a parked vehicle meets a hillside (1.34).
//
// Nothing built is ever tipped to follow the slope: every frame turns about the vertical only (pitch 0, roll 0). The
// ground is made to suit it instead (terrain.gradePad cuts and fills a level bench under it), and what is left is
// taken up the way a builder would:
//   - timber (woolsheds, houses, huts, baches, decks): a post at every bearer crossing, each down into the ground under
//     it (FOOT.sink below), cross-braced where the floor stands more than FOOT.brace over the ground; steps and the
//     sheep ramp run on down until they reach the ground
//   - masonry (stone houses, the gompa, shrine and pagoda pedestals, the lighthouse): a plumb plinth down to FOOT.plinth
//     below the lowest ground under it
// The floor is set above the highest ground anywhere under the footprint (a 5 x 5 grid of the graded ground), so no
// wall is ever buried uphill. Each one is written down in props.placements, which tools/check-prop-placement.mjs reads.
//
//   const g = footprint(T, x, z, yaw, hx, hz)          -> { lo, hi } of the ground under it
//   stilts(sb, F, hx, hz, col, o) / plinth(sb, F, hx, hz, bottomY, col) / steps(sb, F, lx, lz, ux, uz, width, col)
//   place(props, rec)                                   -> rec, added to props.placements

export const FOOT = Object.freeze({ sink: 0.35, brace: 1.1, plinth: 0.5, every: 3, post: 0.22, fenceSink: 0.25 });

/** The lowest and highest ground under a hx x hz footprint turned by yaw, on an n x n grid (corners and edges too). */
export function footprint(T, x, z, yaw, hx, hz, n = 5) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  let lo = Infinity, hi = -Infinity;
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    const lx = -hx + (2 * hx * a) / (n - 1), lz = -hz + (2 * hz * b) / (n - 1);
    // (the props' frames: local +X is (cos yaw, 0, -sin yaw), local +Z is (sin yaw, 0, cos yaw))
    const y = T.heightAt(x + lx * c + lz * s, z - lx * s + lz * c);
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  return { lo, hi };
}

/** Evenly spaced bearer lines across -h..h, no more than `every` apart, both ends included. */
function lines(h, every) {
  const n = Math.max(1, Math.ceil((2 * h) / every)), out = [];
  for (let i = 0; i <= n; i++) out.push(-h + (2 * h * i) / n);
  return out;
}

/**
 * Posts under a timber floor whose underside is at F's y = top (local), over a hx x hz footprint: one at every crossing
 * of the bearer lines, each down to FOOT.sink below the ground under it; X-braces between neighbouring posts round the
 * edge where both stand more than FOOT.brace tall. Returns the posts as [{ x, z, top, bottom, ground }] (world).
 */
export function stilts(sb, F, hx, hz, col, o = {}) {
  const T = sb.props.terrain, top = o.top ?? 0, every = o.every ?? FOOT.every, w = o.post ?? FOOT.post;
  const xs = lines(hx, every), zs = lines(hz, every), grid = [];
  for (let b = 0; b < zs.length; b++) {
    const row = [];
    for (let a = 0; a < xs.length; a++) {
      const p = sb.toWorld(F, xs[a], 0, zs[b]), ground = T.heightAt(p.x, p.z);
      const bottom = ground - FOOT.sink - F.y;                     // (local)
      const len = top - bottom;
      if (len > 0.02) sb.box(F, xs[a], (top + bottom) / 2, zs[b], w, len, w, col);
      row.push({ lx: xs[a], lz: zs[b], x: p.x, z: p.z, top: F.y + top, bottom: F.y + bottom, ground, tall: F.y + top - ground });
    }
    grid.push(row);
  }
  // braces round the edge, in the plane of each pair of neighbouring posts
  const bw = w * 0.45;
  const brace = (A, B, alongX) => {
    if (A.tall <= FOOT.brace || B.tall <= FOOT.brace) return;
    const ya = top - 0.15, yb = Math.max(A.ground, B.ground) - F.y + 0.25;
    if (ya - yb < 0.6) return;
    for (const [y0, y1] of [[ya, yb], [yb, ya]]) {
      const dx = alongX ? B.lx - A.lx : 0, dz = alongX ? 0 : B.lz - A.lz, dy = y1 - y0, L = Math.hypot(dx + dz, dy);
      const mx = (A.lx + B.lx) / 2, mz = (A.lz + B.lz) / 2, my = (y0 + y1) / 2;
      if (alongX) sb.box(F, mx, my, mz, L, bw, bw, col, 0, 0, Math.atan2(dy, dx));
      else sb.box(F, mx, my, mz, bw, bw, L, col, -Math.atan2(dy, dz), 0, 0);
    }
  };
  const last = grid.length - 1, lastA = grid[0].length - 1;
  for (let a = 0; a < lastA; a++) { brace(grid[0][a], grid[0][a + 1], true); brace(grid[last][a], grid[last][a + 1], true); }
  for (let b = 0; b < last; b++) { brace(grid[b][0], grid[b + 1][0], false); brace(grid[b][lastA], grid[b + 1][lastA], false); }
  const posts = [];
  for (const row of grid) for (const q of row) posts.push({ x: q.x, z: q.z, top: q.top, bottom: q.bottom, ground: q.ground });
  return posts;
}

/** A plumb masonry plinth under F from local y = top down to world y = bottomY (FOOT.plinth under the lowest ground). */
export function plinth(sb, F, hx, hz, bottomY, col, top = 0) {
  const b = bottomY - F.y, len = top - b;
  if (len > 0.02) sb.box(F, 0, (top + b) / 2, 0, hx * 2, len, hz * 2, col);
  return { bottom: bottomY };
}

/**
 * Steps from a floor edge at local (lx, top, lz) going out along (ux, uz) (local, unit), width wide: treads FOOT-sized
 * down until the next would be below the ground, so the last one stands on it. Returns the world y of its foot.
 */
export function steps(sb, F, lx, lz, ux, uz, width, col, top = 0, o = {}) {
  const T = sb.props.terrain, rise = o.rise ?? 0.18, run = o.run ?? 0.28;
  let y = top, d = 0, foot = F.y + top;
  for (let k = 0; k < 40; k++) {
    const cx = lx + ux * (d + run / 2), cz = lz + uz * (d + run / 2);
    const p = sb.toWorld(F, cx, 0, cz), g = T.heightAt(p.x, p.z) - F.y;
    if (y - rise <= g + 0.02) { foot = F.y + y; break; }
    y -= rise;
    // (each tread a solid block down into the ground, so none of it stands on air)
    const h = y - (g - FOOT.sink);
    sb.box(F, cx, y - h / 2, cz, Math.abs(uz) > 0.5 ? width : run, h, Math.abs(ux) > 0.5 ? width : run, col);
    d += run;
    foot = F.y + y;
  }
  return foot;
}

/**
 * A ramp (the woolshed's sheep ramp) from a floor edge at local (lx, top, lz) out along (ux, uz): a plank falling at
 * `slope` until it meets the ground, on posts. Returns its length.
 */
export function rampDown(sb, F, lx, lz, ux, uz, width, col, top = 0, slope = 0.36) {
  const T = sb.props.terrain;
  let L = 0;
  for (; L < 30; L += 0.25) {
    const p = sb.toWorld(F, lx + ux * L, 0, lz + uz * L);
    if (top - slope * L <= T.heightAt(p.x, p.z) - F.y + 0.05) break;
  }
  if (L < 0.5) return 0;
  const ang = Math.atan2(slope * L, L), len = Math.hypot(L, slope * L), mx = lx + ux * L / 2, mz = lz + uz * L / 2, my = top - slope * L / 2;
  if (Math.abs(ux) > 0.5) sb.box(F, mx, my, mz, len, 0.15, width, col, 0, 0, -Math.sign(ux) * ang);
  else sb.box(F, mx, my, mz, width, 0.15, len, col, Math.sign(uz) * ang, 0, 0);
  // (posts under it, down into the ground)
  for (let d = 1.2; d < L - 0.3; d += 1.6) {
    const p = sb.toWorld(F, lx + ux * d, 0, lz + uz * d), g = T.heightAt(p.x, p.z) - F.y, yt = top - slope * d - 0.1;
    if (yt - g > 0.1) for (const sd of [-1, 1]) sb.box(F, lx + ux * d + (Math.abs(ux) > 0.5 ? 0 : sd * width * 0.42), (yt + g - FOOT.sink) / 2, lz + uz * d + (Math.abs(ux) > 0.5 ? sd * width * 0.42 : 0), 0.12, yt - g + FOOT.sink, 0.12, col);
  }
  return L;
}

/** Write a placement down for the validator: { kind, cls: 'timber'|'stone'|'vehicle'|'marker', x, z, yaw, hx, hz, floor, ... }. */
export function place(props, rec) {
  (props.placements || (props.placements = [])).push({ pitch: 0, roll: 0, ...rec });
  return rec;
}
