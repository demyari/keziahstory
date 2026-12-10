// Tyre Roll: Awhitu — world props (fences, trees, stock, buildings, bales, troughs, letterboxes ...).
//
//   const props = new Props(terrain, seed?)
//   props.mesh                                   THREE.Group (≈25 draw calls, ≈60–75k triangles)
//   props.update(dt, focus?)                     animate wires / posts / gates / animals / loose bodies.
//                                                focus = optional {x,z} of the tyre; otherwise the last
//                                                queryColliders() position is used to scare stock.
//   props.queryColliders(x, z, radius, out) → n  broad phase (16 m spatial hash, no allocation)
//   props.reset()                                restore everything for the next run (no geometry rebuild)
//   props.onEvent = (type, data) => {}           'wireHit' 'wireBreak' 'postSnap' 'gateBurst' 'sheepHit'
//   props.events                                 'cowHit' 'letterboxLaunched' (also queued here, max 64)
//   props.stats() → { triangles, drawCalls, colliders, spans, wires, posts, trees, sheep, cattle, ... }
//
// Collider contract (see ARCHITECTURE.md). Every collider carries: type, kind, name, id, mass, material
// {mu, restitution, stiffness, damping}, top-level stiffness/damping (same values), broken, onContact(info).
// onContact info: { force (N), impulse (N·s), point {x,y,z}, normal {x,y,z} = direction the PROP is pushed
// (from the tyre into the collider, as tyreBody.js reports it), relSpeed, dt, penetration? }. Box `yaw` follows THREE's rotation.y:
// local +X = (cos yaw, 0, −sin yaw), local +Z = (sin yaw, 0, cos yaw).
import { buildEdgeWall, EDGE_WALL } from './props/edgeWall.js';
import * as THREE from '../../vendor/three.module.min.js';
import {
  Rng, SpatialGrid, featurePoints, featurePos, featureYaw, featureRadius, toXZ,
  materials, pointInPoly, distToSeg, distToPolyline, segsCross, polyArea, polyCentroid, clamp, buildingGlow,
} from './props/util.js';
import { FenceSystem, WIRE } from './props/fences.js';
import { AnimalSystem } from './props/animals.js';
import { LooseSystem } from './props/loose.js';
import { StaticBuilder, buildPoles, instancedStatic, troughGeo, rockGeo, MATERIALS } from './props/scenery.js';
import { TreeSystem } from './props/flora.js';
import { FireSystem } from './props/fire.js';
import { Debris } from './props/debris.js';
import { StuffSystem } from './props/stuff.js';
import { moreFlora, moreAnimals, layoutStuff, VENUES } from './props/layout.js';
import { addRoamers, shuffleRoamers, ROAM_DEFAULT_SEED } from './props/roam.js';
import { buildShade } from './props/shade.js';
import { ExtrasSystem } from './props/extras.js';
import { TrafficSystem } from './props/traffic.js';
import { addBeachgoers } from './props/beach.js';
import { layoutKit, ROAM_KITS } from './props/kits.js';
import { soundsExtras } from './props/soundsExtras.js';
import { soundsBuildings, soundsTrees } from './props/sounds.js';

export { WIRE };

// steepest ground a fence is run over (rise / run)
export const FENCE_MAX_SLOPE = 0.6;

const SUBDIVIDE_AREA = 38000;   // m²: a paddock bigger than this gets a fence across it (two, if it is twice that)
const BUDGET = { spans: 6600, trees: 520, moreTrees: 780, bushes: 460, gorse: 130, sheep: 120, cattle: 25, poles: 70, troughs: 30, rocks: 24, bales: 26 };

// Segment index for roads (distance to the nearest road edge without scanning every segment)
class SegIndex {
  constructor(cell = 32) { this.cell = cell; this.map = new Map(); this.segs = []; }
  add(ax, az, bx, bz, data) {
    const s = { ax, az, bx, bz, ...data };
    this.segs.push(s);
    const pad = 20, c = this.cell;
    const x0 = Math.floor((Math.min(ax, bx) - pad) / c), x1 = Math.floor((Math.max(ax, bx) + pad) / c);
    const z0 = Math.floor((Math.min(az, bz) - pad) / c), z1 = Math.floor((Math.max(az, bz) + pad) / c);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const k = i * 100003 + j;
      let a = this.map.get(k); if (!a) this.map.set(k, a = []);
      a.push(s);
    }
  }
  // signed clearance from the nearest road edge (negative = on the road); filter(seg) optional
  clearance(x, z, filter) {
    const a = this.map.get(Math.floor(x / this.cell) * 100003 + Math.floor(z / this.cell));
    if (!a) return Infinity;
    let best = Infinity;
    for (const s of a) {
      if (filter && !filter(s)) continue;
      const d = distToSeg(x, z, s.ax, s.az, s.bx, s.bz) - s.hw;
      if (d < best) best = d;
    }
    return best;
  }
}

function hasType(f, ...names) {
  const t = String(f.type || '').toLowerCase();
  return names.some(n => t === n.toLowerCase());
}
function typeIncludes(f, ...frags) {
  const t = String(f.type || '').toLowerCase();
  return frags.some(n => t.includes(n));
}

export class Props {
  constructor(terrain, seed) {
    this.terrain = terrain;
    this.seed = seed ?? terrain.seed ?? 1;
    this.rng = new Rng(this.seed * 7919 + 17);
    this.colliders = [];
    this.dynamic = [];
    this.static = new SpatialGrid(16);
    this.dyn = new SpatialGrid(16);
    this.slowList = []; this.slow = new SpatialGrid(16); this.slowDirty = false; this.slowMoved = [];
    this._stamp = 0;
    this._nextId = 1;
    this.events = [];
    this._pending = [];
    this.onEvent = null;
    this.onFx = null;   // (kind, x, y, z, n, color, size, vx, vz): whoever draws particles
    this.tyre = null;   // { x, y, z, r, vx, vz, speed, onFire }: set by the game each frame before update()
    this.eye = null;    // { x, z }: where the camera is (far-off stuff is not drawn); null = draw everything
    this.hot = [];      // [{ x, z, t }]: grass left burning behind a tyre that is on fire (kept by the game; stock that walks into it catches)
    this.night = false; // the night stage: the possums are out (setNight())
    this.puppet = false; // two-player, watching the other player's tyre: nothing breaks by itself, this phone is told (net/propSync.js)
    this._told = false;
    this._qx = NaN; this._qz = NaN; this._threat = { x: 0, z: 0, speed: 0 }; this._tx = NaN; this._tz = NaN;
    this.mesh = new THREE.Group();
    this.mesh.name = 'props';
    const t0 = Date.now();
    this._layout();
    this.shuffle(ROAM_DEFAULT_SEED, null);
    this.buildMs = Date.now() - t0;
  }

  // ------------------------------------------------------------------ colliders & broad phase
  addCollider(c, dynamic = false, bounds = null) {
    c.id = this._nextId++;
    c._q = 0;
    if (c.broken === undefined) c.broken = false;
    if (c.stiffness === undefined && c.material) c.stiffness = c.material.stiffness;
    if (c.damping === undefined && c.material) c.damping = c.material.damping;
    if (!c.onContact) c.onContact = noop;
    if (this._wreckCur && !dynamic) this._wreckCur.colliders.push(c);       // (part of a building being drawn: wrecks.js)
    this.colliders.push(c);
    if (dynamic === 'slow') { this.slowList.push(c); this._bounds(c); this.slowDirty = true; }
    else if (dynamic) { this.dynamic.push(c); this._bounds(c); }
    else {
      if (bounds) { c._minx = bounds.minx; c._minz = bounds.minz; c._maxx = bounds.maxx; c._maxz = bounds.maxz; }
      else this._bounds(c);
      this.static.insert(c, c._minx, c._minz, c._maxx, c._maxz);
    }
    return c;
  }

  _bounds(c) {
    switch (c.type) {
      case 'cylinder': c._minx = c.x - c.r; c._maxx = c.x + c.r; c._minz = c.z - c.r; c._maxz = c.z + c.r; break;
      case 'sphere': c._minx = c.cx - c.r; c._maxx = c.cx + c.r; c._minz = c.cz - c.r; c._maxz = c.cz + c.r; break;
      case 'box': {
        const cs = Math.abs(Math.cos(c.yaw || 0)), sn = Math.abs(Math.sin(c.yaw || 0));
        // (a tipped box (a car on a hill) reaches out by up to its half height more: a little generous, never short)
        const tip = c.pitch || c.roll ? c.hy * (Math.abs(Math.sin(c.pitch || 0)) + Math.abs(Math.sin(c.roll || 0))) : 0;
        const ex = c.hx * cs + c.hz * sn + tip, ez = c.hx * sn + c.hz * cs + tip;
        c._minx = c.cx - ex; c._maxx = c.cx + ex; c._minz = c.cz - ez; c._maxz = c.cz + ez; break;
      }
      case 'wire': c._minx = Math.min(c.ax, c.bx); c._maxx = Math.max(c.ax, c.bx); c._minz = Math.min(c.az, c.bz); c._maxz = Math.max(c.az, c.bz); break;
      default: c._minx = c._maxx = c.x || c.cx || 0; c._minz = c._maxz = c.z || c.cz || 0;
    }
  }

  _rebuildDynamic() {
    this.dyn.clear();
    for (const c of this.dynamic) {
      this._bounds(c);
      this.dyn.insert(c, c._minx, c._minz, c._maxx, c._maxz);
    }
    // things that mostly sit still (the junk, tents and so on; thousands of them since the farm was filled in 1.18): all
    // of them after a reset, otherwise only the few that moved. What is put away is left out (it is never hit).
    const M = this.slowMoved;
    if (this.slowDirty) {
      this.slowDirty = false;
      this.slow.clear();
      for (const c of this.slowList) {
        c._gin = null; c._sm = false;
        if (c._o && c._o.out) continue;
        this._bounds(c);
        this.slow.insert(c, c._minx, c._minz, c._maxx, c._maxz);
      }
      for (let i = 0; i < M.length; i++) M[i]._sm = false;
      M.length = 0;
    } else if (M.length) {
      for (let i = 0; i < M.length; i++) {
        const c = M[i];
        c._sm = false;
        this.slow.remove(c);
        if (c._o && c._o.out) continue;
        this._bounds(c);
        this.slow.insert(c, c._minx, c._minz, c._maxx, c._maxz);
      }
      M.length = 0;
    }
  }

  /** A slow collider has moved: it is moved in the grid before the next query (a great many at once: all of them). */
  slowMove(c) {
    if (this.slowDirty || c._sm) return;
    if (this.slowMoved.length >= 256) { this.slowDirty = true; return; }
    c._sm = true;
    this.slowMoved.push(c);
  }

  queryColliders(x, z, radius, out) {
    const st = ++this._stamp;
    this._qx = x; this._qz = z;
    let n = 0;
    const x0 = x - radius, x1 = x + radius, z0 = z - radius, z1 = z + radius;
    for (let g = 0; g < 3; g++) {
      const grid = g === 0 ? this.static : g === 1 ? this.dyn : this.slow;
      const ix0 = grid.ci(x0), ix1 = grid.ci(x1), iz0 = grid.ci(z0), iz1 = grid.ci(z1);
      for (let iz = iz0; iz <= iz1; iz++) {
        for (let ix = ix0; ix <= ix1; ix++) {
          const cell = grid.cells[iz * grid.n + ix];
          if (!cell) continue;
          for (let i = 0; i < cell.length; i++) {
            const c = cell[i];
            if (c._q === st) continue;
            c._q = st;
            if (c.broken || c._maxx < x0 || c._minx > x1 || c._maxz < z0 || c._minz > z1) continue;
            out[n++] = c;
          }
        }
      }
    }
    return n;
  }

  /**
   * Two-player, taking turns: the turn has passed to this phone. Whatever is burning, on a fuse, in the air or
   * falling out of the sky now was the other player's doing: it plays out here and scores nothing for this player,
   * and neither does what it sets off. (The grass a burning tyre left alight, props.hot, is cleared when the next
   * run begins, so there is none to disown.)
   */
  disownFires() {
    this.fire.disown();
    this.animals.disownFires();
    this.stuff.disown();
    if (this.extras && this.extras.disown) this.extras.disown();
    if (this.traffic) this.traffic.disown();
  }

  // ------------------------------------------------------------------ events
  _event(type, data) {
    data.type = type;
    if (this._told) data.told = true;       // (two-player: the other phone said this happened; nobody here scores for it)
    this._pending.push(data);
  }
  _flushEvents() {
    if (!this._pending.length) return;
    for (const e of this._pending) {
      this.events.push(e);
      if (this.events.length > 64) this.events.shift();
      if (this.onEvent) { try { this.onEvent(e.type, e); } catch (err) { console.error(err); } }
    }
    this._pending.length = 0;
  }

  /** A puff of something (leaves, blood, sparks ...). Drawn by the game if it is listening; free otherwise. */
  fx(kind, x, y, z, n = 8, color = 0xffffff, size = 1, vx = 0, vz = 0) {
    if (this.onFx) this.onFx(kind, x, y, z, n, color, size, vx, vz);
  }

  // ------------------------------------------------------------------ per frame
  update(dt, focus) {
    if (!(dt > 0)) { this._flushEvents(); return; }
    // threat (the tyre): explicit focus, else where physics last asked about colliders
    // (a tyre the game has told us about comes first: the other player's, when watching, never asks about colliders)
    const tyre = this.tyre && Number.isFinite(this.tyre.x) ? this.tyre : null;
    const fx = focus ? focus.x : tyre ? tyre.x : this._qx, fz = focus ? focus.z : tyre ? tyre.z : this._qz;
    const th = this._threat;
    if (Number.isFinite(fx)) {
      if (Number.isFinite(this._tx)) {
        const sp = Math.hypot(fx - this._tx, fz - this._tz) / dt;
        th.speed = th.speed * 0.6 + Math.min(sp, 60) * 0.4;
      }
      th.x = fx; th.z = fz; this._tx = fx; this._tz = fz;
    } else th.speed = 0;
    this.fences.update(dt);
    this.animals.update(dt, th.speed > 0 ? th : null);
    this.loose.update(dt);
    this.trees.update(dt);
    this.stuff.update(dt, this.tyre);
    if (this.wrecks) this.wrecks.update(dt);
    this.extras.update(dt, this.tyre);
    this.traffic.update(dt, this.tyre);
    if (this.eye && (this._cullT = (this._cullT ?? 1) + dt) > 0.3) { this._cullT = 0; this.stuff.cull(this.eye.x, this.eye.z, Number.isFinite(fx) ? fx : this.eye.x, Number.isFinite(fz) ? fz : this.eye.z); }
    this.fire.update(dt, this.tyre);
    this.debris.update(dt);
    this._rebuildDynamic();
    this._flushEvents();
  }

  /**
   * Ramps take the ground they stand on: whatever stood in a ramp's way (junk, a sapling, a bush) is put away while the
   * ramps are there. defs: the stage's ramps [{ x, z, dx, dz, L, W }] (not the launch ramp), or null. Resets the hill
   * if anything changed.
   */
  keepOff(defs) {
    this._offDefs = defs || [];
    const a = this.stuff.keepOff(defs), b = this.trees.keepOff(defs);
    if (b && this.shade) this.shade.sync();
    if (a || b) this.reset();
    return a || b;
  }

  /**
   * Deal the loose stuff (drums, gas bottles, pumpkins... roam.js) out again, somewhere new, and reset the hill.
   * seed: any integer, the same seed gives the same hill (0 = put it all away); siteId: where the throw is from (most
   * of it goes down that hill). Returns how many things are out.
   */
  shuffle(seed, siteId = null) {
    const n = shuffleRoamers(this, seed, siteId);
    if (this.traffic) this.traffic.setSeed(seed);
    this.roamSeed = seed; this.roamOut = n;
    this.stuff.keepOff(this._offDefs || [], true);
    this.reset();
    return n;
  }

  /**
   * Fit in the launch sites that were added after the first layout: each gets its fall line, its clear zone and lane,
   * and whatever the first layout had put there (junk, a tree) is taken away for good.
   */
  _addLate(feats) {
    const late = this._late || [];
    this._late = [];
    for (const s of late) {
      const p = toXZ(s.position), h = Number.isFinite(s.heading) ? s.heading : 0;
      const mine = { clear: [], lanes: [] };
      const n0 = this.clear.length;
      for (const f of feats) if (hasType(f, 'clearZone') && f.siteId === s.id) this._addClear(f);
      this.clear.push({ x: p.x, z: p.z, r: 20 });
      mine.clear = this.clear.slice(n0);
      for (const f of feats) if (hasType(f, 'launchLane') && f.siteId === s.id && [f.x0, f.z0, f.x1, f.z1].every(Number.isFinite)) mine.lanes.push({ x0: f.x0, z0: f.z0, x1: f.x1, z1: f.z1, hw: (f.width || 14) / 2 });
      mine.lanes.push({ x0: p.x, z0: p.z, x1: p.x - Math.sin(h) * 60, z1: p.z - Math.cos(h) * 60, hw: 6 });
      this.lanes.push(...mine.lanes);
      this.sites.push(s);
      this.fallLines.push(this._fallLine(s));
      const inside = (x, z, pad) => mine.clear.some(c => (x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + pad) ** 2) || mine.lanes.some(l => distToSeg(x, z, l.x0, l.z0, l.x1, l.z1) < l.hw + pad);
      this.stuff.never((o) => inside(o.x0, o.z0, 1.5));
      this.trees.never((t) => inside(t.x, t.z, 1.5 + (t.r || 0)));
    }
  }

  /** The night stage: the possums come out. */
  setNight(on) {
    on = !!on;
    if (on === this.night) return;
    this.night = on;
    this.animals.setNight();
    buildingGlow.value = on ? 1 : 0;                       // (windows light up: util.js buildingMaterial)
    // (fence wire and power lines are drawn unlit: by night they would glow)
    const M = materials();
    M.wire.color.setScalar(on ? 0.1 : 1);
    if (this.shade) this.shade.mesh.visible = !on && !this.shadeOff;
  }

  /** The soft dark patches under the trees off (the baked shadows draw the real ones). */
  setShadeOff(off) {
    this.shadeOff = !!off;
    if (this.shade) this.shade.mesh.visible = !this.night && !this.shadeOff;
  }

  reset() {
    this.fences.reset();
    this.animals.reset();
    this.loose.reset();
    this.trees.reset();
    this.stuff.reset();
    if (this.wrecks) this.wrecks.reset();
    this.slowDirty = true;              // (the whole grid again: some of it was put away or dealt out somewhere new)
    this.extras.reset();
    if (this.traffic) this.traffic.reset();
    this.hot.length = 0;
    this.fire.reset();
    this.stuff.afterReset();
    this.trees.afterReset();
    this.debris.clear();
    this.tyre = null;
    this._rebuildDynamic();
    this._pending.length = 0;
    this.events.length = 0;
    this._qx = this._qz = this._tx = this._tz = NaN;
    this._threat.speed = 0;
    if (this.onReset) { try { this.onReset(); } catch (err) { console.error(err); } }
  }

  stats() {
    let triangles = 0, drawCalls = 0;
    this.mesh.traverse(o => {
      if (!o.visible) return;
      if (o.isInstancedMesh) {
        if (o.count <= 0) return;
        const g = o.geometry; const t = (g.index ? g.index.count : g.attributes.position.count) / 3;
        triangles += t * o.count; drawCalls++;
      } else if (o.isMesh) {
        const g = o.geometry; triangles += (g.index ? g.index.count : g.attributes.position.count) / 3; drawCalls++;
      } else if (o.isLine || o.isLineSegments || o.isPoints) drawCalls++;
    });
    const count = k => this.colliders.filter(c => c.kind === k).length;
    return {
      triangles: Math.round(triangles), drawCalls, colliders: this.colliders.length,
      spans: this.fences.spans.filter(s => s.type === 'wire').length, gates: this.fences.gates.length, cattleStops: this.fences.stops.length,
      wires: this.fences.nW, posts: this.fences.posts.length, trees: this.trees.count(), gorse: this.trees.count('gorse'), bushes: this.trees.bushes(),
      stuff: this.stuff.count(), stuffTypes: this.stuff.types.length, animals: this.animals.list.length, fires: this.fire.sources.length, flammable: this.fire.items.length,
      sheep: count('sheep'), cattle: count('cow'), bales: count('bale'), troughs: count('trough'), letterboxes: count('letterbox'),
      poles: count('pole'), buildMs: this.buildMs,
    };
  }

  // ------------------------------------------------------------------ placement predicates
  _inClear(x, z, pad = 0) {
    for (const c of this.clear) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + pad) ** 2) return true;
    for (const p of this.clearPolys) if (pointInPoly(x, z, p)) return true;
    return false;
  }
  _inLaneStart(x, z, pad = 0) {
    for (const l of this.lanes) if (distToSeg(x, z, l.x0, l.z0, l.x1, l.z1) < l.hw + pad) return true;
    return false;
  }
  _inWater(x, z, margin = 0.3) {
    if (this.terrain.heightAt(x, z) < this.waterLevel + margin) return true;
    for (const p of this.ponds) if ((x - p.x) ** 2 + (z - p.z) ** 2 < (p.r + 1.5) ** 2) return true;
    return false;
  }
  _inBuilding(x, z, pad = 0) {
    for (const b of this.footprints) if ((x - b.x) ** 2 + (z - b.z) ** 2 < (b.r + pad) ** 2) return true;
    const R = this.footRects;
    if (R) for (let i = 0; i < R.length; i++) { const r = R[i]; if (Math.abs(x - r.x) < r.hx + pad && Math.abs(z - r.z) < r.hz + pad) return true; }
    return false;
  }
  _roadClear(x, z, sealedOnly = false) { return this.roadIndex.clearance(x, z, sealedOnly ? isSealed : null); }

  // generic "something solid can stand here"
  _placeOk(x, z, pad = 2) {
    return !this._inWater(x, z) && !this._inClear(x, z, pad) && !this._inLaneStart(x, z, pad) && !this._inBuilding(x, z, pad) && this._roadClear(x, z) > pad
      && !(this.trackOut && this.trackOut(x, z, pad)) && !(this.placeOut && this.placeOut(x, z, pad));
  }
  _animalOk(x, z, loose = false) {
    if (this._inWater(x, z, 0.2) || this._inClear(x, z, 1) || this._inBuilding(x, z, 0) || this.trackOut && this.trackOut(x, z, 1)) return false;
    return loose || this._roadClear(x, z, true) > 1;
  }
  _nearFall(x, z, maxArc = Infinity) {
    let d = Infinity;
    for (const fl of this.fallLines) {
      for (let i = 0; i < fl.length - 1; i++) {
        if (fl[i].s > maxArc) break;
        const e = distToSeg(x, z, fl[i].x, fl[i].z, fl[i + 1].x, fl[i + 1].z);
        if (e < d) d = e;
      }
    }
    return d;
  }

  // ------------------------------------------------------------------ layout
  _layout() {
    const T = this.terrain;
    const rng = this.rng;
    this.waterLevel = Number.isFinite(T.waterLevel) ? T.waterLevel : 0;
    const feats = Array.isArray(T.features) ? T.features.filter(f => f && typeof f === 'object') : [];
    const allSites = Array.isArray(T.launchSites) ? T.launchSites.filter(s => s && toXZ(s.position)) : [];
    // (sites marked late were added after the hill was first laid out: the layout below does not know about them, so
    // that nothing already there moves; _addLate() fits them in afterwards)
    const sites = allSites.filter(s => !s.late);
    this._late = allSites.filter(s => s.late);
    const lateIds = new Set(this._late.map(s => s.id));
    this.sites = sites;

    // clear zones (terrain features + each site's own clearZone + a 20 m minimum)
    this.clear = []; this.clearPolys = []; this.trackOut = null; this.placeOut = null;   // (trackOut: a railway's track, set by the area's layout; placeOut: the Sounds' run-ups and pitch)
    const addClear = (cz, fallbackPos) => {
      if (!cz) return;
      const poly = featurePoints(cz);
      if (poly && poly.length >= 3 && !Number.isFinite(cz.r) && !Number.isFinite(cz.radius)) { this.clearPolys.push(poly); return; }
      const p = featurePos(cz) || fallbackPos;
      const r = featureRadius(cz, 20);
      if (p) this.clear.push({ x: p.x, z: p.z, r });
    };
    for (const f of feats) if (hasType(f, 'clearZone') && !lateIds.has(f.siteId)) addClear(f);
    this._addClear = addClear;
    for (const s of sites) {
      const p = toXZ(s.position);
      if (s.clearZone) addClear(typeof s.clearZone === 'number' ? { r: s.clearZone } : s.clearZone, p);
      this.clear.push({ x: p.x, z: p.z, r: 20 });
    }
    // launch lanes (no props at all in them)
    this.lanes = [];
    for (const f of feats) {
      if (!hasType(f, 'launchLane') || lateIds.has(f.siteId)) continue;
      if ([f.x0, f.z0, f.x1, f.z1].every(Number.isFinite)) this.lanes.push({ x0: f.x0, z0: f.z0, x1: f.x1, z1: f.z1, hw: (f.width || 14) / 2 });
      else { const pts = featurePoints(f); if (pts && pts.length >= 2) this.lanes.push({ x0: pts[0].x, z0: pts[0].z, x1: pts[pts.length - 1].x, z1: pts[pts.length - 1].z, hw: (f.width || 14) / 2 }); }
    }
    for (const s of sites) {
      const p = toXZ(s.position), h = Number.isFinite(s.heading) ? s.heading : 0;
      this.lanes.push({ x0: p.x, z0: p.z, x1: p.x - Math.sin(h) * 60, z1: p.z - Math.cos(h) * 60, hw: 6 });
    }

    // roads
    this.roadIndex = new SegIndex(32);
    this.roads = [];
    for (const f of feats) {
      if (!typeIncludes(f, 'road', 'track')) continue;
      const pts = featurePoints(f);
      if (!pts || pts.length < 2) continue;
      const sealed = f.surface === 'sealed' || (hasType(f, 'road') && f.surface !== 'gravel' && !/track/i.test(f.name || ''));
      const hw = (f.width || (sealed ? 7 : 4.5)) / 2 + (f.shoulder || 0);
      const road = { pts, hw, sealed, name: f.name || (sealed ? 'Road' : 'Farm track') };
      // (traffic.js: where the cars drive either side of the middle, how many, how easily a tyre goes through them,
      // and where they go out of sight: the Kumano Expressway's)
      if (Number.isFinite(f.lane)) road.lane = f.lane;
      if (Number.isFinite(f.cars)) road.cars = f.cars;
      if (f.traffic === true) road.traffic = true;
      if (Array.isArray(f.aprons)) for (const a of f.aprons) if ([a.x, a.z, a.r].every(Number.isFinite)) this.clear.push({ x: a.x, z: a.z, r: a.r + 0.5 });   // (a hairpin cut out wide for the trucks)          // (a gravel road with traffic on it all the same: Kenepuru Road)
      if (Array.isArray(f.mix) && f.mix.every((m) => typeof m === 'string')) road.mix = f.mix.slice();
      if (Number.isFinite(f.giveFrac)) road.giveFrac = f.giveFrac;
      if (f.carsFrom && Number.isFinite(f.carsFrom.x) && Number.isFinite(f.carsFrom.z)) road.carsFrom = { x: f.carsFrom.x, z: f.carsFrom.z };
      if (Array.isArray(f.hide)) road.hide = f.hide.filter((q) => q && [q.x0, q.z0, q.x1, q.z1, q.hw].every(Number.isFinite));
      this.roads.push(road);
      // (a gravel road with traffic: nothing set down where the widest of it passes, a log truck's side 1.25 m out from its lane)
      const keep = road.traffic && road.lane ? Math.max(hw, road.lane + 1.25 + 0.3) : hw;
      for (let i = 0; i < pts.length - 1; i++) this.roadIndex.add(pts[i].x, pts[i].z, pts[i + 1].x, pts[i + 1].z, { hw: keep, sealed });
    }

    // ponds
    this.ponds = [];
    for (const f of feats) {
      if (!typeIncludes(f, 'pond', 'dam', 'lake')) continue;
      const p = featurePos(f); if (!p) continue;
      const poly = featurePoints(f);
      let r = featureRadius(f, NaN);
      if (!Number.isFinite(r) && poly) r = Math.sqrt(polyArea(poly) / Math.PI);
      this.ponds.push({ x: p.x, z: p.z, r: Number.isFinite(r) ? r : 15 });
    }

    this.fallLines = sites.map(s => this._fallLine(s));
    this.debris = new Debris(this);
    this.fire = new FireSystem(this);
    this.stuff = new StuffSystem(this);
    this.extras = new ExtrasSystem(this);
    // (Awhitu's farm, and the Sounds' station, are laid out here; the other places by their own kit: props/kits.js)
    this.kit = (T.area && T.area.kit) || 'nz';
    if (this.kit === 'sounds') this.roamKit = ROAM_KITS.sounds;          // (1.31: the Sounds' own loose stuff, not Awhitu's)
    if (this.kit === 'sounds') {
      // (1.31: nothing laid out behind the edge wall, where no tyre can reach, nor on an earth kicker's run-up and lip:
      // a 2 m grid of the run-ups, looked up for the place and four points pad metres round it)
      const INNER = EDGE_WALL.r - EDGE_WALL.half - 1, runUp = new Set(), key = (x, z) => (Math.floor(x / 2) + 600) * 2000 + Math.floor(z / 2) + 600;
      for (const k of feats) if (k.type === 'kicker') {
        for (let a = -5; a <= k.L + 13; a += 1) for (let u = -k.W / 2 - 4; u <= k.W / 2 + 4; u += 1) runUp.add(key(k.x + k.dx * a - k.dz * u, k.z + k.dz * a + k.dx * u));
      }
      // (and a pitch once the Sounds' layout has put the game on it: this._keepOff, rectangles along x and z)
      // (the run-ups and the pitch only keep new things from being set down there: placeOut, read by _placeOk and the
      // layout. A sheep or a rugby kid walks on them, and one the tyre hits is thrown across them: trackOut is the wall.)
      const keepOff = this._keepOff = [];
      this.trackOut = (x, z, pad = 0) => Math.max(Math.abs(x), Math.abs(z)) > INNER - pad;
      this.placeOut = (x, z, pad = 0) => {
        if (Math.max(Math.abs(x), Math.abs(z)) > INNER - pad || runUp.has(key(x, z))) return true;
        for (let i = 0; i < keepOff.length; i++) { const r = keepOff[i]; if (Math.abs(x - r.x) < r.hx + pad && Math.abs(z - r.z) < r.hz + pad) return true; }
        return pad > 0 && (runUp.has(key(x + pad, z)) || runUp.has(key(x - pad, z)) || runUp.has(key(x, z + pad)) || runUp.has(key(x, z - pad)));
      };
    }
    if (this.kit === 'nz' || this.kit === 'sounds') {
      this._buildings(feats);
      this._fences(feats);
      this._statics(feats);
      this._trees(feats);
      this._power(feats);
      this._troughsRocks(feats);
      this._loose(feats);
      this._animals(feats);
      this._stuff(feats);
      // (1.31: the Sounds' station filled edge to edge, and no tree on a kicker's run-up: props/soundsExtras.js)
      if (this.kit === 'sounds') {
        for (const k of feats) if (k.type === 'kicker') this.trees.never((t) => { const rx = t.x - k.x, rz = t.z - k.z, al = rx * k.dx + rz * k.dz; return al > -4 && al < k.L + 12 && Math.abs(rx * k.dz - rz * k.dx) < k.W / 2 + 3 + (t.r || 0); });
        this.soundsExtras = soundsExtras(this, feats);
      }
    } else layoutKit(this, feats, this.kit);
    // No paddock is cut in two across the first stretch below a launch spot: that is where the ski jump stands. (Done
    // here, by taking the wire out once everything is placed, so that the rest of the farm is laid out exactly the same.)
    this.fences.open((sp) => /cross fence$/i.test(sp.line.name || '') && this._nearFall((sp.a.x + sp.b.x) / 2, (sp.a.z + sp.b.z) / 2, 100) < 17);
    // ... and no tree stands in it either (where a throw aimed dead ahead goes: 14 to 80 m out, 13 m either side)
    for (const st of this.sites) {
      const p = toXZ(st.position), h = Number.isFinite(st.heading) ? st.heading : 0, dx = -Math.sin(h), dz = -Math.cos(h);
      this.trees.never((t) => { const rx = t.x - p.x, rz = t.z - p.z, al = rx * dx + rz * dz; return al > 14 && al < 80 && Math.abs(rx * dz - rz * dx) < 13 + (t.r || 0); });
    }
    addRoamers(this);
    this.stuff.build();
    if (this.kit === 'nz' || this.kit === 'sounds') addBeachgoers(this, new Rng(this.seed * 7919 + 2203));         // (1.17: added last, so nothing laid out before moves)
    this.animals.buildMore(new Rng(this.seed * 7919 + 1141));
    this.extras.build();
    this.traffic = new TrafficSystem(this);
    this.traffic.build();
    this.shade = buildShade(this, (T.look && T.look.sky && T.look.sky.sunDir) || undefined);     // (this place's sun: review 12)
    this.edgeWall = buildEdgeWall(this);          // (the wall round the edge: added last, so nothing laid out before moves)

    // assemble
    for (const g of [this.fences.group, this.trees.group, this.powerGroup, this.troughMesh, this.rockMesh, this.staticMesh, this.loose.group, this.animals.group, this.stuff.group, this.extras.group, this.traffic.group, this.shade.mesh, this.debris.mesh, this.edgeWall.mesh, ...(this.kitMeshes || [])]) {
      if (g) this.mesh.add(g);
    }
    this._rebuildDynamic();
  }

  // steepest-descent line with momentum: the "popular line" a tyre takes from a site
  _fallLine(site) {
    const T = this.terrain;
    const p = toXZ(site.position);
    const h0 = Number.isFinite(site.heading) ? site.heading : 0;
    let dx = -Math.sin(h0), dz = -Math.cos(h0);
    let x = p.x, z = p.z, s = 0;
    const out = [{ x, z, s }];
    const e = 3;
    for (let i = 0; i < 260; i++) {
      const gx = (T.heightAt(x + e, z) - T.heightAt(x - e, z)) / (2 * e);
      const gz = (T.heightAt(x, z + e) - T.heightAt(x, z - e)) / (2 * e);
      const gl = Math.hypot(gx, gz);
      if (gl > 1e-4) {
        const w = clamp(gl * 2.5, 0.08, 0.5);
        dx = dx * (1 - w) - (gx / gl) * w; dz = dz * (1 - w) - (gz / gl) * w;
        const l = Math.hypot(dx, dz); dx /= l; dz /= l;
      }
      if (gl < 0.005 && s > 300) break; // flat: a tyre would be stopping here
      x += dx * 4; z += dz * 4; s += 4;
      if (Math.abs(x) > 1000 || Math.abs(z) > 1000) break;
      out.push({ x, z, s });
      if (T.heightAt(x, z) < this.waterLevel) break;
    }
    return out;
  }

  _findSite(pred, near) {
    const T = this.terrain;
    let best = null, bs = Infinity;
    for (let x = -900; x <= 900; x += 30) for (let z = -900; z <= 900; z += 30) {
      const h = T.heightAt(x, z);
      if (h < 8 || h > 150) continue;
      const slope = Math.hypot(T.heightAt(x + 10, z) - T.heightAt(x - 10, z), T.heightAt(x, z + 10) - T.heightAt(x, z - 10)) / 20;
      if (slope > 0.15 || !pred(x, z)) continue;
      const sc = slope * 400 + (near ? Math.hypot(x - near.x, z - near.z) * 0.05 : 0) + (this.roads.length ? Math.max(0, this._roadClear(x, z) - 15) * 0.3 : 0);
      if (sc < bs) { bs = sc; best = { x, z }; }
    }
    return best;
  }

  _buildings(feats) {
    this.footprints = []; this.footRects = [];
    // (Kenepuru's topdressing strip is the plane's: nothing set down or wandering on it, and 4 m past each edge. One
    // rectangle along x, looked at by every animal step: _inBuilding)
    for (const f of feats) if (f.type === 'farmStrip') this.footRects.push({ x: (f.x0 + f.x1) / 2, z: f.z, hx: (f.x1 - f.x0) / 2 + 10, hz: f.hw + 4 });
    const ws = feats.find(f => typeIncludes(f, 'woolshed'));
    const fh = feats.find(f => typeIncludes(f, 'farmhouse', 'homestead'));
    const far = (x, z) => !this._inClear(x, z, 40) && this._nearFall(x, z, 500) > 45 && !this._inWater(x, z, 2) && this._roadClear(x, z) > 14;
    // THREE yaw from terrain heading (0 = toward −Z): local +X along the heading
    const toYaw = (f) => featureYaw(f, 0) + Math.PI / 2;
    let wp = ws && featurePos(ws), wyaw = ws ? toYaw(ws) : 0;
    if (!wp) { wp = this._findSite(far); wyaw = this.rng.range(0, Math.PI); }
    let yards = null;
    if (wp) {
      this.woolshed = { x: wp.x, z: wp.z, yaw: wyaw, w: ws?.w || 24, d: ws?.d || 14 };
      this.footprints.push({ x: wp.x, z: wp.z, r: Math.hypot(this.woolshed.w, this.woolshed.d) / 2 + 3 });
      const yp = ws && ws.yards && toXZ(ws.yards);
      const ylx = -(this.woolshed.w / 2 + 11);
      yards = yp ? { x: yp.x, z: yp.z, r: ws.yards.r || 13 } : { x: wp.x + Math.cos(wyaw) * ylx, z: wp.z - Math.sin(wyaw) * ylx, r: 13 };
      this.yards = yards;
      this.footprints.push({ x: yards.x, z: yards.z, r: yards.r + 2 });
    }
    let hp = fh && featurePos(fh), hyaw = fh ? toYaw(fh) : 0;
    if (!hp) hp = this._findSite((x, z) => far(x, z) && (!wp || Math.hypot(x - wp.x, z - wp.z) > 120), wp);
    if (hp) {
      this.farmhouse = { x: hp.x, z: hp.z, yaw: hyaw, w: fh?.w || 16, d: fh?.d || 12, letterbox: fh && toXZ(fh.letterbox) };
      this.footprints.push({ x: hp.x, z: hp.z, r: Math.hypot(this.farmhouse.w, this.farmhouse.d) / 2 + 4 });
    }
    const lh = feats.find(f => typeIncludes(f, 'lighthouse'));
    if (lh && featurePos(lh)) { this.lighthouse = featurePos(lh); this.footprints.push({ x: this.lighthouse.x, z: this.lighthouse.z, r: 6 }); }
  }

  // ------------------------------------------------------------------ fences
  _fences(feats) {
    const rng = this.rng;
    this.fences = new FenceSystem(this);
    let paddocks = [];
    for (const f of feats) {
      if (!typeIncludes(f, 'paddock', 'field')) continue;
      const poly = featurePoints(f);
      if (!poly || poly.length < 3) continue;
      paddocks.push({ poly, name: f.name || 'Paddock', stock: f.stock, id: f.id, area: polyArea(poly), c: polyCentroid(poly) });
    }
    if (!paddocks.length) paddocks = this._synthPaddocks();
    this.paddocks = paddocks;

    // Unique fence lines from paddock edges: skip parts already covered by an earlier fence (shared edges)
    const cover = new Map();
    const ck = (x, z) => Math.round(x / 3) * 100003 + Math.round(z / 3);
    const covered = (x, z) => {
      const ix = Math.round(x / 3), iz = Math.round(z / 3);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const arr = cover.get((ix + a) * 100003 + (iz + b));
        if (arr) for (const p of arr) if ((p.x - x) ** 2 + (p.z - z) ** 2 < 2.2 * 2.2) return true;
      }
      return false;
    };
    const addCover = (x, z) => { const k = ck(x, z); let a = cover.get(k); if (!a) cover.set(k, a = []); a.push({ x, z }); };
    const sealedNear = (x, z) => this._roadClear(x, z, true) < 25;
    const lines = [];
    const pushLine = (pts, base) => {
      if (pts.length < 2) return;
      let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      if (len < 8) return;
      const mid = pts[Math.floor(pts.length / 2)];
      const roadside = sealedNear(mid.x, mid.z);
      let pr = Infinity;
      for (const p of pts) pr = Math.min(pr, this._nearFall(p.x, p.z));
      lines.push({
        pts, priority: pr, name: base.name,
        type: roadside ? 'netting' : base.stock === 'cattle' ? 'std7' : (rng.chance(0.3) ? 'std8' : 'std7'),
        hot: !roadside && (base.stock === 'cattle' ? rng.chance(0.8) : rng.chance(0.2)),
      });
    };
    // edge walk: sample every 2.5 m, keep uncovered runs (plus one covered neighbour to join up)
    for (const pd of paddocks) {
      const poly = pd.poly;
      for (let i = 0; i < poly.length; i++) {
        const A = poly[i], B = poly[(i + 1) % poly.length];
        const L = Math.hypot(B.x - A.x, B.z - A.z);
        if (L < 0.5) continue;
        const n = Math.max(1, Math.round(L / 2.5));
        const flags = [];
        for (let k = 0; k <= n; k++) { const t = k / n; flags.push(covered(A.x + (B.x - A.x) * t, A.z + (B.z - A.z) * t)); }
        let k = 0;
        while (k <= n) {
          if (flags[k]) { k++; continue; }
          let e = k; while (e + 1 <= n && !flags[e + 1]) e++;
          const s0 = Math.max(0, k - 1), s1 = Math.min(n, e + 1);
          const P = (j) => ({ x: A.x + (B.x - A.x) * j / n, z: A.z + (B.z - A.z) * j / n });
          const chunks = Math.max(1, Math.ceil(((s1 - s0) * L / n) / 120));
          for (let c = 0; c < chunks; c++) {
            const j0 = s0 + Math.round((s1 - s0) * c / chunks), j1 = s0 + Math.round((s1 - s0) * (c + 1) / chunks);
            pushLine([P(j0), P(j1)], { name: `${pd.name} fence`, stock: pd.stock });
          }
          k = e + 1;
        }
        for (let j = 0; j <= n; j++) addCover(A.x + (B.x - A.x) * j / n, A.z + (B.z - A.z) * j / n);
      }
    }
    // merge collinear consecutive edge pieces into longer lines (fewer strainers, longer runs)
    const merged = [];
    for (const l of lines) {
      const prev = merged[merged.length - 1];
      let plen = 0;
      if (prev) for (let i = 1; i < prev.pts.length; i++) plen += Math.hypot(prev.pts[i].x - prev.pts[i - 1].x, prev.pts[i].z - prev.pts[i - 1].z);
      if (prev && plen < 120 && prev.name === l.name && prev.type === l.type && prev.hot === l.hot) {
        const a = prev.pts[prev.pts.length - 1], b = l.pts[0];
        if (Math.hypot(a.x - b.x, a.z - b.z) < 0.5) { prev.pts.push(...l.pts.slice(1)); prev.priority = Math.min(prev.priority, l.priority); continue; }
      }
      merged.push({ ...l, pts: l.pts.slice() });
    }

    // from a point, straight out one way, to the first fence in the road (which gets a post exactly there)
    const reachFrom = (p, ux, uz, max = 220) => {
      let best = null;
      const ex = p.x + ux * max, ez = p.z + uz * max;
      for (const ln of merged) for (let j = 0; j < ln.pts.length - 1; j++) {
        const c = ln.pts[j], d = ln.pts[j + 1];
        if (!segsCross(p.x, p.z, ex, ez, c.x, c.z, d.x, d.z)) continue;
        const den = (ex - p.x) * (d.z - c.z) - (ez - p.z) * (d.x - c.x);
        const t = ((c.x - p.x) * (d.z - c.z) - (c.z - p.z) * (d.x - c.x)) / den;
        if (t > 1e-3 && (!best || t < best.t)) best = { t, ln, j, x: p.x + (ex - p.x) * t, z: p.z + (ez - p.z) * t };
      }
      if (best) best.ln.pts.splice(best.j + 1, 0, { x: best.x, z: best.z });
      return best;
    };

    // the big paddocks are cut up, the way a farm that is actually grazed is: one or two fences across the long way
    for (const pd of paddocks) {
      if (!(pd.area > SUBDIVIDE_AREA)) continue;
      let sxx = 0, szz = 0, sxz = 0;
      for (const q of pd.poly) { const dx = q.x - pd.c.x, dz = q.z - pd.c.z; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; }
      const th = 0.5 * Math.atan2(2 * sxz, sxx - szz);                    // the long axis
      const lx = Math.cos(th), lz = Math.sin(th);
      let half = 0; for (const q of pd.poly) half = Math.max(half, Math.abs((q.x - pd.c.x) * lx + (q.z - pd.c.z) * lz));
      const cuts = pd.area > SUBDIVIDE_AREA * 2 ? [-0.3, 0.3] : [0];
      let n = 0;
      for (const cu of cuts) {
        const off = (cu + rng.range(-0.08, 0.08)) * half, sk = rng.range(-0.14, 0.14);
        const p = { x: pd.c.x + lx * off, z: pd.c.z + lz * off };
        if (!pointInPoly(p.x, p.z, pd.poly)) continue;
        // (across the long axis, a little off square)
        let ux = -lz + lx * sk, uz = lx + lz * sk; const ul = Math.hypot(ux, uz); ux /= ul; uz /= ul;
        const e0 = reachFrom(p, -ux, -uz, 420), e1 = reachFrom(p, ux, uz, 420);
        if (!e0 || !e1) continue;
        const len = Math.hypot(e1.x - e0.x, e1.z - e0.z);
        if (len < 40) continue;
        const pts = [{ x: e0.x, z: e0.z }];
        const k = Math.max(1, Math.ceil(len / 110));
        for (let i = 1; i < k; i++) pts.push({ x: e0.x + (e1.x - e0.x) * i / k, z: e0.z + (e1.z - e0.z) * i / k });
        pts.push({ x: e1.x, z: e1.z });
        let pr = Infinity; for (const q of pts) pr = Math.min(pr, this._nearFall(q.x, q.z));
        merged.push({ pts, priority: pr, name: `${pd.name} ${cuts.length > 1 ? (n ? 'top' : 'bottom') + ' ' : ''}cross fence`, type: pd.stock === 'cattle' ? 'std7' : (rng.chance(0.35) ? 'std8' : 'std7'),
          hot: pd.stock === 'cattle' ? rng.chance(0.7) : rng.chance(0.25) });
        n++;
      }
    }

    // a fence across every popular line (fun: something to hit), if nothing crosses it already
    let crossN = 0;
    for (const fl of this.fallLines) {
      let crosses = false;
      for (let i = 0; i < fl.length - 1 && !crosses; i++) {
        if (fl[i].s < 60 || fl[i].s > 420) continue;
        for (const l of merged) {
          if (l.priority > 30) continue;
          for (let j = 0; j < l.pts.length - 1; j++) {
            if (segsCross(fl[i].x, fl[i].z, fl[i + 1].x, fl[i + 1].z, l.pts[j].x, l.pts[j].z, l.pts[j + 1].x, l.pts[j + 1].z)) { crosses = true; break; }
          }
          if (crosses) break;
        }
      }
      if (crosses) continue;
      const k = fl.findIndex(p => p.s >= 160);
      if (k < 1) continue;
      const p = fl[k], q = fl[k - 1];
      const dx = p.x - q.x, dz = p.z - q.z, l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l, nz = dx / l;
      // it runs from one existing fence to another (a paddock subdivision), not from nowhere to nowhere
      const e0 = reachFrom(p, -nx, -nz), e1 = reachFrom(p, nx, nz);
      if (!e0 || !e1) continue;
      merged.push({ pts: [{ x: e0.x, z: e0.z }, { x: p.x, z: p.z }, { x: e1.x, z: e1.z }], priority: -1, name: `Cross fence ${++crossN}`, type: 'std7', hot: rng.chance(0.5) });
    }

    // gates / cattle stops from terrain features (cattle stop where the farm track meets the sealed road)
    let gateFeatures = null;
    const gf = feats.filter(f => hasType(f, 'gate', 'cattleStop', 'cattlestop'));
    if (gf.length) {
      gateFeatures = [];
      for (const f of gf) {
        const p = featurePos(f); if (!p) continue;
        const stop = /cattle/i.test(f.type) || (f.onRoad && this._roadClear(p.x, p.z, true) < 40);
        gateFeatures.push({ x: p.x, z: p.z, kind: stop ? 'stop' : 'gate', onRoad: !!f.onRoad });
      }
    }
    // cattle stop where a farm track crosses a fence near the sealed road (farm entrance)
    for (const road of this.roads) {
      if (road.sealed) continue;
      for (let i = 0; i < road.pts.length - 1; i++) {
        let a = road.pts[i], b = road.pts[i + 1];
        if (!this.roads.some(r => r.sealed && distToPolyline(a.x, a.z, r.pts) < 80)) continue;
        // tracks often stop at the road fence: extend the end segments by 12 m
        const sl = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = (b.x - a.x) / sl, uz = (b.z - a.z) / sl;
        if (i === road.pts.length - 2) b = { x: b.x + ux * 12, z: b.z + uz * 12 };
        if (i === 0) a = { x: a.x - ux * 12, z: a.z - uz * 12 };
        for (const l of merged) for (let j = 0; j < l.pts.length - 1; j++) {
          const c = l.pts[j], d = l.pts[j + 1];
          if (!segsCross(a.x, a.z, b.x, b.z, c.x, c.z, d.x, d.z)) continue;
          // intersection point
          const den = (b.x - a.x) * (d.z - c.z) - (b.z - a.z) * (d.x - c.x);
          const t = ((c.x - a.x) * (d.z - c.z) - (c.z - a.z) * (d.x - c.x)) / den;
          (gateFeatures ||= []).push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, kind: 'stop', onRoad: true });
          l.priority = Math.min(l.priority, 0);
        }
      }
    }
    // the Sounds: a back-yard fence behind each bach (Bach Run goes over them; where the yard runs up a cut bank too steep
    // for posts, or over the road, the fence builder leaves that part out, so the western three have none). Its front looks at the sea (props/sounds.js)
    if (this.kit === 'sounds') {
      for (const h of (feats.find((f) => f.type === 'baches') || {}).houses || []) {
        const yaw = Math.cos(h.yaw) > 0 ? h.yaw + Math.PI : h.yaw, hw = (h.w || 8) / 2 + 3, b0 = (h.d || 6) / 2 + 1.5, b1 = b0 + 11;
        const at = (lx, lz) => ({ x: h.x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, z: h.z - Math.sin(yaw) * lx + Math.cos(yaw) * lz });
        merged.push({ pts: [at(-hw, -b0), at(-hw, -b1), at(hw, -b1), at(hw, -b0)], priority: 0, name: 'Bach fence', type: 'std7', hot: false });
      }
    }
    this.gateFeatures = gateFeatures || [];
    // remote fences (far from every popular line) use wider post spacing with more battens
    for (const l of merged) this.fences.addLine(l.pts, { type: l.type, hot: l.hot, name: l.name, priority: l.priority, gates: l.pts.length > 1 ? 1 : 0, spacing: l.priority > 90 ? 7.5 : 5, remote: l.priority > 90 });
    const onRoadGate = this.gateFeatures.filter(g => g.onRoad);
    // no farmer fences a bluff: too steep to stand on, and the stock will not go there anyway
    const T = this.terrain;
    const tooSteep = (x, z) => Math.hypot(T.heightAt(x + 3, z) - T.heightAt(x - 3, z), T.heightAt(x, z + 3) - T.heightAt(x, z - 3)) / 6 > FENCE_MAX_SLOPE;
    const blocked = (x, z) => {
      if (tooSteep(x, z)) return true;
      if (this._inWater(x, z, 0.4) || this._inClear(x, z, 0.5) || this._inLaneStart(x, z, 0) || this._inBuilding(x, z, 0)) return true;
      if (this._roadClear(x, z, true) < 1.5) return true;
      if (this._roadClear(x, z) < 0.3) {
        for (const g of onRoadGate) if ((g.x - x) ** 2 + (g.z - z) ** 2 < 49) return false;
        return true;
      }
      return false;
    };
    this.fences.build(blocked, BUDGET.spans, gateFeatures);
  }

  _synthPaddocks() {
    const T = this.terrain, rng = this.rng;
    const xs = [], zs = [];
    for (let x = -720; x <= 720; x += 180) xs.push(x);
    for (let z = -660; z <= 660; z += 165) zs.push(z);
    const V = zs.map(z => xs.map(x => ({ x: x + rng.range(-25, 25), z: z + rng.range(-25, 25) })));
    const out = [];
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
      const poly = [V[j][i], V[j][i + 1], V[j + 1][i + 1], V[j + 1][i]];
      const c = polyCentroid(poly);
      if (T.heightAt(c.x, c.z) < 2) continue;
      out.push({ poly, name: `Paddock ${out.length + 1}`, stock: rng.chance(0.25) ? 'cattle' : 'sheep', area: polyArea(poly), c });
    }
    return out;
  }

  // ------------------------------------------------------------------ static farm buildings etc.
  _statics(feats) {
    const sb = new StaticBuilder(this);
    this.statics = sb;
    const rng = this.rng;
    if (this.woolshed) {
      const W = this.woolshed;
      sb.woolshed(W.x, W.z, W.yaw, W.w, W.d);
      if (this.yards) sb.yards(this.yards.x, this.yards.z, W.yaw, 20, 16);
      // ute parked beside the shed, quad nearby: first free spot around the shed (not on the track or a fence)
      const spots = [];
      const ax = Math.cos(W.yaw), az = -Math.sin(W.yaw), bx = Math.sin(W.yaw), bz = Math.cos(W.yaw);
      for (const [lx, lz] of [[4, W.d / 2 + 11], [-4, W.d / 2 + 11], [W.w / 2 + 6, W.d / 2 + 6], [4, -W.d / 2 - 11], [W.w / 2 + 6, -W.d / 2 - 6], [-4, -W.d / 2 - 11], [10, W.d / 2 + 15]]) {
        const x = W.x + ax * lx + bx * lz, z = W.z + az * lx + bz * lz;
        if (this._inWater(x, z) || this._inClear(x, z, 4) || this._inLaneStart(x, z, 3) || this._roadClear(x, z) < 1.5 || this._inBuilding(x, z, 1) || this._nearFenceLine(x, z, 3.5)) continue;
        spots.push({ x, z });
      }
      if (spots.length) {
        const u = spots.shift();
        sb.ute(u.x, u.z, W.yaw + 0.25);
        this.footprints.push({ x: u.x, z: u.z, r: 3.5 });
      }
      if (spots.length) this.quadSpot = { x: spots[0].x, z: spots[0].z, yaw: W.yaw - 0.4 };
    }
    if (this.farmhouse) sb.farmhouse(this.farmhouse.x, this.farmhouse.z, this.farmhouse.yaw, this.farmhouse.w, this.farmhouse.d);
    // trig on the summit
    const tf = feats.find(f => typeIncludes(f, 'trig', 'summit'));
    let tp = tf && featurePos(tf);
    if (!tp) {
      let best = null, bh = -Infinity;
      for (let x = -1000; x <= 1000; x += 16) for (let z = -1000; z <= 1000; z += 16) { const h = this.terrain.heightAt(x, z); if (h > bh) { bh = h; best = { x, z }; } }
      tp = best;
    }
    if (tp) {
      // nudge out of clear zones (spiral search)
      for (let r = 0, a = 0; r < 120 && (this._inClear(tp.x, tp.z, 3) || this._inLaneStart(tp.x, tp.z, 3)); r += 2, a += 0.7) tp = { x: tp.x + Math.cos(a) * r * 0.25, z: tp.z + Math.sin(a) * r * 0.25 };
      if (!this._inClear(tp.x, tp.z, 3)) { sb.trig(tp.x, tp.z); this.trigPos = tp; }
    }
    if (this.lighthouse) sb.lighthouse(this.lighthouse.x, this.lighthouse.z);
    for (const s of this.fences.stops) sb.cattleStop(s.x, s.z, s.dx, s.dz, s.L + 0.4);
    if (this.kit === 'sounds') soundsBuildings(this, feats, sb);     // (the baches, the jetty, the boats: props/sounds.js)
    this.staticMesh = null; // built after letterbox posts in _loose()
  }

  // ------------------------------------------------------------------ trees
  _trees(feats) {
    const rng = this.rng;
    const ts = this.trees = new TreeSystem(this);
    // (the themed stages keep a clear view, and a clear run, down to their mess: no trees between the launch and it)
    const themed = this.sites.filter((st) => st.theme && VENUES[st.theme]).map((st) => ({ a: toXZ(st.position), b: VENUES[st.theme] }));
    const onThemedLine = (x, z) => {
      for (const { a, b } of themed) {
        const L = Math.hypot(b.x - a.x, b.z - a.z), u = ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / (L * L);
        if (u > 0 && u < 1 && distToSeg(x, z, a.x, a.z, b.x, b.z) < 12 + u * L * 0.05) return true;
      }
      return false;
    };
    const ok = (x, z, pad = 3) => this._placeOk(x, z, pad) && !this._nearFenceLine(x, z, 1.2) && !onThemedLine(x, z);
    let budget = BUDGET.trees;
    // pōhutukawa: explicit tree lines first, else find the harbour bank
    const pohuPts = [];
    for (const f of feats) {
      if (!(typeIncludes(f, 'treeline') || (f.species && /p[oō]hutukawa/i.test(f.species)))) continue;
      const pts = featurePoints(f) || [];
      for (const p of pts) pohuPts.push({ ...p, species: /cabbage/i.test(f.species || '') ? 'cabbage' : /pine/i.test(f.species || '') ? 'pine' : /macro/i.test(f.species || '') ? 'macrocarpa' : 'pohutukawa' });
    }
    if (!pohuPts.length) {
      const edge = feats.find(f => typeIncludes(f, 'harbour', 'shore'));
      const pts = edge ? featurePoints(edge) : null;
      if (pts) {
        for (let i = 0; i < pts.length; i += Math.max(1, Math.round(pts.length / 40))) pohuPts.push({ x: pts[i].x, z: pts[i].z + rng.range(4, 14), species: 'pohutukawa' });
      } else {
        for (let x = -900; x <= 900; x += 40) {
          for (let z = -1000; z < 600; z += 4) { const h = this.terrain.heightAt(x, z); if (h > 1.2) { pohuPts.push({ x: x + rng.range(-8, 8), z: z + rng.range(3, 10), species: 'pohutukawa' }); break; } }
        }
      }
    }
    let nP = 0;
    for (const p of pohuPts) {
      if (budget <= 0 || nP >= 70) break;
      const h = this.terrain.heightAt(p.x, p.z);
      if (h < 0.8 || !ok(p.x, p.z, 4)) continue;
      ts.add(p.species, p.x, p.z, 'harbour bank'); budget--; nP++;
      if (p.species === 'pohutukawa' && rng.chance(0.35)) {
        const x2 = p.x + rng.range(-7, 7), z2 = p.z + rng.range(2, 7);
        if (this.terrain.heightAt(x2, z2) > 0.8 && ok(x2, z2, 4)) { ts.add('pohutukawa', x2, z2, 'harbour bank'); budget--; nP++; }
      }
    }
    // shelterbelts
    let belts = feats.filter(f => typeIncludes(f, 'shelter', 'windbreak', 'hedge')).map(f => ({ pts: featurePoints(f), species: f.species, name: f.name })).filter(b => b.pts && b.pts.length >= 2);
    if (!belts.length) belts = this._synthBelts();
    const cabbageBudget = 70;
    const beltBudget = Math.max(0, budget - cabbageBudget);
    let total = 0;
    for (const b of belts) for (let i = 1; i < b.pts.length; i++) total += Math.hypot(b.pts[i].x - b.pts[i - 1].x, b.pts[i].z - b.pts[i - 1].z);
    const spacing = Math.max(4.5, total / Math.max(1, beltBudget));
    let placed = 0;
    for (const b of belts) {
      const sp = /pine/i.test(b.species || '') ? 'pine' : /p[oō]hutukawa/i.test(b.species || '') ? 'pohutukawa' : /macro/i.test(b.species || '') ? 'macrocarpa' : (rng.chance(0.5) ? 'pine' : 'macrocarpa');
      let carry = 0;
      for (let i = 1; i < b.pts.length; i++) {
        const A = b.pts[i - 1], B = b.pts[i];
        const L = Math.hypot(B.x - A.x, B.z - A.z);
        for (let d = carry; d < L; d += spacing * rng.range(0.85, 1.15)) {
          if (placed >= beltBudget) break;
          const t = d / L;
          const x = A.x + (B.x - A.x) * t + rng.range(-1, 1), z = A.z + (B.z - A.z) * t + rng.range(-1, 1);
          if (!ok(x, z, 3)) continue;
          ts.add(sp, x, z, b.name || 'shelterbelt'); placed++;
        }
        carry = 0;
      }
    }
    budget -= placed;
    // cabbage trees dotted in paddocks
    let nc = 0;
    for (let tries = 0; tries < 600 && nc < Math.min(cabbageBudget, budget); tries++) {
      const pd = rng.pick(this.paddocks);
      const x = pd.c.x + rng.range(-60, 60), z = pd.c.z + rng.range(-60, 60);
      if (!pointInPoly(x, z, pd.poly) || distToPolyline(x, z, pd.poly, true) < 4 || !ok(x, z, 5) || this._nearFall(x, z, 120) < 8) continue;
      ts.add('cabbage', x, z, pd.name); nc++;
    }
    // gorse: bush patches, gully line, steep faces
    let ng = 0;
    const gorseAt = (x, z) => { if (ng < BUDGET.gorse && ok(x, z, 2) && this._nearFall(x, z, 100) > 6) { ts.add('gorse', x, z); ng++; } };
    for (const f of feats) {
      if (!typeIncludes(f, 'bush', 'gorse', 'scrub')) continue;
      const p = featurePos(f); if (!p) continue;
      const r = featureRadius(f, 30);
      const n = Math.min(16, Math.round(r / 3));
      for (let k = 0; k < n; k++) { const a = rng.range(0, Math.PI * 2), d = Math.sqrt(rng.next()) * r; gorseAt(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d); }
    }
    for (const f of feats) {
      if (!typeIncludes(f, 'gully')) continue;
      const pts = featurePoints(f); if (!pts) continue;
      const w = (f.scrubWidth || f.width || 30) / 2;
      for (let i = 0; i < pts.length; i += Math.max(1, Math.round(pts.length / 24))) gorseAt(pts[i].x + rng.range(-w, w), pts[i].z + rng.range(-w, w));
    }
    for (let tries = 0; tries < 400 && ng < BUDGET.gorse * 0.6; tries++) {
      const x = rng.range(-850, 850), z = rng.range(-650, 850);
      const T = this.terrain;
      const s = Math.hypot(T.heightAt(x + 4, z) - T.heightAt(x - 4, z), T.heightAt(x, z + 4) - T.heightAt(x, z - 4)) / 8;
      if (s > 0.45) gorseAt(x, z);
    }
    if (this.kit === 'sounds') this.soundsFlora = soundsTrees(this, feats, (x, z, pad) => ok(x, z, pad));
    this.flora = moreFlora(this, feats, { trees: BUDGET.moreTrees, bushes: BUDGET.bushes });
    ts.build();
  }

  _nearFenceLine(x, z, d) {
    if (!this._postGrid) {
      this._postGrid = new Map();
      for (const sp of this.wallSpans ? [...this.fences.spans, ...this.wallSpans] : this.fences.spans) {
        const k = Math.floor((sp.a.x + sp.b.x) / 16) * 100003 + Math.floor((sp.a.z + sp.b.z) / 16);
        let a = this._postGrid.get(k); if (!a) this._postGrid.set(k, a = []); a.push(sp);
      }
    }
    const ix = Math.floor(x / 8), iz = Math.floor(z / 8);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = this._postGrid.get((ix + i) * 100003 + (iz + j));
      if (a) for (const sp of a) if (distToSeg(x, z, sp.a.x, sp.a.z, sp.b.x, sp.b.z) < d) return true;
    }
    return false;
  }

  _synthBelts() {
    const rng = this.rng, out = [];
    const edges = [];
    for (const pd of this.paddocks) for (let i = 0; i < pd.poly.length; i++) edges.push([pd.poly[i], pd.poly[(i + 1) % pd.poly.length]]);
    for (let k = 0; k < 6 && edges.length; k++) {
      const [A, B] = rng.pick(edges);
      const L = Math.hypot(B.x - A.x, B.z - A.z); if (L < 60) continue;
      const nx = -(B.z - A.z) / L * 5, nz = (B.x - A.x) / L * 5;
      out.push({ pts: [{ x: A.x + nx, z: A.z + nz }, { x: B.x + nx, z: B.z + nz }], species: rng.chance(0.5) ? 'pine' : 'macrocarpa', name: 'Shelterbelt' });
    }
    return out;
  }

  // ------------------------------------------------------------------ power poles along sealed roads
  _power() {
    const poles = [], lines = [];
    const T = this.terrain;
    for (const road of this.roads) {
      if (!road.sealed) continue;
      let run = [];
      const flush = () => {
        for (let i = 0; i < run.length - 1; i++) {
          const a = run[i], b = run[i + 1];
          for (const off of [-0.95, 0, 0.95]) {
            const ax = a.x + a.cx * off, az = a.z + a.cz * off, bx = b.x + b.cx * off, bz = b.z + b.cz * off;
            const ay = a.y + 9.1, by = b.y + 9.1;
            for (let k = 0; k < 6; k++) {
              for (const e of [k, k + 1]) {
                const t = e / 6;
                lines.push(ax + (bx - ax) * t, ay + (by - ay) * t - 0.7 * 4 * t * (1 - t), az + (bz - az) * t);
              }
            }
          }
        }
        run = [];
      };
      let acc = 0;
      const pts = road.pts;
      for (let i = 1; i < pts.length && poles.length < BUDGET.poles; i++) {
        const A = pts[i - 1], B = pts[i];
        const L = Math.hypot(B.x - A.x, B.z - A.z); if (L < 1e-3) continue;
        const dx = (B.x - A.x) / L, dz = (B.z - A.z) / L;
        for (let d = 50 - acc; d < L; d += 50) {
          const x = A.x + dx * d - dz * (road.hw + 4), z = A.z + dz * d + dx * (road.hw + 4);
          if (!this._placeOk(x, z, 1) || this._nearFenceLine(x, z, 0.8)) { flush(); continue; }
          const y = T.heightAt(x, z);
          const yaw = Math.atan2(-dz, dx);
          const p = { x, y, z, yaw, cx: Math.sin(yaw), cz: Math.cos(yaw) };
          poles.push(p); run.push(p);
          this.addCollider({ type: 'cylinder', x, z, y0: y - 1, y1: y + 9.3, r: 0.15, mass: Infinity, material: { ...MATERIALS.WOODY, stiffness: 1.2e6 }, stiffness: 1.2e6, damping: MATERIALS.WOODY.damping, kind: 'pole', name: 'Power pole', broken: false });
        }
        acc = (acc + L) % 50;
      }
      flush();
    }
    this.poles = poles;
    this.powerGroup = poles.length ? buildPoles(this, poles, lines) : null;
  }

  // ------------------------------------------------------------------ troughs & rocks
  _troughsRocks(feats) {
    const rng = this.rng;
    const troughs = [];
    const addTrough = (x, z) => {
      if (troughs.length >= BUDGET.troughs || !this._placeOk(x, z, 2) || this._nearFenceLine(x, z, 1.4)) return;
      const y = this.terrain.heightAt(x, z);
      troughs.push({ x, y, z, yaw: rng.range(0, 6.28) });
      this.addCollider({ type: 'cylinder', x, z, y0: y - 0.2, y1: y + 0.55, r: 0.95, mass: Infinity, material: { ...MATERIALS.CONCRETE }, stiffness: MATERIALS.CONCRETE.stiffness, damping: MATERIALS.CONCRETE.damping, kind: 'trough', name: 'Concrete water trough', broken: false });
    };
    const ts = feats.filter(f => typeIncludes(f, 'trough'));
    if (ts.length) for (const f of ts) { const p = featurePos(f); if (p) addTrough(p.x, p.z); }
    else for (const pd of this.paddocks) { if (pd.stock !== 'none') addTrough(pd.c.x + rng.range(-15, 15), pd.c.z + rng.range(-15, 15)); }
    for (const p of this.ponds) addTrough(p.x + p.r + 6, p.z);
    this.troughMesh = troughs.length ? instancedStatic(troughGeo(), troughs, 'troughs') : null;

    const rocks = [];
    const addRock = (x, z, s) => {
      if (rocks.length >= BUDGET.rocks || this._inClear(x, z, 3) || this._inLaneStart(x, z, 2) || this._inBuilding(x, z, 1) || this._roadClear(x, z) < 1 || this._nearFenceLine(x, z, s + 0.5)) return;
      const y = this.terrain.heightAt(x, z);
      rocks.push({ x, y: y + s * 0.25, z, yaw: rng.range(0, 6.28), sx: s, sy: s, sz: s, color: rng.chance(0.5) ? 0xd9d2c2 : 0xb8b2a5 });
      this.addCollider({ type: 'sphere', cx: x, cy: y + s * 0.2, cz: z, r: s * 0.85, mass: Infinity, material: { ...MATERIALS.ROCK }, stiffness: MATERIALS.ROCK.stiffness, damping: MATERIALS.ROCK.damping, kind: 'rock', name: 'Papa rock', broken: false });
    };
    for (const f of feats) {
      if (!typeIncludes(f, 'outcrop', 'rock', 'boulder')) continue;
      const p = featurePos(f); if (!p) continue;
      const r = featureRadius(f, 8);
      for (let k = 0; k < 3; k++) addRock(p.x + rng.range(-r, r) * 0.6, p.z + rng.range(-r, r) * 0.6, rng.range(0.7, 1.6));
    }
    if (!rocks.length) for (let k = 0; k < 40 && rocks.length < 10; k++) { const x = rng.range(-800, 800), z = rng.range(-600, 600); if (this.terrain.heightAt(x, z) > 3) addRock(x, z, rng.range(0.6, 1.4)); }
    this.rockMesh = rocks.length ? instancedStatic(rockGeo(), rocks, 'rocks') : null;
  }

  // ------------------------------------------------------------------ bales, letterboxes, quad
  _loose() {
    const rng = this.rng;
    const L = this.loose = new LooseSystem(this);
    const sb = this.statics;
    let nb = 0;
    const baleRow = (x, z, dx, dz, n) => {
      for (let i = 0; i < n && nb < BUDGET.bales; i++) {
        const bx = x + dx * i * 1.3, bz = z + dz * i * 1.3;
        if (!this._placeOk(bx, bz, 1) || this._nearFenceLine(bx, bz, 1.2)) continue;
        L.add({ kind: 'bale', x: bx, z: bz, yaw: rng.range(0, 6.28), wrap: rng.chance(0.3) ? 0x2f5d34 : 0x161616, mass: Math.round(rng.range(480, 650)) });
        nb++;
      }
    };
    if (this.woolshed) {
      const W = this.woolshed;
      const ox = -Math.sin(W.yaw), oz = -Math.cos(W.yaw); // local −Z side
      const ax = Math.cos(W.yaw), az = -Math.sin(W.yaw);
      baleRow(W.x + ox * (W.d / 2 + 6) - ax * 6, W.z + oz * (W.d / 2 + 6) - az * 6, ax, az, 8);
    }
    // bale rows beside popular lines (close enough to clip, not in the way)
    for (const fl of this.fallLines) {
      if (nb >= BUDGET.bales) break;
      const k = fl.findIndex(p => p.s >= 240 + rng.range(0, 120));
      if (k < 1) continue;
      const p = fl[k], q = fl[k - 1];
      const dx = p.x - q.x, dz = p.z - q.z, l = Math.hypot(dx, dz) || 1;
      const side = rng.chance(0.5) ? 1 : -1;
      const nx = -dz / l * side, nz = dx / l * side;
      baleRow(p.x + nx * rng.range(7, 12), p.z + nz * rng.range(7, 12), dx / l, dz / l, 4);
    }
    // letterboxes on the sealed road: farm gate one + neighbours'
    const boxes = [];
    const fhLb = this.farmhouse && this.farmhouse.letterbox;
    if (fhLb) boxes.push(fhLb);
    const sealed = this.roads.filter(r => r.sealed);
    if (sealed.length) {
      const road = sealed[0];
      if (!fhLb && this.farmhouse) {
        let best = null, bd = Infinity;
        for (const p of road.pts) { const d = Math.hypot(p.x - this.farmhouse.x, p.z - this.farmhouse.z); if (d < bd) { bd = d; best = p; } }
        if (best) boxes.push({ x: best.x, z: best.z, offset: true });
      }
      for (let k = 0; k < 4 && boxes.length < 5; k++) {
        const p = road.pts[Math.floor(rng.range(0.1, 0.9) * road.pts.length)];
        boxes.push({ x: p.x, z: p.z, offset: true });
      }
    }
    const types = ['microwave', 'classic', 'fridge', 'classic', 'microwave'];
    let nl = 0;
    for (const bxp of boxes) {
      let { x, z } = bxp;
      // push to the road verge (letterboxes sit on the shoulder, facing the road)
      let best = null, bd = Infinity, roadPt = null;
      for (const r of sealed) for (let i = 0; i < r.pts.length - 1; i++) {
        const A = r.pts[i], B = r.pts[i + 1];
        const d = distToSeg(x, z, A.x, A.z, B.x, B.z);
        if (d < bd) { bd = d; best = { A, B, hw: r.hw }; }
      }
      let yaw = 0;
      if (best) {
        const { A, B, hw } = best;
        const L2 = Math.hypot(B.x - A.x, B.z - A.z) || 1;
        const dx = (B.x - A.x) / L2, dz = (B.z - A.z) / L2;
        const t = clamp(((x - A.x) * dx + (z - A.z) * dz), 0, L2);
        roadPt = { x: A.x + dx * t, z: A.z + dz * t };
        let nx = dz, nz = -dx; // right of the road; pick the side the box was on
        if ((x - roadPt.x) * nx + (z - roadPt.z) * nz < 0) { nx = -nx; nz = -nz; }
        if (bxp.offset || bd < hw + 0.8 || bd > hw + 6) { x = roadPt.x + nx * (hw + 1.6); z = roadPt.z + nz * (hw + 1.6); }
        yaw = Math.atan2(nz, -nx); // door (+X local) faces the road
      }
      if (this._inWater(x, z) || this._inClear(x, z, 2) || this._inBuilding(x, z, 0) || boxes.length > 1 && this.loose.list.some(b => b.kind === 'letterbox' && Math.hypot(b.x0 - x, b.z0 - z) < 25)) continue;
      const top = sb.letterboxPost(x, z);
      const T = types[nl++ % types.length];
      const hy = { classic: 0.17, microwave: 0.16, fridge: 0.42 }[T];
      L.add({ kind: 'letterbox', type: T, x, z, yaw, y: top + hy });
    }
    const q = this.quadSpot;
    if (q && !this._inWater(q.x, q.z) && !this._inClear(q.x, q.z, 2) && !this._nearFenceLine(q.x, q.z, 1.2)) L.add({ kind: 'quad', ...this.quadSpot });
    L.build();
    this.staticMesh = sb.build();
  }

  // ------------------------------------------------------------------ sheep & cattle
  _animals() {
    const rng = this.rng;
    const A = this.animals = new AnimalSystem(this);
    const sheepP = this.paddocks.filter(p => p.stock !== 'none' && p.stock !== 'cattle');
    const cattleP = this.paddocks.filter(p => p.stock === 'cattle');
    const byLane = (arr) => arr.map(p => ({ p, d: this._nearFall(p.c.x, p.c.z) + rng.range(0, 150) })).sort((a, b) => a.d - b.d).map(o => o.p);
    const place = (kind, pads, total, mobSize, breedFn) => {
      let n = 0;
      for (const pd of byLane(pads)) {
        if (n >= total) break;
        const mob = Math.min(total - n, mobSize());
        // mob centre somewhere inside, then scatter
        let cx = pd.c.x, cz = pd.c.z;
        for (let t = 0; t < 20; t++) {
          const x = pd.c.x + rng.range(-50, 50), z = pd.c.z + rng.range(-50, 50);
          if (pointInPoly(x, z, pd.poly) && this._animalOk(x, z)) { cx = x; cz = z; break; }
        }
        const region = { poly: pd.poly };
        const breed = breedFn();
        let placed = 0;
        for (let t = 0; t < mob * 12 && placed < mob; t++) {
          const spread = kind === 'sheep' ? 22 : 28;
          const x = cx + rng.gauss() * spread, z = cz + rng.gauss() * spread;
          if (!pointInPoly(x, z, pd.poly) || distToPolyline(x, z, pd.poly, true) < 3 || !this._animalOk(x, z) || this._inLaneStart(x, z, 3) || this._inClear(x, z, 3) || this._nearFenceLine(x, z, 2.5)) continue;
          const a = A.add(kind, x, z, rng.range(-Math.PI, Math.PI), region, breed);
          if (kind === 'sheep' && rng.chance(0.04)) a.black = true;
          placed++;
        }
        n += placed;
      }
      return n;
    };
    const ns = place('sheep', sheepP.length ? sheepP : this.paddocks, BUDGET.sheep, () => rng.int(12, 20), () => (rng.chance(0.65) ? 'Romney' : 'Perendale'));
    if (ns < BUDGET.sheep * 0.5 && this.paddocks.length) place('sheep', this.paddocks, BUDGET.sheep - ns, () => 15, () => 'Romney');
    place('cow', cattleP.length ? cattleP : this.paddocks, BUDGET.cattle, () => rng.int(6, 10), () => (rng.chance(0.6) ? 'Angus' : 'Hereford'));
    moreAnimals(this);
    A.build();
  }
}

Props.prototype._stuff = function (feats) { layoutStuff(this, feats); };

function noop() {}
function isSealed(s) { return s.sealed; }
