// Mayhem: what the game does with the things the hill throws at it. The world (props.js and its systems) only says
// what happened ("a puff of leaves here", "that fuel drum went up", "the tyre should catch fire"); this draws it, makes
// the noise, and does to the tyre whatever is owed: sets it alight, throws it, soaks it, sends it down a cave.
//
//   const mayhem = new Mayhem({ scene, terrain, props, particles, sfx, hud, rig, score })
//   mayhem.begin(body, spec)         a run starts            mayhem.end()        it is over (fire out, effects cleared)
//   mayhem.onEvent(type, data, mine) a props event; mine = it was my own tyre (not the stand-in for the other player's)
//   mayhem.update(dt)                every frame, after the tyre has moved
//   mayhem.onFire                    my tyre is alight       mayhem.douse()
//   mayhem.flames(pos, R, dt)        draw fire on any tyre (the other player's, from their stream)
//   score(award, id)                 called to score something only this module knows about (the tyre catching fire)
import * as THREE from '../../vendor/three.module.min.js';
import { Particles } from '../render/particles.js';

const AWARD_FIRE = { key: 'tyreFire', pts: 150, hit: 'TYRE ON FIRE!', line: 'Tyre set alight', group: 'fire' };
const AWARD_BURNING = { key: 'burning', pts: 40, hit: 'Still burning!', line: 'Kept it burning (per 5 s)', group: 'fire' };
const ANIMAL_SND = { pig: 'oink', goat: 'bleat', alpaca: 'hum', dog: 'bark', chicken: 'cluck', pukeko: 'squawk', duck: 'quack', seagull: 'squawk' };
const PARTY = [0xe84a3a, 0x3a7ae8, 0xe8c21a, 0x3aa85a, 0xe87ab0, 0xf28a1a, 0xffffff];
const SPLATS = 40;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color(), _sample = {};

export class Mayhem {
  constructor({ scene, terrain, props, particles, sfx, hud, rig, score = null }) {
    Object.assign(this, { scene, terrain, props, particles, sfx, hud, rig, score });
    // big soft sprites for flame and smoke (the ordinary particles are dust-sized)
    this.puffs = new Particles(scene, 700, 1.25);
    // blood, paint, cow pat and scorch marks on the ground
    const g = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 1; i < pos.count; i++) { const k = 0.7 + ((i * 7919) % 10) / 16; pos.setX(i, pos.getX(i) * k); pos.setZ(i, pos.getZ(i) * k); }
    this.splats = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), SPLATS);
    this.splats.frustumCulled = false;
    this.splats.renderOrder = 1;
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < SPLATS; i++) { this.splats.setMatrixAt(i, _m); this.splats.setColorAt(i, _c.setHex(0xffffff)); }
    this.splatNext = 0; this.splatUsed = false;
    scene.add(this.splats);
    // a white flash over the whole screen (speed camera, explosions)
    this.flashEl = null;
    if (typeof document !== 'undefined') {
      this.flashEl = document.createElement('div');
      this.flashEl.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:5;transition:opacity .35s ease-out';
      document.body.appendChild(this.flashEl);
    }
    this.body = null; this.spec = null;
    this.onFire = false; this.fireT = 0; this.fires = 0; this.ticks = 0; this.emitAcc = 0;
    this.bees = 0; this.later = []; this.warped = false;
    props.onFx = (kind, x, y, z, n, color, size, vx, vz) => this.fx(kind, x, y, z, n, color, size, vx, vz);
  }

  begin(body, spec) {
    this.body = body; this.spec = spec;
    this.onFire = false; this.fireT = 0; this.fires = 0; this.ticks = 0; this.bees = 0; this.warped = false;
    this.later.length = 0;
  }

  /** The run is over or abandoned. keepMarks: leave the blood and scorch marks (the other player is about to see them). */
  end(keepMarks = false) {
    this.body = null; this.onFire = false; this.bees = 0; this.later.length = 0;
    this.puffs.clear();
    if (!keepMarks && this.splatUsed) {
      _m.makeScale(0, 0, 0);
      for (let i = 0; i < SPLATS; i++) this.splats.setMatrixAt(i, _m);
      this.splats.instanceMatrix.needsUpdate = true; this.splatUsed = false;
    }
  }

  flash(strength = 0.8) {
    const el = this.flashEl;
    if (!el) return;
    el.style.transition = 'none'; el.style.opacity = String(strength);
    void el.offsetWidth;
    el.style.transition = 'opacity .35s ease-out'; el.style.opacity = '0';
  }

  splat(x, z, r, color) {
    const T = this.terrain;
    T.sample(x, z, _sample);
    if (!Number.isFinite(_sample.h) || _sample.h < (T.waterLevel || 0)) return;
    const i = this.splatNext; this.splatNext = (i + 1) % SPLATS;
    _n.set(_sample.nx || 0, _sample.ny || 1, _sample.nz || 0).normalize();
    _q.setFromUnitVectors(_up, _n);
    _q.multiply(new THREE.Quaternion().setFromAxisAngle(_up, Math.random() * 6.283));
    _m.compose(_p.set(x, _sample.h + 0.05, z), _q, _s.set(r, 1, r * (0.7 + Math.random() * 0.5)));
    this.splats.setMatrixAt(i, _m);
    this.splats.setColorAt(i, _c.setHex(color));
    this.splats.instanceMatrix.needsUpdate = true;
    if (this.splats.instanceColor) this.splats.instanceColor.needsUpdate = true;
    this.splatUsed = true;
  }

  // ------------------------------------------------------------------ puffs of things
  fx(kind, x, y, z, n = 8, color = 0xffffff, size = 1, vx = 0, vz = 0) {
    const P = this.particles, B = this.puffs;
    switch (kind) {
      case 'leaves': P.emit(n, x, y, z, vx * 0.3, 0.6, vz * 0.3, 1.5 + size * 1.6, color, 2.4, 0.22, 2.2); break;
      case 'feathers': P.emit(n, x, y, z, vx * 0.3, 1.5, vz * 0.3, 3.5, color, 2.6, 0.14, 2.6); break;
      case 'blood':
        P.emit(n, x, y, z, vx * 0.45, 3.2, vz * 0.45, 6.5, color, 1.3, 1, 0.7);
        B.emit(Math.min(10, Math.ceil(n / 6)), x, y, z, vx * 0.2, 1, vz * 0.2, 2.5, 0x8a0c0c, 0.55, 0.2, 2);
        break;
      case 'splat': case 'paint':
        if (n > 1) P.emit(n, x, y, z, 0, 2.6, 0, 5, color, 1.1, 1, 0.9);
        this.splat(x, z, Math.max(0.5, size * (kind === 'paint' ? 2.4 : 1)), color);
        break;
      case 'flame': B.emit(n, x, y, z, 0, 1.7, 0, 0.5 + size * 0.5, Math.random() < 0.5 ? 0xff7a14 : 0xffc21e, 0.5, -0.28, 1.2); break;
      case 'smoke': B.emit(n, x, y, z, 0.6, 1.8, 0.2, 0.8, 0x3c3a38, 2.4, -0.1, 0.5); break;
      case 'steam': B.emit(n, x, y, z, 0, 2.2, 0, 1.5, 0xe8eef2, 1.3, -0.12, 0.8); break;
      case 'water': P.emit(n * 2, x, y, z, vx * 0.2, 4.5, vz * 0.2, 4.5, 0xcfe8ff, 1.2, 1, 0.6); break;
      case 'geyser':
        P.emit(90, x, y, z, 0, 15, 0, 3.2, 0xe6f4ff, 1.8, 1, 0.25);
        B.emit(14, x, y + 1, z, 0, 5, 0, 2.5, 0xe8eef2, 1.4, -0.05, 0.8);
        break;
      case 'sparks': P.emit(n, x, y, z, 0, 3, 0, 8, 0xffe060, 0.5, 1, 0.5); break;
      case 'glass': P.emit(n * 2, x, y, z, 0, 2.6, 0, 7, 0xdff6fa, 1.0, 1, 0.8); break;
      case 'mud': P.emit(n, x, y, z, vx * 0.3, 3, vz * 0.3, 4.5, color, 1.2, 1, 1); break;
      case 'dust': P.emit(n, x, y, z, 0, 1.2, 0, 1 + size * 2, color, 1.0, 0.5, 2); break;
      case 'bats': P.emit(n, x, y + 0.6, z, 0, 4.5, 0, 6, 0x0c0c10, 2.2, -0.04, 0.6); break;
      case 'pop': for (let i = 0; i < 5; i++) P.emit(Math.ceil(n / 2), x, y + i * 0.3, z, 0, 3.5, 0, 7, PARTY[(Math.random() * PARTY.length) | 0], 1.6, 0.35, 1.6); break;
      case 'bees':
        P.emit(26, x, y + 0.4, z, 0, 0.6, 0, 3.5, 0xe8b81a, 3, 0, 0.6);
        this.bees = 7;
        break;
      case 'boom':
        B.emit(34, x, y, z, 0, 3.5, 0, 2 + size * 1.3, 0xff8a1e, 0.7, -0.12, 1.6);
        B.emit(16, x, y + 0.5, z, 0, 2.5, 0, 2 + size, 0xffd84a, 0.45, -0.1, 2);
        B.emit(18, x, y + 1, z, 0, 3, 0, 3, 0x2c2a28, 2.6, -0.1, 0.6);
        P.emit(50, x, y, z, 0, 5, 0, 16, 0xffe060, 0.8, 1, 0.5);
        this.splat(x, z, Math.min(4.5, size * 0.6), 0x14110f);
        this.flash(0.45);
        break;
      case 'fireworks':
        for (let i = 0; i < 6; i++) this.later.push({ t: 0.35 + i * 0.4, x: x + (Math.random() - 0.5) * 14, y: y + 9 + Math.random() * 11, z: z + (Math.random() - 0.5) * 14, c: PARTY[i % PARTY.length] });
        P.emit(30, x, y, z, 0, 9, 0, 3, 0xffe060, 0.9, 0.3, 0.4);
        break;
      case 'flash': this.flash(0.85); break;
      default: P.emit(n, x, y, z, 0, 1.5, 0, 3, color, 1, 0.6, 1.5);
    }
  }

  // ------------------------------------------------------------------ the tyre's own fire
  ignite(from) {
    const b = this.body;
    if (this.onFire || !b || b.submerged > 0.05) return false;
    this.onFire = true; this.fireT = 0; this.ticks = 0; this.fires++;
    this.sfx.play('ignite', 1);
    this.rig.addShake(0.3);
    if (this.hud && this.hud.toast) this.hud.toast('🔥 Tyre on fire!', 1500);
    if (this.score) this.score(AWARD_FIRE, 'fire' + this.fires);
    return true;
  }

  douse(quiet = false) {
    if (!this.onFire) return false;
    this.onFire = false;
    const b = this.body;
    if (b) this.puffs.emit(16, b.position.x, b.position.y, b.position.z, 0, 2.5, 0, 2, 0xe8eef2, 1.4, -0.1, 0.8);
    if (!quiet) { this.sfx.play('douse', 1); if (this.hud && this.hud.toast) this.hud.toast('Fire out', 1000); }
    return true;
  }

  /** Flames and smoke on a tyre at pos (radius R), for one frame. */
  flames(pos, R, dt, vel) {
    this.emitAcc += dt * 55;
    const n = Math.floor(this.emitAcc); this.emitAcc -= n;
    const vx = vel ? vel.x * 0.35 : 0, vz = vel ? vel.z * 0.35 : 0;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, h = (Math.random() - 0.3) * R * 1.5, d = R * (0.4 + Math.random() * 0.6);
      this.puffs.emit(1, pos.x + Math.cos(a) * d, pos.y + h, pos.z + Math.sin(a) * d, vx, 1.6, vz, 0.8, Math.random() < 0.45 ? 0xff6a10 : 0xffc21e, 0.42, -0.3, 1.4);
      if (i === 0 && Math.random() < 0.5) this.puffs.emit(1, pos.x, pos.y + R, pos.z, vx * 0.5, 1.5, vz * 0.5, 0.6, 0x34302e, 1.8, -0.08, 0.5);
    }
  }

  // ------------------------------------------------------------------ events from the hill
  onEvent(type, d, mine = true) {
    const sfx = this.sfx, rig = this.rig, b = mine ? this.body : null;
    switch (type) {
      case 'stuff': {
        const w = d.what;
        if (w === 'bounce') {
          sfx.play('boing', 1); rig.addShake(0.2);
          if (b) {
            const want = Math.min(26, Math.max(d.vy || 8, (d.down || 0) * 0.85 + 4));
            if (b.velocity.y < want) b.kick(0, want - b.velocity.y, 0);
          }
        } else if (w === 'boom') {
          sfx.play(d.snd === 'fireworks' ? 'fireworks' : 'boom', 1); rig.addShake(1);
          if (b) {
            const dx = b.position.x - d.x, dz = b.position.z - d.z, l = Math.hypot(dx, dz) || 1;
            const k = l < d.boom ? 1 - 0.6 * l / d.boom : 0;
            if (k > 0) {
              b.kick(dx / l * 7 * k, Math.max(0, (d.vy || 5) * k + 2 - Math.max(0, b.velocity.y)), dz / l * 7 * k);
              if (d.fire && d.snd !== 'fireworks') this.ignite('explosion');
            }
          }
        } else if (w === 'rocket') { sfx.whoosh(1); }
        else if (w === 'zone') {
          if (d.snd) sfx.play(d.snd, 0.9);
          if (b) {
            if (d.vy && b.velocity.y < d.vy) b.kick(0, d.vy - b.velocity.y, 0);
            if (d.slow) b.kick(b.velocity.x * (d.slow - 1), 0, b.velocity.z * (d.slow - 1));
            if (d.douse) this.douse();
            if (d.to) this.warp(d);
            if (d.camera && this.hud && this.hud.toast) this.hud.toast(`📸 ${Math.round((d.speed || 0) * 3.6)} km/h in a 50 zone`, 1800);
          }
        } else {
          if (d.snd) sfx.play(d.snd, w === 'smash' ? 1 : 0.7);
          if (w === 'smash') rig.addShake(0.3);
          if (w === 'smash' && d.douse && b) this.douse();
        }
        break;
      }
      case 'ignite': if (mine) this.ignite(d.name); break;
      case 'burn': sfx.play(d.byTyre ? 'ignite' : 'crackle', 0.6); break;
      case 'treeFelled': sfx.play('timber', 1); rig.addShake(0.5); break;
      case 'treeDown': sfx.thud(1); rig.addShake(0.3); break;
      case 'possum': sfx.play('squeak', 1); break;
      case 'roast': sfx.play('sizzle', 1); break;
      case 'dogChase': sfx.play('bark', 1); break;
      case 'animalHit': sfx.play(ANIMAL_SND[d.kind] || 'squeak', 1); break;
      default:
        if (/Pop$/.test(type)) {
          sfx.play('splat', 1); rig.addShake(0.4);
          if (d.kind === 'sheep') sfx.baa(); else if (d.kind === 'cow') sfx.moo(); else sfx.play(ANIMAL_SND[d.kind] || 'squeak', 1);
        } else return false;
    }
    return true;
  }

  /** Down the tomo and out of the cave mouth further down the hill. */
  warp(d) {
    const b = this.body, T = this.terrain, to = d.to;
    if (!b || !to) return;
    const R = this.spec ? this.spec.outerRadius : 0.4;
    const speed = Math.min(40, Math.max(14, Math.hypot(b.velocity.x, b.velocity.z) * 1.1));
    const x = to.x + to.dx * (R + 0.5), z = to.z + to.dz * (R + 0.5);
    this.fx('bats', b.position.x, b.position.y, b.position.z, 10);
    b.warp(x, T.heightAt(x, z) + R + 0.25, z, to.dx, to.dz, speed);
    b.kick(0, 2.5, 0);
    this.fx('bats', x, T.heightAt(x, z) + 1, z, 22);
    this.fx('dust', x, T.heightAt(x, z) + 0.5, z, 20, 0x8a8478, 1.5);
    this.warped = true;                   // (the camera is told to jump rather than fly there: main.js clears it)
    this.rig.addShake(0.4);
    if (this.hud && this.hud.toast) this.hud.toast('🦇 Through the cave!', 1500);
  }

  update(dt) {
    const b = this.body;
    // fireworks going off overhead
    for (let i = this.later.length - 1; i >= 0; i--) {
      const f = this.later[i];
      if ((f.t -= dt) > 0) continue;
      this.particles.emit(46, f.x, f.y, f.z, 0, 1, 0, 15, f.c, 1.5, 0.25, 1.4);
      this.particles.emit(14, f.x, f.y, f.z, 0, 1, 0, 6, 0xffffff, 0.8, 0.2, 1.4);
      this.later.splice(i, 1);
    }
    if (b) {
      if (this.onFire) {
        this.fireT += dt;
        this.flames(b.position, this.spec.outerRadius, dt, b.velocity);
        const gid = b.ground && b.ground.id;
        if (b.submerged > 0.08 || b.waterState || gid === 'water') this.douse();
        else if (this.score && Math.floor(this.fireT / 5) > this.ticks) { this.ticks++; this.score(AWARD_BURNING, `burn${this.fires}_${this.ticks}`); }
      }
      if (this.bees > 0) {
        // they follow the tyre for a while
        this.bees -= dt;
        const p = b.position;
        if (Math.random() < dt * 40) this.particles.emit(1, p.x + (Math.random() - 0.5) * 2.5, p.y + 0.6 + Math.random() * 1.5, p.z + (Math.random() - 0.5) * 2.5, b.velocity.x, b.velocity.y * 0.5, b.velocity.z, 4, Math.random() < 0.6 ? 0xe8b81a : 0x1a1a1a, 0.5, 0, 0.3);
        if (Math.random() < dt * 0.7) this.sfx.play('bees', 0.6);
      }
    }
    this.puffs.update(dt);
  }
}
