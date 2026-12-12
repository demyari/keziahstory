// Tyre geometry: section profile from the wheel spec (flat-crown or toroidal), sidewalls, bead, inner liner for a
// bare tyre, and real tread geometry (knobs, blocks, chevron lugs). Fills two Geo builders: tread and sidewall.
import { lathe, col, mixCol } from './geo.js';
import { TREAD_ART, treadArtFor } from '../../data/treadArt.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

export const DUST_HEX = 0x7d7059;

/** Dirt asymmetry around the wheel (0..1), so spin is visible: one big smear, one small. */
export function dirtAt(th) {
  const w = (d) => { d = ((d + Math.PI) % TAU + TAU) % TAU - Math.PI; return d; };
  const a = w(th - 1.15), b = w(th - 4.3);
  return 0.85 * Math.exp(-(a * a) / 0.5) + 0.45 * Math.exp(-(b * b) / 0.12);
}

/**
 * Named tread looks (spec.visual.tread). These only change what the wheel looks like: the physics goes by the
 * tyre's pattern. layout = real tread blocks (buildTread); tex = a painted tread tile (textures.js).
 *   rock      haul-truck E-4: huge blocks with narrow cross grooves, alternating sides, zigzag down the middle
 *   loader    loader L-3: the same idea, shallower and a little more open
 *   solidLug  solid forklift tyre: square shoulder lugs either side of a solid centre
 *   atv       quad balloon: a V of short lugs down the middle and chunky shoulder lugs
 *   turf      ride-on mower: rows of small shallow blocks that will not mark the lawn
 *   triRib    tractor front F-2: one tall centre rib and two low shoulder ribs
 *   ribs      aircraft: plain grooves right round, nothing else
 *   truckRib  truck steer / trailer: zigzag grooves, solid shoulders
 *   barrowRib wheelbarrow: ribbed, round section
 *   runner    drag front runner: two shallow grooves
 */
const TREADS = {
  rock: { layout: 'rock', lugF: 0.07, twF: 0.97, crownF: 0.012, rsF: 0.15, pitch: 0.36, land: 0.76, reach: 0.1, skew: 0.1 },
  loader: { layout: 'rock', lugF: 0.055, twF: 0.96, crownF: 0.018, rsF: 0.19, pitch: 0.34, land: 0.68, reach: 0.12, skew: 0.16 },
  solidLug: { layout: 'rock', lugF: 0.07, twF: 0.98, crownF: 0.004, rsF: 0.1, pitch: 0.42, land: 0.6, reach: 0.34, skew: 0 },
  atv: { layout: 'atv', lugF: 0.07, twF: 0.9, crownF: 0.1 },
  turf: { layout: 'turf', lugF: 0.028, twF: 0.9, crownF: 0.07 },
  triRib: { layout: 'triRib', lugF: 0.1, twF: 0.86, crownF: 0.05 },
  ribs: { tex: 'ribs', twF: 0.8, crownF: 0.075 },
  truckRib: { tex: 'truckRib' },
  barrowRib: { tex: 'ribRound' },
  runner: { tex: 'runner', twF: 0.84, crownF: 0.04 },
};

/** Per-tyre look decisions derived from the spec. */
export function tyreLook(spec) {
  const v = spec.visual || {};
  const cat = spec.category || 'car';
  const id = spec.tyreId || '';
  const W = spec.width, sh = spec.sectionHeight;
  const pattern = v.treadPattern || 'road';
  const named = TREADS[v.tread] || null;
  const round = cat === 'bike' || cat === 'motorbike' || spec.shoulderRadius >= W * 0.44;
  const kind = spec.solid ? 'solid' : cat === 'bike' ? 'bike' : cat === 'motorbike' ? 'moto' : cat === 'truck' ? 'truck'
    : cat === 'tractor' ? 'tractor' : cat === 'earthmover' ? 'otr' : cat === 'aircraft' ? 'aircraft'
      : id === 'atv' ? 'atv' : id === 'wheelbarrow' ? 'barrow' : 'car';
  let lugF = 0, layout = null;
  if (named) { lugF = named.lugF || 0; layout = named.layout || null; }
  else if (pattern === 'knobby') { lugF = kind === 'moto' ? 0.12 : 0.075; layout = 'knobby'; }
  else if (pattern === 'block' || pattern === 'mud') {
    if (round) { lugF = 0.05; layout = 'blockRound'; }
    else if (kind === 'car') { lugF = 0.05; layout = 'mud'; }
    else { lugF = kind === 'atv' ? 0.04 : 0.055; layout = 'bars'; }
  } else if (pattern === 'lug') { lugF = kind === 'atv' ? 0.075 : 0.085; layout = round ? 'knobby' : 'chevron'; }
  const lugH = layout ? clamp(W * lugF, 0.0022, sh * 0.3) : 0;
  const twF = (named && named.twF) ?? ({ car: 0.9, truck: 0.9, tractor: 0.96, otr: 0.94, atv: 0.92, barrow: 0.9, solid: 0.96, aircraft: 0.82 }[kind] ?? 0.9);
  const crownF = (named && named.crownF) ?? ({ car: 0.012, truck: 0.01, tractor: 0.03, otr: 0.03, atv: 0.05, barrow: 0.07, solid: 0.01, aircraft: 0.07 }[kind] ?? 0.012);
  const texKind = layout ? null : named && named.tex ? (named.tex === 'ribRound' && !round ? 'ribs' : named.tex)
    : pattern === 'slick' || pattern === 'smooth' ? 'slick' : round ? 'roadRound' : 'road';
  const art = treadArtFor(texKind, v.treadArt);       // (a photographed tread: data/treadArt.js)
  return {
    cat, kind, pattern, round, layout, lugH, twF, crownF, texKind, art, tread: named ? v.tread : null, params: named || {},
    ridge: !round && (kind === 'car' || kind === 'truck'),
  };
}

/**
 * Section shape. Returns the outer profile (from the -Y bead over the crown to the +Y bead), the liner for a bare
 * tyre, and helpers. Points: { r, y, zone:'tread'|'side', nr, ny (outward normal), sv (0 bead .. 1 tread edge on the
 * sidewall, 1 in the tread), tu (-1..1 across the tread zone), env (deform column radius), bw (bulge weight, signed) }.
 */
export function tyreShape(spec, look) {
  const R = spec.outerRadius, W = spec.width;
  const ri = Math.min(spec.innerRadius, R * 0.94);
  const sh = R - ri;
  const mounted = !!spec.hasRim;
  const { round, lugH, kind } = look;
  const Rc = R - lugH;
  const rimW = spec.rimWidth > 0 ? spec.rimWidth : W * (round ? 0.6 : 0.78);
  const flangeH = kind === 'bike' ? Math.min(0.006, sh * 0.3)
    : kind === 'otr' ? clamp(0.13 * ri, 0.03, Math.min(0.13, sh * 0.2))
      : clamp(0.065 * ri, 0.008, Math.min(0.045, sh * 0.22));
  // wall thicknesses (liner offset)
  const tT = kind === 'bike' ? clamp(sh * 0.12, 0.002, 0.006) : Math.min(sh * 0.25, 0.012 + sh * 0.08);
  const tS = Math.max(0.0012, tT * 0.45);
  const tB = Math.max(tS * 1.9, kind === 'bike' ? 0.003 : 0.006);
  const solidBare = spec.solid && !mounted;
  const yb = mounted ? rimW / 2 - 0.0008 : spec.solid ? rimW / 2 : rimW / 2 * 0.92;
  const rb = mounted ? ri + flangeH * 0.9 : solidBare ? ri : ri + tB * 0.9;

  // ---- half profile, crown centre -> bead, y >= 0 ----
  const half = [];
  const P = (r, y, zone, extra) => { const p = { r, y, zone, ...extra }; half.push(p); return p; };
  let rM;                                   // radius of the widest point
  if (round) {
    const aT = kind === 'bike' ? 60 : 72;   // tread zone reaches this far round the section (deg)
    const sT = Math.sin(aT * Math.PI / 180);
    // carcass width: narrowed where tall side knobs would otherwise stick out past the section width
    const Wc = Math.min(W, W / sT - 2 * lugH * (look.layout === 'knobby' ? 1.1 : 1));
    const crownH = Math.min(Wc / 2, 0.55 * (sh - lugH));
    rM = Rc - crownH;
    const angs = kind === 'bike' ? [0, 15, 30, 45, 60, 75, 90] : [0, 14, 28, 43, 58, 72, 82, 90];
    for (const a of angs) {
      const t = a * Math.PI / 180;
      P(rM + crownH * Math.cos(t), (Wc / 2) * Math.sin(t), a <= aT ? 'tread' : 'side');
    }
    for (const t of [0.3, 0.6, 0.85, 1]) {
      P(lerp(rM, rb, t), Math.min(yb, Wc / 2) + (Wc / 2 - Math.min(yb, Wc / 2)) * Math.pow(Math.cos(Math.PI * t / 2), 0.9), 'side');
    }
  } else {
    const tw = W * look.twF - 1.5 * lugH;      // lugs wrap the shoulder and reach out to ~W
    const rsCap = look.params && look.params.rsF ? look.params.rsF * W : Infinity;
    const rs = Math.max(0.002, Math.min(spec.shoulderRadius || sh * 0.3, tw * 0.45, (sh - lugH) * 0.6, rsCap));
    const drop = look.crownF * W;
    if (look.crownF >= 0.04) {
      // a well-crowned tread: one big arc over the crown running tangent into the shoulder arc, no kink between them
      let yc = tw / 2 - rs, Rcr = 1, al = 0;
      for (let k = 0; k < 3; k++) {
        Rcr = (yc * yc + drop * drop) / (2 * drop); al = Math.asin(Math.min(0.95, yc / Rcr));
        yc = tw / 2 - rs * (Math.sin(86 * Math.PI / 180) - Math.sin(al));
      }
      for (const f of [0, 0.25, 0.5, 0.75, 1]) { const t = al * f; P(Rc - Rcr * (1 - Math.cos(t)), Rcr * Math.sin(t), 'tread'); }
      const cr = Rc - Rcr * (1 - Math.cos(al)) - rs * Math.cos(al), cy = Rcr * Math.sin(al) - rs * Math.sin(al);
      for (const f of [0.25, 0.5, 0.75, 1]) { const t = al + (86 * Math.PI / 180 - al) * f; P(cr + rs * Math.cos(t), cy + rs * Math.sin(t), 'tread'); }
    } else {
      const yc = tw / 2 - rs;
      for (const f of [0, 0.5, 1]) P(Rc - drop * f * f, yc * f, 'tread');
      const cr = Rc - drop - rs;
      for (const a of [22, 44, 66, 86]) { const t = a * Math.PI / 180; P(cr + rs * Math.cos(t), yc + rs * Math.sin(t), 'tread'); }
    }
    const S = half[half.length - 1];
    rM = lerp(rb, S.r, spec.solid ? 0.55 : 0.5);
    for (const t of [0.34, 0.67, 1]) P(lerp(S.r, rM, t), S.y + (W / 2 - S.y) * Math.sin(Math.PI * t / 2), 'side');
    const ridgeAmp = look.ridge ? Math.min(0.012 * W + 0.001, (W / 2 - yb) * 0.6) : 0;
    const ts = look.ridge ? [0.2, 0.4, 0.58, 0.7, 0.79, 0.88, 1] : [0.22, 0.45, 0.68, 0.86, 1];
    const pw = spec.solid ? 0.55 : 0.8;
    for (const t of ts) {
      const bump = ridgeAmp * Math.exp(-Math.pow((t - 0.79) / 0.06, 2));
      P(lerp(rM, rb, t), yb + (W / 2 - yb) * Math.pow(Math.cos(Math.PI * t / 2), pw) + bump, 'side', { ridge: bump > ridgeAmp * 0.3 });
    }
  }
  if (mounted) P(rb - flangeH * 0.5, yb - flangeH * 0.35, 'side', { hidden: true });

  // normals (right-hand normal of the crown->bead tangent is outward on the +Y half)
  const nH = half.length;
  for (let i = 0; i < nH; i++) {
    let nr = 0, ny = 0;
    if (i > 0) { const a = half[i - 1], b = half[i], dr = b.r - a.r, dy = b.y - a.y, l = Math.hypot(dr, dy) || 1; nr += dy / l; ny -= dr / l; }
    if (i < nH - 1) { const a = half[i], b = half[i + 1], dr = b.r - a.r, dy = b.y - a.y, l = Math.hypot(dr, dy) || 1; nr += dy / l; ny -= dr / l; }
    if (i === 0) { nr = 1; ny = 0; }
    const l = Math.hypot(nr, ny) || 1;
    half[i].nr = nr / l; half[i].ny = ny / l;
  }
  // arc-length params
  let iS = 0;                                // index of the tread edge (last tread point)
  for (let i = 0; i < nH; i++) if (half[i].zone === 'tread') iS = i;
  const cum = [0];
  for (let i = 1; i < nH; i++) cum.push(cum[i - 1] + Math.hypot(half[i].r - half[i - 1].r, half[i].y - half[i - 1].y));
  const treadLen = cum[iS];                  // half arc width of the tread zone
  const iB = mounted ? nH - 2 : nH - 1;      // bead point (v = 0)
  const sideLen = cum[iB] - cum[iS];
  const S = half[iS];
  const wS = round ? 0.5 : 0.32;             // bulge weight at the tread edge
  for (let i = 0; i < nH; i++) {
    const p = half[i];
    if (i <= iS) {
      p.tu = treadLen > 0 ? cum[i] / treadLen : 0; p.sv = 1;
      p.env = p.r + p.nr * lugH;
      p.bw = wS * p.tu * p.tu;
    } else {
      const s = clamp((cum[i] - cum[iS]) / sideLen, 0, 1);   // 0 at tread edge .. 1 at bead
      p.tu = 1; p.sv = 1 - s;
      const envS = S.r + S.nr * lugH;
      p.env = lerp(envS, R, smooth(0, 0.4, s));
      p.bw = i > iB ? 0 : (1 - wS) * Math.sin(Math.PI * (1 - s)) + wS * (1 - s);
    }
  }
  if (spec.solid) for (const p of half) p.bw *= 0.5;

  // ---- full outer profile: -Y bead -> crown -> +Y bead ----
  const outer = [];
  for (let i = nH - 1; i >= 1; i--) { const p = half[i]; outer.push({ ...p, y: -p.y, ny: -p.ny, tu: -p.tu, bw: -p.bw, side: -1 }); }
  for (let i = 0; i < nH; i++) outer.push({ ...half[i], side: 1 });

  // ---- liner (bare tyres): offset inward, traversed +Y bead -> crown -> -Y bead ----
  let liner = null;
  if (!mounted && !spec.solid) {
    const lh = [];                            // crown -> bead (+Y)
    for (let i = 0; i < nH; i++) {
      const p = half[i];
      if (p.ridge) continue;
      if (i > iS && i < nH - 1 && (i - iS) % 2 === 1 && nH - iS > 6) continue;    // decimate the sidewall part
      const s = i <= iS ? 0 : clamp((cum[i] - cum[iS]) / sideLen, 0, 1);
      const th = i <= iS ? tT : tS + (tT - tS) * (1 - smooth(0, 0.4, s)) + (tB - tS) * smooth(0.8, 1, s);
      let r = p.r - p.nr * th, y = p.y - p.ny * th;
      if (i === 0) y = 0;
      y = Math.max(y, 0);
      lh.push({ r, y, env: p.env, bw: p.bw * 0.9 });
    }
    lh[lh.length - 1] = { r: ri + tB, y: yb - tB, env: half[nH - 1].env, bw: 0 };
    const wrap = [                            // +Y bead: outer face -> heel -> base -> toe -> liner
      { r: rb, y: yb }, { r: ri + tB * 0.3, y: yb - tB * 0.03 }, { r: ri, y: yb - tB * 0.3 }, { r: ri, y: yb - tB * 0.72 }, { r: ri + tB * 0.3, y: yb - tB * 0.98 },
    ].map(p => ({ ...p, env: half[nH - 1].env, bw: 0, bead: true }));
    liner = [];
    for (const p of wrap) liner.push({ ...p });
    for (let i = lh.length - 1; i >= 0; i--) liner.push({ ...lh[i] });
    for (let i = 1; i < lh.length; i++) liner.push({ ...lh[i], y: -lh[i].y, bw: -lh[i].bw });
    for (let i = wrap.length - 1; i >= 0; i--) liner.push({ ...wrap[i], y: -wrap[i].y });
  }

  // tread zone polyline (-1..1) for placing knobs
  const tz = outer.filter(p => p.zone === 'tread');
  const tzc = [0];
  for (let i = 1; i < tz.length; i++) tzc.push(tzc[i - 1] + Math.hypot(tz[i].r - tz[i - 1].r, tz[i].y - tz[i - 1].y));
  const tzLen = tzc[tz.length - 1];
  /** Point on the carcass tread surface at u in [-1, 1]. */
  function tp(u, out) {
    const d = clamp((u + 1) / 2, 0, 1) * tzLen;
    let i = 1;
    while (i < tz.length - 1 && tzc[i] < d) i++;
    const a = tz[i - 1], b = tz[i], t = clamp((d - tzc[i - 1]) / ((tzc[i] - tzc[i - 1]) || 1), 0, 1);
    out.r = lerp(a.r, b.r, t); out.y = lerp(a.y, b.y, t);
    let nr = lerp(a.nr, b.nr, t), ny = lerp(a.ny, b.ny, t);
    const l = Math.hypot(nr, ny) || 1;
    out.nr = nr / l; out.ny = ny / l;
    out.bw = lerp(a.bw, b.bw, t);
    return out;
  }

  const segs = clamp(Math.round(28 + 44 * Math.sqrt(R)), 32, 80);
  return {
    R, Rc, ri, W, sh, rimW, mounted, flangeH, lugH, tT, tS, tB, yb, rb, rM, round, solidBare,
    outer, liner, tp, treadArc: tzLen, sideLen, segs,
    rSideMid: (S.r + rb) / 2,
  };
}

// --------------------------------------------------------------------------------------------------------------
// Lathe parts
// --------------------------------------------------------------------------------------------------------------

/**
 * Build the tyre into gTread / gSide. colours: { tread, side } linear [r,g,b]; sideMapped: sidewall texture carries
 * absolute colour (vertex colour is then a multiplier). Returns { treadTiles }.
 */
export function buildTyre(spec, look, shape, gTread, gSide, opt) {
  const { outer, liner, segs, R } = shape;
  const dust = col(DUST_HEX);
  const treadC = opt.treadColor, sideC = opt.sideColor;
  const hasLugs = !!look.layout;
  const circ = TAU * R;
  const tileAspect = look.art ? TREAD_ART[look.art].aspect : look.texKind === 'slick' ? 2 : look.texKind === 'roadRound' ? 1.6 : 1;
  const treadTiles = Math.max(4, Math.round(circ / (shape.treadArc * tileAspect)));

  // --- tread zone ---
  const tpts = [];
  for (const p of outer) {
    if (p.zone !== 'tread') continue;
    tpts.push({ r: p.r, y: p.y, nr: p.nr, ny: p.ny, v: (p.tu + 1) / 2, d0: p.env, d1: p.bw, tu: p.tu });
  }
  const tmp = [0, 0, 0, 1];
  const carc = hasLugs ? 0.62 : 1;           // carcass between lugs sits in shade
  lathe(gTread, tpts, segs, {
    uRep: treadTiles,
    colorFn: (p, th, out) => {
      const d = clamp((hasLugs ? 0.1 : 0.06) + dirtAt(th) * (hasLugs ? 0.4 : 0.26) * (0.6 + 0.4 * Math.abs(p.tu)), 0, 0.8);
      out[0] = lerp(treadC[0], dust[0], d) * carc; out[1] = lerp(treadC[1], dust[1], d) * carc; out[2] = lerp(treadC[2], dust[2], d) * carc;
      out[3] = 0.35 * (1 - d);
      return out;
    },
  });

  // --- sidewalls (outside faces) ---
  // vertex colour = multiplier on the sidewall texture (or on the material colour when there is no texture)
  const dm = [dust[0] / sideC[0], dust[1] / sideC[1], dust[2] / sideC[2]];
  const dk = Math.min(1, 4 / Math.max(dm[0], dm[1], dm[2]));          // keep the hue when limiting the brightening
  const dustMul = [Math.max(1, dm[0] * dk), Math.max(1, dm[1] * dk), Math.max(1, dm[2] * dk)];
  const sideCol = (p, th, out) => {
    const up = smooth(0.45, 1.0, p.sv ?? 0);                         // dust gathers near the tread
    const d = clamp((0.04 + 0.34 * dirtAt(th)) * up + 0.015, 0, 0.5);
    const ao = p.hidden ? 0.5 : 1;
    out[0] = lerp(1, dustMul[0], d) * ao; out[1] = lerp(1, dustMul[1], d) * ao; out[2] = lerp(1, dustMul[2], d) * ao;
    out[3] = 1 - d * 1.4;
    return out;
  };
  const V0 = 0.08;                                                    // texture rows below this are plain rubber
  for (const side of [-1, 1]) {
    const pts = [];
    for (const p of outer) {
      const isEdge = p.zone === 'tread' && p.tu === side;            // the tread-edge ring is shared with the tread mesh
      if (!isEdge && !(p.zone === 'side' && p.side === side)) continue;
      pts.push({ r: p.r, y: p.y, nr: p.nr, ny: p.ny, v: V0 + (1 - V0) * p.sv, sv: p.sv, d0: p.env, d1: p.bw, hidden: p.hidden });
    }
    // outer order is -Y bead -> crown -> +Y bead, which is already the right traversal for both sides
    lathe(gSide, pts, segs, { uRep: 1, uFlip: side < 0, colorFn: sideCol });
  }

  // --- bead + liner (bare tyre) ---
  if (liner) {
    const n = liner.length;
    const pts = liner.map((p, i) => ({ r: p.r, y: p.y, u: 0.5, v: 0.02, d0: p.env, d1: p.bw, bead: p.bead, f: Math.abs(i / (n - 1) - 0.5) * 2 }));
    lathe(gSide, pts, segs, {
      colorFn: (p, th, out) => {
        const m = p.bead ? 1.0 : lerp(0.42, 0.7, p.f * p.f);                  // dark inside, lighter toward the opening
        const rib = p.bead ? 1 : 1 + 0.06 * Math.sin(th * 40);
        out[0] = m * rib * 0.95; out[1] = m * rib * 0.97; out[2] = m * rib * 1.05; out[3] = p.bead ? 0.8 : 1.3;
        return out;
      },
    });
  } else if (shape.solidBare) {
    const first = outer[0], last = outer[outer.length - 1];
    const c = [0.75, 0.6, 0.5, 0.4];                                          // hard base compound, a little browner
    lathe(gSide, [
      { r: last.r, y: last.y, c, u: 0.5, v: 0.02, d0: last.env, d1: 0 },
      { r: first.r, y: first.y, c, u: 0.5, v: 0.02, d0: first.env, d1: 0 },
    ], segs, {});
  }

  if (hasLugs) buildTread(spec, look, shape, gTread, treadC, dust);
  return { treadTiles };
}

// --------------------------------------------------------------------------------------------------------------
// Tread blocks
// --------------------------------------------------------------------------------------------------------------

const _a = {}, _b = {};

/**
 * One tread block on the carcass. th0..th1: angular extent at the base; u0..u1: extent across the tread (-1..1);
 * h: height. o: { skew0, skew1 (angle offsets at u0 / u1), nu (segments across), tT, tU (top taper fractions),
 * cTop, cSide (colours), thick1 (angular thickness scale at u1) }.
 */
function knob(G, shape, th0, th1, u0, u1, h, o) {
  const nu = o.nu || 1;
  const tT = o.tT ?? 0.14, tU = o.tU ?? 0.1;
  const sink = Math.min(h * 0.2, shape.tT * 0.3);
  const thc = (th0 + th1) / 2, thh = (th1 - th0) / 2;
  const st = [];   // stations: base A/B, top A/B as [x,y,z], plus def + surface normal
  const fs = [];
  for (let i = 0; i <= nu; i++) fs.push(i / nu);
  if (u0 * u1 < 0) {                            // a block that spans the crown gets a station on it, so it reaches R
    const fc = (u0 + (u1 - u0) * tU) / ((u0 + (u1 - u0) * tU) - (u1 - (u1 - u0) * tU));
    if (fs.every(f => Math.abs(f - fc) > 0.04)) { fs.push(fc); fs.sort((a, b) => a - b); }
  }
  const ns = fs.length - 1;
  for (let i = 0; i <= ns; i++) {
    const f = fs[i];
    const skew = lerp(o.skew0 || 0, o.skew1 || 0, f);
    const thick = lerp(1, o.thick1 ?? 1, f);
    const ub = lerp(u0, u1, f), ut = lerp(u0 + (u1 - u0) * tU, u1 - (u1 - u0) * tU, f);
    shape.tp(ub, _a); shape.tp(ut, _b);
    const hh = h * lerp(o.h0 ?? 1, o.h1 ?? 1, f);
    const rb = _a.r - _a.nr * sink, yb = _a.y - _a.ny * sink;
    const rt = _b.r + _b.nr * hh, yt = _b.y + _b.ny * hh;
    const a0 = thc + skew - thh * thick, a1 = thc + skew + thh * thick;
    const b0 = thc + skew - thh * thick * (1 - tT * 2), b1 = thc + skew + thh * thick * (1 - tT * 2);
    const env = _b.r + _b.nr * hh;
    const cm = Math.cos(thc + skew), sm = Math.sin(thc + skew);
    st.push({
      Ab: [rb * Math.cos(a0), yb, rb * Math.sin(a0)], Bb: [rb * Math.cos(a1), yb, rb * Math.sin(a1)],
      At: [rt * Math.cos(b0), yt, rt * Math.sin(b0)], Bt: [rt * Math.cos(b1), yt, rt * Math.sin(b1)],
      n: [_b.nr * cm, _b.ny, _b.nr * sm], def: [env, _b.bw],
      tA: [-Math.sin(a0), 0, Math.cos(a0)],
    });
  }
  const cT = o.cTop, cS = o.cSide, cB = o.cBase;
  for (let i = 0; i < ns; i++) {
    const s0 = st[i], s1 = st[i + 1];
    const d0 = s0.def, d1 = s1.def;
    G.flat([s0.At, s0.Bt, s1.Bt, s1.At], s0.n, cT, null, [d0, d0, d1, d1]);
    if (o.open) continue;
    const tA = s0.tA;
    G.flat([s0.Ab, s0.At, s1.At, s1.Ab], [-tA[0], 0, -tA[2]], [cB, cS, cS, cB], null, [d0, d0, d1, d1]);
    G.flat([s0.Bb, s0.Bt, s1.Bt, s1.Bb], tA, [cB, cS, cS, cB], null, [d0, d0, d1, d1]);
  }
  // end caps: outward = along -u at station 0, +u at the last
  const e0 = st[0], e1 = st[ns];
  const du = [e1.At[0] - e0.At[0], e1.At[1] - e0.At[1], e1.At[2] - e0.At[2]];
  G.flat([e0.Ab, e0.Bb, e0.Bt, e0.At], [-du[0], -du[1], -du[2]], [cB, cB, cS, cS], null, [e0.def, e0.def, e0.def, e0.def]);
  G.flat([e1.Ab, e1.Bb, e1.Bt, e1.At], du, [cB, cB, cS, cS], null, [e1.def, e1.def, e1.def, e1.def]);
}

function buildTread(spec, look, shape, G, treadC, dust) {
  const { R, W, lugH } = shape;
  const circ = TAU * R;
  const cTopOf = (th, k = 1) => {
    const d = clamp(0.05 + dirtAt(th) * 0.3, 0, 0.8);
    return [lerp(treadC[0], dust[0], d) * 1.25 * k, lerp(treadC[1], dust[1], d) * 1.25 * k, lerp(treadC[2], dust[2], d) * 1.25 * k, 0.5 * (1 - d)];
  };
  const mk = (th0, len, u0, u1, h, extra) => {
    const thm = th0 + len / 2;
    const cTop = cTopOf(thm, extra && extra.k || 1);
    const cSide = [cTop[0] * 0.72, cTop[1] * 0.72, cTop[2] * 0.72, 0.3];
    const cBase = [cTop[0] * 0.4, cTop[1] * 0.4, cTop[2] * 0.4, 0.1];
    knob(G, shape, th0, th0 + len, u0, u1, h, { cTop, cSide, cBase, ...extra });
  };
  const layout = look.layout;
  if (layout === 'knobby') {
    const Np = clamp(Math.round(circ / (W * 0.62)), 24, 64), d = TAU / Np;
    for (let p = 0; p < Np; p++) {
      const t = p * d;
      mk(t, 0.42 * d, -0.30, -0.04, lugH); mk(t, 0.42 * d, 0.04, 0.30, lugH);
      mk(t + 0.5 * d, 0.36 * d, -0.64, -0.38, lugH, { k: 0.95 }); mk(t + 0.5 * d, 0.36 * d, 0.38, 0.64, lugH, { k: 0.95 });
      mk(t + 0.2 * d, 0.46 * d, -0.99, -0.72, lugH * 1.1, { k: 0.9, tU: 0.06 }); mk(t + 0.2 * d, 0.46 * d, 0.72, 0.99, lugH * 1.1, { k: 0.9, tU: 0.06 });
    }
  } else if (layout === 'blockRound') {
    const Np = clamp(Math.round(circ / (W * 0.5)), 24, 60), d = TAU / Np;
    for (let p = 0; p < Np; p++) {
      const t = p * d;
      mk(t, 0.5 * d, -0.27, 0.27, lugH);
      mk(t + 0.5 * d, 0.42 * d, -0.6, -0.33, lugH, { k: 0.95 }); mk(t + 0.5 * d, 0.42 * d, 0.33, 0.6, lugH, { k: 0.95 });
      mk(t + 0.05 * d, 0.45 * d, -0.97, -0.67, lugH, { k: 0.9 }); mk(t + 0.05 * d, 0.45 * d, 0.67, 0.97, lugH, { k: 0.9 });
    }
  } else if (layout === 'mud') {
    const Np = clamp(Math.round(circ / (W * 0.24)), 24, 56), d = TAU / Np;
    for (let p = 0; p < Np; p++) {
      const t = p * d;
      mk(t, 0.62 * d, -0.5, -0.05, lugH, { skew0: -0.1 * d, skew1: 0.1 * d, tU: 0.05 });
      mk(t + 0.5 * d, 0.62 * d, 0.05, 0.5, lugH, { skew0: 0.1 * d, skew1: -0.1 * d, tU: 0.05 });
      mk(t + 0.45 * d, (p % 2 ? 0.6 : 0.5) * d, -1.0, -0.58, lugH, { nu: 2, tU: 0.03, k: 0.92, h0: 0.7 });
      mk(t + 0.0 * d, (p % 2 ? 0.5 : 0.6) * d, 0.58, 1.0, lugH, { nu: 2, tU: 0.03, k: 0.92, h1: 0.7 });
    }
  } else if (layout === 'bars') {
    const Np = clamp(Math.round(circ / (0.3 * W + 0.03)), 12, 36), d = TAU / Np;
    for (let p = 0; p < Np; p++) {
      const t = p * d;
      mk(t, 0.5 * d, -1.0, 0.12, lugH, { nu: 3, skew0: 0, skew1: 0.28 * d, thick1: 0.8, tU: 0.02, h0: 0.75 });
      mk(t + 0.5 * d, 0.5 * d, 1.0, -0.12, lugH, { nu: 3, skew0: 0, skew1: 0.28 * d, thick1: 0.8, tU: 0.02, h0: 0.75 });
    }
  } else if (layout === 'rock') {
    // wide blocks from each shoulder to just past the middle, narrow grooves between them, the two sides half a
    // pitch apart so the block ends lock into a zigzag down the centreline
    const q = look.params;
    const Np = clamp(Math.round(circ / (q.pitch * W)), 12, 44), d = TAU / Np;
    for (let p = 0; p < Np; p++) {
      const t = p * d;
      const o = { nu: 3, skew0: 0, skew1: q.skew * d, thick1: 0.86, tU: 0.012, tT: 0.035, h0: 0.9 };
      mk(t, q.land * d, -1.0, q.reach, lugH, o);
      mk(t + 0.5 * d, q.land * d, 1.0, -q.reach, lugH, o);
    }
  } else if (layout === 'atv') {
    const Np = clamp(Math.round(circ / (0.5 * W)), 10, 26), d = TAU / Np;
    for (let p = 0; p < Np; p++) {
      const t = p * d;
      // a V down the middle ...
      mk(t, 0.3 * d, -0.5, -0.04, lugH, { nu: 2, skew0: 0, skew1: 0.34 * d, tU: 0.05, tT: 0.1 });
      mk(t, 0.3 * d, 0.5, 0.04, lugH, { nu: 2, skew0: 0, skew1: 0.34 * d, tU: 0.05, tT: 0.1 });
      // ... and shoulder lugs in the gaps, wrapping well down the side
      mk(t + 0.5 * d, 0.34 * d, -1.0, -0.56, lugH, { nu: 2, skew0: -0.1 * d, skew1: 0.08 * d, tU: 0.04, tT: 0.1, h0: 0.7, k: 0.93 });
      mk(t + 0.5 * d, 0.34 * d, 1.0, 0.56, lugH, { nu: 2, skew0: -0.1 * d, skew1: 0.08 * d, tU: 0.04, tT: 0.1, h0: 0.7, k: 0.93 });
    }
  } else if (layout === 'turf') {
    const Np = clamp(Math.round(circ / (0.26 * W)), 20, 44), d = TAU / Np;
    for (let p = 0; p < Np; p++) {
      const t = p * d;
      for (const [uc, off] of [[-0.8, 0.5], [-0.4, 0], [0, 0.5], [0.4, 0], [0.8, 0.5]]) {
        const a = Math.abs(uc);
        mk(t + off * d, 0.62 * d, uc - 0.17, uc + 0.17, lugH, { tU: 0.08, tT: 0.1, k: a > 0.6 ? 0.92 : 1, skew0: uc < 0 ? 0.06 * d : -0.06 * d, skew1: uc < 0 ? -0.06 * d : 0.06 * d });
      }
    }
  } else if (layout === 'triRib') {
    const N = shape.segs, d = TAU / N;
    for (let p = 0; p < N; p++) {
      const t = p * d;
      mk(t, d, -0.2, 0.2, lugH, { open: true, tT: 0, tU: 0.22, nu: 2 });
      mk(t, d, -0.92, -0.5, lugH * 0.55, { open: true, tT: 0, tU: 0.14, k: 0.94 });
      mk(t, d, 0.5, 0.92, lugH * 0.55, { open: true, tT: 0, tU: 0.14, k: 0.94 });
    }
  } else if (layout === 'chevron') {
    const Np = clamp(Math.round(circ / (0.5 * W)), 14, 30), d = TAU / Np;
    const sweep = Math.min(1.15 * d, (W * 0.5) / R);
    for (let p = 0; p < Np; p++) {
      const t = p * d;
      mk(t, 0.3 * d, -1.0, 0.1, lugH, { nu: 4, skew0: 0, skew1: sweep, thick1: 0.75, tU: 0.02, tT: 0.12, h0: 0.8 });
      mk(t + 0.5 * d, 0.3 * d, 1.0, -0.1, lugH, { nu: 4, skew0: 0, skew1: sweep, thick1: 0.75, tU: 0.02, tT: 0.12, h0: 0.8 });
    }
  }
}

/** Sidewall colour scheme from the spec. */
export function sidewallScheme(spec, look) {
  const v = spec.visual || {};
  const hex = v.sidewallColor ?? 0x2c2c2e;
  const r = (hex >> 16 & 255) / 255, g = (hex >> 8 & 255) / 255, b = (hex & 255) / 255;
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b, sat = Math.max(r, g, b) - Math.min(r, g, b);
  const accent = luma > 0.4 || sat > 0.2;
  let style = v.sidewallStyle || (accent ? (look.kind === 'bike' ? 'skinwall' : 'whiteLetter') : 'plain');
  return { style, accentHex: hex, luma };
}

export { mixCol };
