// Stuff: everything on the hill that is not a fence, a tree, an animal or a building. Each kind is one entry in
// stuffData.js (its shape, how heavy it is, and what happens when a tyre gets to it); this file is the machinery.
//
// What a thing can do (an entry mixes these):
//   knock    finite mass: it is shoved along the ground or sent flying and tumbling, and lies where it lands
//   smash    it breaks into bits once it has taken smash.J of push (0 = at a touch); the tyre goes straight through
//   squash   it folds flat (tents, gazebos, sandcastles)
//   bounce   landing on it throws the tyre back up (trampoline, bouncy castle, mattress)
//   bend     a pole that whips over and springs back
//   spin     it whirls round (rotary washing line)
//   boom     it explodes: throws the tyre, lights what is near
//   rocket   it shoots off under its own steam, then goes bang (gas bottle)
//   fire     it is alight: a tyre that goes through it catches
//   flam     it burns if a burning tyre touches it, and is left a charred heap
//   zone     no body at all, something happens when the tyre is on it (cow pat, mud, geyser, speed camera)
//   topple   too heavy to shift, but hit hard enough it goes over like a tree, flattening what is under it
//   jack     an articulated truck: it swings round its hitch (the two halves of a rig are one group)
//
//   stuff.add(typeId, x, z, yaw, { y, tint, group, to, sx }) -> object   (sx: a box stretched along its length, walls)      stuff.build()      stuff.update(dt, tyre)
//   stuff.reset()      stuff.count(typeId?)      stuff.types (ids in use)
//
// Events (through props, each carrying the award to score): 'stuff' { what: 'knock' | 'smash' | 'squash' | 'bounce' |
// 'bend' | 'spin' | 'boom' | 'rocket' | 'zone', kind: typeId, snd, ... }. Effects for the tyre itself ride on the same event:
// vy (throw it up), douse (put it out), slow, push and cap (a speed pad: m/s added along the way it goes, never past
// cap), boom (radius) and toast (what a big blast says).
import { footprint, place } from './footing.js';
import { boxDistance } from '../terrain/bench.js';
import { THREE, GeoBuilder, materials, mat, clamp, rampKeepOut } from './util.js';
import { STUFF } from './stuffData.js';
import { modelGeometry, geoBox } from './modelGeo.js';

// things with wheels that stand parked where the layout put them, and the little buildings and sheds among the stuff:
// each gets a level bench of its own (add below), and stands on it, never tipped (props/footing.js)
const PARKED = new Set(['caravan', 'vintageTractor', 'iceCreamVan', 'carWreck', 'keiTruck', 'tankerCab', 'tankerTrailer', 'snowmobile']);
const SHEDS = new Set(['gardenShed', 'glasshouse', 'chickenCoop', 'kennel', 'servoShop', 'konbini', 'container', 'tollBooth', 'vinylHouse',
  'portaloo', 'longDrop', 'lifeguardTower', 'marquee', 'viewTower', 'yatai', 'foodStall', 'bouncyCastle']);
/**
 * The kinds that always stand on a level bench of their own (a parked vehicle, a shed), and so never show their base:
 * stuffGeo leaves it out. Not one that is also dealt out loose each roll, which stands on the slope (flora-visuals.test
 * checks that none of these is in a roam kit).
 */
export const LEVELLED = new Set([...PARKED, ...SHEDS].filter((t) => t !== 'carWreck' && t !== 'keiTruck'));
// (stood in the road on purpose: their benches level the road under them)
const ROADSIDE = new Set(['tollBooth']);
// (the ways a parked thing is nudged off a road: along its sides, then corner-wise)
const NUDGE = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];

const G = 9.81;
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _ax = new THREE.Vector3(), _s = new THREE.Vector3();
const NEAR_CELL = 16, cellKey = (i, j) => (i + 4096) * 8192 + (j + 4096), byId = (a, b) => a.id - b.id;
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();
const SOFT = { mu: 0.8, restitution: 0.05, stiffness: 3.0e4, damping: 5.0e3 };
const HARD = { mu: 0.5, restitution: 0.3, stiffness: 4.0e5, damping: 4.0e3 };
const LIGHT = { mu: 0.4, restitution: 0.3, stiffness: 8.0e4, damping: 1.5e3 };

function stuffOnContact(info) { this._sys._contact(this, info); }
// (physics/tyreBody.js: a fast tyre has pushed on it as much as it gives: TUNING.give)
function stuffOnGive(c, nx, nz, v) { return c._sys._give(c._o, nx, nz, v); }
// (a bowled thing's push, read once by the tyre that gave it: one shared object, no allocation)
const GIVE_PUSH = { J: 0, nx: 0, ny: 0, nz: 0 };

export const SHAPES = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  cyl: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 7, 1, false),
  cyl5: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 5, 1, false),     // (a small round thing that is one of many: sandcastle turrets)
  tube: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 7, 1, true),
  cone: () => new THREE.ConeGeometry(0.5, 1, 7, 1, false),
  hat: () => new THREE.ConeGeometry(0.5, 1, 7, 1, true),
  pyr: () => new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1, true).rotateY(Math.PI / 4),
  ico: () => new THREE.IcosahedronGeometry(0.5, 0),
  oct: () => new THREE.OctahedronGeometry(0.5, 0),
  disc: () => new THREE.CircleGeometry(0.5, 8).rotateX(-Math.PI / 2),
  // a cylinder lying on its side along z (wheels, drums on their side)
  wheel: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1, false).rotateX(Math.PI / 2),
  // (Clean-Slate M3) bevelled extrusions for cars, one unit box like 'box' (x across, y up, z along the length):
  // the lower body with a sloped nose and tail, and the glasshouse on top of it
  // (Phase 5: one bevel segment, like the shapes below: 44 and 28 triangles, were 68 and 44)
  carBody: () => bevelled([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.05], [0.42, 0.5], [-0.44, 0.5], [-0.5, 0.1]], 1),
  carCabin: () => bevelled([[-0.5, -0.5], [0.5, -0.5], [0.24, 0.5], [-0.36, 0.5]], 1),
  // (Phase 5) lean bevelled shapes, each one unit box like 'box' (x across, y up, z along the length), for the bodies
  // of things that read as soft-cornered: a plain box stays for slats, legs, panes, stripes and flags.
  //   rbox     every edge chamfered (44 triangles), chamfer 0.1 of each side: kennels, coops, tractors, pumps
  //   rboxs    the same with a fine chamfer (0.035): big crisp things (containers, shops, vending machines)
  //   rbar     the four long edges (along z) chamfered, square ends (28): mattresses, cushions; stood on end (rx
  //            a quarter turn), the upright edges of a bin, a chilly bin, a TV, a portaloo
  rbox: () => chamferBox(0.1),
  rboxs: () => chamferBox(0.035),
  rbar: () => chamferBar(0.16),
  //   rtop     only the two top long edges chamfered (20): a bale sitting on its flat bottom
  //   sleeve   a box open at both ends (along z), four sides (8): a band round something, its ends inside it
  rtop: () => chamferBar(0.2, true),
  sleeve: () => sleeve(),
  //   vanBody      a van's body from the side: sloped windscreen and bonnet at +z, rounded roof (44)
  //   caravanBody  a caravan: rounded roof corners, the nose tucked in at the foot (52)
  //   boatHull     a hull from above: a pointed bow at +z, a square transom, the bottom drawn in to a V keel (52)
  //   trough       an open-topped tub (a bathtub, a barrow tray): sides drawn in toward the bottom, a rim, a well (28)
  //   archBox      a box with an arched top across x, along z (a letterbox, a hood, a hoop house) (52)
  vanBody: () => bevelled([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.02], [0.3, 0.5], [-0.46, 0.5], [-0.5, 0.42]], 1),
  caravanBody: () => bevelled([[-0.5, -0.5], [0.44, -0.5], [0.5, -0.3], [0.5, 0.3], [0.38, 0.5], [-0.4, 0.5], [-0.5, 0.34]], 1),
  boatHull: () => hull(),
  trough: () => tub(),
  archBox: () => across(bevelled([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.12], [0.36, 0.4], [0, 0.5], [-0.36, 0.4], [-0.5, 0.12]], 1)),
};
/**
 * A side profile (x along the length, y up, both -0.5..0.5) extruded across with rounded edges, fitted to a unit box.
 * segs: bevel segments (0: square edges).
 */
function bevelled(pts, segs = 2) {
  const e = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))),
    { depth: 0.84, bevelEnabled: segs > 0, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: Math.max(1, segs), curveSegments: 1 });
  e.translate(0, 0, -0.42);
  e.rotateY(-Math.PI / 2);                          // (the profile's length onto z, its depth across x)
  return unitBox(e);
}
/** Fit a geometry to the unit box round the origin. */
function unitBox(e) {
  e.computeBoundingBox();
  const b = e.boundingBox;
  e.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
  e.scale(1 / (b.max.x - b.min.x), 1 / (b.max.y - b.min.y), 1 / (b.max.z - b.min.z));
  return e;
}
/** A profile drawn along z turned to lie across x (its extrusion then runs along z). */
function across(e) { e.rotateY(Math.PI / 2); return unitBox(e); }
/** A hull from above, pointed at +z, extruded up y; the lower half drawn in toward the keel. */
function hull() {
  const e = bevelled([[-0.5, -0.5], [0.12, -0.5], [0.36, -0.36], [0.5, 0], [0.36, 0.36], [0.12, 0.5], [-0.5, 0.5]], 1);
  e.rotateZ(Math.PI / 2);                           // (the profile's width onto x, its extrusion up y)
  const p = e.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < 0) p.setX(i, p.getX(i) * (1 + y * 0.7));          // (a V toward the keel: 65 % as wide at the bottom)
  }
  return unitBox(e);
}
/** A unit box with every edge cut by c (of a side): 6 faces, 12 edge bevels, 8 corner triangles (44). */
function chamferBox(c) {
  const h = 0.5, k = 0.5 - c, pos = [];
  const corner = (sx, sy, sz) => ({ x: [sx * h, sy * k, sz * k], y: [sx * k, sy * h, sz * k], z: [sx * k, sy * k, sz * h] });
  const C = {};
  for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) C[`${sx}${sy}${sz}`] = corner(sx, sy, sz);
  const at = (sx, sy, sz, ax) => C[`${sx}${sy}${sz}`][ax];
  const tri = (a, b, c2) => {
    // (wound to face out: the normal and the centre's direction agree)
    const n = [(b[1] - a[1]) * (c2[2] - a[2]) - (b[2] - a[2]) * (c2[1] - a[1]), (b[2] - a[2]) * (c2[0] - a[0]) - (b[0] - a[0]) * (c2[2] - a[2]), (b[0] - a[0]) * (c2[1] - a[1]) - (b[1] - a[1]) * (c2[0] - a[0])];
    const m = [a[0] + b[0] + c2[0], a[1] + b[1] + c2[1], a[2] + b[2] + c2[2]];
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) pos.push(...a, ...c2, ...b); else pos.push(...a, ...b, ...c2);
  };
  const quad = (a, b, c2, d) => { tri(a, b, c2); tri(a, c2, d); };
  const S = [1, -1];
  // faces: the four corners' points on that face, in order round it
  for (const s of S) {
    quad(at(s, 1, 1, 'x'), at(s, -1, 1, 'x'), at(s, -1, -1, 'x'), at(s, 1, -1, 'x'));
    quad(at(1, s, 1, 'y'), at(-1, s, 1, 'y'), at(-1, s, -1, 'y'), at(1, s, -1, 'y'));
    quad(at(1, 1, s, 'z'), at(-1, 1, s, 'z'), at(-1, -1, s, 'z'), at(1, -1, s, 'z'));
  }
  // edge bevels: between two faces, along the third axis
  for (const a of S) for (const b of S) {
    quad(at(a, b, 1, 'x'), at(a, b, 1, 'y'), at(a, b, -1, 'y'), at(a, b, -1, 'x'));    // x-y edges, along z
    quad(at(a, 1, b, 'x'), at(a, 1, b, 'z'), at(a, -1, b, 'z'), at(a, -1, b, 'x'));    // x-z edges, along y
    quad(at(1, a, b, 'y'), at(1, a, b, 'z'), at(-1, a, b, 'z'), at(-1, a, b, 'y'));    // y-z edges, along x
  }
  for (const sx of S) for (const sy of S) for (const sz of S) tri(at(sx, sy, sz, 'x'), at(sx, sy, sz, 'y'), at(sx, sy, sz, 'z'));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
/**
 * An open-topped tub in a unit box: the outside drawn in toward the bottom, a flat rim, and a well inside down to a
 * floor; closed all round (28). (A U extruded along z would leave the ends open: a bathtub with no ends.)
 */
function tub() {
  const h = 0.5, pos = [];
  const ring = (x, y, z) => [[x, y, z], [x, y, -z], [-x, y, -z], [-x, y, z]];
  const top = ring(h, h, h), bot = ring(0.4, -h, 0.44), rim = ring(0.4, h, 0.43), floor = ring(0.32, -0.3, 0.36);
  // (a quad a-b-c-d, wound so that it faces where its right-hand normal points)
  const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(top[i], bot[i], bot[j], top[j]);         // outside
    quad(rim[i], top[i], top[j], rim[j]);         // the rim
    quad(floor[i], rim[i], rim[j], floor[j]);     // the well, facing in
  }
  quad(bot[0], bot[3], bot[2], bot[1]);           // the bottom, facing down
  quad(floor[0], floor[1], floor[2], floor[3]);   // the floor, facing up
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
/** A unit box with no ends (along z): four sides, eight triangles. */
function sleeve() {
  const h = 0.5, pos = [], R = [[h, -h], [h, h], [-h, h], [-h, -h]];
  for (let i = 0; i < 4; i++) { const [ax, ay] = R[i], [bx, by] = R[(i + 1) % 4]; pos.push(ax, ay, h, bx, by, -h, bx, by, h, ax, ay, h, ax, ay, -h, bx, by, -h); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
/**
 * A unit bar along z with its four long edges cut by c: an octagon in section, its ends closed (28). top: only the two
 * top edges cut, a hexagon (20).
 */
function chamferBar(c, top = false) {
  const h = 0.5, k = 0.5 - c, pos = [];
  const ring = top ? [[h, -h], [h, k], [k, h], [-k, h], [-h, k], [-h, -h]] : [[h, k], [k, h], [-k, h], [-h, k], [-h, -k], [-k, -h], [k, -h], [h, -k]];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % n];
    pos.push(ax, ay, h, bx, by, -h, bx, by, h, ax, ay, h, ax, ay, -h, bx, by, -h);
  }
  for (let i = 1; i < n - 1; i++) {
    const [ax, ay] = ring[0], [bx, by] = ring[i], [cx, cy] = ring[i + 1];
    pos.push(ax, ay, h, bx, by, h, cx, cy, h, ax, ay, -h, cx, cy, -h, bx, by, -h);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// the kinds drawn from a glTF model when it has loaded (render/models.js): as tall as the parts below, in the model's
// own proportions, feet on y = 0, the same collider (its body).
export const STUFF_MODELS = Object.freeze({ roadCone: 'road_cone' });
/** A type's mesh: its glTF model if it has one and that has loaded, otherwise built from its parts list. */
export function stuffMesh(type, T) {
  const own = stuffGeo(T, LEVELLED.has(type));
  const id = STUFF_MODELS[type];
  // (its own proportions, as tall as the built-in one)
  const g = id ? modelGeometry(id, geoBox(own), { copy: { x: 'y', z: 'y' } }) : null;
  if (!g) return own;
  own.dispose();
  return g;
}

/**
 * Build a type's mesh from its parts list: [shape, colour, x, y, z, sx, sy, sz, rx, ry, rz] (feet on y = 0).
 * Faces nobody can see are left out (Phase 5: they pay for the bevels): a face wholly inside a solid box part, or lying
 * on one of its sides facing into it; and, on a kind that always stands on a level bench (levelled, LEVELLED), a face
 * flat on the ground facing down.
 */
export function stuffGeo(T, levelled = false) {
  const g = new GeoBuilder(), solid = [], owner = [];
  for (const p of T.parts) {
    const [shape, col, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0] = p;
    const geo = SHAPES[shape](), m = mat(x, y, z, rx, ry, rz, sx, sy, sz), n0 = g.pos.length / 9;
    g.add(geo, m, col);
    geo.dispose();
    for (let t = n0; t < g.pos.length / 9; t++) owner.push(solid.length);
    // (a box is solid: what is inside it is hidden. Not a paper-thin one: a stripe on a door)
    solid.push(shape === 'box' && sx > 0.02 && sy > 0.02 && sz > 0.02 ? m.clone().invert() : null);
  }
  // (the base only of a kind that always stands on a level bench: anything else stands on the slope, and its base shows)
  hideUnseen(g, solid, owner, levelled);
  return g.build();
}

const _h = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], _hn = new THREE.Vector3(), _he = new THREE.Vector3(), _hf = new THREE.Vector3();
/** Take out of builder g the faces nobody can see (stuffGeo). solid[i]: part i's inverse matrix if it is a solid box. */
function hideUnseen(g, solid, owner, levelled) {
  const P = g.pos, keep = [], e = 1e-3, AX = ['x', 'y', 'z'];
  for (let t = 0; t < owner.length; t++) {
    const i = t * 9;
    let hid = false;
    if (levelled && P[i + 1] < 0.02 && P[i + 4] < 0.02 && P[i + 7] < 0.02) {
      // (the face's normal, from its winding, as GeoBuilder.build works it out)
      _h[0].set(P[i + 3] - P[i], P[i + 4] - P[i + 1], P[i + 5] - P[i + 2]); _h[1].set(P[i + 6] - P[i], P[i + 7] - P[i + 1], P[i + 8] - P[i + 2]);
      hid = _hn.crossVectors(_h[0], _h[1]).normalize().y < -0.5;
    }
    for (let b = 0; b < solid.length && !hid; b++) {
      const inv = solid[b];
      if (!inv || b === owner[t]) continue;
      let all = true;
      for (let k = 0; k < 3 && all; k++) { _h[k].set(P[i + k * 3], P[i + k * 3 + 1], P[i + k * 3 + 2]).applyMatrix4(inv); all = Math.abs(_h[k].x) <= 0.5 + e && Math.abs(_h[k].y) <= 0.5 + e && Math.abs(_h[k].z) <= 0.5 + e; }
      if (!all) continue;
      // on one of the box's sides: hidden only if it faces into the box (facing out, it is a sticker on the side)
      hid = true;
      _hn.crossVectors(_he.subVectors(_h[1], _h[0]), _hf.subVectors(_h[2], _h[0]));
      for (const ax of AX) for (const sg of [1, -1]) if (_h[0][ax] * sg >= 0.5 - e && _h[1][ax] * sg >= 0.5 - e && _h[2][ax] * sg >= 0.5 - e && _hn[ax] * sg >= 0) hid = false;
    }
    if (!hid) keep.push(t);
  }
  if (keep.length === owner.length) return;
  const pos = [], col = [];
  for (const t of keep) for (let k = 0; k < 9; k++) { pos.push(P[t * 9 + k]); col.push(g.col[t * 9 + k]); }
  g.pos = pos; g.col = col;
}

const NO_TYRE = { x: 0, y: 0, z: 0, r: 0.4, vx: 0, vz: 0, speed: 0, onFire: false };

/** How far from the camera (or the tyre) the stuff spread over the rest of the farm is drawn (m). */
export const FILL_REACH = 200;
/** ...and this close (m) to the tyre, when the camera is far from it (the hilltop view: small things that far off are dots). */
export const FILL_NEAR_TYRE = 120;
/** How far (m) the eye or the tyre goes before the loose stuff near them is worked out again (packAround). */
export const PACK_STEP = 8;

export class StuffSystem {
  constructor(props) {
    this.props = props;
    this.terrain = props.terrain;
    this.rng = props.rng;
    this.list = [];
    this.zones = [];
    this.roamers = [];          // the ones that are dealt out somewhere new each roll (roam.js)
    this._eye = new THREE.Vector4(NaN, NaN, NaN, NaN);   // (cull(): the camera x, z and the tyre x, z; NaN before the first)
    this.active = [];
    this.meshes = new Map();
    this._id = 1;
    // (what is near a blast: a grid of where things stand, built when first asked after each reset, and the things that
    // have moved since, by where they are now; review 1.29: each blast looped over 20,000 things twice)
    this._cells = null; this._strays = []; this._nb = [];
  }

  /** The things within r of (x, z), in the order of the list (so both phones light the same fuses in the same order). */
  _near(x, z, r) {
    const out = this._nb; out.length = 0;
    if (!this._cells) {
      const cells = this._cells = new Map();
      for (const o of this.list) {
        if (o.x0 == null) continue;
        const k = cellKey(Math.floor(o.x0 / NEAR_CELL), Math.floor(o.z0 / NEAR_CELL));
        let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(o);
      }
    }
    const i0 = Math.floor((x - r) / NEAR_CELL), i1 = Math.floor((x + r) / NEAR_CELL);
    const j0 = Math.floor((z - r) / NEAR_CELL), j1 = Math.floor((z + r) / NEAR_CELL), r2 = r * r;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const a = this._cells.get(cellKey(i, j));
      if (a) for (const o of a) if (!o.stray && (o.x - x) ** 2 + (o.z - z) ** 2 <= r2) out.push(o);
    }
    for (const o of this._strays) if ((o.x - x) ** 2 + (o.z - z) ** 2 <= r2) out.push(o);
    if (out.length > 1) out.sort(byId);
    return out;
  }

  get types() { return [...new Set(this.list.map((o) => o.type))]; }
  count(type) { return type ? this.list.filter((o) => o.type === type).length : this.list.length; }

  add(type, x, z, yaw = 0, opts = {}) {
    const T = STUFF[type];
    if (!T) throw new Error('unknown stuff: ' + type);
    const P = this.props;
    const b = T.body;
    let base = opts.y != null ? opts.y : this.terrain.heightAt(x, z);
    // a parked vehicle (not one stacked on another, nor one dealt out somewhere new each roll): a little level gravel
    // bench under it, and it stands on the highest ground of that, every wheel flush and nothing tipped (props/footing.js)
    const parked = PARKED.has(type);
    let benched = false;
    if ((parked || SHEDS.has(type)) && opts.y == null && !opts.roam && b && b[0] === 'box') {
      const sx = opts.sx > 0 ? opts.sx : 1, hx = b[1] * sx, hz = b[3];
      const c0 = Math.cos(yaw), s0 = Math.sin(yaw);
      // (a bench is not cut into a road: something set down with its bench on one is moved off it, a metre at a time
      // along its own sides, up to 8 m; a toll booth stands in the road and levels the road under it)
      const T0 = this.terrain, onRoad = ROADSIDE.has(type);
      if (!onRoad && T0.roadUnder && T0.roadUnder(x, z, hx, hz, yaw)) {
        found: for (let d = 1; d <= 8; d++) for (const [ax, az] of NUDGE) {
          const nx = x + (ax * c0 + az * s0) * d, nz = z + (-ax * s0 + az * c0) * d;
          if (!T0.roadUnder(nx, nz, hx, hz, yaw)) { x = nx; z = nz; base = T0.heightAt(x, z); break found; }
        }
      }
      // (the ground it is parked on is cleared: a tree standing on its bench is not planted)
      if (P.trees && P.trees.never) P.trees.never((t) => boxDistance(t.x - x, t.z - z, hx + 2, hz + 2, c0, s0) < 3.5 + (t.r || 0));
      if (this.terrain.gradePad) this.terrain.gradePad(x, z, hx, hz, yaw, { kind: type, onRoad });
      base = footprint(this.terrain, x, z, yaw, hx, hz).hi;
      benched = true;
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      place(P, { kind: type, cls: parked ? 'vehicle' : 'shed', x, z, yaw, hx, hz, floor: base, wheels: [[0.8, 0.72], [-0.8, 0.72], [0.8, -0.72], [-0.8, -0.72]].map(([a, d]) => {
        const lx = a * hx, lz = d * hz;
        return { x: x + lx * c + lz * sn, z: z - lx * sn + lz * c, y: base };
      }) });
    }
    const hy = !b ? 0 : b[0] === 'box' ? b[2] : b[0] === 'cyl' ? b[2] / 2 : b[1];
    this._cells = null;           // (the blast grid is built again, with this in it, at the next bang)
    const o = {
      type, T, id: this._id++, x0: x, z0: z, y0: base + hy + (T.lift || 0), yaw0: yaw, hy, base,
      x, z, y: 0, yaw, q: new THREE.Quaternion(), vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0,
      Jx: 0, Jy: 0, Jz: 0, Jacc: 0, jAge: 9, state: 'rest', on: false, gone: false, sq: 0, sqTo: 0,
      lx: 0, lz: 0, lwx: 0, lwz: 0, spin: 0, spinW: 0, evT: 0, fuse: 0, ns: false, scored: '', charred: false, rocket: 0, hitVy: 0, top: false,
      tint: opts.tint != null ? opts.tint : (T.tints ? T.tints[this.list.length % T.tints.length] : 0xffffff),
      group: opts.group || null, to: opts.to || null, supported: opts.y != null, stacked: opts.y != null, cool: 0,
      set: opts.set || null, inside: opts.inside || null, zip: opts.zip || null, fell: false, fall: null, jk: null,
      sx: b && b[0] === 'box' && opts.sx > 0 ? opts.sx : 1, benched,
    };
    if (b) {
      const m = T.soft ? SOFT : (T.mass < 40 ? LIGHT : HARD);
      const material = { ...m, ...(T.mat || {}) };
      const common = {
        mass: Number.isFinite(T.mass) ? T.mass : Infinity, material, stiffness: material.stiffness, damping: material.damping,
        kind: T.kind || type, name: T.name, broken: false, onContact: stuffOnContact, onGive: stuffOnGive, giveFrac: T.giveFrac, breakJ: T.smash ? T.smash.J : T.topple ? T.topple.J : undefined, _sys: this, _o: o, award: false,
      };
      const c0 = b[0] === 'box' ? { type: 'box', cx: x, cy: o.y0, cz: z, hx: b[1] * o.sx, hy: b[2], hz: b[3], yaw }
        : b[0] === 'cyl' ? { type: 'cylinder', x, z, y0: base + (T.lift || 0), y1: base + (T.lift || 0) + b[2], r: b[1] }
          : { type: 'sphere', cx: x, cy: o.y0, cz: z, r: b[1] };
      o.collider = P.addCollider({ ...c0, ...common }, 'slow');
    }
    if (T.zone) this.zones.push(o);
    if (T.fire && P.fire) o.src = P.fire.addSource(x, base + (T.fire[2] || 0), z, T.fire[0], T.fire[1], T.name);
    if (T.flam && P.fire) {
      o.fl = P.fire.addFlammable({ x, y: base, z, r: T.flamR || (b ? (b[0] === 'box' ? Math.max(b[1], b[3]) : b[1]) : 1), h: Math.max(0.6, hy * 2), secs: T.flam, name: T.name, onBurnt: () => this._char(o) });
    }
    if (opts.roam) { o.roam = true; o.out = false; this.roamers.push(o); }
    this._rest(o);
    this.list.push(o);
    return o;
  }

  /** Give a roaming thing a new home (x = null: put it away for this roll). It takes effect at the next reset(). */
  place(o, x, z, yaw = 0) {
    const T = o.T;
    o.moved = true;
    if (x == null) { o.out = true; return; }
    o.out = false;
    // (the hill itself, not a ramp on it: the same seed must give the same heights on both phones, and stuff that would
    // stand where a ramp is up is put away, keepOff())
    const T0 = this.terrain, base = T0.groundHeightAt ? T0.groundHeightAt(x, z) : T0.heightAt(x, z);
    o.x0 = x; o.z0 = z; o.base = base; this._cells = null; o.y0 = base + o.hy + (T.lift || 0); o.yaw0 = yaw;
    if (o.src) { o.src.x = x; o.src.y = base + (T.fire[2] || 0); o.src.z = z; }
    if (o.fl && this.props.fire) this.props.fire.move(o.fl, x, base, z);
  }

  _rest(o) {
    o.x = o.x0; o.z = o.z0; o.y = o.y0; o.yaw = o.yaw0;
    o.q.setFromAxisAngle(_up, o.yaw);
    this._sync(o);
  }

  _sync(o) {
    const c = o.collider;
    if (!c) return;
    if (c.type === 'cylinder') { const h = o.T.body[2]; c.x = o.x; c.z = o.z; c.y0 = o.y - h / 2; c.y1 = o.y + h / 2; }
    else { c.cx = o.x; c.cy = o.y; c.cz = o.z; if (c.type === 'box') c.yaw = o.yaw; }
    this.props.slowMove(c);                                                  // (every stuff collider is a 'slow' one)
  }

  /**
   * Stand everything back on the ground under it (a bench graded after it was set down, for a caravan or a shed
   * further along, may have moved the ground a little: terrain.gradePad), and whatever is stacked on it with it.
   * The things with a bench of their own already stand on it. Returns how many moved.
   */
  reseat() {
    const T = this.terrain, moved = [];
    for (const o of this.list) {
      if (o.supported || o.benched || o.roam) continue;
      const d = T.heightAt(o.x0, o.z0) - o.base;
      if (Math.abs(d) < 1e-7) continue;
      this._lift(o, d);
      moved.push([o, d]);
    }
    // (a stack goes with what it stands on)
    if (moved.length) for (const o of this.list) {
      if (!o.supported) continue;
      for (const [m, d] of moved) if ((m.x0 - o.x0) ** 2 + (m.z0 - o.z0) ** 2 < 2.25) { this._lift(o, d); break; }
    }
    return moved.length;
  }

  _lift(o, d) {
    o.base += d; o.y0 += d;
    if (o.src && Number.isFinite(o.src.y)) o.src.y += d;
    if (o.fl && Number.isFinite(o.fl.y)) o.fl.y += d;
    this._rest(o);
  }

  build() {
    // (the last bench has been graded by now: everything set down before one stands on the ground as it is)
    this.reseat();
    const M = materials();
    this.group = new THREE.Group();
    this.group.name = 'stuff';
    // one mesh per kind of thing per 384 m square of map: most of them are then off screen, or too far away to matter
    const groups = new Map(), geos = new Map();
    for (const o of this.list) {
      const k = o.roam ? o.type + '|roam' : o.type + '|' + Math.floor(o.x0 / 384) + '|' + Math.floor(o.z0 / 384);
      let a = groups.get(k); if (!a) groups.set(k, a = []);
      a.push(o);
    }
    for (const [key, arr] of groups) {
      const type = arr[0].type;
      const T = STUFF[type];
      if (!geos.has(type)) geos.set(type, stuffMesh(type, T));
      const mesh = new THREE.InstancedMesh(geos.get(type), T.double ? M.lambertDouble : M.lambert, arr.length);
      mesh.name = 'stuff_' + key;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      arr.forEach((o, i) => { o.mesh = mesh; o.inst = i; mesh.setColorAt(i, _c.setHex(o.tint)); this._write(o); });
      mesh.computeBoundingSphere();
      mesh.userData.stale = false;
      // (the roaming ones are anywhere on the map, somewhere else each roll: one mesh per kind, always drawn)
      if (arr[0].roam) { mesh.userData.roam = true; mesh.frustumCulled = false; mesh.userData.items = arr; }
      // how far away it is worth drawing: a gnome 150 m, a tent 300 m, a shipping container from across the farm
      const g = geos.get(type); if (!g.boundingSphere) g.computeBoundingSphere();
      mesh.userData.reach = T.reach || Math.max(150, Math.min(520, g.boundingSphere.radius * 150));
      this.meshes.set(key, mesh);
      this.group.add(mesh);
    }
    this._cullT = 0;
  }

  /** Hide the meshes that are far from both the eye and the tyre (called a few times a second). */
  cull(ex, ez, tx, tz) {
    for (const mesh of this.meshes.values()) {
      const s = mesh.boundingSphere;
      if (!s || mesh.userData.roam) continue;
      const reach = mesh.userData.reach || 520;
      const far = Math.hypot(s.center.x - ex, s.center.z - ez) > s.radius + reach && !(Math.hypot(s.center.x - tx, s.center.z - tz) < s.radius + Math.min(reach, 260));
      mesh.visible = !far;
    }
    this.packAround(ex, ez, tx, tz);
  }

  /** Draw only the loose stuff near the eye (ex, ez) or the tyre (tx, tz): see _pack(). cull() does this too. */
  packAround(ex, ez, tx, tz) {
    // (not again until the eye or the tyre has gone PACK_STEP m: thousands of things are looked at, and a few metres
    // more or less at the edge of 200 m are not seen. reset() packs every time.)
    const E = this._eye, P = PACK_STEP * PACK_STEP;
    if ((ex - E.x) * (ex - E.x) + (ez - E.y) * (ez - E.y) < P && (tx - E.z) * (tx - E.z) + (tz - E.w) * (tz - E.w) < P) return;
    E.set(ex, ez, tx, tz);
    for (const mesh of this.meshes.values()) if (mesh.userData.items) this._pack(mesh);
  }

  /**
   * A roaming kind's mesh: the ones that are out and near the camera or the tyre (cull()'s distances; before any,
   * all that are out) take the first instances, and only those are drawn (mesh.count). Returns how many.
   */
  _pack(mesh) {
    const items = mesh.userData.items, E = this._eye, has = E.x === E.x;
    const fillReach = Math.min(mesh.userData.reach || 520, FILL_REACH), fill2 = fillReach * fillReach, near2 = FILL_NEAR_TYRE * FILL_NEAR_TYRE;
    // which are drawn: all that are out on the hills, and of the stuff spread over the rest of the farm (roam.js: there
    // are thousands of them) only what is near the eye or the tyre
    let n = 0;
    for (const o of items) {
      let show = !o.out && !o.off;
      if (show && has && o.fill) {
        const ax = o.x - E.x, az = o.z - E.y, bx = o.x - E.z, bz = o.z - E.w;
        show = ax * ax + az * az <= fill2 || bx * bx + bz * bz < near2;
      }
      o._show = show;
      if (show) n++;
    }
    // those first, in order, then the rest; only a thing that changed places is written again (its matrix and colour
    // stay in its place while it keeps it)
    let k = 0, j = n, col = false;
    for (const o of items) {
      const i = o._show ? k++ : j++;
      if (o.inst === i) continue;
      o.inst = i; col = true;
      mesh.setColorAt(i, _c.setHex(o.charred ? 0x1c1814 : o.tint));
      this._write(o);
    }
    if (col && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.count = n; mesh.visible = n > 0;
    return n;
  }

  _write(o) {
    const mesh = o.mesh;
    if (!mesh) return;
    if (o.gone) { mesh.setMatrixAt(o.inst, _m.makeScale(0, 0, 0)); }
    else {
      const T = o.T;
      _q.copy(o.q);
      if (o.spin) _q.multiply(_q2.setFromAxisAngle(_up, o.spin));
      const th = Math.hypot(o.lx, o.lz);
      if (th > 1e-5) {
        // a pole whipping over: pivot at its foot
        _q2.setFromAxisAngle(_ax.set(o.lz / th, 0, -o.lx / th), th);
        _m.compose(_v.set(o.x, o.y - o.hy, o.z), _q2.multiply(_q), _s.set(o.sx, 1, 1));
      } else {
        _m.compose(_v.set(o.x, o.y, o.z), _q, _s.set(o.sx, 1, 1));
        _m.multiply(_m2.makeTranslation(0, -o.hy - (T.lift || 0), 0));
        if (o.sq > 0) _m.multiply(_m2.makeScale(1 + o.sq * 0.15, 1 - o.sq * (T.flat || 0.88), 1 + o.sq * 0.15));
      }
      mesh.setMatrixAt(o.inst, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.userData.stale = true;
  }

  _wake(o) {
    if (!o.on) { o.on = true; this.active.push(o); }
    if (!o.stray) { o.stray = true; this._strays.push(o); }   // (it may move: _near() asks where it is now)
  }

  _say(o, what, extra) {
    const T = o.T, P = this.props;
    const d = { collider: o.collider, kind: o.type, id: 'st' + o.id, name: T.name, what, snd: T.snd, x: o.x, y: o.y, z: o.z, ...extra };
    const a = (T.awards && T.awards[what]) || (what !== 'clang' && what !== 'thud' ? T.award : null);
    // (o.ns: this is the other player's doing still playing out, see disown(): seen and heard, not scored)
    if (o.ns) d.ns = true;
    else if (a && !o.scored.includes(what)) { o.scored += what + ' '; d.award = a; if (T.cost != null && what !== 'clang') d.cost = T.cost; }
    P._event('stuff', d);
    // somebody was in there
    if (o.inside && !o.let && (what === 'knock' || what === 'smash' || what === 'squash')) { o.let = true; if (P.animals && P.animals.release) P.animals.release(o.inside, o.x, o.z, !!o.ns); }
  }

  // called from the tyre physics every substep in contact: no allocation
  _contact(c, info) {
    const o = c._o, T = o.T;
    if (o.gone) return;
    const J = info.impulse > 0 ? info.impulse : (info.force > 0 ? info.force * (info.dt > 0 ? info.dt : 0.001) : 0);
    if (!J) return;
    if (o.ns && !this.props.puppet) o.ns = false;       // (this player's own tyre has now hit it: what it does from here is theirs)
    const n = info.normal;
    if (n) { o.Jx += n.x * J; o.Jy += n.y * J; o.Jz += n.z * J; if (n.y < -0.55) o.top = true; }
    o.Jacc += J; o.jAge = 0;
    if (info.tyreVelocity && info.tyreVelocity.y < o.hitVy) o.hitVy = info.tyreVelocity.y;
    this._wake(o);
    // things that give way must let the tyre through in this very step
    if (T.smash && o.Jacc >= T.smash.J) this._smash(o);
    else if (T.boom && o.Jacc >= (T.boom.J || 0)) this._boom(o);
    else if (T.squash && !o.sqTo) this._squash(o);
  }

  /** Flattened. told: the other phone says so (two-player, watching: nothing breaks by itself then, see net/propSync.js). */
  _squash(o, told = false) {
    const T = o.T;
    if (o.sqTo || (this.props.puppet && !told)) return false;
    o.sqTo = 1; if (o.collider) o.collider.broken = true;
    this._say(o, 'squash');
    this.props.fx(T.squash === true || !T.squash ? 'dust' : T.squash, o.x, o.y, o.z, 14, T.dust || 0xd8d0c0, o.hy + 0.5);
    this._wake(o);
    return true;
  }

  /** Two-player, watching: the other phone says this happened to it. Returns true if it changed anything. */
  force(o, what, dx = 0, dz = 0) {
    const T = o.T;
    if (o.off) return false;
    switch (what) {
      case 'smash': if (!T.smash || o.gone) return false; this._wake(o); this._smash(o, true); return true;
      case 'boom': if (!T.boom || o.gone) return false; this._wake(o); this._boom(o, true); return true;
      case 'squash': return !!T.squash && this._squash(o, true);
      // (no direction given: along x. A direction straight along z has dx = 0, which is not "none given")
      case 'topple': if (!T.topple || o.fell) return false; if (dx || dz) this._fall(o, dx, dz, true); else this._fall(o, 1, 0, true); return true;
      case 'jack': if (!T.jack || o.jk) return false; this._jack(o, true, dx < 0 ? -1 : 1); return true;
      case 'zone': if (!T.zone || (o.gone && !T.zone.again)) return false; this._zoneFire(o, this.props.tyre || NO_TYRE); return true;
      default: return false;
    }
  }

  /** Two-player, watching: it has been shoved somewhere else on the other phone; it is there. */
  put(o, x, z) {
    if (o.gone || o.off || o.state === 'fly' || !Number.isFinite(o.T.mass)) return;
    o.x = x; o.z = z;
    if (!o.supported) o.y = this.terrain.heightAt(x, z) + o.hy + (o.T.lift || 0);
    this._sync(o); this._wake(o);
  }

  _fxBurst(o, spec, n0) {
    const P = this.props, T = o.T;
    if (!spec) return;
    const [n, colors, size, life, kind] = spec;
    if (P.debris) P.debris.spawn(n, o.x, o.y, o.z, o.vx * 0.5 + o.Jx * 0.002, 2.2, o.vz * 0.5 + o.Jz * 0.002, 3 + o.hy * 2, colors, size || 0.12, life || 3.5, kind || (T.body && T.body[0] === 'sphere' ? 'round' : null));
    if (T.fx) P.fx(T.fx, o.x, o.y, o.z, n0 || 20, T.fxColor ?? o.tint, o.hy + 0.4);
  }

  /**
   * A fast tyre has pushed on it as hard as it gives way (TUNING.give): it goes the way it goes when hit hard enough
   * (bursts, goes bang, topples, jack-knifes, is squashed, bends or spins) or, a thing that moves, is bowled out of the
   * way at most of the tyre's speed. (nx, nz): the way it was pushed; v the tyre's speed. false: it does not give (a
   * bouncy thing, a fixed one with no way to break, a tanker already jack-knifed), and the tyre meets it as before.
   * A thing bowled away leaves its push in GIVE_PUSH for the tyre to tell the other phone (physics/tyreBody.js).
   */
  _give(o, nx, nz, v) {
    const T = o.T;
    if (o.gone || this.props.puppet) return false;
    if (T.smash) { this._smash(o); return true; }
    if (T.boom) { this._boom(o); return true; }
    if (T.topple) { if (!o.fell) { const l = Math.hypot(nx, nz) || 1; this._fall(o, nx / l, nz / l); } return true; }
    if (T.jack) { if (o.jk) return false; this._jack(o); return true; }     // (once jack-knifed it is in the way, as before)
    if (T.squash) { if (!o.sqTo) this._squash(o); return true; }
    if (T.bend || T.spin) return true;                  // (the pole bends over, the wheel spins: the tyre goes by)
    if (Number.isFinite(T.mass) && !T.bounce) {
      const dv = 0.7 * v + 1, M = T.mass;
      const px = nx * M * dv, py = M * 1.5, pz = nz * M * dv;
      o.Jx += px; o.Jz += pz; o.Jy += py; o.jAge = 0;
      this._wake(o);
      // (the push, for the tyre to tell the other phone as one more touch: physics/tyreBody.js, net/propSync.js)
      const P = GIVE_PUSH, J = Math.hypot(px, py, pz);
      P.J = J; P.nx = px / J; P.ny = py / J; P.nz = pz / J;
      o.collider.givePush = P;
      return true;
    }
    return false;
  }

  _smash(o, told = false) {
    const T = o.T;
    if (o.gone || (this.props.puppet && !told)) return;
    o.gone = true; o.collider.broken = true;
    this._fxBurst(o, T.smash.bits, 26);
    if (o.src) o.src.on = false;
    if (o.fl) o.fl.gone = true;
    this._topple(o);
    this._say(o, 'smash', T.douse ? { douse: true } : T.smash.vy ? { vy: T.smash.vy } : undefined);
    // the last of a set (all three stumps)
    if (o.set && T.setAward && !o.set.done && o.set.every((q) => q.gone)) {
      o.set.done = true;
      this.props._event('stuff', { kind: o.type, id: 'set' + o.set[0].id, name: T.name, what: 'set', snd: T.setSnd, x: o.x, y: o.y, z: o.z, award: o.ns ? undefined : T.setAward, ns: o.ns || undefined });
    }
    this._write(o);
  }

  /**
   * Two-player: the turn has passed to this phone. What is on a fuse, still in the air or still toppling is the other
   * player's doing and scores nothing here, nor does what it sets off or lands on (see _boom, _thud). A thing this
   * player's tyre then touches is theirs. Whose a thing is follows whatever moved it last, in both directions, with
   * one exception: a thing already on a fuse keeps the owner of the blast that lit it.
   */
  disown() { for (const o of this.list) if (!o.gone && (o.fuse > 0 || o.fall || (o.state !== 'rest' && !o.off))) o.ns = true; }

  _boom(o, told = false) {
    const T = o.T, P = this.props, B = T.boom;
    if (o.gone || (P.puppet && !told)) return;
    o.gone = true; if (o.collider) o.collider.broken = true;
    const r = B.r || 5;
    P.fx('boom', o.x, o.y + 0.5, o.z, 50, 0xffa020, r);
    if (P.debris) P.debris.spawn(B.n || 14, o.x, o.y + 0.3, o.z, 0, 6 + r * 0.25, 0, 9 + r * 0.4, T.boom.bits || [0x3a3a3a, 0x8a2a1a, 0x222222], r > 12 ? 0.3 : 0.18, 4);
    // Told about this blast by the other phone, this one lights nothing by itself: what caught there is told too
    // (things sit a little differently on the two phones, and the blast would reach different ones).
    if (told) o.ns = true;
    else if (P.fire) P.fire._near(o.x, o.z, r, (it) => { if (Math.hypot(it.x - o.x, it.z - o.z) < r) P.fire.ignite(it, false, o); });
    // other stuff nearby is thrown about
    const near = this._near(o.x, o.z, r), n = near.length;
    for (let i = 0; i < n; i++) {
      const q = near[i];
      if (q === o || q.gone || !q.collider || !Number.isFinite(q.T.mass)) continue;
      const dx = q.x - o.x, dz = q.z - o.z, d = Math.hypot(dx, dz);
      if (d > r || d < 1e-3) continue;
      const k = (1 - d / r) * Math.min(14, 900 / q.T.mass);
      q.Jx += dx / d * k * q.T.mass; q.Jz += dz / d * k * q.T.mass; q.Jy += k * 0.5 * q.T.mass; if (!(q.fuse > 0)) q.ns = !!o.ns; this._wake(q);
    }
    // ... and anything else that can go bang goes bang a moment later
    for (let i = 0; i < n; i++) {
      const q = near[i];
      if (q === o || q.gone || !q.T.boom || q.fuse > 0) continue;
      if (Math.hypot(q.x - o.x, q.z - o.z) < r * 0.9) { q.fuse = (q.T.boom.delay || 0) + 0.18 + this.rng.next() * 0.35; q.ns = !!o.ns; this._wake(q); }
    }
    if (o.src) o.src.on = false;
    this._topple(o);
    this._say(o, 'boom', B.toast ? { boom: r, vy: B.vy || 0, fire: B.fire !== false, toast: B.toast } : { boom: r, vy: B.vy || 0, fire: B.fire !== false });
    this._write(o);
  }

  /** Things stacked on this one (or beside it in the same stack) come down. */
  _topple(o) {
    if (!o.group) return;
    for (const q of o.group) {
      if (q === o || q.gone || q.state !== 'rest') continue;
      q.state = 'fly'; q.supported = false;
      q.vx = (this.rng.next() - 0.5) * 1.5; q.vz = (this.rng.next() - 0.5) * 1.5; q.vy = 0;
      q.wx = (this.rng.next() - 0.5) * 4; q.wz = (this.rng.next() - 0.5) * 4;
      q.ns = !!o.ns;
      this._wake(q);
    }
  }

  /** Over it goes, the way it was pushed (dx, dz). */
  _fall(o, dx, dz, told = false) {
    if (o.fell || (this.props.puppet && !told)) return;
    o.fell = true; o.fall = { dx, dz, a: 0.03, w: 0.3 };
    if (told) o.ns = true;
    if (o.collider) o.collider.broken = true;
    if (o.src) o.src.on = false;
    this._topple(o);
    this._say(o, 'topple');
    this._wake(o);
  }

  /** It has landed: whatever was under it is flattened. */
  _thud(o) {
    const P = this.props, T = o.T, F = o.fall, H = o.hy * 2;
    const ex = o.x + F.dx * H, ez = o.z + F.dz * H;
    for (let k = 0; k <= 4; k++) P.fx('dust', o.x + F.dx * H * k / 4, this.terrain.heightAt(o.x + F.dx * H * k / 4, o.z + F.dz * H * k / 4) + 0.3, o.z + F.dz * H * k / 4, 8, 0xb8ab90, 1.6);
    for (const q of this.list) {
      if (q === o || q.gone || q.off) continue;
      const qx = q.x - o.x, qz = q.z - o.z;
      if (Math.abs(qx) > H + 3 || Math.abs(qz) > H + 3) continue;
      const s = clamp(qx * F.dx + qz * F.dz, 0, H), d = Math.hypot(qx - F.dx * s, qz - F.dz * s);
      if (d > 1.4 + (q.T.body ? 0.4 : 0) || s < 1) continue;
      if (!(q.fuse > 0)) q.ns = !!o.ns;                   // (whose the falling thing is, so is what it lands on)
      if (q.T.smash) this._smash(q);
      else if (q.T.boom) this._boom(q);
      else if (q.T.squash && !q.sqTo) this._squash(q);
      else if (Number.isFinite(q.T.mass)) { q.Jx += (qx - F.dx * s) * 2 * q.T.mass + F.dx * 3 * q.T.mass; q.Jz += (qz - F.dz * s) * 2 * q.T.mass + F.dz * 3 * q.T.mass; q.Jy += 3 * q.T.mass; this._wake(q); }
    }
    if (P.animals && P.animals.crush) P.animals.crush(o.x, o.z, ex, ez, 1.3, o.ns);
    this._say(o, 'thud', { snd: 'thump', shake: 0.7 });
  }

  /** The rig jack-knifes: every part of it swings about its own hitch. way: +1 or -1 (0 = the seeded dice choose). */
  _jack(o, told = false, way = 0) {
    if (this.props.puppet && !told) return;
    const s = way || (this.rng.chance(0.5) ? 1 : -1);
    for (const q of (o.group || [o])) {
      if (!q.T.jack || q.jk) continue;
      q.jk = { t: 0, s, done: false };
      this._wake(q);
      if (q.T.jack.main) this._say(q, 'jack', { shake: 0.8 });
    }
  }

  _char(o) {
    o.charred = true;
    if (o.mesh) { o.mesh.setColorAt(o.inst, _c.setHex(0x1c1814)); if (o.mesh.instanceColor) o.mesh.instanceColor.needsUpdate = true; }
    if (o.T.burnDown !== false) { o.sqTo = 1; o.sq = Math.max(o.sq, 0.01); if (o.collider) o.collider.broken = true; this._wake(o); }
    if (o.src) o.src.on = false;
  }

  update(dt, tyre) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);
    const P = this.props, T0 = this.terrain;
    if (tyre && this.zones.length && !P.puppet) this._zones(dt, tyre);      // (watching: the other phone says when)
    let w = 0;
    for (const o of this.active) {
      const T = o.T;
      let busy = false;
      if (o.evT > 0) o.evT -= dt;
      if (o.fuse > 0) { o.fuse -= dt; busy = true; if (o.fuse <= 0 && !o.gone) this._boom(o); }
      if ((o.jAge += dt) > 0.3) { o.Jacc = 0; o.hitVy = 0; o.top = false; }
      const had = o.Jx || o.Jy || o.Jz;
      if (had && !o.gone) {
        const finite = Number.isFinite(T.mass);
        const Jh = Math.hypot(o.Jx, o.Jz);
        if (T.bounce && o.top && o.evT <= 0) {
          // landed on top of it: back up you go
          o.evT = 0.45;
          this._say(o, 'bounce', { vy: T.bounce, down: -o.hitVy });
          P.fx('dust', o.x, o.y + o.hy, o.z, 6, 0xffffff, 1);
          o.sq = 0.35; busy = true;
        }
        if (T.bend) {
          const om = 2 * Math.PI * 1.6, a = Math.min(1.3, Jh / (T.bend * 30)) * om;
          if (Jh > 1e-6) { o.lwx += o.Jx / Jh * a; o.lwz += o.Jz / Jh * a; }
          if (o.evT <= 0 && Jh > 3) { o.evT = 1.2; this._say(o, 'bend'); }
        } else if (T.spin) {
          o.spinW += clamp(Jh / (T.spin * 4), 0, 14) * (this.rng.chance(0.5) ? 1 : -1) * (o.spinW ? Math.sign(o.spinW) * (this.rng.chance(0.5) ? 1 : -1) || 1 : 1);
          o.spinW = clamp(o.spinW, -16, 16);
          if (o.evT <= 0) { o.evT = 1.5; this._say(o, 'spin'); this._fxBurst(o, T.spill, 0); }
        } else if (finite && !o.sqTo) {
          const dvx = o.Jx / T.mass, dvy = o.Jy / T.mass, dvz = o.Jz / T.mass, dvh = Math.hypot(dvx, dvz);
          if (T.rocket && !o.rocket && dvh > 0.3) {
            // whoosh: off it goes on its own
            o.rocket = T.rocket; o.state = 'fly'; o.supported = false;
            o.vx = dvx / dvh * 9; o.vz = dvz / dvh * 9; o.vy = 7;
            o.wx = 6; o.wz = 4;
            this._say(o, 'rocket');
          } else if (dvh > (T.fly ?? 0.5) || (o.state === 'fly' && dvh > 0.05)) {
            if (o.state !== 'fly') this._topple(o);
            o.state = 'fly'; o.supported = false;
            o.vx += dvx; o.vz += dvz;
            o.vy += Math.max(0, dvy) + Math.min(T.pop ?? 5, 0.45 * dvh + 0.8);
            // (a light thing is not shot off like a bullet by a two-tonne tyre)
            const sp = Math.hypot(o.vx, o.vz), cap = T.vmax || 24;
            if (sp > cap) { o.vx *= cap / sp; o.vz *= cap / sp; }
            if (o.vy > 11) o.vy = 11;
            const tum = Math.min(14, 2 + dvh * 1.5);
            o.wx += (this.rng.next() - 0.5) * tum; o.wy += (this.rng.next() - 0.5) * tum * 0.6; o.wz += (this.rng.next() - 0.5) * tum;
            if (o.evT <= 0) { o.evT = 0.8; this._say(o, 'knock'); this._fxBurst(o, T.spill, 10); }
          } else if (dvh > 0.02) {
            if (o.state === 'rest') { o.state = 'slide'; this._topple(o); if (o.evT <= 0) { o.evT = 0.8; this._say(o, 'knock'); this._fxBurst(o, T.spill, 6); } }
            o.vx += dvx; o.vz += dvz; o.wy += (this.rng.next() - 0.5) * dvh * 0.8;
          }
          if (o.src && o.state !== 'rest') o.src.on = false;
        } else if (!finite && T.topple && !o.fell && o.Jacc >= T.topple.J && Jh > 1e-6) {
          this._fall(o, o.Jx / Jh, o.Jz / Jh);
        } else if (!finite && T.jack && !o.jk && o.Jacc >= T.jack.J) {
          this._jack(o);
        } else if (!finite && !T.bounce && !T.squash && !T.spin && o.evT <= 0 && Jh > 8) {
          // immovable (or not hit hard enough to break): it just rings
          o.evT = 1; this._say(o, 'clang', T.awards && T.awards.clang ? undefined : { snd: 'thump' });
        }
        o.Jx = o.Jy = o.Jz = 0;
      }
      if (o.gone) { o.Jx = o.Jy = o.Jz = 0; }
      else if (o.state === 'fly') {
        busy = true;
        if (o.rocket > 0) {
          // a leaking gas bottle: thrust along its travel, flame out the back, then bang
          o.rocket -= dt;
          const sp = Math.hypot(o.vx, o.vz) || 1;
          o.vx += o.vx / sp * 16 * dt; o.vz += o.vz / sp * 16 * dt; o.vy += 7 * dt;
          P.fx('flame', o.x - o.vx / sp * 0.4, o.y, o.z - o.vz / sp * 0.4, 2, 0, 0.3);
          if (o.rocket <= 0) { this._boom(o); }
        }
        o.vy -= G * (T.grav ?? 1) * dt;
        if (T.drag) { const f = Math.exp(-T.drag * dt); o.vx *= f; o.vz *= f; if (o.vy < 0) o.vy *= f; }
        o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
        const wl = Math.hypot(o.wx, o.wy, o.wz);
        if (wl > 1e-4) { _q.setFromAxisAngle(_ax.set(o.wx / wl, o.wy / wl, o.wz / wl), wl * dt); o.q.premultiply(_q); }
        const b = T.body, lowest = b[0] === 'box' ? Math.min(b[1], b[2], b[3]) : b[0] === 'cyl' ? Math.min(b[1], b[2] / 2) : b[1];
        const gy = Math.max(T0.heightAt(o.x, o.z), P.waterLevel || 0) + lowest;
        if (o.y < gy && !o.gone) {
          o.y = gy;
          if (o.rocket > 0) { o.rocket = 0; this._boom(o); }
          const e = T.rest ?? 0.3;
          if (o.vy < 0) { if (o.vy < -3) P.fx('dust', o.x, gy, o.z, 4, 0xb8ab90, 0.5); o.vy = -o.vy * e; }
          const f = Math.exp(-(T.roll ? 1.2 : 5) * dt);
          o.vx *= f; o.vz *= f; o.wx *= f; o.wy *= f; o.wz *= f;
          if (Math.hypot(o.vx, o.vz) < 0.3 && Math.abs(o.vy) < 0.9) { o.state = 'rest'; o.vx = o.vy = o.vz = o.wx = o.wy = o.wz = 0; }
        }
        o.yaw = Math.atan2(2 * (o.q.w * o.q.y + o.q.x * o.q.z), 1 - 2 * (o.q.y * o.q.y + o.q.x * o.q.x));
        // (not hittable again while it is in the air: its box no longer matches the way it is lying)
        if (o.collider && !o.gone) o.collider.broken = o.state === 'fly' && !T.keepSolid;
        this._sync(o);
      } else if (o.state === 'slide') {
        busy = true;
        const sp = Math.hypot(o.vx, o.vz), dec = (T.mu ?? 0.5) * G * dt;
        if (sp <= dec) { o.vx = o.vz = 0; } else { o.vx *= (sp - dec) / sp; o.vz *= (sp - dec) / sp; }
        o.x += o.vx * dt; o.z += o.vz * dt;
        o.wy *= Math.exp(-3 * dt);
        o.yaw += o.wy * dt;
        o.q.setFromAxisAngle(_up, o.yaw);
        if (!o.supported) o.y = T0.heightAt(o.x, o.z) + o.hy + (T.lift || 0);
        if (o.vx === 0 && o.vz === 0 && Math.abs(o.wy) < 0.05) { o.state = 'rest'; o.wy = 0; }
        this._sync(o);
      }
      if (o.fall) {
        // falling like a tree: slowly at first, then all at once
        const F = o.fall, end = T.topple.to ?? 1.52;
        busy = true;
        F.w += (0.5 + 3.4 * Math.sin(F.a)) * dt; F.a += F.w * dt;
        if (F.a >= end) { F.a = end; this._thud(o); o.fall = null; }
        o.lx = F.dx * F.a; o.lz = F.dz * F.a;
      }
      if (o.jk && !o.jk.done) {
        const K = o.jk, Jk = T.jack, pz = Jk.pz || 0;
        busy = true;
        K.t += dt;
        const u = Math.min(1, K.t / 1.5), e = 1 - (1 - u) * (1 - u) * (1 - u);
        const a = K.s * Jk.dir * (Jk.a || 0.9) * e, slide = 3.5 * e;
        const s0 = Math.sin(o.yaw0), c0 = Math.cos(o.yaw0);
        const hx = o.x0 + s0 * (pz + slide), hz = o.z0 + c0 * (pz + slide);
        o.yaw = o.yaw0 + a;
        o.x = hx - Math.sin(o.yaw) * pz; o.z = hz - Math.cos(o.yaw) * pz;
        o.y = T0.heightAt(o.x, o.z) + o.hy + (T.lift || 0);
        o.q.setFromAxisAngle(_up, o.yaw);
        if (Jk.main && K.t < 2.2 && Math.random() < dt * 14) {
          const bx = o.x - Math.sin(o.yaw) * (o.T.body[3] - 0.5), bz = o.z - Math.cos(o.yaw) * (o.T.body[3] - 0.5);
          P.fx('water', bx, o.y - 0.6, bz, 5, 0xffffff, 1);
          if (Math.random() < 0.3) P.fx('splat', bx + (Math.random() - 0.5) * 4, o.y, bz + (Math.random() - 0.5) * 4, 1, 0xf4f4ee, 1.4);
        }
        if (u >= 1 && K.t > 2.2) K.done = true;
        this._sync(o);
      }
      if (T.bend && (o.lx || o.lz || o.lwx || o.lwz)) {
        const om = 2 * Math.PI * 1.6;
        o.lwx += (-om * om * o.lx - 2 * 0.18 * om * o.lwx) * dt; o.lwz += (-om * om * o.lz - 2 * 0.18 * om * o.lwz) * dt;
        o.lx += o.lwx * dt; o.lz += o.lwz * dt;
        const l = Math.hypot(o.lx, o.lz);
        if (l > 1.35) { o.lx *= 1.35 / l; o.lz *= 1.35 / l; }
        // flat on the ground it is out of the tyre's way; standing again it is back in it
        if (o.collider) o.collider.broken = l > 0.6;
        if (l < 0.004 && Math.hypot(o.lwx, o.lwz) < 0.02) { o.lx = o.lz = o.lwx = o.lwz = 0; } else busy = true;
      }
      if (o.spinW) {
        o.spin += o.spinW * dt; o.spinW *= Math.exp(-0.5 * dt);
        if (Math.abs(o.spinW) < 0.05) o.spinW = 0; else busy = true;
      }
      if (o.sq !== o.sqTo) {
        o.sq += clamp(o.sqTo - o.sq, -2.5 * dt, 6 * dt); busy = true;
      } else if (o.sq > 0 && o.sqTo === 0) { o.sq = 0; }
      if (T.bounce && o.sq > 0 && o.sqTo === 0 && !busy) busy = true;
      this._write(o);
      if (busy || o.evT > 0 || o.jAge < 0.3) this.active[w++] = o; else o.on = false;
    }
    this.active.length = w;
    for (const mesh of this.meshes.values()) if (mesh.userData.stale) { mesh.userData.stale = false; mesh.computeBoundingSphere(); }
  }

  // Things with no body: something happens while the tyre is on them.
  _zones(dt, tyre) {
    const P = this.props, foot = tyre.y - tyre.r;
    for (const o of this.zones) {
      const Z = o.T.zone;
      if (o.cool > 0) { o.cool -= dt; continue; }
      if (o.off || (o.gone && !Z.again)) continue;
      const dx = tyre.x - o.x, dz = tyre.z - o.z;
      if (Math.abs(dx) > 40 || Math.abs(dz) > 40) continue;
      const d = Math.hypot(dx, dz);
      if (d > Z.r + (Z.wide ? tyre.r : tyre.r * 0.3)) continue;
      if (foot > o.base + (Z.h ?? 0.5) || tyre.y + tyre.r < o.base - 1) continue;
      if (Z.hmin && foot < o.base + Z.hmin) continue;
      if (Z.minSpeed && !(tyre.speed > Z.minSpeed)) continue;
      if (o.ns && !this.props.puppet) o.ns = false;       // (this player's own tyre is on it: this one is theirs)
      this._zoneFire(o, tyre);
    }
  }

  /** The tyre is on it: whatever it does, it does now. */
  _zoneFire(o, tyre) {
    const P = this.props, Z = o.T.zone;
    o.cool = Z.cool ?? 1.5;
    const extra = { zone: true };
    if (Z.vy) extra.vy = Z.vy;
    if (Z.douse) extra.douse = true;
    if (Z.slow) extra.slow = Z.slow;
    if (Z.push) { extra.push = Z.push; extra.cap = Z.cap ?? 40; }
    if (Z.camera) { extra.camera = true; extra.speed = tyre.speed; }
    if (o.zip) extra.zip = o.zip;
    if (Z.fx) P.fx(Z.fx, o.x, o.base + 0.2, o.z, Z.n || 16, Z.color || 0xffffff, Z.r);
    if (Z.bits && P.debris) P.debris.spawn(Z.bits[0], o.x, o.base + 0.3, o.z, (tyre.vx || 0) * 0.4, 3, (tyre.vz || 0) * 0.4, 5, Z.bits[1], Z.bits[2] || 0.14, 4);
    if (Z.once) { o.gone = true; this._write(o); }
    else if (Z.flatten) { o.sqTo = 1; o.sq = 0.5; this._wake(o); }
    this._say(o, 'zone', extra);
    if (Z.again) o.scored = '';
  }

  /**
   * Ramps take the ground they stand on: whatever is in a ramp's way is put away until the ramps go.
   * defs: the stage's ramps [{ x, z, dx, dz, L, W }] (not the launch ramp), or null. Takes effect at the next reset();
   * returns true if anything changed.
   */
  keepOff(defs, force = false) {
    const key = defs && defs.length ? defs.map((d) => `${d.x},${d.z},${d.dx},${d.dz},${d.L},${d.W}`).join('|') : '';
    if (!force && key === (this._offKey || '')) return false;
    this._offKey = key;
    if (key !== this._hitKey) { this._hitKey = key; this._hit = key ? rampKeepOut(defs, -3, 10, 5) : null; }
    const hit = this._hit;
    for (const o of this.list) {
      let off = !!o.never || !!o.out;
      if (hit && !off && hit(o.x0, o.z0)) off = true;
      if (off !== !!o.off) { o.off = off; if (!off) o.gone = true; }      // (gone = dirty: reset() brings it back)
    }
    return true;
  }

  /** Take things away for good (a launch site added later needs the ground). fn(o) -> true to remove. Before build(). */
  never(fn) {
    for (const o of this.list) {
      if (o.never || !fn(o)) continue;
      o.never = true; o.off = true; o.gone = true; this._nevers = true;
      if (o.collider) o.collider.broken = true;
      if (o.src) o.src.on = false;
      if (o.fl) o.fl.gone = true;
    }
  }

  /** After the fire system's own reset: what is put away neither burns nor lights anything. */
  afterReset() {
    if (!this._offKey && !this._nevers && !this.roamers.length) return;
    for (const o of this.list) if (o.off) { if (o.src) o.src.on = false; if (o.fl) o.fl.gone = true; }
  }

  reset() {
    let col = false;
    for (const o of this.list) {
      const dirty = o.off || o.on || o.gone || o.ns || o.fuse > 0 || o.state !== 'rest' || o.x !== o.x0 || o.z !== o.z0 || o.sq || o.charred || o.scored || o.spin || o.lx || o.lz || o.fell || o.jk || o.let || o.moved;
      o.cool = 0;
      if (!dirty) continue;
      o.vx = o.vy = o.vz = o.wx = o.wy = o.wz = 0; o.Jx = o.Jy = o.Jz = o.Jacc = 0; o.jAge = 9;
      o.state = 'rest'; o.on = false; o.gone = false; o.sq = 0; o.sqTo = 0; o.lx = o.lz = o.lwx = o.lwz = 0; o.spin = 0; o.spinW = 0;
      o.evT = 0; o.fuse = 0; o.ns = false; o.scored = ''; o.rocket = 0; o.hitVy = 0; o.top = false; o.supported = o.stacked;
      o.fell = false; o.fall = null; o.jk = null; o.let = false; o.moved = false; if (o.set) o.set.done = false;
      if (o.collider) o.collider.broken = false;
      if (o.charred) { o.charred = false; col = true; if (o.mesh) { o.mesh.setColorAt(o.inst, _c.setHex(o.tint)); if (o.mesh.instanceColor) o.mesh.instanceColor.needsUpdate = true; } }
      if (o.off) { o.gone = true; if (o.collider) o.collider.broken = true; }
      this._rest(o);
      this._write(o);
    }
    this.active.length = 0;
    for (const o of this._strays) o.stray = false;
    this._strays.length = 0;      // (the grid stays: a reset sends things home, and home is where the grid has them)
    for (const mesh of this.meshes.values()) { mesh.userData.stale = false; if (mesh.userData.items) this._pack(mesh); mesh.computeBoundingSphere(); }
    return col;
  }
}
