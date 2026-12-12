// The small scenery as 3D models (Clean-Slate M3; it replaces the painted cut-out cards of render/cutouts.js, which
// turned to face the camera and read as flat pictures). Each area's own plants and roadside things:
//
//   tufts and flax in the paddocks, cabbage trees and punga in the gullies, pohutukawa on the coast, letterboxes and
//   cones by the roads (Awhitu, Kenepuru); torii and stone lanterns along Fuji's roads; prayer flags on Ghandruk's
//   ridges.
//
// Every kind is one InstancedMesh of a small vertex-coloured model built here in code (no picture to load, nothing
// to wait for), lit by the same stylised light as everything else, with ambient occlusion baked into the vertex
// colours: darker toward the ground and in the middle of a crown. Scenery only: the tyre goes through it (the things
// it hits are the modelled props).
//
//   placeScenery(terrain, areaId, seed) -> [{ id, items: [x, y, z, height, yaw, ...] }]   plain numbers (STRIDE 5)
//   sceneryModel(id)                    -> BufferGeometry, 1 m tall, feet at y = 0, AO baked
//   buildScenery(terrain, areaId)       -> THREE.Group
//
// Placement is seeded (CLAUDE.md rule 8) and keeps off water, launch lanes and clear zones, and off the road except
// for the things that belong beside it, which face it.
import * as THREE from '../../vendor/three.module.min.js';
import { mulberry32, hashSeed } from '../world/terrain/noise.js';
import { GeoBuilder, mat, materials } from '../world/props/util.js';

export const STRIDE = 5;

// n = how many over the whole 2 km map, h = height range (m), where = what ground it wants
const NZ = [
  { id: 'grassTuft', n: 1400, h: [0.45, 0.85], where: 'pasture' },
  { id: 'flax', n: 260, h: [1.2, 2.0], where: 'damp' },
  { id: 'cabbageTree', n: 120, h: [4, 7], where: 'pasture' },
  { id: 'punga', n: 160, h: [2.5, 4.2], where: 'scrub' },
  { id: 'pohutukawa', n: 70, h: [6, 10], where: 'coast' },
  { id: 'letterbox', n: 30, h: [1.15, 1.35], where: 'roadside' },
  { id: 'roadCone', n: 36, h: [0.7, 0.75], where: 'roadedge' },
];
export const SCENERY_SETS = Object.freeze({
  awhitu: NZ,
  kenepuru: NZ,
  kumano: [
    { id: 'grassTuft', n: 1100, h: [0.45, 0.8], where: 'pasture' },
    { id: 'torii', n: 8, h: [5.5, 7], where: 'roadside' },
    { id: 'stoneLantern', n: 60, h: [1.6, 2.3], where: 'roadside' },
  ],
  ghandruk: [
    { id: 'grassTuft', n: 1100, h: [0.45, 0.8], where: 'pasture' },
    { id: 'prayerFlags', n: 40, h: [3.5, 5], where: 'ridge' },
  ],
});

function wants(where, s, slope, y, waterLevel) {
  const nearRoad = Math.min(s.gravelDist, s.sealedDist);
  if (s.waterDist <= 1.5) return false;
  switch (where) {
    case 'pasture': return nearRoad > 4 && slope < 0.8 && (s.pasture + s.longGrass) > 0.5;
    case 'damp': return nearRoad > 4 && (s.waterDist < 30 || s.mud > 0.3 || s.longGrass > 0.5);
    case 'scrub': return nearRoad > 4 && (s.scrub > 0.3 || (slope > 0.35 && s.longGrass > 0.3));
    case 'coast': return nearRoad > 5 && slope < 0.7 && y < waterLevel + 25 && (s.sand + s.rock + s.pasture) > 0.4;
    case 'ridge': return slope < 0.5 && nearRoad > 4;
    default: return false;
  }
}

function blocked(terrain, x, z) {
  for (const f of terrain.features || []) {
    if (f.type === 'clearZone' && (x - f.x) ** 2 + (z - f.z) ** 2 < f.r * f.r) return true;
    if (f.type === 'launchLane') {
      const dx = f.x1 - f.x0, dz = f.z1 - f.z0, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - f.x0) * dx + (z - f.z0) * dz) / L2));
      const px = f.x0 + dx * t - x, pz = f.z0 + dz * t - z;
      if (px * px + pz * pz < (f.width / 2 + 2) ** 2) return true;
    }
  }
  return false;
}

// a place beside a road: a random point on a random road, stepped out sideways past its edge by `off` metres; the
// yaw turns the model's +Z (its front) toward the road
function besideRoad(roads, rnd, off) {
  const r = roads[Math.floor(rnd() * roads.length)];
  const i = Math.floor(rnd() * (r.points.length - 1)), a = r.points[i], b = r.points[i + 1], t = rnd();
  const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, side = rnd() < 0.5 ? -1 : 1;
  const d = (r.width || 5) / 2 + off;
  const nx = -(dz / L) * side, nz = (dx / L) * side;          // out from the road
  return [a.x + dx * t + nx * d, a.z + dz * t + nz * d, Math.atan2(-nx, -nz)];
}
const ROADSIDE = { roadside: 2.2, roadedge: 0.7 };

/** Where each kind stands, how tall and which way it faces. Plain numbers; the same seed gives the same places. */
export function placeScenery(terrain, areaId, seed = terrain.seed) {
  const set = SCENERY_SETS[areaId] || [];
  const half = (terrain.size || 2048) / 2 - 24, wl = Number.isFinite(terrain.waterLevel) ? terrain.waterLevel : 0;
  const s = {};
  const roads = (terrain.features || []).filter((f) => f.type === 'road' && f.points && f.points.length > 1);
  return set.map((k, ki) => {
    const rnd = mulberry32(hashSeed(seed >>> 0, 7100 + ki));
    const items = [];
    for (let tries = 0; tries < k.n * 14 && items.length < k.n * STRIDE; tries++) {
      const road = ROADSIDE[k.where];
      let x, z, yaw;
      if (road != null) { if (!roads.length) break; [x, z, yaw] = besideRoad(roads, rnd, road + rnd() * 1.2); }
      else { x = (rnd() * 2 - 1) * half; z = (rnd() * 2 - 1) * half; yaw = rnd() * Math.PI * 2; }
      if (Math.abs(x) > half || Math.abs(z) > half) continue;
      const y = terrain.heightAt(x, z);
      if (!(y > wl + 0.3)) continue;
      terrain.surfaceAt(x, z, s);
      if (road != null ? (s.waterDist <= 1.5 || terrain.slopeAt(x, z) > 0.45) : !wants(k.where, s, terrain.slopeAt(x, z), y, wl)) continue;
      if (blocked(terrain, x, z)) continue;
      items.push(x, y - 0.05, z, k.h[0] + (k.h[1] - k.h[0]) * rnd(), yaw);
    }
    return { id: k.id, items };
  });
}

// ---------------------------------------------------------------- the models (1 m tall, feet on y = 0, front +Z)

const cone = (r, h, seg = 3) => new THREE.ConeGeometry(r, h, seg, 1, true).translate(0, h / 2, 0);
const tube = (rt, rb, h, seg = 6) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, true).translate(0, h / 2, 0);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const puffG = new THREE.IcosahedronGeometry(1, 0);

const _ba = new THREE.Vector3(), _bd = new THREE.Vector3(), _bq = new THREE.Quaternion(), _bup = new THREE.Vector3(0, 1, 0), _bs = new THREE.Vector3(1, 1, 1);
/** A bough: an open tube from a to b ([x, y, z]), r0 thick at a, r1 at b, seg sides; noted in wood (for the tests). */
function bough(g, wood, a, b, r0, r1, color, seg = 5) {
  _ba.set(a[0], a[1], a[2]); _bd.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = _bd.length();
  _bq.setFromUnitVectors(_bup, _bd.normalize());
  g.add(tube(r1, r0, len, seg), new THREE.Matrix4().compose(_ba, _bq, _bs), color);
  wood.push({ a, b, r0, r1 });
}

/** A leaf or blade: a flat 3-sided cone leaning out by `lean` radians toward `dir`, from (x, y, z). */
function blade(g, x, y, z, w, len, lean, dir, color, flat = 0.35) {
  g.add(cone(w, len), mat(x, y, z, lean, dir, 0, 1, 1, flat), color);
}

const MODELS = {
  grassTuft() {
    const g = new GeoBuilder();
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, lean = 0.25 + (i % 3) * 0.16;
      blade(g, Math.sin(a) * 0.05, 0, Math.cos(a) * 0.05, 0.05, 0.75 + (i % 4) * 0.08, lean, a, i % 2 ? 0x6f9a3a : 0x86ad48);
    }
    return { g, ao: 0.5 };
  },
  flax() {
    const g = new GeoBuilder();
    for (let i = 0; i < 11; i++) {
      const a = i * 2.2, lean = 0.12 + (i % 4) * 0.12;
      blade(g, 0, 0, 0, 0.05, 0.75 + (i % 3) * 0.12, lean, a, i % 3 ? 0x4b6a2e : 0x5d7a35, 0.25);
    }
    // a flower stalk or two, dark red at the top
    g.add(tube(0.008, 0.012, 1.0, 3), mat(0.03, 0, 0, 0.08, 0, 0.05), 0x5a4a2a);
    g.add(puffG, mat(0.1, 0.98, 0, 0, 0, 0, 0.03, 0.08, 0.03), 0x8a2222);
    return { g, ao: 0.55 };
  },
  cabbageTree() {
    // tī kōuka: a slim grey trunk forking near the top, each fork ending in a big round burst of long thin leaves
    const g = new GeoBuilder(), wood = [{ a: [0, 0, 0], b: [0, 0.62, 0], r0: 0.035, r1: 0.02 }], foliage = [];
    const bark = 0x7a6c5a, leaf = 0x7a8a3a, leaf2 = 0x9aa64e, dead = 0xb59a62;
    g.add(tube(0.02, 0.035, 0.62), mat(0, 0, 0), bark);
    for (const [bx, bz, h] of [[0.11, 0.03, 0.8], [-0.09, -0.06, 0.76]]) {
      const len = Math.hypot(bx, bz, h - 0.6);
      // (the fork runs from inside the trunk's top right to the middle of its burst of leaves)
      g.add(tube(0.014, 0.02, len), mat(0, 0.6, 0, Math.atan2(Math.hypot(bx, bz), h - 0.6), Math.atan2(bx, bz), 0), bark);
      wood.push({ a: [0, 0.6, 0], b: [bx, h, bz], r0: 0.02, r1: 0.014 });
      foliage.push({ c: [bx, h, bz], r: 0.22 });
      for (let i = 0; i < 22; i++) {
        const a = i * 2.39996, up = -0.75 + (i + 0.5) / 22 * 1.7;                // spread over most of a ball
        blade(g, bx, h, bz, 0.014, 0.22, Math.acos(Math.max(-0.95, Math.min(0.95, up))), a, up < -0.4 ? dead : i % 2 ? leaf : leaf2, 0.4);
      }
    }
    return { g, ao: 0.5, crown: [0, 0.8, 0, 0.24], wood, foliage };
  },
  punga() {
    const g = new GeoBuilder();
    g.add(tube(0.04, 0.06, 0.78, 6), mat(0, 0, 0), 0x3e3026);
    // (the crown bursts from 0.76, inside the top of the trunk)
    const wood = [{ a: [0, 0, 0], b: [0, 0.78, 0], r0: 0.06, r1: 0.04 }], foliage = [{ c: [0, 0.76, 0], r: 0.36 }];
    // the crown: fronds arching out and down from the top
    for (let i = 0; i < 9; i++) {
      const a = i * (Math.PI * 2 / 9);
      blade(g, 0, 0.76, 0, 0.07, 0.36, 1.0 + (i % 2) * 0.18, a, i % 2 ? 0x3f6b2c : 0x4f7d34, 0.12);
      blade(g, Math.sin(a) * 0.2, 0.86, Math.cos(a) * 0.2, 0.05, 0.25, 1.9, a, 0x47732f, 0.12);
    }
    return { g, ao: 0.5, crown: [0, 0.82, 0, 0.3], wood, foliage };
  },
  pohutukawa() {
    const g = new GeoBuilder(), bark = 0x5c4636;
    g.add(tube(0.05, 0.09, 0.42, 6), mat(0, 0, 0, 0, 0, 0.12), bark);
    g.add(tube(0.035, 0.05, 0.32, 5), mat(0.04, 0.3, 0, 0, 0, -0.6), bark);
    // (the trunk leans to -x a little, its top near (-0.05, 0.42); the first bough goes off to the +x puff)
    const wood = [{ a: [0, 0, 0], b: [-0.05, 0.42, 0], r0: 0.09, r1: 0.05 }, { a: [0.04, 0.3, 0], b: [0.22, 0.56, 0], r0: 0.05, r1: 0.035 }];
    // Phase 5: crooked boughs (two pieces, with a kink) out of the trunk's top into the -x, +z and -z puffs and up into
    // the top one, so that no puff floats over the trunk
    const top = [-0.04, 0.38, 0];
    for (const [kx, ky, kz, ex, ey, ez] of [[-0.13, 0.47, 0.03, -0.22, 0.55, -0.04], [0.04, 0.48, 0.1, 0.05, 0.57, 0.22], [-0.08, 0.49, -0.1, -0.04, 0.59, -0.22], [0.03, 0.58, -0.03, 0.02, 0.78, 0.02]]) {
      bough(g, wood, top, [kx, ky, kz], 0.04, 0.03, bark);
      bough(g, wood, [kx, ky, kz], [ex, ey, ez], 0.03, 0.018, bark);
    }
    const green = 0x2f5a2a, green2 = 0x3a6a30, red = 0xc0262a, foliage = [];
    for (const [x, y, z, r] of [[0, 0.62, 0, 0.3], [0.24, 0.56, 0.08, 0.22], [-0.24, 0.55, -0.05, 0.23], [0.05, 0.58, 0.24, 0.2], [-0.04, 0.6, -0.24, 0.21], [0.02, 0.8, 0.02, 0.2]]) {
      g.add(puffG, mat(x, y, z, 0, x * 3, 0, r, r * 0.72, r), green, (f) => (f % 3 === 0 ? red : f % 4 === 1 ? green2 : null));
      foliage.push({ c: [x, y, z], r: [r, r * 0.72, r] });
    }
    return { g, ao: 0.45, crown: [0, 0.62, 0, 0.36], wood, foliage };
  },
  letterbox() {
    const g = new GeoBuilder();
    g.add(box(0.07, 0.78, 0.07).translate(0, 0.39, 0), null, 0x8a6a48);
    // the box: a rounded-top tin drum, lying along the post's front
    g.add(new THREE.CylinderGeometry(0.13, 0.13, 0.42, 10, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2), mat(0, 0.9, 0.04), 0xc8452f);
    g.add(box(0.26, 0.13, 0.42), mat(0, 0.84, 0.04), 0xc8452f);
    g.add(box(0.04, 0.16, 0.012), mat(0.15, 0.96, -0.12), 0xe8d24a);                      // the flag
    return { g, ao: 0.6 };
  },
  roadCone() {
    const g = new GeoBuilder();
    g.add(box(0.5, 0.04, 0.5).translate(0, 0.02, 0), null, 0xe0541c);
    g.add(new THREE.CylinderGeometry(0.035, 0.21, 0.94, 10, 1, true).translate(0, 0.51, 0), null, 0xf06a22);
    // the white reflective band, a ring just proud of the cone
    g.add(new THREE.CylinderGeometry(0.1, 0.128, 0.16, 10, 1, true).translate(0, 0.58, 0), null, 0xf4f2ec);
    return { g, ao: 0.7 };
  },
  torii() {
    // a vermilion gate: two posts, the tie beam (nuki) through them, the top beam (kasagi) with its upturned ends
    const g = new GeoBuilder(), red = 0xc8361f, black = 0x1f1a18;
    for (const x of [-0.42, 0.42]) {
      g.add(tube(0.045, 0.055, 0.9, 10), mat(x, 0, 0), red);
      g.add(tube(0.06, 0.065, 0.06, 10), mat(x, 0, 0), black);
    }
    g.add(box(1.08, 0.06, 0.07), mat(0, 0.72, 0), red);
    const s = new THREE.Shape();
    s.moveTo(-0.66, 0.1); s.quadraticCurveTo(0, -0.02, 0.66, 0.1); s.lineTo(0.62, 0.02); s.quadraticCurveTo(0, -0.08, -0.62, 0.02); s.closePath();
    const kasagi = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1, curveSegments: 8 });
    kasagi.translate(0, 0, -0.05);
    g.add(kasagi, mat(0, 0.9, 0), black);
    g.add(box(1.0, 0.06, 0.09), mat(0, 0.9, 0), red);
    g.add(box(0.05, 0.12, 0.05), mat(0, 0.8, 0), red);                                     // the post between
    return { g, ao: 0.7 };
  },
  stoneLantern() {
    // ishidoro: base, shaft, the fire box with its window, the roof, the jewel on top (a lathe of stone)
    const g = new GeoBuilder(), stone = 0x9a968a, dark = 0x7d7a70;
    const pts = [[0, 0], [0.2, 0], [0.2, 0.06], [0.12, 0.1], [0.07, 0.12], [0.06, 0.45], [0.14, 0.5], [0.14, 0.53], [0, 0.53]].map(([x, y]) => new THREE.Vector2(x, y));
    g.add(new THREE.LatheGeometry(pts, 8), null, stone);
    g.add(box(0.22, 0.18, 0.22), mat(0, 0.62, 0), stone, (f) => (f >= 8 && f < 10 ? 0x3a2e1c : null));    // the window faces +Z
    g.add(new THREE.ConeGeometry(0.24, 0.14, 4, 1).rotateY(Math.PI / 4).translate(0, 0.78, 0), null, dark);
    g.add(puffG, mat(0, 0.88, 0, 0, 0, 0, 0.04, 0.06, 0.04), dark);
    return { g, ao: 0.6 };
  },
  prayerFlags() {
    // two poles and a line of five-colour flags between them, sagging in the middle
    const g = new GeoBuilder(), cols = [0x2a5fb8, 0xf2f0e8, 0xc8302a, 0x2f8a3a, 0xe8c22a];
    for (const x of [-0.7, 0.7]) g.add(tube(0.012, 0.016, 1, 5), mat(x, 0, 0), 0x6a5038);
    for (let i = 0; i < 15; i++) {
      const t = (i + 0.5) / 15, x = -0.7 + t * 1.4, y = 0.95 - Math.sin(t * Math.PI) * 0.22;
      g.add(new THREE.PlaneGeometry(0.07, 0.09), mat(x, y - 0.05, 0, 0, 0.15 * Math.sin(i * 1.7), 0), cols[i % 5]);
    }
    return { g, ao: 0.8, double: true };
  },
};
export const SCENERY_KINDS = Object.keys(MODELS);

/**
 * Bake ambient occlusion into the vertex colours: darker toward the ground (k at the foot, 1 by a third of the way
 * up) and, for a tree, darker toward the middle of its crown (cx, cy, cz, r).
 */
export function bakeAO(geo, k = 0.55, crown = null) {
  const p = geo.attributes.position, c = geo.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    let ao = k + (1 - k) * Math.min(1, Math.max(0, y / 0.33)) ** 0.8;
    if (crown) {
      const d = Math.hypot(p.getX(i) - crown[0], (p.getY(i) - crown[1]) * 1.3, p.getZ(i) - crown[2]) / crown[3];
      ao *= 0.62 + 0.38 * Math.min(1, d);
    }
    c.setXYZ(i, c.getX(i) * ao, c.getY(i) * ao, c.getZ(i) * ao);
  }
  c.needsUpdate = true;
  return geo;
}

/**
 * What a tree kind is made of, scaled as its model is (1 m tall): wood [{ a, b, r0, r1 }] and foliage [{ c, r }] (r a
 * radius, or [rx, ry, rz]). For the tests (flora-visuals.test.mjs); null for a kind that does not note them.
 */
export function sceneryParts(id) {
  const m = MODELS[id] && MODELS[id]();
  if (!m || !m.wood) return null;
  const geo = m.g.build();
  geo.computeBoundingBox();
  const top = geo.boundingBox.max.y || 1, k = 1 / top, v = (p) => p.map((q) => q * k);
  geo.dispose();
  return {
    wood: m.wood.map((w) => ({ a: v(w.a), b: v(w.b), r0: w.r0 * k, r1: w.r1 * k })),
    foliage: m.foliage.map((f) => ({ c: v(f.c), r: Array.isArray(f.r) ? v(f.r) : f.r * k })),
  };
}

const cache = new Map();
/** One kind's model: 1 m tall (its tallest point at 1), feet on y = 0, AO baked. Shared: kept between hills. */
export function sceneryModel(id) {
  if (cache.has(id)) return cache.get(id);
  const m = MODELS[id] && MODELS[id]();
  if (!m) return null;
  const geo = m.g.build();
  geo.computeBoundingBox();
  const top = geo.boundingBox.max.y || 1;
  if (Math.abs(top - 1) > 1e-3) geo.scale(1 / top, 1 / top, 1 / top);
  bakeAO(geo, m.ao, m.crown ? m.crown.map((v) => v / top) : null);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  geo.userData.shared = true;
  geo.userData.double = !!m.double;
  cache.set(id, geo);
  return geo;
}

/** The area's scenery as one group: one InstancedMesh per kind. */
export function buildScenery(terrain, areaId) {
  const group = new THREE.Group();
  group.name = 'scenery3d';
  const M = materials();
  const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let tris = 0;
  for (const kind of placeScenery(terrain, areaId)) {
    const n = kind.items.length / STRIDE;
    const geo = sceneryModel(kind.id);
    if (!n || !geo) continue;
    const mesh = new THREE.InstancedMesh(geo, geo.userData.double ? M.lambertDouble : M.lambert, n);
    mesh.name = 'scenery:' + kind.id;
    mesh.frustumCulled = false;           // (spread over the whole map)
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE, h = kind.items[o + 3];
      q.setFromAxisAngle(up, kind.items[o + 4]);
      m4.compose(p.set(kind.items[o], kind.items[o + 1], kind.items[o + 2]), q, sc.set(h, h, h));
      mesh.setMatrixAt(i, m4);
    }
    mesh.instanceMatrix.needsUpdate = true;
    tris += n * geo.attributes.position.count / 3;
    group.add(mesh);
  }
  group.userData.scenery = group.children.map((c) => ({ id: c.name.slice(8), count: c.count, tris: c.count * c.geometry.attributes.position.count / 3 }));
  group.userData.triangles = tris;
  // (for checks: where the i-th of a kind stands)
  group.userData.at = (id, i = 0) => { const c = group.getObjectByName('scenery:' + id); if (!c || i >= c.count) return null; c.getMatrixAt(i, m4); return new THREE.Vector3().setFromMatrixPosition(m4).toArray(); };
  return group;
}
