// Detail patch: the rendered ground around the tyre (and optionally around the launch spot) is EXACTLY the physics
// ground (Terrain.heightAt) at its vertices.
//
//   focus grid  : 64 x 64 cells of 2 m (128 m square), same cells and diagonal split as heightAt's base surface,
//                 re-centred (shift-copy, only new strips computed) when the focus is > 12 m from its centre.
//   fine grid   : 72 x 72 cells of 0.5 m (36 m square) inside it, so the micro-relief (terracettes, tussocks,
//                 pugging) is real geometry near the tyre; re-centred when the focus is > 4 m from its centre.
//   anchor grid : 56 x 56 cells of 2 m pinned at the active launch spot (hilltop camera foreground), optional.
// One geometry, one draw call. Outer rims blend to the surface outside them (fine -> focus 2 m surface; focus ->
// anchor or coarse land; anchor -> coarse land) and carry skirts, so there are no cracks. The coarse land discards
// its fragments inside the focus/anchor rects, the focus grid inside the fine rect, the anchor inside the focus rect
// (shader, groundMaterial.js). Vertex attributes match the coarse land's (surface.js), so shading is seamless.
import * as THREE from '../../../vendor/three.module.min.js';
import { vertexTint, layerWeights, roadAttrs } from './surface.js';
import { coarseLocate } from './mesh.js';

const FOCUS_N = 64, ANCHOR_N = 56, FINE_N = 72;
const RIM2 = 3, RIMF = 2;                  // rim widths in cells
const FOCUS_SLACK = 6, FINE_SLACK = 8;     // re-centre thresholds in cells
const SKIRT2 = 0.8, SKIRTF = 0.25;         // skirt depths (m)

const smooth01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

class Grid {
  constructor(kind, n, cell, vOff, iOff) {
    this.kind = kind; this.n = n; this.cell = cell; this.vOff = vOff; this.iOff = iOff;
    this.nv = (n + 1) * (n + 1); this.ns = 4 * n; // grid vertices, skirt vertices
    this.vCount = this.nv + this.ns;
    this.iCount = n * n * 6 + this.ns * 6;
    this.active = false;
    this.i0 = 0; this.j0 = 0; // origin in this grid's cell units from -1024
    const nv = this.nv;
    this.c = this.alloc(nv); this.tmp = this.alloc(nv);
  }
  alloc(nv) {
    return { y: new Float32Array(nv), nrm: new Float32Array(nv * 3), col: new Float32Array(nv * 3), w: new Uint8Array(nv * 8), road: new Float32Array(nv * 4) };
  }
  rect() {
    const x0 = -1024 + this.i0 * this.cell, z0 = -1024 + this.j0 * this.cell, L = this.n * this.cell;
    return [x0, z0, x0 + L, z0 + L];
  }
  perimeter() { // CCW list of (i, j)
    const n = this.n, p = [];
    for (let i = 0; i < n; i++) p.push(i, 0);
    for (let j = 0; j < n; j++) p.push(n, j);
    for (let i = n; i > 0; i--) p.push(i, n);
    for (let j = n; j > 0; j--) p.push(0, j);
    return p;
  }
}

export class DetailPatch {
  constructor(terrain, coarse, mats, n2) {
    this.terrain = terrain; this.coarse = coarse; this.n2 = n2; this.uniforms = mats.uniforms;
    let v = 0, ix = 0;
    this.focus = new Grid('focus', FOCUS_N, 2, v, ix); v += this.focus.vCount; ix += this.focus.iCount;
    this.fine = new Grid('fine', FINE_N, 0.5, v, ix); v += this.fine.vCount; ix += this.fine.iCount;
    this.anchor = new Grid('anchor', ANCHOR_N, 2, v, ix); v += this.anchor.vCount; ix += this.anchor.iCount;
    this.vTotal = v; this.iTotal = ix;
    this.triangles = ix / 3;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(v * 3); this.nor = new Float32Array(v * 3); this.col = new Float32Array(v * 3);
    this.w0 = new Uint8Array(v * 4); this.w1 = new Uint8Array(v * 4); this.road = new Float32Array(v * 4);
    const pid = new Uint8Array(v);
    const index = new Uint32Array(ix);
    [this.focus, this.fine, this.anchor].forEach((g, gi) => {
      pid.fill(g.kind === 'focus' ? 0 : g.kind === 'anchor' ? 1 : 2, g.vOff, g.vOff + g.vCount);
      const n = g.n, o = g.vOff;
      let q = g.iOff;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const v00 = o + j * (n + 1) + i, v10 = v00 + 1, v01 = v00 + n + 1, v11 = v01 + 1;
        // same diagonal as heightAt: (i,j)-(i+1,j+1)
        index[q++] = v00; index[q++] = v01; index[q++] = v11; index[q++] = v00; index[q++] = v11; index[q++] = v10;
      }
      const per = g.perimeter(), s0 = o + g.nv;
      g.per = per;
      for (let k = 0; k < g.ns; k++) {
        const k1 = (k + 1) % g.ns;
        const a = o + per[k * 2 + 1] * (n + 1) + per[k * 2], b = o + per[k1 * 2 + 1] * (n + 1) + per[k1 * 2];
        index[q++] = a; index[q++] = s0 + k; index[q++] = b; index[q++] = b; index[q++] = s0 + k; index[q++] = s0 + k1;
      }
    });
    this.attr = {
      position: new THREE.BufferAttribute(this.pos, 3), normal: new THREE.BufferAttribute(this.nor, 3), color: new THREE.BufferAttribute(this.col, 3),
      aW0: new THREE.BufferAttribute(this.w0, 4, true), aW1: new THREE.BufferAttribute(this.w1, 4, true), aRoad: new THREE.BufferAttribute(this.road, 4),
    };
    for (const [k, a] of Object.entries(this.attr)) { a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); }
    geo.setAttribute('aPatch', new THREE.BufferAttribute(pid, 1));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.setDrawRange(0, 0);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 120, 0), 1650);
    const mat = mats.patch;
    mat.side = THREE.DoubleSide; // skirts
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'terrainDetailPatch';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this._loc = { a: 0, b: 0, c: 0, wa: 0, wb: 0, wc: 0 };
    this._nrm = { x: 0, y: 1, z: 0 };
    this._w8 = new Uint8Array(8);
    this._mo = { h: 0, m: 0, dx: 0, dz: 0, gx: 0, gz: 0 };
    this.stats = { recentres: 0, verticesComputed: 0, lastMs: 0 };
  }

  // ------------------------------------------------------------------ public

  setFocus(x, z) {
    const t0 = nowMs();
    const f = this.focus, fine = this.fine;
    const ci = Math.round((x + 1024) / 2), cj = Math.round((z + 1024) / 2);
    let changed = false;
    if (!f.active || Math.abs(ci - (f.i0 + f.n / 2)) > FOCUS_SLACK || Math.abs(cj - (f.j0 + f.n / 2)) > FOCUS_SLACK) {
      this._moveGrid(f, clampI(ci - f.n / 2, 1024 - f.n), clampI(cj - f.n / 2, 1024 - f.n));
      changed = true;
    }
    const fi = Math.round((x + 1024) / 0.5), fj = Math.round((z + 1024) / 0.5);
    if (changed || !fine.active || Math.abs(fi - (fine.i0 + fine.n / 2)) > FINE_SLACK || Math.abs(fj - (fine.j0 + fine.n / 2)) > FINE_SLACK) {
      // keep the fine grid on 2 m lines and well inside the focus grid
      const [fx0, fz0, fx1, fz1] = f.rect();
      const lo = (v0) => Math.round((v0 + 1024 + 2 * RIM2 + 4) / 0.5), hiI = (v1) => Math.round((v1 + 1024 - 2 * RIM2 - 4) / 0.5) - fine.n;
      let ni = Math.round((fi - fine.n / 2) / 4) * 4, nj = Math.round((fj - fine.n / 2) / 4) * 4;
      ni = Math.max(Math.ceil(lo(fx0) / 4) * 4, Math.min(Math.floor(hiI(fx1) / 4) * 4, ni));
      nj = Math.max(Math.ceil(lo(fz0) / 4) * 4, Math.min(Math.floor(hiI(fz1) / 4) * 4, nj));
      if (!fine.active || ni !== fine.i0 || nj !== fine.j0) this._moveGrid(fine, ni, nj);
    }
    this._updateUniforms();
    this.stats.lastMs = nowMs() - t0;
  }

  setAnchor(x, z) {
    const a = this.anchor;
    if (x == null || !Number.isFinite(x)) { a.active = false; this._updateUniforms(); if (this.focus.active) this._compose(this.focus); return; }
    const ci = Math.round((x + 1024) / 2), cj = Math.round((z + 1024) / 2);
    const ni = clampI(ci - a.n / 2, 1024 - a.n), nj = clampI(cj - a.n / 2, 1024 - a.n);
    if (a.active && ni === a.i0 && nj === a.j0) return;
    this._moveGrid(a, ni, nj);
    if (this.focus.active) this._compose(this.focus); // its rim blends to the anchor where they overlap
    this._updateUniforms();
  }

  /** Height of the RENDERED ground at (x, z) (patch where present, else the coarse land). */
  renderHeightAt(x, z) {
    if (this.fine.active && inRect(this.fine.rect(), x, z)) return this._gridHeight(this.fine, x, z);
    if (this.focus.active && inRect(this.focus.rect(), x, z)) return this._gridHeight(this.focus, x, z);
    if (this.anchor.active && inRect(this.anchor.rect(), x, z)) return this._gridHeight(this.anchor, x, z);
    const L = coarseLocate(this.coarse, x, z, this._loc), p = this.coarse.pos;
    return p[L.a * 3 + 1] * L.wa + p[L.b * 3 + 1] * L.wb + p[L.c * 3 + 1] * L.wc;
  }

  // ------------------------------------------------------------------ internals

  _updateUniforms() {
    const u = this.uniforms, off = [1e9, 1e9, -1e9, -1e9];
    u.uFocusRect.value.set(...(this.focus.active ? this.focus.rect() : off));
    u.uFineRect.value.set(...(this.fine.active ? this.fine.rect() : off));
    u.uAnchorRect.value.set(...(this.anchor.active ? this.anchor.rect() : off));
    const geo = this.mesh.geometry, f = this.focus, a = this.anchor;
    if (f.active && a.active) geo.setDrawRange(0, this.iTotal);
    else if (f.active) geo.setDrawRange(0, a.iOff);
    else if (a.active) geo.setDrawRange(a.iOff, a.iCount);
    else geo.setDrawRange(0, 0);
  }

  /** Move a grid's window; copy what overlaps, compute the rest, then compose to the GPU arrays. */
  _moveGrid(g, ni, nj) {
    const n1 = g.n + 1, old = g.c, nw = g.tmp;
    const di = ni - g.i0, dj = nj - g.j0, keep = g.active;
    // overlapping columns [ia, ib) can be copied row by row from the old window
    const ia = keep ? Math.max(0, -di) : 0, ib = keep ? Math.min(n1, n1 - di) : 0;
    for (let j = 0; j < n1; j++) {
      const oj = j + dj, rowOk = keep && oj >= 0 && oj < n1 && ib > ia;
      if (rowOk) {
        const src = oj * n1 + ia + di, dst = j * n1 + ia, cnt = ib - ia;
        nw.y.set(old.y.subarray(src, src + cnt), dst);
        nw.nrm.set(old.nrm.subarray(src * 3, (src + cnt) * 3), dst * 3);
        nw.col.set(old.col.subarray(src * 3, (src + cnt) * 3), dst * 3);
        nw.w.set(old.w.subarray(src * 8, (src + cnt) * 8), dst * 8);
        nw.road.set(old.road.subarray(src * 4, (src + cnt) * 4), dst * 4);
      }
      for (let i = 0; i < n1; i++) {
        if (rowOk && i >= ia && i < ib) continue;
        this._computeVert(g, ni + i, nj + j, nw, j * n1 + i); this.stats.verticesComputed++;
      }
    }
    g.c = nw; g.tmp = old;
    g.i0 = ni; g.j0 = nj; g.active = true;
    this.stats.recentres++;
    this._compose(g);
  }

  _computeVert(g, gi, gj, c, k) {
    const T = this.terrain;
    const x = -1024 + gi * g.cell, z = -1024 + gj * g.cell;
    // the hill itself: ramps (Terrain.setRamps) are drawn by their own model, not by the ground
    c.y[k] = T.groundHeightAt ? T.groundHeightAt(x, z) : T.heightAt(x, z);
    if (g.cell === 2) {
      const nrm = T.baseNormalAt(x, z, this._nrm, 2);
      c.nrm[k * 3] = nrm.x; c.nrm[k * 3 + 1] = nrm.y; c.nrm[k * 3 + 2] = nrm.z;
      vertexTint(T, this.n2, x, z, T.baseHeightAt(x, z), nrm.y, 2, c.col, k * 3);
      layerWeights(T, gi, gj, 1, c.w, k * 8);
      roadAttrs(T, gi, gj, c.road, k * 4);
    } else {
      // fine vertex: attributes interpolated from the focus 2 m grid; normal = smooth base normal + micro gradient
      const f = this.focus, fc = f.c, n1 = f.n + 1;
      const lx = (x + 1024) / 2 - f.i0, lz = (z + 1024) / 2 - f.j0;
      const i = Math.min(f.n - 1, Math.max(0, lx | 0)), j = Math.min(f.n - 1, Math.max(0, lz | 0)), u = lx - i, v = lz - j;
      const k00 = j * n1 + i, k10 = k00 + 1, k01 = k00 + n1, k11 = k01 + 1;
      const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v;
      const L = (arr, s, q) => arr[k00 * s + q] * w00 + arr[k10 * s + q] * w10 + arr[k01 * s + q] * w01 + arr[k11 * s + q] * w11;
      const nx = L(fc.nrm, 3, 0), ny = L(fc.nrm, 3, 1), nz = L(fc.nrm, 3, 2);
      const mo = T.microAt(x, z, this._mo);
      const gx = -nx / ny + mo.dx, gz = -nz / ny + mo.dz, inv = 1 / Math.sqrt(gx * gx + gz * gz + 1);
      c.nrm[k * 3] = -gx * inv; c.nrm[k * 3 + 1] = inv; c.nrm[k * 3 + 2] = -gz * inv;
      for (let q = 0; q < 3; q++) c.col[k * 3 + q] = L(fc.col, 3, q);
      for (let q = 0; q < 8; q++) c.w[k * 8 + q] = Math.round(L(fc.w, 8, q));
      for (let q = 0; q < 4; q++) c.road[k * 4 + q] = L(fc.road, 4, q);
    }
  }

  /** Write a grid's cache into the GPU arrays, blending its rim into what lies outside it. */
  _compose(g) {
    const n = g.n, n1 = n + 1, c = g.c, o = g.vOff;
    const rim = g.cell === 2 ? RIM2 : RIMF;
    const P = this.pos, Nn = this.nor, Cc = this.col, W0 = this.w0, W1 = this.w1, R = this.road;
    const an = this.anchor, aRect = an.active && g === this.focus ? an.rect() : null;
    const L = this._loc, cs = this.coarse;
    for (let j = 0; j < n1; j++) {
      for (let i = 0; i < n1; i++) {
        const k = j * n1 + i, v = o + k;
        const x = -1024 + (g.i0 + i) * g.cell, z = -1024 + (g.j0 + j) * g.cell;
        let w = 1 - smooth01(Math.min(i, n - i, j, n - j) / rim);
        if (w > 0 && aRect && inRect(aRect, x, z)) {
          const ai = (x + 1024) / 2 - an.i0, aj = (z + 1024) / 2 - an.j0;
          w *= 1 - smooth01(Math.min(ai, an.n - ai, aj, an.n - aj) / RIM2);
        }
        P[v * 3] = x; P[v * 3 + 2] = z;
        if (w <= 0) {
          const v3 = v * 3, k3 = k * 3, v4 = v * 4, k4 = k * 4, k8 = k * 8;
          const cn = c.nrm, cc = c.col, cw = c.w, cr = c.road;
          P[v3 + 1] = c.y[k];
          Nn[v3] = cn[k3]; Nn[v3 + 1] = cn[k3 + 1]; Nn[v3 + 2] = cn[k3 + 2];
          Cc[v3] = cc[k3]; Cc[v3 + 1] = cc[k3 + 1]; Cc[v3 + 2] = cc[k3 + 2];
          W0[v4] = cw[k8]; W0[v4 + 1] = cw[k8 + 1]; W0[v4 + 2] = cw[k8 + 2]; W0[v4 + 3] = cw[k8 + 3];
          W1[v4] = cw[k8 + 4]; W1[v4 + 1] = cw[k8 + 5]; W1[v4 + 2] = cw[k8 + 6]; W1[v4 + 3] = cw[k8 + 7];
          R[v4] = cr[k4]; R[v4 + 1] = cr[k4 + 1]; R[v4 + 2] = cr[k4 + 2]; R[v4 + 3] = cr[k4 + 3];
          continue;
        }
        if (g === this.fine) {
          // blend to the focus grid's 2 m surface (same triangles as its mesh)
          const f = this.focus, fv = f.vOff, fn1 = f.n + 1;
          const lx = (x + 1024) / 2 - f.i0, lz = (z + 1024) / 2 - f.j0;
          const fi = Math.min(f.n - 1, lx | 0), fj = Math.min(f.n - 1, lz | 0), u = lx - fi, vv = lz - fj;
          const k00 = fv + fj * fn1 + fi, k10 = k00 + 1, k01 = k00 + fn1, k11 = k01 + 1;
          let ta, tb, tc, wa, wb, wc;
          if (u >= vv) { ta = k00; tb = k10; tc = k11; wa = 1 - u; wb = u - vv; wc = vv; }
          else { ta = k00; tb = k01; tc = k11; wa = 1 - vv; wb = vv - u; wc = u; }
          blendInto(P, Nn, Cc, W0, W1, R, v, c, k, w, ta, tb, tc, wa, wb, wc, P, Nn, Cc, W0, W1, R);
        } else {
          // outside the focus grid lies the coarse land, or the anchor grid whose own surface is
          // exact + wA (coarse - exact): w already carries that wA factor, so the target is the coarse land either way
          coarseLocate(cs, x, z, L);
          blendInto(P, Nn, Cc, W0, W1, R, v, c, k, w, L.a, L.b, L.c, L.wa, L.wb, L.wc, cs.pos, cs.nor, cs.col, cs.w0, cs.w1, cs.road);
        }
      }
    }
    // skirts: copy the perimeter, dropped
    const drop = g.cell === 2 ? SKIRT2 : SKIRTF, s0 = o + g.nv;
    for (let q = 0; q < g.ns; q++) {
      const src = o + g.per[q * 2 + 1] * n1 + g.per[q * 2], dst = s0 + q;
      P[dst * 3] = P[src * 3]; P[dst * 3 + 1] = P[src * 3 + 1] - drop; P[dst * 3 + 2] = P[src * 3 + 2];
      Nn.copyWithin(dst * 3, src * 3, src * 3 + 3); Cc.copyWithin(dst * 3, src * 3, src * 3 + 3);
      W0.copyWithin(dst * 4, src * 4, src * 4 + 4); W1.copyWithin(dst * 4, src * 4, src * 4 + 4); R.copyWithin(dst * 4, src * 4, src * 4 + 4);
    }
    for (const a of Object.values(this.attr)) {
      a.addUpdateRange(o * a.itemSize, g.vCount * a.itemSize);
      a.needsUpdate = true;
    }
  }

  /** Render height inside grid g (triangle interpolation of its composed vertices). */
  _gridHeight(g, x, z) {
    const n = g.n, n1 = n + 1, P = this.pos, o = g.vOff;
    const lx = (x + 1024) / g.cell - g.i0, lz = (z + 1024) / g.cell - g.j0;
    const i = Math.min(n - 1, Math.max(0, lx | 0)), j = Math.min(n - 1, Math.max(0, lz | 0)), u = lx - i, v = lz - j;
    const k00 = o + j * n1 + i, y00 = P[k00 * 3 + 1], y11 = P[(k00 + n1 + 1) * 3 + 1];
    if (u >= v) { const y10 = P[(k00 + 1) * 3 + 1]; return y00 + (y10 - y00) * u + (y11 - y10) * v; }
    const y01 = P[(k00 + n1) * 3 + 1];
    return y00 + (y11 - y01) * u + (y01 - y00) * v;
  }
}

function blendInto(P, N, Cc, W0, W1, R, v, c, k, w, ta, tb, tc, wa, wb, wc, sP, sN, sC, sW0, sW1, sR) {
  const iw = 1 - w;
  const t3 = (arr, q) => arr[ta * 3 + q] * wa + arr[tb * 3 + q] * wb + arr[tc * 3 + q] * wc;
  const t4 = (arr, q) => arr[ta * 4 + q] * wa + arr[tb * 4 + q] * wb + arr[tc * 4 + q] * wc;
  P[v * 3 + 1] = c.y[k] * iw + t3(sP, 1) * w;
  let nx = c.nrm[k * 3] * iw + t3(sN, 0) * w, ny = c.nrm[k * 3 + 1] * iw + t3(sN, 1) * w, nz = c.nrm[k * 3 + 2] * iw + t3(sN, 2) * w;
  const inv = 1 / Math.hypot(nx, ny, nz);
  N[v * 3] = nx * inv; N[v * 3 + 1] = ny * inv; N[v * 3 + 2] = nz * inv;
  for (let q = 0; q < 3; q++) Cc[v * 3 + q] = c.col[k * 3 + q] * iw + t3(sC, q) * w;
  for (let q = 0; q < 4; q++) {
    W0[v * 4 + q] = Math.round(c.w[k * 8 + q] * iw + t4(sW0, q) * w);
    W1[v * 4 + q] = Math.round(c.w[k * 8 + 4 + q] * iw + t4(sW1, q) * w);
    R[v * 4 + q] = c.road[k * 4 + q] * iw + t4(sR, q) * w;
  }
}

function copyVert(a, ka, b, kb) {
  b.y[kb] = a.y[ka];
  for (let q = 0; q < 3; q++) { b.nrm[kb * 3 + q] = a.nrm[ka * 3 + q]; b.col[kb * 3 + q] = a.col[ka * 3 + q]; }
  for (let q = 0; q < 8; q++) b.w[kb * 8 + q] = a.w[ka * 8 + q];
  for (let q = 0; q < 4; q++) b.road[kb * 4 + q] = a.road[ka * 4 + q];
}

const inRect = (r, x, z) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3];
const clampI = (v, hi) => (v < 0 ? 0 : v > hi ? hi : v);
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
