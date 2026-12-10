// The glTF models in assets/models/ (manifest.json), as plain data: no three.js and no DOM here, so the world builders
// and the tests can use them under Node. render/models.js loads the files in the browser (three's GLTFLoader) and puts
// each one into the registry below as a list of parts; everything after that is arithmetic on arrays.
//
//   cleanModelManifest(raw) -> { props: { id: { path, bounds } }, wheels: { id: { path, outerRadius, sectionWidth } } }
//   setModelParts(id, parts, meta?) / modelParts(id) / modelMeta(id) / clearModels() / modelIds()
//       parts: [{ name (its material's), color [r,g,b] (linear, as glTF writes it), metal, pos, nrm, idx }]
//   partsBox(parts, test?) -> { min, max }                    over every part, or those test(part) accepts
//   fitBox(ref, dst, { turn, pivot, copy }) -> fit           a box onto another: quarter turns about +Y, then per axis
//   bakeParts(parts, fit, colourOf?, slotOf?) -> { pos, nrm, col, slot, count }   non-indexed, ready for a mesh
//   wheelScale(meta, width, radius) -> [sx, sy, sz]           the user's rule: width on the axle (+X), radius on Y and Z
//   bakeWheel(parts, meta, width, radius, colours) -> { rubber, rim, bead, outer, halfWidth }   axle turned onto +Y
//
// Units are metres. Every model stands with its feet on y = 0 (props) or its axle through the origin (wheels).

const ID = /^[a-z0-9_]{1,48}$/;
const PATH = /^assets\/models\/[a-z0-9_]{1,48}\.glb$/;
const num = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;

/** Check a manifest read from disk. Anything that does not look right is left out (and so stays built in code). */
export function cleanModelManifest(m) {
  const out = { props: {}, wheels: {} };
  if (!m || typeof m !== 'object') return out;
  const vec = (a) => Array.isArray(a) && a.length === 3 && a.every((v) => num(v, -100, 100));
  if (m.props && typeof m.props === 'object') {
    for (const [id, e] of Object.entries(m.props).slice(0, 64)) {
      if (!ID.test(id) || !e || !PATH.test(e.path)) continue;
      const b = e.bounds_m;
      out.props[id] = { path: e.path, bounds: b && vec(b.min) && vec(b.max) ? { min: b.min.slice(), max: b.max.slice() } : null };
    }
  }
  if (m.wheels && typeof m.wheels === 'object') {
    for (const [id, e] of Object.entries(m.wheels).slice(0, 64)) {
      if (!ID.test(id) || !e || !PATH.test(e.path)) continue;
      if (!num(e.outerRadius_m, 0.05, 5) || !num(e.sectionWidth_m, 0.01, 5) || (e.axleAxis && e.axleAxis !== 'X')) continue;
      out.wheels[id] = { path: e.path, outerRadius: e.outerRadius_m, sectionWidth: e.sectionWidth_m };
    }
  }
  return out;
}

// ------------------------------------------------------------------ the registry
const REG = new Map(), META = new Map();
/** meta: the manifest's entry (a wheel's outerRadius and sectionWidth). */
export function setModelParts(id, parts, meta = null) {
  if (Array.isArray(parts) && parts.length) { REG.set(id, parts); META.set(id, meta); } else { REG.delete(id); META.delete(id); }
}
/** The parts of a loaded model, or null: not loaded (Node, a missing file, safe mode), so the built-in one is used. */
export function modelParts(id) { return REG.get(id) || null; }
export function modelMeta(id) { return META.get(id) || null; }
export function clearModels() { REG.clear(); META.clear(); }
export function modelIds() { return [...REG.keys()]; }

// ------------------------------------------------------------------ boxes and fitting
/** The box round the parts (those test accepts). */
export function partsBox(parts, test = null) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    if (test && !test(p)) continue;
    const a = p.pos;
    for (let i = 0; i < a.length; i += 3) for (let k = 0; k < 3; k++) { const v = a[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  }
  return { min, max };
}

// a quarter turn about +Y, as three's rotateY(+90°) does it: x' = z, z' = -x
function turnXZ(x, z, q) {
  switch (q & 3) {
    case 1: return [z, -x];
    case 2: return [-x, -z];
    case 3: return [-z, x];
    default: return [x, z];
  }
}
function turnBox(b, q) {
  const min = [Infinity, b.min[1], Infinity], max = [-Infinity, b.max[1], -Infinity];
  for (const x of [b.min[0], b.max[0]]) for (const z of [b.min[2], b.max[2]]) {
    const [u, w] = turnXZ(x, z, q);
    min[0] = Math.min(min[0], u); max[0] = Math.max(max[0], u); min[2] = Math.min(min[2], w); max[2] = Math.max(max[2], w);
  }
  return { min, max };
}

/**
 * Fit a model's reference box onto a box in the game: turn it `turn` quarter turns about +Y, then scale and move each
 * axis so the reference box lands on dst. pivot (default true): the model's own y = 0 (its feet) goes to dst's floor,
 * not its lowest point. copy: { x: 'z' } gives an axis another's scale (and centres it; y stays on the floor): for a
 * size the game's box does not say (a torii's depth), or to keep a model's own proportions ({ y: 'x', z: 'x' }).
 */
export function fitBox(ref, dst, { turn = 0, pivot = true, copy = {} } = {}) {
  const r = turnBox(ref, turn);
  if (pivot) r.min[1] = 0;
  const s = [1, 1, 1], t = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const size = r.max[k] - r.min[k];
    s[k] = size > 1e-6 ? (dst.max[k] - dst.min[k]) / size : 1;
  }
  const AX = { x: 0, y: 1, z: 2 };
  for (const [a, b] of Object.entries(copy)) s[AX[a]] = s[AX[b]];
  for (let k = 0; k < 3; k++) {
    const copied = Object.prototype.hasOwnProperty.call(copy, 'xyz'[k]);
    // (a copied axis is centred on dst; up (y) always keeps its feet on dst's floor)
    t[k] = copied && k !== 1 ? (dst.min[k] + dst.max[k]) / 2 - s[k] * (r.min[k] + r.max[k]) / 2 : dst.min[k] - s[k] * r.min[k];
  }
  return { turn, s, t };
}

/** The parts without the triangles keep(x, y, z) turns down any corner of: a piece a collider cannot follow. */
export function clipParts(parts, keep) {
  const out = [];
  for (const p of parts) {
    const idx = [];
    for (let i = 0; i < p.idx.length; i += 3) {
      const a = p.idx[i] * 3, b = p.idx[i + 1] * 3, c = p.idx[i + 2] * 3, P = p.pos;
      if (keep(P[a], P[a + 1], P[a + 2]) && keep(P[b], P[b + 1], P[b + 2]) && keep(P[c], P[c + 1], P[c + 2])) idx.push(p.idx[i], p.idx[i + 1], p.idx[i + 2]);
    }
    if (!idx.length) continue;
    // only the corners still used (partsBox reads every corner of a part)
    const map = new Map(), pos = [], nrm = [];
    for (let i = 0; i < idx.length; i++) {
      const v = idx[i];
      if (!map.has(v)) { map.set(v, map.size); for (let k = 0; k < 3; k++) { pos.push(p.pos[v * 3 + k]); nrm.push(p.nrm[v * 3 + k]); } }
      idx[i] = map.get(v);
    }
    out.push({ ...p, pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), idx: Uint32Array.from(idx) });
  }
  return out;
}

/** Where a fit puts a point of the model. */
export function fitPoint(fit, x, y, z) {
  const [u, w] = turnXZ(x, z, fit.turn);
  return [u * fit.s[0] + fit.t[0], y * fit.s[1] + fit.t[1], w * fit.s[2] + fit.t[2]];
}

/**
 * The parts as one non-indexed triangle list, fitted: positions, normals, colours (linear) and a slot per vertex
 * (slotOf(part) -> 0..255, for meshes drawn with more than one material). colourOf(part) -> [r,g,b] or null (its own).
 * Parts slotOf returns -1 for are left out.
 */
export function bakeParts(parts, fit = null, colourOf = null, slotOf = null) {
  let n = 0;
  const keep = parts.filter((p) => !slotOf || slotOf(p) >= 0);
  for (const p of keep) n += p.idx.length;
  // (in slot order, so each slot is one run of the buffer: one draw group)
  if (slotOf) keep.sort((a, b) => slotOf(a) - slotOf(b));
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), col = new Float32Array(n * 3), slot = new Uint8Array(n);
  let o = 0;
  for (const p of keep) {
    const c = (colourOf && colourOf(p)) || p.color, sl = slotOf ? slotOf(p) : 0;
    for (let i = 0; i < p.idx.length; i++) {
      const v = p.idx[i] * 3;
      let x = p.pos[v], y = p.pos[v + 1], z = p.pos[v + 2], nx = p.nrm[v], ny = p.nrm[v + 1], nz = p.nrm[v + 2];
      if (fit) {
        [x, y, z] = fitPoint(fit, x, y, z);
        const [u, w] = turnXZ(nx, nz, fit.turn);
        nx = u / fit.s[0]; ny = ny / fit.s[1]; nz = w / fit.s[2];
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      }
      pos[o * 3] = x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = z;
      nrm[o * 3] = nx; nrm[o * 3 + 1] = ny; nrm[o * 3 + 2] = nz;
      col[o * 3] = c[0]; col[o * 3 + 1] = c[1]; col[o * 3 + 2] = c[2];
      slot[o] = sl; o++;
    }
  }
  return { pos, nrm, col, slot, count: n };
}

// ------------------------------------------------------------------ colour
const toS = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const toL = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
/** An sRGB hex as linear [r, g, b] (how three keeps vertex colours). */
export function hexLinear(hex) { return [toL(((hex >> 16) & 255) / 255), toL(((hex >> 8) & 255) / 255), toL((hex & 255) / 255)]; }
/** Rubber in daylight is charcoal, not black: the lift render/wheelMesh.js gives its own tread, on a linear colour. */
export function liftRubber(c, gain = 1.25, add = 0.085) { return c.map((v) => toL(Math.min(1, toS(v) * gain + add))); }

// ------------------------------------------------------------------ wheels
/** The rubber of a wheel model: what squashes on the ground. Everything else (rim, hub, paint) never does. */
export const isRubber = (p) => /^(rubber|whitewall)/.test(p.name);

/** The user's rule (2026-12-10): width along the axle (+X), the radius on Y and Z, from the manifest's own numbers. */
export function wheelScale(meta, width, radius) {
  return [width / meta.sectionWidth, radius / meta.outerRadius, radius / meta.outerRadius];
}

/**
 * The rubber's own measure in the model file (axle +X): outerRadius = the lug tops, sectionWidth = across the rubber.
 * The manifest's outerRadius_m sits 1.5-1.8 % under the lug tops of three of the five files (review 1.32), so the
 * user's rule is applied with these, and the wheel drawn is exactly the collider.
 */
export function wheelMeasure(parts) {
  let outerRadius = 0, half = 0;
  for (const p of parts) {
    if (!isRubber(p)) continue;
    const a = p.pos;
    for (let i = 0; i < a.length; i += 3) { outerRadius = Math.max(outerRadius, Math.hypot(a[i + 1], a[i + 2])); half = Math.max(half, Math.abs(a[i])); }
  }
  return { outerRadius, sectionWidth: 2 * half };
}

/**
 * A wheel model scaled to a tyre (width, radius: the physics spec's) and turned so its axle is the game's (+Y, as
 * TyreBody and wheelMesh.js have it). Two lists: the rubber, with aDef for the squash shader (wheel/deform.js), and
 * the rim. colours: { tread, wall, rim } linear [r,g,b] or null, a look's colours on the model's own parts.
 */
export function bakeWheel(parts, meta, width, radius, colours = {}) {
  // (meta: the manifest's entry, kept for its id; the scale comes from the rubber itself: wheelMeasure)
  const [sx, sy, sz] = wheelScale(wheelMeasure(parts), width, radius);
  // the rim's own paint is its biggest part that is not rubber (the steel, the alloy, the painted steelie)
  let rimPart = null, rimR = -1;
  for (const p of parts) {
    if (isRubber(p) || /stripe/.test(p.name)) continue;
    const b = partsBox([p]);
    const r = Math.max(b.max[1], -b.min[1]);
    if (r > rimR) { rimR = r; rimPart = p; }
  }
  const colourOf = (p) => {
    if (p.name === 'rubber_tread' && colours.tread) return colours.tread;
    if (p.name === 'rubber_dark' && (colours.wall || colours.tread)) return colours.wall || colours.tread;
    if (p === rimPart && colours.rim) return colours.rim;
    return /^rubber/.test(p.name) ? liftRubber(p.color) : p.color;
  };
  const bake = (keep) => {
    const b = bakeParts(parts, null, colourOf, (p) => (keep(p) ? 0 : -1));
    const { pos, nrm } = b;
    for (let i = 0; i < pos.length; i += 3) {
      // scale in the model's own frame, then the axle (+X) onto +Y: (x, y, z) -> (-y, x, z)
      const x = pos[i] * sx, y = pos[i + 1] * sy, z = pos[i + 2] * sz;
      pos[i] = -y; pos[i + 1] = x; pos[i + 2] = z;
      let nx = nrm[i] / sx, ny = nrm[i + 1] / sy, nz = nrm[i + 2] / sz;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      nrm[i] = -ny; nrm[i + 1] = nx; nrm[i + 2] = nz;
    }
    return b;
  };
  const rubber = bake(isRubber), rim = bake((p) => !isRubber(p));
  // the rubber's own measure, scaled: bead (where it meets the rim), outer (lug tops), half its width
  let bead = Infinity, outer = 0, halfWidth = 0;
  const P = rubber.pos;
  for (let i = 0; i < P.length; i += 3) {
    const r = Math.hypot(P[i], P[i + 2]);
    if (r < bead) bead = r; if (r > outer) outer = r;
    halfWidth = Math.max(halfWidth, Math.abs(P[i + 1]));
  }
  rubber.def = wheelDef(P, bead, outer, halfWidth);
  return { rubber, rim, bead, outer, halfWidth };
}

/**
 * aDef for the squash shader, per vertex: x = the outer radius of the tyre at this vertex's place across the width
 * (its "column"), y = how much it bulges sideways under load (signed by side, most at mid-sidewall, none at the bead
 * or on the tread). wheel/deform.js explains both.
 */
export function wheelDef(P, bead, outer, halfWidth, bins = 24) {
  const n = P.length / 3, top = new Float32Array(bins).fill(bead);
  const binOf = (a) => Math.min(bins - 1, Math.max(0, Math.floor(((a / (halfWidth || 1)) * 0.5 + 0.5) * bins)));
  for (let i = 0; i < P.length; i += 3) {
    const b = binOf(P[i + 1]), r = Math.hypot(P[i], P[i + 2]);
    if (r > top[b]) top[b] = r;
  }
  const def = new Float32Array(n * 2), span = Math.max(1e-4, outer - bead);
  for (let v = 0; v < n; v++) {
    const a = P[v * 3 + 1], r = Math.hypot(P[v * 3], P[v * 3 + 2]), b = binOf(a);
    def[v * 2] = Math.max(top[b], top[Math.max(0, b - 1)], top[Math.min(bins - 1, b + 1)], r);
    const t = Math.min(1, Math.max(0, (r - bead) / span));
    def[v * 2 + 1] = (halfWidth > 0 ? a / halfWidth : 0) * Math.sin(Math.PI * t);
  }
  return def;
}

// ------------------------------------------------------------------ a lighter copy, for far away
/**
 * The parts with fewer triangles (vertex clustering): each part's corners are snapped together in cubes of `cell`
 * metres, triangles that collapse are dropped. Parts are done one by one, so colours never bleed. Normals are the
 * faces' own (the instanced props are drawn flat-shaded anyway).
 */
export function clusterParts(parts, cell) {
  const out = [];
  for (const p of parts) {
    const map = new Map(), sums = [];
    const key = (i) => `${Math.floor(p.pos[i * 3] / cell)},${Math.floor(p.pos[i * 3 + 1] / cell)},${Math.floor(p.pos[i * 3 + 2] / cell)}`;
    const vid = new Int32Array(p.pos.length / 3).fill(-1);
    const cl = (i) => {
      if (vid[i] >= 0) return vid[i];
      const k = key(i);
      let c = map.get(k);
      if (c === undefined) { c = sums.length; map.set(k, c); sums.push([0, 0, 0, 0]); }
      const s = sums[c]; s[0] += p.pos[i * 3]; s[1] += p.pos[i * 3 + 1]; s[2] += p.pos[i * 3 + 2]; s[3]++;
      return (vid[i] = c);
    };
    const tris = [], seen = new Set();
    for (let t = 0; t < p.idx.length; t += 3) {
      const a = cl(p.idx[t]), b = cl(p.idx[t + 1]), c = cl(p.idx[t + 2]);
      if (a === b || b === c || a === c) continue;
      const k = [a, b, c].sort((x, y) => x - y).join(',');
      if (seen.has(k)) continue;
      seen.add(k); tris.push(a, b, c);
    }
    if (!tris.length) continue;
    const pos = new Float32Array(tris.length * 3), nrm = new Float32Array(tris.length * 3), idx = new Uint32Array(tris.length);
    for (let t = 0; t < tris.length; t += 3) {
      const v = [0, 1, 2].map((j) => { const s = sums[tris[t + j]]; return [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
      const ux = v[1][0] - v[0][0], uy = v[1][1] - v[0][1], uz = v[1][2] - v[0][2], wx = v[2][0] - v[0][0], wy = v[2][1] - v[0][1], wz = v[2][2] - v[0][2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (let j = 0; j < 3; j++) { pos.set(v[j], (t + j) * 3); nrm.set([nx, ny, nz], (t + j) * 3); idx[t + j] = t + j; }
    }
    out.push({ ...p, pos, nrm, idx });
  }
  return out;
}

/** clusterParts with the cell size found (halving the gap 12 times) to give at most `tris` triangles. */
export function lighterParts(parts, tris) {
  let total = 0; for (const p of parts) total += p.idx.length / 3;
  if (total <= tris) return parts;
  const b = partsBox(parts), size = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
  let lo = size / 400, hi = size / 3, best = clusterParts(parts, hi);
  for (let k = 0; k < 12; k++) {
    const mid = Math.sqrt(lo * hi), q = clusterParts(parts, mid);
    let n = 0; for (const p of q) n += p.idx.length / 3;
    if (n <= tris) { best = q; hi = mid; } else lo = mid;
  }
  return best;
}
