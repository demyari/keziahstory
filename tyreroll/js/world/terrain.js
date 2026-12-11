// Terrain for Tyre Roll: Awhitu — a stylised Awhitu Peninsula hill farm falling to the Manukau Harbour.
//
//   const terrain = new Terrain(seed?)        // deterministic; DEFAULT_SEED gives every player the same hill
//   terrain.heightAt(x, z) -> number          // bilinear on the 2 m physics grid (1025 x 1025, x,z in [-1024, 1024])
//   terrain.sample(x, z, out) -> out          // out.h, out.nx/ny/nz (unit normal of the bilinear surface, consistent
//                                             // with heightAt), out.ground (GROUNDS entry), out.waterY (water surface
//                                             // height when ground.isWater: 0 for the sea, the dam's level for the pond;
//                                             // -Infinity otherwise). Sea: h = seabed (< 0). Farm dam (water above sea
//                                             // level): h = the dam's water surface - 0.05 and the bed is taken to be
//                                             // ~1.2 m below it (pond feature .depth), as tyreBody.js assumes.
//   terrain.groundAt(x, z) -> GROUNDS entry   // nearest grid cell
//   terrain.normalAt(x, z, out, e=2)          // smoothed normal (central differences over e metres) for rendering/props
//   terrain.waterLevelAt(x, z) -> number      // water surface y at (x,z), or -Infinity when not water
//   terrain.isRoad(x, z) -> false | 'gravel' | 'sealed'
//   terrain.slopeAt(x, z) -> rise/run
//   terrain.paddockAt(x, z) -> paddock index into terrain.paddocks, or -1
//   terrain.getSite(id), terrain.launchSites, terrain.features, terrain.paddocks
//   terrain.waterLevel = 0                    // sea level
//   terrain.mesh -> THREE.Group (built lazily on first access; no WebGL needed): land, roads, pond+stream water,
//                   sea, outer ring, fog-free distant skyline. terrain.update(t) scrolls the sea ripples.
//   terrain.buildMs, terrain.meshBuildMs, terrain.triangles (land mesh triangle count, after mesh access)
//   new Terrain(seed, { triangleBudget }) — land mesh triangle budget (default 115k)
//
// Outside [-1024, 1024] queries clamp to the edge (the -X and -Z edges are sea, +Z/+X edges are farmland that the
// outer render ring continues).
//
// Launch sites: { id, name, description, difficulty 1..5, position:{x,y,z} on the ground, heading }
//   heading in radians, 0 = toward -Z; direction = (-sin(heading), 0, -cos(heading)) (THREE yaw convention).
//
// Feature shapes (terrain.features, all coordinates world metres, y only where noted):
//   { type:'road', name, surface:'gravel'|'sealed', points:[{x,z}...] (~8 m apart), width, shoulder? }
//   { type:'stream', name, points:[{x,z}], width, bedDepth, waterY:[y per point] }
//   { type:'pond', name, x, z, r, waterY, depth, bankR }             // farm dam; fence it at ~bankR + 4
//   { type:'gully', name, points:[{x,z}] (axis, top->bottom), width, scrubWidth }
//   { type:'fence', id, kind:'internal'|'boundary'|'roadside', points:[{x,z}...] } // DE-DUPLICATED fencelines:
//      build the fences from these (≈19 km in total, posts every ~5 m -> use InstancedMesh)
//   { type:'paddock', id, name, polygon:[{x,z}...] (closed; its edges lie on the fence lines; neighbours share
//      edges, so don't fence polygons directly), grass:'short'|'long', stock:'sheep'|'cattle'|'none' }
//   { type:'gate', name, x, z, yaw, width, onRoad, fence?, paddock? } // on a fence line; yaw = direction along the
//      fence (THREE yaw: 0 = -Z). onRoad gates are where the farm track crosses a fence (leave them open or a cattle stop)
//   { type:'troughSite', x, z, yaw, paddock }
//   { type:'shelterbelt', name, species:'macrocarpa'|'pine', points:[{x,z}] }
//   { type:'treeLine', name:'Pōhutukawa', species:'pohutukawa', points:[{x,z}] } // individual tree spots
//   { type:'bush', name, x, z, r, polygon }                          // gorse/mānuka patches
//   { type:'outcrop', name, x, z, r }                                // papa rock knobs
//   { type:'woolshedSite', x, z, y, yaw, w, d, yards:{x,z,r} }        // flat pad, yaw = long axis like the gates
//   { type:'farmhouseSite', x, z, y, yaw, w, d, letterbox:{x,z} }
//   { type:'harbourEdge', points }  { type:'coastline', points }  { type:'dunes', points, width }
//   { type:'mangroves', polygon }   { type:'shellBank', points, width }  { type:'culvert', x, z }
//   { type:'trig', x, z }  { type:'lighthouseSite', x, z, y }  { type:'carPark', x, z }
//   { type:'clearZone', siteId, x, z, r }                            // keep ALL props out (launch area)
//   { type:'launchLane', siteId, x0, z0, x1, z1, width }             // keep fences/trees out of the first 45 m
import { GROUNDS, GROUND_LIST } from './grounds.js';
import { areaById } from './areas.js';
import { buildTerrainData, N, CELL, X0 } from './terrain/build.js';
import { buildTerrainMesh } from './terrain/mesh.js';
import { microEval } from './terrain/micro.js';
import { gradeBench, boxDistance, quintic, BENCH } from './terrain/bench.js';
import { layerWeights, roadAttrs, LAYERS } from './terrain/surface.js';

export const DEFAULT_SEED = 20251;
export const WORLD_HALF = 1024;

// How much of a small bump's height a tyre actually feels, by ground. The micro-relief on vegetated and soft ground is
// made of things that crush under a tyre hitting them at speed (tussocks, grass clumps, the lips of hoof pocks, soft
// ripples), so the tyre physics rolls over a flattened version of it; rock, gravel and seal are as hard as they look.
export const BUMP_FELT = { pasture: 0.45, longGrass: 0.35, scrub: 0.55, mud: 0.45, sand: 0.5, shell: 0.8 };

export class Terrain {
  constructor(seed = DEFAULT_SEED, opts = {}) {
    this.seed = seed >>> 0;
    this.opts = opts;
    // (which place: Awhitu unless asked; every area is the same square on the same grid, see world/areas.js)
    this.area = areaById(opts.area);
    this.look = this.area.look || null;
    const d = this.area.build ? this.area.build(this.seed) : buildTerrainData(this.seed);
    this.areaData = d.areaData || null;
    this._h = d.h;
    this._g = d.ground;
    this._n = N;
    this._ponds = d.ponds;
    this._paddockMap = d.paddockMap;
    this._roads = d.roads;
    this._stream = d.stream;
    this._streamBed = d.streamBed;
    this._fields = d.fields;
    this._mi = d.micro;
    this._mo = { m: 0, dx: 0, dz: 0 };
    this.features = d.features;
    this.paddocks = d.features.filter((f) => f.type === 'paddock');
    this.launchSites = d.launchSites.slice();
    for (const st of this.launchSites) st.area = this.area.id;
    if (this.area.id === 'awhitu') this._bigAir();
    this.buildMs = d.buildMs;
    this.buildTimings = d.timings;
    this.waterLevel = 0;
    this.size = 2048;
    this.cell = CELL;
    this.bounds = { minX: -WORLD_HALF, maxX: WORLD_HALF, minZ: -WORLD_HALF, maxZ: WORLD_HALF };
    this._mesh = null;
    this.pads = [];                // the level benches cut and filled under buildings and parked vehicles (gradePad)
    this._ramps = null;            // optional built ramps (see world/ramps.js); null = the plain hill
    this.meshBuildMs = 0;
    this.triangles = 0;
    for (const st of this.launchSites) if (!st.position.y) st.position.y = Math.round(this.heightAt(st.position.x, st.position.z) * 1000) / 1000;
  }

  _bigAir() {
    // The ski-jump stage: the steepest clear face on the eastern escarpment (77 m of drop in the first 150 m). It has a
    // taller start ramp than the other spots, and its giant jump and mid-air hoops are always there.
    this.launchSites.push({ id: 'bigAir', name: 'Big Air', difficulty: 5,
      description: 'Nothing but a giant ski jump and hoops hung in the sky. Pump it up, point it straight and send it.',
      position: { x: 260, y: 0, z: 780 }, heading: -1.832, bigAir: true, alwaysRamps: true,
      launch: { H: 11, L: 30, W: 8 }, area: 'awhitu' });
    for (const st of this.launchSites) if (st.bigAir) {
      // keep fences, stock and trees off its start (the same promises the built-in spots get from the terrain build)
      const fx = -Math.sin(st.heading), fz = -Math.cos(st.heading);
      this.features.push({ type: 'clearZone', siteId: st.id, x: st.position.x, z: st.position.z, r: 26 });
      this.features.push({ type: 'launchLane', siteId: st.id, x0: st.position.x, z0: st.position.z, x1: st.position.x + fx * 90, z1: st.position.z + fz * 90, width: 18 });
    }
  }

  // Surface = base + micro-relief.
  //  base: every 2 m grid cell is split into two triangles along its (i,j)-(i+1,j+1) diagonal (south-west to north-east
  //        corner in x,z); the render detail patch uses the same triangulation.
  //  micro: terrain/micro.js — noise pugging/clumps, contour terracettes, sparse tussocks/holes/potholes by ground type.
  // heightAt and sample evaluate the same function; sample's normal is its exact (analytic) gradient.
  baseHeightAt(x, z) {
    let fx = (x - X0) * 0.5, fz = (z - X0) * 0.5;
    fx = fx > 0 ? (fx < 1023.99999 ? fx : 1023.99999) : 0;
    fz = fz > 0 ? (fz < 1023.99999 ? fz : 1023.99999) : 0;
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, h = this._h, k = j * 1025 + i;
    const h00 = h[k];
    return u >= v ? h00 + (h[k + 1] - h00) * u + (h[k + 1026] - h[k + 1]) * v
      : h00 + (h[k + 1026] - h[k + 1025]) * u + (h[k + 1025] - h00) * v;
  }

  /**
   * Cut and fill a level bench into the hill (terrain/bench.js) under a building, shed or parked vehicle: footprint
   * centre (x, z), half sizes hw x hd turned by yaw (the props' frames' yaw), three metres of level ground round it (more than a cell's diagonal of the height grid), then
   * a 2.5-4 m apron easing into a bank no steeper than BENCH.cap. The bench is gravel, its apron is tinted toward
   * worn clay (padAt), and the small bumps of the micro-relief are taken off it. Roads beside it are left alone.
   * Done by the props as they set things down, before the mesh is first drawn (main.js builds the props first);
   * returns the bench's level (m), or NaN when nothing was graded (over water, on a road).
   */
  gradePad(x, z, hw, hd, yaw = 0, o = {}) {
    if (![x, z, hw, hd, yaw].every(Number.isFinite) || hw <= 0 || hd <= 0) return NaN;
    if (this._mesh) console.warn('terrain.gradePad after the mesh was built: the drawn ground will not show it');
    // (roads and water as the terrain build left them: an earlier bench's gravel is not a road)
    if (!this._g0) this._g0 = this._g.slice();
    const grid = { n: N, x0: X0, cell: CELL }, g = this._g0;
    const sealed = GROUNDS.sealedRoad.index, gravelI = GROUNDS.gravelRoad.index, waterI = GROUNDS.water.index;
    const m = o.margin ?? 3, ex = hw + m, ez = hd + m;          // (3 m: more than a cell's diagonal, so the ground is level right to the footprint's edge)
    // the same footprint again (a building's bench asked for twice): nothing more to do
    const same = this.pads.find((q) => Math.abs(q.x - x) < 0.01 && Math.abs(q.z - z) < 0.01 && Math.abs(q.hw - ex) < 0.01 && Math.abs(q.hd - ez) < 0.01 && Math.abs(q.yaw - yaw) < 1e-4);
    if (same) return same.y;
    // the benches already cut near it: each keeps its own ground, and one this overlaps sets its level
    const R0 = Math.hypot(ex, ez) + 16, near = this.pads.filter((q) => Math.hypot(q.x - x, q.z - z) < R0 + Math.hypot(q.hw, q.hd));
    let y = o.y;
    if (!Number.isFinite(y)) for (const q of near) if (boxDistance(x - q.x, z - q.z, q.hw + Math.hypot(ex, ez), q.hd + Math.hypot(ex, ez), q.c, q.s) <= 0 && boxDistance(x - q.x, z - q.z, q.hw, q.hd, q.c, q.s) < Math.hypot(ex, ez)) { y = q.y; break; }
    const onOld = (k) => {
      if (!near.length) return false;
      const px = X0 + (k % N) * CELL, pz = X0 + ((k / N) | 0) * CELL;
      for (const q of near) if (boxDistance(px - q.x, pz - q.z, q.hw, q.hd, q.c, q.s) <= 0) return true;
      return false;
    };
    // what else is left alone: a road or water beside it or in its margin (not right under it: the ground under a car
    // parked on the shoulder is level with it),
    // and the ground round anything already standing that the props say must not move (padKeep: fence posts)
    const keepOut = this.padKeep || null;
    // (and a launch spot's own ground, 12 m round it: the throw starts on the pad it always had)
    const spots = this.launchSites.filter((st) => Math.hypot(st.position.x - x, st.position.z - z) < Math.hypot(ex, ez) + 40);
    const onSpot = (k) => {
      if (!spots.length) return false;
      const px = X0 + (k % N) * CELL, pz = X0 + ((k / N) | 0) * CELL;
      for (const st of spots) if ((st.position.x - px) ** 2 + (st.position.z - pz) ** 2 < 144) return true;
      return false;
    };
    const kept = (k, e) => {
      if (onSpot(k)) return true;
      // (e is measured from the footprint grown by the margin: a road cell is changed only under the thing itself)
      if (!o.onRoad && e > -m + 0.5 && (g[k] === sealed || g[k] === gravelI || g[k] === waterI) && !onOld(k)) return true;
      if (keepOut && keepOut(X0 + (k % N) * CELL, X0 + ((k / N) | 0) * CELL)) return true;
      return onOld(k);
    };
    // (what it is about to change is kept, so ungrade() can put the hill back: a second set of props built on this
    // same hill (the tests' two phones) lays itself out on the ground the first one started from)
    this._keepUndo(x, z, Math.hypot(ex, ez) + BENCH.reachMax + 1);
    const r = gradeBench(this._h, grid, { x, z }, ex, ez, yaw, { y, keep: (k, e) => !kept(k, e) });
    const roadNear = (k) => kept(k, 1);
    const pad = { x, z, hw: ex, hd: ez, yaw, y: r.y, apron: r.apron, reach: r.reach, c: Math.cos(yaw), s: Math.sin(yaw), kind: o.kind || '' };
    this.pads.push(pad);
    // the bench and the inner half of its apron: gravel, no tussocks or pugging; the rest of the apron eases back in
    const mi = this._mi, gravel = GROUNDS.gravelRoad.index;
    const stamp = (cx, cz, R, fn) => {
      const i0 = Math.max(0, Math.floor((cx - R - X0) / CELL)), i1 = Math.min(N - 1, Math.ceil((cx + R - X0) / CELL));
      const j0 = Math.max(0, Math.floor((cz - R - X0) / CELL)), j1 = Math.min(N - 1, Math.ceil((cz + R - X0) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * N + i, X0 + i * CELL - cx, X0 + j * CELL - cz);
    };
    stamp(x, z, Math.hypot(ex, ez) + r.apron + 2, (k, dx, dz) => {
      const e = boxDistance(dx, dz, ex, ez, pad.c, pad.s);
      if (e > 0 && roadNear(k)) return;
      if (e > r.apron) return;
      const w = quintic(e / r.apron);
      if (mi) { mi.A[k] = Math.round(mi.A[k] * w); mi.T[k] = Math.round(mi.T[k] * w); if (e < 1.5) mi.B[k] = 0; }
      if (e < r.apron * 0.5 && this._g[k] !== GROUNDS.water.index) this._g[k] = gravel;
    });
    return r.y;
  }

  _keepUndo(x, z, R) {
    const i0 = Math.max(0, Math.floor((x - R - X0) / CELL)), i1 = Math.min(N - 1, Math.ceil((x + R - X0) / CELL));
    const j0 = Math.max(0, Math.floor((z - R - X0) / CELL)), j1 = Math.min(N - 1, Math.ceil((z + R - X0) / CELL));
    const n = (i1 - i0 + 1) * (j1 - j0 + 1), idx = new Int32Array(n), h = new Float32Array(n), g = new Uint8Array(n * 4), mi = this._mi;
    let q = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++, q++) {
      const k = j * N + i;
      idx[q] = k; h[q] = this._h[k]; g[q * 4] = this._g[k];
      if (mi) { g[q * 4 + 1] = mi.A[k]; g[q * 4 + 2] = mi.T[k]; g[q * 4 + 3] = mi.B[k]; }
    }
    (this._undo || (this._undo = [])).push({ idx, h, g });
  }

  /** Put the hill back as it was before any bench was graded (newest first), and forget the benches. */
  /**
   * Whether a footprint (centre x, z, half sizes hw x hd turned by yaw, grown by `margin` m) has road or water in it,
   * as the terrain build left them (a bench's own gravel is not a road). (5 m: the bench's 3 m of level margin and a cell
   * of untouched ground between it and the road, so no step is left at the road's edge.)
   */
  roadUnder(x, z, hw, hd, yaw = 0, margin = 5) {
    const g = this._g0 || this._g, c = Math.cos(yaw), s = Math.sin(yaw), ex = hw + margin, ez = hd + margin, R = Math.hypot(ex, ez);
    const road = [GROUNDS.sealedRoad.index, GROUNDS.gravelRoad.index, GROUNDS.water.index];
    const i0 = Math.max(0, Math.floor((x - R - X0) / CELL)), i1 = Math.min(N - 1, Math.ceil((x + R - X0) / CELL));
    const j0 = Math.max(0, Math.floor((z - R - X0) / CELL)), j1 = Math.min(N - 1, Math.ceil((z + R - X0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * N + i;
      if ((g[k] === road[0] || g[k] === road[1] || g[k] === road[2]) && boxDistance(X0 + i * CELL - x, X0 + j * CELL - z, ex, ez, c, s) <= 0) return true;
    }
    return false;
  }

  ungrade() {
    const u = this._undo, mi = this._mi;
    if (u) for (let a = u.length - 1; a >= 0; a--) {
      const { idx, h, g } = u[a];
      for (let q = 0; q < idx.length; q++) {
        const k = idx[q];
        this._h[k] = h[q]; this._g[k] = g[q * 4];
        if (mi) { mi.A[k] = g[q * 4 + 1]; mi.T[k] = g[q * 4 + 2]; mi.B[k] = g[q * 4 + 3]; }
      }
    }
    this._undo = null;
    this.pads.length = 0;
    this._padGridN = -1;
  }

  /** How much of a graded pad (x, z) is on: 1 on the bench, easing to 0 across its apron, 0 elsewhere. */
  padAt(x, z) {
    if (!this.pads.length) return 0;
    // (the pads filed by 32 m square, made again when there are more of them: the ground mesh asks at every vertex)
    if (this._padGridN !== this.pads.length) {
      const g = new Map();
      for (const p of this.pads) {
        const R = Math.hypot(p.hw, p.hd) + p.apron;
        for (let i = Math.floor((p.x - R) / 32); i <= Math.floor((p.x + R) / 32); i++)
          for (let j = Math.floor((p.z - R) / 32); j <= Math.floor((p.z + R) / 32); j++) { const k = i * 4096 + j; let a = g.get(k); if (!a) g.set(k, a = []); a.push(p); }
      }
      this._padGrid = g; this._padGridN = this.pads.length;
    }
    const a = this._padGrid.get(Math.floor(x / 32) * 4096 + Math.floor(z / 32));
    if (!a) return 0;
    let best = 0;
    for (let k = 0; k < a.length; k++) {
      const p = a[k], e = boxDistance(x - p.x, z - p.z, p.hw, p.hd, p.c, p.s);
      if (e >= p.apron) continue;
      const w = 1 - quintic(e / p.apron);
      if (w > best) best = w;
    }
    return best;
  }

  /**
   * Ramps (js/world/ramps.js) are part of the surface the tyre rolls on: where a ramp stands, heightAt/sample
   * return the ramp's surface instead of the ground under it. Pass a RampSet, or null for the plain hill.
   * groundHeightAt / groundSample always give the hill itself.
   */
  setRamps(rampSet) {
    this._ramps = rampSet && rampSet.count ? rampSet : null;
  }

  get ramps() { return this._ramps; }

  /**
   * The surface as a tyre feels it (used by the tyre physics instead of the terrain itself): the same hill, with the
   * small bumps on soft or vegetated ground reduced to what survives being run over (BUMP_FELT). Ramps are unchanged.
   * Same interface as the terrain where the physics needs it: heightAt, sample, waterLevel.
   */
  get tyreSurface() {
    if (this._tyreSurface) return this._tyreSurface;
    const T = this, mo = { h: 0, m: 0, dx: 0, dz: 0, gx: 0, gz: 0 }, so = { h: 0, nx: 0, ny: 1, nz: 0, ground: null, waterY: -Infinity, rough: 0 };
    this._tyreSurface = {
      get waterLevel() { return T.waterLevel; },
      sample(x, z, out) {
        T.groundSample(x, z, out);
        const k = BUMP_FELT[out.ground.id];
        if (k !== undefined) {
          T.microAt(x, z, mo);
          out.h = mo.h + k * mo.m;
          const gx = mo.gx + k * mo.dx, gz = mo.gz + k * mo.dz, inv = 1 / Math.sqrt(gx * gx + gz * gz + 1);
          out.nx = -gx * inv; out.ny = inv; out.nz = -gz * inv;
          out.rough *= k;
        }
        if (T._ramps !== null) T._ramps.sample(x, z, out);
        return out;
      },
      heightAt(x, z) { return this.sample(x, z, so).h; },
    };
    return this._tyreSurface;
  }

  heightAt(x, z) {
    const r = this._ramps, g = this.groundHeightAt(x, z);
    return r === null ? g : r.heightAt(x, z, g);
  }

  sample(x, z, out) {
    this.groundSample(x, z, out);
    if (this._ramps !== null) this._ramps.sample(x, z, out);
    return out;
  }

  groundHeightAt(x, z) {
    let fx = (x - X0) * 0.5, fz = (z - X0) * 0.5;
    fx = fx > 0 ? (fx < 1023.99999 ? fx : 1023.99999) : 0;
    fz = fz > 0 ? (fz < 1023.99999 ? fz : 1023.99999) : 0;
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, h = this._h, k = j * 1025 + i;
    const h00 = h[k], h11 = h[k + 1026];
    let gx, gz;
    if (u >= v) { const h10 = h[k + 1]; gx = h10 - h00; gz = h11 - h10; }
    else { const h01 = h[k + 1025]; gx = h11 - h01; gz = h01 - h00; }
    const hb = h00 + gx * u + gz * v;
    const mi = this._mi;
    microEval(mi.A, mi.T, mi.B, x, z, hb, gx * 0.5, gz * 0.5, this._mo);
    return hb + this._mo.m;
  }

  groundSample(x, z, out) {
    let fx = (x - X0) * 0.5, fz = (z - X0) * 0.5;
    fx = fx > 0 ? (fx < 1023.99999 ? fx : 1023.99999) : 0;
    fz = fz > 0 ? (fz < 1023.99999 ? fz : 1023.99999) : 0;
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, h = this._h, k = j * 1025 + i;
    const h00 = h[k], h11 = h[k + 1026];
    let gx, gz; // base height change per cell
    if (u >= v) { const h10 = h[k + 1]; gx = h10 - h00; gz = h11 - h10; }
    else { const h01 = h[k + 1025]; gx = h11 - h01; gz = h01 - h00; }
    const hb = h00 + gx * u + gz * v;
    const mi = this._mi, mo = this._mo;
    microEval(mi.A, mi.T, mi.B, x, z, hb, gx * 0.5, gz * 0.5, mo);
    out.h = hb + mo.m;
    const dhdx = gx * 0.5 + mo.dx, dhdz = gz * 0.5 + mo.dz;
    const inv = 1 / Math.sqrt(dhdx * dhdx + dhdz * dhdz + 1);
    out.nx = -dhdx * inv; out.ny = inv; out.nz = -dhdz * inv;
    const gi = this._g[(j + (v > 0.5 ? 1 : 0)) * 1025 + i + (u > 0.5 ? 1 : 0)];
    const g = GROUND_LIST[gi];
    out.ground = g;
    out.waterY = g.isWater ? this.waterLevelAt(x, z) : -Infinity;
    // local micro-relief amplitude (m): noise amplitude + terracette amplitude, bilinear
    const A = mi.A, T = mi.T;
    const ra = (A[k] + T[k]) + ((A[k + 1] + T[k + 1]) - (A[k] + T[k])) * u;
    const rb = (A[k + 1025] + T[k + 1025]) + ((A[k + 1026] + T[k + 1026]) - (A[k + 1025] + T[k + 1025])) * u;
    out.rough = (ra + (rb - ra) * v) * 0.001;
    return out;
  }

  /** Base height and micro-relief at (x, z): out.h (base), out.m, out.dx, out.dz (micro gradient), out.gx/gz (base). */
  microAt(x, z, out = {}) {
    let fx = (x - X0) * 0.5, fz = (z - X0) * 0.5;
    fx = fx > 0 ? (fx < 1023.99999 ? fx : 1023.99999) : 0;
    fz = fz > 0 ? (fz < 1023.99999 ? fz : 1023.99999) : 0;
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, h = this._h, k = j * 1025 + i;
    const h00 = h[k], h11 = h[k + 1026];
    let gx, gz;
    if (u >= v) { const h10 = h[k + 1]; gx = h10 - h00; gz = h11 - h10; }
    else { const h01 = h[k + 1025]; gx = h11 - h01; gz = h01 - h00; }
    out.h = h00 + gx * u + gz * v; out.gx = gx * 0.5; out.gz = gz * 0.5;
    const mi = this._mi;
    microEval(mi.A, mi.T, mi.B, x, z, out.h, out.gx, out.gz, out);
    return out;
  }

  /**
   * Render-layer weights at (x, z) as the ground shader blends them (soft, 0..1, sum 1), keyed by LAYERS:
   * pasture, longGrass, mud, sand, rock, scrub, shell, mudflat. Plus distances (m) to the gravel / sealed road
   * centrelines and to open water (stream/dam; <= 0 inside), 320 = far. For vegetation placement.
   */
  surfaceAt(x, z, out = {}) {
    const i = Math.max(0, Math.min(1024, Math.round((x - X0) * 0.5))), j = Math.max(0, Math.min(1024, Math.round((z - X0) * 0.5)));
    const w = this._w8 || (this._w8 = new Uint8Array(8)), r = this._r4 || (this._r4 = new Float32Array(4));
    layerWeights(this, i, j, 1, w, 0);
    LAYERS.forEach((L, k) => { out[L] = w[k] / 255; });
    roadAttrs(this, i, j, r, 0);
    out.gravelDist = Math.abs(r[0]); out.sealedDist = Math.abs(r[1]); out.waterDist = r[3];
    return out;
  }

  /** Micro-relief amplitude (m) at (x, z): noise + terracette amplitude (bumps/holes come on top, sparsely). */
  microAmplitudeAt(x, z) {
    const i = Math.max(0, Math.min(1024, Math.round((x - X0) * 0.5))), j = Math.max(0, Math.min(1024, Math.round((z - X0) * 0.5)));
    const k = j * 1025 + i;
    return (this._mi.A[k] + this._mi.T[k]) * 0.001;
  }

  groundIndexAt(x, z) {
    let i = Math.round((x - X0) * 0.5), j = Math.round((z - X0) * 0.5);
    i = i < 0 ? 0 : i > 1024 ? 1024 : i;
    j = j < 0 ? 0 : j > 1024 ? 1024 : j;
    return this._g[j * 1025 + i];
  }

  groundAt(x, z) {
    return GROUND_LIST[this.groundIndexAt(x, z)];
  }

  /** Water surface height at (x, z) if the ground there is water, else -Infinity. */
  waterLevelAt(x, z) {
    if (!GROUND_LIST[this.groundIndexAt(x, z)].isWater) return -Infinity;
    for (const p of this._ponds) {
      const dx = x - p.x, dz = z - p.z;
      if (dx * dx + dz * dz < (p.r + 3) * (p.r + 3)) return p.level;
    }
    return this.waterLevel;
  }

  /** Smoothed unit normal by central differences over e metres of heightAt (includes the micro-relief). */
  normalAt(x, z, out = { x: 0, y: 1, z: 0 }, e = 2) {
    const gx = (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e);
    const gz = (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
    const inv = 1 / Math.sqrt(gx * gx + gz * gz + 1);
    out.x = -gx * inv; out.y = inv; out.z = -gz * inv;
    return out;
  }

  /** Same over the base (2 m grid) surface only — what the render meshes shade with. */
  baseNormalAt(x, z, out = { x: 0, y: 1, z: 0 }, e = 2) {
    const gx = (this.baseHeightAt(x + e, z) - this.baseHeightAt(x - e, z)) / (2 * e);
    const gz = (this.baseHeightAt(x, z + e) - this.baseHeightAt(x, z - e)) / (2 * e);
    const inv = 1 / Math.sqrt(gx * gx + gz * gz + 1);
    out.x = -gx * inv; out.y = inv; out.z = -gz * inv;
    return out;
  }

  slopeAt(x, z) {
    const n = this.normalAt(x, z, this._tmpN || (this._tmpN = { x: 0, y: 1, z: 0 }), 2);
    return Math.sqrt(1 - n.y * n.y) / n.y;
  }

  isRoad(x, z) {
    const g = this.groundAt(x, z);
    return g === GROUNDS.sealedRoad ? 'sealed' : g === GROUNDS.gravelRoad ? 'gravel' : false;
  }

  paddockAt(x, z) {
    return this._paddockMap.get(x, z);
  }

  getSite(id) {
    return this.launchSites.find((s) => s.id === id) || this.launchSites[0];
  }

  get mesh() {
    if (!this._mesh) {
      const t0 = now();
      this._mesh = buildTerrainMesh(this, this.opts);
      this.meshBuildMs = now() - t0;
      this.triangles = this._mesh.userData.triangles;
      // until main calls setFocus, keep the exact patch on the first launch site (where the camera starts)
      const s0 = this.launchSites[0];
      this._mesh.userData.patch.setFocus(s0.position.x, s0.position.z);
    }
    return this._mesh;
  }

  /**
   * Keep the physics-exact detail patch centred near (x, z). Call every frame with the tyre position (or the launch
   * spot while aiming / in menus). Cheap when it does not need to move (~µs); a re-centre computes only new strips.
   */
  setFocus(x, z) {
    this.mesh.userData.patch.setFocus(x, z);
  }

  /** Pin a second (2 m) exact patch at the active launch spot, e.g. for the hilltop camera's foreground; null = off. */
  setAnchor(x, z) {
    this.mesh.userData.patch.setAnchor(x, z);
  }

  /** Height of the rendered ground at (x, z): equals heightAt at patch vertices, the coarse mesh elsewhere. */
  renderHeightAt(x, z) {
    return this._mesh ? this._mesh.userData.patch.renderHeightAt(x, z) : this.heightAt(x, z);
  }

  /** Sun direction for the ground shader's wet sheen (defaults to Awhitu's, render/light.js SUN_DIR). */
  setSunDirection(v) {
    this.mesh.userData.materials.uniforms.uSunDir.value.set(v.x, v.y, v.z).normalize();
  }

  /** Optional per-frame update (t = seconds): gently drifts the sea ripple texture. */
  update(t) {
    const tex = this._mesh && this._mesh.userData.seaTex;
    if (tex) {
      tex.offset.set((t * 0.011) % 1, (Math.sin(t * 0.21) * 0.02 + t * 0.006) % 1);
    }
  }
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export { GROUNDS };
