// Micro-relief m(x, z): the 0.2–2 m roughness of grazed hill country, added on top of the 2 m physics grid by
// Terrain.heightAt / sample (height AND analytic gradient, so normals stay exactly consistent).
//
//   m = A(x,z) * (n1 + 0.8 n2)                       value noise, wavelengths 1.1 m and 0.5 m (pugging, clumps, ripples)
//     - T(x,z) * sin(2π hb / 0.6)                    terracettes: steps along the contour of the base surface hb
//                                                    (0.6 m vertical spacing -> treads ~1–2 m apart on 20–35° faces)
//     + Σ sparse bumps on a 1.6 m lattice             tussocks / kikuyu clumps / roots (+), rabbit holes / hoof pocks /
//                                                    potholes (−); presence, size and sign from the ground type
// A and T are per-grid-cell amplitudes (mm, Uint8) interpolated bilinearly so they change smoothly between grounds;
// they are zero on the dam and within 3 m of each launch spot (ramping to full by 8 m).
import { mulberry32 } from './noise.js';
import { GROUNDS, GROUND_LIST } from '../grounds.js';

export const TERRACE_DY = 0.6;          // vertical spacing of terracettes
export const BUMP_CELL = 1.6;           // bump lattice spacing (m)
const NOISE_L1 = 1.1, NOISE_L2 = 0.5, OCT2 = 0.8;  // value-noise wavelengths (m)

// Per ground: noise amplitude (m), terracettes allowed (0..1 of the slope-based max), bump params:
//   pb probability of a raised bump per lattice cell, ab its height, rb its radius; ph/ah/rh the same for a hole
export const MICRO_PARAMS = {
  pasture:    { A: 0.055, T: 1.0, pb: 0.10, ab: 0.13, rb: 0.45, ph: 0.015, ah: -0.15, rh: 0.22 },
  longGrass:  { A: 0.068, T: 0.9, pb: 0.28, ab: 0.10, rb: 0.40, ph: 0.01, ah: -0.12, rh: 0.22 },
  mud:        { A: 0.070, T: 0.4, pb: 0.05, ab: 0.06, rb: 0.30, ph: 0.60, ah: -0.07, rh: 0.17 },
  gravelRoad: { A: 0.020, T: 0.0, pb: 0.00, ab: 0.00, rb: 0.30, ph: 0.03, ah: -0.07, rh: 0.35 },
  sealedRoad: { A: 0.002, T: 0.0, pb: 0.00, ab: 0.00, rb: 0.30, ph: 0.00, ah: 0.00, rh: 0.30 },
  sand:       { A: 0.045, T: 0.0, pb: 0.10, ab: 0.08, rb: 0.60, ph: 0.00, ah: 0.00, rh: 0.30 },
  rock:       { A: 0.050, T: 1.0, pb: 0.20, ab: 0.12, rb: 0.40, ph: 0.05, ah: -0.08, rh: 0.25 },
  scrub:      { A: 0.100, T: 0.5, pb: 0.45, ab: 0.15, rb: 0.45, ph: 0.05, ah: -0.10, rh: 0.25 },
  shell:      { A: 0.025, T: 0.0, pb: 0.05, ab: 0.05, rb: 0.50, ph: 0.00, ah: 0.00, rh: 0.30 },
  water:      { A: 0.025, T: 0.0, pb: 0.00, ab: 0.00, rb: 0.30, ph: 0.00, ah: 0.00, rh: 0.30 },
  paddy:      { A: 0.010, T: 0.0, pb: 0.00, ab: 0.00, rb: 0.30, ph: 0.00, ah: 0.00, rh: 0.30 },
  ash:        { A: 0.030, T: 0.0, pb: 0.06, ab: 0.06, rb: 0.50, ph: 0.02, ah: -0.05, rh: 0.30 },
};
export const TERRACE_MAX = 0.085; // m (< TERRACE_DY / 2π keeps the profile monotonic: flat treads, steep risers)

// bump table by ground index: [pb, ab, rb, ph, ah, rh] x n
export const BUMP_TABLE = new Float32Array(GROUND_LIST.length * 6);
GROUND_LIST.forEach((g, i) => {
  const p = MICRO_PARAMS[g.id] || MICRO_PARAMS.pasture;
  BUMP_TABLE.set([p.pb, p.ab, p.rb, p.ph, p.ah, p.rh], i * 6);
});

// 256x256 random tables (value noise lattice; bump hashes)
const VT = new Float32Array(65536);
const HT = new Float32Array(65536 * 3);
{
  const r = mulberry32(0x5eed1e);
  for (let k = 0; k < 65536; k++) VT[k] = r() * 2 - 1;
  for (let k = 0; k < HT.length; k++) HT[k] = r();
}

/**
 * Evaluate micro relief. h: base grid (for nothing but sizing), A/T: Uint8 amplitude grids (mm), B: Uint8 bump class
 * (ground index + 1, 0 = none). hb: base height at (x,z); gbx/gbz: base gradient (dh/dx, dh/dz per metre).
 * Writes out.m, out.dx, out.dz. ~0.1 µs.
 */
export function microEval(A, T, B, x, z, hb, gbx, gbz, out) {
  // --- amplitudes, bilinear on the 2 m grid (with derivatives) ---
  let fx = (x + 1024) * 0.5, fz = (z + 1024) * 0.5;
  fx = fx > 0 ? (fx < 1023.99999 ? fx : 1023.99999) : 0;
  fz = fz > 0 ? (fz < 1023.99999 ? fz : 1023.99999) : 0;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * 1025 + i;
  const a00 = A[k], a10 = A[k + 1], a01 = A[k + 1025], a11 = A[k + 1026];
  const t00 = T[k], t10 = T[k + 1], t01 = T[k + 1025], t11 = T[k + 1026];
  let m = 0, dx = 0, dz = 0;
  const aSum = a00 + a10 + a01 + a11, tSum = t00 + t10 + t01 + t11;
  if (aSum > 0) {
    const aa = a00 + (a10 - a00) * u, ab = a01 + (a11 - a01) * u;
    const amp = (aa + (ab - aa) * v) * 0.001;
    const adx = ((a10 - a00) * (1 - v) + (a11 - a01) * v) * 0.0005, adz = (ab - aa) * 0.0005;
    // octave 1 (axis aligned) + octave 2 (rotated ~37°, offset) value noise with analytic derivatives
    let n = 0, ndx = 0, ndz = 0;
    {
      const px = x / NOISE_L1, pz = z / NOISE_L1;
      const xi = Math.floor(px), zi = Math.floor(pz), sx = px - xi, sz = pz - zi;
      const ux = sx * sx * (3 - 2 * sx), uz = sz * sz * (3 - 2 * sz), dux = 6 * sx * (1 - sx), duz = 6 * sz * (1 - sz);
      const r0 = (zi & 255) << 8, r1 = ((zi + 1) & 255) << 8, c0 = xi & 255, c1 = (xi + 1) & 255;
      const va = VT[r0 | c0], vb = VT[r0 | c1], vc = VT[r1 | c0], vd = VT[r1 | c1], e = va - vb - vc + vd;
      n = va + (vb - va) * ux + (vc - va) * uz + e * ux * uz;
      ndx = dux * ((vb - va) + e * uz) / NOISE_L1;
      ndz = duz * ((vc - va) + e * ux) / NOISE_L1;
    }
    {
      const rx = 0.8 * x - 0.6 * z + 37.3, rz = 0.6 * x + 0.8 * z - 11.9;
      const px = rx / NOISE_L2, pz = rz / NOISE_L2;
      const xi = Math.floor(px), zi = Math.floor(pz), sx = px - xi, sz = pz - zi;
      const ux = sx * sx * (3 - 2 * sx), uz = sz * sz * (3 - 2 * sz), dux = 6 * sx * (1 - sx), duz = 6 * sz * (1 - sz);
      const r0 = (zi & 255) << 8, r1 = ((zi + 1) & 255) << 8, c0 = xi & 255, c1 = (xi + 1) & 255;
      const va = VT[r0 | c0], vb = VT[r0 | c1], vc = VT[r1 | c0], vd = VT[r1 | c1], e = va - vb - vc + vd;
      const n2 = va + (vb - va) * ux + (vc - va) * uz + e * ux * uz;
      const drx = dux * ((vb - va) + e * uz) / NOISE_L2, drz = duz * ((vc - va) + e * ux) / NOISE_L2;
      n += OCT2 * n2;
      ndx += OCT2 * (drx * 0.8 + drz * 0.6);
      ndz += OCT2 * (-drx * 0.6 + drz * 0.8);
    }
    m = amp * n; dx = amp * ndx + n * adx; dz = amp * ndz + n * adz;

    // --- sparse bumps / holes on a 1.6 m lattice (each fully inside its lattice cell) ---
    const ci = Math.floor(x / BUMP_CELL), cj = Math.floor(z / BUMP_CELL);
    const hk = (((cj & 255) << 8) | (ci & 255)) * 3;
    const r0 = HT[hk];
    // class from the grid cell at the lattice-cell centre
    const gi = Math.round(((ci + 0.5) * BUMP_CELL + 1024) * 0.5), gj = Math.round(((cj + 0.5) * BUMP_CELL + 1024) * 0.5);
    const cls = B[(gj < 0 ? 0 : gj > 1024 ? 1024 : gj) * 1025 + (gi < 0 ? 0 : gi > 1024 ? 1024 : gi)];
    if (cls > 0) {
      const o = (cls - 1) * 6;
      let ba = 0, br = 0;
      if (r0 < BUMP_TABLE[o + 3]) { ba = BUMP_TABLE[o + 4]; br = BUMP_TABLE[o + 5]; }
      else if (r0 < BUMP_TABLE[o + 3] + BUMP_TABLE[o]) { ba = BUMP_TABLE[o + 1]; br = BUMP_TABLE[o + 2]; }
      if (ba !== 0) {
        const sz = 0.6 + 0.4 * HT[hk + 1]; // size variation
        br *= sz; ba *= 0.6 + 0.4 * sz;
        const span = BUMP_CELL - 2 * br;
        const bx = ci * BUMP_CELL + br + span * HT[hk + 1], bz = cj * BUMP_CELL + br + span * HT[hk + 2];
        const ddx = x - bx, ddz = z - bz, d2 = ddx * ddx + ddz * ddz, rr = br * br;
        if (d2 < rr) {
          const t = 1 - d2 / rr, aS = ba; // (1 - d²/r²)³: C2 at the rim
          m += aS * t * t * t;
          const g = (-6 * aS * t * t) / rr;
          dx += g * ddx; dz += g * ddz;
        }
      }
    }
  }
  // --- terracettes along the base contours ---
  if (tSum > 0) {
    const ta = t00 + (t10 - t00) * u, tb = t01 + (t11 - t01) * u;
    const ta2 = (ta + (tb - ta) * v) * 0.001;
    const tdx = ((t10 - t00) * (1 - v) + (t11 - t01) * v) * 0.0005, tdz = (tb - ta) * 0.0005;
    const ph = (6.283185307 / TERRACE_DY) * hb;
    const sn = Math.sin(ph), cs = Math.cos(ph);
    m -= ta2 * sn;
    const k2 = ta2 * cs * (6.283185307 / TERRACE_DY);
    dx -= k2 * gbx + sn * tdx;
    dz -= k2 * gbz + sn * tdz;
  }
  out.m = m; out.dx = dx; out.dz = dz;
  return out;
}

/** Build the per-cell amplitude grids from ground, base heights and launch sites. */
export function buildMicroFields(h, ground, phaseField, sites, ponds) {
  const N = 1025, NN = N * N;
  const A = new Uint8Array(NN), T = new Uint8Array(NN), B = new Uint8Array(NN);
  const Aof = GROUND_LIST.map((g) => Math.round((MICRO_PARAMS[g.id] || MICRO_PARAMS.pasture).A * 1000));
  const Tof = GROUND_LIST.map((g) => (MICRO_PARAMS[g.id] || MICRO_PARAMS.pasture).T);
  const waterI = GROUNDS.water.index;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * N + i, g = ground[k];
      if (g === waterI && h[k] > 0.5) continue; // dam: flat water
      A[k] = Aof[g];
      B[k] = g + 1;
      const tf = Tof[g];
      if (tf > 0 && i > 0 && j > 0 && i < N - 1 && j < N - 1) {
        const gx = (h[k + 1] - h[k - 1]) * 0.25, gz = (h[k + N] - h[k - N]) * 0.25;
        const sl = Math.sqrt(gx * gx + gz * gz);
        if (sl > 0.25) {
          const st = sl < 0.25 ? 0 : sl > 0.5 ? 1 : (sl - 0.25) / 0.25;
          const ph = phaseField(i, j);
          const patch = ph < -0.35 ? 0 : ph > 0.05 ? 1 : (ph + 0.35) / 0.4;
          const tooSteep = sl < 0.8 ? 1 : sl > 1.1 ? 0 : (1.1 - sl) / 0.3; // no terracettes on near-cliffs
          T[k] = Math.round(TERRACE_MAX * 1000 * tf * st * st * (3 - 2 * st) * (0.35 + 0.65 * patch) * tooSteep);
        }
      }
    }
  }
  // gentle launch spots: nothing within 3 m, full by 8 m
  for (const s of sites) {
    const ci = Math.round((s.position.x + 1024) / 2), cj = Math.round((s.position.z + 1024) / 2);
    for (let dj = -5; dj <= 5; dj++) for (let di = -5; di <= 5; di++) {
      const i = ci + di, j = cj + dj;
      if (i < 0 || j < 0 || i >= N || j >= N) continue;
      const d = Math.hypot(i * 2 - 1024 - s.position.x, j * 2 - 1024 - s.position.z);
      const f = d <= 3 ? 0 : d >= 8 ? 1 : (d - 3) / 5;
      const k = j * N + i;
      A[k] = Math.round(A[k] * f); T[k] = Math.round(T[k] * f);
      if (d < 4) B[k] = 0;
    }
  }
  return { A, T, B };
}
