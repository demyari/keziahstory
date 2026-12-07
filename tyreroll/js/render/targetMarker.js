// The spot the player wants to hit, on the hill: a ring on the ground with a short post, the same size on screen at any
// distance. White and pulsing while the game works out the aim; then the yellow of the projected path once it has
// one, or red with a cross when no throw from here gets there (the aim screen says so in words too).
//
//   const m = new TargetMarker(scene)
//   m.place(x, y, z)  m.setState('solving' | 'found' | 'far')  m.hide()  m.update(dt, camera)
import * as THREE from '../../vendor/three.module.min.js';

const COL = { solving: 0xffffff, found: 0xffd23a, far: 0xff5a4a };

export class TargetMarker {
  constructor(scene) {
    this.scene = scene; this.time = 0; this.state = 'solving'; this.on = false;
    const mat = (o = 1) => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, depthWrite: false, fog: false, side: THREE.DoubleSide });
    this.ringMat = mat(0.95); this.fillMat = mat(0.22); this.postMat = mat(0.95);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.78, 1, 40), this.ringMat);
    const fill = new THREE.Mesh(new THREE.CircleGeometry(0.78, 32), this.fillMat);
    const cross = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.16), this.ringMat);
    const cross2 = cross.clone(); cross2.rotation.z = Math.PI / 2;
    this.cross = new THREE.Group(); this.cross.add(cross, cross2); this.cross.rotation.z = Math.PI / 4;
    const flat = new THREE.Group(); flat.add(ring, fill, this.cross); flat.rotation.x = -Math.PI / 2; flat.position.y = 0.06;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6), this.postMat); post.position.y = 0.8;
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 4), this.postMat); flag.position.y = 1.75; flag.rotation.x = Math.PI;
    this.group = new THREE.Group(); this.group.add(flat, post, flag); this.group.visible = false;
    for (const o of [ring, fill, cross, cross2, post, flag]) o.renderOrder = 5;
    this.flat = flat;
    scene.add(this.group);
    this.setState('solving');
  }

  place(x, y, z) { this.group.position.set(x, y, z); this.group.visible = this.on = true; }
  hide() { this.group.visible = this.on = false; }

  setState(s) {
    this.state = COL[s] ? s : 'solving';
    const c = COL[this.state];
    this.ringMat.color.setHex(c); this.fillMat.color.setHex(c); this.postMat.color.setHex(c);
    this.cross.visible = this.state === 'far';
  }

  update(dt, camera) {
    if (!this.on) return;
    this.time += dt;
    const p = this.group.position;
    const d = camera ? Math.hypot(camera.position.x - p.x, camera.position.y - p.y, camera.position.z - p.z) : 30;
    const k = Math.max(1, d * 0.045) * (this.state === 'solving' ? 1 + 0.12 * Math.sin(this.time * 9) : 1);
    this.group.scale.setScalar(k);
    this.fillMat.opacity = this.state === 'solving' ? 0.15 + 0.12 * Math.sin(this.time * 9) : 0.22;
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.ringMat.dispose(); this.fillMat.dispose(); this.postMat.dispose();
  }
}
