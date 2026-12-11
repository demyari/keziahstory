// The shell's own things in the 3D world (Clean-Slate M1):
//   Workbench   a Kiwi farm tyre shed in its own studio in the sky (STUDIO): timber floor, corrugated iron walls with a
//               sunlit window, a timber-framed half-wall, a pitched roof on rafters, a bench under a shadow board of
//               spanners, spare tyres, a red compressor, and the timber-and-steel axle stand the wheel is mounted on.
//   SpotPins    a chunky signpost at every launch spot, seen from the ridge overlook; sized to stay readable from
//               high up, coloured by the best medal won there.
// Everything is bevelled (render/shapes.js); nothing allocates per frame.
import * as THREE from '../../vendor/three.module.min.js';
import { roundedBox, corrugated, cyl, ball } from './shapes.js';

const mat = (c, o = {}) => { const m = new THREE.MeshLambertMaterial({ color: c, ...o }); m.userData.shared = true; return m; };
const M = {
  timber: mat(0x9a6b3f), timberDark: mat(0x6e4a2a), floor: mat(0xb08658),
  iron: mat(0xa9b1b6, { side: THREE.DoubleSide }), rust: mat(0x8c5a3c, { side: THREE.DoubleSide }),
  steel: mat(0x59616a), red: mat(0xb8382c), green: mat(0x3c7a3a), yellow: mat(0xe8a317), cream: mat(0xf2e6c8),
  grass: mat(0x6f9a46), gravel: mat(0x9c8f7a),
  board: mat(0xc9a46a), ink: mat(0x2a2118), rubber: mat(0x26262a), hose: mat(0x1f3f8a),
  bulb: new THREE.MeshBasicMaterial({ color: 0xffe2a0 }),
  pane: new THREE.MeshBasicMaterial({ color: 0xfff0c4 }),                       // the day through the window
  sun: new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.28, depthWrite: false }),
};
for (const k of ['bulb', 'pane', 'sun']) M[k].userData.shared = true;
// (the spare tyres and the coiled hose: built once, shared by every Workbench)
const TYRE_GEO = new THREE.TorusGeometry(0.33, 0.13, 8, 20);
const HOSE_GEO = new THREE.TorusGeometry(0.15, 0.016, 5, 20);
TYRE_GEO.userData.shared = true; HOSE_GEO.userData.shared = true;

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3(), _right = new THREE.Vector3(), _upv = new THREE.Vector3();

/**
 * Where the Shed is: a studio of its own high in the sky (playtest 2026-12-10: built beside the pad, on the Toll Road the
 * camera swung into the road cutting and filled the screen with a wall). Far above every hill (the highest, Ghandruk's,
 * is well under it: tests/shedStudio.test.mjs) and among the clouds.
 */
export const STUDIO = Object.freeze({ x: 0, y: 600, z: 0 });
const STUDIO_NEAR = 0.08;       // the camera's near plane in the studio (the wheel can come close to it)

/**
 * Hide everything in the scene that is showing, but what `keep` holds and the lights (the world below the studio:
 * terrain, props, the tyre on the pad, the ghost...). Returns what it hid, for studioShow.
 */
export function studioHide(scene, keep = []) {
  const hidden = [];
  for (const o of scene.children) {
    if (!o.visible || keep.includes(o) || o.isLight || (o.parent === scene && o === keep)) continue;
    if (scene.children.some((l) => l.isLight && l.target === o)) continue;      // (a light's target)
    o.visible = false;
    hidden.push(o);
  }
  return hidden;
}
/** Show again what studioHide hid. */
export function studioShow(hidden) { for (const o of hidden) o.visible = true; hidden.length = 0; }

function put(g, geo, m, x, y, z, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
  o.castShadow = true; o.receiveShadow = true;
  g.add(o);
  return o;
}

export class Workbench {
  constructor() {
    const g = this.mesh = new THREE.Group();
    g.name = 'workbench';
    // (Release Phase 3) an enclosed Kiwi farm tyre shed, open to the camera at the front (+Z local): timber floor,
    // a corrugated back wall and a left gable wall with a sunlit window, a timber-framed right half-wall, a pitched
    // iron roof on rafters, the bench with a shadow board of spanners over it, two spare tyres leaning in the back
    // corner and a red compressor with its hose. Built once; shared materials and shapes; nothing per frame.
    const noShadow = (o) => { o.castShadow = false; return o; };
    // floor boards; the studio's paddock round it and a gravel apron, so the ground under the camera is never the sky
    for (let i = 0; i < 9; i++) put(g, roundedBox(0.44, 0.08, 3.4, 0.02), i % 2 ? M.floor : M.timber, -1.68 + i * 0.44, 0.04, -0.2);
    noShadow(put(g, new THREE.CircleGeometry(34, 40).rotateX(-Math.PI / 2), M.grass, 0, -0.03, 0));
    noShadow(put(g, new THREE.CircleGeometry(4.6, 28).rotateX(-Math.PI / 2), M.gravel, 0.2, -0.015, 1.2));
    // back wall: corrugated iron on timber girts, a rusty sheet for character
    put(g, corrugated(4.1, 3.9, 22, 0.03), M.iron, 0.1, 1.95, -1.88);
    put(g, corrugated(1.2, 1.0, 6, 0.03), M.rust, 1.2, 0.62, -1.85);
    for (const y of [0.4, 1.4, 2.4, 3.4]) put(g, roundedBox(4.2, 0.1, 0.08, 0.02), M.timberDark, 0.1, y, -1.96);
    // left (gable) wall: iron round a window opening (z -0.9..0.3, y 1.3..2.3), and the gable's triangle under the roof
    const W = -1.9, side = (len, h, z, y) => put(g, corrugated(len, h, Math.max(3, Math.round(len * 5)), 0.03), M.iron, W, y, z, 0, Math.PI / 2, 0);
    side(3.4, 1.3, -0.2, 0.65); side(3.4, 1.6, -0.2, 3.1); side(0.96, 1.0, -1.38, 1.8); side(1.2, 1.0, 0.9, 1.8);
    const gable = new THREE.Shape([new THREE.Vector2(1.95, 3.88), new THREE.Vector2(0.3, 4.62), new THREE.Vector2(-1.25, 3.97), new THREE.Vector2(-1.25, 3.88)]);
    noShadow(put(g, new THREE.ShapeGeometry(gable), M.iron, W - 0.01, 0, 0, 0, Math.PI / 2, 0));
    // the window: a timber frame and a cross bar, the bright day outside, and a patch of sun on the floor boards
    for (const [y, h] of [[1.27, 0.07], [2.33, 0.07]]) put(g, roundedBox(0.1, h, 1.32, 0.02), M.timberDark, W + 0.03, y, -0.3);
    for (const z of [-0.93, 0.33, -0.3]) put(g, roundedBox(0.1, 1.06, 0.07, 0.02), M.timberDark, W + 0.03, 1.8, z);
    put(g, roundedBox(0.08, 0.05, 1.2, 0.015), M.timberDark, W + 0.03, 1.8, -0.3);
    const pane = noShadow(put(g, new THREE.PlaneGeometry(1.2, 1.0), M.pane, W - 0.06, 1.8, -0.3, 0, Math.PI / 2, 0));
    pane.receiveShadow = false; pane.name = 'window';
    const sunPatch = put(g, new THREE.PlaneGeometry(1.1, 0.95).rotateX(-Math.PI / 2), M.sun, -1.05, 0.085, -0.25, 0, 0.35, 0);
    sunPatch.castShadow = false; sunPatch.receiveShadow = false; sunPatch.renderOrder = 1; sunPatch.name = 'sunPatch';
    // right side: a timber-framed half-wall (posts, a girt and a brace above it), open above so the light comes in
    const E = 2.08;
    put(g, corrugated(2.3, 1.3, 12, 0.03), M.iron, E, 0.65, -0.73, 0, -Math.PI / 2, 0).name = 'halfWall';
    put(g, roundedBox(0.1, 0.1, 2.4, 0.02), M.timber, E - 0.03, 1.33, -0.73);
    put(g, roundedBox(0.09, 0.1, 2.4, 0.02), M.timberDark, E, 2.45, -0.73);
    put(g, roundedBox(0.07, 1.5, 0.07, 0.02), M.timberDark, E, 1.9, -0.73, 0.95, 0, 0);
    for (const [x, z] of [[W, -1.86], [E, -1.86], [W, 1.45], [E, 0.42]]) put(g, cyl(0.075, 0.085, 3.95, 8), M.timberDark, x, 1.97, z);
    // the pitched roof: two iron slopes off a ridge beam (z -0.3, y 4.6), on rafters (the roof throws no shadow:
    // the shed stays warm and the wheel in the light)
    const BACK = 0.401, FRONT = 0.397;
    noShadow(put(g, corrugated(4.5, 1.8, 24, 0.03), M.iron, 0.1, 4.25, -1.125, Math.PI / 2 - BACK, 0, 0));
    noShadow(put(g, corrugated(4.5, 1.69, 24, 0.03), M.rust, 0.1, 4.28, 0.475, -(Math.PI / 2 - FRONT), 0, 0));
    noShadow(put(g, roundedBox(4.6, 0.14, 0.14, 0.03), M.timberDark, 0.1, 4.55, -0.3));
    for (const x of [-1.78, -0.8, 0.18, 1.16, 1.98]) {
      noShadow(put(g, roundedBox(0.08, 1.8, 0.12, 0.02), M.timber, x, 4.16, -1.125, Math.PI / 2 - BACK, 0, 0)).name = 'rafter';
      noShadow(put(g, roundedBox(0.08, 1.69, 0.12, 0.02), M.timber, x, 4.19, 0.475, -(Math.PI / 2 - FRONT), 0, 0)).name = 'rafter';
    }
    // the bench: top, legs, a shelf, a vice, a tin of nuts and a jerry can under it
    put(g, roundedBox(2.4, 0.09, 0.7, 0.03), M.timber, 0.1, 0.9, -1.4);
    for (const [x, z] of [[-1.0, -1.65], [1.2, -1.65], [-1.0, -1.15], [1.2, -1.15]]) put(g, cyl(0.04, 0.045, 0.86, 6), M.timberDark, x, 0.45, z);
    put(g, roundedBox(2.2, 0.05, 0.5, 0.02), M.timberDark, 0.1, 0.3, -1.4);
    put(g, roundedBox(0.22, 0.14, 0.16, 0.03), M.steel, -0.8, 1.02, -1.2);
    put(g, cyl(0.1, 0.1, 0.16, 12), M.red, 0.85, 1.02, -1.45);
    put(g, roundedBox(0.3, 0.42, 0.16, 0.04), M.green, -0.55, 0.25, -1.55);
    // the shadow board over the bench: a ply sheet with a painted outline for each tool; some tools hang in theirs
    put(g, roundedBox(1.9, 1.0, 0.04, 0.02), M.board, 0.1, 1.75, -1.82).name = 'shadowBoard';
    const face = -1.795;
    for (let i = 0; i < 6; i++) {
      const L = 0.26 + i * 0.07, x = -0.65 + i * 0.2, y = 1.86 - L * 0.1;
      noShadow(put(g, roundedBox(0.05, L + 0.02, 0.006, 0.005), M.ink, x, y, face));
      noShadow(put(g, cyl(0.05, 0.05, 0.006, 10), M.ink, x, y + L / 2 + 0.03, face, Math.PI / 2, 0, 0));
      if (i % 2 === 0) {
        put(g, roundedBox(0.03, L, 0.012, 0.006), M.steel, x, y, face + 0.012).name = 'spanner';
        put(g, cyl(0.036, 0.036, 0.014, 10), M.steel, x, y + L / 2 + 0.03, face + 0.012, Math.PI / 2, 0, 0);
      }
    }
    noShadow(put(g, roundedBox(0.05, 0.4, 0.006, 0.005), M.ink, 0.72, 1.7, face));
    noShadow(put(g, roundedBox(0.2, 0.07, 0.006, 0.005), M.ink, 0.72, 1.92, face));
    put(g, roundedBox(0.035, 0.38, 0.03, 0.01), M.timber, 0.72, 1.7, face + 0.02);
    put(g, roundedBox(0.18, 0.06, 0.05, 0.01), M.steel, 0.72, 1.92, face + 0.025);
    // two spare tyres leaning in the back right corner
    put(g, TYRE_GEO, M.rubber, 1.72, 0.47, -1.5, -0.18, 0.75, 0).name = 'spareTyre';
    const spare = put(g, TYRE_GEO, M.rubber, 1.5, 0.44, -1.05, -0.12, 1.1, 0.12);
    spare.scale.setScalar(0.92); spare.name = 'spareTyre';
    // the air compressor: a red tank on feet, a motor on top, a gauge, and its hose coiled on a hook on the left wall
    put(g, cyl(0.2, 0.2, 0.72, 14), M.red, -1.48, 0.3, -1.25, Math.PI / 2, 0, 0).name = 'compressor';
    for (const z of [-1.5, -1.0]) put(g, roundedBox(0.3, 0.1, 0.06, 0.02), M.steel, -1.48, 0.06, z);
    put(g, roundedBox(0.22, 0.16, 0.3, 0.03), M.steel, -1.48, 0.56, -1.3);
    put(g, cyl(0.055, 0.055, 0.03, 12), M.cream, -1.27, 0.4, -1.05, 0, 0, Math.PI / 2);
    for (let k = 0; k < 3; k++) put(g, HOSE_GEO, M.hose, W + 0.07, 1.12 - k * 0.04, -1.45, 0, Math.PI / 2, 0).name = 'hose';
    put(g, cyl(0.012, 0.012, 0.62, 5), M.hose, -1.75, 0.72, -1.35, 0.2, 0, 0.35);
    // a bare bulb under the ridge: warm, and it reads as a shed at a glance
    noShadow(put(g, ball(0.06, 1), M.bulb, 0.2, 3.55, -0.6));
    noShadow(put(g, cyl(0.006, 0.006, 0.95, 4), M.steel, 0.2, 4.05, -0.6));
    // the axle stand (front of the bench): a steel base, a timber post, and the axle the wheel is mounted on
    put(g, roundedBox(0.7, 0.08, 0.5, 0.03), M.steel, 0.2, 0.1, -0.35);
    this.post = put(g, roundedBox(0.12, 0.9, 0.12, 0.03), M.timber, 0.2, 0.55, -0.55);
    this.axle = put(g, cyl(0.035, 0.035, 0.5, 10), M.steel, 0.2, 0.95, -0.35, Math.PI / 2, 0, 0);
    this.hubLocal = new THREE.Vector3(0.2, 0.95, -0.12);      // where the wheel's centre sits (before it is lifted for its size)
    this.mesh.visible = false;
    this.wheel = null;
    this.spin = 0; this.spinV = 0;
  }

  /** Stand the corner beside the pad: `side` m to the thrower's right, a little back, facing the pad. */
  place(site, terrain, side = 4.2, back = 1.2) {
    const h = site.heading || 0;
    const fx = -Math.sin(h), fz = -Math.cos(h);     // downhill
    const rx = -fz, rz = fx;                         // the thrower's right
    const x = site.position.x + rx * side - fx * back, z = site.position.z + rz * side - fz * back;
    const y = terrain.heightAt(x, z);
    this.mesh.position.set(x, y, z);
    // the open side (+Z local) faces back toward the pad
    const yaw = Math.atan2(site.position.x - x, site.position.z - z);
    this.mesh.rotation.set(0, yaw, 0);
    this.mesh.updateMatrixWorld(true);
  }

  /** Stand it in its studio (STUDIO), square to the world: the same picture wherever the player opened it from. */
  placeStudio() {
    this.mesh.position.set(STUDIO.x, STUDIO.y, STUDIO.z);
    this.mesh.rotation.set(0, 0, 0);
    this.mesh.updateMatrixWorld(true);
  }
  /** The camera's near plane in the studio. */
  get near() { return STUDIO_NEAR; }

  /** Mount a wheel mesh (from buildWheelMesh) on the axle; R its radius. The old one is handed back to be freed. */
  mount(wheel, R) {
    const old = this.wheel;
    if (old) this.mesh.remove(old);
    this.wheel = wheel; this.R = R;
    if (wheel) {
      // lift the axle so the wheel clears the floor, whatever its size
      const lift = Math.max(0.95, R + 0.12);
      this.axle.position.y = lift; this.post.scale.y = lift / 0.95; this.post.position.y = lift * 0.55 / 0.95 * 0.95;
      this.hubLocal.set(0.2, lift, -0.12 + Math.min(0.2, R * 0.1));
      wheel.position.copy(this.hubLocal);
      this.mesh.add(wheel);
    }
    return old;
  }

  /** A swipe: spin the wheel (rad/s added). */
  flick(radPerSec) { this.spinV += radPerSec; }

  /** Each frame while shown. */
  update(dt) {
    if (!this.wheel) return;
    this.spinV *= Math.exp(-1.6 * dt);           // (bearing drag: rule 9)
    this.spin += (this.spinV + 0.35) * dt;       // (always turning a little: it is alive)
    // the wheel's axle is local +Y: turn it to lie along the stand's axle (local Z), then spin about it
    this.wheel.quaternion.setFromAxisAngle(_v.set(1, 0, 0), Math.PI / 2);
    this.wheel.quaternion.multiply(_q.setFromAxisAngle(_up, this.spin));
  }

  /**
   * Where the camera stands to look at the wheel, and where it looks (world). The wheel sits in the Shed's open
   * preview window: the left half of a landscape screen (the workshop panel is on the right), the top of a portrait
   * one (the panel fills the bottom 58 %), between the wheel's name above it and the spec sheet under it. fov: the
   * camera's vertical field of view in degrees (main.js rig.shell uses 48 in the Shed).
   */
  /** fov: the vertical fov the camera really has (the rig widens it on a tall screen: pass viewFov(48, aspect)).
   *  Portrait: the wheel sits in the band between the name (9 % down) and the spec sheet (31 % down). */
  view(eye, look, aspect = 1, fov = 48) {
    const R = this.R || 0.35;
    const t = Math.tan((fov * Math.PI) / 360);
    const land = aspect >= 1;
    const need = 2 * R * 1.08 + 0.1;                       // the wheel, with a little room round it
    // h: how tall the view is at the wheel; the wheel takes the share of it the window has room for
    const h = land ? Math.max(1.3, need / Math.min(0.56, 0.5 * aspect * 0.8)) : Math.max(1.6, need / Math.min(0.17, aspect * 0.6));
    const D = Math.min(h / (2 * t), 6 * R + 1.4);           // (a giant wheel on a tall screen: held in, it may reach the sheet)
    const hh = 2 * t * D;                                   // (the height actually seen, when D is held in)
    // where the wheel's centre sits on screen, from the middle (world units at its distance): landscape, a quarter of the
    // width left and a little up; portrait, near the top
    const x0 = land ? -0.25 * aspect * hh : 0, y0 = land ? 0.05 * hh : 0.3 * hh;
    _dir.set(0.3, 0.1, 1).normalize();
    eye.copy(this.hubLocal).addScaledVector(_dir, D);
    _right.set(_dir.z, 0, -_dir.x).normalize();             // (the camera's right: forward x up)
    _upv.crossVectors(_right, _dir).multiplyScalar(-1);     // (its up)
    look.copy(this.hubLocal).addScaledVector(_right, -x0).addScaledVector(_upv, -y0);
    this.mesh.localToWorld(eye); this.mesh.localToWorld(look);
  }
}

const PIN_MAT = { gold: mat(0xf2c230), silver: mat(0xd8dde2), bronze: mat(0xc07a3a), none: mat(0xf2e6c8) };

export class SpotPins {
  constructor() {
    this.mesh = new THREE.Group();
    this.mesh.name = 'spotPins';
    this.mesh.visible = false;
    this.pins = [];
  }

  /** One signpost per site: [{ id, name, position, medal }]. */
  set(sites, terrain) {
    for (const p of this.pins) this.mesh.remove(p.g);
    this.pins.length = 0;
    for (const s of sites) {
      const g = new THREE.Group();
      put(g, cyl(0.18, 0.24, 6, 8), M.timberDark, 0, 3, 0);
      const board = put(g, roundedBox(3.4, 1.4, 0.24, 0.12), PIN_MAT[s.medal] || PIN_MAT.none, 1.6, 5.4, 0);
      put(g, ball(0.42, 1), M.yellow, 0, 6.3, 0);
      g.position.set(s.position.x, terrain.heightAt(s.position.x, s.position.z), s.position.z);
      g.userData.board = board;
      this.mesh.add(g);
      this.pins.push({ id: s.id, name: s.name, medal: s.medal || null, g, top: new THREE.Vector3() });
    }
  }

  /** Each frame while shown: grow the pins with their distance so they read from high up; turn the boards to face the camera. */
  update(camera) {
    for (const p of this.pins) {
      const d = camera.position.distanceTo(p.g.position);
      const k = Math.max(1, d / 90);
      p.g.scale.setScalar(k);
      p.g.rotation.y = Math.atan2(camera.position.x - p.g.position.x, camera.position.z - p.g.position.z) - Math.PI / 2;
      p.top.set(0, 7.2 * k, 0).add(p.g.position);
    }
  }
}
