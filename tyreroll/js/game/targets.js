// Scoring targets: four big hoops per launch spot, standing where tyres thrown from that spot tend to go.
// They are not solid: a tyre passes straight through and nothing about its motion changes. Going through
// one just scores. The same spot always has the same targets, so two players see the same course.
//
//   const targets = new Targets(terrain)
//   scene.add(targets.mesh)
//   targets.setSite(site)                       // (re)build the course for a launch spot
//   targets.reset()                             // all targets live again (new run)
//   const hits = targets.update(dt, time, position, radius)   // -> array of targets just passed through (usually empty)
//   targets.markTaken(id, byOther)              // show a target as taken (e.g. by the other player) without scoring
//   targets.list -> [{ id, name, x, y, z, r, points, air, nx, nz }]
import * as THREE from '../../vendor/three.module.min.js';
import { TARGET_DATA } from './targetData.js';

const ARCS = [55, 135, 250, 390];             // metres along the fall line
const SIDE = [0, 7, -11, 9];                  // metres off the line (so aim matters)
const LIFT = [0, 0, 3.2, 0];                  // extra height: the third one needs a bounce
const RADIUS = [2.4, 2.1, 2.6, 2.0];
const POINTS = [200, 350, 700, 500];
const NAMES = ['Warm-up hoop', 'Side hoop', 'Sky hoop', 'Long shot'];

/** Follow the fall line from a launch spot. Returns points every 2 m: [{x, z, dx, dz, s}]. */
export function traceFallLine(terrain, site, maxLen = 460) {
  const h = (x, z) => (terrain.baseHeightAt ? terrain.baseHeightAt(x, z) : terrain.heightAt(x, z));
  let x = site.position.x, z = site.position.z;
  let dx = -Math.sin(site.heading), dz = -Math.cos(site.heading);
  const pts = [];
  const step = 2, e = 6;
  for (let s = 0; s <= maxLen; s += step) {
    pts.push({ x, z, dx, dz, s });
    // downhill direction from a broad finite difference (ignores small bumps)
    const gx = (h(x + e, z) - h(x - e, z)) / (2 * e), gz = (h(x, z + e) - h(x, z - e)) / (2 * e);
    const gl = Math.hypot(gx, gz);
    if (gl > 0.02) {
      // a tyre has momentum: turn toward the fall line gradually, faster on steeper ground
      const k = Math.min(0.2, 0.04 + gl * 0.25);
      dx = dx * (1 - k) - (gx / gl) * k; dz = dz * (1 - k) - (gz / gl) * k;
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    }
    x += dx * step; z += dz * step;
    if (Math.abs(x) > 990 || Math.abs(z) > 990) break;
    if (h(x, z) < (terrain.waterLevel || 0) + 0.6) break;       // reached the water
  }
  return pts;
}

/** Where the targets go for a site (pure data; used by the tests and by both players). */
export function planTargets(terrain, site) {
  // Normal case: hoops placed where simulated tyres really go (tools/plan-targets.mjs).
  const data = TARGET_DATA[site.id];
  if (data && data.length) {
    return data.map((d) => ({
      id: `${site.id}-t${d.i + 1}`, name: d.name, index: d.i, x: d.x, y: d.y, z: d.z, r: d.r, points: d.points, air: !!d.air,
      nx: d.nx, nz: d.nz, groundY: terrain.heightAt(d.x, d.z), taken: false, takenBy: null, pop: 0,
    }));
  }
  // Unknown spot: fall back to following the fall line.
  const line = traceFallLine(terrain, site);
  const out = [];
  if (line.length < 12) return out;
  const total = line[line.length - 1].s;
  for (let i = 0; i < ARCS.length; i++) {
    // squeeze the course into short runs (gully, harbour edge) rather than dropping targets
    const s = total >= ARCS[ARCS.length - 1] + 10 ? ARCS[i] : (ARCS[i] / (ARCS[ARCS.length - 1] + 10)) * total;
    if (s < 25) continue;
    const p = line[Math.min(line.length - 1, Math.round(s / 2))];
    // sideways: perpendicular to the line, flipped if that side is water or far too steep to reach
    let side = SIDE[i];
    const px = -p.dz, pz = p.dx;
    let x = p.x + px * side, z = p.z + pz * side;
    const ground = terrain.groundAt ? terrain.groundAt(x, z) : null;
    if (ground && ground.isWater) { side = -side; x = p.x + px * side; z = p.z + pz * side; }
    const g2 = terrain.groundAt ? terrain.groundAt(x, z) : null;
    if (g2 && g2.isWater) { x = p.x; z = p.z; }
    const r = RADIUS[i];
    const gy = terrain.heightAt(x, z);
    out.push({
      id: `${site.id}-t${i + 1}`, name: NAMES[i], index: i,
      x, z, y: gy + r * 0.92 + LIFT[i] + 0.25, r, points: POINTS[i], air: LIFT[i] > 0,
      nx: p.dx, nz: p.dz, groundY: gy, taken: false, takenBy: null, pop: 0,
    });
  }
  return out;
}

function ringTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  const rings = [[62, 'rgba(255,255,255,0.20)'], [46, 'rgba(255,140,20,0.26)'], [30, 'rgba(255,255,255,0.22)'], [14, 'rgba(255,60,40,0.42)']];
  for (const [r, col] of rings) { c.fillStyle = col; c.beginPath(); c.arc(64, 64, r, 0, Math.PI * 2); c.fill(); }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Targets {
  constructor(terrain) {
    this.terrain = terrain;
    this.mesh = new THREE.Group();
    this.mesh.name = 'targets';
    this.list = [];
    this.site = null;
    this._nodes = [];
    this._prev = new THREE.Vector3();
    this._hasPrev = false;
    this._hits = [];
    const canDraw = typeof document !== 'undefined';
    // shared geometry/materials: 4 targets x 4 small meshes
    this._ringGeo = new THREE.TorusGeometry(1, 0.075, 8, 40);
    this._discGeo = new THREE.CircleGeometry(0.93, 32);
    this._beamGeo = new THREE.CylinderGeometry(0.1, 0.32, 1, 8, 1, true);
    this._poleGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 5);
    this._stripe = new THREE.MeshBasicMaterial({ color: 0xff7a14, fog: true });
    this._stripeAir = new THREE.MeshBasicMaterial({ color: 0xffd21e, fog: true });
    this._taken = new THREE.MeshBasicMaterial({ color: 0x6fe06f, transparent: true, opacity: 0.6, fog: true });
    this._takenOther = new THREE.MeshBasicMaterial({ color: 0x9aa4ad, transparent: true, opacity: 0.45, fog: true });
    this._disc = new THREE.MeshBasicMaterial({ map: canDraw ? ringTexture() : null, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true });
    this._beam = new THREE.MeshBasicMaterial({ color: 0xffc23a, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.AdditiveBlending });
    this._pole = new THREE.MeshBasicMaterial({ color: 0xe8e8e8, fog: true });
  }

  setSite(site) {
    this.site = site;
    for (const n of this._nodes) this.mesh.remove(n.group);
    this._nodes = [];
    this.list = site ? planTargets(this.terrain, site) : [];
    for (const t of this.list) {
      const g = new THREE.Group();
      g.position.set(t.x, t.y, t.z);
      // the hoop stands upright, facing back up the line of travel
      g.rotation.y = Math.atan2(t.nx, t.nz);
      const ring = new THREE.Mesh(this._ringGeo, t.air ? this._stripeAir : this._stripe);
      ring.scale.setScalar(t.r);
      const disc = new THREE.Mesh(this._discGeo, this._disc);
      disc.scale.setScalar(t.r);
      disc.renderOrder = 3;
      // a faint beam so the hoop can be found from the hilltop
      const beam = new THREE.Mesh(this._beamGeo, this._beam);
      const bh = 26 + t.r * 4;
      beam.scale.set(t.r * 0.6, bh, t.r * 0.6);
      beam.position.y = t.r + bh / 2;
      beam.renderOrder = 4;
      g.add(ring, disc, beam);
      // two thin poles down to the ground (or one long tether for the sky hoop)
      for (const sx of t.air ? [0] : [-1, 1]) {
        const top = t.air ? -t.r : -t.r * 0.45;            // where the pole meets the hoop (relative to its centre)
        const len = Math.max(0.3, t.y + top - t.groundY + 0.6);
        const pole = new THREE.Mesh(this._poleGeo, this._pole);
        pole.scale.set(1, len, 1);
        pole.position.set(sx * t.r * 0.9, top - len / 2, 0);
        g.add(pole);
      }
      this.mesh.add(g);
      this._nodes.push({ group: g, ring, disc, beam, t });
    }
    this._hasPrev = false;
    return this.list;
  }

  reset() {
    for (const n of this._nodes) {
      n.t.taken = false; n.t.takenBy = null; n.t.pop = 0;
      n.ring.material = n.t.air ? this._stripeAir : this._stripe;
      n.disc.visible = true; n.beam.visible = true;
      n.group.scale.setScalar(1);
    }
    this._hasPrev = false;
  }

  /** Show a target as taken. byOther: the other player got it (still scoreable by me). */
  markTaken(id, byOther = false) {
    const n = this._nodes.find((k) => k.t.id === id);
    if (!n) return;
    if (byOther) {
      if (!n.t.taken) n.ring.material = this._takenOther;
      n.t.takenBy = n.t.takenBy || 'other';
      return;
    }
    n.t.taken = true; n.t.takenBy = 'me'; n.t.pop = 1;
    n.ring.material = this._taken;
    n.disc.visible = false; n.beam.visible = false;
  }

  /**
   * Advance animations and test the tyre against the hoops. position = tyre centre (or null when no run is on).
   * Returns the targets passed through since the last call (already marked taken).
   */
  update(dt, time, position, radius = 0.3) {
    const hits = this._hits; hits.length = 0;
    for (const n of this._nodes) {
      const t = n.t;
      if (!t.taken) n.disc.rotation.z = time * 0.6 + t.index;
      if (t.pop > 0) { t.pop = Math.max(0, t.pop - dt * 2.2); n.group.scale.setScalar(1 + Math.sin(t.pop * Math.PI) * 0.35); }
    }
    if (!position) { this._hasPrev = false; return hits; }
    if (this._hasPrev) {
      const a = this._prev, b = position;
      for (const n of this._nodes) {
        const t = n.t;
        if (t.taken) continue;
        // signed distance to the hoop's plane before and after this step
        const da = (a.x - t.x) * t.nx + (a.z - t.z) * t.nz;
        const db = (b.x - t.x) * t.nx + (b.z - t.z) * t.nz;
        let hit = false;
        const reach = t.r + radius * 0.5;
        if ((da < 0) !== (db < 0)) {
          const f = da / (da - db);
          const cx = a.x + (b.x - a.x) * f - t.x, cy = a.y + (b.y - a.y) * f - t.y, cz = a.z + (b.z - a.z) * f - t.z;
          hit = cx * cx + cy * cy + cz * cz <= reach * reach;
        } else if (Math.abs(db) < radius + 0.3) {
          // lingering in the hoop's plane (rolling across it sideways)
          const cx = b.x - t.x, cy = b.y - t.y, cz = b.z - t.z;
          hit = cx * cx + cy * cy + cz * cz <= (t.r * 0.8) * (t.r * 0.8);
        }
        if (hit) { this.markTaken(t.id, false); hits.push(t); }
      }
    }
    this._prev.copy(position);
    this._hasPrev = true;
    return hits;
  }
}
