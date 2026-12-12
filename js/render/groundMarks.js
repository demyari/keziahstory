// Marks on the ground (blood, paint, cow pats, scorch): each one a small polar grid of points laid on the hill one by
// one, not a flat disc. A flat disc tilted to the slope at its middle stands out of a curved hill somewhere, and a dark
// disc standing out of the grass read as a black plank from low down. The ragged, fading edge is in the texture.
//
//   const marks = new GroundMarks(terrain, max)     marks.mesh (one draw)
//   marks.add(x, z, r, hex, turn, stretch)          lays one (the oldest goes when all are used)
//   marks.clear()
//
// Nothing is allocated after the constructor.
import * as THREE from '../../vendor/three.module.min.js';
import { patching } from './shaderPatch.js';

const SEG = 16, RINGS = 3;
const NV = 1 + SEG * RINGS;                     // points in one mark: the middle, then each ring
const NT = SEG + (RINGS - 1) * SEG * 2;         // triangles in one mark
export const MARK_LIFT = 0.04;                  // m above the hill

/** The ragged, soft-edged shape, as an alpha mask (white, alpha falls to 0 at a wavy edge). */
export function markAlpha(size = 64, rnd = mulberry(7)) {
  const a = new Uint8Array(size * size * 4), lobes = [];
  for (let k = 0; k < 7; k++) lobes.push([rnd() * 6.283, 0.05 + rnd() * 0.1, 1 + ((rnd() * 4) | 0)]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size * 2 - 1, v = (y + 0.5) / size * 2 - 1, r = Math.hypot(u, v), th = Math.atan2(v, u);
    let edge = 0.78;
    for (const [ph, amp, f] of lobes) edge += amp * Math.sin(th * f + ph) * 0.5;
    const t = Math.min(1, Math.max(0, (edge - r) / 0.3)), o = (y * size + x) * 4;
    a[o] = a[o + 1] = a[o + 2] = 255;
    a[o + 3] = Math.round(255 * t * t * (3 - 2 * t));
  }
  return a;
}
function mulberry(s) { return () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// the unit grid: (u, v) of each point
const GU = new Float32Array(NV), GV = new Float32Array(NV);
for (let r = 1; r <= RINGS; r++) for (let s = 0; s < SEG; s++) {
  const i = 1 + (r - 1) * SEG + s, a = (s / SEG) * Math.PI * 2;
  GU[i] = Math.cos(a) * r / RINGS; GV[i] = Math.sin(a) * r / RINGS;
}

export class GroundMarks {
  constructor(terrain, max = 110) {
    this.terrain = terrain; this.max = max; this.next = 0; this.used = false;
    const pos = new Float32Array(max * NV * 3), uv = new Float32Array(max * NV * 2), col = new Float32Array(max * NV * 3);
    const idx = new Uint32Array(max * NT * 3);
    for (let m = 0; m < max; m++) {
      const v0 = m * NV;
      for (let i = 0; i < NV; i++) { uv[(v0 + i) * 2] = GU[i] * 0.5 + 0.5; uv[(v0 + i) * 2 + 1] = GV[i] * 0.5 + 0.5; }
      let o = m * NT * 3;
      // (wound to face up: +y)
      for (let s = 0; s < SEG; s++) { idx[o++] = v0; idx[o++] = v0 + 1 + (s + 1) % SEG; idx[o++] = v0 + 1 + s; }
      for (let r = 1; r < RINGS; r++) for (let s = 0; s < SEG; s++) {
        const a = v0 + 1 + (r - 1) * SEG + s, b = v0 + 1 + (r - 1) * SEG + (s + 1) % SEG, c = a + SEG, d = b + SEG;
        idx[o++] = a; idx[o++] = b; idx[o++] = c;
        idx[o++] = b; idx[o++] = d; idx[o++] = c;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const tex = new THREE.DataTexture(markAlpha(64), 64, 64, THREE.RGBAFormat);
    tex.needsUpdate = true; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: tex, vertexColors: true, transparent: true, opacity: 0.9,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    // (slid toward the eye, more with distance, as the contact shade is: the coarser far land stands a little above the
    // hill's own heights, which these follow)
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = patching(sh.vertexShader, 'ground marks vertex').after('#include <project_vertex>', `
        mvPosition.xyz -= normalize( mvPosition.xyz ) * min( 1.5, 0.1 + 0.006 * length( mvPosition.xyz ) );
        gl_Position = projectionMatrix * mvPosition;`).src;
    };
    mat.customProgramCacheKey = () => 'tyGroundMarks';
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = 'groundMarks';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this._c = new THREE.Color();
  }

  /** One mark of radius r (m) at (x, z), turned by `turn` (radians), `stretch` times as long one way as the other. */
  add(x, z, r, hex, turn = 0, stretch = 1) {
    const m = this.next; this.next = (m + 1) % this.max;
    const g = this.mesh.geometry, P = g.attributes.position, C = g.attributes.color, T = this.terrain;
    const cs = Math.cos(turn), sn = Math.sin(turn), c = this._c.setHex(hex), v0 = m * NV;
    for (let i = 0; i < NV; i++) {
      const lu = GU[i] * r, lv = GV[i] * r * stretch;
      const wx = x + lu * cs - lv * sn, wz = z + lu * sn + lv * cs, k = (v0 + i) * 3;
      P.array[k] = wx; P.array[k + 1] = T.heightAt(wx, wz) + MARK_LIFT; P.array[k + 2] = wz;
      C.array[k] = c.r; C.array[k + 1] = c.g; C.array[k + 2] = c.b;
    }
    P.addUpdateRange(v0 * 3, NV * 3); P.needsUpdate = true;
    C.addUpdateRange(v0 * 3, NV * 3); C.needsUpdate = true;
    this.used = true;
    return m;
  }

  clear() {
    if (!this.used) return;
    const P = this.mesh.geometry.attributes.position;
    P.array.fill(0); P.clearUpdateRanges(); P.needsUpdate = true;
    this.used = false; this.next = 0;
  }
}

export const MARK_POINTS = NV;
