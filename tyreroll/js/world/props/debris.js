// Bits that fly off things when they are hit: planks, glass, pumpkin, apples, feathers, chops. One pooled InstancedMesh;
// each piece is thrown, tumbles and bounces on the ground. A piece has a shape that says what it was (research doc M4):
// a chunk, a plank, a sheet of iron or panel, a shard of glass (which glints), a round bit (fruit), a tuft (feathers,
// hay). All the shapes are in the one mesh and each instance shows only its own (the others' corners are folded to a
// point in the vertex shader), so it stays one draw. A piece that comes to rest on the ground stays
// there for the rest of the run (things stay wrecked) and is not worked on again; one still in the air when its time is
// up shrinks away. clear() (a new throw) takes them all away; past MAX_DEBRIS the oldest make way for new ones.
//
//   debris.spawn(n, x, y, z, vx, vy, vz, spread, colors, size, life, kind)   colors: a hex colour or an array to pick from
//     kind: 'chunk' | 'plank' | 'sheet' | 'shard' | 'round' | 'tuft', an array to pick from, or left out: guessed from
//     each piece's colour (glass blue: shard, wood brown: plank, grey metal: sheet, anything else: chunk)
//   debris.update(dt)   debris.clear()   debris.mesh   debris.live (pieces moving)   debris.resting (pieces lying still)
import { addRim } from '../../render/stylizedShader.js';
import { THREE, GeoBuilder } from './util.js';
import { patching } from '../../render/shaderPatch.js';

export const MAX_DEBRIS = 480;
const MAX = MAX_DEBRIS, G = 9.81, REST_SPEED2 = 0.04;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _ax = new THREE.Vector3();
const _c = new THREE.Color(), _hsl = {};

// geo: which shape in the mesh; dims: (x, y, z) proportions; hh: half its height lying flat, in sizes; shine: glint
export const KINDS = {
  chunk: { id: 0, geo: 0, dims: null, hh: 0.5, shine: 0.05 },
  plank: { id: 1, geo: 0, dims: [2.4, 0.22, 0.6], hh: 0.11, shine: 0 },
  sheet: { id: 2, geo: 1, dims: [1.8, 1, 1.3], hh: 0.05, shine: 0.55 },
  shard: { id: 3, geo: 2, dims: [1.3, 1, 1.3], hh: 0.04, shine: 1 },
  round: { id: 4, geo: 3, dims: [1, 1, 1], hh: 0.5, shine: 0.3 },
  tuft: { id: 5, geo: 4, dims: [1.2, 1, 0.6], hh: 0.02, shine: 0 },
};
const BY_ID = Object.values(KINDS);

/** What a bit of this colour most likely is, when nobody said. */
export function kindOfColour(hex) {
  _c.setHex(hex).getHSL(_hsl, THREE.SRGBColorSpace);
  const { h, s, l } = _hsl;
  if (h > 0.43 && h < 0.62 && l > 0.6 && s > 0.2 && s < 0.7) return KINDS.shard; // pale blue-green: glass (grey iron with a hint of blue is not)
  if (h > 0.03 && h < 0.13 && s > 0.15 && s < 0.6 && l > 0.15 && l < 0.55) return KINDS.plank;   // brown: wood
  if (s < 0.12 && l > 0.45 && l < 0.82) return KINDS.sheet;                       // grey: iron, steel
  return KINDS.chunk;
}

/** The shapes, each in about a unit box, in one geometry with a shape number on every corner. */
function shapesGeometry() {
  const parts = [];
  parts.push(new THREE.BoxGeometry(1, 1, 1));
  // a sheet of corrugated iron (or a panel): ridges across a thin square
  const sheet = new THREE.PlaneGeometry(1, 1, 8, 1).rotateX(-Math.PI / 2);
  const sp = sheet.attributes.position;
  for (let i = 0; i < sp.count; i++) sp.setY(i, 0.04 * Math.sin(sp.getX(i) * Math.PI * 8));
  parts.push(sheet);
  // a shard: an uneven flat triangle with a little thickness
  const tri = new THREE.Shape([new THREE.Vector2(-0.5, -0.4), new THREE.Vector2(0.45, -0.25), new THREE.Vector2(-0.1, 0.5)]);
  parts.push(new THREE.ExtrudeGeometry(tri, { depth: 0.06, bevelEnabled: false }).translate(0, 0, -0.03).rotateX(-Math.PI / 2));
  parts.push(new THREE.IcosahedronGeometry(0.5, 0));
  // a tuft: a flat diamond
  const tuft = new THREE.BufferGeometry();
  tuft.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0, 0.02, 0.5, 0.5, 0, 0, -0.5, 0, 0, 0.5, 0, 0, 0, 0.02, -0.5], 3));
  parts.push(tuft);
  const b = new GeoBuilder();
  const counts = [];
  for (const g of parts) { const before = b.pos.length / 3; b.add(g, null, 0xffffff); counts.push(b.pos.length / 3 - before); g.dispose(); }
  const geo = b.build();
  const shape = new Float32Array(geo.attributes.position.count);
  let o = 0;
  for (let k = 0; k < counts.length; k++) { shape.fill(k, o, o + counts[k]); o += counts[k]; }
  geo.setAttribute('aShape', new THREE.BufferAttribute(shape, 1));
  return geo;
}

function debrisMaterial() {
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, specular: 0xffffff, shininess: 70 });
  addRim(m, 0.45);                       // (the stylised light's rim: debris catches the eye)
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = patching(sh.vertexShader, 'debris vertex')
      .after('#include <common>', 'attribute float aShape;\nattribute vec2 iShape;\nvarying float vShine;')
      .after('#include <begin_vertex>', 'if ( abs( aShape - iShape.x ) > 0.5 ) transformed = vec3( 0.0 );\nvShine = iShape.y;')
      .src;
    sh.fragmentShader = patching(sh.fragmentShader, 'debris fragment')
      .after('#include <common>', 'varying float vShine;')
      .after('#include <specularmap_fragment>', 'specularStrength *= vShine;')
      .src;
  };
  m.customProgramCacheKey = () => 'tyDebris';
  return m;
}

export class Debris {
  constructor(props) {
    this.terrain = props.terrain;
    this.p = new Float32Array(MAX * 3); this.v = new Float32Array(MAX * 3); this.ax = new Float32Array(MAX * 3);
    this.ang = new Float32Array(MAX); this.rate = new Float32Array(MAX);
    this.life = new Float32Array(MAX); this.size = new Float32Array(MAX * 3);
    this.rest = new Uint8Array(MAX); this.hh = new Float32Array(MAX); this.kind = new Uint8Array(MAX);
    this.next = 0; this.live = 0; this.resting = 0;
    const g = shapesGeometry();
    this.shape = new Float32Array(MAX * 2);
    this.shapeAttr = new THREE.InstancedBufferAttribute(this.shape, 2);
    g.setAttribute('iShape', this.shapeAttr);
    this.mesh = new THREE.InstancedMesh(g, debrisMaterial(), MAX);
    this.mesh.name = 'debris';
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) { this.mesh.setMatrixAt(i, _m); this.mesh.setColorAt(i, _c.setHex(0xffffff)); }
    this.mesh.visible = false;
  }

  spawn(n, x, y, z, vx = 0, vy = 0, vz = 0, spread = 3, colors = 0x8a7356, size = 0.15, life = 3, kind = null) {
    const list = Array.isArray(colors) ? colors : null, kinds = Array.isArray(kind) ? kind : null;
    for (let k = 0; k < n; k++) {
      const i = this.next; this.next = (this.next + 1) % MAX;
      const j = i * 3;
      if (this.rest[i]) { this.rest[i] = 0; this.resting--; }       // (the oldest piece on the ground makes way)
      if (!(this.life[i] > 0)) this.live++;
      this.p[j] = x + (Math.random() - 0.5) * size * 3; this.p[j + 1] = y + Math.random() * size * 3; this.p[j + 2] = z + (Math.random() - 0.5) * size * 3;
      this.v[j] = vx + (Math.random() - 0.5) * spread; this.v[j + 1] = vy + Math.random() * spread * 0.9; this.v[j + 2] = vz + (Math.random() - 0.5) * spread;
      _ax.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      this.ax[j] = _ax.x; this.ax[j + 1] = _ax.y; this.ax[j + 2] = _ax.z;
      this.ang[i] = Math.random() * 6; this.rate[i] = (Math.random() - 0.5) * 24;
      this.life[i] = life * (0.7 + Math.random() * 0.6);
      const hex = list ? list[(Math.random() * list.length) | 0] : colors;
      const kn = kinds ? kinds[(Math.random() * kinds.length) | 0] : kind;
      const K = (kn && KINDS[kn]) || kindOfColour(hex);
      const s = size * (0.6 + Math.random() * 0.8), D = K.dims;
      if (D) { const v = 0.8 + Math.random() * 0.4; this.size[j] = s * D[0] * v; this.size[j + 1] = s * D[1]; this.size[j + 2] = s * D[2] / v; }
      else { this.size[j] = s * (0.5 + Math.random()); this.size[j + 1] = s * (0.3 + Math.random() * 0.7); this.size[j + 2] = s * (0.5 + Math.random()); }
      this.hh[i] = D ? K.hh * s : this.size[j + 1] * 0.5;
      this.kind[i] = K.id;
      this.shape[i * 2] = K.geo; this.shape[i * 2 + 1] = K.shine;
      this.mesh.setColorAt(i, _c.setHex(hex).multiplyScalar(0.85 + Math.random() * 0.3));
    }
    if (n > 0) { this.mesh.visible = true; this.shapeAttr.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
  }

  update(dt) {
    if (!this.live) return;
    const T = this.terrain;
    let live = 0;
    for (let i = 0; i < MAX; i++) {
      if (!(this.life[i] > 0)) continue;
      const j = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { _m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, _m); continue; }
      live++;
      this.v[j + 1] -= G * dt;
      this.p[j] += this.v[j] * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += this.v[j + 2] * dt;
      const gy = T.heightAt(this.p[j], this.p[j + 2]) + this.hh[i];
      if (this.p[j + 1] < gy) {
        this.p[j + 1] = gy;
        this.v[j + 1] = this.v[j + 1] < -1.2 ? -this.v[j + 1] * 0.3 : 0;
        const f = Math.exp(-7 * dt);
        this.v[j] *= f; this.v[j + 2] *= f; this.rate[i] *= f;
        // (a flat thing lands flat: it turns only about the upright from here, not into the ground)
        if (this.kind[i] !== 0 && this.kind[i] !== 4 && this.ax[j + 1] !== 1) { this.ax[j] = 0; this.ax[j + 1] = 1; this.ax[j + 2] = 0; }
      }
      this.ang[i] += this.rate[i] * dt;
      // on the ground and (nearly) still: it stays where it lies, at the size it is now, from now on. (A bit that has
      // already shrunk past half, or is still sliding when its time runs out, shrinks away as before.)
      const k = Math.min(1, this.life[i] / 0.4);
      if (k >= 0.5 && this.p[j + 1] <= gy && this.v[j] * this.v[j] + this.v[j + 1] * this.v[j + 1] + this.v[j + 2] * this.v[j + 2] < REST_SPEED2) {
        live--; this.life[i] = 0; this.rest[i] = 1; this.resting++;
        _q.setFromAxisAngle(_ax.set(this.ax[j], this.ax[j + 1], this.ax[j + 2]), this.ang[i]);
        _m.compose(_p.set(this.p[j], this.p[j + 1], this.p[j + 2]), _q, _s.set(this.size[j] * k, this.size[j + 1] * k, this.size[j + 2] * k));
        this.mesh.setMatrixAt(i, _m);
        continue;
      }
      _q.setFromAxisAngle(_ax.set(this.ax[j], this.ax[j + 1], this.ax[j + 2]), this.ang[i]);
      _m.compose(_p.set(this.p[j], this.p[j + 1], this.p[j + 2]), _q, _s.set(this.size[j] * k, this.size[j + 1] * k, this.size[j + 2] * k));
      this.mesh.setMatrixAt(i, _m);
    }
    this.live = live;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!live && !this.resting) this.mesh.visible = false;
  }

  clear() {
    if (!this.live && !this.resting) return;
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) { this.life[i] = 0; this.rest[i] = 0; this.mesh.setMatrixAt(i, _m); }
    this.live = 0; this.resting = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = false;
  }
}
