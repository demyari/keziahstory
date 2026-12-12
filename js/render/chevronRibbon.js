// The aim ribbon (Clean-Slate M3): where the tyre is going, as a row of solid 3D chevrons standing 12 cm off the
// ground, marching away from you, fading with distance, and pulsing amber while a spot is locked on. It draws what
// game/predict.js has worked out (PathPredictor.points) and changes nothing there: the prediction, its rolling copy
// of the tyre and its end marker stay as they were; only its flat painted band is no longer drawn.
//
//   const r = new ChevronRibbon(scene)
//   r.update(dt, points, { lock, visible, radius })   each frame (points: [{ x, y, z, s, air }], PathPredictor.points;
//                                             radius: the tyre's, so the chevrons ride on a ramp deck under it)
//   r.dispose()
//
// One InstancedMesh, one draw call. No allocation per frame (CLAUDE.md rule 10). The ground height is the
// terrain's own (heightAt / renderHeightAt), so the chevrons sit on the drawn ground.
import * as THREE from '../../vendor/three.module.min.js';
import { patching } from './shaderPatch.js';

export const RIBBON = Object.freeze({
  lift: 0.12,            // metres above the ground
  max: 160,              // chevrons at most
  march: 1.6,            // how fast they move down the path, in spacings a second
  fadeFrom: 40,          // metres: fully bright this far, then fading
  fadeTo: 360,           // ... to this
  warm: 0xffe6a0,        // the ribbon's own colour
  amber: 0xffb000,       // locked on a spot
  pulseHz: 2.2,
});

/** Chevron width (half, m) s metres down the path: narrow at your feet, wider far off, as the band was. */
export function chevronHalf(s) { return 0.7 + Math.min(4, s * 0.016); }
/** Spacing (m) between chevrons s metres down the path. */
export function chevronGap(s) { return 1.3 + chevronHalf(s) * 1.1; }
/** Brightness 0..1 s metres down: full near, fading out far, and in from nothing at your feet. */
export function chevronFade(s, air = false) {
  const far = 1 - Math.min(1, Math.max(0, (s - RIBBON.fadeFrom) / (RIBBON.fadeTo - RIBBON.fadeFrom)));
  const near = Math.min(1, s / 2.5);
  return near * (0.25 + 0.75 * far) * (air ? 0.5 : 1);
}

/** One chevron: a V pointing +Z, 1 m across, 0.5 m deep, 4 cm thick, with bevelled edges (a solid thing, not a decal). */
export function chevronGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.5, -0.25); s.lineTo(0, 0.25); s.lineTo(0.5, -0.25); s.lineTo(0.32, -0.25); s.lineTo(0, 0.07); s.lineTo(-0.32, -0.25); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.012, bevelSegments: 1 });
  g.rotateX(Math.PI / 2);                         // (lying flat: the shape's +y, its point, now along +z)
  g.computeVertexNormals();
  return g;
}

export class ChevronRibbon {
  constructor(scene, terrain) {
    this.scene = scene; this.terrain = terrain;
    this.time = 0; this.phase = 0; this.shown = 0;
    const geo = this.geo = chevronGeometry();
    this.fade = new Float32Array(RIBBON.max);
    this.fadeAttr = new THREE.InstancedBufferAttribute(this.fade, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFade', this.fadeAttr);
    const m = this.material = new THREE.MeshBasicMaterial({ color: RIBBON.warm, transparent: true, depthWrite: false, fog: false });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = patching(sh.vertexShader, 'chevron ribbon vertex')
        .after('#include <common>', 'attribute float aFade;\nvarying float vFade;')
        .after('#include <begin_vertex>', 'vFade = aFade;').src;
      sh.fragmentShader = patching(sh.fragmentShader, 'chevron ribbon fragment')
        .after('#include <common>', 'varying float vFade;')
        .after('#include <color_fragment>', 'diffuseColor.a *= vFade;').src;
    };
    m.customProgramCacheKey = () => 'tyChevronRibbon';
    const mesh = this.mesh = new THREE.InstancedMesh(geo, m, RIBBON.max);
    mesh.count = 0; mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.name = 'aimChevrons';
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._m = new THREE.Matrix4(); this._p = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._warm = new THREE.Color(RIBBON.warm); this._amber = new THREE.Color(RIBBON.amber);
    scene.add(mesh);
  }

  _ground(x, z) {
    const T = this.terrain;
    let h = T.heightAt(x, z);
    if (T.renderHeightAt) { const r = T.renderHeightAt(x, z); if (Number.isFinite(r) && r > h) h = r; }
    return h + RIBBON.lift;
  }

  /** Lay the chevrons along points (PathPredictor.points). lock: a spot is locked on (amber pulse). */
  update(dt, points, o = {}) {
    this.time += dt;
    const show = !!o.visible && points && points.length > 1;
    this.mesh.visible = show;
    if (!show) { this.mesh.count = 0; return; }
    this.phase = (this.phase + dt * RIBBON.march) % 1;
    // colour: warm, or amber beating while locked on
    const c = this.material.color;
    if (o.lock) {
      const k = 0.5 + 0.5 * Math.sin(this.time * Math.PI * 2 * RIBBON.pulseHz);
      c.copy(this._amber).multiplyScalar(0.8 + 0.5 * k);
    } else c.copy(this._warm);
    const P = points, n = P.length, end = P[n - 1].s;
    const R = o.radius > 0 ? o.radius : 0;
    let i = 0, k = 0;
    // the first chevron is phase of a gap out from the start: as phase grows the row moves away from you, and a new one
    // comes in at your feet (faded in from nothing, chevronFade) as it wraps
    let s = chevronGap(0) * this.phase;
    while (s < end && k < RIBBON.max) {
      while (i < n - 2 && P[i + 1].s < s) i++;
      const a = P[i], b = P[i + 1], L = b.s - a.s || 1, t = Math.min(1, Math.max(0, (s - a.s) / L));
      const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      const half = chevronHalf(s);
      this._q.setFromAxisAngle(this._up, Math.atan2(b.x - a.x, b.z - a.z));
      // (on the ground, or on what the tyre rolls over that the terrain does not know: the launch ramp's deck)
      let y = this._ground(x, z);
      if (R > 0 && !a.air && Number.isFinite(a.y) && Number.isFinite(b.y)) y = Math.max(y, a.y + (b.y - a.y) * t - R + RIBBON.lift);
      this._m.compose(this._p.set(x, y, z), this._q, this._s.set(half * 2, 1, half * 1.4));
      this.mesh.setMatrixAt(k, this._m);
      this.fade[k] = chevronFade(s, a.air && b.air) * (o.lock ? 1 : 0.9);
      k++;
      s += chevronGap(s);
    }
    this.mesh.count = k;
    this.shown = k;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.fadeAttr.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.geo.dispose(); this.material.dispose();
  }
}
