// Mayhem: what the game does with the things the hill throws at it. The world (props.js and its systems) only says
// what happened ("a puff of leaves here", "that fuel drum went up", "the tyre should catch fire"); this draws it, makes
// the noise, and does to the tyre whatever is owed: sets it alight, throws it, soaks it.
//
//   const mayhem = new Mayhem({ scene, terrain, props, particles, sfx, hud, rig, score })
//   mayhem.begin(body, spec, look)   a run starts (look: lookItems() from data/cosmetics.js, for the fire's colours)            mayhem.end()        it is over (fire out, effects cleared)
//   mayhem.onEvent(type, data, mine) a props event; mine = it was my own tyre (not the stand-in for the other player's)
//   mayhem.update(dt)                every frame, after the tyre has moved
//   mayhem.onFire                    my tyre is alight       mayhem.douse()
//   mayhem.flames(pos, R, dt, vel, look)  draw fire on any tyre (the other player's, from their stream, in their colours)
//   score(award, id)                 called to score something only this module knows about (the tyre catching fire)
import * as THREE from '../../vendor/three.module.min.js';
import { FlashLimiter } from './flashes.js';
import { Particles, FX } from '../render/particles.js';
import { mulberry32 } from '../world/terrain/noise.js';
import { GroundMarks } from '../render/groundMarks.js';
import { fireColours, fireLamp, smokeColour } from '../data/cosmetics.js';

const AWARD_FIRE = { key: 'tyreFire', pts: 150, hit: 'TYRE ON FIRE!', line: 'Tyre set alight', group: 'fire' };
const AWARD_BURNING = { key: 'burning', pts: 40, hit: 'Still burning!', line: 'Kept it burning (per 5 s)', group: 'fire' };
const AWARD_TRAIL = { key: 'grassFire', pts: 30, hit: 'The paddock is alight!', line: 'Grass fire (per 40 m)', group: 'fire', cost: 450 };
const ANIMAL_SND = { pig: 'oink', goat: 'bleat', alpaca: 'hum', dog: 'bark', chicken: 'cluck', pukeko: 'squawk', duck: 'quack', seagull: 'squawk',
  person: 'yell', bull: 'snort', magpie: 'warble', possum: 'squeak' };
// ground a burning tyre does not set alight
const NO_BURN = /water|sand|road|rock|ramp|mud|seal|gravel|beach|shell/i;
const TRAIL_MAX = 64;
const ZIP_BRAKE = 12, ZIP_LETGO = 0.2;   // m/s^2, m/s: the flying fox once the run is over (see _zip)
const PARTY = [0xe84a3a, 0x3a7ae8, 0xe8c21a, 0x3aa85a, 0xe87ab0, 0xf28a1a, 0xffffff];
const SPLATS = 110;

const BURNS = 10;          // fires left burning where something blew up (looks only: nothing catches from them)

const _sample = {}, _fire = [0, 0];

export class Mayhem {
  constructor({ scene, terrain, props, particles, sfx, hud, rig, score = null, lights = null }) {
    Object.assign(this, { scene, terrain, props, particles, sfx, hud, rig, score, lights });
    // screen flashes: never more than three a second; the Screen flashes setting scales them (0: none). The phone's
    // vibration, if the game hands one in, is felt with the big bangs.
    this.flashLimit = new FlashLimiter(); this.flashSetting = 1; this.haptics = null; this.timeFx = null;
    // light thrown on the world by a bang counts as a flash too: its own three-a-second limit, on the game's clock
    this.lightLimit = new FlashLimiter(); this.clock = 0;
    this.glowK = 0; this.glowR = 0; this.glowP = { x: 0, y: 0, z: 0 };
    // big soft sprites for flame and smoke (the ordinary particles are dust-sized)
    this.puffs = new Particles(scene, 900, 1.25);
    // what is left burning after a bang, for a few seconds (render/particles.js styles; a fixed pool)
    this.burns = [];
    for (let i = 0; i < BURNS; i++) this.burns.push({ x: 0, y: 0, z: 0, t: 0, r: 1, acc: 0 });
    this.burnNext = 0;
    // blood, paint, cow pat and scorch marks on the ground
    // (each one laid on the hill point by point: render/groundMarks.js)
    this.marks = new GroundMarks(this.terrain, SPLATS);
    this.splats = this.marks.mesh;
    scene.add(this.splats);
    // a white flash over the whole screen (speed camera, explosions)
    this.flashEl = null;
    if (typeof document !== 'undefined') {
      this.flashEl = document.createElement('div');
      this.flashEl.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:5;transition:opacity .35s ease-out';
      document.body.appendChild(this.flashEl);
    }
    this.body = null; this.spec = null; this.look = null; this.fxT = 0;
    this.onFire = false; this.fireT = 0; this.fires = 0; this.ticks = 0; this.emitAcc = 0;
    this.bees = 0; this.later = []; this.warped = false;
    // the grass a burning tyre leaves alight behind it (the world reads it too: stock that walks into it catches)
    // (where a patch lands and how long it burns decide what catches, so they come from a seeded generator, the same
    // on every run of the same hill: begin())
    this.trail = props.hot || (props.hot = []);      // (setWorld() points it at a new hill's)
    this.rand = mulberry32(1);
    this.trailD = 0; this.trailN = 0; this.trailM = 0; this.lastX = NaN; this.lastZ = NaN;
    this.zip = null; this.zapT = 0; this.stared = false; this.planeT = 0; this.lampHold = 0;
    // the night stage: the burning tyre is the lamp (in the scene only at night, so that daytime pays nothing for it)
    this.night = false;
    this.lamp = new THREE.PointLight(0xff9a3a, 0, 75, 1.5);
    this.lamp.position.set(0, -500, 0);
    props.onFx = (kind, x, y, z, n, color, size, vx, vz) => this.fx(kind, x, y, z, n, color, size, vx, vz);
  }

  /** The hill was swapped for another place: everything the constructor wired to the old hill, wired to this one. */
  setWorld(terrain, props) {
    this.terrain = terrain; this.props = props;
    this.marks.terrain = terrain; this.marks.clear();
    this.trail = props.hot || (props.hot = []);
    this.trail.length = 0;
    props.onFx = (kind, x, y, z, n, color, size, vx, vz) => this.fx(kind, x, y, z, n, color, size, vx, vz);
  }

  begin(body, spec, look = null) {
    this.body = body; this.spec = spec; this.look = look;
    this.onFire = false; this.fireT = 0; this.fires = 0; this.ticks = 0; this.bees = 0; this.warped = false;
    this.later.length = 0;
    this.trail.length = 0; this.trailD = 0; this.trailN = 0; this.trailM = 0; this.lastX = NaN; this.lastZ = NaN;
    this.rand = mulberry32(Math.imul(((this.props && this.props.seed) | 0) || 1, 40503) + 977);
    this.zip = null; this.zapT = 0; this.stared = false;
  }

  /** At night, somebody else's burning tyre is a lamp too (called each frame it is alight, with where it is). */
  lampAt(pos, R = 0.4, look = null) {
    if (!this.night || this.onFire) return;
    this.lamp.color.setHex(fireLamp(look));
    this.lamp.position.set(pos.x, pos.y + R * 0.6 + 0.6, pos.z);
    this.lampHold = 0.25;
  }

  /** Day or night (the night stage). */
  setNight(on) {
    on = !!on;
    if (on === this.night) return;
    this.night = on;
    this.lamp.intensity = 0;
    if (on) this.scene.add(this.lamp); else this.scene.remove(this.lamp);
    // (smoke, dust and spray are lit by the sky: at night they are dim; fire still glows)
    this.puffs.setShade(on ? 0.3 : 1);
    if (this.particles.setShade) this.particles.setShade(on ? 0.3 : 1);
  }

  /** The run is over or abandoned. keepMarks: leave the blood and scorch marks (the other player is about to see them). */
  end(keepMarks = false) {
    this.body = null; this.onFire = false; this.bees = 0; this.later.length = 0;
    this.trail.length = 0; this.zip = null; this.lamp.intensity = 0;
    this.puffs.clear();
    for (const f of this.burns) f.t = 0;
    if (this.lights) this.lights.clear();
    this.glowK = 0;
    if (!keepMarks) this.marks.clear();
  }

  flash(strength = 0.8) {
    const el = this.flashEl;
    if (!el) return;
    const v = this.flashLimit.level(strength, this.flashSetting, performance.now());
    if (!(v > 0)) return;
    el.style.transition = 'none'; el.style.opacity = String(v);
    void el.offsetWidth;
    el.style.transition = 'opacity .35s ease-out'; el.style.opacity = '0';
  }

  splat(x, z, r, color) {
    const T = this.terrain;
    T.sample(x, z, _sample);
    if (!Number.isFinite(_sample.h) || _sample.h < (T.waterLevel || 0)) return;
    // (turned and stretched at random: looks only, no gameplay hangs on it)
    this.marks.add(x, z, r, color, Math.random() * 6.283, 0.7 + Math.random() * 0.5);
  }

  // ------------------------------------------------------------------ puffs of things
  fx(kind, x, y, z, n = 8, color = 0xffffff, size = 1, vx = 0, vz = 0) {
    const P = this.particles, B = this.puffs;
    switch (kind) {
      case 'leaves': P.emit(n, x, y, z, vx * 0.3, 0.6, vz * 0.3, 1.5 + size * 1.6, color, 2.4, 0.22, 2.2, FX.leaf, 1.3); break;
      case 'feathers': P.emit(n, x, y, z, vx * 0.3, 1.5, vz * 0.3, 3.5, color, 2.6, 0.14, 2.6, FX.leaf, 1.1); break;
      case 'blood':
        P.emit(n, x, y, z, vx * 0.45, 3.2, vz * 0.45, 6.5, color, 1.3, 1, 0.7);
        B.emit(Math.min(10, Math.ceil(n / 6)), x, y, z, vx * 0.2, 1, vz * 0.2, 2.5, 0x8a0c0c, 0.55, 0.2, 2, FX.puff, 0.7);
        break;
      case 'splat': case 'paint':
        if (n > 1) P.emit(n, x, y, z, 0, 2.6, 0, 5, color, 1.1, 1, 0.9);
        this.splat(x, z, Math.max(0.5, size * (kind === 'paint' ? 2.4 : 1)), color);
        break;
      case 'flame': B.emit(n, x, y, z, 0, 1.7, 0, 0.5 + size * 0.5, Math.random() < 0.5 ? 0xff7a14 : 0xffc21e, 0.6, -0.28, 1.2, FX.flame, Math.min(2.5, 0.7 + size * 0.35)); break;
      case 'smoke': B.emit(n, x, y, z, 0.6, 1.8, 0.2, 0.8, 0x3c3a38, 2.4, -0.1, 0.5, FX.smoke, 0.8); break;
      case 'steam': B.emit(n, x, y, z, 0, 2.2, 0, 1.5, 0xe8eef2, 1.3, -0.12, 0.8, FX.smoke, 0.7); break;
      case 'water': P.emit(n * 2, x, y, z, vx * 0.2, 4.5, vz * 0.2, 4.5, 0xcfe8ff, 1.2, 1, 0.6, FX.spray, 1.3); break;
      case 'geyser':
        P.emit(90, x, y, z, 0, 15, 0, 3.2, 0xe6f4ff, 1.8, 1, 0.25, FX.spray, 1.5);
        B.emit(14, x, y + 1, z, 0, 5, 0, 2.5, 0xe8eef2, 1.4, -0.05, 0.8, FX.smoke, 0.8);
        break;
      case 'sparks': P.emit(n, x, y, z, 0, 3, 0, 8, 0xffe060, 0.5, 1, 0.5, FX.spark); break;
      case 'glass': P.emit(n * 2, x, y, z, 0, 2.6, 0, 7, 0xdff6fa, 1.0, 1, 0.8, FX.glass, 0.9); break;
      case 'mud': P.emit(n, x, y, z, vx * 0.3, 3, vz * 0.3, 4.5, color, 1.2, 1, 1, FX.chip, 0.8); break;
      case 'dust': P.emit(n, x, y, z, 0, 1.2, 0, 1 + size * 2, color, 1.0, 0.5, 2); B.emit(Math.ceil(n / 5), x, y, z, 0, 0.8, 0, 1 + size * 1.5, color, 1.4, 0.05, 2.4, FX.dust, 0.7); break;
      case 'bats': P.emit(n, x, y + 0.6, z, 0, 4.5, 0, 6, 0x0c0c10, 2.2, -0.04, 0.6); break;
      case 'pop': for (let i = 0; i < 5; i++) P.emit(Math.ceil(n / 2), x, y + i * 0.3, z, 0, 3.5, 0, 7, PARTY[(Math.random() * PARTY.length) | 0], 1.6, 0.35, 1.6); break;
      case 'bees':
        P.emit(26, x, y + 0.4, z, 0, 0.6, 0, 3.5, 0xe8b81a, 3, 0, 0.6);
        this.bees = 7;
        break;
      case 'boom':
        this.blast(x, y, z, size);
        this.splat(x, z, Math.min(4.5, size * 0.6), 0x14110f);
        this.flash(0.45);
        break;
      case 'fireworks':
        for (let i = 0; i < 6; i++) this.later.push({ t: 0.35 + i * 0.4, x: x + (Math.random() - 0.5) * 14, y: y + 9 + Math.random() * 11, z: z + (Math.random() - 0.5) * 14, c: PARTY[i % PARTY.length] });
        P.emit(30, x, y, z, 0, 9, 0, 3, 0xffe060, 0.9, 0.3, 0.4, FX.spark);
        break;
      case 'flash': this.flash(0.85); break;
      default: P.emit(n, x, y, z, 0, 1.5, 0, 3, color, 1, 0.6, 1.5);
    }
  }

  // ------------------------------------------------------------------ a bang, in stages
  /**
   * An explosion of about r metres (a fuel drum 7, a car 6, the servo's tank 17), staged as the research doc's E1:
   * a core flash (0-60 ms), a fireball that rolls up white-hot to orange to soot (to 0.5 s), sparks and bits, a ring of
   * dust thrown out along the ground, then a column of smoke with embers drifting out of it (0.2-4 s), and a few fires
   * left burning. The light of it reaches the ground and the buildings around (render/flashLights.js).
   */
  blast(x, y, z, r = 6) {
    const P = this.particles, B = this.puffs;
    r = Math.max(2, Math.min(18, r));
    const k = r / 7, q = Math.sqrt(k);
    // the bang's light and its white core are a flash: none with Screen flashes off, none if one went off just now
    if (this.light(x, y + 1.5, z, 1, 0.62, 0.3, 10 * r * r, 4 * r, 0.7)) B.emit(3, x, y + 0.6, z, 0, 0.5, 0, 0.5, 0xfff0c8, 0.1, 0, 0, FX.flash, 3.4 * k);
    B.emit(Math.round(18 + 8 * k), x, y + 0.5, z, 0, 3 + k, 0, 4 + 2.5 * k, 0xff7a18, 0.85, -0.2, 2.6, FX.fire, 3.4 * q);
    B.emit(Math.round(8 + 4 * k), x, y + 0.8, z, 0, 2, 0, 1 + 2.5 * k, 0xffc23a, 0.55, -0.1, 3, FX.fire, 2.4 * q);
    P.emit(Math.round(30 + 15 * k), x, y + 0.5, z, 0, 6 + k, 0, 14 + 4 * k, 0xff9a30, 0.9, 1, 0.5, FX.spark, 1.2);
    P.emit(Math.round(12 + 8 * k), x, y + 0.5, z, 0, 7 + k, 0, 10 + 3 * k, 0x2a2622, 1.8, 1, 0.25, FX.chip, 1.8);
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * 6.283 + Math.random() * 0.3, c = Math.cos(a), s = Math.sin(a), v = 7 + 3 * k;
      B.emit(2, x + c * 0.8, y + 0.15, z + s * 0.8, c * v, 0.5, s * v, 1, 0xb5a68a, 1.5, 0, 2.4, FX.dust, 2.2 * q);
    }
    for (let i = 0; i < 9; i++) this.later.push({ t: 0.12 + i * 0.16, x, y: y + 1 + i * 0.5 * k, z, plume: true, n: 4, r, c: i < 3 ? 0x3a3532 : 0x2c2a28, s: 2.4 * q });
    this.later.push({ t: 0.35, x, y: y + 1.5, z, embers: true, n: 14 });
    this.later.push({ t: 1.1, x, y: y + 2.5, z, embers: true, n: 8 });
    const nb = Math.min(4, 1 + Math.round(k * 1.5));
    for (let i = 0; i < nb; i++) {
      const a = Math.random() * 6.283, d = (i ? 0.25 + Math.random() * 0.35 : 0) * r;
      this.burnAt(x + Math.cos(a) * d, z + Math.sin(a) * d, i ? 0.6 + Math.random() * 0.4 : 1.2 * q, 3 + Math.random() * 3 + (i ? 0 : 2));
    }
  }

  /** A fire left burning on the ground for t seconds, about r metres across (looks only). */
  burnAt(x, z, r, t) {
    const f = this.burns[this.burnNext]; this.burnNext = (this.burnNext + 1) % BURNS;
    f.x = x; f.z = z; f.y = this.terrain.heightAt(x, z); f.r = r; f.t = t; f.acc = 0;
  }

  /**
   * A flash of light at a world position (r, g, b 0..1, intensity, range m, seconds). It is a flash like the screen's:
   * scaled by the Screen flashes setting (0: none) and no more than three a second. True if it was lit.
   */
  light(x, y, z, r, g, b, intensity, range, life) {
    if (!this.lights) return false;
    const v = this.lightLimit.level(1, this.flashSetting, this.clock * 1000);
    if (!(v > 0)) return false;
    return this.lights.add(x, y, z, r, g, b, intensity * v, range, life) >= 0;
  }

  // ------------------------------------------------------------------ the tyre's own fire
  ignite(from, free = false) {
    const b = this.body;
    if (this.onFire || !b || b.submerged > 0.05 || (b.settling && !free)) return false;    // (not once the run is over)
    this.onFire = true; this.fireT = 0; this.ticks = 0; this.fires++;
    this.lamp.color.setHex(fireLamp(this.look));
    this.sfx.play('ignite', 1);
    if (free) return true;                 // (lit for you at the top of the night stage: no points for that)
    this.rig.addShake(0.3);
    if (this.hud && this.hud.toast) this.hud.toast('🔥 Tyre on fire!', 1500);
    if (this.score) this.score(AWARD_FIRE, 'fire' + this.fires);
    return true;
  }

  douse(quiet = false) {
    if (!this.onFire) return false;
    this.onFire = false;
    const b = this.body;
    if (b) this.puffs.emit(16, b.position.x, b.position.y, b.position.z, 0, 2.5, 0, 2, 0xe8eef2, 1.4, -0.1, 0.8, FX.smoke, 0.7);
    if (!quiet) { this.sfx.play('douse', 1); if (this.hud && this.hud.toast) this.hud.toast('Fire out', 1000); }
    return true;
  }

  /** Flames and smoke on a tyre at pos (radius R), for one frame. */
  flames(pos, R, dt, vel, look = this.look) {
    this.emitAcc += dt * 55;
    this.fxT += dt;
    const n = Math.floor(this.emitAcc); this.emitAcc -= n;
    const vx = vel ? vel.x * 0.35 : 0, vz = vel ? vel.z * 0.35 : 0;
    fireColours(look, this.fxT, _fire);          // (the look's colours: stock is the orange there always was)
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, h = (Math.random() - 0.3) * R * 1.5, d = R * (0.4 + Math.random() * 0.6);
      this.puffs.emit(1, pos.x + Math.cos(a) * d, pos.y + h, pos.z + Math.sin(a) * d, vx, 1.6, vz, 0.8, Math.random() < 0.45 ? _fire[0] : _fire[1], 0.5, -0.3, 1.4, FX.flame);
      if (i === 0 && Math.random() < 0.5) this.puffs.emit(1, pos.x, pos.y + R, pos.z, vx * 0.5, 1.5, vz * 0.5, 0.6, smokeColour(look, this.fxT, Math.floor(this.fxT * 4)), 1.8, -0.08, 0.5, FX.smoke, 0.7);
    }
  }

  // ------------------------------------------------------------------ events from the hill
  onEvent(type, d, mine = true) {
    // (once the run is over and the tyre is settling, nothing shoves it any more, nor says it did: TyreBody.settle)
    const sfx = this.sfx, rig = this.rig, b = mine && !(this.body && this.body.settling) ? this.body : null;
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
          sfx.play(d.snd === 'fireworks' ? 'fireworks' : 'boom', 1); rig.addShake(d.boom > 12 ? 2.2 : 1);
          if (this.haptics) this.haptics.play('boom', d.boom > 12 ? 1 : 0.6);
          if (this.timeFx) { this.timeFx.hitStop(110); if (d.boom > 12) this.timeFx.slowMo(0.4, 900); }
          if (d.boom > 12) {
            // the big one: a ring of fire, a column of smoke, bits of forecourt for the next few seconds
            this.flash(0.95);
            for (let k = 0; k < 14; k++) { const a = k / 14 * 6.283; this.puffs.emit(4, d.x + Math.cos(a) * d.boom * 0.5, d.y + 1, d.z + Math.sin(a) * d.boom * 0.5, Math.cos(a) * 5, 4, Math.sin(a) * 5, 3, k % 2 ? 0xff8a1e : 0xffd84a, 1.3, -0.1, 2.6, FX.fire, 1.6); }
            for (let k = 0; k < 6; k++) this.later.push({ t: 0.15 + k * 0.22, x: d.x + (Math.random() - 0.5) * 12, y: d.y + 4 + k * 3, z: d.z + (Math.random() - 0.5) * 12, c: k % 2 ? 0xff8a1e : 0x2c2a28, smoke: true });
            if (this.hud && this.hud.toast) this.hud.toast(d.toast || '💥 There goes the servo', 2200);
          }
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
          if (d.douse && mine) this.douse();          // (water puts it out, run over or not)
          if (b) {
            if (d.vy && b.velocity.y < d.vy) b.kick(0, d.vy - b.velocity.y, 0);
            if (d.slow) b.kick(b.velocity.x * (d.slow - 1), 0, b.velocity.z * (d.slow - 1));
            if (d.push > 0) {
              // a speed pad: more speed the way it is already going, up to the pad's cap (never a multiple: a row of them
              // does not run away)
              const vx = b.velocity.x, vz = b.velocity.z, v = Math.hypot(vx, vz), cap = d.cap > 0 ? d.cap : 40;
              if (v > 0.3 && v < cap) { const add = Math.min(d.push, cap - v); b.kick(vx / v * add, 0, vz / v * add); }
            }
            if (d.zip) this.zipOn(d.zip);
            if (d.camera && this.hud && this.hud.toast) this.hud.toast(`📸 ${Math.round((d.speed || 0) * 3.6)} km/h in a 50 zone`, 1800);
          }
        } else if (w === 'topple') { sfx.play('creak', 1); if (d.snd) sfx.play(d.snd, 0.8); }
        else if (w === 'collapse') {
          // a building caves in (world/props/wrecks.js): the creak, the crash of what it was made of, the thump
          sfx.play('creak', 1); if (d.snd) sfx.play(d.snd, 1); sfx.play('crunch', 1); sfx.thud(1);
          rig.addShake(1.1);
          if (this.haptics) this.haptics.play('boom', 0.8);
        }
        else if (w === 'thud') { sfx.thud(1); sfx.play('crunch', 1); rig.addShake(d.shake || 0.6); }
        else if (w === 'jack') {
          sfx.play('horn', 1); sfx.play('tank', 1); rig.addShake(d.shake || 0.8);
          if (mine && this.hud && this.hud.toast) this.hud.toast('🥛 Jack-knifed! That is a lot of milk', 2000);
        } else if (w === 'set') { if (sfx.cheer) sfx.cheer(true); if (mine && this.hud && this.hud.toast) this.hud.toast('🏏 HOWZAT!!', 1800); }
        else {
          if (d.snd) sfx.play(d.snd, w === 'smash' ? 1 : 0.7);
          if (w === 'smash') rig.addShake(0.3);
          if (w === 'smash' && d.douse && mine) this.douse();
          if (w === 'smash' && d.vy && b) {
            // down the hole and back out through the roof
            if (b.velocity.y < d.vy) b.kick(0, d.vy - b.velocity.y, 0);
            sfx.play('geyser', 1); rig.addShake(0.5);
            this.fx('mud', d.x, d.y + 1.5, d.z, 30, 0x5a4020, 1);
            if (this.hud && this.hud.toast) this.hud.toast('🚽 Out through the roof!', 1600);
          }
        }
        break;
      }
      case 'wireHit':
        if (!d.hot || this.zapT > 0) return false;
        // the hot wire bites
        this.zapT = 0.5;
        this.fx('sparks', d.x, d.y, d.z, 26, 0xffffff, 1);
        this.particles.emit(14, d.x, d.y, d.z, 0, 2, 0, 9, 0xbfe0ff, 0.35, 1, 0.4);
        sfx.play('zap', 1); rig.addShake(0.35);
        if (b) { b.kick(0, Math.max(0, 5.2 - Math.max(0, b.velocity.y)), 0); this.flash(0.22); }
        return false;                                   // (and it twangs like any other wire)
      case 'bullCharge': sfx.play('snort', 1); if (mine && this.hud && this.hud.toast) this.hud.toast('🐂 The bull has seen you', 1500); break;
      case 'bullHit':
        sfx.play('snort', 1); sfx.moo(); sfx.thud(1); rig.addShake(0.9);
        this.fx('dust', d.x, d.y - 0.5, d.z, 16, 0xb8ab90, 1.2);
        if (b) {
          // up and back the way the bull was going
          b.kick(d.hx * 11.5 - b.velocity.x, Math.max(0, 8 - b.velocity.y), d.hz * 11.5 - b.velocity.z);
          if (this.hud && this.hud.toast) this.hud.toast('🐂 Tossed!', 1500);
        }
        break;
      case 'magpie': sfx.play('warble', 0.7); break;
      case 'swoop':
        sfx.play('warble', 1); sfx.play('squawk', 0.8);
        if (mine && this.hud && this.hud.toast) this.hud.toast('🐦 Swooped! The magpie took 75 points', 1700);
        break;
      case 'possumStare':
        if (!this.stared) { this.stared = true; sfx.play('squeak', 0.7); if (mine && this.hud && this.hud.toast) this.hud.toast('👀 Possum in the headlights', 1600); }
        break;
      case 'looRun': sfx.play('yell', 1); if (mine && this.hud && this.hud.toast) this.hud.toast('🚽 Somebody was in there!', 1800); break;
      case 'animalFire': sfx.play('ignite', 0.8); if (d.kind === 'sheep') sfx.baa(); else sfx.play(ANIMAL_SND[d.kind] || 'squeak', 1); break;
      case 'bat':
        sfx.play('bong', 1); sfx.play('swish', 1); rig.addShake(0.8);
        if (b) { b.kick(d.kx, d.ky, d.kz); if (this.hud && this.hud.toast) this.hud.toast('🌬️ Batted by the turbine!', 1500); }
        break;
      case 'traffic':
        // (traffic.js) honk: a gentle bump, and the driver shoves the tyre out of the way; wreck: it blew up (the bang is
        // its own 'stuff' boom); fly: the driver thrown clear
        if (d.what === 'honk' && d.plane) {
          sfx.play('plane', 1); sfx.whoosh(1); sfx.thud(1); rig.addShake(1);
          if (b) { b.kick(d.kx, d.ky, d.kz); if (this.hud && this.hud.toast) this.hud.toast('✈️ CLIPPED BY THE TWIN OTTER!!', 2200); }
        } else if (d.what === 'honk' && d.train) {
          sfx.play('trainHorn', 1); sfx.thud(1); sfx.whoosh(1); rig.addShake(1);
          if (b) { b.kick(d.kx, d.ky, d.kz); if (this.hud && this.hud.toast) this.hud.toast('🚄 HIT BY THE BULLET TRAIN!!', 2200); }
        } else if (d.what === 'honk') {
          sfx.play('horn', 1); sfx.thud(0.6); rig.addShake(0.4);
          if (b) { b.kick(d.kx, d.ky, d.kz); if (this.hud && this.hud.toast) this.hud.toast(d.boat ? '📯 Toot toot! Shoved off by a boat' : '📯 Honk honk! Shoved off the road', 1500); }
        } else if (d.what === 'wreck') {
          sfx.play('horn', 0.7);
          if (mine && this.hud && this.hud.toast) this.hud.toast(d.boat ? `🚤 Sank the ${String(d.name || 'boat').toLowerCase()}!!` : `🚗 Blew up the ${String(d.name || 'car').toLowerCase()}!!`, 2200);
        } else if (d.what === 'fly') {
          sfx.play('yell', 1);
          if (mine && this.hud && this.hud.toast) this.hud.toast('🧑‍🌾 And the driver goes flying! (They are fine)', 2200);
        }
        break;
      case 'planeDown':
        sfx.play('tin', 1); sfx.play('boom', 0.6); rig.addShake(1);
        if (mine && this.hud && this.hud.toast) this.hud.toast('✈️ You shot down the top-dresser!!', 2400);
        break;
      case 'balloon':
        if (d.what === 'pop') { sfx.play('pop', 1); sfx.play('flap', 1); rig.addShake(0.6); if (mine && this.hud && this.hud.toast) this.hud.toast('🎈 Popped it!', 1600); }
        else { sfx.whoosh(0.8); sfx.play('yell', 0.8); if (mine && this.hud && this.hud.toast) this.hud.toast('🎈 And away it goes', 1600); }
        break;
      case 'ignite': if (mine) this.ignite(d.name); break;
      case 'burn': sfx.play(d.byTyre ? 'ignite' : 'crackle', 0.6); break;
      case 'treeFelled': sfx.play('timber', 1); rig.addShake(0.5); break;
      case 'treeDown': sfx.thud(1); rig.addShake(0.3); break;
      case 'possum': sfx.play('squeak', 1); break;
      case 'roast': sfx.play('sizzle', 1); break;
      case 'dogChase': sfx.play('bark', 1); break;
      case 'animalHit': if (d.kind === 'shorn') sfx.baa(); else sfx.play(ANIMAL_SND[d.kind] || 'squeak', 1); break;
      default:
        if (/Pop$/.test(type)) {
          sfx.play('splat', 1); rig.addShake(0.4);
          if (d.kind === 'sheep') sfx.baa(); else if (d.kind === 'cow') sfx.moo(); else sfx.play(ANIMAL_SND[d.kind] || 'squeak', 1);
        } else return false;
    }
    return true;
  }

  /** Hooked onto the flying fox: carried down the wire until it runs out. z: { x0, y0, z0, x1, y1, z1, sag, L } */
  zipOn(z) {
    const b = this.body;
    if (!b || this.zip || !z || b.settling) return;
    const sp = Math.hypot(b.velocity.x, b.velocity.z);
    this.zip = { z, u: 0.02, v: Math.min(16, Math.max(7, sp)), t: 0, fx: b.position.x, fy: b.position.y, fz: b.position.z };
    this.sfx.play('zip', 1);
    if (this.hud && this.hud.toast) this.hud.toast('🪢 Flying fox!', 1500);
  }

  _zip(dt) {
    const K = this.zip, Z = K.z, b = this.body;
    // the run is over on the wire: the carriage brakes (as hard as a settling tyre on the ground, ZIP_BRAKE), and once
    // all but stopped the tyre lets go and drops (never stopped dead in mid-air at speed)
    if (b.settling && K.v <= ZIP_LETGO) { this.zip = null; b.letGo(); return; }
    const R = this.spec ? this.spec.outerRadius : 0.4;
    const hyp = Math.hypot(Z.L, Z.y0 - Z.y1) || 1, dx = (Z.x1 - Z.x0) / Z.L, dz = (Z.z1 - Z.z0) / Z.L;
    // the wire's own slope where the tyre is (steeper at the top, because it sags)
    const slope = ((Z.y0 - Z.y1) + 4 * Z.sag * (1 - 2 * K.u)) / Z.L;
    if (b.settling) K.v = Math.max(0, K.v - ZIP_BRAKE * dt);
    else K.v = Math.max(5, Math.min(27, K.v + (9.81 * slope / Math.hypot(1, slope) - 0.012 * K.v * K.v) * dt));
    K.u += K.v * dt / hyp; K.t += dt;
    const u = Math.min(1, K.u);
    let x = Z.x0 + (Z.x1 - Z.x0) * u, z = Z.z0 + (Z.z1 - Z.z0) * u, y = Z.y0 + (Z.y1 - Z.y0) * u - 4 * Z.sag * u * (1 - u) - R - 0.75;
    y = Math.max(y, this.terrain.heightAt(x, z) + R + 0.1);
    // (swung up onto it over the first half second, not snapped)
    const k = Math.min(1, K.t / 0.5);
    if (k < 1) { x = K.fx + (x - K.fx) * k; y = K.fy + (y - K.fy) * k; z = K.fz + (z - K.fz) * k; }
    if (b.settling) b.carry(x, y, z, dx, dz, K.v); else b.warp(x, y, z, dx, dz, K.v);
    if (Math.random() < dt * 30) this.particles.emit(1, x, y + R + 0.75, z, 0, 0.5, 0, 2, 0xffe060, 0.3, 1, 0.4);
    if (K.u >= 0.975) {
      // the stop at the bottom: off it comes, with a flick
      this.zip = null;
      b.kick(0, 4, 0);
      this.sfx.play('ting', 1); this.rig.addShake(0.4);
    }
  }

  // the grass the burning tyre has been over: flames for a few seconds, a black line for the rest of the run
  _trail(dt, b) {
    const T = this.terrain, R = this.spec.outerRadius, p = b.position;
    if (Number.isFinite(this.lastX)) {
      const step = Math.hypot(p.x - this.lastX, p.z - this.lastZ);
      const gid = (b.ground && b.ground.id) || '';
      const low = p.y - R - T.heightAt(p.x, p.z) < 0.3;
      if (step < 4 && low && !NO_BURN.test(gid) && !this.zip) {
        this.trailD += step; this.trailM += step;
        if (this.trailD >= 1.7) {
          this.trailD = 0;
          if (this.trail.length >= TRAIL_MAX) this.trail.shift();
          const rand = this.rand;
          this.trail.push({ x: p.x + (rand() - 0.5) * 0.5, z: p.z + (rand() - 0.5) * 0.5, y: T.heightAt(p.x, p.z), t: 4.5 + rand() * 3.5 });
          if ((this.trailN++ & 1) === 0) this.splat(p.x, p.z, 1.0 + Math.random() * 0.5, 0x15120f);
        }
        if (this.trailM >= 40) { this.trailM -= 40; if (this.score && !b.settling) this.score(AWARD_TRAIL, 'trail' + this.trailN); }
      }
    }
    this.lastX = p.x; this.lastZ = p.z;
  }

  update(dt) {
    this.clock += dt;
    const b = this.body;
    if (this.zapT > 0) this.zapT -= dt;
    // fireworks going off overhead
    for (let i = this.later.length - 1; i >= 0; i--) {
      const f = this.later[i];
      if ((f.t -= dt) > 0) continue;
      if (f.smoke) this.puffs.emit(8, f.x, f.y, f.z, 0, 3, 0, 3.5, f.c, 2.4, -0.1, 1.2, f.c === 0x2c2a28 ? FX.smoke : FX.fire, 1.4);
      else if (f.plume) this.puffs.emit(f.n, f.x + (Math.random() - 0.5) * f.r * 0.3, f.y, f.z + (Math.random() - 0.5) * f.r * 0.3, 0.5, 2.6 + f.r * 0.12, 0.2, 1.2, f.c, 3.6, -0.07, 0.8, FX.smoke, f.s);
      else if (f.embers) this.particles.emit(f.n, f.x, f.y, f.z, 0, 2.5, 0, 5, 0xff9a3a, 2.2, -0.04, 1.1, FX.ember, 0.9);
      else {
        this.particles.emit(46, f.x, f.y, f.z, 0, 1, 0, 15, f.c, 1.5, 0.25, 1.4, FX.spark, 1.4);
        this.particles.emit(14, f.x, f.y, f.z, 0, 1, 0, 6, 0xffffff, 0.8, 0.2, 1.4, FX.spark, 1.4);
        this.light(f.x, f.y, f.z, (f.c >> 16 & 255) / 255, (f.c >> 8 & 255) / 255, (f.c & 255) / 255, 900, 60, 0.6);
      }
      this.later.splice(i, 1);
    }
    // the grass fire burns on whether or not the tyre is still alight
    if (this.trail.length) {
      let w = 0;
      for (const h of this.trail) { if ((h.t -= dt) > 0) this.trail[w++] = h; }
      this.trail.length = w;
      const n = Math.min(w, Math.ceil(dt * 75));
      for (let i = 0; i < n; i++) {
        const h = this.trail[(Math.random() * w) | 0];
        this.puffs.emit(1, h.x + (Math.random() - 0.5) * 0.8, h.y + 0.15 + Math.random() * 0.35, h.z + (Math.random() - 0.5) * 0.8, 0, 1.3, 0, 0.5, Math.random() < 0.5 ? 0xff7a14 : 0xffc21e, 0.5, -0.25, 1.2, FX.flame, 0.9 + Math.min(0.6, h.t * 0.15));
        if (Math.random() < 0.12) this.puffs.emit(1, h.x, h.y + 0.6, h.z, 0.4, 1.4, 0.2, 0.5, 0x3c3a38, 1.8, -0.08, 0.5, FX.smoke, 0.6);
      }
    }
    // what is still burning where something blew up (the biggest of them flickers light onto the ground around it)
    let big = null;
    for (let i = 0; i < BURNS; i++) {
      const f = this.burns[i];
      if (f.t <= 0) continue;
      f.t -= dt;
      const fade = Math.min(1, f.t / 1.5);
      if (!big || f.r * Math.min(1, f.t) > big.r * Math.min(1, big.t)) big = f;
      f.acc += dt * 26 * f.r * fade;
      const n = Math.floor(f.acc); f.acc -= n;
      for (let j = 0; j < n; j++) {
        this.puffs.emit(1, f.x + (Math.random() - 0.5) * f.r, f.y + 0.1 + Math.random() * 0.3 * f.r, f.z + (Math.random() - 0.5) * f.r, 0, 1.6, 0, 0.5, Math.random() < 0.5 ? 0xff7a14 : 0xffb21e, 0.6, -0.3, 1.2, FX.flame, 0.8 + 0.6 * f.r * fade);
        if (Math.random() < 0.15) this.puffs.emit(1, f.x, f.y + 0.6 * f.r + 0.4, f.z, 0.4, 1.6, 0.2, 0.5, 0x302d2a, 2.6, -0.08, 0.5, FX.smoke, 0.7 + 0.5 * f.r);
      }
    }
    // the biggest of them glows on the ground around it: one steady light that follows it and swells and sinks
    // slowly (a fresh flash every few frames would strobe: rule 16)
    {
      const c = this.clock, wobble = 0.12 * Math.min(1, this.flashSetting) * Math.sin(c * 4.1) * Math.sin(c * 2.3);
      const want = big ? 60 * big.r * Math.min(1, big.t / 1.5) * (1 + wobble) : 0;
      const a = 1 - Math.exp(-4 * dt), G = this.glowP;
      if (big && this.glowK < 0.5) { G.x = big.x; G.y = big.y + 1 + big.r * 0.5; G.z = big.z; this.glowR = 9 + 6 * big.r; }
      else if (big) { G.x += (big.x - G.x) * a; G.y += (big.y + 1 + big.r * 0.5 - G.y) * a; G.z += (big.z - G.z) * a; this.glowR += (9 + 6 * big.r - this.glowR) * a; }
      this.glowK += (want - this.glowK) * a;
      if (this.lights) this.lights.glow(G.x, G.y, G.z, 1, 0.5, 0.18, this.glowK > 0.5 ? this.glowK : 0, this.glowR);
    }
    if (this.lights) this.lights.update(dt);
    // the top-dresser's engine, when it is near
    const pl = this.props.extras && this.props.extras.plane;
    if (pl && pl.state === 'fly' && (this.planeT -= dt) <= 0) {
      this.planeT = 1.1;
      const c = this.rig && this.rig.camera ? this.rig.camera.position : (b ? b.position : null);
      if (c) { const d = Math.hypot(pl.x - c.x, pl.y - c.y, pl.z - c.z); if (d < 260) this.sfx.play('plane', Math.max(0.12, 1 - d / 260)); }
    }
    if (this.night) {
      // the only light on the hill
      if (b && this.onFire) {
        this.lamp.position.set(b.position.x, b.position.y + this.spec.outerRadius * 0.6 + 0.6, b.position.z);
        this.lamp.intensity = 150 * (0.85 + 0.3 * Math.random());
      } else if (this.lampHold > 0) {
        this.lampHold -= dt;
        this.lamp.intensity = 150 * (0.85 + 0.3 * Math.random());
      } else this.lamp.intensity *= Math.max(0, 1 - dt * 4);
    }
    if (b) {
      if (this.zip) this._zip(dt);
      if (this.onFire) {
        this.fireT += dt;
        this.flames(b.position, this.spec.outerRadius, dt, b.velocity);
        this._trail(dt, b);
        const gid = b.ground && b.ground.id;
        if (b.submerged > 0.08 || b.waterState || gid === 'water') this.douse();
        else if (this.score && !b.settling && Math.floor(this.fireT / 5) > this.ticks) { this.ticks++; this.score(AWARD_BURNING, `burn${this.fires}_${this.ticks}`); }
      } else { this.lastX = NaN; }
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
