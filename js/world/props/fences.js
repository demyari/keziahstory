// NZ farm fences: tanalised-pine post-and-batten fences strung with 2.5 mm high-tensile ("No. 8")
// wire, strainer posts with diagonal stays at ends/corners, optional electric hot-wire outriggers on
// white insulators, sheep-netting boundaries, and galvanised / wooden farm gates.
//
// Physics model (the showcase):
//  * Each wire span is a tensioned string. A point load F at distance a (from post A) and b (from B)
//    deflects it by δ = F·a·b / (T·L)  →  the collider's penalty stiffness is set to k = T·L/(a·b)
//    (= 4T/L at mid-span) every time physics reports a contact, so physics' penetration equals δ.
//  * Tension grows with deflection: the wire stretches by ΔL = √(a²+δ²)+√(b²+δ²)−L and the extra
//    strain is shared along an effective strain length LS (wire slides through staples), so
//    T = T0 + EA·ΔL/LS. When T reaches the break load (620 kgf ≈ 6.08 kN for 2.5 mm HT, AS/NZS 4534)
//    or the reported force exceeds c.breakForce, the wire snaps; the whole strained run goes slack.
//  * After release the wire rings as a damped string (frequency from T and the effective mass per
//    metre including the battens, clamped to a visible 2.5–7 Hz; ~1 s decay).
//  * Wires hand their load to their posts (F·b/L at A, F·a/L at B, at the wire height). Posts are
//    rotational springs in soil with elasto-plastic yield (permanent lean) and snap above a breaking
//    moment (~7 kN·m ≈ modulus of rupture × section modulus of a 125 mm pine round).
import {
  THREE, GeoBuilder, materials, instanced, clamp, mat,
} from './util.js';

export const WIRE = {
  T0: 1470,          // N  recommended tension 150 kgf
  TBREAK: 6080,      // N  minimum break load 620 kgf (2.5 mm HT, AS/NZS 4534)
  EA: 9.8e5,         // N  E (≈200 GPa) × A (4.91 mm²)
  LS: 5,             // m  effective strain length. Physically ~30 m; tuned down for the game (old farm fences, staples pop).
  // A tyre (its mass and body reported by the physics) going at the fence faster than THROUGH_V always breaks through,
  // once the wires it meets have taken THROUGH_LOSS of its speed into the fence, whatever it weighs and however many
  // wires or spans it meets (1.24, the player's call: every tyre gives way, and slows down more). Slower than that, the
  // force rule above. One pass = the tyre's contacts with the wires of one fence line, ending PASS_GAP of physics time
  // after the last one (on the tyre's own clock: the same at any frame rate and through hit-stop, review 1.24).
  THROUGH_V: 2.5,    // m/s
  THROUGH_LOSS: 0.4,
  // ...but never more than MAX_PASS_J (N·s) in one pass, whatever the tyre weighs (Release Phase 1): seven No. 8 wires
  // cannot take 7 kN·s off a 700 kg earthmover. A bike wheel still pays its 40 %; a heavy tyre loses well under 2 m/s.
  MAX_PASS_J: 400,
  PASS_GAP: 0.25,    // s
  MU: 0.0385,        // kg/m  steel wire
  SLACK_T: 150,      // N  residual tension once a run has broken
  DAMPING: 80,       // N·s/m contact damping reported to physics (~2√(k·m_eff), m_eff ≈ 1 kg)
  RADIUS: 0.00125,   // m
};

const WIRE_SETS = {
  std7: [0.15, 0.28, 0.41, 0.55, 0.70, 0.86, 1.03],
  std8: [0.10, 0.21, 0.32, 0.44, 0.57, 0.71, 0.86, 1.03],
  netting: [0.08, 0.17, 0.27, 0.38, 0.50, 0.63, 0.80, 1.02],
};
const NET_TOP = 6;          // netting verticals run from wire 0 to wire 6
const NET_VERTS = 15;
const HOT_H = 0.75, HOT_OFF = 0.22;
// (EMBED: how far each post is sunk into the ground, plumb: 1.34, tools/check-prop-placement.mjs checks it)
export const POST_H = 1.15, STRAINER_H = 1.25, EMBED = 0.25;
const MAX_GRADE = 0.55;      // steepest a fence line climbs (rise / run)
const MIN_RUN = 28;          // m: a shorter piece of fence joined to nothing is not built
const SEGS = 6;             // segments per wire span
const V_PER_WIRE = SEGS * 2;

/** Angular impulse (N·m·s) that snaps a post at once, inside the physics substep: line post, strainer. */
export const POST_SNAP_H = { line: 260, strainer: 750 };

const WOOD = { mu: 0.5, restitution: 0.25, stiffness: 4.0e5, damping: 3.0e3 };
const STEEL_GATE = { mu: 0.35, restitution: 0.35, stiffness: 3.0e5, damping: 2.0e3 };

function wireOnContact(info) { this._sys._wireContact(this, info); }
function postOnContact(info) { this._sys._postContact(this, info); }
function gateOnContact(info) { this._sys._gateContact(this, info); }

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _p = new THREE.Vector3(), _p2 = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _ax = new THREE.Vector3();
const _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _ta = [0, 0, 0, 0, 0, 0, 0];

const ZAP = { key: 'zap', pts: 120, hit: 'ZAP! Electric fence', line: 'Electric fence zaps', group: 'fence' };

export class FenceSystem {
  constructor(props) {
    this.props = props;
    this.terrain = props.terrain;
    this.rng = props.rng;
    this.lines = [];
    this.posts = [];
    this.spans = [];
    this.gates = [];
    this._postHash = new Map();
    this._spanKeys = new Set();
    this.wireColliders = [];
  }

  // points: [{x,z}], opts: { type:'std7'|'std8'|'netting', hot, name, gates (count), priority }
  addLine(points, opts = {}) {
    if (!points || points.length < 2) return;
    this.lines.push({ points, type: opts.type || 'std7', hot: !!opts.hot, name: opts.name || 'Paddock fence', gates: opts.gates || 0, priority: opts.priority ?? 0, spacing: clamp(opts.spacing || 5, 3, 7.8), remote: !!opts.remote });
  }

  _postAt(x, z) {
    const k = Math.round(x / 2) + ',' + Math.round(z / 2);
    // search neighbouring buckets for a post within 1.4 m (shared paddock corners / edges)
    const ix = Math.round(x / 2), iz = Math.round(z / 2);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const arr = this._postHash.get((ix + dx) + ',' + (iz + dz));
      if (!arr) continue;
      for (const p of arr) if (Math.hypot(p.x - x, p.z - z) < 1.4) return p;
    }
    const p = { i: -1, x, z, y: 0, valid: true, corner: false, spans: [] };
    let arr = this._postHash.get(k); if (!arr) this._postHash.set(k, arr = []);
    arr.push(p);
    return p;
  }

  // blocked(x,z) -> true where a fence must not go (water, clear zones, buildings, roads)
  // gateFeatures: optional [{x, z, kind:'gate'|'stop'}] → the nearest span (within 5 m) becomes a gate
  // or a cattle stop; without them gates are placed randomly along lines that ask for them.
  build(blocked, maxSpans = 1200, gateFeatures = null) {
    this.lines.forEach((l, i) => { l.idx = i; });
    const lines = this.lines.slice().sort((a, b) => a.priority - b.priority);
    const tmpSpans = [];
    for (const line of lines) {
      if (tmpSpans.length >= maxSpans) break;
      const pts = line.points;
      const linePosts = [];
      for (let s = 0; s < pts.length - 1; s++) {
        const A = pts[s], B = pts[s + 1];
        const len = Math.hypot(B.x - A.x, B.z - A.z);
        if (len < 0.5) continue;
        const n = Math.max(1, Math.round(len / line.spacing));
        for (let k = (linePosts.length ? 1 : 0); k <= n; k++) {
          const t = k / n;
          const p = this._postAt(A.x + (B.x - A.x) * t, A.z + (B.z - A.z) * t);
          if (k === 0 || k === n) p.corner = true;
          linePosts.push(p);
        }
      }
      const lineSpans = [];
      for (let i = 0; i < linePosts.length - 1 && tmpSpans.length < maxSpans; i++) {
        const pa = linePosts[i], pb = linePosts[i + 1];
        if (pa === pb) continue;
        const key = pa.x < pb.x || (pa.x === pb.x && pa.z < pb.z) ? `${pa.x},${pa.z},${pb.x},${pb.z}` : `${pb.x},${pb.z},${pa.x},${pa.z}`;
        if (this._spanKeys.has(key)) continue;
        const L = Math.hypot(pb.x - pa.x, pb.z - pa.z);
        if (L < 1.5 || L > 8) continue;
        // (a fence does not run straight down a face much steeper than a staircase)
        let ok = !blocked(pa.x, pa.z) && !blocked(pb.x, pb.z) && Math.abs(this.terrain.heightAt(pa.x, pa.z) - this.terrain.heightAt(pb.x, pb.z)) / L < MAX_GRADE;
        const ns = Math.ceil(L / 1.5);
        for (let k = 1; ok && k < ns; k++) {
          const t = k / ns;
          if (blocked(pa.x + (pb.x - pa.x) * t, pa.z + (pb.z - pa.z) * t)) ok = false;
        }
        if (!ok) continue;
        this._spanKeys.add(key);
        const sp = { a: pa, b: pb, L, line, type: 'wire' };
        lineSpans.push(sp);
        tmpSpans.push(sp);
      }
      // gates: convert spans near the middle of runs
      let g = gateFeatures && gateFeatures.some(f => f.kind !== 'stop') ? 0 : line.gates;
      if (g > 0 && lineSpans.length >= 6) {
        const tries = Math.min(lineSpans.length, 20);
        for (let k = 0; k < tries && g > 0; k++) {
          const idx = 2 + Math.floor(this.rng.next() * (lineSpans.length - 4));
          const sp = lineSpans[idx];
          if (sp.type !== 'wire' || sp.L < 3 || sp.L > 5.5) continue;
          const prev = lineSpans[idx - 1], next = lineSpans[idx + 1];
          if ((prev && prev.type === 'gate') || (next && next.type === 'gate')) continue;
          sp.type = 'gate';
          g--;
        }
      }
    }
    this.stops = [];
    if (gateFeatures) {
      for (const gf of gateFeatures) {
        let best = null, bd = 5;
        for (const sp of tmpSpans) {
          if (sp.type !== 'wire' || sp.L < 2.5) continue;
          const d = Math.hypot((sp.a.x + sp.b.x) / 2 - gf.x, (sp.a.z + sp.b.z) / 2 - gf.z);
          if (d < bd) { bd = d; best = sp; }
        }
        if (!best) continue;
        best.type = gf.kind === 'stop' ? 'stop' : 'gate';
        if (best.type === 'stop') {
          const L = best.L;
          this.stops.push({ x: (best.a.x + best.b.x) / 2, z: (best.a.z + best.b.z) / 2, dx: (best.b.x - best.a.x) / L, dz: (best.b.z - best.a.z) / L, L });
        }
      }
    }
    this._finalize(this._prune(tmpSpans));
  }

  /** Drop the scraps: pieces of fence shorter than MIN_RUN that join nothing (left between two bluffs, say). */
  _prune(spans) {
    const comp = new Map();
    const find = (p) => { let r = p; while (comp.get(r) !== r) r = comp.get(r); let q = p; while (comp.get(q) !== r) { const n = comp.get(q); comp.set(q, r); q = n; } return r; };
    for (const sp of spans) for (const p of [sp.a, sp.b]) if (!comp.has(p)) comp.set(p, p);
    for (const sp of spans) { const a = find(sp.a), b = find(sp.b); if (a !== b) comp.set(a, b); }
    const len = new Map(), keep = new Set();
    for (const sp of spans) { const r = find(sp.a); len.set(r, (len.get(r) || 0) + sp.L); if (sp.type !== 'wire') keep.add(r); }
    return spans.filter((sp) => { const r = find(sp.a); return keep.has(r) || len.get(r) >= MIN_RUN; });
  }

  _finalize(tmpSpans) {
    const T = this.terrain;
    const props = this.props;
    // posts in use
    for (const sp of tmpSpans) { sp.a.spans.push(sp); sp.b.spans.push(sp); }
    const posts = [];
    for (const sp of tmpSpans) for (const p of [sp.a, sp.b]) if (p.i < 0) { p.i = posts.length; posts.push(p); }
    this.posts = posts;
    this.spans = tmpSpans;

    // post properties
    for (const p of posts) {
      p.y = T.heightAt(p.x, p.z);
      let dirx = 0, dirz = 0, wireSpans = 0;
      const dirs = [];
      for (const sp of p.spans) {
        const o = sp.a === p ? sp.b : sp.a;
        const dx = (o.x - p.x) / sp.L, dz = (o.z - p.z) / sp.L;
        dirs.push([dx, dz]);
        if (sp.type === 'wire') { dirx += dx; dirz += dz; wireSpans++; }
      }
      let strainer = p.spans.length !== 2 || p.spans.some(s => s.type !== 'wire');
      if (!strainer && dirs.length === 2) {
        const dot = -(dirs[0][0] * dirs[1][0] + dirs[0][1] * dirs[1][1]);
        if (dot < Math.cos(0.4)) strainer = true; // corner
      }
      p.strainer = strainer;
      const dl = Math.hypot(dirx, dirz);
      if (dl > 1e-3) { p.stayX = dirx / dl; p.stayZ = dirz / dl; } else { p.stayX = dirs[0] ? dirs[0][0] : 1; p.stayZ = dirs[0] ? dirs[0][1] : 0; }
      p.H = strainer ? STRAINER_H : POST_H;
      p.r = strainer ? 0.1 : 0.0625;
      // soil / timber: rotational stiffness, yield & breaking moments, inertia (post + engaged soil)
      p.I = strainer ? 90 : 30;
      p.k = strainer ? 1.5e5 : 2.5e4;
      p.c = 2 * 0.3 * Math.sqrt(p.I * p.k);
      p.My = strainer ? 9000 : 1200;
      p.Ms = strainer ? 26000 : 7000;
      p.lx = 0; p.lz = 0; p.wx = 0; p.wz = 0; p.px = 0; p.pz = 0; p.Hx = 0; p.Hz = 0;
      p.peakM = 0; p.pkx = 0; p.pkz = 0; p.snapped = false; p.active = false; p.dirty = true;
      p.hitBody = null; p.hitT = 0; p.hitHx = 0; p.hitHz = 0;     // (the blow over one tyre's contact: _postContact)
      p.collider = props.addCollider({
        type: 'cylinder', x: p.x, z: p.z, y0: p.y - 0.2, y1: p.y + p.H, r: p.r,
        material: { ...WOOD }, stiffness: WOOD.stiffness, damping: WOOD.damping,
        mass: Infinity, kind: 'post',
        name: strainer ? 'Strainer post (tanalised pine, stayed)' : 'Tanalised pine fence post',
        broken: false, onContact: postOnContact, _sys: this, _post: p,
      }, false, { minx: p.x - 1.4, minz: p.z - 1.4, maxx: p.x + 1.4, maxz: p.z + 1.4 });
    }

    // count wires / vertices
    let nW = 0, nV = 0, nB = 0, nIns = 0;
    for (const sp of this.spans) {
      if (sp.type !== 'wire') continue;
      const set = WIRE_SETS[sp.line.type] || WIRE_SETS.std7;
      sp.levels = set;
      sp.nWires = set.length + (sp.line.hot ? 1 : 0);
      sp.w0 = nW; nW += sp.nWires;
      sp.netting = sp.line.type === 'netting';
      sp.v0 = nV; nV += sp.nWires * V_PER_WIRE + (sp.netting ? NET_VERTS * 2 : 0); sp.v1 = nV;
      sp.nb = Math.max(1, Math.round(sp.L / (sp.line.remote ? 2.5 : 1.25)) - 1);
      sp.b0 = nB; nB += sp.nb;
    }
    for (const p of posts) {
      const hs = p.spans.find(s => s.type === 'wire' && s.line.hot);
      if (hs) { p.hotSpan = hs; p.ins = nIns++; } else p.ins = -1;
    }
    this.nW = nW;
    this.wSpan = new Int32Array(nW);
    this.wLevel = new Float32Array(nW);
    this.wOff = new Float32Array(nW);
    this.wRun = new Int32Array(nW);
    this.wDx = new Float32Array(nW); this.wDy = new Float32Array(nW); this.wDz = new Float32Array(nW);
    this.wVx = new Float32Array(nW); this.wVy = new Float32Array(nW); this.wVz = new Float32Array(nW);
    this.wT = new Float32Array(nW).fill(0.5);
    this.wF = new Float32Array(nW); this.wPeak = new Float32Array(nW); this.wJ = new Float32Array(nW);
    this.wDelta = new Float32Array(nW);
    this.wNx = new Float32Array(nW); this.wNy = new Float32Array(nW); this.wNz = new Float32Array(nW);
    this.wHit = new Uint8Array(nW); this.wHitPrev = new Uint8Array(nW);
    this.wHold = new Float32Array(nW);      // s: a push told by the other phone lasts until the next one is due (two-player, watching)
    this.wBroken = new Uint8Array(nW); this.wBreakT = new Float32Array(nW); this.wBreakAge = new Float32Array(nW);
    this.wActive = new Uint8Array(nW);
    this.activeWires = [];
    this.activePosts = [];
    this.dirtySpans = [];
    this.wireColliders = new Array(nW);

    // runs: (line, level) strained together
    const runMap = new Map();
    this.runs = [];
    const spanIndex = new Map(this.spans.map((s, i) => [s, i]));
    for (const sp of this.spans) {
      sp.idx = spanIndex.get(sp);
      sp.dirty = true;
      const dx = (sp.b.x - sp.a.x) / sp.L, dz = (sp.b.z - sp.a.z) / sp.L;
      sp.dx = dx; sp.dz = dz; sp.nx = -dz; sp.nz = dx;
      if (sp.type !== 'wire') continue;
      for (let j = 0; j < sp.nWires; j++) {
        const w = sp.w0 + j;
        const hot = j >= sp.levels.length;
        this.wSpan[w] = sp.idx;
        this.wLevel[w] = hot ? HOT_H : sp.levels[j];
        this.wOff[w] = hot ? HOT_OFF : 0;
        const rk = sp.line.idx + ':' + j;
        let run = runMap.get(rk);
        if (run === undefined) { run = this.runs.length; runMap.set(rk, run); this.runs.push({ wires: [], T0: hot ? 1100 : WIRE.T0, T0rest: hot ? 1100 : WIRE.T0, slack: false }); }
        this.runs[run].wires.push(w);
        this.wRun[w] = run;
        const T0 = this.runs[run].T0;
        const k = 4 * T0 / sp.L;
        const kind = sp.netting && !hot && j <= NET_TOP ? 'Sheep netting wire' : hot ? 'Electric hot wire (outrigger)' : `No. 8 high-tensile wire (${sp.levels.length}-wire post & batten)`;
        const c = props.addCollider({
          type: 'wire', ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, r: WIRE.RADIUS, radius: WIRE.RADIUS,
          material: { mu: 0.25, restitution: 0.1, stiffness: k, damping: WIRE.DAMPING },
          stiffness: k, damping: WIRE.DAMPING, breakForce: this._breakForceAt(T0, sp.L / 2, sp.L / 2, sp.L),
          tension: T0, broken: false, mass: Infinity, kind: 'wire', name: `${kind} — ${sp.line.name}`, hot,
          onContact: wireOnContact, _sys: this, _w: w,
        }, false, {
          minx: Math.min(sp.a.x, sp.b.x) - 1.5, minz: Math.min(sp.a.z, sp.b.z) - 1.5,
          maxx: Math.max(sp.a.x, sp.b.x) + 1.5, maxz: Math.max(sp.a.z, sp.b.z) + 1.5,
        });
        this.wireColliders[w] = c;
      }
    }

    // gates
    for (const sp of this.spans) {
      if (sp.type !== 'gate') continue;
      const wooden = this.rng.chance(0.35);
      const g = {
        span: sp, hinge: sp.a, L: sp.L, phi: Math.atan2(sp.dz, sp.dx), ang: 0, w: 0, H: 0, latched: true, wooden,
        I: (wooden ? 70 : 45) * sp.L * sp.L / 3,
      };
      g.collider = props.addCollider({
        type: 'box', cx: 0, cy: 0, cz: 0, hx: sp.L / 2 - 0.08, hy: 0.5, hz: 0.04, yaw: 0,
        material: { ...STEEL_GATE }, stiffness: STEEL_GATE.stiffness, damping: STEEL_GATE.damping,
        mass: Infinity, kind: 'gate', name: wooden ? 'Wooden five-bar farm gate' : 'Galvanised steel farm gate',
        broken: false, onContact: gateOnContact, _sys: this, _gate: g,
      }, false, { minx: sp.a.x - sp.L - 0.3, minz: sp.a.z - sp.L - 0.3, maxx: sp.a.x + sp.L + 0.3, maxz: sp.a.z + sp.L + 0.3 });
      this._placeGate(g);
      this.gates.push(g);
    }

    this._buildMeshes(nV, nB, nIns);
    this._renderAll();
  }

  /**
   * Stand every post back on the ground under it (after a bench was graded near it: terrain.gradePad), plumb, its
   * collider, its gate and its wires with it. Returns how many moved.
   */
  reseat() {
    let n = 0;
    for (const p of this.posts) {
      const y = this.terrain.heightAt(p.x, p.z), d = y - p.y;
      if (Math.abs(d) < 1e-5) continue;
      p.y = y; n++;
      if (p.collider) { p.collider.y0 += d; p.collider.y1 += d; }
    }
    if (n) { for (const g of this.gates) this._placeGate(g); this._renderAll(); }
    return n;
  }

  _breakForceAt(T0, a, b, L) {
    const db = Math.sqrt(Math.max(0, 2 * a * b * (WIRE.TBREAK - T0) * WIRE.LS / (WIRE.EA * L)));
    return WIRE.TBREAK * db * L / (a * b);
  }

  // ------------------------------------------------------------------ meshes
  _buildMeshes(nV, nB, nIns) {
    const M = materials();
    const group = new THREE.Group();
    group.name = 'fences';
    this.group = group;

    // line post: 5-sided round with cap, unit diameter, unit height above base
    const gb = new GeoBuilder();
    gb.add(new THREE.CylinderGeometry(0.5, 0.5, 1, 4, 1, true), mat(0, 0.5, 0), 0x8a7356);
    const postGeo = gb.build();
    const linePosts = this.posts.filter(p => !p.strainer);
    const strainers = this.posts.filter(p => p.strainer);
    this.postMesh = instanced(postGeo, M.timber, linePosts.length, 'fencePosts');
    linePosts.forEach((p, i) => { p.mesh = this.postMesh; p.inst = i; });
    const col = new THREE.Color();
    for (let i = 0; i < linePosts.length; i++) { col.setHex(0xffffff).multiplyScalar(0.85 + 0.25 * this.rng.next()); this.postMesh.setColorAt(i, col); }

    const sb = new GeoBuilder();
    sb.add(new THREE.CylinderGeometry(0.1, 0.1, STRAINER_H + EMBED, 5, 1, true), mat(0, (STRAINER_H - EMBED) / 2, 0), 0x7d6748);
    // diagonal stay: from 0.85 m up the strainer down to a ground block 1.9 m along the fence
    const sl = Math.hypot(1.9, 0.85);
    sb.add(new THREE.BoxGeometry(sl, 0.09, 0.09), mat(0.95, 0.42, 0, 0, 0, -Math.atan2(0.85, 1.9)), 0x8a7356);
    this.strainerMesh = instanced(sb.build(), M.timber, strainers.length, 'strainerPosts');
    strainers.forEach((p, i) => { p.mesh = this.strainerMesh; p.inst = i; });

    const bg = new GeoBuilder();
    bg.add(new THREE.PlaneGeometry(1, 1), mat(0, 0.5, 0), 0x9c8461);
    this.battenMesh = instanced(bg.build(), M.timberDouble, nB, 'battens');
    this.nBattens = nB;

    const ig = new GeoBuilder();
    ig.add(new THREE.TetrahedronGeometry(0.07, 0), mat(-0.02, 0, 0, 0, 0, 0, 1.8, 1.1, 1), 0xf4f4ee);
    this.insMesh = instanced(ig.build(), M.lambert, nIns, 'hotWireInsulators');
    this.nIns = nIns;

    // gates (hinge at origin, 3.6 m along +x)
    const gg = new GeoBuilder();
    const bar = (x0, y0, x1, y1, t = 0.05) => {
      const l = Math.hypot(x1 - x0, y1 - y0);
      gg.add(new THREE.BoxGeometry(l, t, t), mat((x0 + x1) / 2, (y0 + y1) / 2, 0, 0, 0, Math.atan2(y1 - y0, x1 - x0)), 0xffffff);
    };
    bar(0.05, 0.12, 0.05, 1.1); bar(3.55, 0.12, 3.55, 1.1);
    for (const y of [0.15, 0.38, 0.6, 0.83, 1.08]) bar(0.05, y, 3.55, y, 0.045);
    bar(0.1, 0.15, 3.5, 1.08, 0.04);
    this.gateMesh = instanced(gg.build(), M.lambert, this.gates.length, 'gates');
    this.gates.forEach((g, i) => { g.inst = i; this.gateMesh.setColorAt(i, col.setHex(g.wooden ? 0x9a7b55 : 0xb9c0c4)); });

    // wires: one LineSegments for every wire + netting vertical
    this.nV = nV;
    this.wirePos = new Float32Array(Math.max(nV, 2) * 3);
    const wireCol = new Float32Array(Math.max(nV, 2) * 3);
    for (const sp of this.spans) {
      if (sp.type !== 'wire') continue;
      for (let j = 0; j < sp.nWires; j++) {
        const hot = j >= sp.levels.length;
        col.setHex(hot ? 0xd8d4c8 : sp.netting ? 0x8d9399 : 0xa4aab0);
        const v0 = sp.v0 + j * V_PER_WIRE;
        for (let v = 0; v < V_PER_WIRE; v++) { wireCol[(v0 + v) * 3] = col.r; wireCol[(v0 + v) * 3 + 1] = col.g; wireCol[(v0 + v) * 3 + 2] = col.b; }
      }
      if (sp.netting) {
        col.setHex(0x80868c);
        const v0 = sp.v0 + sp.nWires * V_PER_WIRE;
        for (let v = 0; v < NET_VERTS * 2; v++) { wireCol[(v0 + v) * 3] = col.r; wireCol[(v0 + v) * 3 + 1] = col.g; wireCol[(v0 + v) * 3 + 2] = col.b; }
      }
    }
    const wg = new THREE.BufferGeometry();
    this.wireAttr = new THREE.BufferAttribute(this.wirePos, 3);
    this.wireAttr.setUsage(THREE.DynamicDrawUsage);
    wg.setAttribute('position', this.wireAttr);
    wg.setAttribute('color', new THREE.BufferAttribute(wireCol, 3));
    wg.setDrawRange(0, nV);
    this.wireMesh = new THREE.LineSegments(wg, M.wire);
    this.wireMesh.name = 'fenceWires';
    this.wireMesh.frustumCulled = false;

    for (const m of [this.postMesh, this.strainerMesh, this.battenMesh, this.insMesh, this.gateMesh, this.wireMesh]) {
      if ((m.isInstancedMesh && m.count > 0) || (m.isLineSegments && nV > 0)) group.add(m);
    }
    this._vMin = Infinity; this._vMax = -1; this._bMin = Infinity; this._bMax = -1;
  }

  // ------------------------------------------------------------------ contacts (called per physics substep: no allocation)
  _wireContact(c, info) {
    if (c.broken) return;
    const F = info.force;
    if (!(F > 0)) return;
    const w = c._w;
    const sp = this.spans[this.wSpan[w]];
    const L = sp.L;
    let t = 0.5;
    const p = info.point;
    if (p) {
      const dx = c.bx - c.ax, dy = c.by - c.ay, dz = c.bz - c.az;
      const l2 = dx * dx + dy * dy + dz * dz;
      if (l2 > 1e-9) t = ((p.x - c.ax) * dx + (p.y - c.ay) * dy + (p.z - c.az) * dz) / l2;
    }
    t = clamp(t, 0.06, 0.94);
    const a = t * L, b = L - a;
    const T0 = this.runs[this.wRun[w]].T0;
    // physics penetration (reported, else F/k which equals it when damping is small)
    const delta = info.penetration > 0 ? info.penetration : F / c.stiffness;
    const stretch = Math.sqrt(a * a + delta * delta) + Math.sqrt(b * b + delta * delta) - L;
    const T = T0 + WIRE.EA * stretch / WIRE.LS;
    const k = T * L / (a * b);
    c.tension = T;
    c.stiffness = k; c.material.stiffness = k;
    c.breakForce = this._breakForceAt(T0, a, b, L);
    this.wF[w] = F;
    this.wDelta[w] = delta;
    if (F > this.wPeak[w]) this.wPeak[w] = F;
    this.wJ[w] += F * (info.dt > 0 ? info.dt : 0.001);
    this.wT[w] = t;
    const n = info.normal;
    if (n) { this.wNx[w] = n.x; this.wNy[w] = n.y; this.wNz[w] = n.z; }
    else { this.wNx[w] = sp.nx; this.wNy[w] = 0; this.wNz[w] = sp.nz; }
    this.wHit[w] = 1;
    this.wHold[w] = info.replay ? 0.09 : 0;
    this._activateWire(w);
    // (watching the other player's tyre, this phone is told what broke: see net/propSync.js)
    if (this.props.puppet) return;
    const m = info.tyreMass, body = info.body;
    if (m > 0 && body && Number.isFinite(body.simTime)) {
      // a tyre: what the wires have taken from it in this pass, against its speed into the fence
      // (a pass ends: another tyre, its clock gone back, PASS_GAP without a touch, or another fence line; review 1.24)
      const now = body.simTime;
      if (body !== this.passBody || !(now >= this.passT && now - this.passT <= WIRE.PASS_GAP) || sp.line !== this.passLine) {
        this.passBody = body; this.passLine = sp.line; this.passJ = 0; this.passV = 0;
      }
      this.passT = now;
      // what a slow graze took does not pay for a bump that comes at the fence fast enough to go through
      if (info.relSpeed >= WIRE.THROUGH_V && this.passV < WIRE.THROUGH_V) this.passJ = 0;
      if (info.relSpeed > this.passV) this.passV = info.relSpeed;
      this.passJ += F * (info.dt > 0 ? info.dt : 0.001);
      // fast enough to go through: the wire goes once the pass has taken its share of the tyre's push, or the cap.
      // (No early return: the wire's own break load below still applies too. Release Phase 1: with the return a heavy
      // tyre held the wires until it had paid 40 % of its momentum, up to 7 kN·s on one fence.)
      if (this.passV >= WIRE.THROUGH_V && this.passJ >= Math.min(WIRE.THROUGH_LOSS * m * this.passV, WIRE.MAX_PASS_J)) { this._breakWire(w, t); return; }
    }
    if (F > c.breakForce || T >= WIRE.TBREAK) this._breakWire(w, t);
  }

  // ---- told by the other phone (two-player, watching): each returns true if it changed something
  forceBreak(c, t) {
    const w = c._w;
    if (c._sys !== this || !(w >= 0) || this.wBroken[w]) return false;
    this._breakWire(w, clamp(Number.isFinite(t) ? t : 0.5, 0.06, 0.94));
    return true;
  }
  forceSnap(c, sx, sz) {
    const p = c._post;
    if (c._sys !== this || !p || p.snapped) return false;
    // (no direction given: the way this phone last felt it pushed, or along x. Straight along z has sx = 0: that is a direction)
    if (sx || sz) this._snapPost(p, sx, sz); else if (p.pkx || p.pkz) this._snapPost(p, p.pkx, p.pkz); else this._snapPost(p, 1, 0);
    this._activatePost(p);
    return true;
  }
  forceBurst(c) {
    const g = c._gate;
    if (c._sys !== this || !g || !g.latched) return false;
    g.latched = false; g.active = true;
    this.props._event('gateBurst', { collider: g.collider, kind: 'gate', name: g.collider.name, x: g.collider.cx, y: g.collider.cy, z: g.collider.cz });
    return true;
  }

  _postContact(c, info) {
    const p = c._post;
    if (p.snapped) return;
    const F = info.force;
    if (!(F > 0)) return;
    const n = info.normal;
    let fx = n ? n.x : 0, fz = n ? n.z : 0;
    const fl = Math.hypot(fx, fz);
    if (fl < 1e-6) return;
    fx /= fl; fz /= fl;
    const h = clamp(info.point ? info.point.y - p.y : 0.4, 0.05, p.H);
    const M = F * fl * h;
    const dt = info.dt > 0 ? info.dt : 0.001;
    p.Hx += fx * M * dt; p.Hz += fz * M * dt;
    if (M > p.peakM) { p.peakM = M; p.pkx = fx; p.pkz = fz; }
    this._activatePost(p);
    // the blow so far, over this tyre's contact, on its own clock (review of Phase 1: p.Hx/Hz are per frame, so a
    // long frame would snap a post a short one leaves standing). A contact ends PASS_GAP after the last touch.
    const body = info.body, now = body && Number.isFinite(body.simTime) ? body.simTime : NaN;
    if (now === now) {
      if (body !== p.hitBody || !(now >= p.hitT && now - p.hitT <= WIRE.PASS_GAP)) { p.hitBody = body; p.hitHx = 0; p.hitHz = 0; }
      p.hitT = now; p.hitHx += fx * M * dt; p.hitHz += fz * M * dt;
    }
    const H = now === now ? Math.hypot(p.hitHx, p.hitHz) : Math.hypot(p.Hx, p.Hz);
    // snaps in this substep once it has had its breaking blow (Release Phase 1): waiting for update() at the end of
    // the frame left a post as a fixed bollard for ~16 substeps, and a heavy tyre paid >1,600 N·s on one post.
    // (Not on the watching phone: the thrower's phone says what broke.)
    if (!this.props.puppet && (H >= (p.strainer ? POST_SNAP_H.strainer : POST_SNAP_H.line) || M >= p.Ms * 1.15)) {
      this._snapPost(p, fx, fz);
    }
  }

  _gateContact(c, info) {
    const g = c._gate;
    const J = info.impulse > 0 ? info.impulse : (info.force > 0 ? info.force * (info.dt || 0.001) : 0);
    if (!J || !info.normal) return;
    const px = info.point ? info.point.x : c.cx, pz = info.point ? info.point.z : c.cz;
    const rx = px - g.hinge.x, rz = pz - g.hinge.z;
    g.H += (rx * info.normal.z - rz * info.normal.x) * J;
    g.active = true;
  }

  _activateWire(w) { if (!this.wActive[w]) { this.wActive[w] = 1; this.activeWires.push(w); } }
  _activatePost(p) { if (!p.active) { p.active = true; this.activePosts.push(p); } }
  _markSpan(sp) { if (!sp.dirty) { sp.dirty = true; this.dirtySpans.push(sp); } }

  _breakWire(w, t) {
    if (this.wBroken[w]) return;
    const c = this.wireColliders[w];
    c.broken = true;
    this.wBroken[w] = 1;
    this.wBreakT[w] = t;
    this.wBreakAge[w] = 0;
    const run = this.runs[this.wRun[w]];
    run.T0 = WIRE.SLACK_T;
    run.slack = true;
    for (const v of run.wires) {
      const cv = this.wireColliders[v];
      const sp = this.spans[this.wSpan[v]];
      cv.stiffness = cv.material.stiffness = 4 * WIRE.SLACK_T / sp.L;
      cv.breakForce = this._breakForceAt(WIRE.SLACK_T, sp.L / 2, sp.L / 2, sp.L);
      cv.tension = WIRE.SLACK_T;
      this._activateWire(v);
    }
    this.props._event('wireBreak', {
      collider: c, kind: 'wire', name: c.name, tension: c.tension,
      x: c.ax + (c.bx - c.ax) * t, y: c.ay + (c.by - c.ay) * t, z: c.az + (c.bz - c.az) * t,
    });
  }

  _snapPost(p, fx, fz) {
    p.snapped = true;
    p.collider.broken = true;
    const fl = Math.hypot(fx, fz) || 1;
    p.sx = fx / fl; p.sz = fz / fl;
    const th = Math.hypot(p.lx, p.lz);
    p.theta = th; p.thetaV = 1.5;
    this.props._event('postSnap', { collider: p.collider, kind: 'post', name: p.collider.name, x: p.x, y: p.y + 0.5, z: p.z });
  }

  // ------------------------------------------------------------------ update
  update(dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    const nsub = Math.min(12, Math.ceil(dt / (1 / 240)));
    const h = dt / nsub;

    // wires
    const list = this.activeWires;
    let write = 0;
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      const sp = this.spans[this.wSpan[w]];
      let keep = true;
      if (this.wBroken[w]) {
        this.wBreakAge[w] += dt;
        keep = this.wBreakAge[w] < 1.0;
        this.wHit[w] = 0;
      } else if (this.wHit[w]) {
        // quasi-static string under the tyre: pushed along the contact normal by δ = physics penetration
        const d = this.wDelta[w];
        const nx = this.wNx[w], ny = this.wNy[w], nz = this.wNz[w];
        const tx = nx * d, ty = ny * d, tz = nz * d;
        this.wVx[w] = (tx - this.wDx[w]) / dt; this.wVy[w] = (ty - this.wDy[w]) / dt; this.wVz[w] = (tz - this.wDz[w]) / dt;
        this.wDx[w] = tx; this.wDy[w] = ty; this.wDz[w] = tz;
        // cap release velocity so the twang stays plausible
        const vmax = 6;
        const vl = Math.hypot(this.wVx[w], this.wVy[w], this.wVz[w]);
        if (vl > vmax) { const s = vmax / vl; this.wVx[w] *= s; this.wVy[w] *= s; this.wVz[w] *= s; }
        // battens couple neighbouring wires of the span
        const j = w - sp.w0;
        for (let o = -2; o <= 2; o++) {
          if (!o) continue;
          const jj = j + o;
          if (jj < 0 || jj >= sp.levels.length) continue;
          const v = sp.w0 + jj;
          if (this.wHit[v] || this.wBroken[v]) continue;
          const f = Math.abs(o) === 1 ? 0.5 : 0.2;
          const cx = tx * f, cy = ty * f, cz = tz * f;
          if (cx * cx + cy * cy + cz * cz > this.wDx[v] ** 2 + this.wDy[v] ** 2 + this.wDz[v] ** 2) {
            this.wDx[v] = cx; this.wDy[v] = cy; this.wDz[v] = cz; this.wT[v] = this.wT[w];
            this.wVx[v] = this.wVx[w] * f; this.wVy[v] = this.wVy[w] * f; this.wVz[v] = this.wVz[w] * f;
            this._activateWire(v);
          }
        }
        // load path into the posts (angular impulse at wire height, split F·b/L and F·a/L)
        const t = this.wT[w], J = this.wJ[w], Fp = this.wPeak[w], hh = this.wLevel[w];
        const hl = Math.hypot(nx, nz);
        if (hl > 1e-4) {
          const ux = nx / hl, uz = nz / hl;
          this._loadPost(sp.a, ux, uz, J * (1 - t) * hh, Fp * hl * (1 - t) * hh);
          this._loadPost(sp.b, ux, uz, J * t * hh, Fp * hl * t * hh);
        }
        if (!this.wHitPrev[w] && Fp > 250) {
          const c = this.wireColliders[w];
          // (the outrigger is live: 8,000 volts of "get off my fence")
          this.props._event('wireHit', { collider: c, kind: 'wire', name: c.name, force: Fp, tension: c.tension, x: c.ax + (c.bx - c.ax) * t, y: c.ay + (c.by - c.ay) * t, z: c.az + (c.bz - c.az) * t,
            hot: !!c.hot, award: c.hot ? ZAP : undefined });
        }
        this.wHitPrev[w] = 1;
        this.wHit[w] = (this.wHold[w] -= dt) > 0 ? 1 : 0; this.wJ[w] = 0; this.wPeak[w] = 0; this.wF[w] = 0;
      } else {
        // free damped vibration of the released string (with batten mass), relax tension stiffening
        this.wHitPrev[w] = 0;
        const run = this.runs[this.wRun[w]];
        const c = this.wireColliders[w];
        if (c.stiffness !== 4 * run.T0 / sp.L) {
          c.stiffness = c.material.stiffness = 4 * run.T0 / sp.L;
          c.tension = run.T0;
          c.breakForce = this._breakForceAt(run.T0, sp.L / 2, sp.L / 2, sp.L);
        }
        const muEff = WIRE.MU + (sp.nb * 1.3) / (sp.levels.length * sp.L);
        const f = clamp((0.5 / sp.L) * Math.sqrt(run.T0 / muEff), 2.5, 7);
        const om = 2 * Math.PI * f;
        const zeta = run.slack ? 0.3 : 0.11;
        const k = om * om, cc = 2 * zeta * om;
        let dx = this.wDx[w], dy = this.wDy[w], dz = this.wDz[w], vx = this.wVx[w], vy = this.wVy[w], vz = this.wVz[w];
        for (let s = 0; s < nsub; s++) {
          vx += (-k * dx - cc * vx) * h; vy += (-k * dy - cc * vy) * h; vz += (-k * dz - cc * vz) * h;
          dx += vx * h; dy += vy * h; dz += vz * h;
        }
        this.wDx[w] = dx; this.wDy[w] = dy; this.wDz[w] = dz; this.wVx[w] = vx; this.wVy[w] = vy; this.wVz[w] = vz;
        if (dx * dx + dy * dy + dz * dz < 1e-8 && vx * vx + vy * vy + vz * vz < 1e-6) {
          this.wDx[w] = this.wDy[w] = this.wDz[w] = this.wVx[w] = this.wVy[w] = this.wVz[w] = 0;
          keep = false;
        }
      }
      this._markSpan(sp);
      if (keep) list[write++] = w; else this.wActive[w] = 0;
    }
    list.length = write;

    // posts
    const pl = this.activePosts;
    write = 0;
    for (let i = 0; i < pl.length; i++) {
      const p = pl[i];
      let keep = this._stepPost(p, dt, nsub, h);
      for (const sp of p.spans) this._markSpan(sp);
      p.dirty = true;
      this._writePost(p);
      if (keep) pl[write++] = p; else p.active = false;
    }
    pl.length = write;

    // gates
    for (const g of this.gates) if (g.active) this._stepGate(g, dt);

    // render dirty spans
    for (const sp of this.dirtySpans) this._renderSpan(sp);
    this.dirtySpans.length = 0;
    this._flushRanges();
  }

  _loadPost(p, ux, uz, angImp, peakM) {
    if (p.snapped) return;
    p.Hx += ux * angImp; p.Hz += uz * angImp;
    p.peakM += peakM; // simultaneous wire loads add
    if (p.peakM > 0) { p.pkx = ux; p.pkz = uz; }
    this._activatePost(p);
  }

  _stepPost(p, dt, nsub, h) {
    if (!p.snapped && p.peakM > p.Ms && !this.props.puppet) this._snapPost(p, p.pkx, p.pkz);
    p.peakM = 0;
    if (p.snapped) {
      // broken at ground line: hangs on its wires (~0.55 rad) or falls flat if they are gone
      let held = false;
      for (const sp of p.spans) {
        if (sp.type !== 'wire') continue;
        for (let j = 0; j < sp.nWires; j++) if (!this.wBroken[sp.w0 + j]) { held = true; break; }
        if (held) break;
      }
      const target = held ? 0.55 : 1.45;
      p.thetaV += (9.81 * Math.sin(Math.max(p.theta, 0.05)) * 1.5 / p.H) * dt;
      p.theta += p.thetaV * dt;
      if (p.theta > target) { p.theta = target; p.thetaV = -p.thetaV * 0.25; if (Math.abs(p.thetaV) < 0.05) p.thetaV = 0; }
      p.lx = p.sx * p.theta; p.lz = p.sz * p.theta;
      p.Hx = p.Hz = 0;
      return Math.abs(p.thetaV) > 0 || p.theta < target - 1e-3;
    }
    p.wx += p.Hx / p.I; p.wz += p.Hz / p.I;
    p.Hx = p.Hz = 0;
    const lim = 1.2;
    for (let s = 0; s < nsub; s++) {
      const ex = p.lx - p.px, ez = p.lz - p.pz;
      p.wx += ((-p.k * ex - p.c * p.wx) / p.I) * h;
      p.wz += ((-p.k * ez - p.c * p.wz) / p.I) * h;
      p.lx += p.wx * h; p.lz += p.wz * h;
      // soil yield → permanent lean
      const ex2 = p.lx - p.px, ez2 = p.lz - p.pz;
      const el = Math.hypot(ex2, ez2);
      if (el * p.k > p.My) {
        const s2 = p.My / (p.k * el);
        p.px = p.lx - ex2 * s2; p.pz = p.lz - ez2 * s2;
      }
    }
    const pl = Math.hypot(p.lx, p.lz);
    if (pl > lim) { p.lx *= lim / pl; p.lz *= lim / pl; p.px = p.lx; p.pz = p.lz; p.wx = p.wz = 0; }
    const e = Math.hypot(p.lx - p.px, p.lz - p.pz), w = Math.hypot(p.wx, p.wz);
    if (e < 2e-4 && w < 2e-3) { p.lx = p.px; p.lz = p.pz; p.wx = p.wz = 0; return false; }
    return true;
  }

  _stepGate(g, dt) {
    if (g.latched && Math.abs(g.H) > 90 && !this.props.puppet) {
      g.latched = false;
      this.props._event('gateBurst', { collider: g.collider, kind: 'gate', name: g.collider.name, x: g.collider.cx, y: g.collider.cy, z: g.collider.cz });
    }
    g.w += g.H / g.I; g.H = 0;
    if (g.latched) {
      // latch play: stiff spring about closed
      g.w += (-400 * g.ang - 12 * g.w) * dt;
      g.ang += g.w * dt;
      g.ang = clamp(g.ang, -0.05, 0.05);
    } else {
      g.ang += g.w * dt;
      g.w *= Math.exp(-1.0 * dt);
      if (g.ang > 1.75) { g.ang = 1.75; g.w = -g.w * 0.3; }
      if (g.ang < -1.75) { g.ang = -1.75; g.w = -g.w * 0.3; }
    }
    if (Math.abs(g.w) < 0.01 && (!g.latched || Math.abs(g.ang) < 0.002)) { g.w = 0; g.active = false; }
    this._placeGate(g);
    this._writeGate(g);
  }

  _placeGate(g) {
    const psi = g.phi + g.ang;
    const c = g.collider;
    const y = this.terrain.heightAt(g.hinge.x, g.hinge.z);
    c.cx = g.hinge.x + Math.cos(psi) * g.L / 2;
    c.cz = g.hinge.z + Math.sin(psi) * g.L / 2;
    c.cy = y + 0.62;
    c.yaw = -psi;
    g.y = y;
  }

  _writeGate(g) {
    if (!this.gateMesh) return;
    _q.setFromAxisAngle(_up, -(g.phi + g.ang));
    _s.set(g.L / 3.6, 1, 1);
    _p.set(g.hinge.x, g.y, g.hinge.z);
    _m.compose(_p, _q, _s);
    this.gateMesh.setMatrixAt(g.inst, _m);
    this.gateMesh.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------------ rendering helpers
  _attach(p, hgt, out) {
    const th = Math.hypot(p.lx, p.lz);
    if (th < 1e-7) return out.set(p.x, p.y + hgt, p.z);
    const s = Math.sin(th) / th;
    return out.set(p.x + p.lx * hgt * s, p.y + hgt * Math.cos(th), p.z + p.lz * hgt * s);
  }

  _ends(w, sp, A, B) {
    const hgt = this.wLevel[w];
    this._attach(sp.a, hgt, A);
    this._attach(sp.b, hgt, B);
    const off = this.wOff[w];
    if (off) { A.x += sp.nx * off; A.z += sp.nz * off; B.x += sp.nx * off; B.z += sp.nz * off; }
  }

  // point on (unbroken-rest or deflected) wire at fraction t
  _wirePoint(w, sp, t, out) {
    this._ends(w, sp, _a, _b);
    out.lerpVectors(_a, _b, t);
    if (this.wBroken[w]) return out;
    const pa = this.wT[w];
    const sh = t < pa ? t / pa : (1 - t) / (1 - pa);
    out.x += this.wDx[w] * sh; out.y += this.wDy[w] * sh - this._sag(w, sp) * 4 * t * (1 - t); out.z += this.wDz[w] * sh;
    return out;
  }

  _sag(w, sp) { return this.runs[this.wRun[w]].slack ? 0.14 : 0.004 * sp.L; }

  _renderSpan(sp) {
    sp.dirty = false;
    if (sp.type !== 'wire') return;
    const P = this.wirePos;
    if (sp.open) {
      // taken out for good: nothing to draw
      const y = sp.a.y - 60;
      for (let o = sp.v0 * 3, e = sp.v1 * 3; o < e; o += 3) { P[o] = sp.a.x; P[o + 1] = y; P[o + 2] = sp.a.z; }
      _m.makeScale(0, 0, 0);
      for (let k = 0; k < sp.nb; k++) this.battenMesh.setMatrixAt(sp.b0 + k, _m);
      if (sp.v0 < this._vMin) this._vMin = sp.v0;
      if (sp.v1 - 1 > this._vMax) this._vMax = sp.v1 - 1;
      if (sp.nb) { if (sp.b0 < this._bMin) this._bMin = sp.b0; if (sp.b0 + sp.nb - 1 > this._bMax) this._bMax = sp.b0 + sp.nb - 1; }
      return;
    }
    const T = this.terrain;
    for (let j = 0; j < sp.nWires; j++) {
      const w = sp.w0 + j;
      this._ends(w, sp, _a, _b);
      const c = this.wireColliders[w];
      c.ax = _a.x; c.ay = _a.y; c.az = _a.z; c.bx = _b.x; c.by = _b.y; c.bz = _b.z;
      let o = (sp.v0 + j * V_PER_WIRE) * 3;
      if (this.wBroken[w]) {
        // two halves curl back and droop to the ground from their posts
        const tb = this.wBreakT[w];
        const f = Math.min(1, this.wBreakAge[w] / 0.6);
        for (let half = 0; half < 2; half++) {
          const S = half ? _b : _a;
          const len = (half ? 1 - tb : tb) * sp.L;
          const dirx = half ? -sp.dx : sp.dx, dirz = half ? -sp.dz : sp.dz;
          const curl = (half ? -1 : 1) * 0.35;
          for (let k = 0; k < 3; k++) {
            for (let e = 0; e < 2; e++) {
              const s = (k + e) / 3;
              const reach = len * s * (1 - 0.45 * f);
              const x = S.x + dirx * reach + sp.nx * curl * s * s * f;
              const z = S.z + dirz * reach + sp.nz * curl * s * s * f;
              const gy = T.heightAt(x, z) + 0.03;
              let y = S.y + (gy - S.y) * Math.min(1, s * 1.8) * f;
              if (y < gy) y = gy;
              P[o++] = x; P[o++] = y; P[o++] = z;
            }
          }
        }
      } else {
        const pa = this.wT[w];
        _ta[0] = 0; _ta[1] = pa / 3; _ta[2] = 2 * pa / 3; _ta[3] = pa;
        _ta[4] = pa + (1 - pa) / 3; _ta[5] = pa + 2 * (1 - pa) / 3; _ta[6] = 1;
        const dx = this.wDx[w], dy = this.wDy[w], dz = this.wDz[w];
        const moved = dx !== 0 || dy !== 0 || dz !== 0;
        const sag = this._sag(w, sp);
        let px = 0, py = 0, pz = 0;
        for (let k = 0; k <= SEGS; k++) {
          const t = _ta[k];
          const sh = k <= 3 ? (pa > 0 ? t / pa : 0) : (1 - t) / (1 - pa);
          const x = _a.x + (_b.x - _a.x) * t + dx * sh;
          const z = _a.z + (_b.z - _a.z) * t + dz * sh;
          let y = _a.y + (_b.y - _a.y) * t + dy * sh - sag * 4 * t * (1 - t);
          if ((moved || sag > 0.05) && k > 0 && k < SEGS) { const gy = T.heightAt(x, z) + 0.03; if (y < gy) y = gy; }
          if (k > 0) { P[o++] = px; P[o++] = py; P[o++] = pz; P[o++] = x; P[o++] = y; P[o++] = z; }
          px = x; py = y; pz = z;
        }
      }
    }
    if (sp.netting) {
      let o = (sp.v0 + sp.nWires * V_PER_WIRE) * 3;
      for (let k = 1; k <= NET_VERTS; k++) {
        const t = k / (NET_VERTS + 1);
        this._wirePoint(sp.w0, sp, t, _p);
        this._wirePoint(sp.w0 + NET_TOP, sp, t, _p2);
        P[o++] = _p.x; P[o++] = _p.y; P[o++] = _p.z; P[o++] = _p2.x; P[o++] = _p2.y; P[o++] = _p2.z;
      }
    }
    if (sp.v0 < this._vMin) this._vMin = sp.v0;
    if (sp.v1 - 1 > this._vMax) this._vMax = sp.v1 - 1;
    this._renderBattens(sp);
  }

  _renderBattens(sp) {
    let lo = -1, hi = -1;
    for (let j = 0; j < sp.levels.length; j++) if (!this.wBroken[sp.w0 + j]) { if (lo < 0) lo = j; hi = j; }
    const e = _m.elements;
    for (let k = 0; k < sp.nb; k++) {
      const t = (k + 1) / (sp.nb + 1);
      if (lo >= 0 && hi > lo) {
        this._wirePoint(sp.w0 + lo, sp, t, _p);
        this._wirePoint(sp.w0 + hi, sp, t, _p2);
        const ex = sp.levels[lo] - 0.05, et = 1.08 - sp.levels[hi];
        const span = sp.levels[hi] - sp.levels[lo];
        _ax.subVectors(_p2, _p).divideScalar(span);
        _p.addScaledVector(_ax, -ex);
        _ax.multiplyScalar(span + ex + et);
      } else {
        // all wires gone: batten lies in the grass
        _p.set(sp.a.x + (sp.b.x - sp.a.x) * t, 0, sp.a.z + (sp.b.z - sp.a.z) * t);
        _p.y = this.terrain.heightAt(_p.x, _p.z) + 0.03;
        _ax.set(sp.nx * 1.05, 0.02, sp.nz * 1.05);
      }
      // columns: X = along span (width 50 mm), Y = batten axis, Z = fence normal
      e[0] = sp.dx * 0.05; e[1] = 0; e[2] = sp.dz * 0.05; e[3] = 0;
      e[4] = _ax.x; e[5] = _ax.y; e[6] = _ax.z; e[7] = 0;
      e[8] = sp.nx * 0.04; e[9] = 0; e[10] = sp.nz * 0.04; e[11] = 0;
      e[12] = _p.x; e[13] = _p.y; e[14] = _p.z; e[15] = 1;
      this.battenMesh.setMatrixAt(sp.b0 + k, _m);
    }
    if (sp.b0 < this._bMin) this._bMin = sp.b0;
    if (sp.b0 + sp.nb - 1 > this._bMax) this._bMax = sp.b0 + sp.nb - 1;
  }

  _writePost(p) {
    if (p.open) {
      _m.makeScale(0, 0, 0);
      p.mesh.setMatrixAt(p.inst, _m); p.mesh.instanceMatrix.needsUpdate = true;
      if (p.ins >= 0) { this.insMesh.setMatrixAt(p.ins, _m); this.insMesh.instanceMatrix.needsUpdate = true; }
      return;
    }
    const th = Math.hypot(p.lx, p.lz);
    if (th > 1e-7) _q.setFromAxisAngle(_ax.set(p.lz / th, 0, -p.lx / th), th); else _q.identity();
    if (p.strainer) {
      _q2.setFromAxisAngle(_up, Math.atan2(-p.stayZ, p.stayX));
      _q.multiply(_q2);
      _s.set(1, 1, 1);
      _p.set(p.x, p.y, p.z);
    } else {
      _s.set(p.r * 2, p.H + EMBED, p.r * 2);
      _p.set(0, -EMBED, 0).applyQuaternion(_q).add(_b.set(p.x, p.y, p.z));
    }
    _m.compose(_p, _q, _s);
    p.mesh.setMatrixAt(p.inst, _m);
    p.mesh.instanceMatrix.needsUpdate = true;
    if (p.ins >= 0) {
      const sp = p.hotSpan;
      this._attach(p, HOT_H, _p);
      _p.x += sp.nx * HOT_OFF; _p.z += sp.nz * HOT_OFF;
      _q2.setFromAxisAngle(_up, Math.atan2(-sp.nz, sp.nx));
      _s.set(1, 1, 1);
      _m.compose(_p, _q2, _s);
      this.insMesh.setMatrixAt(p.ins, _m);
      this.insMesh.instanceMatrix.needsUpdate = true;
    }
  }

  _flushRanges() {
    if (this._vMax >= this._vMin) {
      this.wireAttr.clearUpdateRanges();
      this.wireAttr.addUpdateRange(this._vMin * 3, (this._vMax - this._vMin + 1) * 3);
      this.wireAttr.needsUpdate = true;
    }
    if (this._bMax >= this._bMin) {
      const im = this.battenMesh.instanceMatrix;
      im.clearUpdateRanges();
      im.addUpdateRange(this._bMin * 16, (this._bMax - this._bMin + 1) * 16);
      im.needsUpdate = true;
    }
    this._vMin = Infinity; this._vMax = -1; this._bMin = Infinity; this._bMax = -1;
  }

  _renderAll() {
    for (const p of this.posts) this._writePost(p);
    for (const g of this.gates) this._writeGate(g);
    for (const sp of this.spans) this._renderSpan(sp);
    this.dirtySpans.length = 0;
    this._vMin = 0; this._vMax = this.nV - 1; this._bMin = 0; this._bMax = this.nBattens - 1;
    this._flushRanges();
    this.wireAttr.clearUpdateRanges();
    this.wireAttr.needsUpdate = true;
    this.battenMesh.instanceMatrix.clearUpdateRanges();
    this.battenMesh.instanceMatrix.needsUpdate = true;
  }

  reset() {
    this.passBody = null; this.passLine = null; this.passT = 0; this.passJ = 0; this.passV = 0;     // (the tyre's pass through a fence)
    for (const w of this.activeWires) this.wActive[w] = 0;
    this.activeWires.length = 0;
    for (const p of this.activePosts) p.active = false;
    this.activePosts.length = 0;
    for (const arr of [this.wDx, this.wDy, this.wDz, this.wVx, this.wVy, this.wVz, this.wF, this.wPeak, this.wJ, this.wDelta, this.wBreakAge]) arr.fill(0);
    this.wT.fill(0.5);
    this.wHit.fill(0); this.wHitPrev.fill(0); this.wHold.fill(0); this.wBroken.fill(0);
    for (const r of this.runs) { r.T0 = r.T0rest; r.slack = false; }
    for (let w = 0; w < this.nW; w++) {
      const c = this.wireColliders[w];
      const sp = this.spans[this.wSpan[w]];
      const T0 = this.runs[this.wRun[w]].T0;
      c.broken = false; c.tension = T0;
      c.stiffness = c.material.stiffness = 4 * T0 / sp.L;
      c.breakForce = this._breakForceAt(T0, sp.L / 2, sp.L / 2, sp.L);
    }
    for (const p of this.posts) {
      p.lx = p.lz = p.wx = p.wz = p.px = p.pz = p.Hx = p.Hz = 0;
      p.hitBody = null; p.hitT = 0; p.hitHx = 0; p.hitHz = 0;
      p.peakM = 0; p.snapped = false; p.collider.broken = false;
    }
    for (const g of this.gates) { g.ang = 0; g.w = 0; g.H = 0; g.latched = true; g.active = false; this._placeGate(g); }
    if (this._hasOpen) {
      for (const sp of this.spans) if (sp.open) for (let j = 0; j < sp.nWires; j++) this.wireColliders[sp.w0 + j].broken = true;
      for (const p of this.posts) if (p.open) p.collider.broken = true;
    }
    for (const sp of this.spans) sp.dirty = false;
    this._renderAll();
  }

  /**
   * A way through, for good (a forecourt on the roadside): the wire spans fn(span) picks are taken out, along with any
   * post left holding nothing. The posts either side stay, as gateposts. Returns how many spans went.
   */
  open(fn) {
    let n = 0;
    for (const sp of this.spans) if (sp.type === 'wire' && !sp.open && fn(sp)) { sp.open = true; n++; }
    if (!n) return 0;
    for (const p of this.posts) p.open = p.spans.length > 0 && p.spans.every((q) => q.open);
    this._hasOpen = true;
    this.reset();
    return n;
  }

  // stats for tests / debugging
  postWorldLean(p) { return Math.hypot(p.lx, p.lz); }
  wireDeflection(w) { return Math.hypot(this.wDx[w], this.wDy[w], this.wDz[w]); }
}
