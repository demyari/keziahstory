// Ramps: a giant ski jump and smaller kickers that can be switched on for any launch spot.
//
// A ramp is part of the surface the tyre rolls on (Terrain.setRamps): where one stands, the terrain's
// heightAt/sample return the ramp's surface, so the tyre physics treats it exactly like ground: no special
// collision code. Each ramp is a curved deck with banked sides and a steep back, so the height is continuous
// everywhere (a tyre coming at it from the side meets a bank, not the inside of a solid).
//
//   const set = new RampSet(terrain, defs)       // defs from rampData.js: [{ kind, x, z, dx, dz, L, W, lip }]
//   terrain.setRamps(set)                        // or null for the plain hill
//   scene.add(set.mesh)                          // built on first use (needs no WebGL to construct)
//
// Shape, in the ramp's own coordinates (s along the direction of travel from the entry, u sideways):
//   deck(s)   = y0 + m0·s + (m1 − m0)·s² / (2L)        0 <= s <= L
//               m0 = the hill's own slope at the entry (so the tyre rolls on without a bump),
//               m1 = the slope at the lip (positive = kicking upward)
//   entry     the deck's near edge follows the real ground across its width and flattens out over the first few metres
//   sides     fall away from the deck's edges at 66°;  back: falls away behind the lip at 68°
//   surface   = max(ground, that)
import * as THREE from '../../vendor/three.module.min.js';
import { GROUNDS } from './grounds.js';
import { trimPatch } from '../render/trim.js';

const K_SIDE = 2.2, K_BACK = 2.5, BLEND = 6, E_STEP = 0.5;
// the launch platform tips forward a little (about 6°), so even a wheel too heavy to push rolls off it by itself
const PLATFORM_SLOPE = -0.1;

/** What the tyre feels on a ramp: a hard, grippy, fast surface. One object per ramp so it can be told apart. */
function rampGround(index, kind) {
  const nm = kind === 'ski' ? 'Ski ramp' : kind === 'launch' ? 'Launch ramp' : 'Ramp';
  return { id: 'ramp', name: nm, label: nm,
    mu: 0.8, rollRes: 0.012, restitution: 0.85, stiffness: 3e6, damping: 1e4, sinkage: 0, drag: 0, isWater: false,
    color: 0xe8eef2, rampIndex: index, rampKind: kind, hint: 'fast and grippy: hold on',
    index: GROUNDS.sealedRoad.index };   // tables indexed by ground (grass, tints) treat it as bare hard surface
}

/** Where the launch ramp stands for a spot and an aim: the thrower stands on its platform, at site.position. */
export function launchRampDef(site, aimYaw = 0, opts = site.launch || {}, level = RAMP_NORMAL) {
  const h = site.heading + aimYaw, k = RAMP_LEVELS[rampLevel(level)];
  return { kind: 'launch', x: site.position.x, z: site.position.z, dx: -Math.sin(h), dz: -Math.cos(h),
    H: (opts.H ?? LAUNCH.H) * k.h, L: (opts.L ?? LAUNCH.L) * k.l, W: opts.W ?? LAUNCH.W, B: opts.B ?? LAUNCH.B, P: opts.P ?? LAUNCH.P };
}
/**
 * How steep the launch ramp is, chosen on the aim screen: its platform stands higher (h times the spot's own height:
 * 1.8 m to 13.8 m) and its slope is shorter (l times), so a steeper ramp sends the tyre off faster. The hill below is
 * hundreds of metres long and does most of the work: from Low to Very steep a car tyre let go is going about a fifth
 * faster 30 m down (tests/rampLevel.test.mjs). Normal is the ramp as it always was.
 * Steeper than normal is just for fun, like the Ramps switch: no medals or records (data/spotMedals.js).
 */
export const RAMP_LEVELS = [
  { id: 'low', name: 'Low', h: 0.3, l: 1 },
  { id: 'gentle', name: 'Gentle', h: 0.65, l: 1 },
  { id: 'normal', name: 'Normal', h: 1, l: 1 },
  { id: 'steep', name: 'Steep', h: 1.6, l: 0.9 },
  { id: 'vsteep', name: 'Very steep', h: 2.3, l: 0.8 },
];
export const RAMP_NORMAL = 2;
/** A ramp level from anything (a saved setting, a URL, the other phone): a whole number 0..4, Normal if it is not one. */
export function rampLevel(v) {
  const byId = typeof v === 'string' ? RAMP_LEVELS.findIndex((l) => l.id === v.trim().toLowerCase()) : -1;
  if (byId >= 0) return byId;
  const n = typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Math.round(Number(v)) : NaN;
  return Number.isFinite(n) ? Math.max(0, Math.min(RAMP_LEVELS.length - 1, n)) : RAMP_NORMAL;
}
/** The usual start ramp: platform H above the hill, B behind the thrower and P in front, then a slope L long. */
export const LAUNCH = { H: 6, L: 20, W: 6.5, B: 2.5, P: 2 };
/** How far in front of the thrower the launch ramp reaches (platform + slope), for keeping other ramps clear of it. */
export const LAUNCH_REACH = LAUNCH.P + LAUNCH.L;
export function launchReach(site) { const o = (site && site.launch) || {}; return (o.P ?? LAUNCH.P) + (o.L ?? LAUNCH.L); }

function buildRamp(terrain, def, index) {
  const W = def.W, hw = W / 2;
  const dl = Math.hypot(def.dx, def.dz) || 1;
  const dx = def.dx / dl, dz = def.dz / dl;
  const G = (s, u) => terrain.groundHeightAt(def.x + dx * s - dz * u, def.z + dz * s + dx * u);
  const kind = def.kind || 'kicker';
  const launch = kind === 'launch';
  const r = { index, kind, launch, area: !!def.area, x: def.x, z: def.z, dx, dz, W, hw, ground: rampGround(index, kind),
    s0: 0, s1: 0, L: def.L, y0: 0, m0: 0, m1: 0, P: 0, yTop: 0, yP: 0, yEnd: 0, mEnd: 0,
    e: null, ne: 0, hMax: 0, sideRun: 0, backRun: 0, lipY: 0, lipHeight: 0, minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
  let deck;
  if (launch) {
    // a flat platform H above the hill (from B behind the thrower to P in front), then a slope down to the ground
    r.P = def.P; r.s0 = -def.B; r.s1 = def.P + def.L;
    r.yTop = G(0, 0) + def.H;
    r.yEnd = G(r.s1, 0);
    r.mEnd = (G(r.s1 + 3, 0) - G(r.s1 - 3, 0)) / 6;
    r.yP = r.yTop + PLATFORM_SLOPE * r.P;               // height where the platform ends and the slope begins
    deck = (s) => {
      if (s <= r.P) return r.yTop + PLATFORM_SLOPE * s;
      const t = (s - r.P) / r.L, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * r.yP + (t3 - 2 * t2 + t) * r.L * PLATFORM_SLOPE + (-2 * t3 + 3 * t2) * r.yEnd + (t3 - t2) * r.L * r.mEnd;
    };
  } else {
    r.s0 = 0; r.s1 = def.L;
    r.y0 = G(0, 0);
    // the hill's slope along the ramp at the entry (averaged, so one bump does not tilt the whole ramp)
    r.m0 = (G(6, 0) - G(-6, 0)) / 12;
    r.m1 = def.lip;
    deck = (s) => r.y0 + r.m0 * s + (r.m1 - r.m0) * s * s / (2 * r.L);
  }
  // the real ground across the edge where the deck meets the hill (the entry of a kicker, the foot of the launch
  // ramp), relative to the centre: the deck follows it there and flattens out over a few metres
  const sJoin = launch ? r.s1 : 0, yJoin = launch ? r.yEnd : r.y0;
  r.ne = Math.round(W / E_STEP) + 1;
  r.e = new Float32Array(r.ne);
  for (let i = 0; i < r.ne; i++) r.e[i] = G(sJoin, -hw + i * E_STEP) - yJoin;
  // how high it stands above the hill all around it (which may slope sideways and keeps falling away), to size the
  // banks so they always run out into the ground and never end in a step
  let hMax = 0.5;
  for (let pass = 0; pass < 3; pass++) {
    const sr = hMax / K_SIDE, br = hMax / K_BACK;
    const a = launch ? r.s0 - br - 1 : r.s0, b = launch ? r.s1 : r.s1 + br + 1;
    for (let s = a; s <= b; s += 1) for (const u of [-hw - sr - 1, -hw, 0, hw, hw + sr + 1]) {
      hMax = Math.max(hMax, deck(Math.max(r.s0, Math.min(r.s1, s))) - G(s, u) + 1.5);
    }
  }
  r.hMax = hMax; r.sideRun = hMax / K_SIDE; r.backRun = hMax / K_BACK;
  r.lipY = launch ? r.yTop : deck(r.L);
  r.lipHeight = launch ? def.H : deck(r.L) - G(r.L, 0);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const sA = launch ? r.s0 - r.backRun - 0.5 : -0.5, sB = launch ? r.s1 + 0.5 : r.s1 + r.backRun + 0.5;
  for (const s of [sA, sB]) for (const u of [-hw - r.sideRun - 0.5, hw + r.sideRun + 0.5]) {
    const x = def.x + dx * s - dz * u, z = def.z + dz * s + dx * u;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  r.minX = minX; r.maxX = maxX; r.minZ = minZ; r.maxZ = maxZ;
  return r;
}

// scratch result of evalRamp
const EV = { y: 0, ds: 0, du: 0, deck: false };

/** The ramp's own surface at ramp coordinates (s, u): EV.y, its slopes EV.ds / EV.du, and whether that is the deck. */
function evalRamp(r, s, u) {
  const launch = r.launch;
  if (u < -r.hw - r.sideRun || u > r.hw + r.sideRun || (launch ? (s > r.s1 || s < r.s0 - r.backRun) : (s < 0 || s > r.s1 + r.backRun))) { EV.y = -Infinity; return EV; }
  const sc = s < r.s0 ? r.s0 : s > r.s1 ? r.s1 : s;
  const uc = u < -r.hw ? -r.hw : u > r.hw ? r.hw : u;
  let y, ds = 0, du = 0;
  if (launch) {
    if (sc <= r.P) { y = r.yTop + PLATFORM_SLOPE * sc; if (s >= r.s0) ds = PLATFORM_SLOPE; }
    else {
      const t = (sc - r.P) / r.L, t2 = t * t, t3 = t2 * t;
      y = (2 * t3 - 3 * t2 + 1) * r.yP + (t3 - 2 * t2 + t) * r.L * PLATFORM_SLOPE + (-2 * t3 + 3 * t2) * r.yEnd + (t3 - t2) * r.L * r.mEnd;
      ds = ((6 * t2 - 6 * t) * (r.yP - r.yEnd)) / r.L + (3 * t2 - 4 * t + 1) * PLATFORM_SLOPE + (3 * t2 - 2 * t) * r.mEnd;
    }
  } else {
    y = r.y0 + r.m0 * sc + (r.m1 - r.m0) * sc * sc / (2 * r.L);
    if (s <= r.s1) ds = r.m0 + (r.m1 - r.m0) * sc / r.L;
  }
  // where the deck meets the hill it follows the real ground across its width, flattening out over BLEND metres
  const d = launch ? r.s1 - sc : sc;                      // distance along the deck from that edge
  if (d < BLEND) {
    const t = d / BLEND, f = 1 - t * t * (3 - 2 * t), fp = (launch ? 6 : -6) * t * (1 - t) / BLEND;
    const q = (uc + r.hw) / E_STEP, i = Math.min(r.ne - 2, q | 0), a = q - i;
    const ev = r.e[i] + (r.e[i + 1] - r.e[i]) * a;
    y += ev * f;
    if (s >= r.s0 && s <= r.s1) ds += ev * fp;
    if (u === uc) du = (r.e[i + 1] - r.e[i]) / E_STEP * f;
  }
  if (launch) { if (s < r.s0) { y -= (r.s0 - s) * K_BACK; ds = K_BACK; } }
  else if (s > r.s1) { y -= (s - r.s1) * K_BACK; ds = -K_BACK; }
  if (u !== uc) { const over = u < 0 ? -r.hw - u : u - r.hw; y -= over * K_SIDE; du = u < 0 ? K_SIDE : -K_SIDE; }
  EV.y = y; EV.ds = ds; EV.du = du; EV.deck = s >= r.s0 && s <= r.s1 && u === uc;
  return EV;
}

/**
 * The jumps that are part of a place itself (terrain features of type 'kicker': built into the hill, there on every
 * throw whether Ramps is on or not). Any that would stand where one of `stage` (the spot's own ramps) stands is left
 * out, so the two never overlap. Each comes back marked `area`, which keeps it at the end of a RampSet's list.
 */
export function areaRampDefs(terrain, stage = []) {
  const out = [];
  for (const f of (terrain && terrain.features) || []) {
    if (f.type !== 'kicker') continue;
    const L = f.L || 7, mx = f.x + f.dx * L / 2, mz = f.z + f.dz * L / 2;
    if (stage.some((s) => Math.hypot(s.x + s.dx * (s.L || 10) / 2 - mx, s.z + s.dz * (s.L || 10) / 2 - mz) < (s.L || 10) / 2 + L / 2 + 8)) continue;
    out.push({ kind: f.kind || 'kicker', x: f.x, z: f.z, dx: f.dx, dz: f.dz, L, W: f.W || 7, lip: f.lip ?? 0.4, area: true });
  }
  return out;
}

const NONE = [];
// The place's own ramps are the same whichever spot is picked: built (and drawn) once per place and kept here, so a
// spot change only rebuilds the launch ramp and the stage's few (review 1.29: 210 kickers rebuilt on every preview)
const AREA_CACHE = { terrain: null, key: '', ramps: null, tiles: null };
/** Let the kept ramps of the place go (main.js, on leaving a place: they hold its terrain and their tiles' buffers). */
export function clearAreaRamps() {
  if (AREA_CACHE.tiles) for (const m of AREA_CACHE.tiles) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); }
  Object.assign(AREA_CACHE, { terrain: null, key: '', ramps: null, tiles: null });
}
const areaKeyOf = (defs) => defs.map((d) => `${d.kind},${d.x},${d.z},${d.dx},${d.dz},${d.L},${d.W},${d.lip}`).join('|');
const GRID = 32, GRID_OFF = 1200, GRID_N = 75;    // (the area ramps are looked up by 32 m cell: there can be a hundred)

export class RampSet {
  constructor(terrain, defs = []) {
    this.terrain = terrain;
    this.defs = defs.slice();
    // the place's own ramps (always last): found through a grid of cells; the others (the launch ramp, the stage's) are few
    this.firstArea = defs.findIndex((d) => d.area);
    if (this.firstArea < 0) this.firstArea = defs.length;
    for (let k = this.firstArea; k < defs.length; k++) if (!defs[k].area) throw new Error('RampSet: the place\'s own ramps must come last');
    const area = defs.slice(this.firstArea), akey = area.length ? areaKeyOf(area) : '';
    this.areaKey = akey;
    let own = null;
    if (akey && AREA_CACHE.terrain === terrain && AREA_CACHE.key === akey) own = AREA_CACHE.ramps;
    else if (akey) {
      own = area.map((d, k) => buildRamp(terrain, d, this.firstArea + k));
      if (AREA_CACHE.tiles) for (const m of AREA_CACHE.tiles) m.geometry.dispose();
      Object.assign(AREA_CACHE, { terrain, key: akey, ramps: own, tiles: null });
    }
    this.ramps = defs.slice(0, this.firstArea).map((d, i) => buildRamp(terrain, d, i));
    // (a kept ramp takes its place in this set: its index, and the ground the tyre feels on it, which names it to the
    // scoring; review 2, 1.29: a different number of launch ramps ahead of it had it score as another ramp)
    if (own) own.forEach((r, k) => { r.index = r.ground.rampIndex = this.firstArea + k; this.ramps.push(r); });
    this.count = this.ramps.length;
    this.loose = this.ramps.slice(0, this.firstArea);
    this.cells = null;
    if (this.firstArea < this.count) {
      this.cells = new Map();
      for (let k = this.firstArea; k < this.count; k++) {
        const r = this.ramps[k];
        const i0 = Math.floor((r.minX + GRID_OFF) / GRID), i1 = Math.floor((r.maxX + GRID_OFF) / GRID);
        const j0 = Math.floor((r.minZ + GRID_OFF) / GRID), j1 = Math.floor((r.maxZ + GRID_OFF) / GRID);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
          const key = j * GRID_N + i;
          if (!this.cells.has(key)) this.cells.set(key, []);
          this.cells.get(key).push(r);
        }
      }
    }
    this._mesh = null;
  }

  /** The area ramps whose bounds may hold (x, z), or an empty list. */
  _cell(x, z) {
    if (this.cells === null) return NONE;
    const i = Math.floor((x + GRID_OFF) / GRID), j = Math.floor((z + GRID_OFF) / GRID);
    return this.cells.get(j * GRID_N + i) || NONE;
  }

  /** Replace one ramp (the launch ramp swivelling with the aim): rebuilds just that ramp's surface and model. */
  update(index, def) {
    if (index < 0 || index >= this.count) return;
    this.defs[index] = def;
    this.ramps[index] = buildRamp(this.terrain, def, index);
    if (index < this.firstArea) this.loose[index] = this.ramps[index];
    if (this._mesh) {
      const old = this._mesh.children[index];
      const fresh = buildRampMesh(this, this.ramps[index]);
      this._mesh.children[index] = fresh; fresh.parent = this._mesh;
      if (old) { old.parent = null; old.geometry.dispose(); }
    }
  }

  /**
   * For working out a throw without moving what is drawn: put the shape of ramp `index` as `def` would make it into the
   * surface (the mesh stays as it is) and get back what was there, to hand to putShape again afterwards.
   */
  shapeFor(index, def) { return buildRamp(this.terrain, def, index); }
  putShape(index, shape) {
    if (index < 0 || index >= this.count) return null;
    const was = this.ramps[index];
    this.ramps[index] = shape;
    if (index < this.firstArea) this.loose[index] = shape;
    return was;
  }

  /** Surface height given the ground height g at (x, z). */
  heightAt(x, z, g) {
    for (let pass = 0; pass < 2; pass++) {
      const list = pass === 0 ? this.loose : this._cell(x, z);
      for (let k = 0; k < list.length; k++) {
        const r = list[k];
        if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
        const px = x - r.x, pz = z - r.z;
        const y = evalRamp(r, px * r.dx + pz * r.dz, -px * r.dz + pz * r.dx).y;
        if (y > g) g = y;
      }
    }
    return g;
  }

  /** Adjust a ground sample in place (out.h, normal, ground) where a ramp stands above the ground. */
  sample(x, z, out) {
    for (let pass = 0; pass < 2; pass++) {
    const list = pass === 0 ? this.loose : this._cell(x, z);
    for (let k = 0; k < list.length; k++) {
      const r = list[k];
      if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
      const px = x - r.x, pz = z - r.z;
      const ev = evalRamp(r, px * r.dx + pz * r.dz, -px * r.dz + pz * r.dx);
      if (ev.y > out.h) {
        out.h = ev.y;
        const gx = ev.ds * r.dx - ev.du * r.dz, gz = ev.ds * r.dz + ev.du * r.dx;
        const inv = 1 / Math.sqrt(gx * gx + gz * gz + 1);
        out.nx = -gx * inv; out.ny = inv; out.nz = -gz * inv;
        out.ground = r.ground;
        out.waterY = -Infinity;
        out.rough = 0;
      }
    }
    }
    return out;
  }

  /** Index of the ramp whose deck is under (x, z), or -1. */
  rampAt(x, z) {
    for (let pass = 0; pass < 2; pass++) for (const r of pass === 0 ? this.loose : this._cell(x, z)) {
      if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
      const px = x - r.x, pz = z - r.z;
      const ev = evalRamp(r, px * r.dx + pz * r.dz, -px * r.dz + pz * r.dx);
      if (ev.deck && ev.y >= this.terrain.groundHeightAt(x, z)) return r.index;
    }
    return -1;
  }

  /** Whether the ramps throw a shadow in the live shadow map (they are baked as well; main.js setupShadows). */
  setCastShadow(on) {
    this.castShadow = !!on;
    if (this._mesh) for (const c of this._mesh.children) c.castShadow = this.castShadow;
  }

  get mesh() {
    if (!this._mesh) {
      this._mesh = new THREE.Group();
      this._mesh.name = 'ramps';
      for (let k = 0; k < this.firstArea; k++) this._mesh.add(buildRampMesh(this, this.ramps[k]));
      // (the place's own ramps: one mesh for each 500 m square of the map, so those out of sight are not drawn; built
      // once per place and shared by every set made for it)
      if (this.areaKey) {
        if (!(AREA_CACHE.key === this.areaKey && AREA_CACHE.tiles)) {
          const tiles = new Map();
          for (let k = this.firstArea; k < this.count; k++) {
            const r = this.ramps[k], key = Math.floor((r.x + 1000) / 500) * 8 + Math.floor((r.z + 1000) / 500);
            if (!tiles.has(key)) tiles.set(key, []);
            tiles.get(key).push(r);
          }
          const made = [...tiles.values()].map((list) => buildRampMesh(this, list));
          if (AREA_CACHE.key === this.areaKey) AREA_CACHE.tiles = made;
          for (const m of made) this._mesh.add(m);
        } else for (const m of AREA_CACHE.tiles) { m.castShadow = !!this.castShadow; this._mesh.add(m); }
      }
    }
    return this._mesh;
  }

  get triangles() { let n = 0; for (const c of this.mesh.children) n += c.userData.triangles || 0; return n; }

  dispose() {
    // (the place's own ramps' meshes are shared: kept for the next set, freed when the place changes)
    if (this._mesh) for (const c of [...this._mesh.children]) { if (AREA_CACHE.tiles && AREA_CACHE.tiles.includes(c)) { this._mesh.remove(c); continue; } c.geometry.dispose(); }
    if (_mat) { /* shared material: kept */ }
    this._mesh = null;
  }
}

// ---------------------------------------------------------------------------------------------- drawing

const C = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const SNOW = C(0xf1f5f8), SNOW_SHADE = C(0xd9e4ec), TRACK = C(0x2f7fd0), LIP = C(0xe2341d), PLY = C(0xc9a26a), PLY_DARK = C(0xa8834f),
  CHEVRON = C(0xff7a14), TIMBER = C(0x5b4632), TIMBER_LIGHT = C(0x7a6248), STEEL = C(0x5f6b74), STEEL_LIGHT = C(0x8794a0),
  DECK = C(0x4d565e), DECK_LIGHT = C(0x69747d);

let _mat = null;
function rampMaterial() {
  if (!_mat) {
    _mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    // painted ply: the trim sheet's painted boards under the ramp's own colours (render/trim.js)
    _mat.onBeforeCompile = (sh) => trimPatch(sh, 'ramps', { band: 'painted', k: 0.75 });
    _mat.customProgramCacheKey = () => 'tyRampTrim';
  }
  return _mat;
}

/** One ramp's model, or (given a list) all of them in one. */
function buildRampMesh(set, rs) {
  const pos = [], col = [], idx = [];
  const T = set.terrain;
  const LIFT = 0.02;      // (the terrain's close-up patch draws the plain hill, so the ramp is drawn only here)
  const vert = (x, y, z, c) => { pos.push(x, y, z); col.push(c[0], c[1], c[2]); return pos.length / 3 - 1; };
  const quad = (a, b, c, d) => { idx.push(a, b, c, a, c, d); };
  const list = Array.isArray(rs) ? rs : [rs], r0 = list[0];
  for (const r of list) {
    const ski = r.kind === 'ski', launch = r.launch;
    const world = (s, u, y, c) => vert(r.x + r.dx * s - r.dz * u, y, r.z + r.dz * s + r.dx * u, c);
    const len = r.s1 - r.s0;
    // (a place's own ramps, a hundred or more of them, are drawn coarser: about 90 triangles each)
    const ns = r.area ? Math.max(6, Math.round(len / 1.4)) : Math.max(8, Math.round(len / (ski || launch ? 1 : 0.75)));
    const nu = r.area ? 4 : 8;
    // ---- deck
    const deckColour = (s, u) => {
      const fu = Math.abs(u) / r.hw;
      if (ski) {
        if (s > r.L - 1.6) return LIP;                               // red take-off band
        if (fu > 0.86) return TRACK;                                 // blue edges
        if (Math.abs(fu - 0.33) < 0.05) return SNOW_SHADE;           // the two ski tracks
        return SNOW;
      }
      if (launch) {
        // steel start deck: a platform to stand on, yellow edges, arrows pointing down the slope
        if (fu > 0.88) return CHEVRON;
        if (s < r.P) return (Math.floor(s + 10) + Math.floor((u + 10) * 1.2)) % 2 ? DECK : DECK_LIGHT;
        const band = ((s - r.P - fu * 1.6) % 3 + 3) % 3;
        return band < 0.8 ? CHEVRON : DECK_LIGHT;
      }
      // kickers: plywood with orange chevrons pointing up the ramp
      const band = ((s + (1 - fu) * 1.4) % 2.4 + 2.4) % 2.4;
      if (s > r.L - 0.7) return LIP;
      return band < 0.9 && s > 1 ? CHEVRON : (fu > 0.9 ? PLY_DARK : PLY);
    };
    const rows = [];
    for (let i = 0; i <= ns; i++) {
      const s = r.s0 + (i / ns) * len, row = [];
      for (let j = 0; j <= nu; j++) {
        const u = -r.hw + (j / nu) * r.W;
        const ev = evalRamp(r, s, u);
        const g = T.groundHeightAt(r.x + r.dx * s - r.dz * u, r.z + r.dz * s + r.dx * u);
        row.push([s, u, Math.max(ev.y, g) + LIFT]);
      }
      rows.push(row);
    }
    // flat-shaded coloured cells: each quad gets its own vertices
    for (let i = 0; i < ns; i++) for (let j = 0; j < nu; j++) {
      const a = rows[i][j], b = rows[i][j + 1], c = rows[i + 1][j + 1], d = rows[i + 1][j];
      const cc = deckColour((a[0] + d[0]) / 2, (a[1] + b[1]) / 2);
      quad(world(a[0], a[1], a[2], cc), world(d[0], d[1], d[2], cc), world(c[0], c[1], c[2], cc), world(b[0], b[1], b[2], cc));
    }
    const dark = ski || launch ? STEEL : TIMBER, light = ski || launch ? STEEL_LIGHT : TIMBER_LIGHT;
    // ---- sides: from each deck edge down the bank to where it meets the hill (drawn as a framed wall)
    const foot = (s, sign) => {
      let o = 0;
      for (; o < r.sideRun + 0.5; o += 0.25) {
        const u = sign * (r.hw + o), y = evalRamp(r, s, u).y;
        const g = T.groundHeightAt(r.x + r.dx * s - r.dz * u, r.z + r.dz * s + r.dx * u);
        if (!(y > g)) return [u, g - 0.15];
      }
      const u = sign * (r.hw + o);
      return [u, evalRamp(r, s, u).y];
    };
    for (const sign of [-1, 1]) {
      let prevTop = null, prevFoot = null;
      for (let i = 0; i <= ns; i++) {
        const s = r.s0 + (i / ns) * len, top = rows[i][sign < 0 ? 0 : nu], ft = foot(s, sign);
        if (prevTop) {
          const cTop = i % 3 === 0 ? light : dark;
          const a = world(prevTop[0], prevTop[1], prevTop[2], cTop), b = world(top[0], top[1], top[2], cTop);
          const c = world(s, ft[0], ft[1], dark), d = world(prevFoot.s, prevFoot.u, prevFoot.y, dark);
          if (sign < 0) quad(a, b, c, d); else quad(a, d, c, b);
        }
        prevTop = top; prevFoot = { s, u: ft[0], y: ft[1] };
      }
    }
    // ---- back: the steep bank behind the lip of a kicker, or behind the platform of the launch ramp
    {
      const sEdge = launch ? r.s0 : r.s1, dir = launch ? -1 : 1, row = rows[launch ? 0 : ns];
      let prev = null;
      for (let j = 0; j <= nu; j++) {
        const u = -r.hw + (j / nu) * r.W, top = row[j];
        let o = 0, fy = top[2];
        for (; o < r.backRun + 0.5; o += 0.25) {
          const sx = sEdge + dir * o, y = evalRamp(r, sx, u).y;
          const g = T.groundHeightAt(r.x + r.dx * sx - r.dz * u, r.z + r.dz * sx + r.dx * u);
          if (!(y > g)) { fy = g - 0.15; break; }
          fy = y;
        }
        const cur = { u, top: top[2], fs: sEdge + dir * o, fy };
        if (prev) {
          const cTop = j % 2 ? light : dark;
          quad(world(sEdge, prev.u, prev.top, cTop), world(prev.fs, prev.u, prev.fy, dark), world(cur.fs, cur.u, cur.fy, dark), world(sEdge, cur.u, cur.top, cTop));
        }
        prev = cur;
      }
    }
    // ---- flags so it can be found from a distance: at the lip of a kicker, at the front of the launch platform
    for (const sign of [-1, 1]) {
      const fi = launch ? Math.round(((r.P - r.s0) / len) * ns) : ns;
      const top = rows[fi][sign < 0 ? 0 : nu];
      const h = ski ? 7 : launch ? 4.5 : 3.2, w = ski ? 0.14 : 0.08;
      const baseY = top[2], sAt = top[0] - 0.3;
      const p = (ds, du, y, c) => world(sAt + ds, sign * (r.hw + 0.2) + du, y, c);
      quad(p(-w, 0, baseY, STEEL_LIGHT), p(w, 0, baseY, STEEL_LIGHT), p(w, 0, baseY + h, STEEL_LIGHT), p(-w, 0, baseY + h, STEEL_LIGHT));
      quad(p(0, -w, baseY, STEEL), p(0, w, baseY, STEEL), p(0, w, baseY + h, STEEL), p(0, -w, baseY + h, STEEL));
      const fc = ski ? LIP : CHEVRON, fl = ski ? 2.6 : 1.3, fh = ski ? 1.5 : 0.8;
      quad(p(0, 0, baseY + h - fh, fc), p(-fl, 0, baseY + h - fh * 0.5, fc), p(0, 0, baseY + h, fc), p(0, 0, baseY + h, fc));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, rampMaterial());
  mesh.name = r0.area ? 'ramps-area' : 'ramp-' + r0.kind;
  mesh.castShadow = !!set.castShadow;     // (into the live shadow box at the top detail level: setCastShadow)
  mesh.receiveShadow = true;
  mesh.userData.triangles = idx.length / 3;
  return mesh;
}

/**
 * Two players side by side: does the other player's launch ramp need building again, from what their phone just said
 * (sample: { a: aim or NaN, rl: level or -1 }), what was last heard (ghost: { aim, rl }) and their stand as built
 * ({ level }, or null when there is none)?
 */
export function theirRampChanged(sample, ghost, stand) {
  if (!stand) return false;
  // (against the stand as built, not only what was last heard: the stand can be built from a level left over from
  // an earlier round, and what was last heard put back to Normal since)
  return (sample.a === sample.a && sample.a !== ghost.aim) || (sample.rl >= 0 && (sample.rl !== ghost.rl || sample.rl !== stand.level));
}
