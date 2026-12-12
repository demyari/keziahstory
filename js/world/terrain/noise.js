// Small, fast, dependency-free noise for the terrain builder.
//  - mulberry32(seed): deterministic PRNG -> () => [0,1)
//  - GridNoise: 2D gradient (Perlin-style) noise whose lattice is aligned to an integer grid. Because the
//    lattice spacing is a whole number of grid cells, the fade weights repeat and can be tabled, so a whole
//    1025x1025 octave costs only a few ns per cell. Used for every octave of the height field.
//  - Noise2: ordinary continuous 2D gradient noise for anything off-grid (mesh colours, coast lines).

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(seed, salt) {
  let h = (seed ^ Math.imul(salt + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/** Gradient noise on a grid of n x n cells with lattice period `period` cells. Output roughly [-1, 1]. */
export class GridNoise {
  constructor(n, period, seed) {
    this.n = n;
    this.p = period | 0;
    const rnd = mulberry32(seed);
    this.oi = Math.floor(rnd() * this.p); // random lattice offset so octaves don't share zeros
    this.oj = Math.floor(rnd() * this.p);
    const m = Math.ceil((n + this.p) / this.p) + 2;
    this.m = m;
    this.gx = new Float64Array(m * m);
    this.gz = new Float64Array(m * m);
    for (let k = 0; k < m * m; k++) {
      const a = rnd() * Math.PI * 2;
      this.gx[k] = Math.cos(a);
      this.gz[k] = Math.sin(a);
    }
    this.f = new Float32Array(this.p); // fractional position within a lattice cell
    this.u = new Float32Array(this.p); // faded
    for (let k = 0; k < this.p; k++) {
      this.f[k] = k / this.p;
      this.u[k] = fade(k / this.p);
    }
  }

  /** value at integer grid point (i, j) */
  at(i, j) {
    const p = this.p, ii = i + this.oi, jj = j + this.oj;
    const ci = (ii / p) | 0, cj = (jj / p) | 0;
    const ki = ii - ci * p, kj = jj - cj * p;
    return this._eval(ci, cj, this.f[ki], this.f[kj], this.u[ki], this.u[kj]);
  }

  _eval(ci, cj, fx, fz, ux, uz) {
    const m = this.m, gx = this.gx, gz = this.gz;
    const k00 = cj * m + ci, k10 = k00 + 1, k01 = k00 + m, k11 = k01 + 1;
    const n00 = gx[k00] * fx + gz[k00] * fz;
    const n10 = gx[k10] * (fx - 1) + gz[k10] * fz;
    const n01 = gx[k01] * fx + gz[k01] * (fz - 1);
    const n11 = gx[k11] * (fx - 1) + gz[k11] * (fz - 1);
    const a = n00 + (n10 - n00) * ux;
    const b = n01 + (n11 - n01) * ux;
    return (a + (b - a) * uz) * 1.41;
  }

  /** out[j*n+i] += amp * noise(i,j) */
  addTo(out, amp) {
    const n = this.n, p = this.p, m = this.m, gx = this.gx, gz = this.gz, F = this.f, U = this.u;
    const CI = new Int32Array(n), FX = new Float64Array(n), UX = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const ii = i + this.oi, ci = (ii / p) | 0, ki = ii - ci * p;
      CI[i] = ci; FX[i] = F[ki]; UX[i] = U[ki];
    }
    const a2 = 1.41 * amp;
    for (let j = 0; j < n; j++) {
      const jj = j + this.oj, cj = (jj / p) | 0, kj = jj - cj * p;
      gridRow(out, j * n, n, gx, gz, cj * m, cj * m + m, CI, FX, UX, F[kj], U[kj], a2);
    }
  }
}

// One row of gradient noise. Separate function so V8 optimises it after a few calls instead of relying on OSR.
function gridRow(out, o, n, gx, gz, r0, r1, CI, FX, UX, fz, uz, a2) {
  const fz1 = fz - 1;
  for (let i = 0; i < n; i++, o++) {
    const fx = FX[i], ux = UX[i], fx1 = fx - 1, c = CI[i];
    const k00 = r0 + c, k01 = r1 + c;
    const n00 = gx[k00] * fx + gz[k00] * fz;
    const n10 = gx[k00 + 1] * fx1 + gz[k00 + 1] * fz;
    const n01 = gx[k01] * fx + gz[k01] * fz1;
    const n11 = gx[k01 + 1] * fx1 + gz[k01 + 1] * fz1;
    const a = n00 + (n10 - n00) * ux;
    out[o] += (a + (n01 + (n11 - n01) * ux - a) * uz) * a2;
  }
}

/** Continuous 2D gradient noise (for off-grid lookups). noise(x, y) ~ [-1, 1]. */
export class Noise2 {
  constructor(seed) {
    const rnd = mulberry32(seed);
    const perm = new Uint8Array(256);
    for (let i = 0; i < 256; i++) perm[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = perm[i]; perm[i] = perm[j]; perm[j] = t;
    }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.perm[i] = perm[i & 255];
    this.gx = new Float32Array(256);
    this.gz = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const a = rnd() * Math.PI * 2;
      this.gx[i] = Math.cos(a);
      this.gz[i] = Math.sin(a);
    }
  }

  noise(x, y) {
    const xf = Math.floor(x), yf = Math.floor(y);
    const X = xf & 255, Y = yf & 255;
    const fx = x - xf, fy = y - yf;
    const P = this.perm, gx = this.gx, gz = this.gz;
    const h00 = P[P[X] + Y], h10 = P[P[X + 1] + Y], h01 = P[P[X] + Y + 1], h11 = P[P[X + 1] + Y + 1];
    const n00 = gx[h00] * fx + gz[h00] * fy;
    const n10 = gx[h10] * (fx - 1) + gz[h10] * fy;
    const n01 = gx[h01] * fx + gz[h01] * (fy - 1);
    const n11 = gx[h11] * (fx - 1) + gz[h11] * (fy - 1);
    const u = fade(fx), v = fade(fy);
    const a = n00 + (n10 - n00) * u, b = n01 + (n11 - n01) * u;
    return (a + (b - a) * v) * 1.41;
  }

  fbm(x, y, oct = 3) {
    let s = 0, a = 1, f = 1, t = 0;
    for (let o = 0; o < oct; o++) { s += a * this.noise(x * f + o * 17.3, y * f - o * 9.1); t += a; a *= 0.5; f *= 2.03; }
    return s / t;
  }
}

/** Hermite smoothstep; works for a > b too (then it falls from 1 to 0... i.e. t = (x-a)/(b-a) clamped). */
export const smoothstep = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Tileable gradient-noise tile (size x size cells, wraps). octaves: [{ p: period in cells (must divide size), amp }]. */
export function noiseTile(size, octaves, seed) {
  const out = new Float32Array(size * size);
  const rnd = mulberry32(seed);
  for (const { p, amp } of octaves) {
    const M = size / p, W = M + 1; // gradient table padded by one row/column that wraps to the start
    const gx = new Float64Array(W * W), gz = new Float64Array(W * W);
    for (let k = 0; k < M * M; k++) {
      const a = rnd() * Math.PI * 2, r = (k / M) | 0, c = k % M;
      gx[r * W + c] = Math.cos(a); gz[r * W + c] = Math.sin(a);
    }
    for (let r = 0; r < W; r++) for (let c = 0; c < W; c++) {
      if (r < M && c < M) continue;
      const src = (r % M) * W + (c % M);
      gx[r * W + c] = gx[src]; gz[r * W + c] = gz[src];
    }
    const oi = Math.floor(rnd() * p), oj = Math.floor(rnd() * p);
    const CI = new Int32Array(size), FX = new Float64Array(size), UX = new Float64Array(size);
    for (let i = 0; i < size; i++) {
      const ii = (i + oi) % size, ci = (ii / p) | 0;
      CI[i] = ci; FX[i] = (ii - ci * p) / p; UX[i] = fade(FX[i]);
    }
    for (let j = 0; j < size; j++) {
      const jj = (j + oj) % size, cj = (jj / p) | 0, fz = (jj - cj * p) / p;
      gridRow(out, j * size, size, gx, gz, cj * W, cj * W + W, CI, FX, UX, fz, fade(fz), 1.41 * amp);
    }
  }
  return out;
}
