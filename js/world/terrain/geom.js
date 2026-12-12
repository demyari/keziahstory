// 2D geometry helpers for the terrain builder (all in world x/z metres).

/** Catmull-Rom spline through control points, resampled every `step` metres.
 *  Returns { x: Float32Array, z: Float32Array, s: Float32Array (arc length), n, length }. */
export function resampleSpline(ctrl, step) {
  const dense = [];
  const P = (k) => ctrl[Math.max(0, Math.min(ctrl.length - 1, k))];
  for (let k = 0; k < ctrl.length - 1; k++) {
    const p0 = P(k - 1), p1 = P(k), p2 = P(k + 1), p3 = P(k + 2);
    const segLen = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    const sub = Math.max(2, Math.ceil(segLen / (step * 0.5)));
    for (let q = 0; q < sub; q++) {
      const t = q / sub, t2 = t * t, t3 = t2 * t;
      const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push(cr(p0.x, p1.x, p2.x, p3.x), cr(p0.z, p1.z, p2.z, p3.z));
    }
  }
  const last = ctrl[ctrl.length - 1];
  dense.push(last.x, last.z);
  // arc-length resample
  const m = dense.length / 2;
  const acc = new Float64Array(m);
  for (let k = 1; k < m; k++) acc[k] = acc[k - 1] + Math.hypot(dense[2 * k] - dense[2 * k - 2], dense[2 * k + 1] - dense[2 * k - 1]);
  const L = acc[m - 1];
  const n = Math.max(2, Math.round(L / step) + 1);
  const x = new Float32Array(n), z = new Float32Array(n), s = new Float32Array(n);
  let k = 0;
  for (let q = 0; q < n; q++) {
    const target = (L * q) / (n - 1);
    while (k < m - 2 && acc[k + 1] < target) k++;
    const span = acc[k + 1] - acc[k] || 1;
    const u = Math.min(1, Math.max(0, (target - acc[k]) / span));
    x[q] = dense[2 * k] + (dense[2 * k + 2] - dense[2 * k]) * u;
    z[q] = dense[2 * k + 1] + (dense[2 * k + 3] - dense[2 * k + 1]) * u;
    s[q] = target;
  }
  return { x, z, s, n, length: L };
}

export function polyToPoints(pl, every = 1) {
  const out = [];
  for (let k = 0; k < pl.n; k += every) out.push({ x: round1(pl.x[k]), z: round1(pl.z[k]) });
  if ((pl.n - 1) % every !== 0) out.push({ x: round1(pl.x[pl.n - 1]), z: round1(pl.z[pl.n - 1]) });
  return out;
}

export const round1 = (v) => Math.round(v * 10) / 10;

/**
 * Distance field of a resampled polyline over the height grid, limited to radius R.
 * Calls fn(idx, dist, arc, side) for every grid cell within R of the polyline (each cell once, nearest segment).
 * side: +1 left of travel direction, -1 right.
 */
export function stampPolyline(grid, pl, R, fn) {
  const { n: N, x0, cell } = grid;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let k = 0; k < pl.n; k++) {
    if (pl.x[k] < minX) minX = pl.x[k];
    if (pl.x[k] > maxX) maxX = pl.x[k];
    if (pl.z[k] < minZ) minZ = pl.z[k];
    if (pl.z[k] > maxZ) maxZ = pl.z[k];
  }
  const i0 = Math.max(0, Math.floor((minX - R - x0) / cell)), i1 = Math.min(N - 1, Math.ceil((maxX + R - x0) / cell));
  const j0 = Math.max(0, Math.floor((minZ - R - x0) / cell)), j1 = Math.min(N - 1, Math.ceil((maxZ + R - x0) / cell));
  if (i1 < i0 || j1 < j0) return;
  const W = i1 - i0 + 1, H = j1 - j0 + 1;
  const d2 = new Float32Array(W * H).fill(R * R);
  const arc = new Float32Array(W * H).fill(-1);
  const side = new Int8Array(W * H);
  for (let k = 0; k < pl.n - 1; k++) {
    const ax = pl.x[k], az = pl.z[k], bx = pl.x[k + 1], bz = pl.z[k + 1];
    const dx = bx - ax, dz = bz - az, ll = dx * dx + dz * dz || 1e-9, len = Math.sqrt(ll);
    const si0 = Math.max(i0, Math.floor((Math.min(ax, bx) - R - x0) / cell)), si1 = Math.min(i1, Math.ceil((Math.max(ax, bx) + R - x0) / cell));
    const sj0 = Math.max(j0, Math.floor((Math.min(az, bz) - R - x0) / cell)), sj1 = Math.min(j1, Math.ceil((Math.max(az, bz) + R - x0) / cell));
    for (let j = sj0; j <= sj1; j++) {
      const pz = x0 + j * cell - az;
      let r = (j - j0) * W + (si0 - i0);
      for (let i = si0; i <= si1; i++, r++) {
        const px = x0 + i * cell - ax;
        let u = (px * dx + pz * dz) / ll;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const ex = px - dx * u, ez = pz - dz * u;
        const dd = ex * ex + ez * ez;
        if (dd < d2[r]) {
          d2[r] = dd;
          arc[r] = pl.s[k] + u * len;
          side[r] = dx * pz - dz * px > 0 ? -1 : 1;
        }
      }
    }
  }
  for (let j = j0; j <= j1; j++) {
    let r = (j - j0) * W;
    for (let i = i0; i <= i1; i++, r++) {
      if (arc[r] < 0) continue;
      fn(j * N + i, Math.sqrt(d2[r]), arc[r], side[r]);
    }
  }
}

/** Visit grid cells within radius R of (cx, cz): fn(idx, dist, dx, dz). */
export function stampDisc(grid, cx, cz, R, fn) {
  const { n: N, x0, cell } = grid;
  const i0 = Math.max(0, Math.floor((cx - R - x0) / cell)), i1 = Math.min(N - 1, Math.ceil((cx + R - x0) / cell));
  const j0 = Math.max(0, Math.floor((cz - R - x0) / cell)), j1 = Math.min(N - 1, Math.ceil((cz + R - x0) / cell));
  for (let j = j0; j <= j1; j++) {
    const dz = x0 + j * cell - cz;
    for (let i = i0; i <= i1; i++) {
      const dx = x0 + i * cell - cx;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d <= R) fn(j * N + i, d, dx, dz);
    }
  }
}

export function pointInPolygon(x, z, poly) {
  let inside = false;
  for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
    const pa = poly[a], pb = poly[b];
    if ((pa.z > z) !== (pb.z > z) && x < ((pb.x - pa.x) * (z - pa.z)) / (pb.z - pa.z) + pa.x) inside = !inside;
  }
  return inside;
}

export function polygonBounds(poly) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return { minX, maxX, minZ, maxZ };
}

export function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, ll = dx * dx + dz * dz || 1e-9;
  let u = ((px - ax) * dx + (pz - az) * dz) / ll;
  u = u < 0 ? 0 : u > 1 ? 1 : u;
  return Math.hypot(px - ax - dx * u, pz - az - dz * u);
}

export function distToPolyline(px, pz, pts) {
  let best = Infinity;
  for (let k = 0; k < pts.length - 1; k++) {
    const d = distToSegment(px, pz, pts[k].x, pts[k].z, pts[k + 1].x, pts[k + 1].z);
    if (d < best) best = d;
  }
  return best;
}

/** Intersection of segments p1-p2 and p3-p4, or null. Returns {x, z, t (on first), u (on second)}. */
export function segIntersect(p1, p2, p3, p4) {
  const d = (p2.x - p1.x) * (p4.z - p3.z) - (p2.z - p1.z) * (p4.x - p3.x);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((p3.x - p1.x) * (p4.z - p3.z) - (p3.z - p1.z) * (p4.x - p3.x)) / d;
  const u = ((p3.x - p1.x) * (p2.z - p1.z) - (p3.z - p1.z) * (p2.x - p1.x)) / d;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: p1.x + (p2.x - p1.x) * t, z: p1.z + (p2.z - p1.z) * t, t, u };
}
