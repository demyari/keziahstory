// TyreBody: full 3D rigid-body tyre/wheel for Tyre Roll: Awhitu. Owned by the physics agent.
//
// Model
//  - State: position, linear velocity, orientation quaternion, angular momentum L (world frame).
//    Axisymmetric inertia: axial Ia about the axle, diametral Id. omega = L/Id + (1/Ia - 1/Id)(L.u)u, so
//    gyroscopic precession / nutation (a leaning rolling tyre curves, a fast tyre resists falling, a slow one
//    wobbles down Euler's-disk style) come out of the equations rather than being scripted.
//  - Body frame: the AXLE IS LOCAL +Y (same as js/render/wheelMesh.js, so the mesh can copy body.quaternion).
//  - Fixed 1 kHz substeps, semi-implicit Euler, exact quaternion exponential for the rotation update.
//  - Shape: "rounded cylinder" = core cylinder (radius a = R - rs, half-width b = W/2 - rs) swept by a sphere of
//    radius rs (crown/shoulder radius). Ground contact uses the analytic lowest points of three tread circles
//    (shoulder, crown, shoulder) - no polygonal bumping - plus two sidewall rings (a continuous ring of springs
//    at 0.8 a on each side, integrated in closed form) so a tyre lying flat rests on its sidewall and settles
//    Euler's-disk style without pumping energy. The terrain is sampled once per substep under the contact.
//  - Normal force: tyre radial stiffness in series with ground stiffness (ground.stiffness x contact size),
//    damping chosen from the combined restitution (tyre restitution x ground restitution factor), soft
//    plastic "sinkage" layer for mud/sand, bump stop when the tyre bottoms onto the rim. No tension.
//  - Friction: regularised Coulomb at each contact point (v_reg = 0.1 m/s), mu = ground.mu x tyre rubber factor,
//    with an implicit-style cap so it can never reverse the slip within one substep.
//  - Rolling resistance torque (tyre Crr + ground.rollRes scaled by wheel size) x N x R about the axle,
//    pivot-scrub torque about the contact normal at low speed, ground.drag (1/s), quadratic air drag, light
//    spin damping.
//  - Water: buoyancy from the displaced volume (4 sample chunks around the tyre so it tips flat and floats
//    like a ring), quadratic + linear water drag, trapped air in a bare tyre slowly leaks out.
//  - Props: colliders from props.queryColliders (once per frame) handled by collide.js; penalty spring +
//    damper + friction; reports to collider.onContact(info) every substep in contact.
//
// Heading convention: heading/yaw 0 = rolling toward -Z (downhill); positive yaw turns toward -X
// (counter-clockwise seen from above, same as THREE's rotation.y).

import * as THREE from '../../vendor/three.module.min.js';
import { collideTyre } from './collide.js';
import { throwRelease } from './throw.js';

import { TUNING } from './tuning.js';

const G = 9.81;
const H = TUNING.substep;          // substep (s)
const MAX_FRAME = TUNING.maxFrame; // s per step() call

// Ground contact = 3 tread points (analytic lowest points of the two shoulder circles + crown circle), 4 extra
// crown points ahead/behind (engage only on concave ground: steps, gullies, terrace risers), each with its own
// terrain sample and local plane, plus 2 sidewall rings (continuous ring of springs, closed form) for lying flat.
// Tread points: for each angle (0 = lowest point, then the extras) a crown point and two shoulder points.
// Order per angle: crown first (it owns the terrain sample), then shoulders. At angle 0 the shoulders take their
// own samples (side slopes); at the extra angles they reuse the crown sample's local plane.
// Extra angles come per side, nearest first: [0, +a1, +a2.., -a1, -a2..]. Further-out angles are only sampled
// when the terrain at the previous one rises above the main contact plane (concave ground) - keeps sampling cheap.
const EXA = TUNING.crownExtraAngles.filter((x) => x > 0).sort((x, y) => x - y);
const ANG = [0, ...EXA, ...EXA.map((x) => -x)];
const TP_S = [], TP_A = [], TP_W = [], TP_FADE = [], TP_OWN = [], TP_GATE = [];
for (let j = 0; j < ANG.length; j++) {
  const wa = j === 0 ? 1 : TUNING.crownExtraWeight;
  const sideIdx = j === 0 ? -1 : (j - 1) % EXA.length;   // 0 = nearest extra on its side
  for (const sIdx of [1, 0, 2]) {           // crown, shoulder-, shoulder+
    TP_S.push(sIdx - 1); TP_A.push(ANG[j]); TP_W.push(TUNING.treadWeights[sIdx] * wa);
    TP_FADE.push(sIdx === 1 ? 0 : 1);
    TP_OWN.push(sIdx === 1 || j === 0 ? 1 : 0);
    TP_GATE.push(sIdx === 1 ? (j === 0 ? 0 : sideIdx === 0 ? 1 : 2) : 0); // 1 = first on a side, 2 = gated
  }
}
const TP_C = TP_A.map(Math.cos), TP_SN = TP_A.map(Math.sin);
const NTP = TP_S.length;

const NREC = 16;

function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
function dampingRatio(e) {
  const l = Math.log(clamp(e, 0.005, 0.95));
  return -l / Math.sqrt(Math.PI * Math.PI + l * l);
}
function planeFitPending(el) { return el < TUNING.ringFadeEl; }
function groundRestFactor(r) { return clamp(TUNING.restA + TUNING.restB * (r ?? 0.3), TUNING.restMin, 1.0); }

export class TyreBody {
  constructor(spec) {
    this.spec = spec;
    const R = spec.outerRadius, W = spec.width;
    this.R = R;
    this.W = W;
    this.m = spec.mass;
    this.Ia = spec.inertia.axial;
    this.Id = spec.inertia.diametral;
    this.rs = Math.min(spec.shoulderRadius ?? Math.min(W * 0.45, spec.sectionHeight * 0.3), W * 0.5 - 1e-4);
    this.a = R - this.rs;
    this.b = Math.max(0, W / 2 - this.rs);
    this.kt = spec.radialStiffness;
    this.eT = spec.restitution ?? 0.6;
    this.muT = spec.mu ?? 1;
    this.crr = spec.rollingResistance ?? 0.01;
    this.sh = spec.sectionHeight;
    const T = TUNING;
    this.kMax = T.stiffOmegaH * T.stiffOmegaH * this.m / (H * H);   // keeps omega*h <= stiffOmegaH per contact
    this.cMax = 0.5 * this.m / H;
    this.contactScale = 2 * Math.sqrt(W * R);    // metres of "contact" for ground.stiffness
    this.sizeRR = clamp(Math.sqrt(T.rrSizeRef / R), T.rrSizeMin, T.rrSizeMax);
    // ground contact pressure of this tyre (sets how far it sinks into soft ground)
    this.pContact = spec.solid ? T.solidContactPressure
      : spec.airtight ? spec.airPressureKPa * 1000 + T.carcassContactPressure
      : Math.max(T.bareContactPressureMin, (this.m * G) / (0.35 * W * R));
    this.sinkFrac = clamp(Math.pow(this.pContact / T.sinkRefPressure, T.sinkExp), T.sinkMinFrac, T.sinkMaxFrac);
    this.sinkRR = clamp(Math.pow(this.sinkFrac / T.rrSinkRef, T.rrSinkExp), T.rrSinkMin, T.rrSinkMax);
    this.bumpAt = spec.solid ? Infinity : this.sh * (spec.hasRim ? T.rimStrikeFrac : T.bareCollapseFrac);
    // broadside (face-on) air drag area: solid fraction of the disc (spoked / bare wheels are mostly hole)
    this.broadArea = Math.PI * R * R * (spec.broadsideSolidity ?? 1);
    // carcass ovalisation mode (renderer)
    this.floppy = spec.floppy || 0;
    this.ovalW = clamp(Math.sqrt(this.kt / (T.ovalMassFrac * (spec.tyreMass || this.m))), T.ovalFreqMin, T.ovalFreqMax);
    this.vol = spec.volume || { sealed: Math.PI * R * R * W * 0.5, trappedAir: 0 };
    this.rMid = ((spec.innerRadius ?? R * 0.6) + R) / 2;

    // public
    this.position = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.velocity = new THREE.Vector3();
    this.angularVelocity = new THREE.Vector3();
    this.axis = new THREE.Vector3(1, 0, 0);
    this.state = 'stopped';
    this.onEvent = null;
    this.stats = {};
    // live extras (handy for audio / camera / HUD)
    this.groundContact = false;
    this.ground = null;
    this.contactForce = 0;
    this.slipSpeed = 0;
    this.submerged = 0;
    this.waterState = null;  // 'floating' | 'sunk' | null (kept even after state becomes 'stopped')
    this.lean = 0;            // radians from upright (0 upright, pi/2 lying flat)
    // main ground contact for the renderer (updated every substep, never reallocated)
    //  p = point on the UNDISTURBED ground surface under the patch, n = ground normal there,
    //  deflection = tyre radial compression, sink = how far the ground itself yielded (soft layer + ground spring),
    //  so the squashed tread sits on the plane through p - n * sink.
    this.contact = { active: false, deflection: 0, sink: 0, nx: 0, ny: 1, nz: 0, px: 0, py: 0, pz: 0, force: 0 };
    this.oval = 0;            // carcass first ovalisation mode, + = squashed along ovalAxis (0 for rigid wheels)
    this.ovalAxis = new THREE.Vector3(0, 1, 0);
    this._ovalV = 0;
    this.simTime = 0;

    // scratch
    this._geom = { cx: 0, cy: 0, cz: 0, ux: 0, uy: 0, uz: 0, a: this.a, b: this.b, rs: this.rs, R };
    this._hit = { pen: 0, nx: 0, ny: 0, nz: 0, px: 0, py: 0, pz: 0, t: 0 };
    this._sample = { h: 0, nx: 0, ny: 1, nz: 0, ground: null, waterY: -Infinity };
    this._sample2 = { h: 0, nx: 0, ny: 1, nz: 0, ground: null, waterY: -Infinity };
    this._colliders = [];
    this._nCol = 0;
    this._info = {
      force: 0, impulse: 0, point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 0 }, relSpeed: 0, dt: H,
      tyreVelocity: { x: 0, y: 0, z: 0 }, tyreMass: this.m, body: this,
    };
    this._recs = [];
    for (let i = 0; i < NREC; i++) {
      this._recs.push({ col: null, active: false, nx: 0, ny: 0, nz: 0, last: -1, start: 0, J: 0, Jcap: Infinity, speed0: 0, reported: true, lastImpact: -10 });
    }
    this._tmpSticky = { active: false, nx: 0, ny: 0, nz: 0 };
    this._cpR = new Float64Array(NTP * 3); this._cpN = new Float64Array(NTP * 3);
    this._cpPen = new Float64Array(NTP); this._cpW = new Float64Array(NTP);
    this._tpPen = new Float64Array(NTP).fill(-1); this._tpN = new Float64Array(NTP * 3); this._tpHold = new Uint8Array(NTP);
    this._fitH = new Float64Array(16); this._fitX = new Float64Array(16); this._fitZ = new Float64Array(16);
    this._fit = { ok: false, cx: 0, cy: 0, cz: 0, ux: 0, uy: 0, uz: 0, gx: 0, gz: 0, h0: 0 };
    this._gCache = null;
    this.reset({ x: 0, y: R, z: 0 });
  }

  // ------------------------------------------------------------------------------------------------
  /** Place the body. quaternion default: upright, axle along +X (rolling toward -Z). */
  reset(position, quaternion, linearVelocity, angularVelocity) {
    const p = position || { x: 0, y: this.R, z: 0 };
    this.px = p.x; this.py = p.y; this.pz = p.z;
    if (quaternion) { this.qx = quaternion.x; this.qy = quaternion.y; this.qz = quaternion.z; this.qw = quaternion.w; }
    else { this.qx = 0; this.qy = 0; this.qz = -Math.SQRT1_2; this.qw = Math.SQRT1_2; }
    const ql = Math.hypot(this.qx, this.qy, this.qz, this.qw) || 1;
    this.qx /= ql; this.qy /= ql; this.qz /= ql; this.qw /= ql;
    const v = linearVelocity || { x: 0, y: 0, z: 0 };
    this.vx = v.x; this.vy = v.y; this.vz = v.z;
    const w = angularVelocity || { x: 0, y: 0, z: 0 };
    this._axis();
    const wu = w.x * this.ux + w.y * this.uy + w.z * this.uz;
    const d = this.Ia - this.Id;
    this.Lx = this.Id * w.x + d * wu * this.ux;
    this.Ly = this.Id * w.y + d * wu * this.uy;
    this.Lz = this.Id * w.z + d * wu * this.uz;
    this._omega();

    this.nX = 0; this.nY = 1; this.nZ = 0;     // last ground normal
    this.acc = 0;
    this.simTime = 0;
    this.trappedAir = this.vol.trappedAir || 0;
    this.origin = { x: p.x, z: p.z };
    this.contactTimer = 0; this.airTimer = 0; this.lastContactTime = 0;
    this.groundContact = false;
    this.ground = null; this._groundReported = null;
    this.state = 'flying';
    this._stoppedTimer = 0; this._stoppedFired = false;
    this._apex = 0; this._lastH = p.y - this.R; this._wasAirborne = false;
    this._lastSplash = -10; this._wasWet = false;
    this._slipMax = 0; this._nTread = 0; this._nSide = 0; this._sinceContact = 1;
    this._gCache = null;
    if (this.contact) { this.contact.active = false; this.contact.force = 0; this.contact.deflection = 0; this.contact.sink = 0; }
    this.oval = 0; this._ovalV = 0;
    if (this._tpPen) { this._tpPen.fill(-1); this._tpHold.fill(0); }
    if (this._fit) this._fit.ok = false;
    for (const r of this._recs) { r.col = null; r.active = false; r.last = -1; r.lastImpact = -10; r.reported = true; }
    this.stats = {
      distance: 0, maxSpeed: 0, maxHeightAboveGround: 0, airTime: 0, longestAir: 0, bounces: 0,
      speed: 0, airborne: false, heightAboveGround: 0, time: 0, impacts: 0,
    };
    this._sync();
  }

  /**
   * Launch helper. opts: { power 0..1, aimYaw (rad, added to heading), spin -1..1 (top(+)/back(-) spin),
   * lean (rad, + tilts the top toward the right), position (on the ground), heading (rad, 0 = toward -Z),
   * terrain (optional, to follow the slope), speed (optional m/s, overrides power) }.
   * Speed: up to 14 m/s for light wheels; heavier wheels limited by a ~700 J two-handed shove
   * (energy-limited, including rotational energy), floor 1.5 m/s at full power.
   */
  applyLaunch(opts = {}) {
    const power = clamp(opts.power ?? 0.7, 0, 1);
    const yaw = (opts.heading ?? 0) + (opts.aimYaw ?? 0);
    const lean = clamp(opts.lean ?? 0, -1.2, 1.2);
    const spin = clamp(opts.spin ?? 0, -1, 1);
    const pos = opts.position || { x: this.px, y: this.py - this.R, z: this.pz };
    let nx = 0, ny = 1, nz = 0;
    if (opts.terrain && opts.terrain.sample) {
      const s = opts.terrain.sample(pos.x, pos.z, this._sample);
      nx = s.nx; ny = s.ny; nz = s.nz;
    }
    // orientation: yaw about Y, then lean+base about Z (local Y axle -> world X)
    const th = -Math.PI / 2 - lean;
    const qz = Math.sin(th / 2), qwz = Math.cos(th / 2);
    const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2);
    // q = qYaw * qZ  with qYaw=(0,sy,0,cy), qZ=(0,0,qz,qwz)
    const q = { x: sy * qz, y: sy * qwz, z: cy * qz, w: cy * qwz };
    // direction of travel along the ground
    let dx = -Math.sin(yaw), dy = 0, dz = -Math.cos(yaw);
    const dn = dx * nx + dz * nz;
    dx -= dn * nx; dy -= dn * ny; dz -= dn * nz;
    const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
    const mEff = this.m + this.Ia / (this.R * this.R);
    const vCap = Math.max(TUNING.launchMinSpeed, Math.min(TUNING.launchMaxSpeed, Math.sqrt((2 * TUNING.launchEnergy) / mEff)));
    const speed = Number.isFinite(opts.speed) ? Math.max(0, opts.speed) : power * vCap;
    // centre: up the disc plane from the contact by a, plus rs vertically, minus a little static squash
    // axle after rotation, then 'up' = ground normal projected into the disc plane
    const aux = 2 * (q.x * q.y - q.w * q.z), auy = 1 - 2 * (q.x * q.x + q.z * q.z), auz = 2 * (q.y * q.z + q.w * q.x);
    const nu = nx * aux + ny * auy + nz * auz;
    let upx = nx - nu * aux, upy = ny - nu * auy, upz = nz - nu * auz;
    const ul = Math.hypot(upx, upy, upz) || 1; upx /= ul; upy /= ul; upz /= ul;
    const sink = Math.min(0.02, (this.m * G) / Math.max(1e3, this.kt) * 0.5);
    const c = {
      x: pos.x + upx * this.a + nx * this.rs,
      y: pos.y + upy * this.a + ny * this.rs - sink,
      z: pos.z + upz * this.a + nz * this.rs,
    };
    const v = { x: dx * speed, y: dy * speed, z: dz * speed };
    // rolling: spin about the (possibly leaned) axle with |omega| = v/R, sense from n x v; spin adds top/back spin
    const cx_ = ny * v.z - nz * v.y, cy_ = nz * v.x - nx * v.z, cz_ = nx * v.y - ny * v.x;
    const sgn = cx_ * aux + cy_ * auy + cz_ * auz >= 0 ? 1 : -1;
    const om = sgn * speed * (1 + 0.8 * spin) / this.R;
    const w = { x: aux * om, y: auy * om, z: auz * om };
    this.reset(c, q, v, w);
    this.origin = { x: pos.x, z: pos.z };
    this.state = 'rolling';
    return { speed, heading: yaw };
  }

  /**
   * Throw the wheel (see js/physics/throw.js for conventions and the human model).
   * opts = throw params { power, aimYaw, loft, tilt, yawOffset, spin, style } + { position (thrower's feet on the
   * ground = site.position), heading (site.heading), terrain }. Starts exactly from throwPose(...).
   * @returns {{speed:number, loft:number, releaseHeight:number}}
   */
  applyThrow(opts = {}) {
    const site = this._throwSite || (this._throwSite = { position: null, heading: 0 });
    site.position = opts.position || { x: this.px, y: this.py - this.R, z: this.pz };
    site.heading = opts.heading || 0;
    const r = throwRelease(this.spec, opts, site, opts.terrain || null, this._throwOut || (this._throwOut = {}));
    this.reset(r.position, r.quaternion, r.velocity, r.angularVelocity);
    this.origin = { x: site.position.x, z: site.position.z };
    this.state = r.onGround ? 'rolling' : 'flying';
    return { speed: r.speed, loft: r.loft, releaseHeight: r.releaseHeight };
  }

  // ------------------------------------------------------------------------------------------------
  _axis() {
    const { qx, qy, qz, qw } = this;
    this.ux = 2 * (qx * qy - qw * qz);
    this.uy = 1 - 2 * (qx * qx + qz * qz);
    this.uz = 2 * (qy * qz + qw * qx);
  }
  _omega() {
    const Lu = this.Lx * this.ux + this.Ly * this.uy + this.Lz * this.uz;
    const iD = 1 / this.Id, k = 1 / this.Ia - iD;
    this.wx = this.Lx * iD + k * Lu * this.ux;
    this.wy = this.Ly * iD + k * Lu * this.uy;
    this.wz = this.Lz * iD + k * Lu * this.uz;
  }

  _emit(type, data) {
    if (this.onEvent) { try { this.onEvent(type, data); } catch (e) { /* never let a listener kill physics */ } }
  }

  _groundParams(g) {
    if (this._gCache === g) return;
    this._gCache = g;
    const T = TUNING;
    const kg = Math.max(1e3, (g.stiffness ?? 1e6) * T.groundKScale * this.contactScale);
    let k = (this.kt * kg) / (this.kt + kg);
    if (k > this.kMax) k = this.kMax;
    this.kS = k;
    this.kG = kg;
    const e = this.eT * groundRestFactor(g.restitution);
    let c = 2 * dampingRatio(e) * Math.sqrt(k * this.m);
    if (c > this.cMax) c = this.cMax;
    this.cS = c;
    // soft layer: depth depends on the tyre's contact pressure (bike knifes in, bare/balloon tyre floats on top)
    this.sink = Math.max(0, g.sinkage || 0) * this.sinkFrac;
    this.kSoft = this.sink > 0 ? Math.min(k, (T.softSupport * this.m * G) / this.sink) : 0;
    this.cSoft = this.sink > 0 ? Math.min(this.cMax, 2 * Math.sqrt(this.kSoft * this.m)) : 0;
    this.muG = (g.mu ?? 0.6) * this.muT;
    this.rrTotal = this.crr + (g.rollRes || 0) * this.sizeRR * this.sinkRR;
    // vegetation drag as a force coefficient (N per m/s at full load share)
    this.dragF = (g.drag || 0) * T.vegRefMass * (this.W / T.vegRefWidth) * Math.sqrt(T.vegRefRadius / this.R);
  }

  // ------------------------------------------------------------------------------------------------
  /** Advance by one frame (dt seconds, capped at 0.05) in fixed 1 ms substeps. */
  step(dt, terrain, props) {
    if (!(dt > 0)) return;
    if (dt > MAX_FRAME) dt = MAX_FRAME;
    this.acc += dt;
    // broad phase once per frame
    this._nCol = 0;
    if (props && props.queryColliders) {
      const sp = Math.hypot(this.vx, this.vy, this.vz);
      const rad = this.R + this.W + 0.5 + sp * MAX_FRAME;
      this._colliders.length = 0;
      const n = props.queryColliders(this.px, this.pz, rad, this._colliders);
      this._nCol = typeof n === 'number' ? Math.min(n, this._colliders.length) : this._colliders.length;
    }
    let steps = 0;
    while (this.acc >= H && steps < 60) {
      this._substep(terrain);
      this.acc -= H;
      this.simTime += H;
      steps++;
    }
    if (steps >= 60) this.acc = 0;
    this._postFrame(dt, terrain);
    this._sync();
  }

  _substep(terrain) {
    const m = this.m;
    this._axis();
    this._omega();
    const ux = this.ux, uy = this.uy, uz = this.uz;
    const cx = this.px, cy = this.py, cz = this.pz;
    const vx = this.vx, vy = this.vy, vz = this.vz;
    const wx = this.wx, wy = this.wy, wz = this.wz;
    const a = this.a, b = this.b, rs = this.rs;

    let Fx = 0, Fy = -m * G, Fz = 0, Tx = 0, Ty = 0, Tz = 0;

    // ---- in-plane directions relative to the ground normal --------------------------------------------
    let nx = this.nX, ny = this.nY, nz = this.nZ;
    let nu = nx * ux + ny * uy + nz * uz;
    let ex = -nx + nu * ux, ey = -ny + nu * uy, ez = -nz + nu * uz;  // -n projected into the disc plane
    let el = Math.sqrt(ex * ex + ey * ey + ez * ez);
    const elRaw = el;
    if (el < 1e-3) {
      // lying flat: use a body-fixed in-plane direction (local +X) so the pattern rotates with the tyre
      const { qx, qy, qz, qw } = this;
      ex = 1 - 2 * (qy * qy + qz * qz); ey = 2 * (qx * qy + qw * qz); ez = 2 * (qx * qz - qw * qy);
      const d = ex * ux + ey * uy + ez * uz;
      ex -= d * ux; ey -= d * uy; ez -= d * uz;
      el = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1;
    }
    ex /= el; ey /= el; ez /= el;
    // f = u x e
    const fx = uy * ez - uz * ey, fy = uz * ex - ux * ez, fz = ux * ey - uy * ex;

    // ---- terrain sample under the contact (main plane: normal, ground type, water, sidewall rings) --------
    // (when lying flat the probe slides to the centre so the sampled plane does not swing around with the wobble)
    const pr = a * (elRaw >= 0.35 ? 1 : elRaw / 0.35);
    const probeIsCrown = pr === a && !planeFitPending(elRaw);
    const probeX = cx + pr * ex, probeZ = cz + pr * ez;
    const s = terrain.sample(probeX, probeZ, this._sample);
    const ground = s.ground || this._gCache || DEFAULT_GROUND;
    nx = s.nx; ny = s.ny; nz = s.nz;
    this.nX = nx; this.nY = ny; this.nZ = nz;
    let planeH = s.h;
    this._lastH = s.h;
    const waterLevel = terrain.waterLevel ?? 0;
    const pondDepth = TUNING.pondDepth;
    let surf = -Infinity;
    if (ground.isWater || s.h < waterLevel) {
      if (s.h < waterLevel) surf = waterLevel;
      else { surf = Number.isFinite(s.waterY) && s.waterY > s.h ? s.waterY : s.h; planeH = s.h - pondDepth; }
    }
    // lying (nearly) flat: the tyre spans its whole diameter of ground, so fit the contact plane to 4 samples
    // around the shoulder ring instead of trusting the local facet under the centre (crests, terrace edges)
    if (elRaw < TUNING.ringFadeEl) {
      // Lying (nearly) flat: least-squares plane through 16 samples under the face (12 at 0.85 a, 4 at 0.4 a),
      // raised to rest on the highest of them (a flat tyre sits on the tussock tops, not their average).
      // Cached while the tyre has not moved (lying tyres are mostly at rest).
      const fit = this._fit;
      const dc = Math.abs(cx - fit.cx) + Math.abs(cy - fit.cy) + Math.abs(cz - fit.cz);
      if (!fit.ok || dc > 0.01 || ux * fit.ux + uy * fit.uy + uz * fit.uz < 0.9999) {
        const s3 = this._sample2, hs = this._fitH, xs = this._fitX, zs = this._fitZ;
        let sh = 0, sxx = 0, szz = 0, sxz = 0, sxh = 0, szh = 0, sx = 0, sz = 0;
        for (let k = 0; k < 16; k++) {
          const inner = k >= 12, ang = inner ? (k - 12) * Math.PI / 2 + Math.PI / 4 : k * Math.PI / 6;
          const rr0 = (inner ? 0.45 : 1.0) * a, c0 = Math.cos(ang), s0 = Math.sin(ang);
          const X = rr0 * (c0 * ex + s0 * fx), Z = rr0 * (c0 * ez + s0 * fz);
          terrain.sample(cx + X, cz + Z, s3);
          hs[k] = s3.h; xs[k] = X; zs[k] = Z;
          sh += s3.h; sx += X; sz += Z; sxx += X * X; szz += Z * Z; sxz += X * Z; sxh += X * s3.h; szh += Z * s3.h;
        }
        const n16 = 16, hm = sh / n16, xm = sx / n16, zm = sz / n16;
        const Sxx = sxx - n16 * xm * xm, Szz = szz - n16 * zm * zm, Sxz = sxz - n16 * xm * zm;
        const Sxh = sxh - n16 * xm * hm, Szh = szh - n16 * zm * hm;
        const det = Sxx * Szz - Sxz * Sxz;
        fit.ok = det > 1e-9;
        if (fit.ok) {
          const gxN = (Szz * Sxh - Sxz * Szh) / det, gzN = (Sxx * Szh - Sxz * Sxh) / det;
          const hc = hm - gxN * xm - gzN * zm;
          let lift = 0;
          for (let k = 0; k < 16; k++) { const r = hs[k] - (hc + gxN * xs[k] + gzN * zs[k]); if (r > lift) lift = r; }
          fit.gx = gxN; fit.gz = gzN; fit.h0 = hc + lift;
        }
        fit.cx = cx; fit.cy = cy; fit.cz = cz; fit.ux = ux; fit.uy = uy; fit.uz = uz;
      }
      if (fit.ok) {
        const blend = 1 - elRaw / TUNING.ringFadeEl;   // fade in, so the plane does not jump at the threshold
        const fnx = -fit.gx, fnz = -fit.gz, il = 1 / Math.sqrt(fnx * fnx + 1 + fnz * fnz);
        const bx = nx + (fnx * il - nx) * blend, by = ny + (il - ny) * blend, bz = nz + (fnz * il - nz) * blend;
        const bl = 1 / Math.sqrt(bx * bx + by * by + bz * bz);
        nx = bx * bl; ny = by * bl; nz = bz * bl;
        const hFit = fit.h0 + fit.gx * (probeX - fit.cx) + fit.gz * (probeZ - fit.cz) - (s.h - planeH);
        planeH += (hFit - planeH) * blend;
        this.nX = nx; this.nY = ny; this.nZ = nz;
      }
    }
    const bedGround = ground;
    this._groundParams(bedGround);

    // ---- ground contact --------------------------------------------------------------------------------
    nu = nx * ux + ny * uy + nz * uz;
    const ne = nx * ex + ny * ey + nz * ez;
    const nP0 = nx * probeX + ny * planeH + nz * probeZ;
    const nc = nx * cx + ny * cy + nz * cz;
    const kS = this.kS, cS = this.cS, sink = this.sink, kSoft = this.kSoft, cSoft = this.cSoft, mu = this.muG;
    const kt = this.kt, bumpAt = this.bumpAt, vReg = TUNING.vReg, softRet = 1 - TUNING.softRebound;
    const mT = TUNING.tangentMassFrac * m;
    const fade = elRaw >= TUNING.shoulderFadeEl ? 1 : elRaw / TUNING.shoulderFadeEl;        // shoulder points hand over to the rings when flat
    const ar = TUNING.ringRadiusFrac * a;
    // sidewall rings take over from the shoulder points as the tyre lies down (|tilt| beyond ~73 deg)
    const ringW = elRaw >= TUNING.ringFadeEl ? 0 : 1 - elRaw / TUNING.ringFadeEl;
    const s2 = this._sample2;
    const ct = this.contact;
    // airborne shortcut: the lowest crown point (= the probe) is well clear of the ground and the shoulders
    // cannot be lower than it by more than b*|n.u| -> no tread contact this substep, skip the samples
    const treadFar = probeIsCrown && rs - ny * (cy + a * ey - planeH) < -(0.1 + b * Math.abs(nu));
    let skipAngle = false, sideOpen = true, cpx = 0, cpy = 0, cpz = 0, cnx = 0, cny = 1, cnz = 0;
    let mainF = 0, nTread = 0, nSide = 0, slipMax = 0, nTot = 0, treadSlip = 0, pivot = 0;
    // ---- pass 1: tread contact geometry (per-point terrain samples) ------------------------------------
    const cpR = this._cpR, cpN = this._cpN, cpPen = this._cpPen, cpW = this._cpW;
    let nCP = 0, dSum = 0;
    const tpPen = this._tpPen, tpN = this._tpN, tpHold = this._tpHold, facetCos = TUNING.facetCos, relaxK = H / TUNING.penRelax;
    if (treadFar) tpPen.fill(-1);
    else {
      for (let i = 0; i < NTP; i++) {
          // ---- tread point with its own terrain sample and local plane
          const isCrown = TP_S[i] === 0;
          if (isCrown) skipAngle = false; else if (skipAngle) { tpPen[i] = -1; continue; }
          const w = TP_W[i] * (TP_FADE[i] ? fade : 1);
          if (w <= 0) { tpPen[i] = -1; continue; }
          const sAx = TP_S[i] * b, co = TP_C[i], si = TP_SN[i];
          const qx = cx + sAx * ux + a * (co * ex + si * fx);
          const qy = cy + sAx * uy + a * (co * ey + si * fy);
          const qz = cz + sAx * uz + a * (co * ez + si * fz);
          let hb, lnx, lny, lnz;
          if (TP_OWN[i]) {
            const gate = TP_GATE[i];
            if (gate === 1) sideOpen = true;
            const planePen = nP0 - (nx * qx + ny * qy + nz * qz) + rs;
            // cheap rejects: far above the main plane, or a further-out point on a side that is not concave
            if (planePen < -0.25 - b || (gate === 2 && !sideOpen)) { if (isCrown && i > 0) skipAngle = true; tpPen[i] = -1; continue; }
            if (i === 0 && probeIsCrown) {
              hb = planeH; lnx = nx; lny = ny; lnz = nz;   // the probe sample IS the lowest crown point
            } else {
              terrain.sample(qx, qz, s2);
              hb = s2.h;
              if (s2.ground && s2.ground.isWater && s2.h >= waterLevel) hb -= pondDepth;
              lnx = s2.nx; lny = s2.ny; lnz = s2.nz;
            }
            if (isCrown) {
              cpx = qx; cpy = hb; cpz = qz; cnx = lnx; cny = lny; cnz = lnz;
              // keep sampling further out on this side only while the ground rises above the main plane
              if (gate > 0) sideOpen = (rs - lny * (qy - hb)) - planePen > TUNING.concaveGate;
            }
          } else {
            // shoulder at an extra angle: extrapolate the crown sample's local plane across the tread
            lnx = cnx; lny = cny; lnz = cnz;
            hb = cpy - (lnx * (qx - cpx) + lnz * (qz - cpz)) / lny;
          }
          let pen = rs - lny * (qy - hb);
          // facet switch guard: if this point's local plane turned sharply since the last substep (over a step
          // edge / riser crest) the geometric depth can jump by centimetres in 1 ms; a penalty spring would turn
          // that jump into energy. Let the depth grow only as fast as the point actually approaches the surface,
          // and relax the rest in over ~penRelax seconds (quasi-static: the wheel is eased up onto the step).
          // (a point that was not in contact last substep counts as a switch too: it must start from zero depth)
          const pPrev0 = tpPen[i], pPrev = pPrev0 >= 0 ? pPrev0 : 0;
          if (pen > 0 && (pPrev0 < 0 || tpHold[i] || lnx * tpN[i * 3] + lny * tpN[i * 3 + 1] + lnz * tpN[i * 3 + 2] < facetCos)) {
            const vpx = vx + wy * (qz - cz) - wz * (qy - cy), vpy = vy + wz * (qx - cx) - wx * (qz - cz), vpz = vz + wx * (qy - cy) - wy * (qx - cx);
            const appr = -(vpx * lnx + vpy * lny + vpz * lnz);
            const allowed = pPrev + (appr > 0 ? appr * H : 0) + 0.0001;
            if (pen > allowed) {
              const relaxed = pPrev + (pen - pPrev) * relaxK;
              pen = allowed > relaxed ? allowed : relaxed;
              tpHold[i] = 1;            // keep easing in until the hidden depth is gone
            } else tpHold[i] = 0;
          }
          if (pen <= 0) { tpPen[i] = -1; tpHold[i] = 0; continue; }
          tpN[i * 3] = lnx; tpN[i * 3 + 1] = lny; tpN[i * 3 + 2] = lnz;
          tpPen[i] = pen;
          // contact point on the (undisturbed) ground surface, relative to the centre
          const back = rs - pen;
          const k3 = nCP * 3;
          cpR[k3] = qx - back * lnx - cx; cpR[k3 + 1] = qy - back * lny - cy; cpR[k3 + 2] = qz - back * lnz - cz;
          cpN[k3] = lnx; cpN[k3 + 1] = lny; cpN[k3 + 2] = lnz;
          cpPen[nCP] = pen; cpW[nCP] = w; nCP++;
          dSum += w * (pen < 0.002 ? pen / 0.002 : 1);
      }
    }
    // patch normalisation: when more tread points touch than an upright patch (weights summing past 1: concave
    // ground, steps, deep landings) the tyre's stiffness is shared among them instead of adding up; a lone point
    // (a step edge, a tussock) still gets its full share.
    const invD = dSum > 1 ? 1 / dSum : 1;
    const iIa = 1 / this.Ia, iId = 1 / this.Id, kCapBase = 0.25 / (H * H);

    // ---- pass 2: forces (tread points, then the two sidewall rings) ------------------------------------
    for (let i = 0; i < nCP + 2; i++) {
      let rx, ry, rz, F, cd, w, pen, soft, lnx, lny, lnz, defl;
      if (i < nCP) {
        const k3 = i * 3;
        rx = cpR[k3]; ry = cpR[k3 + 1]; rz = cpR[k3 + 2];
        lnx = cpN[k3]; lny = cpN[k3 + 1]; lnz = cpN[k3 + 2];
        pen = cpPen[i];
        w = cpW[i] * invD;
        // stability: cap this point's stiffness by the EFFECTIVE mass it sees (lever arm through the inertia)
        const tx_ = ry * lnz - rz * lny, ty_ = rz * lnx - rx * lnz, tz_ = rx * lny - ry * lnx;
        const tu = tx_ * ux + ty_ * uy + tz_ * uz, t2 = tx_ * tx_ + ty_ * ty_ + tz_ * tz_;
        const mEff = 1 / (1 / m + tu * tu * iIa + (t2 - tu * tu) * iId);
        const kPt = kS * w, kCap = kCapBase * mEff;
        const lam = kPt > kCap ? kCap / kPt : 1;
        F = sink > 0 ? (pen > sink ? kS * (pen - sink) : 0) : kS * pen;
        defl = F / kt;                                  // tyre's own share of the compression
        if (defl > bumpAt) F += TUNING.rimStrikeGain * kt * (defl - bumpAt);   // rim strike / carcass collapse
        F *= w * lam;
        soft = sink > 0 ? kSoft * (pen < sink ? pen : sink) * w : 0;
        cd = (sink > 0 && pen <= sink ? 0 : cS) * w * Math.sqrt(lam);
      } else {
        // ---- sidewall ring (lying flat), closed-form ring of springs against the main plane
        if (ringW <= 0) continue;
        const sAx = (i === nCP ? -1 : 1) * b;
        const A = -ar * ne;                             // >= 0
        const p0 = nP0 - (nc + sAx * nu) + rs;
        if (p0 + A <= 0) continue;
        let al = Math.PI, sa = 0;
        if (p0 < A) { al = Math.acos(-p0 / A); sa = Math.sin(al); }
        const kR = kS * ringW;
        const Fs = (kR / Math.PI) * (p0 * al + A * sa);
        if (Fs <= 0) continue;
        const Mm = (kR * ar / Math.PI) * (p0 * sa + A * (al / 2 + Math.sin(2 * al) / 4));
        const d = Mm / Fs;
        w = ringW * al / Math.PI;
        pen = p0 + (ar > 0 ? A * d / ar : 0); if (pen < 0) pen = 0;
        lnx = nx; lny = ny; lnz = nz;
        rx = sAx * ux + d * ex - rs * nx + pen * nx;
        ry = sAx * uy + d * ey - rs * ny + pen * ny;
        rz = sAx * uz + d * ez - rs * nz + pen * nz;
        F = Fs;
        defl = pen * kS / kt;
        cd = cS * w;
        soft = 0;
      }
      // main contact for the renderer = the deepest point (tracked even while the damper has the force at 0:
      // a rebounding tyre is still squashed)
      if (pen > mainF) {
        mainF = pen;
        // tyre's own compression: spring share of the (series) compression beyond the soft layer
        const dTy = defl < pen ? defl : pen;
        ct.deflection = dTy; ct.sink = pen - dTy;
        ct.nx = lnx; ct.ny = lny; ct.nz = lnz;
        ct.px = cx + rx; ct.py = cy + ry; ct.pz = cz + rz;
      }
      const pvx = vx + wy * rz - wz * ry, pvy = vy + wz * rx - wx * rz, pvz = vz + wx * ry - wy * rx;
      const vn = pvx * lnx + pvy * lny + pvz * lnz;
      const penRate = -vn;
      if (soft > 0) {
        // soft plastic layer (mud, sand, turf): compresses with heavy damping, gives little back
        F += soft * (1 - softRet * 0.5 * (1 - Math.tanh(penRate * 20)));
        if (penRate > 0 && pen < sink) F += cSoft * w * penRate;
      }
      F += cd * penRate;
      if (F <= 0) continue;
      // friction
      const tx = pvx - vn * lnx, ty = pvy - vn * lny, tz = pvz - vn * lnz;
      const vt = Math.sqrt(tx * tx + ty * ty + tz * tz);
      let fxT = 0, fyT = 0, fzT = 0;
      if (vt > 1e-9) {
        let Ft = mu * F;
        const lin = Ft * vt / vReg;
        if (lin < Ft) Ft = lin;
        const cap = w * mT * vt / H * 0.5;
        if (cap < Ft) Ft = cap;
        const k = -Ft / vt;
        fxT = tx * k; fyT = ty * k; fzT = tz * k;
      }
      const fX = F * lnx + fxT, fY = F * lny + fyT, fZ = F * lnz + fzT;
      Fx += fX; Fy += fY; Fz += fZ;
      Tx += ry * fZ - rz * fY; Ty += rz * fX - rx * fZ; Tz += rx * fY - ry * fX;
      nTot += F;
      if (i < nCP) { nTread += F; treadSlip += vt * F; } else { nSide += F; pivot += F * w; }
      if (vt > slipMax) slipMax = vt;
    }
    ct.active = mainF > 0;
    ct.force = nTot;
    if (!ct.active) { ct.deflection = 0; ct.sink = 0; }
    if (pivot > 0) {
      // ring contact spinning about the normal (tyre spinning flat on its side): friction torque mu N r
      const wn = wx * nx + wy * ny + wz * nz;
      let tq = mu * pivot * ar * 0.8 * clamp(wn * ar / vReg, -1, 1);
      const capT = 0.5 * this.Id * Math.abs(wn) / H;
      if (Math.abs(tq) > capT) tq = Math.sign(tq) * capT;
      Tx -= tq * nx; Ty -= tq * ny; Tz -= tq * nz;
      // rolling resistance of the sidewall ring as it rolls around its edge (kills Euler's-disk wobble)
      const tX = wx - wn * nx, tY = wy - wn * ny, tZ = wz - wn * nz;
      const wt = Math.sqrt(tX * tX + tY * tY + tZ * tZ);
      if (wt > 1e-6) {
        let tr = TUNING.ringRollRes * this.rrTotal * pivot * ar * Math.min(1, wt / 0.5);
        const capR = 0.5 * this.Id * wt / H;
        if (tr > capR) tr = capR;
        Tx -= tr * tX / wt; Ty -= tr * tY / wt; Tz -= tr * tZ / wt;
      }
    }
    const lyingness = Math.abs(nu);
    if (nTread > 0) {
      // rolling resistance about the axle, fading out as the tyre lies down
      const wu = wx * ux + wy * uy + wz * uz;
      const rr = this.rrTotal * nTread * this.R * (1 - lyingness) * clamp(wu * this.R / 0.05, -1, 1);
      Tx -= rr * ux; Ty -= rr * uy; Tz -= rr * uz;
      // pivot scrub about the normal (contact patch twisting), mostly at low speed
      const wn = wx * nx + wy * ny + wz * nz;
      const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
      const sc = mu * nTread * this.W * TUNING.pivotScrub * clamp(wn / 0.5, -1, 1) / (1 + sp / 0.5);
      Tx -= sc * nx; Ty -= sc * ny; Tz -= sc * nz;
    }
    if (nTot > 0) {
      // ground drag (long grass, scrub): deceleration per unit speed
      if (this.dragF > 0) {
        const share = Math.min(1, nTot / (m * G));
        let k = this.dragF * share / m; if (k * H > 0.5) k = 0.5 / H;   // as a deceleration rate, capped for stability
        Fx -= k * m * vx; Fy -= k * m * vy; Fz -= k * m * vz;
        const Tk = k * 0.3 * this.Ia;
        Tx -= Tk * wx; Ty -= Tk * wy; Tz -= Tk * wz;
      }
      this.ground = bedGround;
      this._sinceContact = 0;
    } else {
      this._sinceContact += H;
    }
    // carcass ovalisation (1-DOF damped mode driven by the contact load; renderer only for now)
    if (this.floppy > 0) {
      const T = TUNING, w0 = this.ovalW;
      const target = T.ovalGain * this.floppy * nTot / (kt * this.R);
      this._ovalV += (w0 * w0 * (target - this.oval) - 2 * T.ovalZeta * w0 * this._ovalV) * H;
      this.oval += this._ovalV * H;
      if (this.oval > T.ovalMax) { this.oval = T.ovalMax; if (this._ovalV > 0) this._ovalV = 0; }
      else if (this.oval < -T.ovalMax) { this.oval = -T.ovalMax; if (this._ovalV < 0) this._ovalV = 0; }
      if (nTot > 0.3 * m * G) { this._oax = ct.nx; this._oay = ct.ny; this._oaz = ct.nz; }
    }
    this.contactForce = nTot;
    this._nTread = nTread; this._nSide = nSide;
    this.slipSpeed = nTread > 0 ? treadSlip / nTread : slipMax;

    // ---- air drag -----------------------------------------------------------------------------------
    const sp2 = vx * vx + vy * vy + vz * vz;
    if (sp2 > 1e-6) {
      const spd = Math.sqrt(sp2);
      const uv = Math.abs(ux * vx + uy * vy + uz * vz) / spd;
      const edge = 2 * this.R * this.W;
      const area = edge + uv * Math.max(0, this.broadArea - edge);
      const k = 0.5 * TUNING.rhoAir * (this.spec.dragCd ?? 0.9) * area * spd;
      Fx -= k * vx; Fy -= k * vy; Fz -= k * vz;
    }
    {
      const ks = TUNING.spinDampAxial * this.Ia + TUNING.spinDampDiam * this.Id;
      Tx -= ks * wx; Ty -= ks * wy; Tz -= ks * wz;
    }

    // ---- water -----------------------------------------------------------------------------------------
    let wet = 0;
    if (surf > -Infinity && cy - this.R - this.W < surf) {
      const V = (this.vol.sealed || 0) + this.trappedAir;
      const rho = (ground.density || 1025);
      const rM = this.rMid, halfSh = this.sh * 0.5, halfW = this.W * 0.5, uyA = Math.abs(uy);
      for (let i = 0; i < 4; i++) {
        // radial dir d and tangent t for the 4 chunks: +e, -e, +f, -f
        let dx, dy, dz;
        if (i === 0) { dx = ex; dy = ey; dz = ez; } else if (i === 1) { dx = -ex; dy = -ey; dz = -ez; }
        else if (i === 2) { dx = fx; dy = fy; dz = fz; } else { dx = -fx; dy = -fy; dz = -fz; }
        const tyy = uz * dx - ux * dz;          // y of t = u x d
        const pyI = cy + rM * dy;
        const hv = halfSh * Math.abs(dy) + halfW * uyA + 0.7 * rM * Math.abs(tyy) + 0.01;
        let frac = (surf - pyI + hv) / (2 * hv);
        if (frac <= 0) continue;
        if (frac > 1) frac = 1;
        wet += frac * 0.25;
        const Fb = rho * G * V * 0.25 * frac;
        const rx = rM * dx, rz = rM * dz;
        Fy += Fb;
        Tx += -rz * Fb; Tz += rx * Fb;          // r x (0,Fb,0)
      }
      if (wet > 0) {
        const spd = Math.sqrt(sp2);
        const uv = spd > 1e-6 ? Math.abs(ux * vx + uy * vy + uz * vz) / spd : 0;
        const area = 2 * this.R * this.W + uv * (Math.PI * this.R * this.R - 2 * this.R * this.W);
        let k = wet * (0.5 * rho * TUNING.waterCd * area * spd + m * (TUNING.waterLinear + (ground.drag || 0)));
        if (k * H > 0.5 * m) k = 0.5 * m / H;
        Fx -= k * vx; Fy -= k * vy; Fz -= k * vz;
        const wm = Math.sqrt(wx * wx + wy * wy + wz * wz);
        let kr = wet * (0.15 * rho * Math.pow(this.R, 4) * this.W * wm + 0.8 * this.Ia);
        if (kr * H > 0.5 * this.Id) kr = 0.5 * this.Id / H;
        Tx -= kr * wx; Ty -= kr * wy; Tz -= kr * wz;
        // harbour chop: a small rocking torque about the in-plane horizontal so a floating tyre
        // does not balance upright forever (an upright floating ring is an unstable equilibrium)
        const chop = TUNING.waterChop * m * G * rM * wet * Math.sin(1.7 * this.simTime + 0.6);
        Tx += chop * fx; Ty += chop * fy; Tz += chop * fz;
        if (this.trappedAir > 0 && wet > 0.2) this.trappedAir *= 1 - H / (this.spec.trappedAirLeakTime || 90);
      }
    }
    if (wet > 0 && !this._wasWet) {
      const spd = Math.sqrt(sp2);
      if (this.simTime - this._lastSplash > 0.5 && spd > 0.3) {
        this._lastSplash = this.simTime;
        this._emit('splash', { speed: spd, position: { x: cx, y: surf, z: cz } });
      }
    }
    this._wasWet = wet > 0;
    this.submerged = wet;

    // ---- props -------------------------------------------------------------------------------------------
    if (this._nCol > 0) {
      const T = this._collide(Fx, Fy, Fz);
      Fx = T[0]; Fy = T[1]; Fz = T[2]; Tx += T[3]; Ty += T[4]; Tz += T[5];
    }

    // ---- integrate (semi-implicit Euler) ------------------------------------------------------------------
    const im = H / m;
    this.vx = vx + Fx * im; this.vy = vy + Fy * im; this.vz = vz + Fz * im;
    this.Lx += Tx * H; this.Ly += Ty * H; this.Lz += Tz * H;
    this.px = cx + this.vx * H; this.py = cy + this.vy * H; this.pz = cz + this.vz * H;
    this._omega();
    const ox = this.wx, oy = this.wy, oz = this.wz;
    const om = Math.sqrt(ox * ox + oy * oy + oz * oz);
    if (om > 1e-12) {
      const half = 0.5 * om * H, sn = Math.sin(half) / om, cs = Math.cos(half);
      const rx = ox * sn, ry = oy * sn, rz = oz * sn;
      const { qx, qy, qz, qw } = this;
      // q' = r * q
      let nqw = cs * qw - rx * qx - ry * qy - rz * qz;
      let nqx = cs * qx + rx * qw + ry * qz - rz * qy;
      let nqy = cs * qy - rx * qz + ry * qw + rz * qx;
      let nqz = cs * qz + rx * qy - ry * qx + rz * qw;
      const ql = 1 / Math.sqrt(nqx * nqx + nqy * nqy + nqz * nqz + nqw * nqw);
      this.qx = nqx * ql; this.qy = nqy * ql; this.qz = nqz * ql; this.qw = nqw * ql;
    }
  }

  // ------------------------------------------------------------------------------------------------
  _findRec(col) {
    let free = null, oldest = null;
    for (let i = 0; i < NREC; i++) {
      const r = this._recs[i];
      if (r.col === col) return r;
      if (!r.active && (free === null || r.last < free.last)) free = r;
      if (oldest === null || r.last < oldest.last) oldest = r;
    }
    const r = free || oldest;
    r.col = col; r.active = false; r.last = -1; r.lastImpact = -10; r.reported = true; r.J = 0;
    return r;
  }

  _collide(Fx, Fy, Fz) {
    const out = this._colOut || (this._colOut = [0, 0, 0, 0, 0, 0]);
    let Tx = 0, Ty = 0, Tz = 0;
    const g = this._geom;
    g.cx = this.px; g.cy = this.py; g.cz = this.pz; g.ux = this.ux; g.uy = this.uy; g.uz = this.uz;
    const hit = this._hit, m = this.m, now = this.simTime;
    for (let i = 0; i < this._nCol; i++) {
      const c = this._colliders[i];
      if (!c || c.broken) continue;
      let rec = null;
      for (let j = 0; j < NREC; j++) if (this._recs[j].col === c) { rec = this._recs[j]; break; }
      if (rec && rec.active && now - rec.last > 0.05) this._endContact(rec);
      let sticky = null;
      if (c.type === 'wire') { sticky = rec || this._tmpSticky; if (!rec) sticky.active = false; }
      if (!collideTyre(g, c, hit, sticky)) continue;
      if (!rec) rec = this._findRec(c);
      const mat = c.material || {};
      const nX = hit.nx, nY = hit.ny, nZ = hit.nz;
      const rx = hit.px - this.px, ry = hit.py - this.py, rz = hit.pz - this.pz;
      const pvx = this.vx + this.wy * rz - this.wz * ry;
      const pvy = this.vy + this.wz * rx - this.wx * rz;
      const pvz = this.vz + this.wx * ry - this.wy * rx;
      const vn = pvx * nX + pvy * nY + pvz * nZ;
      const penRate = -vn;
      const M = c.mass;
      const finite = Number.isFinite(M) && M > 0;
      const mRed = finite ? (m * M) / (m + M) : m;
      let k, cd;
      if (c.type === 'wire') {
        k = c.stiffness ?? mat.stiffness ?? 1500;
        cd = c.damping ?? mat.damping ?? 2 * 0.15 * Math.sqrt(k * mRed);
      } else {
        const kc = mat.stiffness ?? c.stiffness ?? 5e5;
        k = (kc * this.kt) / (kc + this.kt);
        const e = clamp(this.eT * (0.35 + 1.3 * (mat.restitution ?? c.restitution ?? 0.3)), 0.02, 0.9);
        cd = 2 * dampingRatio(e) * Math.sqrt(k * mRed);
      }
      if (k > this.kMax) k = this.kMax;
      if (cd > this.cMax) cd = this.cMax;
      let F = k * hit.pen + cd * penRate;
      if (F <= 0) { rec.last = now; continue; }
      // new contact?
      if (!rec.active) {
        rec.active = true; rec.start = now; rec.J = 0; rec.speed0 = Math.max(0, penRate);
        const e = clamp(mat.restitution ?? 0.3, 0, 1);
        rec.Jcap = finite ? (1 + e) * mRed * Math.max(0.5, penRate) + mRed * G * 0.5 : Infinity;
        if (now - rec.lastImpact > 0.3) { rec.reported = false; rec.lastImpact = now; }
        if (c.type === 'wire') { rec.nx = nX; rec.ny = nY; rec.nz = nZ; }
      }
      rec.last = now;
      // finite-mass colliders: stop pushing once a momentum-conserving collision impulse has been delivered
      if (finite && rec.J >= rec.Jcap) F = 0;
      const muc = (mat.mu ?? c.mu ?? 0.5) * this.muT;
      let tx = pvx - vn * nX, ty = pvy - vn * nY, tz = pvz - vn * nZ;
      const vt = Math.sqrt(tx * tx + ty * ty + tz * tz);
      let fx = F * nX, fy = F * nY, fz = F * nZ;
      if (vt > 1e-9 && F > 0) {
        let Ft = muc * F;
        const lin = Ft * vt / TUNING.vReg; if (lin < Ft) Ft = lin;
        const cap = 0.2 * m * vt / H; if (cap < Ft) Ft = cap;
        fx -= tx / vt * Ft; fy -= ty / vt * Ft; fz -= tz / vt * Ft;
      }
      Fx += fx; Fy += fy; Fz += fz;
      Tx += ry * fz - rz * fy; Ty += rz * fx - rx * fz; Tz += rx * fy - ry * fx;
      rec.J += F * H;
      if (c.onContact) {
        const info = this._info;
        info.force = F; info.impulse = F * H; info.dt = H; info.relSpeed = penRate;
        info.point.x = hit.px; info.point.y = hit.py; info.point.z = hit.pz;
        // normal: direction the COLLIDER is pushed (from tyre into collider)
        info.normal.x = -nX; info.normal.y = -nY; info.normal.z = -nZ;
        info.tyreVelocity.x = this.vx; info.tyreVelocity.y = this.vy; info.tyreVelocity.z = this.vz;
        info.penetration = hit.pen;
        info.collider = c;
        try { c.onContact(info); } catch (e) { /* ignore listener errors */ }
      }
      if (!rec.reported && now - rec.start >= 0.06) this._reportImpact(rec);
    }
    out[0] = Fx; out[1] = Fy; out[2] = Fz; out[3] = Tx; out[4] = Ty; out[5] = Tz;
    return out;
  }

  _endContact(rec) {
    rec.active = false;
    if (!rec.reported) this._reportImpact(rec);
  }

  _reportImpact(rec) {
    rec.reported = true;
    this.stats.impacts++;
    const c = rec.col;
    this._emit('impact', { collider: c, impulse: rec.J, speed: rec.speed0, kind: c && c.kind, name: c && c.name, id: c && c.id });
  }

  // ------------------------------------------------------------------------------------------------
  _postFrame(dt, terrain) {
    // close contacts that ended
    for (let i = 0; i < NREC; i++) {
      const r = this._recs[i];
      if (r.active && this.simTime - r.last > 0.05) this._endContact(r);
    }
    const st = this.stats;
    const vx = this.vx, vy = this.vy, vz = this.vz;
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
    st.speed = speed;
    st.time = this.simTime;
    if (speed > st.maxSpeed) st.maxSpeed = speed;
    st.distance = Math.hypot(this.px - this.origin.x, this.pz - this.origin.z);
    // height of tyre bottom above the terrain below the centre
    const hT = terrain.heightAt ? terrain.heightAt(this.px, this.pz) : this._lastH;
    const ext = this.a * Math.sqrt(Math.max(0, 1 - this.uy * this.uy)) + this.b * Math.abs(this.uy) + this.rs;
    const hag = Math.max(0, this.py - ext - Math.max(hT, this._wasWet ? (terrain.waterLevel ?? 0) : -Infinity));
    st.heightAboveGround = hag;

    const inContact = this._sinceContact < 0.03;
    this.groundContact = inContact;
    const airborne = !inContact && this.submerged <= 0;
    st.airborne = airborne;
    if (airborne) {
      st.airTime += dt;
      if (st.airTime > st.longestAir && st.airTime > 0.1) st.longestAir = st.airTime;
      if (hag > this._apex) this._apex = hag;
      if (hag > st.maxHeightAboveGround) st.maxHeightAboveGround = hag;
      this._wasAirborne = true;
    } else {
      if (this._wasAirborne && st.airTime > 0.12 && this._apex > 0.05 && inContact) {
        st.bounces++;
        this._emit('bounce', { height: this._apex, speed, ground: this.ground, airTime: st.airTime });
      }
      this._wasAirborne = false;
      st.airTime = 0;
      this._apex = 0;
    }
    if (inContact && this.ground && this.ground !== this._groundReported) {
      const prev = this._groundReported;
      this._groundReported = this.ground;
      this._emit('groundChange', { ground: this.ground, previous: prev });
    }

    // state machine
    const prevState = this.state;
    const nu = Math.abs(this.ux * this.nX + this.uy * this.nY + this.uz * this.nZ);
    this.lean = Math.asin(clamp(nu, 0, 1));
    const wmag = Math.sqrt(this.wx * this.wx + this.wy * this.wy + this.wz * this.wz);
    let s;
    this.waterState = this.submerged > 0.02 ? (this.submerged > 0.97 ? 'sunk' : 'floating') : null;
    if (this.waterState) s = this.waterState;
    else if (!inContact) s = 'flying';
    else if (nu > 0.8) s = 'lying';
    else if (this.slipSpeed > 0.6) s = 'sliding';
    else if (nu > 0.26 || (nu > 0.12 && speed < 2.5)) s = 'wobbling';
    else s = 'rolling';
    // stopped detection
    if (speed < 0.05 && wmag < 0.3) this._stoppedTimer += dt; else this._stoppedTimer = 0;
    if (this._stoppedFired) {
      if (speed > 0.4 || wmag > 2) this._stoppedFired = false; else s = 'stopped';
    } else if (this._stoppedTimer >= 1.0) {
      this._stoppedFired = true;
      s = 'stopped';
      this._emit('stopped', { position: { x: this.px, y: this.py, z: this.pz }, distance: st.distance, state: prevState });
    }
    if (s === 'lying' && (prevState === 'rolling' || prevState === 'wobbling' || prevState === 'sliding')) {
      this._emit('toppled', { speed });
    }
    this.state = s;
  }

  _sync() {
    this._axis();
    this._omega();
    this.position.set(this.px, this.py, this.pz);
    this.quaternion.set(this.qx, this.qy, this.qz, this.qw);
    this.velocity.set(this.vx, this.vy, this.vz);
    this.angularVelocity.set(this.wx, this.wy, this.wz);
    this.axis.set(this.ux, this.uy, this.uz);
    if (this.floppy > 0 && this._oax !== undefined) this.ovalAxis.set(this._oax, this._oay, this._oaz);
  }

  /** Total mechanical energy (J) relative to y = 0 - handy for tests/debug. */
  energy() {
    const v2 = this.vx * this.vx + this.vy * this.vy + this.vz * this.vz;
    const Lu = this.Lx * this.ux + this.Ly * this.uy + this.Lz * this.uz;
    const L2 = this.Lx * this.Lx + this.Ly * this.Ly + this.Lz * this.Lz;
    const rot = 0.5 * (Lu * Lu / this.Ia + (L2 - Lu * Lu) / this.Id);
    return 0.5 * this.m * v2 + rot + this.m * G * this.py;
  }
}

const DEFAULT_GROUND = { id: 'default', mu: 0.6, rollRes: 0.02, restitution: 0.3, stiffness: 1e6, damping: 1e4, sinkage: 0, drag: 0, isWater: false };
