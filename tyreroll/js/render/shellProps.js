// The shell's own things in the 3D world (Clean-Slate M1):
//   Workbench   a corner of a Kiwi woolshed in its own studio in the sky (STUDIO): timber floor, corrugated iron walls, a gabled
//               eave, a bench with a vice and tins, and a timber-and-steel axle stand the wheel is mounted on.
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
  bulb: new THREE.MeshBasicMaterial({ color: 0xffe2a0 }),
};
M.bulb.userData.shared = true;

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);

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
    // floor boards (local: the shed corner opens toward +Z, the bench stands along the back wall at z = -1.1)
    for (let i = 0; i < 7; i++) put(g, roundedBox(0.42, 0.08, 3.4, 0.02), i % 2 ? M.floor : M.timber, -1.3 + i * 0.43, 0.04, -0.2);
    // the studio's paddock: a round of grass and a gravel apron the shed corner stands on, so the ground under the
    // camera is never the empty sky (one draw each)
    const pad = put(g, new THREE.CircleGeometry(34, 40).rotateX(-Math.PI / 2), M.grass, 0, -0.03, 0);
    pad.castShadow = false;
    const apron = put(g, new THREE.CircleGeometry(4.2, 28).rotateX(-Math.PI / 2), M.gravel, 0.2, -0.015, 0.6);
    apron.castShadow = false;
    // back wall: corrugated iron on timber rails; a rusty sheet for character
    put(g, corrugated(3.1, 2.4, 16, 0.03), M.iron, 0, 1.3, -1.86);
    put(g, corrugated(1.2, 1.0, 6, 0.03), M.rust, 0.9, 0.62, -1.83);
    for (const y of [0.4, 1.4, 2.3]) put(g, roundedBox(3.2, 0.1, 0.08, 0.02), M.timberDark, 0, y, -1.94);
    // side wall (left), corrugated, with posts
    put(g, corrugated(3.3, 2.4, 16, 0.03), M.iron, -1.64, 1.3, -0.2, 0, Math.PI / 2, 0);
    for (const [x, z, tilt] of [[-1.62, -1.86, 0.015], [1.6, -1.86, -0.02], [-1.62, 1.4, -0.01]]) put(g, cyl(0.07, 0.08, 2.7, 8), M.timberDark, x, 1.35, z, tilt, 0, tilt * 0.7);
    // the gabled eave overhead: two pitched sheets and a ridge beam
    put(g, corrugated(3.6, 1.6, 18, 0.03), M.iron, 0, 2.72, -1.25, -Math.PI / 2 + 0.42, 0, 0);
    put(g, corrugated(3.6, 1.2, 18, 0.03), M.rust, 0, 2.66, 0.2, -Math.PI / 2 - 0.42, 0, 0);
    put(g, roundedBox(3.7, 0.12, 0.12, 0.03), M.timberDark, 0, 3.0, -0.6);
    // the bench: top, legs, a shelf, a vice, a tin of nuts and a jerry can
    put(g, roundedBox(2.4, 0.09, 0.7, 0.03), M.timber, 0.1, 0.9, -1.4);
    for (const [x, z] of [[-1.0, -1.65], [1.2, -1.65], [-1.0, -1.15], [1.2, -1.15]]) put(g, cyl(0.04, 0.045, 0.86, 6), M.timberDark, x, 0.45, z);
    put(g, roundedBox(2.2, 0.05, 0.5, 0.02), M.timberDark, 0.1, 0.3, -1.4);
    put(g, roundedBox(0.22, 0.14, 0.16, 0.03), M.steel, -0.8, 1.02, -1.2);
    put(g, cyl(0.1, 0.1, 0.16, 12), M.red, 0.85, 1.02, -1.45);
    put(g, roundedBox(0.3, 0.42, 0.16, 0.04), M.green, 1.45, 0.25, -1.55);
    // a bare bulb under the eave: warm, and it reads as a shed at a glance
    put(g, ball(0.06, 1), M.bulb, 0.2, 2.35, -1.0).castShadow = false;
    put(g, cyl(0.006, 0.006, 0.5, 4), M.steel, 0.2, 2.62, -1.0);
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

  /** Where the camera stands to look at the wheel, and where it looks (world). */
  view(eye, look, aspect = 1) {
    const R = this.R || 0.35;
    look.copy(this.hubLocal); this.mesh.localToWorld(look);
    // in front of the wheel and a little to the side, far enough back for the wheel and the bench; a tall screen
    // needs more room across
    const d = 1.1 + R * 2.4 + (aspect < 1 ? 0.8 : 0);
    eye.set(this.hubLocal.x + 0.55, this.hubLocal.y + 0.35 + R * 0.4, this.hubLocal.z + d); this.mesh.localToWorld(eye);
    if (aspect >= 1) {
      // landscape: the card is on the right, so the wheel sits in the left half (look to its right)
      _v.set(0.75 + R * 1.3, 0, 0).applyQuaternion(this.mesh.quaternion);
      look.add(_v);
    } else look.y -= R * 0.55 + 0.2;     // portrait: the bottom card covers the lower part, the wheel sits above it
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
