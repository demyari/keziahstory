// Tyre tracks for Tyre Roll: Awhitu — a ribbon draped on the ground along the tyre's contact path.
//
//   const tracks = new Tracks(terrain, { segments = 1024 })
//   scene.add(tracks.mesh)                     // one draw call, <= segments * 6 triangles
//   tracks.addPoint(x, z, width, ground, strength, time?)
//        call while the tyre touches the ground, roughly every 0.3 m of travel (closer is fine: points nearer than
//        0.12 m are merged and straight runs are stretched into segments up to 1 m long), and once on every landing
//        with strength 1. width = tyre tread width (m); ground = a GROUNDS entry (or its id); strength 0..1 = how
//        hard the tyre is pressing / sliding (0.3-0.5 for plain rolling, 1 for a landing or a locked slide).
//   tracks.breakLine()                         // the tyre left the ground: finish the current ribbon with a soft end
//   tracks.clear()                             // new run
//   tracks.update(dt, focus?)                 // optional, per frame: ages the marks (pressed grass springs back in
//                                              // ~1.5 min, ruts in mud and sand stay) and, with focus {x,z} = what
//                                              // terrain.setFocus gets, keeps the ribbon on the drawn ground while
//                                              // the tyre is in the air. Without it marks only fade as the ring
//                                              // buffer wraps (oldest 24 segments) and the last point is the focus.
//   tracks.triangles, tracks.drawCalls, tracks.length (metres laid since clear())
//
// Look per ground: pasture / long grass = a paler, desaturated sheen of flattened grass; scrub = a dark crushed lane;
// mud = dark wet rut with a pale squeezed-up lip; sand = dark damp groove with a lighter berm; gravel = faint dusty
// line; sealed road = black rubber scuff only when strength is high; rock = faint scuff; shell = crushed grey line;
// water = nothing. A landing (strength near 1 at the start of a line) widens and darkens into a divot.
//
// Geometry: a ring buffer of independent segments (8 vertices, 6 triangles each: feathered edge - core - feathered
// edge). Unused segments are degenerate. Nothing is allocated per point; uploads are one sub-range per attribute.
// Height: like grass.js, each vertex stores its height on the terrain detail patch's 0.5 m lattice plus the offset to
// the 2 m lattice (heightAt at lattice vertices, interpolated) and the shader picks by distance from the focus, so the
// ribbon lies on the facets that are actually drawn (+ lift, + a small toward-the-eye depth bias, + polygonOffset).
import * as THREE from '../../vendor/three.module.min.js';
import { patching } from './shaderPatch.js';
import { receiveBaked } from './bakedShadow.js';
import { loadTexture, fallbackTexture, averageColour } from './assets.js';

const srgb = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const lin = (h) => [srgb(((h >> 16) & 255) / 255), srgb(((h >> 8) & 255) / 255), srgb((h & 255) / 255)];

// core colour, edge (feather) colour, alpha at strength 0 / 1, width multiplier, feather (fraction of half-width),
// life in seconds (0 = permanent), lift above the ground (m), minimum strength that leaves any mark
const STYLES = {
  pasture: { core: lin(0xa9bb82), edge: lin(0x8fae62), a0: 0.42, a1: 0.7, w: 1.15, feather: 0.55, life: 90, lift: 0.035, min: 0, divot: lin(0x4a3d27) },
  longGrass: { core: lin(0xc9c493), edge: lin(0xb3b77c), a0: 0.5, a1: 0.75, w: 1.45, feather: 0.6, life: 120, lift: 0.04, min: 0, divot: lin(0x4f422b) },
  scrub: { core: lin(0x2a331b), edge: lin(0x3c4a26), a0: 0.5, a1: 0.75, w: 1.5, feather: 0.6, life: 0, lift: 0.04, min: 0, divot: lin(0x2e2618) },
  mud: { core: lin(0x241c12), edge: lin(0x7a6a4d), a0: 0.8, a1: 0.95, w: 1.1, feather: 0.4, life: 0, lift: 0.03, min: 0, divot: lin(0x1b150e) },
  sand: { core: lin(0x100f0f), edge: lin(0x5b5753), a0: 0.75, a1: 0.92, w: 1.2, feather: 0.5, life: 0, lift: 0.03, min: 0, divot: lin(0x0b0a0a) },
  gravelRoad: { core: lin(0xd6cfbd), edge: lin(0xc2bba9), a0: 0.3, a1: 0.6, w: 1.0, feather: 0.6, life: 240, lift: 0.03, min: 0, divot: lin(0x6a6459) },
  sealedRoad: { core: lin(0x070707), edge: lin(0x101010), a0: 0, a1: 0.8, w: 0.9, feather: 0.3, life: 0, lift: 0.025, min: 0.45, divot: lin(0x050505) },
  rock: { core: lin(0x2b2a28), edge: lin(0x3a3835), a0: 0, a1: 0.5, w: 0.9, feather: 0.4, life: 0, lift: 0.03, min: 0.4, divot: lin(0x2b2a28) },
  shell: { core: lin(0xa39c8c), edge: lin(0xc9c2b2), a0: 0.5, a1: 0.8, w: 1.1, feather: 0.5, life: 0, lift: 0.03, min: 0, divot: lin(0x8a8374) },
  water: null,
};

const VERTS = 8, IDX = 18;

/** terrain.heightAt at the vertices of a `cell`-metre lattice split along (i,j)-(i+1,j+1): the detail patch's surface. */
function latticeHeight(t, x, z, cell) {
  const fx = (x + 1024) / cell, fz = (z + 1024) / cell, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const x0 = i * cell - 1024, z0 = j * cell - 1024;
  const y00 = t.heightAt(x0, z0), y11 = t.heightAt(x0 + cell, z0 + cell);
  if (u >= v) { const y10 = t.heightAt(x0 + cell, z0); return y00 + (y10 - y00) * u + (y11 - y10) * v; }
  const y01 = t.heightAt(x0, z0 + cell);
  return y00 + (y11 - y01) * u + (y01 - y00) * v;
}
const MIN_STEP = 0.12, MAX_SEG = 1.0, MAX_GAP = 4, TAIL = 24;

export class Tracks {
  constructor(terrain, opts = {}) {
    this.terrain = terrain;
    this.max = opts.segments ?? 1024;
    this.fineHalf = opts.fineHalf ?? 17;
    this._lattice = opts.lattice ?? (typeof terrain.setFocus === 'function');
    const n = this.max;
    this._pos = new Float32Array(n * VERTS * 3);
    this._col = new Float32Array(n * VERTS * 4);
    this._nor = new Float32Array(n * VERTS * 3);
    this._age = new Float32Array(n * VERTS * 3);     // birth time, life, (2 m lattice height - 0.5 m lattice height)
    this._alpha = new Float32Array(n * 2);            // core alpha at each end (before the tail fade)
    this._skid = new Float32Array(n * VERTS * 3);     // the skid picture: across (0..1), metres along, track width
    this._skidAlong = 0;
    const idx = new (n * VERTS > 65535 ? Uint32Array : Uint16Array)(n * IDX);
    for (let s = 0; s < n; s++) {
      const v = s * VERTS, o = s * IDX;
      for (let q = 0; q < 3; q++) {
        const a = v + q, b = v + q + 1, c = v + 4 + q, d = v + 4 + q + 1;
        idx[o + q * 6] = a; idx[o + q * 6 + 1] = b; idx[o + q * 6 + 2] = c;
        idx[o + q * 6 + 3] = b; idx[o + q * 6 + 4] = d; idx[o + q * 6 + 5] = c;
      }
    }
    for (let k = 1; k < this._nor.length; k += 3) this._nor[k] = 1;
    const g = new THREE.BufferGeometry();
    const dyn = (arr, size) => { const a = new THREE.BufferAttribute(arr, size); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this._aPos = dyn(this._pos, 3); this._aCol = dyn(this._col, 4); this._aNor = dyn(this._nor, 3); this._aAge = dyn(this._age, 3);
    this._aSkid = dyn(this._skid, 3);
    g.setAttribute('aSkid', this._aSkid);
    g.setAttribute('position', this._aPos);
    g.setAttribute('color', this._aCol);
    g.setAttribute('normal', this._aNor);
    g.setAttribute('aAge', this._aAge);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4000);
    this._uNow = { value: 0 };
    // xz = centre of the terrain's fine (0.5 m) detail patch = the tyre, z = its half size, w = blend width
    this._uFine = { value: new THREE.Vector4(0, 0, this.fineHalf, 3) };
    // the tread print (assets decal_tyre_skid) pressed into the ribbon, as detail over its own colour: off till loaded
    this._uSkid = { value: fallbackTexture('albedo') }; this._uSkidMean = { value: new THREE.Vector3(1, 1, 1) }; this._uSkidK = { value: 0 };
    loadTexture('decal_tyre_skid', 'albedo').then((tex) => {
      const m = averageColour(tex);
      if (!m) return;
      this._uSkid.value = tex; this._uSkidMean.value.set(m[0], m[1], m[2]); this._uSkidK.value = 0.85;
    }).catch((e) => console.error(e));
    const mat = new THREE.MeshLambertMaterial({
      vertexColors: true, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTrackNow = this._uNow;
      shader.uniforms.uTrackFine = this._uFine;
      shader.uniforms.uSkid = this._uSkid; shader.uniforms.uSkidMean = this._uSkidMean; shader.uniforms.uSkidK = this._uSkidK;
      shader.vertexShader = patching(shader.vertexShader, 'tyre tracks vertex')
        .after('#include <common>', 'attribute vec3 aAge;\nattribute vec3 aSkid;\nvarying vec3 vSkid;\nuniform float uTrackNow;\nuniform vec4 uTrackFine;')
        .after('#include <begin_vertex>', 'vSkid = aSkid;')
        .after('#include <color_vertex>', `
          if (aAge.y > 0.0) vColor.a *= 1.0 - smoothstep(aAge.y * 0.45, aAge.y, uTrackNow - aAge.x);`)
        // sit on whichever lattice the terrain is drawing here (0.5 m near the tyre, 2 m beyond)
        .after('#include <begin_vertex>', `
          vec2 tfd = abs(position.xz - uTrackFine.xy);
          transformed.y += aAge.z * smoothstep(uTrackFine.z - uTrackFine.w, uTrackFine.z, max(tfd.x, tfd.y));`)
        // decal bias: slide the vertex a little toward the eye (same pixel, nearer depth) so facets of the ground
        // that poke a few cm through the ribbon do not cut it up
        .after('#include <project_vertex>', `
          mvPosition.xyz -= normalize(mvPosition.xyz) * min(0.25, 0.07 + 0.002 * length(mvPosition.xyz));
          gl_Position = projectionMatrix * mvPosition;`).src;
      // the print: one picture every two track widths along, its middle half only (its ends fade out)
      shader.fragmentShader = patching(shader.fragmentShader, 'tyre tracks fragment')
        .after('#include <common>', 'uniform sampler2D uSkid;\nuniform vec3 uSkidMean;\nuniform float uSkidK;\nvarying vec3 vSkid;')
        .after('#include <color_fragment>', `
          if (uSkidK > 0.0) {
            vec2 sq = vec2(0.5 * vSkid.y / max(2.0 * vSkid.z, 0.05), 0.15 + 0.7 * vSkid.x);
            vec4 sk = textureGrad(uSkid, vec2(0.25 + fract(sq.x * 2.0) * 0.5, sq.y), dFdx(sq), dFdy(sq));
            diffuseColor.rgb *= mix(vec3(1.0), clamp(sk.rgb / uSkidMean, 0.3, 2.2), uSkidK * sk.a);
          }`).src;
      receiveBaked(shader, 'tyre tracks');
    };
    mat.customProgramCacheKey = () => 'tyreroll-tracks';
    this.material = mat;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = 'tyreTracks';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false;
    this.triangles = n * 6;
    this.drawCalls = 1;
    this._smp = { h: 0, nx: 0, ny: 1, nz: 0, ground: null, waterY: -Infinity };
    // a cross-section: 4 points (x, y, z) + normal + colour/alpha info
    this._A = new Float32Array(16); this._B = new Float32Array(16);     // 4 x (x, y, z) then 4 x dy
    this._nA = new Float32Array(3); this._nB = new Float32Array(3);
    this.clear();
  }

  clear() {
    this._pos.fill(0); this._col.fill(0); this._alpha.fill(0); this._age.fill(0);
    this._head = 0;          // next segment slot to write
    this._count = 0;         // segments in use (<= max)
    this._open = false;      // a line is in progress
    this._pending = false;   // the line has a first point but no segment yet
    this._stretch = -1;      // slot of the head segment that may still be stretched, or -1
    this._time = 0;
    this._uNow.value = 0;
    this.length = 0;
    this._dirx = 0; this._dirz = -1;
    this._lx = NaN; this._lz = NaN;     // last point given
    this._ax = 0; this._az = 0;         // anchor: start of the head segment
    this._aw = 0; this._as = 0; this._ast = null;
    this._sdx = 0; this._sdz = 0;       // direction of the head segment when it was started
    this._full();
    this.mesh.geometry.setDrawRange(0, 0);
  }

  /** Optional: advance the ageing clock. */
  update(dt, focus) {
    this._time += dt;
    this._uNow.value = this._time;
    if (focus) this._uFine.value.set(focus.x, focus.z, this.fineHalf, 3);
  }

  breakLine() {
    if (!this._open) return;
    if (this._pending) {
      // a single touch (a bounce): leave a short mark along the direction of travel
      const st = this._ast, w = this._aw, len = Math.max(0.25, w * 1.2);
      if (st) {
        const x0 = this._ax - this._dirx * len * 0.5, z0 = this._az - this._dirz * len * 0.5;
        const x1 = this._ax + this._dirx * len * 0.5, z1 = this._az + this._dirz * len * 0.5;
        this._section(this._A, this._nA, x0, z0, this._dirx, this._dirz, w * 0.6, st);
        this._section(this._B, this._nB, this._ax, this._az, this._dirx, this._dirz, w, st);
        this._emit(this._next(), this._A, this._nA, 0, this._B, this._nB, this._alphaOf(st, this._as), st, this._as, this._as);
        this._section(this._A, this._nA, x1, z1, this._dirx, this._dirz, w * 0.6, st);
        this._emit(this._next(), this._B, this._nB, this._alphaOf(st, this._as), this._A, this._nA, 0, st, this._as, this._as);
      }
    } else if (this._ast) {
      // soft end cap beyond the last point
      const st = this._ast, w = this._aw, len = Math.max(0.2, w * 0.9);
      this._section(this._A, this._nA, this._lx, this._lz, this._dirx, this._dirz, w, st);
      this._section(this._B, this._nB, this._lx + this._dirx * len, this._lz + this._dirz * len, this._dirx, this._dirz, w * 0.55, st);
      this._emit(this._next(), this._A, this._nA, this._alphaOf(st, this._as), this._B, this._nB, 0, st, this._as, this._as);
    }
    this._open = false; this._pending = false; this._stretch = -1; this._ast = null;
    // (the skid picture's distance starts again only here, between lines: inside one it must never jump back)
    if (this._skidAlong > 1e4) this._skidAlong = 0;
    this._flush();
  }

  addPoint(x, z, width, ground, strength = 0.4, time) {
    if (time !== undefined) { this._time = time; this._uNow.value = time; }
    this._uFine.value.set(x, z, this.fineHalf, 3);
    const id = ground && ground.id ? ground.id : ground;
    const st = STYLES[id] === undefined ? STYLES.pasture : STYLES[id];
    const s = strength < 0 ? 0 : strength > 1 ? 1 : strength;
    if (!st || s < st.min) { this.breakLine(); this._lx = x; this._lz = z; return; }
    const w = Math.max(0.06, width) * st.w * (1 + 0.9 * Math.max(0, s - 0.55));

    if (this._open) {
      const gx = x - this._lx, gz = z - this._lz, gap = Math.hypot(gx, gz);
      if (gap > MAX_GAP) this.breakLine();          // teleported / missed frames: do not bridge
      else if (gap < MIN_STEP && this._ast === st) { if (s > this._as) this._as = s; return; }
    }
    if (!this._open) {
      // first point of a line: wait for the second one to know which way it runs
      if (this._lx === this._lx) {
        const fx = x - this._lx, fz = z - this._lz, fl = Math.hypot(fx, fz);
        if (fl > 0.05 && fl < 400) { this._dirx = fx / fl; this._dirz = fz / fl; }   // flight direction
      }
      this._open = true; this._pending = true; this._stretch = -1;
      this._ax = x; this._az = z; this._aw = w; this._as = s; this._ast = st;
      this._lx = x; this._lz = z;
      return;
    }

    const dx = x - this._ax, dz = z - this._az, d = Math.hypot(dx, dz);
    if (d < 1e-4) return;
    const ux = dx / d, uz = dz / d;
    if (this._pending) {
      // start cap behind the first point, then the first real segment
      this._dirx = ux; this._dirz = uz;
      const st0 = this._ast, w0 = this._aw, s0 = this._as, len = Math.max(0.2, w0 * 0.9);
      this._section(this._A, this._nA, this._ax - ux * len, this._az - uz * len, ux, uz, w0 * 0.55, st0);
      this._section(this._B, this._nB, this._ax, this._az, ux, uz, w0, st0);
      this._emit(this._next(), this._A, this._nA, 0, this._B, this._nB, this._alphaOf(st0, s0), st0, s0, s0);
      this._pending = false;
      this._startSegment(x, z, ux, uz, w, s, st);
    } else {
      const sl = this._stretch;
      const straight = sl >= 0 && ux * this._sdx + uz * this._sdz > 0.9986 && d < MAX_SEG && st === this._ast && Math.abs(s - this._as) < 0.12;
      if (straight) {
        // keep stretching the head segment: rewrite its far end only
        this._section(this._B, this._nB, x, z, ux, uz, w, st);
        this._writeEnd(sl, this._B, this._nB, this._alphaOf(st, s), st, s);
        this._dirx = ux; this._dirz = uz;
      } else {
        // commit: the head segment's end becomes the new anchor
        this._ax = this._lx; this._az = this._lz;
        const ex = x - this._ax, ez = z - this._az, el = Math.hypot(ex, ez) || 1;
        this._startSegment(x, z, ex / el, ez / el, w, s, st);
      }
    }
    this.length += Math.hypot(x - this._lx, z - this._lz);
    this._lx = x; this._lz = z; this._aw = w; this._as = s; this._ast = st;
    this._flush();
  }

  // ------------------------------------------------------------------------------------------ internals

  _alphaOf(st, s) { return st.a0 + (st.a1 - st.a0) * s; }

  /** Begin a new head segment from the anchor (this._ax/_az, with the previous width/strength/style) to (x, z). */
  _startSegment(x, z, ux, uz, w, s, st) {
    const pst = this._ast || st;
    // the joint keeps the previous section's lateral direction blended with the new one so corners do not pinch
    const jx = this._dirx + ux, jz = this._dirz + uz, jl = Math.hypot(jx, jz);
    const mx = jl > 0.2 ? jx / jl : ux, mz = jl > 0.2 ? jz / jl : uz;
    this._section(this._A, this._nA, this._ax, this._az, mx, mz, this._aw, pst);
    this._section(this._B, this._nB, x, z, ux, uz, w, st);
    const slot = this._next();
    this._emit(slot, this._A, this._nA, this._alphaOf(pst, this._as), this._B, this._nB, this._alphaOf(st, s), st, this._as, s);
    // also re-aim the far end of the previous segment at the mitred joint so the ribbon stays continuous
    if (this._stretch >= 0 && this._stretch !== slot) this._copyStartToPrevEnd(slot, this._stretch);
    this._stretch = slot;
    this._sdx = ux; this._sdz = uz;
    this._dirx = ux; this._dirz = uz;
  }

  /** Fill S (4 points across) and N (normal) for a cross-section at (x, z) facing along (ux, uz). */
  _section(S, N, x, z, ux, uz, width, st) {
    const t = this.terrain, half = width * 0.5, f = half * st.feather, lift = st.lift;
    const lx = -uz, lz = ux;
    const o0 = -(half + f), o1 = -half * (1 - st.feather * 0.5), o2 = -o1, o3 = -o0;
    for (let q = 0; q < 4; q++) {
      const o = q === 0 ? o0 : q === 1 ? o1 : q === 2 ? o2 : o3, px = x + lx * o, pz = z + lz * o;
      let y, dy = 0;
      if (this._lattice) { y = latticeHeight(t, px, pz, 0.5); dy = latticeHeight(t, px, pz, 2) - y; } else y = t.heightAt(px, pz);
      S[q * 3] = px; S[q * 3 + 1] = y + lift; S[q * 3 + 2] = pz; S[12 + q] = dy;
    }
    const s = t.sample(x, z, this._smp);
    N[0] = s.nx; N[1] = s.ny; N[2] = s.nz;
  }

  _next() {
    const slot = this._head;
    this._head = (this._head + 1) % this.max;
    if (this._count < this.max) {
      this._count++;
      this.mesh.geometry.setDrawRange(0, this._count * IDX);
    } else {
      this._fadeTail();
    }
    return slot;
  }

  /** Once the ring is full, the segments about to be overwritten fade out. */
  _fadeTail() {
    const col = this._col, al = this._alpha, n = this.max;
    for (let k = 0; k < TAIL; k++) {
      const slot = (this._head + k) % n, f0 = k / TAIL, f1 = (k + 1) / TAIL, c = slot * VERTS * 4;
      const a0 = al[slot * 2] * f0, a1 = al[slot * 2 + 1] * f1;
      col[c + 7] = a0; col[c + 11] = a0; col[c + 16 + 7] = a1; col[c + 16 + 11] = a1;
      this._mark(slot);
    }
  }

  _emit(slot, A, nA, aA, B, nB, aB, st, sA, sB) {
    const p = slot * VERTS * 3, c = slot * VERTS * 4, g = slot * VERTS * 3;
    const pos = this._pos, nor = this._nor, col = this._col, age = this._age;
    for (let k = 0; k < 12; k++) { pos[p + k] = A[k]; pos[p + 12 + k] = B[k]; }
    for (let v = 0; v < 4; v++) {
      nor[p + v * 3] = nA[0]; nor[p + v * 3 + 1] = nA[1]; nor[p + v * 3 + 2] = nA[2];
      nor[p + 12 + v * 3] = nB[0]; nor[p + 12 + v * 3 + 1] = nB[1]; nor[p + 12 + v * 3 + 2] = nB[2];
      age[g + v * 3] = this._time; age[g + v * 3 + 1] = st.life; age[g + v * 3 + 2] = A[12 + v];
      age[g + 12 + v * 3] = this._time; age[g + 12 + v * 3 + 1] = st.life; age[g + 12 + v * 3 + 2] = B[12 + v];
    }
    this._colour(c, st, sA, aA);
    this._colour(c + 16, st, sB, aB);
    const a0 = this._skidAlong, a1 = a0 + this._sectionGap(p, p + 12);
    this._skidAlong = a1;
    this._skidSection(slot * VERTS, A, a0); this._skidSection(slot * VERTS + 4, B, a1);
    this._alpha[slot * 2] = aA; this._alpha[slot * 2 + 1] = aB;
    this._mark(slot);
  }

  _writeEnd(slot, B, nB, aB, st, sB) {
    const p = slot * VERTS * 3 + 12, c = slot * VERTS * 4 + 16;
    const pos = this._pos, nor = this._nor;
    for (let k = 0; k < 12; k++) pos[p + k] = B[k];
    for (let v = 0; v < 4; v++) { nor[p + v * 3] = nB[0]; nor[p + v * 3 + 1] = nB[1]; nor[p + v * 3 + 2] = nB[2]; this._age[p + v * 3 + 2] = B[12 + v]; }
    this._colour(c, st, sB, aB);
    this._alpha[slot * 2 + 1] = aB;
    const v0 = slot * VERTS, a1 = this._skid[v0 * 3 + 1] + this._sectionGap(slot * VERTS * 3, p);
    this._skidSection(v0 + 4, B, a1); this._skidAlong = a1;
    this._mark(slot);
  }

  /** Metres between the middles of two cross-sections (their 2nd and 3rd points), from offsets into the positions. */
  _sectionGap(pa, pb) {
    const q = this._pos;
    const ax = (q[pa + 3] + q[pa + 6]) / 2, az = (q[pa + 5] + q[pa + 8]) / 2, bx = (q[pb + 3] + q[pb + 6]) / 2, bz = (q[pb + 5] + q[pb + 8]) / 2;
    return Math.hypot(bx - ax, bz - az);
  }
  /** One cross-section's skid coordinates: across 0..1, `along` metres, the width between its edge points. */
  _skidSection(v, S, along) {
    const w = Math.hypot(S[9] - S[0], S[11] - S[2]), k = this._skid;
    for (let i = 0; i < 4; i++) { const o = (v + i) * 3; k[o] = i / 3; k[o + 1] = along; k[o + 2] = w; }
  }

  _copyStartToPrevEnd(slot, prev) {
    const a = slot * VERTS * 3, b = prev * VERTS * 3 + 12, pos = this._pos;
    for (let k = 0; k < 12; k++) pos[b + k] = pos[a + k];
    for (let v = 0; v < 4; v++) this._age[b + v * 3 + 2] = this._age[a + v * 3 + 2];
    for (let k = 0; k < 12; k++) this._skid[b + k] = this._skid[a + k];
    this._mark(prev);
  }

  /** 4 RGBA vertex colours of one cross-section: edge (alpha 0), core, core, edge (alpha 0). */
  _colour(c, st, s, a) {
    const col = this._col;
    // hard hits dig through to the dirt: blend the core toward the divot colour above strength 0.6
    const k = s > 0.6 ? (s - 0.6) / 0.4 : 0;
    const r = st.core[0] + (st.divot[0] - st.core[0]) * k, g = st.core[1] + (st.divot[1] - st.core[1]) * k, b = st.core[2] + (st.divot[2] - st.core[2]) * k;
    col[c] = st.edge[0]; col[c + 1] = st.edge[1]; col[c + 2] = st.edge[2]; col[c + 3] = 0;
    col[c + 4] = r; col[c + 5] = g; col[c + 6] = b; col[c + 7] = a;
    col[c + 8] = r; col[c + 9] = g; col[c + 10] = b; col[c + 11] = a;
    col[c + 12] = st.edge[0]; col[c + 13] = st.edge[1]; col[c + 14] = st.edge[2]; col[c + 15] = 0;
  }

  // --- GPU upload bookkeeping: one dirty range per attribute (grown until the renderer uploads it; no allocation)
  _mark(slot) {
    if (this._lo < 0) { this._lo = this._hi = slot; return; }
    // slots touched together are neighbours; a big spread means the ring wrapped inside the set -> upload everything
    if (slot < this._lo) { if (this._lo - slot > 64) this._wrapDirty = true; this._lo = slot; }
    if (slot > this._hi) { if (slot - this._hi > 64) this._wrapDirty = true; this._hi = slot; }
  }

  _full() {
    this._lo = -1; this._hi = -1; this._wrapDirty = false;
    if (!this._ranges) {
      this._ranges = [this._aPos, this._aCol, this._aNor, this._aAge, this._aSkid].map((attr) => {
        const st = { attr, r: { start: 0, count: 0 }, pending: false, full: false };
        attr.onUploadCallback = () => { st.pending = false; st.full = false; };
        return st;
      });
    }
    for (const st of this._ranges) { st.attr.updateRanges.length = 0; st.pending = false; st.full = true; st.attr.needsUpdate = true; }
  }

  _flush() {
    if (this._lo < 0) return;
    for (let q = 0; q < this._ranges.length; q++) {
      const st = this._ranges[q], attr = st.attr, size = attr.itemSize * VERTS;
      attr.needsUpdate = true;
      if (st.full) continue;
      if (this._wrapDirty) { attr.updateRanges.length = 0; st.pending = false; st.full = true; continue; }
      const lo = this._lo * size, hi = (this._hi + 1) * size;
      if (st.pending) {
        // the previous range has not been uploaded yet: grow it
        const a = lo < st.r.start ? lo : st.r.start, b = Math.max(st.r.start + st.r.count, hi);
        st.r.start = a; st.r.count = b - a;
      } else {
        st.r.start = lo; st.r.count = hi - lo;
        attr.updateRanges.length = 0; attr.updateRanges.push(st.r);
        st.pending = true;
      }
    }
    this._lo = -1; this._hi = -1; this._wrapDirty = false;
  }
}
