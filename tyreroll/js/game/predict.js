// The projected path: while you are lining up a throw, a band of light on the ground shows roughly where this tyre,
// held this way, is going to go. It is found by really rolling a copy of the tyre down the bare hill (no fences, no
// junk, no animals: whatever it meets on the way is yours to find out), a few milliseconds of work per frame, so the
// band grows out from your feet and is redrawn whenever the aim, the grip, the loft or the spin changes.
//
//   const path = new PathPredictor(scene, terrain);
//   path.request(spec, params, site)     params as for TyreBody.applyThrow (power included; goal: the spot aimed at, steered for
//                                        as the real throw is); restarts only on a change
//   path.update(dt)                      each frame while aiming
//   path.hide()
//   path.points                          [{ x, y, z, s, air }] so far (s = metres along it), path.done when it is complete
import * as THREE from '../../vendor/three.module.min.js';
import { TyreBody } from '../physics/tyreBody.js';
import { loadTexture } from '../render/assets.js';
import { patching } from '../render/shaderPatch.js';

const MAX_PTS = 200;        // points along the band
const STEP_M = 2.2;         // metres between them
const MAX_SIM = 28;         // seconds of rolling looked ahead
const MAX_LEN = 430;        // metres of path
const BUDGET_MS = 5;        // work per frame
const COLS = 3;             // vertices across the band (edge, middle, edge)

const NOTHING = { queryColliders: () => 0 };   // (the bare hill: nothing to hit; a spot aimed at is still steered for, as the real throw does)
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class PathPredictor {
  constructor(scene, terrain) {
    this.scene = scene; this.terrain = terrain;
    this.points = []; this.done = true; this.key = ''; this.job = null; this.time = 0; this.asked = 0; this.dirty = false;
    const g = this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX_PTS * COLS * 3);
    this.col = new Float32Array(MAX_PTS * COLS * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.uv = new Float32Array(MAX_PTS * COLS * 2);         // across 0..1, and one chevron per band width along
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < MAX_PTS - 1; i++) for (let c = 0; c < COLS - 1; c++) {
      const a = i * COLS + c, b = a + COLS;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    const mat = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.band = new THREE.Mesh(g, mat());
    // the painted chevrons (assets decal_predict_chevron) marching down the band, away from you; the band's own glow
    // stays under them. Off till the picture is in. (The band's own copy of the picture, so its scroll is its own.)
    this.chev = null;
    loadTexture('decal_predict_chevron', 'albedo').then((tex) => {
      if (!tex || tex.userData.fallback || this.gone) return;
      const c = this.chev = tex.clone(); c.userData = {};
      c.wrapS = THREE.ClampToEdgeWrapping; c.wrapT = THREE.RepeatWrapping; c.needsUpdate = true;
      const m = this.band.material;
      m.map = c;
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = patching(sh.fragmentShader, 'aim path chevrons').put('#include <map_fragment>', `
          vec4 tyCh = texture2D( map, vMapUv );
          diffuseColor.rgb = mix( diffuseColor.rgb, tyCh.rgb * 1.15, tyCh.a * 0.85 );
          diffuseColor.a *= 0.5 + 0.5 * tyCh.a;`).src;
      };
      m.customProgramCacheKey = () => 'tyAimChevrons';
      m.needsUpdate = true;
    }).catch((e) => console.error(e));
    this.band.frustumCulled = false; this.band.renderOrder = 2; this.band.name = 'aimPath';
    // the arrowhead at the far end
    const hg = this.headGeo = new THREE.BufferGeometry();
    this.hpos = new Float32Array(7 * 3);
    hg.setAttribute('position', new THREE.BufferAttribute(this.hpos, 3).setUsage(THREE.DynamicDrawUsage));
    hg.setAttribute('color', new THREE.BufferAttribute(new Float32Array([1, 0.86, 0.3, 0.95, 1, 0.8, 0.2, 0.8, 1, 0.8, 0.2, 0.8, 1, 0.8, 0.2, 0.55, 1, 0.8, 0.2, 0.55, 1, 0.8, 0.2, 0.3, 1, 0.8, 0.2, 0.3]), 4));
    hg.setIndex([0, 1, 2, 3, 5, 4, 4, 5, 6]);
    this.head = new THREE.Mesh(hg, mat());
    this.head.frustumCulled = false; this.head.renderOrder = 2; this.head.name = 'aimPathHead';
    // a marker standing over the far end, so that where it finishes can be seen from the top however far off it is
    const pm = new THREE.MeshBasicMaterial({ color: 0xffd23c, transparent: true, opacity: 0.95, fog: false, depthTest: false });
    this.pin = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.2, 4).rotateX(Math.PI).translate(0, 1.6, 0), pm);
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1, 0.07).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffd23c, transparent: true, opacity: 0.55, fog: false, depthTest: false }));
    cone.renderOrder = stem.renderOrder = 3;
    this.pin.add(cone, stem);
    this.pin.name = 'aimPathPin';
    this.band.visible = this.head.visible = this.pin.visible = false;
    scene.add(this.band, this.head, this.pin);
  }

  /** Line up a new prediction (nothing happens if it is the one already shown). */
  request(spec, params, site) {
    if (!spec || !params || !site) return;
    const r = (v, k = 100) => Math.round((v || 0) * k);
    const key = [spec.tyreId, spec.rimId, r(spec.mass, 10), r(spec.outerRadius, 1000), r(site.position.x, 10), r(site.position.y, 100), r(site.position.z, 10), r(site.heading, 1000),
      r(params.power), r(params.aimYaw, 500), r(params.loft, 200), r(params.tilt, 200), r(params.yawOffset, 200), r(params.spin), params.style || '', params.goal ? `${r(params.goal.x, 10)},${r(params.goal.z, 10)}` : ''].join('|');
    this.band.visible = this.head.visible = this.pin.visible = true;
    if (key === this.key) return;
    this.key = key;
    let body = null;
    try {
      body = new TyreBody(spec);
      body.applyThrow({ ...params, held: null, position: site.position, heading: site.heading, terrain: this.terrain });
      body.goal = params.goal && Number.isFinite(params.goal.x) && Number.isFinite(params.goal.z) ? { x: params.goal.x, z: params.goal.z } : null;
    } catch (e) { console.error(e); body = null; }
    this.points = []; this.done = !body; this.dirty = true; this.asked = this.time;
    this.job = body ? { body, t: 0, len: 0, stopped: false } : null;
    if (body) {
      body.onEvent = (type) => { if (type === 'stopped') this.job && (this.job.stopped = true); };
      this._push(body, 0);
      this._work(2);              // (the first few metres at once, so there is always something to see)
    }
  }

  _push(b, len) {
    const p = b.position, T = this.terrain;
    const g = T.heightAt(p.x, p.z);
    this.points.push({ x: p.x, y: g, z: p.z, s: len, air: p.y - (b.R || 0.4) - g > 0.6 });
    this.dirty = true;
  }

  // roll the copy on for up to `ms` of this frame
  _work(ms) {
    const J = this.job;
    if (!J) return;
    const b = J.body, T = this.terrain, t0 = now();
    let n = 0;
    while (true) {
      const last = this.points[this.points.length - 1];
      b.step(1 / 60, T, NOTHING);
      J.t += 1 / 60;
      const p = b.position;
      if (![p.x, p.y, p.z].every(Number.isFinite)) { J.stopped = true; }
      else {
        const d = Math.hypot(p.x - last.x, p.z - last.z);
        if (d >= STEP_M) { J.len += d; this._push(b, J.len); }
      }
      if (J.stopped || J.t >= MAX_SIM || J.len >= MAX_LEN || this.points.length >= MAX_PTS || b.submerged > 0.3) {
        // (the last bit, where it trickled to a stop)
        if (Number.isFinite(p.x) && Math.hypot(p.x - last.x, p.z - last.z) > 0.5 && this.points.length < MAX_PTS) { J.len += Math.hypot(p.x - last.x, p.z - last.z); this._push(b, J.len); }
        this.job = null; this.done = true; this.dirty = true;
        return;
      }
      if ((++n & 3) === 0 && now() - t0 >= ms) return;
    }
  }

  update(dt, camera = null) {
    this.time += dt;
    if (!this.band.visible) return;
    // While the aim is still being dragged round (a new path asked for every frame) each one gets only a couple of
    // milliseconds: the first stretch of the band follows the finger and the frame rate holds. Once the aim has been
    // still for a moment it gets a quarter of the frame, so that it still reaches the bottom on a slow phone.
    if (this.job) this._work(this.time - this.asked < 0.12 ? 2.5 : Math.max(BUDGET_MS, Math.min(14, dt * 250)));
    if (this.dirty) this._build();
    this._flow();
    if (this.chev) this.chev.offset.y = -((this.time * 1.4) % 1);          // (the chevrons march away from you)
    // the marker over the end: the same size on screen wherever it is, bobbing a little
    const e = this.points[this.points.length - 1];
    this.pin.visible = !!e && this.points.length > 3;
    if (e && camera) {
      const d = Math.hypot(camera.position.x - e.x, camera.position.y - e.y, camera.position.z - e.z);
      const k = Math.max(1, d * 0.028);
      this.pin.position.set(e.x, e.y + 0.3, e.z);
      this.pin.scale.set(k, k * (1 + 0.08 * Math.sin(this.time * 3.2)), k);
      this.pin.rotation.y = this.time * 1.4;
    }
  }

  hide() { this.band.visible = this.head.visible = this.pin.visible = false; }

  // half the width of the band, s metres along it: narrow at your feet, wide (it is only roughly right) far away
  _half(s) { return 0.55 + Math.min(6.5, s * 0.021); }

  _ground(x, z, s) {
    const T = this.terrain;
    let h = T.heightAt(x, z);
    if (T.renderHeightAt) { const r = T.renderHeightAt(x, z); if (Number.isFinite(r) && r > h) h = r; }
    return h + 0.14 + s * 0.0022;
  }

  _build() {
    this.dirty = false;
    const P = this.points, n = P.length, pos = this.pos;
    if (n < 2) { this.geo.setDrawRange(0, 0); this.head.visible = false; return; }
    let dx = 0, dz = -1, along = 0;
    const uv = this.uv;
    for (let i = 0; i < n; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      if (l > 1e-4) { dx = (b.x - a.x) / l; dz = (b.z - a.z) / l; }
      const p = P[i], w = this._half(p.s);
      if (i > 0) along += (p.s - P[i - 1].s) / (2.6 * w);
      for (let c = 0; c < COLS; c++) {
        const u = (c - 1) * w, x = p.x - dz * u, z = p.z + dx * u, o = (i * COLS + c) * 3;
        pos[o] = x; pos[o + 1] = this._ground(x, z, p.s); pos[o + 2] = z;
        uv[(i * COLS + c) * 2] = c / (COLS - 1); uv[(i * COLS + c) * 2 + 1] = along;
      }
      p.dx = dx; p.dz = dz;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.uv.needsUpdate = true;
    this.geo.setDrawRange(0, (n - 1) * (COLS - 1) * 6);
    // the head: a broad arrow at the end, on the ground, pointing the way the tyre was going
    const e = P[n - 1], w = this._half(e.s), L = 2.2 + w * 2.4, hp = this.hpos;
    const at = (k, al, ac) => { const x = e.x + e.dx * al - e.dz * ac, z = e.z + e.dz * al + e.dx * ac; hp[k * 3] = x; hp[k * 3 + 1] = this._ground(x, z, e.s) + 0.03; hp[k * 3 + 2] = z; };
    at(0, L, 0); at(1, 0, w * 2.5); at(2, 0, -w * 2.5);                  // the point
    at(3, 0, w); at(4, 0, -w); at(5, -0.01, w); at(6, -0.01, -w);        // (joined to the band)
    this.headGeo.attributes.position.needsUpdate = true;
    this.head.visible = this.band.visible;
  }

  // light running down the band, away from you, so that it reads as a direction
  _flow() {
    const P = this.points, n = P.length, col = this.col;
    if (n < 2) return;
    const t = this.time;
    for (let i = 0; i < n; i++) {
      const p = P[i];
      const far = Math.min(1, p.s / 320);
      let a = (0.92 - 0.34 * far) * (0.66 + 0.34 * Math.sin(p.s * (0.42 - 0.3 * far) - t * 5.5));
      if (p.air) a *= 0.55;                                               // (in the air over this stretch)
      if (p.s < 3) a *= p.s / 3;
      for (let c = 0; c < COLS; c++) {
        const o = (i * COLS + c) * 4, mid = c === 1;
        col[o] = 1; col[o + 1] = mid ? 0.86 : 0.74; col[o + 2] = mid ? 0.3 : 0.16; col[o + 3] = mid ? a : a * 0.42;
      }
    }
    this.geo.attributes.color.needsUpdate = true;
  }

  dispose() {
    this.gone = true;
    if (this.chev) this.chev.dispose();
    this.scene.remove(this.band, this.head, this.pin);
    this.geo.dispose(); this.headGeo.dispose(); this.band.material.dispose(); this.head.material.dispose();
  }
}
