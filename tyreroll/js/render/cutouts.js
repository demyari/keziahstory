// Painted cut-outs (assets/manifest.json sprites): each area's own plants and roadside things as picture cards that
// turn to face the camera about their upright, one instanced draw per kind, alpha-tested at 0.35 (no sorting, no
// blending). They dress the land between the modelled things: tufts and flax in the paddocks, cabbage trees and
// punga in the gullies, pohutukawa on the coast, letterboxes and cones by the roads; torii and stone lanterns at Fuji,
// prayer flags at Ghandruk. Scenery only: the tyre goes through them (the things it hits are the modelled props).
//
//   placeCutouts(terrain, areaId, seed) -> [{ id, items: [x, y, z, height, ...] }]   plain numbers
//   buildCutouts(terrain, areaId)       -> THREE.Group (one InstancedMesh per kind; pictures fill in as they load)
//
// Placement is seeded (CLAUDE.md rule 8) and keeps off water, off launch lanes and clear zones, and off the road
// except for the things that belong beside it.
import * as THREE from '../../vendor/three.module.min.js';
import { mulberry32, hashSeed } from '../world/terrain/noise.js';
import { patching } from './shaderPatch.js';
import { loadTexture } from './assets.js';

// n = how many over the whole 2 km map, h = height range (m), where = what ground it wants
const NZ = [
  { id: 'foliage_grass_tuft', n: 1400, h: [0.45, 0.85], where: 'pasture' },
  { id: 'foliage_flax_bush', n: 260, h: [1.2, 2.0], where: 'damp' },
  { id: 'flora_cabbage_tree', n: 120, h: [4, 7], where: 'pasture' },
  { id: 'flora_punga_fern', n: 160, h: [2.5, 4.2], where: 'scrub' },
  { id: 'flora_pohutukawa', n: 70, h: [6, 10], where: 'coast' },
  { id: 'prop_letterbox', n: 30, h: [1.15, 1.35], where: 'roadside' },
  { id: 'prop_road_cone', n: 36, h: [0.7, 0.75], where: 'roadedge' },
];
export const CUTOUT_SETS = Object.freeze({
  awhitu: NZ,
  kenepuru: NZ,
  kumano: [
    { id: 'foliage_grass_tuft', n: 1100, h: [0.45, 0.8], where: 'pasture' },
    { id: 'prop_torii', n: 8, h: [5.5, 7], where: 'roadside' },
    { id: 'prop_stone_lantern', n: 60, h: [1.6, 2.3], where: 'roadside' },
  ],
  ghandruk: [
    { id: 'foliage_grass_tuft', n: 1100, h: [0.45, 0.8], where: 'pasture' },
    { id: 'prop_prayer_flags', n: 40, h: [3.5, 5], where: 'ridge' },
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

// a place beside a road: a random point on a random road, stepped out sideways past its edge by `off` metres
function besideRoad(roads, rnd, off) {
  const r = roads[Math.floor(rnd() * roads.length)];
  const i = Math.floor(rnd() * (r.points.length - 1)), a = r.points[i], b = r.points[i + 1], t = rnd();
  const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, side = rnd() < 0.5 ? -1 : 1;
  const d = (r.width || 5) / 2 + off;
  return [a.x + dx * t - (dz / L) * d * side, a.z + dz * t + (dx / L) * d * side];
}
const ROADSIDE = { roadside: 2.2, roadedge: 0.7 };

/** Where each kind of cut-out stands. Plain numbers; the same seed gives the same places. */
export function placeCutouts(terrain, areaId, seed = terrain.seed) {
  const set = CUTOUT_SETS[areaId] || [];
  const half = (terrain.size || 2048) / 2 - 24, wl = Number.isFinite(terrain.waterLevel) ? terrain.waterLevel : 0;
  const s = {};
  const roads = (terrain.features || []).filter((f) => f.type === 'road' && f.points && f.points.length > 1);
  return set.map((k, ki) => {
    const rnd = mulberry32(hashSeed(seed >>> 0, 7100 + ki));
    const items = [];
    for (let tries = 0; tries < k.n * 14 && items.length < k.n * 4; tries++) {
      const road = ROADSIDE[k.where];
      let x, z;
      if (road != null) { if (!roads.length) break; [x, z] = besideRoad(roads, rnd, road + rnd() * 1.2); }
      else { x = (rnd() * 2 - 1) * half; z = (rnd() * 2 - 1) * half; }
      if (Math.abs(x) > half || Math.abs(z) > half) continue;
      const y = terrain.heightAt(x, z);
      if (!(y > wl + 0.3)) continue;
      terrain.surfaceAt(x, z, s);
      if (road != null ? (s.waterDist <= 1.5 || terrain.slopeAt(x, z) > 0.45) : !wants(k.where, s, terrain.slopeAt(x, z), y, wl)) continue;
      if (blocked(terrain, x, z)) continue;
      items.push(x, y - 0.05, z, k.h[0] + (k.h[1] - k.h[0]) * rnd());
    }
    return { id: k.id, items };
  });
}

// ---------------------------------------------------------------- the meshes (three.js from here on)

// (one card per build: the hill's teardown disposes what it held)
const card = () => new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);     // (pivot: bottom centre)

// turn each card about its upright to face the camera; lit as if it faced the sky, like the grass round it
const BILLBOARD = `
  vec4 tyC = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float tyS = length(instanceMatrix[0].xyz);
  vec3 tyR = vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]);
  tyR = tyR / max(length(tyR), 1e-4);
  vec3 tyW = tyC.xyz + tyR * (transformed.x * tyS) + vec3(0.0, transformed.y * tyS, 0.0);
  vec4 mvPosition = viewMatrix * vec4(tyW, 1.0);
  gl_Position = projectionMatrix * mvPosition;`;

function cutoutMaterial() {
  const m = new THREE.MeshLambertMaterial({ alphaTest: 0.35, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = patching(sh.vertexShader, 'cut-out vertex')
      .after('#include <beginnormal_vertex>', 'objectNormal = vec3(0.0, 1.0, 0.0);')
      .put('#include <project_vertex>', BILLBOARD).src;
  };
  m.customProgramCacheKey = () => 'tyCutout';
  return m;
}

/** The area's cut-outs as one group: one InstancedMesh per kind, each shown once its picture is in. */
export function buildCutouts(terrain, areaId) {
  const group = new THREE.Group();
  group.name = 'cutouts';
  const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  const geo = card();
  for (const kind of placeCutouts(terrain, areaId)) {
    const n = kind.items.length / 4;
    if (!n) continue;
    const mat = cutoutMaterial();
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.name = 'cutout:' + kind.id;
    mesh.frustumCulled = false;           // (spread over the whole map)
    mesh.visible = false;
    for (let i = 0; i < n; i++) {
      const o = i * 4, h = kind.items[o + 3];
      m4.compose(p.set(kind.items[o], kind.items[o + 1], kind.items[o + 2]), q, sc.set(h, h, h));
      mesh.setMatrixAt(i, m4);
    }
    mesh.instanceMatrix.needsUpdate = true;
    loadTexture(kind.id, 'albedo').then((tex) => {
      if (!tex || tex.userData.fallback) return;
      mat.map = tex; mat.needsUpdate = true;
      mesh.visible = true;
    }).catch((e) => console.error(e));
    group.add(mesh);
  }
  group.userData.cutouts = group.children.map((c) => ({ id: c.name.slice(7), count: c.count, shown: () => c.visible }));
  // (for checks: where the i-th of a kind stands)
  group.userData.at = (id, i = 0) => { const c = group.getObjectByName('cutout:' + id); if (!c || i >= c.count) return null; c.getMatrixAt(i, m4); return new THREE.Vector3().setFromMatrixPosition(m4).toArray(); };
  return group;
}
