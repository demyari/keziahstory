// Rims: barrel + flanges, a windowed/spoked centre disc generator, hubs, wheel nuts, valve stems, wire spokes.
// Everything goes into one Geo (one material, one draw call); colour alpha carries the specular/reflection strength.
// The outside face of the wheel is +Y.
import { lathe, tube, prismY, col, scaleCol } from './geo.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/** piecewise-linear lookup: pts = [[x, y], ...] sorted by x */
function pl(pts, x) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const a = pts[i - 1], b = pts[i]; return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0] || 1)); }
  return pts[pts.length - 1][1];
}

/** Flanges + inner barrel. Traversed +Y lip -> inside -> -Y lip. */
function barrel(G, o) {
  const { rf, hw, tf, rIn, segs, cLip, cFace, cIn } = o;
  const yo = hw + tf;
  const pts = [
    { r: rf, y: hw - 0.0006, c: cLip }, { r: rf + tf * 0.22, y: hw + tf * 0.5, c: cLip }, { r: rf - tf * 0.1, y: yo, c: cLip },
    { r: lerp(rIn, rf, 0.45), y: yo, c: cFace }, { r: rIn + tf * 0.3, y: yo - tf * 0.1, c: cFace }, { r: rIn, y: yo - tf * 0.5, c: cIn, brk: o.hardEdge },
    { r: rIn, y: hw * 0.45, c: cIn }, { r: rIn - (o.well || 0), y: hw * 0.2, c: cIn }, { r: rIn - (o.well || 0), y: -hw * 0.2, c: cIn }, { r: rIn, y: -hw * 0.45, c: cIn },
    { r: rIn, y: -(yo - tf * 0.5), c: cIn, brk: o.hardEdge }, { r: rIn + tf * 0.3, y: -(yo - tf * 0.1), c: cFace }, { r: lerp(rIn, rf, 0.45), y: -yo, c: cFace },
    { r: rf - tf * 0.1, y: -yo, c: cLip }, { r: rf + tf * 0.22, y: -(hw + tf * 0.5), c: cLip }, { r: rf, y: -(hw - 0.0006), c: cLip },
  ];
  lathe(G, pts, segs);
}

/**
 * Centre disc with n windows (the material left between windows = spokes).
 * o: { rings:[{ r, y, t, c }] (front face, inner -> outer), n, win(r) -> window half angle, phase, maxStep,
 *      cBack, cWall, crown (fake rounding of the spokes' normals), edgeDark }
 */
function disc(G, o) {
  const rings = o.rings, J = rings.length, n = o.n;
  const sh = Math.PI / n;
  const m = clamp(Math.ceil(sh / (o.maxStep || 0.26)), 1, 8);
  const crown = o.crown || 0, edgeDark = o.edgeDark ?? 0.12;
  const fn = [], hwj = [];
  for (let j = 0; j < J; j++) {
    const a = rings[Math.max(0, j - 1)], b = rings[Math.min(J - 1, j + 1)];
    const dr = b.r - a.r, dy = b.y - a.y, l = Math.hypot(dr, dy) || 1;
    fn.push([-dy / l, dr / l]);
    hwj.push(clamp(rings[j].h ?? (o.win ? o.win(rings[j].r) : 0), 0, sh * 0.96));
  }
  const cBack = o.cBack, cWall = o.cWall;
  let wr0 = Infinity, wr1 = 0;
  for (let j = 0; j < J; j++) if (hwj[j] > 0) { wr0 = Math.min(wr0, rings[j].r); wr1 = Math.max(wr1, rings[j].r); }
  const wcR = (wr0 + wr1) / 2;                 // window centre radius
  const tmp = [0, 0, 0, 1];
  for (let s = 0; s < n; s++) {
    const thc = (o.phase || 0) + s * 2 * sh;
    for (let side = 0; side < 2; side++) {
      const fBase = G.count;
      for (let j = 0; j < J; j++) {
        const g = rings[j], h = hwj[j];
        for (let i = 0; i <= m; i++) {
          const f = i / m;
          const ang = side === 0 ? -sh + (sh - h) * f : h + (sh - h) * f;
          const edge = side === 0 ? f : 1 - f;
          const tilt = h > 0 ? crown * edge * (side === 0 ? 1 : -1) : 0;
          let nr = fn[j][0], ny = fn[j][1];
          const l = Math.hypot(nr, tilt, ny);
          const k = 1 - edgeDark * edge * (h > 0 ? 1 : 0);
          tmp[0] = g.c[0] * k; tmp[1] = g.c[1] * k; tmp[2] = g.c[2] * k; tmp[3] = g.c[3] ?? 1;
          G.pvert(g.r, thc + ang, g.y, nr / l, tilt / l, ny / l, tmp);
        }
      }
      const bBase = G.count;
      for (let j = 0; j < J; j++) {
        const g = rings[j], h = hwj[j];
        for (let i = 0; i <= m; i++) {
          const f = i / m;
          const ang = side === 0 ? -sh + (sh - h) * f : h + (sh - h) * f;
          G.pvert(g.r, thc + ang, g.y - g.t, -fn[j][0], 0, -fn[j][1], cBack);
        }
      }
      const w = m + 1;
      for (let j = 0; j < J - 1; j++) for (let i = 0; i < m; i++) {
        if (rings[j + 1].r - rings[j].r < 1e-7) continue;      // doubled ring = square window end, wall only
        const a = fBase + j * w + i, b = a + 1, c = a + w + 1, d = a + w;
        const a2 = bBase + j * w + i, b2 = a2 + 1, c2 = a2 + w + 1, d2 = a2 + w;
        // sheared quads near a window end: pick the diagonal that keeps both triangles facing +Y
        const P = G.pos, up = (p, q, r) => (P[q * 3 + 2] - P[p * 3 + 2]) * (P[r * 3] - P[p * 3]) - (P[q * 3] - P[p * 3]) * (P[r * 3 + 2] - P[p * 3 + 2]);
        if (Math.min(up(a, b, c), up(a, c, d)) >= Math.min(up(a, b, d), up(b, c, d))) {
          G.quad(a, b, c, d);                    // front (+Y)
          G.quad(a2, d2, c2, b2);                // back (-Y)
        } else {
          G.tri(a, b, d); G.tri(b, c, d);
          G.tri(a2, d2, b2); G.tri(d2, c2, b2);
        }
      }
    }
    // window walls
    for (let j = 0; j < J - 1; j++) {
      const h0 = hwj[j], h1 = hwj[j + 1];
      if (h0 <= 0 && h1 <= 0) continue;
      const g0 = rings[j], g1 = rings[j + 1];
      for (const sg of [-1, 1]) {
        const a0 = thc + sg * h0, a1 = thc + sg * h1;
        const p = (g, a, y) => [g.r * Math.cos(a), y, g.r * Math.sin(a)];
        // wall faces into the window: toward the window centre
        const am = (a0 + a1) / 2, rm = (g0.r + g1.r) / 2;
        const hint = [wcR * Math.cos(thc) - rm * Math.cos(am), 0, wcR * Math.sin(thc) - rm * Math.sin(am)];
        G.flat([p(g0, a0, g0.y), p(g1, a1, g1.y), p(g1, a1, g1.y - g1.t), p(g0, a0, g0.y - g0.t)], hint, cWall);
      }
    }
  }
}

/** ring of hex nuts on the +Y face */
function nuts(G, count, rc, y, rad, h, cSide, cTop, phase = 0, stud = 0) {
  for (let i = 0; i < count; i++) {
    const a = phase + (i / count) * TAU, x = Math.cos(a) * rc, z = Math.sin(a) * rc;
    prismY(G, x, z, y, h, rad, 6, cSide, cTop, a);
    if (stud > 0) prismY(G, x, z, y + h, stud, rad * 0.45, 6, cSide, cTop, a + 0.3);
  }
}

/** valve stem poking out of the barrel toward the outside face */
function valve(G, rIn, y0, len, ang, cStem, cCap, radialOnly = false) {
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const r0 = rIn + len * 0.05;
  const dr = radialOnly ? -1 : -0.62, dy = radialOnly ? 0 : 0.78;
  const p0 = [r0 * cs, y0, r0 * sn];
  const r1 = r0 + dr * len * 0.7, r2 = r0 + dr * len;
  const p1 = [r1 * cs, y0 + dy * len * 0.7, r1 * sn], p2 = [r2 * cs, y0 + dy * len, r2 * sn];
  const rad = len * (radialOnly ? 0.07 : 0.13);
  tube(G, p0, p1, rad * 1.25, rad, 6, cStem, cStem, 0);
  tube(G, p1, p2, rad * 1.15, rad * 1.05, 6, cCap, cCap, 1);
}

/** laced wire spokes, n total, alternating flanges */
function wireSpokes(G, n, rHub, yHub, rRim, yRim, rad, sides, crosses, c) {
  const perSide = n / 2;
  const off = crosses * (TAU / perSide) * 0.9;
  for (let i = 0; i < n; i++) {
    const phi = (i / n) * TAU;
    const side = i % 2 ? 1 : -1;
    const k = (i >> 1) % 2 ? 1 : -1;
    const psi = phi - k * off;
    tube(G, [rHub * Math.cos(psi), side * yHub, rHub * Math.sin(psi)], [rRim * Math.cos(phi), side * yRim, rRim * Math.sin(phi)], rad, rad, sides, c, c, 0);
  }
}

/**
 * Build the rim for a mounted wheel into G. Returns material hints:
 * { shininess, reflectivity, specular, shimmer: { r0, r1, n, hex } | null, hubHalfWidth }
 */
export function buildRim(spec, shape, G) {
  const v = spec.visual || {};
  const style = v.rimStyle || 'steel';
  const ri = shape.ri, hw = shape.rimW / 2, fh = shape.flangeH, W = shape.W;
  const rf = ri + fh;
  const segs = Math.max(24, Math.round(shape.segs * 0.8));
  const baseHex = v.rimPaint ?? v.rimColor ?? 0x8a8f95;        // (rimPaint: a look bought in the shop, data/cosmetics.js)
  const cat = spec.category;
  const moto = cat === 'motorbike';
  const info = { shininess: 40, reflectivity: 0.1, specular: 0x555555, shimmer: null, hubHalfWidth: hw };

  if (style === 'spoked' || style === 'wire') {
    const wire = style === 'wire';
    const depth = wire ? clamp(0.09 * ri, 0.014, 0.03) : clamp(0.045 * ri, 0.011, 0.02);
    const rR = ri - depth, tw = wire ? 0.003 : 0.0014;
    const cA = col(baseHex, 1.0, 1), cTrack = col(baseHex, 1.18, 1), cInn = col(baseHex, 0.8, 0.8);
    lathe(G, [
      { r: rf, y: hw - 0.0005, c: cTrack }, { r: rf + tw * 0.3, y: hw + tw * 0.5, c: cTrack }, { r: rf - tw * 0.2, y: hw + tw, c: cTrack },
      { r: ri - depth * 0.3, y: hw + tw, c: cA }, { r: rR + depth * 0.12, y: hw * 0.62, c: cInn }, { r: rR, y: hw * 0.25, c: cInn },
      { r: rR, y: -hw * 0.25, c: cInn }, { r: rR + depth * 0.12, y: -hw * 0.62, c: cInn }, { r: ri - depth * 0.3, y: -(hw + tw), c: cA },
      { r: rf - tw * 0.2, y: -(hw + tw), c: cTrack }, { r: rf + tw * 0.3, y: -(hw + tw * 0.5), c: cTrack }, { r: rf, y: -(hw - 0.0005), c: cTrack },
    ], segs);
    // hub
    const rFl = wire ? clamp(0.25 * ri, 0.04, 0.07) : clamp(0.075 * ri, 0.014, 0.03);
    const yFl = wire ? clamp(W * 0.42, 0.025, 0.05) : clamp(0.09 * ri, 0.018, 0.03);
    const rSh = wire ? rFl * 0.62 : rFl * 0.5, rAx = wire ? 0.011 : 0.0055;
    const yEnd = yFl + (wire ? 0.012 : 0.012);
    const cHub = col(wire ? 0x6f747a : 0xb8bcc2, 1, 1), cDark = col(0x3a3d42, 1, 0.7), cAx = col(0xd0d4d8, 1, 1);
    const ft = wire ? 0.005 : 0.0028;
    lathe(G, [
      { r: 0.0001, y: -yEnd, c: cAx }, { r: rAx, y: -yEnd, c: cAx, brk: true }, { r: rAx, y: -(yFl + ft * 2), c: cAx, brk: true },
      { r: rSh * 0.9, y: -(yFl + ft * 1.5), c: cDark }, { r: rFl, y: -(yFl + ft), c: cHub, brk: true }, { r: rFl, y: -(yFl - ft), c: cHub, brk: true },
      { r: rSh, y: -(yFl - ft * 2.5), c: cHub }, { r: rSh * (wire ? 0.9 : 0.8), y: 0, c: cHub }, { r: rSh, y: yFl - ft * 2.5, c: cHub },
      { r: rFl, y: yFl - ft, c: cHub, brk: true }, { r: rFl, y: yFl + ft, c: cHub, brk: true }, { r: rSh * 0.9, y: yFl + ft * 1.5, c: cDark },
      { r: rAx, y: yFl + ft * 2, c: cAx, brk: true }, { r: rAx, y: yEnd, c: cAx, brk: true }, { r: 0.0001, y: yEnd, c: cAx },
    ], wire ? 16 : 12);
    let n = v.spokeCount || (wire ? 36 : 32);
    if (!wire) n = ri < 0.13 ? 16 : ri < 0.17 ? 20 : ri < 0.23 ? 28 : n;
    n = Math.max(8, n - (n % 4));
    const crosses = n >= 32 ? 3 : n >= 24 ? 2 : 1;
    const sRad = wire ? 0.0021 : 0.0011;
    const cSp = col(wire ? 0xb4b8bc : 0xcdd1d5, 1, 1);
    wireSpokes(G, n, rFl * 0.93, yFl, rR + 0.001, hw * 0.12, sRad, wire ? 4 : 3, crosses, cSp);
    // valve (Presta-ish on bikes, straight stem on the moto rim), pointing at the hub
    valve(G, rR - 0.001, 0, wire ? 0.03 : 0.036, 0.35, col(wire ? 0x1a1a1a : 0xb9a04a, 1, wire ? 0.3 : 1), col(wire ? 0x8a8f95 : 0x222222, 1, 0.6), true);
    info.shininess = wire ? 70 : 90; info.reflectivity = wire ? 0.3 : 0.35; info.specular = 0x999999;
    info.shimmer = { r0: rFl, r1: rR, n, hex: wire ? 0xb4b8bc : 0xcdd1d5, width: sRad * 2 };
    info.hubHalfWidth = yEnd;
    return info;
  }

  // (1.39: a bike's aero alloy rim has a thin hooked lip, as the spoked one does: a car's lip would stand out of a 25 mm tyre)
  const tf = cat === 'bike' ? clamp(0.006 * ri, 0.0015, 0.004) : clamp(0.014 * ri + 0.0012, 0.0022, 0.014);
  const tb = clamp(0.035 * ri, 0.0035, 0.022);
  const rIn = ri - tb;
  const small = ri < 0.135;

  if (style === 'wood') {
    const iron = col(0x2e2c2a, 1, 0.5), ironIn = col(0x24221f, 1, 0.3);
    barrel(G, { rf, hw, tf, rIn: ri - tf, segs, cLip: iron, cFace: iron, cIn: ironIn });
    const wood = col(baseHex, 1, 0.15), woodD = col(baseHex, 0.62, 0.1), woodL = col(baseHex, 1.2, 0.2);
    const rT = ri - tf, fd = clamp(0.16 * ri, 0.012, 0.09), rF = rT - fd;
    const fw = clamp(hw * 0.92, 0.008, Math.max(0.012, ri * 0.16));
    lathe(G, [
      { r: rT, y: fw, c: woodL }, { r: rF, y: fw, c: wood, brk: true }, { r: rF, y: -fw, c: woodD, brk: true }, { r: rT, y: -fw, c: woodL },
    ], segs);
    const n = v.spokeCount || 12;
    const rH = clamp(0.2 * ri, 0.016, 0.16);
    const hl = Math.min(W * 0.5 + 0.02, Math.max(fw * 1.8, ri * 0.28));
    lathe(G, [
      { r: 0.0001, y: -hl, c: col(0x151515, 1, 0.2) }, { r: rH * 0.3, y: -hl, c: col(0x151515, 1, 0.2), brk: true }, { r: rH * 0.62, y: -hl, c: iron, brk: true },
      { r: rH * 0.66, y: -hl * 0.72, c: iron, brk: true }, { r: rH * 0.9, y: -hl * 0.45, c: wood }, { r: rH, y: 0, c: woodL }, { r: rH * 0.9, y: hl * 0.45, c: wood },
      { r: rH * 0.66, y: hl * 0.72, c: iron, brk: true }, { r: rH * 0.62, y: hl, c: iron, brk: true }, { r: rH * 0.3, y: hl, c: col(0x151515, 1, 0.2), brk: true }, { r: 0.0001, y: hl, c: col(0x151515, 1, 0.2) },
    ], 14);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + 0.13, k = 0.82 + 0.3 * ((i * 7919) % 13) / 13;
      const c0 = scaleCol(wood, k * 0.85), c1 = scaleCol(wood, k * 1.1);
      const yo = (i % 2 ? 1 : -1) * fw * 0.12;
      tube(G, [rH * 0.9 * Math.cos(a), yo, rH * 0.9 * Math.sin(a)], [(rF + 0.002) * Math.cos(a), 0, (rF + 0.002) * Math.sin(a)], clamp(0.055 * ri, 0.005, 0.04), clamp(0.04 * ri, 0.004, 0.03), 5, c0, c1, 0);
    }
    info.shininess = 10; info.reflectivity = 0.03; info.specular = 0x222222; info.hubHalfWidth = hl;
    return info;
  }

  // ---------------- disc wheels ----------------
  const paint = (m = 1, a = 0.6) => col(baseHex, m, a);
  const steelDark = col(0x30333a, 1, 0.8), zinc = col(0xa9aaa4, 1, 1), zincD = col(0x6d6e6a, 1, 0.9);
  const rubber = col(0x161616, 1, 0.25), brass = col(0xb39a4c, 1, 1);
  const R1 = (f) => f * rIn;
  let faceAtRim = 0.3;                         // y/hw of the face where it meets the barrel (valve must sit outside it)
  let valveLen = clamp(0.17 * ri, 0.018, 0.06);

  if (style === 'alloy5' || style === 'chrome') {
    const shape6 = style === 'chrome', chrome = shape6 && v.rimPaint == null;       // (painted chrome: the same wheel, painted)
    const n = v.spokeCount || (shape6 ? 6 : 5);
    const cLip = chrome ? col(0xf2f5f8, 1, 1) : paint(1.12, 1), cFace = chrome ? col(0xe6eaee, 1, 1) : paint(1.0, 1);
    const cIn = chrome ? col(0xb8bec6, 0.8, 0.85) : paint(0.5, 0.35);
    barrel(G, { rf, hw, tf, rIn, segs, cLip, cFace: cLip, cIn });
    // face profile (y / hw) over r / rIn
    const yP = moto
      ? [[0, 0.34], [0.26, 0.34], [0.4, 0.2], [0.8, 0.16], [0.93, 0.2], [1, 0.22]]
      : shape6 ? [[0, 0.08], [0.24, 0.08], [0.36, 0.0], [0.7, -0.02], [0.9, 0.06], [1, 0.1]]
        : [[0, 0.7], [0.24, 0.7], [0.32, 0.64], [0.5, 0.5], [0.7, 0.42], [0.86, 0.42], [0.94, 0.5], [1, 0.54]];
    const tP = moto ? [[0, 0.68], [0.26, 0.68], [0.4, 0.4], [0.8, 0.32], [1, 0.44]] : [[0, 0.34], [0.3, 0.3], [0.6, 0.2], [0.9, 0.22], [1, 0.3]];
    const w0 = shape6 ? 0.2 : n <= 3 ? 0.34 : 0.27, w1 = shape6 ? 0.115 : n <= 3 ? 0.2 : 0.16;
    const rA = 0.27, rB = 0.93;
    const sw = (rr) => rIn * (lerp(w0, w1, smooth(rA, 0.7, rr)) + 0.3 * smooth(0.76, 0.96, rr) * (n <= 3 ? 1.6 : 1));
    const baseH = (rr) => Math.max(0, Math.PI / n - Math.asin(Math.min(1, sw(rr) / (2 * rr * rIn))));
    // windows end square-ish (doubled ring) and round off over the next two rings
    const e1 = n <= 3 ? 0.045 : 0.03, e2 = n <= 3 ? 0.11 : 0.07, k0 = n <= 3 ? 0.45 : 0.6, k1 = n <= 3 ? 0.78 : 0.86;
    const defs = [[0.1, 0], [0.2, 0], [rA, 0], [rA, k0], [rA + e1, k1], [rA + e2, 1], [0.46, 1], [0.58, 1], [0.7, 1],
      [rB - e2, 1], [rB - e1, k1], [rB, k0], [rB, 0], [1.0, 0]];
    const rings = defs.map(([f, k]) => ({
      r: R1(f) + (f === 1 ? tb * 0.3 : 0), y: pl(yP, f) * hw, t: pl(tP, f) * hw, h: k * baseH(f),
      c: chrome ? col(0xe9eef2, 1, 1) : paint(f < 0.25 ? 0.95 : 1.05, 1),
    }));
    disc(G, {
      rings, n, phase: Math.PI / n, maxStep: 0.27, crown: 0.55, edgeDark: 0.18,
      cBack: chrome ? col(0x8d939b, 1, 0.5) : paint(0.4, 0.2), cWall: chrome ? col(0xc9cfd6, 1, 1) : paint(0.7, 0.7),
    });
    const yH = pl(yP, 0) * hw, tH = pl(tP, 0) * hw;
    const cCap = chrome ? col(0xf2f5f8, 1, 1) : moto ? col(0x8a8f95, 1, 1) : col(0xd4d8dc, 1, 1);
    if (moto) {
      // through hub with bearing bore
      const hl = Math.min(W * 0.46, hw * 1.15);
      lathe(G, [
        { r: 0.0001, y: -hl, c: steelDark }, { r: R1(0.07), y: -hl, c: steelDark, brk: true }, { r: R1(0.13), y: -hl, c: cCap, brk: true }, { r: R1(0.15), y: -yH, c: cCap },
        { r: R1(0.15), y: yH, c: cCap }, { r: R1(0.13), y: hl, c: cCap, brk: true }, { r: R1(0.07), y: hl, c: steelDark, brk: true }, { r: 0.0001, y: hl, c: steelDark },
      ], 14);
      info.hubHalfWidth = hl;
    } else {
      lathe(G, [
        { r: R1(0.115), y: yH - tH * 0.3, c: cCap }, { r: R1(0.115), y: yH + hw * 0.03, c: cCap }, { r: R1(0.1), y: yH + hw * 0.09, c: cCap }, { r: R1(0.05), y: yH + hw * 0.12, c: cCap }, { r: 0.0001, y: yH + hw * 0.125, c: cCap },
      ], 14);
      const nn = ri > 0.19 ? 5 : 4;
      nuts(G, nn, R1(0.185), yH - hw * 0.02, R1(0.03), R1(0.045), zincD, zinc, 0.3);
      // back of the hub so the centre is not paper thin from behind
      lathe(G, [{ r: 0.0001, y: yH - tH, c: steelDark }, { r: R1(0.1), y: yH - tH, c: steelDark }], 10);
    }
    faceAtRim = pl(yP, 1);
    info.shininess = chrome ? 260 : 100; info.reflectivity = chrome ? 0.86 : moto || v.rimPaint != null ? 0.2 : 0.34; info.specular = chrome ? 0xffffff : 0xaaaaaa;
  } else if (style === 'aircraft') {
    // two forged halves held together by a ring of tie bolts: a plain painted web with round lightening holes,
    // no hand holes or spokes, and (off the axle) an open bore with the bearing cup showing
    const cP = paint(1, 0.6), cPd = paint(0.5, 0.3), cPl = paint(1.08, 0.75);
    const hole = col(0x101214, 1, 0.1), cup = col(0x8d9299, 1, 1);
    barrel(G, { rf, hw, tf, rIn, segs, cLip: cPl, cFace: cP, cIn: cPd });
    const t = clamp(0.04 * ri, 0.004, 0.014);
    const yF = 0.5 * hw, yB = yF + hw * 0.07;
    lathe(G, [
      { r: R1(1) + tb * 0.3, y: 0.42 * hw, c: cP }, { r: R1(0.9), y: yF, c: cPl }, { r: R1(0.4), y: yF, c: cP, brk: true },
      { r: R1(0.36), y: yB, c: cPl }, { r: R1(0.25), y: yB, c: cPl, brk: true },
      { r: R1(0.22), y: yB - hw * 0.04, c: cup }, { r: R1(0.19), y: yB - hw * 0.1, c: cup, brk: true },
      { r: R1(0.16), y: yB - hw * 0.6, c: hole }, { r: 0.0001, y: yB - hw * 0.6, c: hole },
    ], segs);
    lathe(G, [{ r: 0.0001, y: yB - hw * 0.6 - t, c: cPd }, { r: R1(0.4), y: yF - t, c: cPd }, { r: R1(1) + tb * 0.3, y: 0.42 * hw - t, c: cPd }], 16);
    const nb = ri < 0.1 ? 3 : ri < 0.2 ? 6 : 9;
    nuts(G, nb, R1(0.52), yF, R1(ri < 0.2 ? 0.05 : 0.036), R1(0.035), zincD, zinc, 0.1, R1(0.02));
    for (let i = 0; i < nb; i++) {
      const a = 0.1 + ((i + 0.5) / nb) * TAU;
      prismY(G, Math.cos(a) * R1(0.68), Math.sin(a) * R1(0.68), yF, R1(0.004), R1(ri < 0.2 ? 0.075 : 0.055), 10, hole, hole, a);
    }
    prismY(G, Math.cos(2.4) * R1(0.82), Math.sin(2.4) * R1(0.82), yF, R1(0.02), R1(0.035), 8, col(0xb02a20, 1, 0.5), col(0xc23328, 1, 0.5), 0);   // fuse plug
    faceAtRim = 0.42; valveLen = clamp(0.14 * ri, 0.016, 0.05);
    info.shininess = 40; info.reflectivity = 0.1; info.specular = 0x777777; info.hubHalfWidth = yB;
  } else if (style === 'truck') {
    const cP = paint(1, 0.55), cPd = paint(0.55, 0.3);
    barrel(G, { rf, hw, tf, rIn, segs, cLip: paint(1.05, 0.7), cFace: cP, cIn: cPd });
    const yP = [[0.3, 0.84], [0.7, 0.84], [0.76, 0.78], [0.84, 0.58], [0.92, 0.4], [1, 0.3]];
    const n = 10, rc = 0.85, drr = 0.062;
    const win = (r) => { const q = (r / rIn - rc) / drr; return Math.abs(q) >= 1 ? 0 : (drr / rc) * 1.15 * Math.sqrt(1 - q * q); };
    const radii = [0.33, 0.46, 0.7, 0.76, rc - drr, rc - drr * 0.88, rc - drr * 0.5, rc, rc + drr * 0.5, rc + drr * 0.88, rc + drr, 1.0];
    const t = clamp(0.03 * ri, 0.004, 0.014);
    const rings = radii.map(f => ({ r: R1(f) + (f === 1 ? tb * 0.3 : 0), y: pl(yP, f) * hw, t, c: paint(f < 0.72 ? 0.92 : 1.0, 0.55) }));
    disc(G, { rings, n, win, phase: Math.PI / n, maxStep: 0.33, cBack: cPd, cWall: paint(0.6, 0.3), edgeDark: 0 });
    const yH = 0.84 * hw;
    nuts(G, 10, R1(0.585), yH, R1(0.048), R1(0.06), zincD, zinc, 0, R1(0.03));
    // axle hub end with oil cap
    const cHub = col(0x4a4d52, 1, 0.6), cCap = col(0x8c2f24, 1, 0.5);
    lathe(G, [
      { r: R1(0.33), y: yH - t, c: cHub }, { r: R1(0.33), y: yH + hw * 0.02, c: cHub, brk: true }, { r: R1(0.27), y: yH + hw * 0.05, c: cHub }, { r: R1(0.25), y: yH + hw * 0.2, c: cHub, brk: true },
      { r: R1(0.2), y: yH + hw * 0.22, c: cCap }, { r: R1(0.1), y: yH + hw * 0.27, c: cCap }, { r: 0.0001, y: yH + hw * 0.28, c: cCap },
    ], 16);
    lathe(G, [{ r: 0.0001, y: yH - t, c: steelDark }, { r: R1(0.33), y: yH - t, c: steelDark }], 12);
    faceAtRim = 0.3; valveLen = clamp(0.2 * ri, 0.03, 0.07);
    info.shininess = 35; info.reflectivity = 0.1; info.specular = 0x666666; info.hubHalfWidth = yH + hw * 0.28;
  } else if (style === 'tractor' || (style === 'steel' && spec.solid)) {
    const otr = spec.category === 'earthmover', fork = !!spec.solid || small;
    const cP = paint(1, 0.4), cPd = paint(0.5, 0.2), cPl = paint(1.1, 0.5);
    barrel(G, { rf, hw, tf, rIn, segs, cLip: cPl, cFace: cP, cIn: cPd });
    const t = clamp(0.03 * ri, 0.004, 0.03);
    if (otr || fork) {
      // flat bolted disc with a big hub (planetary hub cover on a loader or haul truck, drive hub on a forklift)
      const yF = (otr ? 0.3 : 0.4) * hw;
      const rHub = otr ? 0.56 : 0.34;
      const yT = yF + hw * (otr ? 0.3 : 0.26);                 // top of the hub
      lathe(G, [
        { r: R1(1) + tb * 0.3, y: yF * 0.8, c: cP }, { r: R1(rHub + 0.14), y: yF, c: cP }, { r: R1(rHub), y: yF, c: cPl, brk: true },
        { r: R1(rHub), y: yT - hw * 0.05, c: cPl, brk: true }, { r: R1(rHub * 0.93), y: yT, c: cP, brk: true },
        { r: R1(rHub * 0.34), y: yT, c: cP, brk: true }, { r: R1(rHub * 0.3), y: yT + hw * 0.03, c: steelDark, brk: true }, { r: 0.0001, y: yT + hw * 0.03, c: steelDark },
      ], otr ? 28 : 20);
      lathe(G, [{ r: 0.0001, y: yF - t, c: cPd }, { r: R1(1) + tb * 0.3, y: yF * 0.8 - t, c: cPd }], 16);
      const nn = otr ? clamp(Math.round(ri * 28 / 4) * 4, 12, 24) : 6;
      nuts(G, nn, R1(otr ? 0.82 : 0.62), yF * (otr ? 0.9 : 1), R1(otr ? 0.034 : 0.07), R1(otr ? 0.04 : 0.08), zincD, zinc, 0.1, R1(otr ? 0.025 : 0.03));
      if (otr) {
        nuts(G, 12, R1(rHub * 0.76), yT, R1(0.02), R1(0.02), zincD, zinc, 0.26);        // hub cover bolts
        // multi-piece rim: lock ring and bead seat band standing proud of the outer flange
        const yo = hw + tf, k = fh * 0.16;
        lathe(G, [
          { r: ri + fh * 0.34, y: yo - 0.0005, c: cPl }, { r: ri + fh * 0.26, y: yo + k, c: cPl }, { r: ri + fh * 0.02, y: yo + k, c: cP },
          { r: ri - fh * 0.06, y: yo + k * 0.4, c: cPd, brk: true }, { r: ri - fh * 0.14, y: yo + k * 1.1, c: cPl }, { r: rIn + tf * 0.5, y: yo + k * 1.1, c: cP }, { r: rIn, y: yo - 0.0005, c: cPd },
        ], segs);
      }
      faceAtRim = (otr ? 0.3 : 0.4) * 0.8;
      info.hubHalfWidth = yT + hw * 0.04;
    } else {
      // deep dished ag centre: recessed hub with 8 studs, cone out to a flange bolted to the rim, six round holes
      const yP = [[0.16, -0.12], [0.42, -0.12], [0.5, -0.06], [0.8, 0.34], [0.86, 0.38], [1, 0.38]];
      const n = 6, rc = 0.64, drr = 0.085;
      const win = (r) => { const q = (r / rIn - rc) / drr; return Math.abs(q) >= 1 ? 0 : (drr / rc) * 1.25 * Math.sqrt(1 - q * q); };
      const radii = [0.16, 0.42, 0.5, rc - drr, rc - drr * 0.86, rc - drr * 0.45, rc, rc + drr * 0.45, rc + drr * 0.86, rc + drr, 0.8, 0.86, 1.0];
      const rings = radii.map(f => ({ r: R1(f) + (f === 1 ? tb * 0.3 : 0), y: pl(yP, f) * hw, t, c: paint(f < 0.45 ? 0.9 : f > 0.82 ? 1.08 : 1.0, 0.4) }));
      disc(G, { rings, n, win, phase: 0, maxStep: 0.3, cBack: cPd, cWall: paint(0.55, 0.2), edgeDark: 0 });
      const yH = -0.12 * hw;
      nuts(G, 8, R1(0.31), yH, R1(0.035), R1(0.045), zincD, zinc, 0.2, R1(0.03));
      nuts(G, 8, R1(0.93), 0.38 * hw, R1(0.03), R1(0.035), zincD, zinc, 0.39);
      const cHub = col(0x3c3f44, 1, 0.5);
      lathe(G, [
        { r: R1(0.17), y: yH - t, c: cHub }, { r: R1(0.17), y: yH + hw * 0.1, c: cHub, brk: true }, { r: R1(0.13), y: yH + hw * 0.16, c: cHub }, { r: 0.0001, y: yH + hw * 0.18, c: cHub },
      ], 14);
      lathe(G, [{ r: 0.0001, y: yH - t, c: steelDark }, { r: R1(0.17), y: yH - t, c: steelDark }], 10);
      faceAtRim = 0.38;
    }
    valveLen = clamp(0.1 * ri, 0.02, 0.07);
    info.shininess = 22; info.reflectivity = 0.05; info.specular = 0x444444;
  } else {
    // pressed steel
    const cP = paint(1.25, 0.9), cPd = paint(0.7, 0.4);
    barrel(G, { rf, hw, tf, rIn, segs, cLip: paint(1.5, 1), cFace: cP, cIn: cPd });
    const yP = [[0.18, 0.5], [0.34, 0.5], [0.4, 0.6], [0.52, 0.7], [0.62, 0.66], [0.78, 0.46], [0.93, 0.28], [1, 0.24]];
    const n = small ? 4 : 12, rc = small ? 0.66 : 0.765, drr = small ? 0.11 : 0.075;
    const k = small ? (drr / rc) * 1.1 : (Math.PI / n) * 0.62;
    const win = (r) => { const q = (r / rIn - rc) / drr; return Math.abs(q) >= 1 ? 0 : k * Math.pow(1 - q * q, small ? 0.5 : 0.3); };
    const radii = [0.18, 0.34, 0.4, 0.52, 0.62, rc - drr, rc - drr * 0.85, rc - drr * 0.4, rc + drr * 0.4, rc + drr * 0.85, rc + drr, 0.93, 1.0]
      .filter((f, i, a) => i === 0 || f > a[i - 1] + 1e-4).sort((a, b) => a - b);
    const t = clamp(0.02 * ri, 0.0025, 0.006);
    const rings = radii.map(f => ({ r: R1(f) + (f === 1 ? tb * 0.3 : 0), y: pl(yP, f) * hw, t, c: paint(f > 0.45 && f < 0.6 ? 1.45 : 1.2, 0.9) }));
    disc(G, { rings, n, win, phase: 0.2, maxStep: 0.3, cBack: cPd, cWall: paint(0.6, 0.3), edgeDark: 0 });
    const yH = 0.5 * hw;
    if (small) {
      // barrow / mower wheel: hub tube and axle bore right through
      const hl = Math.min(W * 0.5, hw * 1.2);
      lathe(G, [
        { r: 0.0001, y: -hl, c: rubber }, { r: R1(0.1), y: -hl, c: rubber, brk: true }, { r: R1(0.19), y: -hl, c: zincD, brk: true }, { r: R1(0.2), y: 0, c: zincD },
        { r: R1(0.19), y: hl, c: zinc, brk: true }, { r: R1(0.1), y: hl, c: rubber, brk: true }, { r: 0.0001, y: hl, c: rubber },
      ], 12);
      nuts(G, 4, R1(0.42), 0.62 * hw, R1(0.05), R1(0.05), zincD, zinc, 0.2 + Math.PI / 4);
      info.hubHalfWidth = hl;
    } else {
      const cCap = col(0xc9cdd2, 1, 1);
      lathe(G, [
        { r: R1(0.19), y: yH - t, c: cCap }, { r: R1(0.19), y: yH + hw * 0.05, c: cCap }, { r: R1(0.16), y: yH + hw * 0.16, c: cCap }, { r: R1(0.08), y: yH + hw * 0.22, c: cCap }, { r: 0.0001, y: yH + hw * 0.23, c: cCap },
      ], 14);
      lathe(G, [{ r: 0.0001, y: yH - t, c: steelDark }, { r: R1(0.19), y: yH - t, c: steelDark }], 10);
      nuts(G, ri > 0.19 ? 5 : 4, R1(0.27), yH, R1(0.032), R1(0.05), zincD, zinc, 0.5);
    }
    faceAtRim = 0.24;
    info.shininess = 45; info.reflectivity = 0.12; info.specular = 0x777777;
  }

  // valve stem on the outside, between face and lip
  const yV = hw * clamp(faceAtRim + 0.3, 0.45, 0.8);
  valve(G, rIn - valveLen * 0.1, yV, valveLen, 2.05, rubber, style === 'chrome' ? col(0xe0e4e8, 1, 1) : brass);
  return info;
}
