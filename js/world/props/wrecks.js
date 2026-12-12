// Buildings that fall down. Every building (Awhitu's woolshed and farmhouse, the houses, sheds, shrines, pagodas,
// stupas, the gompa, the mani walls, the baches and boatsheds) is drawn into the one merged static mesh (scenery.js
// StaticBuilder) like before, but each one's stretch of that mesh and its colliders are remembered here as a piece.
// A tyre that pushes on a piece hard enough (its J, from how big it is: a shed ~110 N·s, a house ~220, the biggest 260;
// a car tyre at 15 m/s carries ~270), or a fast one that has pushed as much as a building gives (TUNING.give), caves it in: its colliders let the tyre through in that very physics step, and in
// the next frame the building is pushed down into a heap of its own walls and roof, a cloud of dust and a shower of
// bits go up, and it scores. Hit less hard, it holds and clangs as it always did. reset() stands everything back up.
//
//   const W = sb.wrecks                         (made by the StaticBuilder; props.wrecks is the same)
//   W.begin(gb) ... W.end(gb)                   round one building's drawing (StaticBuilder does this for its builders)
//   W.attach(mesh)                              the merged mesh is built: remember each piece's vertices
//   W.update(dt)   W.reset()   W.force(id, dx, dz)   (two-player: the other phone says it fell, net/propSync.js)
//
// The collapse is an event like the stuff's: 'stuff' { what: 'collapse', kind: 'building', id: 'bd<n>', name, award,
// cost, snd, x, y, z, dx, dz }. No allocation in contact(): it runs inside the physics step.
import { THREE, clamp } from './util.js';

const GLASS_BIT = 0xc4e2ea;        // what a broken window pane flies as
const SQUASH = 0.14;            // what is left of its height
const LEAN = 0.35;              // how far (per metre of height) it falls over the way it was pushed
const WINDOW = 0.3;             // s: pushes this close together add up

function wreckOnContact(info) { this._sys.contact(this, info); }
// (physics/tyreBody.js: a fast tyre has pushed on it as much as a building gives: TUNING.give. Down it comes.)
function wreckOnGive(c) { const S = c._sys; if (S.props.puppet || c._wk.down) return false; S._fall(c._wk); return true; }
const hash = (n) => { const v = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };

/** How hard a building must be hit to fall (N·s), from the volume of its colliders (m³). */
export function wreckJ(volume) { return clamp(30 * Math.cbrt(Math.max(1, volume)), 60, 260); }

export class WreckSystem {
  constructor(props) {
    this.props = props;
    this.list = [];
    this.cur = null;
    this.mesh = null;
    this.queue = [];
  }

  /** Start a building: everything drawn and every collider added until end() is its. */
  begin(gb) {
    if (this.cur) return false;              // (a builder that calls another: the outer one is the building)
    this.cur = { id: this.list.length + 1, v0: gb.pos.length / 3, v1: 0, colliders: [], name: '', kind: '', J: 0, Jacc: 0, jAge: 9, px: 0, pz: 0, down: false, shown: false, x: 0, y: 0, z: 0 };
    this.props._wreckCur = this.cur;
    return true;
  }

  end(gb) {
    const w = this.cur;
    this.cur = null; this.props._wreckCur = null;
    if (!w) return null;
    w.v1 = gb.pos.length / 3;
    if (!w.colliders.length || w.v1 <= w.v0) return null;     // (nothing to hit, or nothing drawn)
    let vol = 0;
    for (const c of w.colliders) {
      vol += c.type === 'box' ? 8 * c.hx * c.hy * c.hz : c.type === 'cylinder' ? Math.PI * c.r * c.r * (c.y1 - c.y0) : 0;
      c.onContact = wreckOnContact; c.onGive = wreckOnGive; c._sys = this; c._wk = w;
    }
    const c0 = w.colliders.reduce((a, c) => (c.type === 'box' && (!a || c.hx * c.hz > a.hx * a.hz) ? c : a), null) || w.colliders[0];
    w.name = c0.name || 'Building'; w.kind = c0.kind || 'building';
    w.J = wreckJ(vol);
    for (const c of w.colliders) c.breakJ = w.J;      // (what a tyre giving way pays at most: physics/tyreBody.js)
    const pts = Math.round(clamp(w.J * 4, 300, 1200) / 10) * 10;
    w.award = { key: 'building', pts, hit: `Flattened the ${w.name.toLowerCase()}!`, line: 'Buildings flattened', group: 'farm', destructive: true };
    w.cost = Math.round(w.J * 180 / 100) * 100;
    w.snd = /iron|tin|shed/i.test(w.name + w.kind) ? 'tin' : /stone|stupa|gompa|mani|chorten/i.test(w.name + w.kind) ? 'crunch' : 'wood';
    this.list.push(w);
    return w;
  }

  /** The merged mesh is built: keep each piece's own vertices, to put back after it has fallen. */
  attach(mesh) {
    this.mesh = mesh;
    if (!mesh) return;
    const P = mesh.geometry.attributes.position.array, N = mesh.geometry.attributes.normal.array, C = mesh.geometry.attributes.color.array;
    for (const w of this.list) {
      w.pos = P.slice(w.v0 * 3, w.v1 * 3);
      w.nrm = N.slice(w.v0 * 3, w.v1 * 3);
      const FX = mesh.geometry.attributes.aFx;
      w.fx = FX ? FX.array.slice(w.v0 * 2, w.v1 * 2) : null;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < w.pos.length; i += 3) { const x = w.pos[i], y = w.pos[i + 1], z = w.pos[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; if (y > y1) y1 = y; }
      w.x = (x0 + x1) / 2; w.z = (z0 + z1) / 2; w.r = Math.max(1, Math.hypot(x1 - x0, z1 - z0) / 2);
      w.y = this.props.terrain.heightAt(w.x, w.z); w.top = y1;
      // the colours it is made of, for the bits that fly
      const cols = new Set();
      for (let k = 0; k < 12; k++) {
        const i = (w.v0 + Math.floor((w.v1 - w.v0) * (k + 0.5) / 12)) * 3;
        cols.add(new THREE.Color(C[i], C[i + 1], C[i + 2]).getHex());
      }
      // (and its glass, if it has windows: the heap throws shards)
      // (the window panes are drawn dark; a shard flying in the sun is pale: debris.js kindOfColour makes it glass)
      if (w.fx) for (let i = 0; i < w.fx.length; i += 6) if (w.fx[i] >= 1) { cols.add(GLASS_BIT); break; }
      w.colors = [...cols];
    }
  }

  /** From the tyre physics, every substep in contact. No allocation. */
  contact(c, info) {
    const w = c._wk;
    if (!w || w.down) return;
    const J = info.impulse > 0 ? info.impulse : (info.force > 0 ? info.force * (info.dt > 0 ? info.dt : 0.001) : 0);
    if (!J) return;
    const n = info.normal;
    if (n) { w.px += n.x * J; w.pz += n.z * J; }
    w.Jacc += J; w.jAge = 0;
    if (w.Jacc >= w.J && !(this.props.puppet)) this._fall(w);
  }

  _fall(w, told = false) {
    if (w.down) return false;
    w.down = true;
    for (const c of w.colliders) c.broken = true;         // (through, in this very step)
    this.queue.push(w);
    w.told = told;
    return true;
  }

  /** Two-player: the other phone says this one fell, pushed along (dx, dz). */
  force(id, dx = 0, dz = 0) {
    const w = this.list[id - 1];
    if (!w || w.id !== id) return null;
    if (w.down) return false;
    if (dx || dz) { w.px = dx; w.pz = dz; }
    return this._fall(w, true);
  }

  update(dt) {
    for (const w of this.list) if (!w.down && w.Jacc > 0 && (w.jAge += dt) > WINDOW) { w.Jacc = 0; w.px = w.pz = 0; }
    if (!this.queue.length) return;
    const P = this.props;
    for (const w of this.queue) {
      this._squash(w);
      const l = Math.hypot(w.px, w.pz), dx = l > 1e-6 ? w.px / l : 0, dz = l > 1e-6 ? w.pz / l : 0;
      const h = Math.max(2, w.top - w.y);
      if (P.debris) P.debris.spawn(Math.min(60, 18 + Math.round(w.r * 3)), w.x, w.y + h * 0.4, w.z, dx * 4, 3, dz * 4, 4 + w.r * 0.4, w.colors, 0.35, 5);
      P.fx('dust', w.x, w.y + 1, w.z, Math.min(60, 20 + Math.round(w.r * 3)), 0xc8b8a0, 1.2 + w.r * 0.15);
      P._event('stuff', { collider: w.colliders[0], kind: 'building', id: 'bd' + w.id, name: w.name, what: 'collapse', snd: w.snd,
        x: w.x, y: w.y + 1, z: w.z, dx: Math.round(dx * 1000) / 1000, dz: Math.round(dz * 1000) / 1000, award: w.told ? undefined : w.award, cost: w.told ? undefined : w.cost, told: w.told || undefined });
      // (told: the other phone said it fell, a frame ago, in applyOutcome: it is theirs, nobody here scores for it)
    }
    this.queue.length = 0;
  }

  /**
   * Down it comes: every triangle of it pushed down to about SQUASH of its height above the ground, leaning the way it
   * went, and each one left at a height and a slant of its own, so it lies as a heap of broken wall and roof rather
   * than a flat sheet. (The jumble comes from a hash of the triangle's number: the same heap on both phones.)
   */
  _squash(w) {
    const g = this.mesh && this.mesh.geometry;
    if (!g || !w.pos) return;
    const T = this.props.terrain, P = g.attributes.position.array, N = g.attributes.normal.array;
    const l = Math.hypot(w.px, w.pz), dx = l > 1e-6 ? w.px / l : 0, dz = l > 1e-6 ? w.pz / l : 0;
    const H = Math.max(1, w.top - w.y);
    for (let i = 0, o = w.v0 * 3, f = 0; i < w.pos.length; i += 9, o += 9, f++) {
      // this triangle's own share of the fall: a lift (up to a third of the heap's height), a slide and a tilt
      const h1 = hash(f * 3 + w.id * 7919), h2 = hash(f * 5 + 1 + w.id * 104729), h3 = hash(f * 11 + 2 + w.id * 31);
      const lift = H * SQUASH * (0.3 + 1.4 * h1), sx = (h2 - 0.5) * w.r * 0.35, sz = (h3 - 0.5) * w.r * 0.35, tilt = (h1 - 0.5) * 1.2;
      for (let k = 0; k < 9; k += 3) {
        const x = w.pos[i + k], y = w.pos[i + k + 1], z = w.pos[i + k + 2], gy = T.heightAt(x, z), h = y - gy;
        if (h <= 0) { P[o + k] = x; P[o + k + 1] = y; P[o + k + 2] = z; continue; }
        const t = Math.min(1, h / H);
        P[o + k] = x + dx * h * LEAN + sx * t; P[o + k + 2] = z + dz * h * LEAN + sz * t;
        P[o + k + 1] = gy + Math.min(h, lift * t + h * SQUASH * 0.3 + tilt * (k - 3) * 0.15);
      }
    }
    // (flat normals again: each three points are a triangle of their own)
    for (let o = w.v0 * 3; o < w.v1 * 3; o += 9) {
      const ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2], bx = P[o + 6] - P[o], by = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      for (let k = 0; k < 9; k += 3) { N[o + k] = nx; N[o + k + 1] = ny; N[o + k + 2] = nz; }
    }
    // (its windows go dark: a heap of rubble has no lights on)
    const FX = g.attributes.aFx;
    if (FX && w.fx) { for (let i = w.v0 * 2 + 1; i < w.v1 * 2; i += 2) FX.array[i] = 0; FX.addUpdateRange(w.v0 * 2, (w.v1 - w.v0) * 2); FX.needsUpdate = true; }
    this._dirty(w);
    w.shown = true;
  }

  _dirty(w) {
    const g = this.mesh.geometry;
    for (const a of [g.attributes.position, g.attributes.normal]) { a.addUpdateRange(w.v0 * 3, (w.v1 - w.v0) * 3); a.needsUpdate = true; }
  }

  /** Every building stands again. */
  reset() {
    this.queue.length = 0;
    const g = this.mesh && this.mesh.geometry;
    for (const w of this.list) {
      for (const c of w.colliders) c.broken = false;
      w.Jacc = 0; w.jAge = 9; w.px = w.pz = 0; w.told = false;
      if (w.down && w.shown && g) {
        g.attributes.position.array.set(w.pos, w.v0 * 3); g.attributes.normal.array.set(w.nrm, w.v0 * 3);
        const FX = g.attributes.aFx;
        if (FX && w.fx) { FX.array.set(w.fx, w.v0 * 2); FX.addUpdateRange(w.v0 * 2, (w.v1 - w.v0) * 2); FX.needsUpdate = true; }
        this._dirty(w);
      }
      w.down = false; w.shown = false;
    }
  }

  get fallen() { let n = 0; for (const w of this.list) if (w.down) n++; return n; }
}
