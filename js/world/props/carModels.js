// Road cars and utes, near and far (docs/research/graphics-fidelity.md, M1). traffic.js keeps its own model as the middle
// level; this adds a close one (a bevelled body with wheel arches, glass you can see the seats through, lamps that glow,
// spoked wheels, door lines, mirrors) and a far one (two boxes). Every level faces +X with the ground at y = 0, as the
// middle one does, so a car can change level without moving.
//
//   nearCarGeo(paint), nearUteGeo(paint)   one geometry in four groups: details, paint, glass, lamps (carMaterials())
//   farGeo(kind, paint)                     about a dozen triangles, the details material only
//   carMaterials()                          [details, paint, glass, lamps]: paint and glass reflect the sky (render/envMap.js)
//   crumple(geo, lx, ly, lz, r, depth)      a copy of geo pushed in around a point (in the car's own frame): a crash
import { THREE, GeoBuilder, materials, mat } from './util.js';
import { shine } from '../../render/envMap.js';
import { modelGeometry } from './modelGeo.js';
import { hexLinear } from '../../render/modelKit.js';

// The ute from assets/models/farm_ute.glb when it has loaded (render/models.js): its nose (+Z in the model) to the
// front (+X), fitted to the traffic ute's collider (traffic.js KINDS.ute: 5.2 by 1.7 by 1.9 m, wheels on y = 0); its
// teal paint the ute's own paint. near: in the four groups carMaterials() draws (details, paint, glass, lamps), so its
// paint and glass shine and its lamps glow like the built-in close model's. null when not loaded.
export const UTE_BOX = Object.freeze({ min: [-2.6, 0, -0.95], max: [2.6, 1.7, 0.95] });
const UTE_SLOT = { ute_teal: 1, glass_dark: 2, headlight_warm: 3, taillight_red: 3 };
// the traffic's middle distance (45-260 m, several on the road at once): a lighter copy (review 1.32)
export const UTE_MID_TRIS = 900;
export function modelUte(paint, near) {
  const lin = hexLinear(paint);
  return modelGeometry('farm_ute', UTE_BOX, { turn: 1, lighter: near ? 0 : UTE_MID_TRIS }, (p) => (p.name === 'ute_teal' ? lin : null), near ? (p) => UTE_SLOT[p.name] ?? 0 : null);
}

const DARK = 0x1c1c1e, CHROME = 0xb8bcc0, HEAD = 0xfff6dc, TAIL = 0xd81c14, PLATE = 0xf2f2ea, TRIM = 0x2a2a2e;
const INSIDE = 0x34343a, SEAT = 0x4a4440, GLASS = 0x8a9aa4;
export const NEAR_M = 45, FAR_M = 260;              // the near model within this many metres of the eye; the far beyond

let _mats = null;
export function carMaterials() {
  if (_mats) return _mats;
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.3, metalness: 0.0 });
  const glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0.7, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
  const lamps = new THREE.MeshBasicMaterial({ vertexColors: true });
  shine(paint); shine(glass);
  _mats = [materials().lambert, paint, glass, lamps];
  return _mats;
}

/** Four builders, one per material; build() puts them in one geometry with a group each. */
class Parts {
  constructor() { this.b = [new GeoBuilder(), new GeoBuilder(), new GeoBuilder(), new GeoBuilder()]; }
  add(slot, geo, m, color) { this.b[slot].add(geo, m, color); geo.dispose(); return this; }
  build() {
    const pos = [], col = [];
    const g = new THREE.BufferGeometry();
    let start = 0;
    for (let k = 0; k < 4; k++) {
      const B = this.b[k];
      for (let i = 0; i < B.pos.length; i++) pos.push(B.pos[i]);
      for (let i = 0; i < B.col.length; i++) col.push(B.col[i]);
      const n = B.pos.length / 3;
      g.addGroup(start, n, k);
      start += n;
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}
const D = 0, P = 1, G = 2, L = 3;

/** A side profile shape (XY, anticlockwise) extruded w across with rounded edges, centred on z. */
function body(parts, slot, shape, w, color, bevel = 0.05) {
  const e = new THREE.ExtrudeGeometry(shape, { depth: w - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, curveSegments: 6 });
  parts.add(slot, e, mat(0, 0, -(w - 2 * bevel) / 2), color);
}
function poly(pts) { return new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))); }
/** A thin flat piece along the line (x0, y0) -> (x1, y1), w across, t thick, centred on z. */
function strip(parts, slot, x0, y0, x1, y1, w, color, t = 0.02, z = 0) {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy);
  parts.add(slot, new THREE.BoxGeometry(l, t, w), mat((x0 + x1) / 2, (y0 + y1) / 2, z, 0, 0, Math.atan2(dy, dx)), color);
}
/** A flat outline (XY) t thick standing at z. */
function plate(parts, slot, pts, t, z, color) {
  parts.add(slot, new THREE.ExtrudeGeometry(poly(pts), { depth: t, bevelEnabled: false }), mat(0, 0, z - t / 2), color);
}
/** A wheel: tyre with a rounded shoulder, a recessed rim with five spokes, the hub. */
function wheel(parts, x, z, r, w) {
  const side = z > 0 ? 1 : -1;
  parts.add(D, new THREE.CylinderGeometry(r, r, w * 0.8, 20), mat(x, r, z, Math.PI / 2), DARK);
  parts.add(D, new THREE.CylinderGeometry(r * 0.93, r * 0.93, w, 20), mat(x, r, z, Math.PI / 2), DARK);
  parts.add(D, new THREE.CylinderGeometry(r * 0.64, r * 0.64, 0.02, 16), mat(x, r, z + side * (w / 2 - 0.015), Math.PI / 2), 0x8a9096);
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI * 2;
    parts.add(D, new THREE.BoxGeometry(r * 0.56, 0.05, 0.03), mat(x + Math.cos(a) * r * 0.3, r + Math.sin(a) * r * 0.3, z + side * (w / 2 - 0.0), 0, 0, a), CHROME);
  }
  parts.add(D, new THREE.CylinderGeometry(r * 0.14, r * 0.14, 0.05, 8), mat(x, r, z + side * (w / 2 + 0.005), Math.PI / 2), 0x5a5e62);
}
/** Head and tail lamps set in dark housings, plates, bumpers and a grille with slats. */
function ends(parts, f, b, y, hw, lampY) {
  for (const z of [hw - 0.24, -(hw - 0.24)]) {
    parts.add(D, new THREE.BoxGeometry(0.06, 0.18, 0.36), mat(f - 0.01, lampY, z), TRIM);
    parts.add(L, new THREE.BoxGeometry(0.04, 0.12, 0.28), mat(f + 0.015, lampY, z), HEAD);
    parts.add(D, new THREE.BoxGeometry(0.06, 0.2, 0.32), mat(b + 0.01, lampY + 0.06, z), TRIM);
    parts.add(L, new THREE.BoxGeometry(0.04, 0.15, 0.26), mat(b - 0.015, lampY + 0.06, z), TAIL);
  }
  parts.add(D, new THREE.BoxGeometry(0.16, 0.16, hw * 2 + 0.06), mat(f + 0.02, y - 0.17, 0), TRIM);     // bumpers
  parts.add(D, new THREE.BoxGeometry(0.16, 0.16, hw * 2 + 0.06), mat(b - 0.02, y - 0.17, 0), TRIM);
  parts.add(D, new THREE.BoxGeometry(0.03, 0.12, 0.44), mat(f + 0.11, y - 0.16, 0), PLATE);              // plates
  parts.add(D, new THREE.BoxGeometry(0.03, 0.12, 0.44), mat(b - 0.11, y - 0.02, 0), PLATE);
  parts.add(D, new THREE.BoxGeometry(0.04, 0.16, 0.74), mat(f + 0.005, y + 0.03, 0), TRIM);              // grille
  for (let k = 0; k < 3; k++) parts.add(D, new THREE.BoxGeometry(0.02, 0.015, 0.7), mat(f + 0.03, y - 0.03 + k * 0.05, 0), CHROME);
}
/** Seats, dash and a steering wheel (on the right: the driver sits on the right in New Zealand). */
function cabin(parts, x0, x1, floorY, seatX, rearX, hw, dashX, dashY) {
  parts.add(D, new THREE.BoxGeometry(x0 - x1, 0.06, hw * 2 - 0.1), mat((x0 + x1) / 2, floorY, 0), INSIDE);
  parts.add(D, new THREE.BoxGeometry(0.34, 0.16, hw * 2 - 0.12), mat(dashX, dashY, 0), INSIDE);
  for (const z of [0.4, -0.4]) {
    parts.add(D, new THREE.BoxGeometry(0.5, 0.14, 0.5), mat(seatX, floorY + 0.24, z), SEAT);
    parts.add(D, new THREE.BoxGeometry(0.12, 0.58, 0.48), mat(seatX - 0.26, floorY + 0.56, z, 0, 0, 0.18), SEAT);
  }
  if (rearX != null) {
    parts.add(D, new THREE.BoxGeometry(0.5, 0.14, hw * 2 - 0.3), mat(rearX, floorY + 0.24, 0), SEAT);
    parts.add(D, new THREE.BoxGeometry(0.12, 0.55, hw * 2 - 0.3), mat(rearX - 0.26, floorY + 0.54, 0, 0, 0, 0.15), SEAT);
  }
  parts.add(D, new THREE.TorusGeometry(0.17, 0.025, 4, 12), mat(dashX - 0.2, dashY + 0.1, 0.4, 0, Math.PI / 2, -0.45), TRIM);
}

/** The hatchback, close up: about 3,000 triangles. */
export function nearCarGeo(paint) {
  const p = new Parts();
  const W = 1.72, hw = W / 2;
  // the lower body: nose, bonnet, the doors' top line, tailgate; arches cut over the wheels
  const s = new THREE.Shape();
  s.moveTo(-1.98, 0.3);
  s.lineTo(-1.32 - 0.47, 0.3); s.absarc(-1.32, 0.3, 0.47, Math.PI, 0, true);
  s.lineTo(1.32 - 0.47, 0.3); s.absarc(1.32, 0.3, 0.47, Math.PI, 0, true);
  s.lineTo(1.96, 0.3);
  s.quadraticCurveTo(2.06, 0.3, 2.06, 0.45);
  s.lineTo(2.06, 0.64);
  s.quadraticCurveTo(2.05, 0.83, 1.88, 0.86);
  s.quadraticCurveTo(1.5, 0.94, 1.12, 0.96);
  s.lineTo(-1.7, 1.0);
  s.quadraticCurveTo(-2.0, 1.0, -2.05, 0.86);
  s.lineTo(-2.06, 0.45);
  s.quadraticCurveTo(-2.06, 0.3, -1.98, 0.3);
  body(p, P, s, W, paint);
  // roof, pillars, and the panels behind the back doors
  body(p, P, poly([[0.56, 1.39], [0.44, 1.45], [-0.95, 1.48], [-1.06, 1.42]]), W - 0.2, paint, 0.03);
  for (const z of [hw - 0.09, -(hw - 0.09)]) {
    strip(p, P, 1.12, 0.98, 0.5, 1.42, 0.07, paint, 0.07, z);
    p.add(P, new THREE.BoxGeometry(0.1, 0.46, 0.06), mat(-0.24, 1.22, z), paint);
    plate(p, P, [[-1.4, 1.0], [-0.98, 1.43], [-1.06, 1.46], [-1.86, 1.06], [-1.86, 1.0]], 0.06, z, paint);
  }
  // glass: windscreen, back window, the side windows
  strip(p, G, 1.13, 0.98, 0.52, 1.41, W - 0.3, GLASS, 0.015);
  strip(p, G, -1.02, 1.45, -1.88, 1.07, W - 0.34, GLASS, 0.015);
  for (const z of [hw - 0.1, -(hw - 0.1)]) plate(p, G, [[1.08, 1.0], [0.52, 1.39], [-0.96, 1.42], [-1.38, 1.0]], 0.01, z, GLASS);
  // inside, seen through the glass
  cabin(p, 1.0, -1.7, 0.52, 0.05, -1.05, hw, 0.92, 0.92);
  // lamps, bumpers, grille, plates; mirrors; door lines and handles; sills
  ends(p, 2.1, -2.1, 0.62, hw, 0.72);
  for (const z of [hw + 0.08, -(hw + 0.08)]) {
    p.add(P, new THREE.BoxGeometry(0.16, 0.1, 0.12), mat(0.98, 1.06, z), paint);
    p.add(D, new THREE.BoxGeometry(0.03, 0.08, 0.06), mat(1.04, 1.04, z - Math.sign(z) * 0.06), TRIM);
    const zs = z - Math.sign(z) * 0.03;
    for (const x of [0.9, -0.24, -1.38]) p.add(D, new THREE.BoxGeometry(0.012, 0.56, 0.012), mat(x, 0.7, zs), TRIM);
    for (const x of [0.6, -0.55]) p.add(D, new THREE.BoxGeometry(0.2, 0.035, 0.03), mat(x, 0.9, zs), CHROME);
  }
  p.add(D, new THREE.BoxGeometry(2.6, 0.1, W + 0.04), mat(0, 0.33, 0), TRIM);
  for (const x of [1.32, -1.32]) for (const z of [0.78, -0.78]) wheel(p, x, z, 0.34, 0.24);
  return p.build();
}

/** The ute, close up: cab, tray with its load, bull bar. */
export function nearUteGeo(paint) {
  const m = modelUte(paint, true);
  if (m) return m;
  const p = new Parts();
  const W = 1.86, hw = W / 2;
  const s = new THREE.Shape();
  s.moveTo(-0.08, 0.42);
  s.lineTo(1.7 - 0.52, 0.42); s.absarc(1.7, 0.42, 0.52, Math.PI, 0, true);
  s.lineTo(2.44, 0.42);
  s.quadraticCurveTo(2.52, 0.42, 2.52, 0.55);
  s.lineTo(2.52, 0.92);
  s.quadraticCurveTo(2.5, 1.06, 2.34, 1.08);
  s.lineTo(1.75, 1.14);
  s.lineTo(-0.08, 1.18);
  s.lineTo(-0.08, 0.42);
  body(p, P, s, W, paint, 0.05);
  body(p, P, poly([[1.28, 1.82], [1.2, 1.88], [0.06, 1.9], [0.0, 1.84]]), W - 0.16, paint, 0.03);
  for (const z of [hw - 0.08, -(hw - 0.08)]) {
    strip(p, P, 1.75, 1.15, 1.25, 1.86, 0.08, paint, 0.08, z);
    p.add(P, new THREE.BoxGeometry(0.12, 0.72, 0.06), mat(0.02, 1.52, z), paint);
    plate(p, G, [[1.68, 1.2], [1.24, 1.82], [0.12, 1.84], [0.12, 1.2]], 0.01, z - Math.sign(z) * 0.01, GLASS);
  }
  strip(p, G, 1.76, 1.16, 1.27, 1.85, W - 0.3, GLASS, 0.015);
  p.add(G, new THREE.BoxGeometry(0.02, 0.5, W - 0.4), mat(-0.06, 1.52, 0), GLASS);
  cabin(p, 1.7, 0.0, 0.62, 0.55, null, hw, 1.5, 1.1);
  // the tray: deck, drop sides with rails, headboard, tailgate; a bale and the dog
  p.add(D, new THREE.BoxGeometry(2.5, 0.14, 1.9), mat(-1.4, 0.98, 0), 0x6a6a6e);
  for (const z of [0.92, -0.92]) {
    p.add(D, new THREE.BoxGeometry(2.5, 0.4, 0.05), mat(-1.4, 1.25, z), 0x8a8a8e);
    p.add(D, new THREE.BoxGeometry(2.5, 0.05, 0.08), mat(-1.4, 1.47, z), CHROME);
    for (let k = 0; k < 4; k++) p.add(D, new THREE.BoxGeometry(0.03, 0.4, 0.06), mat(-0.3 - k * 0.72, 1.25, z), 0x6a6a6e);
  }
  p.add(D, new THREE.BoxGeometry(0.05, 0.4, 1.9), mat(-2.63, 1.25, 0), 0x8a8a8e);
  p.add(D, new THREE.BoxGeometry(0.06, 0.95, 1.9), mat(-0.14, 1.5, 0), TRIM);
  for (let k = 0; k < 5; k++) p.add(D, new THREE.BoxGeometry(0.03, 0.9, 0.03), mat(-0.19, 1.5, -0.8 + k * 0.4), CHROME);
  p.add(D, new THREE.BoxGeometry(2.6, 0.32, 1.6), mat(-1.4, 0.72, 0), TRIM);
  p.add(D, new THREE.BoxGeometry(0.9, 0.6, 0.6), mat(-1.6, 1.36, 0.3), 0xc8a060);
  p.add(D, new THREE.BoxGeometry(0.62, 0.3, 0.24), mat(-0.8, 1.21, -0.45), 0x1c1a19);
  p.add(D, new THREE.BoxGeometry(0.22, 0.22, 0.2), mat(-0.44, 1.35, -0.45), 0x1c1a19);
  // arches behind (the tray's mudguards), lamps, bull bar, mirrors
  for (const z of [0.9, -0.9]) p.add(D, new THREE.CylinderGeometry(0.5, 0.5, 0.2, 10, 1, true, 0, Math.PI), mat(-1.6, 0.42, z, Math.PI / 2, 0, Math.PI / 2), TRIM);
  ends(p, 2.56, -2.68, 0.8, hw, 0.9);
  for (const y of [0.7, 1.05]) p.add(D, new THREE.CylinderGeometry(0.035, 0.035, W, 6), mat(2.66, y, 0, Math.PI / 2), 0x3a3a3e);
  for (const z of [0.5, -0.5]) p.add(D, new THREE.CylinderGeometry(0.035, 0.035, 0.5, 6), mat(2.66, 0.88, z), 0x3a3a3e);
  for (const z of [hw + 0.1, -(hw + 0.1)]) p.add(P, new THREE.BoxGeometry(0.16, 0.14, 0.12), mat(1.62, 1.3, z), paint);
  for (const x of [1.7, -1.6]) for (const z of [0.86, -0.86]) wheel(p, x, z, 0.42, 0.3);
  return p.build();
}

/** Far away: a box of paint with a dark cabin on it. */
export function farGeo(kind, paint) {
  const g = new GeoBuilder();
  if (kind === 'ute') {
    g.add(new THREE.BoxGeometry(5.2, 0.7, 1.86), mat(-0.08, 0.8, 0), paint);
    g.add(new THREE.BoxGeometry(1.6, 0.7, 1.7), mat(0.85, 1.5, 0), 0x2a3038);
  } else {
    g.add(new THREE.BoxGeometry(4.16, 0.66, 1.72), mat(0, 0.64, 0), paint);
    g.add(new THREE.BoxGeometry(2.2, 0.48, 1.6), mat(-0.25, 1.2, 0), 0x2a3038);
  }
  return g.build();
}

/**
 * A copy of geo crushed in around the point (lx, ly, lz) of the car's own frame: every corner within r is pushed
 * toward the car's middle by up to `depth` (most at the point), and the roof sags a little. Made once per crash.
 */
export function crumple(geo, lx, ly, lz, r = 1.4, depth = 0.45, seed = 1) {
  const g = geo.clone();
  const p = g.attributes.position;
  let s = seed >>> 0 || 1;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  // (bumps per patch, so the crush is uneven: the same for every corner of one patch)
  const wob = [rnd(), rnd(), rnd(), rnd()];
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = Math.hypot(x - lx, y - ly, z - lz);
    if (d < r) {
      const k = (1 - d / r) ** 2 * depth * (0.75 + 0.5 * wob[(Math.floor(x * 3) + Math.floor(z * 3) & 3)]);
      const dx = -lx, dy = 0.9 - ly, dz = -lz, l = Math.hypot(dx, dy, dz) || 1;
      x += dx / l * k; y += dy / l * k; z += dz / l * k;
    }
    if (y > 1.25) y -= 0.12 * (y - 1.25) / 0.25;               // (the roof comes down a bit)
    p.setXYZ(i, x, y, z);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
