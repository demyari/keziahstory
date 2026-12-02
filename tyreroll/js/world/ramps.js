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
//   sides     fall away from the deck's edges at 50°;  back: falls away behind the lip at 68°
//   surface   = max(ground, that)
import * as THREE from '../../vendor/three.module.min.js';
import { GROUNDS } from './grounds.js';

const K_SIDE = 1.2, K_BACK = 2.5, BLEND = 6, E_STEP = 0.5;

/** What the tyre feels on a ramp: a hard, grippy, fast surface. One object per ramp so it can be told apart. */
function rampGround(index, kind) {
  return { id: 'ramp', name: kind === 'ski' ? 'Ski ramp' : 'Ramp', label: kind === 'ski' ? 'Ski ramp' : 'Ramp',
    mu: 0.8, rollRes: 0.012, restitution: 0.85, stiffness: 3e6, damping: 1e4, sinkage: 0, drag: 0, isWater: false,
    color: 0xe8eef2, rampIndex: index, rampKind: kind, hint: 'fast and grippy: hold on',
    index: GROUNDS.sealedRoad.index };   // tables indexed by ground (grass, tints) treat it as bare hard surface
}

function buildRamp(terrain, def, index) {
  const L = def.L, W = def.W, hw = W / 2;
  const dl = Math.hypot(def.dx, def.dz) || 1;
  const dx = def.dx / dl, dz = def.dz / dl;
  const G = (s, u) => terrain.groundHeightAt(def.x + dx * s - dz * u, def.z + dz * s + dx * u);
  const y0 = G(0, 0);
  // the hill's slope along the ramp at the entry (averaged, so one bump does not tilt the whole ramp)
  const m0 = (G(6, 0) - G(-6, 0)) / 12;
  const m1 = def.lip;
  // the real ground across the entry edge, relative to the centre
  const ne = Math.round(W / E_STEP) + 1;
  const e = new Float32Array(ne);
  for (let i = 0; i < ne; i++) e[i] = G(0, -hw + i * E_STEP) - y0;
  const deck = (s) => y0 + m0 * s + (m1 - m0) * s * s / (2 * L);
  // how high it stands above the hill, to size the footprint of the banks
  // (measured against the hill all around it, which keeps falling away behind the lip and may slope sideways,
  //  so the banks always run out into the ground and never end in a step)
  let hMax = 0.5;
  for (let pass = 0; pass < 3; pass++) {
    const sr = hMax / K_SIDE, br = hMax / K_BACK;
    for (let s = 0; s <= L + br + 1; s += 1) for (const u of [-hw - sr - 1, -hw, 0, hw, hw + sr + 1]) {
      hMax = Math.max(hMax, deck(Math.min(s, L)) - G(s, u) + 1.5);
    }
  }
  const sideRun = hMax / K_SIDE, backRun = hMax / K_BACK;
  const r = { index, kind: def.kind || 'kicker', x: def.x, z: def.z, dx, dz, L, W, hw, y0, m0, m1, e, ne, hMax, sideRun, backRun,
    lipY: deck(L), lipHeight: deck(L) - G(L, 0), ground: rampGround(index, def.kind || 'kicker'),
    // world-space bounding box of everything the ramp can affect
    minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of [-0.5, L + backRun + 0.5]) for (const u of [-hw - sideRun - 0.5, hw + sideRun + 0.5]) {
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
  if (s < 0 || s > r.L + r.backRun || u < -r.hw - r.sideRun || u > r.hw + r.sideRun) { EV.y = -Infinity; return EV; }
  const sc = s < r.L ? s : r.L;
  const uc = u < -r.hw ? -r.hw : u > r.hw ? r.hw : u;
  // deck curve
  let y = r.y0 + r.m0 * sc + (r.m1 - r.m0) * sc * sc / (2 * r.L);
  let ds = s < r.L ? r.m0 + (r.m1 - r.m0) * sc / r.L : 0;
  let du = 0;
  // entry: follow the real ground across the width, flattening out over the first BLEND metres
  if (sc < BLEND) {
    const t = sc / BLEND, f = 1 - t * t * (3 - 2 * t), fp = -6 * t * (1 - t) / BLEND;
    const q = (uc + r.hw) / E_STEP, i = Math.min(r.ne - 2, q | 0), a = q - i;
    const ev = r.e[i] + (r.e[i + 1] - r.e[i]) * a;
    y += ev * f;
    if (s < r.L) ds += ev * fp;
    if (u === uc) du = (r.e[i + 1] - r.e[i]) / E_STEP * f;
  }
  if (s > r.L) { y -= (s - r.L) * K_BACK; ds = -K_BACK; }
  if (u !== uc) { const over = u < 0 ? -r.hw - u : u - r.hw; y -= over * K_SIDE; du = u < 0 ? K_SIDE : -K_SIDE; }
  EV.y = y; EV.ds = ds; EV.du = du; EV.deck = s <= r.L && u === uc;
  return EV;
}

export class RampSet {
  constructor(terrain, defs = []) {
    this.terrain = terrain;
    this.ramps = defs.map((d, i) => buildRamp(terrain, d, i));
    this.count = this.ramps.length;
    this._mesh = null;
  }

  /** Surface height given the ground height g at (x, z). */
  heightAt(x, z, g) {
    const list = this.ramps;
    for (let k = 0; k < list.length; k++) {
      const r = list[k];
      if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
      const px = x - r.x, pz = z - r.z;
      const y = evalRamp(r, px * r.dx + pz * r.dz, -px * r.dz + pz * r.dx).y;
      if (y > g) g = y;
    }
    return g;
  }

  /** Adjust a ground sample in place (out.h, normal, ground) where a ramp stands above the ground. */
  sample(x, z, out) {
    const list = this.ramps;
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
    return out;
  }

  /** Index of the ramp whose deck is under (x, z), or -1. */
  rampAt(x, z) {
    for (const r of this.ramps) {
      if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
      const px = x - r.x, pz = z - r.z;
      const ev = evalRamp(r, px * r.dx + pz * r.dz, -px * r.dz + pz * r.dx);
      if (ev.deck && ev.y >= this.terrain.groundHeightAt(x, z)) return r.index;
    }
    return -1;
  }

  get mesh() {
    if (!this._mesh) this._mesh = buildMesh(this);
    return this._mesh;
  }

  dispose() {
    if (this._mesh) this._mesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    this._mesh = null;
  }
}

// ---------------------------------------------------------------------------------------------- drawing

const C = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const SNOW = C(0xf1f5f8), SNOW_SHADE = C(0xd9e4ec), TRACK = C(0x2f7fd0), LIP = C(0xe2341d), PLY = C(0xc9a26a), PLY_DARK = C(0xa8834f),
  CHEVRON = C(0xff7a14), TIMBER = C(0x5b4632), TIMBER_LIGHT = C(0x7a6248), STEEL = C(0x5f6b74), STEEL_LIGHT = C(0x8794a0);

function buildMesh(set) {
  const pos = [], col = [], idx = [];
  const T = set.terrain;
  const LIFT = 0.07;      // the drawn ramp sits just above the surface the physics uses, so the ground never shows through
  const vert = (x, y, z, c) => { pos.push(x, y, z); col.push(c[0], c[1], c[2]); return pos.length / 3 - 1; };
  const quad = (a, b, c, d) => { idx.push(a, b, c, a, c, d); };
  for (const r of set.ramps) {
    const ski = r.kind === 'ski';
    const world = (s, u, y, c) => vert(r.x + r.dx * s - r.dz * u, y, r.z + r.dz * s + r.dx * u, c);
    const ns = Math.max(8, Math.round(r.L / (ski ? 1 : 0.75)));
    const nu = 8;
    // ---- deck
    const deckColour = (s, u) => {
      const fu = Math.abs(u) / r.hw;
      if (ski) {
        if (s > r.L - 1.6) return LIP;                               // red take-off band
        if (fu > 0.86) return TRACK;                                 // blue edges
        if (Math.abs(fu - 0.33) < 0.05) return SNOW_SHADE;           // the two ski tracks
        return SNOW;
      }
      // kickers: plywood with orange chevrons pointing up the ramp
      const band = ((s + (1 - fu) * 1.4) % 2.4 + 2.4) % 2.4;
      if (s > r.L - 0.7) return LIP;
      return band < 0.9 && s > 1 ? CHEVRON : (fu > 0.9 ? PLY_DARK : PLY);
    };
    const rows = [];
    for (let i = 0; i <= ns; i++) {
      const s = (i / ns) * r.L, row = [];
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
    // ---- sides: from each deck edge down the bank to where it meets the hill (drawn as a framed wall)
    const foot = (s, sign) => {
      // walk outward until the bank reaches the ground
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
        const s = (i / ns) * r.L, top = rows[i][sign < 0 ? 0 : nu], ft = foot(s, sign);
        if (prevTop) {
          const stripe = (i % 3 === 0);
          const cTop = ski ? (stripe ? STEEL_LIGHT : STEEL) : (stripe ? TIMBER_LIGHT : TIMBER);
          const cBot = ski ? STEEL : TIMBER;
          const a = world(prevTop[0], prevTop[1], prevTop[2], cTop), b = world(top[0], top[1], top[2], cTop);
          const c = world(s, ft[0], ft[1], cBot), d = world(prevFoot.s, prevFoot.u, prevFoot.y, cBot);
          if (sign < 0) quad(a, b, c, d); else quad(a, d, c, b);
        }
        prevTop = top; prevFoot = { s, u: ft[0], y: ft[1] };
      }
    }
    // ---- back: from the lip down behind it
    {
      let prev = null;
      for (let j = 0; j <= nu; j++) {
        const u = -r.hw + (j / nu) * r.W, top = rows[ns][j];
        let o = 0, fy = top[2];
        for (; o < r.backRun + 0.5; o += 0.25) {
          const y = evalRamp(r, r.L + o, u).y;
          const g = T.groundHeightAt(r.x + r.dx * (r.L + o) - r.dz * u, r.z + r.dz * (r.L + o) + r.dx * u);
          if (!(y > g)) { fy = g - 0.15; break; }
          fy = y;
        }
        const cur = { u, top: top[2], fs: r.L + o, fy };
        if (prev) {
          const cTop = j % 2 ? (ski ? STEEL_LIGHT : TIMBER_LIGHT) : (ski ? STEEL : TIMBER), cBot = ski ? STEEL : TIMBER;
          quad(world(r.L, prev.u, prev.top, cTop), world(prev.fs, prev.u, prev.fy, cBot), world(cur.fs, cur.u, cur.fy, cBot), world(r.L, cur.u, cur.top, cTop));
        }
        prev = cur;
      }
    }
    // ---- flags at the lip corners so it can be found from the hilltop
    for (const sign of [-1, 1]) {
      const top = rows[ns][sign < 0 ? 0 : nu];
      const h = ski ? 7 : 3.2, w = ski ? 0.14 : 0.08;
      const baseY = top[2];
      const p = (ds, du, y, c) => world(r.L - 0.3 + ds, sign * (r.hw + 0.2) + du, y, c);
      // pole (a thin box, two faces are enough)
      quad(p(-w, 0, baseY, STEEL_LIGHT), p(w, 0, baseY, STEEL_LIGHT), p(w, 0, baseY + h, STEEL_LIGHT), p(-w, 0, baseY + h, STEEL_LIGHT));
      quad(p(0, -w, baseY, STEEL), p(0, w, baseY, STEEL), p(0, w, baseY + h, STEEL), p(0, -w, baseY + h, STEEL));
      // flag
      const fc = ski ? LIP : CHEVRON, fl = ski ? 2.6 : 1.3, fh = ski ? 1.5 : 0.8;
      quad(p(0, 0, baseY + h - fh, fc), p(-fl, 0, baseY + h - fh * 0.5, fc), p(0, 0, baseY + h, fc), p(0, 0, baseY + h, fc));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ramps';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.userData.triangles = idx.length / 3;
  return mesh;
}
