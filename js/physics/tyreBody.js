// TyreBody: full 3D rigid-body tyre/wheel for Tyre Roll: Awhitu. Owned by the physics agent.
//
// Model
//  - State: position, linear velocity, orientation quaternion, angular momentum L (world frame).
//    Axisymmetric inertia: axial Ia about the axle, diametral Id. omega = L/Id + (1/Ia - 1/Id)(L.u)u, so
//    gyroscopic precession / nutation (a leaning rolling tyre curves, a fast tyre resists falling, a slow one
//    wobbles down Euler's-disk style) come out of the equations rather than being scripted.
//  - Body frame: the AXLE IS LOCAL +Y (same as js/render/wheelMesh.js, so the mesh can copy body.quaternion).
//  - Fixed 1 kHz substeps (split 4x during fast hard contacts), semi-implicit Euler for translation and L; the
//    orientation uses the exact torque-free axisymmetric update (precession about L + spin about the axle), so a
//    tumbling wheel does not gain rotational energy.
//  - Shape: "rounded cylinder" = core cylinder (radius a = R - rs, half-width b = W/2 - rs) swept by a sphere of
//    radius rs (crown/shoulder radius).
//  - Ground contact (docs/research/dynamics.md 7.4/7.5): continuous penetration pen = rs - nbar_y (q_y - h(q)) of
//    core points q against the terrain height (vertical gap x low-passed normal nbar), force along the gradient
//    of pen (conservative on steps, risers, facet edges and micro-relief). Crown: deepest of a fixed-angle scan
//    over +-53 deg (finer for big tyres), plus a second contact in concave corners; each shoulder takes its own
//    deepest point from the same samples and the local cross-slope; sidewall faces (lying flat) use 12 + 6
//    body-fixed points per side. Terrain samples are cached and extrapolated within 1 cm.
//  - Normal law: the tyre spring alone (k_t; rim strike beyond spec.bumpStop), Hunt-Crossley/Flores damping from
//    the impact speed and e (tyre e from the pneumatic share of stiffness; on soft ground the series-energy rule
//    with the ground's own e). The ground's give is a rate-limited RUT state zs: Bekker pressure-sinkage from the
//    current load (capped by the tyre's own contact pressure) + elastic soil give; plastic, so it absorbs energy,
//    and climbing out of it costs kinetic energy (no energy jump at ground-type boundaries).
//  - Friction: stick-slip anchor spring per contact (true static friction: a lying tyre holds on a 25 deg slope).
//  - Rolling resistance: tyre Crr + hard-ground rollRes, or Bekker compaction resistance on soil; ploughing
//    1/2 rho b z v^2 in mud/sand; vegetation drag W (e_b + 1/2 mu_A v^2) in long grass / scrub; air drag on the
//    real broadside solidity; light spin damping.
//  - Bare tyres: 1-DOF carcass ovalisation mode (tyre-mechanics.md 4.3) driven by the tread load; it takes energy
//    out of landings (the COM bounces dead) and rings visibly (body.oval / body.ovalAxis).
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
const H0 = H;
const MAX_FRAME = TUNING.maxFrame; // s per step() call
// settle() (the run is over, the wheel still moving). While it touches something (the ground, a deck, a roof), its
// rolling is braked: by SETTLE_RATE (1/s) times its speed, at most SETTLE_MAX (m/s^2, a hard but believable stop for a
// fast tyre at the time cap), plus SETTLE_BRAKE (m/s^2) beyond gravity's pull down the slope under it, so it stops on
// any slope without a jolt on gentle ground (the rate alone only matched gravity on ground steeper than about 30
// degrees, and wide tyres crept on for ever). All told about 1.2 g beyond the slope's pull at most. A prop only counts
// when its face is the floor under the tyre (a deck, a roof), not a wall or a pole it brushes. In the air nothing
// changes: it falls and flies on as it would, but it lands dead. A landing skids off its speed along the surface: up to
// SETTLE_SKID times the speed it came down into the surface (so a small hop loses a little, a hard landing a lot), and
// after real air (SETTLE_AIR s or more, a fall) all of it down to SETTLE_LAND; spread over the next moments on the
// ground at SETTLE_SKIDRATE (m/s^2: a skid, about as sharp as a hard landing itself, never 70% gone in one frame as
// before). Between bounces (off the ground for under SETTLE_GRACE s) it is braked as if it still touched. So a tyre
// bouncing down a rock face stops in a bounce or two, where braking only while touching let it tumble on for 30-90 m.
// Held after SETTLE_UPRIGHT s at the soonest, once barely moving and barely turning for a quarter of a second, upright
// or lying flat; or at rest (the ordinary 'stopped'), however it leans. Held against a prop, it is let go again when
// that prop goes (broken, taken away, or moved off, as an animal walking on): it falls, and settles again.
const SETTLE_RATE = 1.5, SETTLE_MAX = 10, SETTLE_BRAKE = 2, SETTLE_LAND = 0.3, SETTLE_SKID = 3, SETTLE_SKIDRATE = 200, SETTLE_AIR = 0.3, SETTLE_GRACE = 0.1, SETTLE_UPRIGHT = 2;
const SETTLE_FLOOR = 0.5;           // a prop face whose normal's y is above this is a floor (up to 60 degrees)
const SETTLE_UP = Math.sin(10 * Math.PI / 180), SETTLE_FLAT = Math.sin(75 * Math.PI / 180);

// Crown scan: SCAN_MAX samples either side of the filtered-normal "down" direction (see _substep).
const SCAN_MAX = 14;
const SCAN_K = SCAN_MAX;
const RN_OUT = 12, RN_IN = 6, RN = RN_OUT + RN_IN;   // sidewall face points per side: outer shoulder + inner face
const RING_C = [], RING_S = [], RING_R = [], RING_W = [];
for (let k = 0; k < RN_OUT; k++) { RING_C.push(Math.cos(k * 2 * Math.PI / RN_OUT)); RING_S.push(Math.sin(k * 2 * Math.PI / RN_OUT)); RING_R.push(1); RING_W.push(0.75 / RN_OUT); }
for (let k = 0; k < RN_IN; k++) { const t = (k + 0.5) * 2 * Math.PI / RN_IN; RING_C.push(Math.cos(t)); RING_S.push(Math.sin(t)); RING_R.push(0.55); RING_W.push(0.25 / RN_IN); }
const NSLOT = 4 + 2 * RN;   // friction anchor slots: crown, crown2, shoulder-, shoulder+, ring points
const NCACHE = 2 * SCAN_MAX + 1 + 2 * RN;   // terrain sample cache slots: scan angles, then ring points

/** Bekker sinkage of a rigid wheel (load W N, width b m, diameter D m) in soil {n, kc, kphi} (N/m^(n+1), N/m^(n+2)). */
function bekkerZ(soil, W, b, D) {
  if (!(W > 0)) return 0;
  const n = soil.n;
  return Math.pow((3 * W) / ((3 - n) * (soil.kc + b * soil.kphi) * Math.sqrt(D)), 2 / (2 * n + 1));
}

const NREC = 16;
const ASSIST_EVERY = 16;    // substeps (ms of simulated time) between hit-assist decisions
// what the hit assist never aims at: what holds the tyre up or stops it dead rather than breaks (fence wires and posts
// are hit by the line of the fence; a tree, rock or the edge wall would only stop the run)
const ASSIST_SKIP = new Set(['wire', 'post', 'tree', 'bush', 'gorse', 'rock', 'pole', 'edgeWall', 'gate', 'trough', 'flag', 'toadstool', 'roadSign']);


function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
// (1.42) steer and brake (TyreBody._controls)
const STEER_TAU = 0.06, STEER_RATE = 0.42, STEER_RATE_AIR = 0.11, STEER_LEAN = 0.055;   // s, rad/s, rad/s, x m g R
const BRAKE_TAU = 0.07, BRAKE_CRUISE = 2.8, BRAKE_LOW = 3.8, BRAKE_WATER = 2.2;           // s, m/s^2, m/s, m/s^2
const BRAKE_PROP_MU = 0.6;        // the grip of a prop's floor (a deck, a roof) for the brake, or of ground with none given
function dampingRatio(e) {
  const l = Math.log(clamp(e, 0.005, 0.95));
  return -l / Math.sqrt(Math.PI * Math.PI + l * l);
}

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
    this.bumpStop = spec.bumpStop ?? Infinity;
    // ground contact pressure (caps the sinkage of a soft tyre: it flattens rather than ploughs)
    this.pContact = spec.solid ? 1e6 : spec.airtight ? spec.airPressureKPa * 1000 + 25e3 : spec.hasRim ? 1e5 : 15e3;
    // smallest effective mass at a rim point (force through the rim, lever R about a diameter)
    this.mEffMin = 1 / (1 / this.m + R * R / this.Id);   // tyre deflection where a mounted tyre bottoms on its rim
    // broadside (face-on) air drag area: solid fraction of the disc (spoked / bare wheels are mostly hole)
    this.broadArea = Math.PI * R * R * (spec.broadsideSolidity ?? 1);
    // bare tyre: carcass ovalisation mode (null for mounted/solid wheels)
    this.carcass = spec.carcass && spec.carcass.K2 > 0 ? spec.carcass : null;
    this.flopped = !!(this.carcass && this.carcass.rollable === 'collapses');
    this._v0Decay = Math.exp(-H / T.hcSpeedMemory);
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
    this.onPropContact = null;      // (c, info): every substep in contact with a prop, after the prop has been told
    this.stats = {};
    // live extras (handy for audio / camera / HUD)
    // hit assist: on by default (TUNING.hitAssist); assistRate is the yaw rate (rad/s) it is turning at this frame and
    // assistTarget the collider it is turning toward (null: none)
    this.assist = true; this.assistRate = 0; this.assistTarget = null;
    // goal: the spot the player aimed at ({ x, z }, or null): the tyre steers back toward it after a knock, and only
    // turns onto things that lie on the way there; GOAL_NEAR m from it (or once past it) it is left alone
    this.goal = null;
    this._assistClock = 0;
    this._near = [];
    this.groundContact = false;
    this.ground = null;
    this.soilScale = 1; this.soilMax = 0.5;     // (turf compaction scale and cap: setGround, TUNING.TURF_RR)
    this.contactForce = 0;
    this.slipSpeed = 0;
    this.submerged = 0;
    // (1.42) the player's hands while it rolls: steer -1 (left) .. +1 (right), brake 0..1. Set by the game every frame;
    // the smoothed values are what act. All four 0: nothing at all changes (see _controls)
    this.steer = 0; this.brake = 0; this._steer = 0; this._brake = 0;
    this.waterState = null;  // 'floating' | 'sunk' | null (kept even after state becomes 'stopped')
    this.lean = 0;            // radians from upright (0 upright, pi/2 lying flat)
    // main ground contact for the renderer (updated every substep, never reallocated)
    //  p = point on the UNDISTURBED ground surface under the patch, n = ground normal there,
    //  deflection = tyre radial compression, sink = how far the ground itself yielded (soft layer + ground spring),
    //  so the squashed tread sits on the plane through p - n * sink.
    this._matPen = 0;          // how far the tyre is riding down in the sward right now (m)
    this.imb = spec.imbalance && (spec.imbalance.mr > 0 || spec.imbalance.couple > 0) ? spec.imbalance : null;
    this.contact = { active: false, deflection: 0, sink: 0, nx: 0, ny: 1, nz: 0, px: 0, py: 0, pz: 0, force: 0 };
    this.oval = 0;            // carcass first ovalisation mode, + = squashed along ovalAxis (0 for rigid wheels)
    this.ovalAxis = new THREE.Vector3(0, 1, 0);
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
      this._recs.push({ col: null, active: false, nx: 0, ny: 0, nz: 0, last: -1, start: 0, J: 0, Jcap: Infinity, Jgive: Infinity, gave: false, speed0: 0, reported: true, lastImpact: -10 });
    }
    this._tmpSticky = { active: false, nx: 0, ny: 0, nz: 0 };
    this._heldOn = new Array(NREC).fill(null); this._heldN = 0;     // (settle(): the props it was held against)
    // crown scan resolution: about scanArc metres of tread per step (big tyres sample more finely), always
    // covering +-scanSpan
    this.scanStep = Math.min(TUNING.scanStep, TUNING.scanArc / this.a);
    this.scanHalf = Math.min(SCAN_MAX - 1, Math.ceil(TUNING.scanSpan / this.scanStep));
    this._scanC = new Float64Array(2 * SCAN_MAX + 1); this._scanS = new Float64Array(2 * SCAN_MAX + 1);
    for (let j = -SCAN_MAX; j <= SCAN_MAX; j++) { this._scanC[SCAN_K + j] = Math.cos(j * this.scanStep); this._scanS[SCAN_K + j] = Math.sin(j * this.scanStep); }
    this._scanP = new Float64Array(2 * SCAN_MAX + 1); this._scanH = new Float64Array(2 * SCAN_MAX + 1);
    this._scanN = new Float64Array(3 * (2 * SCAN_MAX + 1));
    this._sc = new Float64Array(6 * NCACHE); this._scnz = new Float64Array(NCACHE);
    this._cacheD2 = TUNING.sampleCacheDist * TUNING.sampleCacheDist;
    this._hb = 0; this._nsx = 0; this._nsy = 1; this._nsz = 0; this._shP = new Float64Array(2 * SCAN_MAX + 1);
    this._cR = new Float64Array(3 * NSLOT); this._cPen = new Float64Array(NSLOT); this._cW = new Float64Array(NSLOT);
    this._cSlot = new Uint8Array(NSLOT); this._cTread = new Uint8Array(NSLOT); this._cG = new Float64Array(3 * NSLOT);
    this._stS = new Float64Array(3 * NSLOT); this._stOn = new Uint8Array(NSLOT);
    this._gCache = null;
    this.reset({ x: 0, y: R, z: 0 });
  }

  // ------------------------------------------------------------------------------------------------
  /** A sudden change of velocity (m/s), as from a shove or a hop. Wakes a wheel that had stopped. */
  kick(dvx, dvy, dvz) {
    if (this._settle >= 0) return;          // (the run is over: nothing sets it going again)
    this.vx += dvx; this.vy += dvy; this.vz += dvz;
    this._stoppedTimer = 0; this._stoppedFired = false;
    if (this.state === 'stopped') this.state = 'rolling';
    this._sync();
  }

  /**
   * Stand the wheel back up on its tread, rolling along (dx, dz) at `speed` with a small hop to clear the ground.
   * groundY = terrain height under it. Keeps the run's stats and origin (unlike reset).
   */
  standUp(dx, dz, speed, groundY) {
    if (this._settle >= 0) return;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const yaw = Math.atan2(-dx, -dz);
    const th = -Math.PI / 2, qz = Math.sin(th / 2), qwz = Math.cos(th / 2), sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2);
    this.qx = sy * qz; this.qy = sy * qwz; this.qz = cy * qz; this.qw = cy * qwz;
    this._axis();
    if (Number.isFinite(groundY)) this.py = Math.max(this.py, groundY + this.R + 0.03);
    this.vx = dx * speed; this.vz = dz * speed; this.vy = Math.max(this.vy, 1.5);
    // rolling without slipping: spin about the axle, sense from up x v
    const sgn = (dz * speed) * this.ux - (dx * speed) * this.uz >= 0 ? 1 : -1;
    const om = sgn * speed / this.R;
    this.Lx = this.Ia * om * this.ux; this.Ly = this.Ia * om * this.uy; this.Lz = this.Ia * om * this.uz;
    this._omega();
    this.nX = 0; this.nY = 1; this.nZ = 0;
    this._stoppedTimer = 0; this._stoppedFired = false;
    this._penMain = 0; this._nyRef = 0; this._sticking = false; this._fine = false;
    if (this._stOn) this._stOn.fill(0);
    this.state = 'rolling';
    this._sync();
  }

  /** Move the wheel somewhere else in one go (down a cave, out the other end), standing up and rolling along (dx, dz). */
  warp(x, y, z, dx, dz, speed) {
    if (this._settle >= 0 || ![x, y, z, dx, dz, speed].every(Number.isFinite)) return;
    this.px = x; this.py = y; this.pz = z; this.vy = 0;
    this.standUp(dx, dz, speed, y - this.R - 0.03);
    this.acc = 0;
  }

  /** The flying fox carrying it on after the run is over (settle()): as warp, but allowed while settling, until it is
   * held. Nothing else may move it then. */
  carry(x, y, z, dx, dz, speed) {
    if (this._settle === Infinity || ![x, y, z, dx, dz, speed].every(Number.isFinite)) return;
    const was = this._settle;
    this._settle = -1; this.warp(x, y, z, dx, dz, speed); this._settle = was;
  }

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
    this._settle = -1;                         // not settling (see settle())
    this.steer = 0; this.brake = 0; this._steer = 0; this._brake = 0;
    this._propT = -10; this._pnX = 0; this._pnY = 1; this._pnZ = 0; this._settleAir = false; this._quietT = 0; this._restT = 0;
    this._avX = 0; this._avY = 0; this._avZ = 0; this._skid = 0; this._airT = 1e9; this._heldN = 0;
    this._apex = 0; this._lastH = p.y - this.R; this._wasAirborne = false;
    this._lastSplash = -10; this._wasWet = false;
    this._slipMax = 0; this._nTread = 0; this._nSide = 0; this._sinceContact = 1;
    this._gCache = null;
    if (this.contact) { this.contact.active = false; this.contact.force = 0; this.contact.deflection = 0; this.contact.sink = 0; }
    this.oval = this.flopped ? TUNING.flopOval : 0;
    this.cp = 0; this.cvp = 0; this._cLoaded = false; this._oLx = 1; this._oLy = 0; this._oLz = 0;
    this.zs = 0; this._airT = 1; this._nTf = 0; this._nSf = 0; this.rrSoil = 0; this._v0 = 0; this._rimHit = false;
    this._sticking = false; this._fine = false; this._h = H; this._penMain = 0; this._nyRef = 0;
    if (this._stOn) this._stOn.fill(0);
    if (this._sc) this._sc.fill(0);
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
   * Speed (this tests/simulator launch, not the game's throw: see throw.js, 9 m/s for every wheel since 1.24): up to
   * TUNING.launchMaxSpeed for light wheels; heavier wheels limited by launchEnergy (including rotational energy),
   * floor launchMinSpeed at full power.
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
    // Soil: Bekker constants for soft grounds; rock/seal/gravel are rigid at these loads (tyre does the squashing)
    const soil = T.SOIL[g.id] !== undefined ? T.SOIL[g.id] : (g.sinkage > 0 ? T.SOIL.pasture : null);
    this.soil = soil;
    // turf (TUNING.TURF_RR): a big free-rolling wheel bridges the sward instead of ploughing it, so its Bekker
    // compaction resistance is scaled by sqrt(refR / R) and capped. Mud, sand and the rest plough as before.
    const turf = T.TURF_RR.ids.includes(g.id) && this.R > T.TURF_RR.refR;
    this.soilScale = turf ? Math.sqrt(T.TURF_RR.refR / Math.max(T.TURF_RR.refR, this.R)) : 1;
    this.soilMax = turf ? T.TURF_RR.max : 0.5;
    this.hard = !soil;
    this.kG = this.hard ? Infinity : Math.max(1e3, (g.stiffness ?? 1e6) * (soil.kScale ?? T.groundKScale) * this.contactScale);
    // The tyre is the only spring in the contact; the ground's give (elastic + plastic) is the rut state zs, which
    // follows its load-dependent target at a limited rate (dynamics.md 7.5) - so a wheel rolling from mud onto a
    // road climbs out of its rut instead of meeting a stiff spring at full depth.
    let k = this.kt;
    if (k > this.kMax) k = this.kMax;
    this.kS = k;
    // ground's own restitution for the series energy rule
    this.eG = T.GROUND_E[g.id] ?? g.restitution ?? 0.3;
    this.zsCap = Math.min(T.rutMaxFrac * this.sh, T.rutMax);
    this.muG = (g.mu ?? 0.6) * this.muT * (this.carcass || !this.spec.hasRim ? 1 : 1);
    this.muStatic = this.hard ? this.muG * T.staticMuHard : this.muG;
    this.rrGround = this.hard ? (g.rollRes || 0) : (T.SOIL_RR_EXTRA[g.id] || 0);
    this.veg = T.VEG[g.id] || null;
    this.rrTotal = this.crr + this.rrGround;
    // the sward: a soft, lossy first few centimetres (TUNING.MAT)
    const mat = T.MAT[g.id] || null;
    // Rolling off a sward onto ground without one (grass onto a road): the wheel was riding a little way down in the
    // grass. That depth is handed to the rut state, so it climbs up onto the new ground over a short distance and
    // pays for the climb, instead of finding itself inside a hard surface that would throw it upward.
    const dPrev = this.dMat || 0, dNew = mat ? mat.d : 0;
    if (dPrev > dNew && this._matPen > 0) this.zs = Math.min(this.zsCap, this.zs + Math.min(this._matPen, dPrev - dNew));
    this.dMat = dNew;
    this.kMat = mat ? (mat.E / mat.d) * this.W * 2 * Math.sqrt(2 * this.R * mat.d) : 0;
    this.eMat = mat ? mat.e : 0;
  }

  /**
   * Terrain bed height and normal at (x, z) for sample slot `slot`, cached: within TUNING.sampleCacheDist of the last
   * real sample the height is extrapolated along the cached gradient (continuous, sub-mm error on the micro-relief),
   * so a wheel at rest or creeping does not re-evaluate the terrain every millisecond. Writes this._hb, this._ns*.
   */
  _bed(terrain, slot, x, z) {
    const c = this._sc, o = slot * 6;
    const dx = x - c[o], dz = z - c[o + 1];
    if (c[o + 5] !== 0 && dx * dx + dz * dz < this._cacheD2) {
      const nsy = c[o + 4] > 0.05 ? c[o + 4] : 0.05;
      const nz = this._scnz[slot];
      this._hb = c[o + 2] - (c[o + 3] * dx + nz * dz) / nsy;
      this._nsx = c[o + 3]; this._nsy = c[o + 4]; this._nsz = nz;
      return;
    }
    const s = this._sample;
    terrain.sample(x, z, s);
    const hb = s.ground && s.ground.isWater && s.h >= this._swl ? s.h - TUNING.pondDepth : s.h;
    c[o] = x; c[o + 1] = z; c[o + 2] = hb; c[o + 3] = s.nx; c[o + 4] = s.ny; c[o + 5] = 1;
    this._scnz[slot] = s.nz;
    this._hb = hb; this._nsx = s.nx; this._nsy = s.ny; this._nsz = s.nz;
  }

  /** Crown-circle sample at scan index j (uses the per-substep frame stored in this._s*). */
  _scanAt(terrain, j) {
    const co = this._scanC[SCAN_K + j], si = this._scanS[SCAN_K + j], a = this.a;
    const qx = this._scx + a * (co * this._sex + si * this._sfx);
    const qy = this._scy + a * (co * this._sey + si * this._sfy);
    const qz = this._scz + a * (co * this._sez + si * this._sfz);
    const k = SCAN_K + j;
    this._bed(terrain, k, qx, qz);
    this._scanP[k] = this.rs - this._snby * (qy - this._hb); this._scanH[k] = this._hb;
    const k3 = k * 3;
    this._scanN[k3] = this._nsx; this._scanN[k3 + 1] = this._nsy; this._scanN[k3 + 2] = this._nsz;
  }

  // ------------------------------------------------------------------------------------------------
  /**
   * The run is over (out of puff, the time cap, skipped, or already at rest): it is braked until it comes to rest,
   * and then held there. Only its rolling and its spin are braked, and only while it touches something: a fall stays
   * a fall, and a wheel that slows too much to stay up topples and lies down as any slowing wheel does. It is held
   * once at rest (the ordinary 'stopped'), or once barely moving and barely turning, upright or lying flat; never in
   * mid-air, never half fallen.
   * Nothing sets it going again (kick, standUp and warp do nothing), and once held it is not simulated at all:
   * behind the result card it does not roll on breaking things nobody scores, and in two-player the hill does not go
   * on changing on one phone after the run is over. Cleared by reset() (every launch).
   */
  settle() {
    if (this._settle < 0) this._settle = 0;
  }

  /** Let go of whatever was carrying it (the flying fox, when the run ends on the wire): it drops from where it is,
   * its speed across the ground and its spin gone. Only while settling. */
  letGo() {
    if (this._settle < 0 || this._settle === Infinity) return;
    this.vx = 0; this.vz = 0; this.vy = Math.min(this.vy, 0); this.Lx = 0; this.Ly = 0; this.Lz = 0;
    this._omega(); this._sync();
  }

  /** (1.42) Touching the ground, or a prop whose face is a floor under it (a deck, a bridge, a roof). */
  get grounded() { return this.groundContact || this._onFloorProp(); }

  /** True from settle() until the next launch. */
  get settling() { return this._settle >= 0; }

  /** Advance by one frame (dt seconds, capped at 0.05) in fixed 1 ms substeps. */
  step(dt, terrain, props) {
    if (this._settle === Infinity && this._heldN > 0 && dt > 0) this._heldCheck(props);
    if (!(dt > 0) || this._settle === Infinity) return;              // (held at rest: nothing changes)
    if (this._settle >= 0) {
      const h = Math.min(dt, MAX_FRAME);
      this._settle += h;
      const onProp = this._onFloorProp();
      const touch = this.groundContact || onProp;
      // (and between bounces: a moment off the ground, SETTLE_GRACE, is braked as if it touched, so a tyre bouncing
      // down a rock face is not braked only in the odd frame it touches; a real flight is not)
      if (touch || this._airT < SETTLE_GRACE) {
        // brake its rolling (the same at any frame rate); never across the surface under it, and only in the wheel's
        // plane: sideways along the axle is how a tipping wheel's middle moves, and braking that would turn a fall into
        // a slow-motion creep
        const nx = onProp && !this.groundContact ? this._pnX : this.nX, ny = onProp && !this.groundContact ? this._pnY : this.nY;
        const nz = onProp && !this.groundContact ? this._pnZ : this.nZ;
        const vn = this.vx * nx + this.vy * ny + this.vz * nz;
        let tx = this.vx - vn * nx, ty = this.vy - vn * ny, tz = this.vz - vn * nz;
        // landing: skid off as much as it came down with (its speed into this surface in its last moment in the air,
        // before the landing bounced it), keeping at least SETTLE_LAND
        if (touch && this._settleAir) {
          const t0 = Math.hypot(tx, ty, tz), into = -(this._avX * nx + this._avY * ny + this._avZ * nz);
          if (into > 0) this._skid = Math.max(this._skid, Math.min((1 - SETTLE_LAND) * t0, this._airT >= SETTLE_AIR ? Infinity : SETTLE_SKID * into));
          this._settleAir = false;
        }
        if (touch) this._airT = 0;
        else { this._airT += h; if (this._settle > 0.1) { this._settleAir = true; this._avX = this.vx; this._avY = this.vy; this._avZ = this.vz; } }
        // (the skid is spread over the next moments on the ground, at most SETTLE_SKIDRATE: never a jolt in one frame)
        // and it is the whole of its speed along the surface that skids, sideways too (as v4's dead landing)
        const skid = Math.min(this._skid, SETTLE_SKIDRATE * h);
        this._skid -= skid;
        if (skid > 0) {
          const t0 = Math.hypot(tx, ty, tz), f = t0 > 1e-9 ? Math.max(0, t0 - skid) / t0 : 0;
          this.vx -= (1 - f) * tx; this.vy -= (1 - f) * ty; this.vz -= (1 - f) * tz; tx *= f; ty *= f; tz *= f;
        }
        const va = tx * this.ux + ty * this.uy + tz * this.uz;
        tx -= va * this.ux; ty -= va * this.uy; tz -= va * this.uz;
        const vt = Math.hypot(tx, ty, tz), down = G * Math.sqrt(Math.max(0, 1 - ny * ny));
        const fv = vt > 1e-9 ? Math.max(0, vt - (Math.min(SETTLE_MAX, SETTLE_RATE * vt) + SETTLE_BRAKE + down) * h) / vt : 0;
        this.vx -= (1 - fv) * tx; this.vy -= (1 - fv) * ty; this.vz -= (1 - fv) * tz;
        // and its spin, by the same measure at the rim (a wheel spinning on its edge like a coin would go on for ever),
        // but not its tipping over (about the axis across the axle and the surface's normal): braked, that would prop it
        // up half fallen; free, a wheel that slows too much to stay up falls flat as any slowing wheel does
        let px = this.uy * nz - this.uz * ny, py = this.uz * nx - this.ux * nz, pz = this.ux * ny - this.uy * nx;
        const pl = Math.hypot(px, py, pz);
        let Lt = 0;
        if (pl > 0.05) { px /= pl; py /= pl; pz /= pl; Lt = this.Lx * px + this.Ly * py + this.Lz * pz; } else { px = 0; py = 0; pz = 0; }
        const ws = Math.hypot(this.wx, this.wy, this.wz) * this.R;
        const fw = ws > 1e-9 ? Math.max(0, ws - skid - (Math.min(SETTLE_MAX, SETTLE_RATE * ws) + SETTLE_BRAKE + down) * h) / ws : 0;
        this.Lx = (this.Lx - Lt * px) * fw + Lt * px; this.Ly = (this.Ly - Lt * py) * fw + Lt * py; this.Lz = (this.Lz - Lt * pz) * fw + Lt * pz;
        this._omega();
      } else {
        // in the air: it will land dead, by as much as it comes down into whatever it lands on (not if it was told to
        // settle in mid-air a moment ago: that landing is its own)
        this._airT += h;
        if (this._settle > 0.1) { this._settleAir = true; this._avX = this.vx; this._avY = this.vy; this._avZ = this.vz; }
      }
    }
    // the real terrain offers the surface as a tyre feels it (small soft bumps flattened); stand-ins are used as they are
    if (terrain && terrain.tyreSurface) terrain = terrain.tyreSurface;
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
      // the hit assist decides every ASSIST_EVERY substeps of simulated time, never per frame (the same throw goes the
      // same way at 30 and 60 fps)
      if (--this._assistClock <= 0) { this._assistClock = ASSIST_EVERY; this._aimAssist(props, terrain); }
      if (this._fine) {
        // fast hard contact (step edge, riser, rim strike): integrate this millisecond in finer slices so the
        // penalty spring cannot gain energy from a large depth change within one step (same force law)
        const n = TUNING.fineSplit;
        this._h = H / n;
        for (let k = 0; k < n; k++) { this._substep(terrain); this.simTime += H / n; }
        this._h = H;
      } else {
        this._substep(terrain);
        this.simTime += H;
      }
      this.acc -= H;
      steps++;
    }
    if (steps >= 60) this.acc = 0;
    this._postFrame(dt, terrain);
    this._sync();
    if (this._settle >= 0) {
      // quiet: barely moving and barely turning, touching something, upright or lying flat (a quarter of a second of
      // it, so it is not held in the frame it slams down flat)
      const quiet = this.stats.speed < 0.3 && this.wx * this.wx + this.wy * this.wy + this.wz * this.wz < 1
        && (this.groundContact || this._onFloorProp()) && (Math.sin(this.lean) < SETTLE_UP || Math.sin(this.lean) > SETTLE_FLAT);
      this._quietT = quiet ? this._quietT + dt : 0;
      // resting however it leans (a wide tyre on its shoulder): hardly moving or turning at all for half a second
      // (a wheel starting to fall turns faster than this well within that)
      const w2 = this.wx * this.wx + this.wy * this.wy + this.wz * this.wz;
      this._restT = this.stats.speed < 0.15 && w2 < 0.09 && (this.groundContact || this._onFloorProp()) ? this._restT + dt : 0;
      if (this._stoppedFired || (this._settle > SETTLE_UPRIGHT && (this._quietT > 0.25 || this._restT > 0.5))) this._hold();
    }
  }

  /** settle(): touching a prop whose face is a floor under it, just now. */
  _onFloorProp() { return this.simTime - this._propT < 0.03 && this._pnY > SETTLE_FLOOR; }

  /** settle(): at rest now; held exactly here from now on (unless a prop it rests on goes: _heldCheck). */
  _hold() {
    this.vx = 0; this.vy = 0; this.vz = 0; this.Lx = 0; this.Ly = 0; this.Lz = 0;
    this._settle = Infinity;
    // the props it is touching now (any face: leaning on a bale counts): if one goes, it is let go
    const held = this._heldOn;
    this._heldN = 0;
    for (let i = 0; i < NREC; i++) {
      const r = this._recs[i];
      if (r.col && r.active && this.simTime - r.last < 0.03) held[this._heldN++] = r.col;
    }
    this.acc = 0;
    this.stats.speed = 0;
    if (!this._stoppedFired) {
      this._stoppedFired = true;
      this._emit('stopped', { position: { x: this.px, y: this.py, z: this.pz }, distance: this.stats.distance, state: this.state });
    }
    this.state = 'stopped';
    this._sync();
  }

  /** Held, resting on or against props: still there? A prop broken, gone, or moved away (an animal walking off, a
   * bale knocked away by the other tyre) lets it go: it falls, and settles again. No allocation. */
  _heldCheck(props) {
    const g = this._geom, hit = this._hit;
    g.cx = this.px; g.cy = this.py; g.cz = this.pz; g.ux = this.ux; g.uy = this.uy; g.uz = this.uz;
    // (still in the world: what the broad phase finds here now)
    let n = -1;
    if (props && props.queryColliders) {
      this._colliders.length = 0;
      const k = props.queryColliders(this.px, this.pz, this.R + this.W + 0.5, this._colliders);
      n = typeof k === 'number' ? Math.min(k, this._colliders.length) : this._colliders.length;
    }
    for (let i = 0; i < this._heldN; i++) {
      const c = this._heldOn[i];
      let there = n < 0;
      for (let j = 0; j < n && !there; j++) there = this._colliders[j] === c;
      if (c && there && !c.broken && collideTyre(g, c, hit, c.type === 'wire' ? this._tmpSticky : null)) continue;
      // let go: settling again, the hold allowed as soon as it is quiet again
      for (let j = 0; j < this._heldN; j++) this._heldOn[j] = null;
      this._heldN = 0;
      this._settle = SETTLE_UPRIGHT; this._quietT = 0; this._restT = 0;
      this._stoppedTimer = 0; this._stoppedFired = false;
      this.state = 'flying';
      return;
    }
  }

  /**
   * Hit assist, once a frame: rolling on the ground (or no more than a hop above it) at speed, pick the nearest thing worth hitting in the cone ahead
   * and set the yaw rate (assistRate) that would bring the tyre's line onto it, capped. Same answer for the same state.
   */
  _aimAssist(props, terrain) {
    this.assistRate = 0; this.assistTarget = null;
    const A = TUNING.hitAssist;
    if (!this.assist || !A || !(A.rate > 0) || !props || !props.queryColliders || this.submerged > 0) return;
    // on the ground, or in one of the little hops a fast tyre makes (not when it is really flying)
    if (!(this._sinceContact < 0.03)) {
      if (!terrain || !terrain.heightAt) return;
      const ext = this.a * Math.sqrt(Math.max(0, 1 - this.uy * this.uy)) + this.b * Math.abs(this.uy) + this.rs;
      if (this.py - ext - terrain.heightAt(this.px, this.pz) > A.hop) return;
    }
    const vx = this.vx, vz = this.vz, sp = Math.hypot(vx, vz);
    if (sp < A.minSpeed) return;
    const fx = vx / sp, fz = vz / sp, tanCone = Math.tan(A.cone);
    // the spot aimed at, while it is still ahead: the bearing to it, relative to the line of travel (+ : a +yaw turn)
    let goalAng = NaN, goalAlong = 0;
    const G = this.goal;
    if (G) {
      const gx = G.x - this.px, gz = G.z - this.pz, along = gx * fx + gz * fz;
      if (along > A.goalNear && Math.hypot(gx, gz) > A.goalNear) { goalAng = Math.atan2(gx * fz - gz * fx, along); goalAlong = along; }
      if (Math.abs(goalAng) > A.goalCone) goalAng = NaN;          // (knocked right round: it is not chased)
    }
    const near = this._near;
    const n = A.objects === false ? 0 : props.queryColliders(this.px, this.pz, A.range, near);   // (no pull toward things, 1.24)
    let best = null, bestScore = Infinity, bestAng = 0, bestAlong = 0, bestSide = 0;
    for (let i = 0; i < n; i++) {
      const c = near[i];
      if (c.broken || c.air || ASSIST_SKIP.has(c.kind)) continue;
      // (nothing over the tyre's head: a balloon, a sign on a pole)
      const bottom = c.y0 !== undefined ? c.y0 : (c.cy ?? -Infinity) - (c.hy !== undefined ? c.hy : c.r || 0);
      if (bottom > this.py + this.R) continue;
      // only what the tyre goes through: light for it, or soft enough to smash (a caravan or a stack of pallets would end
      // the run where it stands)
      const mass = c.mass == null ? Infinity : c.mass;
      if (mass === Infinity ? !((c.stiffness || Infinity) <= A.softStiff) : mass > A.massRatio * this.m) continue;
      const cx = c.cx !== undefined ? c.cx : c.x, cz = c.cz !== undefined ? c.cz : c.z;
      if (!Number.isFinite(cx) || !Number.isFinite(cz)) continue;
      const dx = cx - this.px, dz = cz - this.pz;
      const along = dx * fx + dz * fz;
      if (along < A.near || along > A.range) continue;
      const side = dx * fz - dz * fx;                      // + : on the side a +yaw turn swings the line toward
      if (Math.abs(side) > along * tanCone) continue;
      const ang = Math.atan2(side, along);
      if (goalAng === goalAng) {
        // only what is on the way to the spot: near the straight line from here to it
        const gx = G.x - this.px, gz = G.z - this.pz, gl = Math.hypot(gx, gz);
        const t = Math.max(0, Math.min(1, (dx * gx + dz * gz) / (gl * gl)));
        if (Math.hypot(dx - gx * t, dz - gz * t) > A.onTheWay) continue;
      }
      const score = Math.abs(ang) + along / (4 * A.range);
      if (score < bestScore) { bestScore = score; best = c; bestAng = ang; bestAlong = along; bestSide = side; }
    }
    if (!best) {
      if (goalAng === goalAng && Math.abs(goalAng) > 0.01) {
        const want = (A.gain * goalAng * sp) / Math.max(goalAlong, 5);
        this.assistRate = Math.max(-A.rate, Math.min(A.rate, want));
      }
      return;
    }
    this.assistTarget = best;
    // already on a line that meets it: nothing to do
    const reach = this.W * 0.5 + (best.r || best.hx || 0.3);
    if (Math.abs(bestSide) < reach * 0.5) return;
    const want = (A.gain * bestAng * sp) / bestAlong;     // close the angle in the time it takes to get there
    this.assistRate = Math.max(-A.rate, Math.min(A.rate, want));
  }

  /** Turn the whole tyre about the vertical through its centre by angle th (velocity, spin and pose: no speed is lost). */
  _yaw(th) {
    const c = Math.cos(th), s = Math.sin(th);
    // a rotation about +Y by th: x' = c x + s z, z' = -s x + c z
    let x = this.vx, z = this.vz; this.vx = c * x + s * z; this.vz = -s * x + c * z;
    x = this.Lx; z = this.Lz; this.Lx = c * x + s * z; this.Lz = -s * x + c * z;
    const h = th / 2, qs = Math.sin(h), qc = Math.cos(h);
    const ax = this.qx, ay = this.qy, az = this.qz, aw = this.qw;
    // q' = r * q with r = (0, qs, 0, qc)
    this.qx = qc * ax + qs * az; this.qy = qc * ay + qs * aw; this.qz = qc * az - qs * ax; this.qw = qc * aw - qs * ay;
  }

  /**
   * (1.42) Steer and brake, once a substep, only while a hand is on them (or easing off). Steer turns the whole tyre
   * about the vertical (as the hit assist does: no speed lost) and leans it a little into the turn: gently on the
   * ground, a quarter as much in the air, not at all in water. _yaw(th > 0) turns LEFT of travel, so steer -1 (left)
   * yaws by +th. Brake slows its rolling along the surface (and its spin with it, so the two stay matched; never its
   * tipping over): gently at speed (BRAKE_CRUISE + a little of the slope's pull), firmer below BRAKE_LOW m/s until it
   * beats the slope's pull, so held at the end of a run it stops even a dump truck on a hill. In water: BRAKE_WATER.
   */
  _controls(H) {
    // (settling, the run is over: hands off. Not when it has only come to a stop: a held brake keeps it there, where
    // letting go at 'stopped' let a heavy tyre roll off down the slope again)
    if (this._settle >= 0) { this._steer = 0; this._brake = 0; return; }
    const ts = this.steer > 0 ? Math.min(1, this.steer) : this.steer < 0 ? Math.max(-1, this.steer) : 0;   // (NaN: 0)
    this._steer += (ts - this._steer) * (1 - Math.exp(-H / STEER_TAU));      // (rule 9)
    if (ts === 0 && Math.abs(this._steer) < 1e-4) this._steer = 0;
    const tb = this.brake > 0 ? Math.min(1, this.brake) : 0;
    this._brake += (tb - this._brake) * (1 - Math.exp(-H / BRAKE_TAU));
    if (tb === 0 && this._brake < 1e-4) this._brake = 0;
    const hSpd = Math.hypot(this.vx, this.vz);
    if (this._steer !== 0 && hSpd > 1e-6) {
      if (this._sinceContact < 0.08 && this.submerged < 0.3) {
        this._axis();
        const upF = Math.max(0, 1 - Math.abs(this.uy) / 0.85);
        const auth = upF * clamp((hSpd - 0.5) / 2.5, 0, 1) / (1 + hSpd / 28);
        if (auth > 0) {
          this._yaw(-this._steer * STEER_RATE * auth * H);
          // and a lean into it: a torque about the way it is going (positive leans the top to the right of travel)
          const k = this._steer * STEER_LEAN * this.m * G * this.R * auth * H / hSpd;
          this.Lx += k * this.vx; this.Lz += k * this.vz;
          this._omega();
        }
      } else if (this.submerged <= 0) this._yaw(-this._steer * STEER_RATE_AIR * clamp(hSpd / 4, 0, 1) * H);
    }
    if (this._brake === 0) return;
    const onProp = this._onFloorProp();
    if (this._sinceContact < 0.08 || onProp) {
      const pn = onProp && !this.groundContact;
      const nx = pn ? this._pnX : this.nX, ny = pn ? this._pnY : this.nY, nz = pn ? this._pnZ : this.nZ;
      this._axis();
      const vn = this.vx * nx + this.vy * ny + this.vz * nz;
      let tx = this.vx - vn * nx, ty = this.vy - vn * ny, tz = this.vz - vn * nz;
      const va = tx * this.ux + ty * this.uy + tz * this.uz;      // (only its rolling, in the wheel's plane, as settle())
      tx -= va * this.ux; ty -= va * this.uy; tz -= va * this.uz;
      const vt = Math.hypot(tx, ty, tz);
      if (vt < 1e-9) return;
      const down = G * Math.sqrt(Math.max(0, 1 - ny * ny));
      const low = vt < BRAKE_LOW ? 1 - vt / BRAKE_LOW : 0;
      // (no more than the grip allows: mu times the load pressing it on, so a braked tyre slides down a face too steep
      // to stand on, and is never held up against a wall)
      const mu = pn ? BRAKE_PROP_MU : (this.ground && this.ground.mu > 0 ? this.ground.mu : BRAKE_PROP_MU);
      const decel = Math.min(this._brake * (BRAKE_CRUISE + 1.4 * low + (0.55 + 0.55 * low) * down), mu * G * Math.max(0, ny));
      const dv = Math.min(vt, decel * H), f = dv / vt;
      this.vx -= f * tx; this.vy -= f * ty; this.vz -= f * tz;
      // its spin by as much at the rim, but not its tipping over (about u x n), as settle()
      this._omega();
      let px = this.uy * nz - this.uz * ny, py = this.uz * nx - this.ux * nz, pz = this.ux * ny - this.uy * nx;
      const pl = Math.hypot(px, py, pz);
      let Lt = 0;
      if (pl > 0.05) { px /= pl; py /= pl; pz /= pl; Lt = this.Lx * px + this.Ly * py + this.Lz * pz; } else { px = 0; py = 0; pz = 0; }
      const ws = Math.hypot(this.wx, this.wy, this.wz) * this.R;
      const fw = ws > 1e-9 ? Math.max(0, ws - dv) / ws : 0;
      this.Lx = (this.Lx - Lt * px) * fw + Lt * px; this.Ly = (this.Ly - Lt * py) * fw + Lt * py; this.Lz = (this.Lz - Lt * pz) * fw + Lt * pz;
      this._omega();
    } else if (this.submerged > 0.2) {
      // afloat: a little more drag through the water
      const sp = Math.hypot(this.vx, this.vy, this.vz);
      if (sp < 1e-9) return;
      const f = Math.min(sp, this._brake * BRAKE_WATER * H) / sp;
      this.vx -= f * this.vx; this.vy -= f * this.vy; this.vz -= f * this.vz;
    }
  }

  _substep(terrain) {
    const H = this._h;                                   // 1 ms, or a finer slice during fast hard contacts
    const m = this.m;
    if (this.assistRate !== 0) this._yaw(this.assistRate * H);
    if (this.steer !== 0 || this.brake !== 0 || this._steer !== 0 || this._brake !== 0) this._controls(H);
    this._axis();
    this._omega();
    const ux = this.ux, uy = this.uy, uz = this.uz;
    const cx = this.px, cy = this.py, cz = this.pz;
    const vx = this.vx, vy = this.vy, vz = this.vz;
    const wx = this.wx, wy = this.wy, wz = this.wz;
    const a = this.a, b = this.b, rs = this.rs;

    let Fx = 0, Fy = -m * G, Fz = 0, Tx = 0, Ty = 0, Tz = 0;

    // ==== GROUND CONTACT (docs/research/dynamics.md 7.4/7.5, tyre-mechanics.md 12.3) ==========================
    // Continuous penetration everywhere: pen = rs - nbar_y * (q_y - h(q_x, q_z)), the vertical gap under a core
    // point times a LOW-PASSED ground normal nbar, which is also the force direction. Terrain height is continuous,
    // nbar is continuous, so the contact potential has no jumps at facet edges, terracette risers or bumps.
    const T = TUNING;
    let nx = this.nX, ny = this.nY, nz = this.nZ;
    let nu = nx * ux + ny * uy + nz * uz;
    // in-plane "down" e (toward the ground within the wheel plane), f = u x e (along the rolling direction)
    let ex = -nx + nu * ux, ey = -ny + nu * uy, ez = -nz + nu * uz;
    let el = Math.sqrt(ex * ex + ey * ey + ez * ez);
    const elRaw = el;
    if (el < 1e-3) {
      // lying flat: a body-fixed in-plane direction (local +X)
      const { qx, qy, qz, qw } = this;
      ex = 1 - 2 * (qy * qy + qz * qz); ey = 2 * (qx * qy + qw * qz); ez = 2 * (qx * qz - qw * qy);
      const d = ex * ux + ey * uy + ez * uz;
      ex -= d * ux; ey -= d * uy; ez -= d * uz;
      el = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1;
    }
    ex /= el; ey /= el; ez /= el;
    const fx = uy * ez - uz * ey, fy = uz * ex - ux * ez, fz = ux * ey - uy * ex;

    const waterLevel = terrain.waterLevel ?? 0;
    const pondDepth = T.pondDepth;
    const scanP = this._scanP, scanN = this._scanN, scanH = this._scanH;
    const K = SCAN_K;                                   // index of angle 0 in the scan arrays
    const step = this.scanStep;
    const s = this._sample;
    // Depth metric: pen = rs - nyRef * gap. nyRef follows the filtered normal only while the tyre is (nearly)
    // unloaded; while it is compressed nyRef is held, so turning the normal can never change the stored spring
    // energy (no energy from nowhere at kinks and bumps). On a long loaded roll onto a steeper slope this makes
    // the contact slightly stiffer (k / cos^2 of the slope change) until the next light moment.
    if (!(this._penMain > T.nyRefFreePen) || this._nyRef <= 0) {
      this._nyRef += (ny - this._nyRef) * (this._nyRef > 0 ? Math.min(1, H / T.nyRefRelax) : 1);
    }
    const nby = this._nyRef;
    const penOff = 0;
    // --- crown sample at angle 0 (also gives ground type and water)
    let q0x = cx + a * ex, q0y = cy + a * ey, q0z = cz + a * ez;
    terrain.sample(q0x, q0z, s);
    const ground = s.ground || this._gCache || DEFAULT_GROUND;
    let surf = -Infinity;
    const pond = ground.isWater && s.h >= waterLevel;
    if (ground.isWater || s.h < waterLevel) {
      surf = s.h < waterLevel ? waterLevel : (Number.isFinite(s.waterY) && s.waterY > s.h ? s.waterY : s.h);
    }
    let hb0 = pond ? s.h - pondDepth : s.h;
    this._lastH = s.h;
    scanP[K] = rs - nby * (q0y - hb0); scanH[K] = hb0;
    scanN[K * 3] = s.nx; scanN[K * 3 + 1] = s.ny; scanN[K * 3 + 2] = s.nz;
    this._groundParams(ground);
    const zs = this.zs;                                 // current rut depth (plastic soil yield)
    const fade = elRaw >= T.shoulderFadeEl ? 1 : elRaw / T.shoulderFadeEl;
    const ringW = elRaw >= T.ringFadeEl ? 0 : 1 - elRaw / T.ringFadeEl;
    const upright = this.carcass ? clamp((elRaw - 0.15) / 0.35, 0, 1) : 0;
    const cpOff = this.carcass ? upright * this.cp : 0;   // bare tyre: tread radius reduced by the oval squash
    let nC = 0;                                         // contacts collected this substep
    const cR = this._cR, cPen = this._cPen, cW = this._cW, cSlot = this._cSlot, cTread = this._cTread, cG = this._cG;
    // force direction = gradient of the penetration w.r.t. the contact point: nbar_y * (-dh/dx, 1, -dh/dz),
    // built from the sampled terrain normal (ns). Using the gradient keeps the contact conservative on steps.

    let ePx = 0, ePy = 0, ePz = 0;                      // e* (contact direction) of the main crown contact
    let crownOK = false;
    // --- crown scan (fixed angles about the filtered-normal "down", deepest point, parabola refine)
    this._scx = cx; this._scy = cy; this._scz = cz; this._sex = ex; this._sey = ey; this._sez = ez;
    this._sfx = fx; this._sfy = fy; this._sfz = fz; this._snby = nby; this._swl = waterLevel;
    if (scanP[K] > -T.farGap && fade > 0) {
      let lo = 0, hi = 0;
      for (let j = 1; j <= this.scanHalf; j++) { this._scanAt(terrain, j); this._scanAt(terrain, -j); }
      lo = -this.scanHalf; hi = this.scanHalf;
      // extend outward while the deepest sample is at the edge (steep or concave ground)
      for (;;) {
        let jm = lo;
        for (let j = lo + 1; j <= hi; j++) if (scanP[K + j] > scanP[K + jm]) jm = j;
        if (jm === hi && hi < SCAN_MAX) { hi++; this._scanAt(terrain, hi); continue; }
        if (jm === lo && lo > -SCAN_MAX) { lo--; this._scanAt(terrain, lo); continue; }
        break;
      }
      let jm = lo;
      for (let j = lo + 1; j <= hi; j++) if (scanP[K + j] > scanP[K + jm]) jm = j;
      // depth = the deepest SAMPLE (max of continuous functions: continuous and conservative with the gradient at
      // that sample). The parabola refine is used only when T.scanRefine (it is not energy-consistent at kinks).
      let pen = scanP[K + jm], dj = 0;
      if (T.scanRefine && jm > lo && jm < hi) {
        const pm = scanP[K + jm - 1], pp = scanP[K + jm + 1], den = pm - 2 * pen + pp;
        if (den < -1e-12) {
          dj = clamp(0.5 * (pm - pp) / den, -0.5, 0.5);
          pen -= 0.25 * (pm - pp) * dj;
        }
      }
      const ph = (jm + dj) * step, co = Math.cos(ph), si = Math.sin(ph);
      ePx = co * ex + si * fx; ePy = co * ey + si * fy; ePz = co * ez + si * fz;
      // filtered normal follows the sample at the deepest point
      {
        const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
        const al = Math.min(1, Math.max(sp * H / T.normalFilterDist, H / T.normalFilterTime));
        const k3 = (K + jm) * 3;
        let bx = nx + (scanN[k3] - nx) * al, by = ny + (scanN[k3 + 1] - ny) * al, bz = nz + (scanN[k3 + 2] - nz) * al;
        const bl = 1 / Math.sqrt(bx * bx + by * by + bz * bz);
        this.nX = bx * bl; this.nY = by * bl; this.nZ = bz * bl;
      }
      pen -= cpOff - penOff;
      const wCrown = T.treadWeights[1] * fade;
      if (pen > zs) {
        const i = nC++;
        cR[i * 3] = a * ePx - (rs - pen - cpOff) * nx; cR[i * 3 + 1] = a * ePy - (rs - pen - cpOff) * ny; cR[i * 3 + 2] = a * ePz - (rs - pen - cpOff) * nz;
        cPen[i] = pen; cW[i] = wCrown; cSlot[i] = 0; cTread[i] = 1;
        const k3 = (K + jm) * 3; { const nsy_ = scanN[k3 + 1], kg_ = nby / (nsy_ > 0.3 ? nsy_ : 0.3); cG[i * 3] = (scanN[k3]) * kg_; cG[i * 3 + 1] = nsy_ * kg_; cG[i * 3 + 2] = (scanN[k3 + 2]) * kg_; }
      }
      crownOK = true;
      // second contact in a concave corner: another local maximum separated by a dip
      let j2 = 0, p2 = -1;
      for (let j = lo + 1; j < hi; j++) {
        if (Math.abs(j - jm) < 2) continue;
        const pj = scanP[K + j];
        if (pj > zs + cpOff && pj >= scanP[K + j - 1] && pj >= scanP[K + j + 1] && pj > p2) {
          // dip between j and jm
          let dip = Infinity;
          const a0 = Math.min(j, jm), a1 = Math.max(j, jm);
          for (let k = a0 + 1; k < a1; k++) if (scanP[K + k] < dip) dip = scanP[K + k];
          if (dip < Math.min(pj, scanP[K + jm]) - 0.002) { j2 = j; p2 = pj; }
        }
      }
      if (p2 > -1) {
        const ph2 = j2 * step, c2 = Math.cos(ph2), s2 = Math.sin(ph2);
        const e2x = c2 * ex + s2 * fx, e2y = c2 * ey + s2 * fy, e2z = c2 * ez + s2 * fz;
        const pen2 = p2 - cpOff + penOff;
        if (pen2 > zs) {
          const i = nC++;
          cR[i * 3] = a * e2x - (rs - pen2 - cpOff) * nx; cR[i * 3 + 1] = a * e2y - (rs - pen2 - cpOff) * ny; cR[i * 3 + 2] = a * e2z - (rs - pen2 - cpOff) * nz;
          cPen[i] = pen2; cW[i] = wCrown; cSlot[i] = 1; cTread[i] = 1;
          const k3 = (K + j2) * 3; { const nsy_ = scanN[k3 + 1], kg_ = nby / (nsy_ > 0.3 ? nsy_ : 0.3); cG[i * 3] = (scanN[k3]) * kg_; cG[i * 3 + 1] = nsy_ * kg_; cG[i * 3 + 2] = (scanN[k3 + 2]) * kg_; }
        }
      }
      // shoulders: each shoulder circle gets its OWN deepest point over the same scan angles (max of smooth
      // functions keeps the contact conservative); its height comes from the crown sample at that angle plus the
      // local terrain slope across the tread (no extra terrain samples).
      if (fade > 0 && b > 0) {
        for (let sgn = -1; sgn <= 1; sgn += 2) {
          let jb = lo, pb = -Infinity;
          for (let j = lo; j <= hi; j++) {
            const k3 = (K + j) * 3, nsy = scanN[k3 + 1] > 0.3 ? scanN[k3 + 1] : 0.3;
            const lat = uy + (scanN[k3] * ux + scanN[k3 + 2] * uz) / nsy;     // uy - grad(h).u_h
            const pj = scanP[K + j] - nby * sgn * b * lat;
            this._shP[K + j] = pj;
            if (pj > pb) { pb = pj; jb = j; }
          }
          let dj2 = 0;
          if (T.scanRefine && jb > lo && jb < hi) {
            const pm = this._shP[K + jb - 1], pp = this._shP[K + jb + 1], den = pm - 2 * pb + pp;
            if (den < -1e-12) { dj2 = clamp(0.5 * (pm - pp) / den, -0.5, 0.5); pb -= 0.25 * (pm - pp) * dj2; }
          }
          const penS = pb - cpOff + penOff;
          const slot = sgn < 0 ? 2 : 3;
          if (penS <= zs) { this._stOn[slot] = 0; continue; }
          const phs = (jb + dj2) * step, cs = Math.cos(phs), ss = Math.sin(phs);
          const esx = cs * ex + ss * fx, esy = cs * ey + ss * fy, esz = cs * ez + ss * fz;
          const i = nC++;
          const bk = rs - penS - cpOff;
          cR[i * 3] = sgn * b * ux + a * esx - bk * nx; cR[i * 3 + 1] = sgn * b * uy + a * esy - bk * ny; cR[i * 3 + 2] = sgn * b * uz + a * esz - bk * nz;
          cPen[i] = penS; cW[i] = T.treadWeights[0] * fade; cSlot[i] = slot; cTread[i] = 1;
          const k3 = (K + jb) * 3; { const nsy_ = scanN[k3 + 1], kg_ = nby / (nsy_ > 0.3 ? nsy_ : 0.3); cG[i * 3] = (scanN[k3]) * kg_; cG[i * 3 + 1] = nsy_ * kg_; cG[i * 3 + 2] = (scanN[k3 + 2]) * kg_; }
        }
      }
    }
    // --- sidewall rings (lying / nearly flat): 8 body-fixed points per shoulder ring, each its own vertical gap
    if (ringW > 0) {
      const { qx: Qx, qy: Qy, qz: Qz, qw: Qw } = this;
      const Xx = 1 - 2 * (Qy * Qy + Qz * Qz), Xy = 2 * (Qx * Qy + Qw * Qz), Xz = 2 * (Qx * Qz - Qw * Qy);
      const Zx = 2 * (Qx * Qz + Qw * Qy), Zy = 2 * (Qy * Qz - Qw * Qx), Zz = 1 - 2 * (Qx * Qx + Qy * Qy);
      const nP0 = nx * q0x + ny * hb0 + nz * q0z;
      for (let r = 0; r < 2; r++) {
        const sAx = r === 0 ? -b : b;
        const rcx = cx + sAx * ux, rcy = cy + sAx * uy, rcz = cz + sAx * uz;
        // skip the ring whose lowest point is clearly off the ground
        if ((nx * rcx + ny * rcy + nz * rcz) - nP0 - a * elRaw - rs > 0.25) {
          for (let k = 0; k < RN; k++) this._stOn[4 + r * RN + k] = 0;
          continue;
        }
        for (let k = 0; k < RN; k++) {
          const rr = a * RING_R[k], co = RING_C[k] * rr, si = RING_S[k] * rr;
          const qx = rcx + co * Xx + si * Zx, qy = rcy + co * Xy + si * Zy, qz = rcz + co * Xz + si * Zz;
          this._bed(terrain, 2 * SCAN_MAX + 1 + r * RN + k, qx, qz);
          const hb = this._hb;
          const penR = rs - nby * (qy - hb);
          const slot = 4 + r * RN + k;
          if (penR <= zs) { this._stOn[slot] = 0; continue; }
          const i = nC++;
          const bk = rs - penR;
          cR[i * 3] = qx - bk * nx - cx; cR[i * 3 + 1] = qy - bk * ny - cy; cR[i * 3 + 2] = qz - bk * nz - cz;
          cPen[i] = penR; cW[i] = ringW * RING_W[k]; cSlot[i] = slot; cTread[i] = 0;
          { const nsy_ = this._nsy, kg_ = nby / (nsy_ > 0.3 ? nsy_ : 0.3); cG[i * 3] = (this._nsx) * kg_; cG[i * 3 + 1] = nsy_ * kg_; cG[i * 3 + 2] = (this._nsz) * kg_; }
        }
      }
    }
    // clear anchors of tread slots that are not in contact
    {
      let has0 = false, has1 = false;
      for (let i = 0; i < nC; i++) { if (cSlot[i] === 0) has0 = true; else if (cSlot[i] === 1) has1 = true; }
      if (!has0) this._stOn[0] = 0;
      if (!has1) this._stOn[1] = 0;
      if (!crownOK) { this._stOn[2] = 0; this._stOn[3] = 0; }
    }

    // --- forces: Hunt-Crossley (Flores) normal law, rim strike, anchor-spring stick-slip friction
    const kS = this.kS, kt = this.kt, mu = this.muG, muS = this.muStatic;
    const bump = this.bumpStop;
    const kCapBase = (T.stiffOmegaH * T.stiffOmegaH) / (H0 * H0);   // caps use the base step: same law
    // impact speed of this contact episode (decays so a new bump sets it again)
    let maxRate = 0;
    for (let i = 0; i < nC; i++) {
      const rx = cR[i * 3], ry = cR[i * 3 + 1], rz = cR[i * 3 + 2];
      const pvy = vy + wz * rx - wx * rz, pvx = vx + wy * rz - wz * ry, pvz = vz + wx * ry - wy * rx;
      const rate = -(pvx * cG[i * 3] + pvy * cG[i * 3 + 1] + pvz * cG[i * 3 + 2]);
      if (rate > maxRate) maxRate = rate;
    }
    // impact speed of the contact episode: held through a bounce (so the Flores damping gives the target e),
    // forgotten slowly while rolling so the next bump sets it again, reset when contact is lost
    this._v0 = nC > 0 ? (maxRate > this._v0 ? maxRate : maxRate + (this._v0 - maxRate) * this._v0Decay) : 0;
    this._fine = maxRate * H0 > T.fineGap;
    const v0 = this._v0 > T.hcMinSpeed ? this._v0 : T.hcMinSpeed;
    const eSpeed = this.eT * Math.max(T.eSpeedFloor, 1 - T.eSpeedSlope * Math.max(0, v0 - T.eSpeedRef));
    const eC = this.hard ? eSpeed : Math.sqrt((this.kG * eSpeed * eSpeed + kt * this.eG * this.eG) / (kt + this.kG));
    const chi = (8 * (1 - eC)) / (5 * Math.max(0.05, eC) * v0);
    const dMat = this.dMat, kMat = this.kMat, eM2 = this.eMat * this.eMat;
    const ct = this.contact;
    let mainPen = 0, nTread = 0, nSide = 0, slipMax = 0, nTot = 0, treadSlip = 0, pivot = 0, Fr = 0;
    let rimNow = false, matPen = 0;
    const stS = this._stS, stOn = this._stOn;
    for (let i = 0; i < nC; i++) {
      const rx = cR[i * 3], ry = cR[i * 3 + 1], rz = cR[i * 3 + 2];
      const pen = cPen[i], penE = pen - zs, w = cW[i];
      const gx = cG[i * 3], gy = cG[i * 3 + 1], gz = cG[i * 3 + 2];
      const gl = Math.sqrt(gx * gx + gy * gy + gz * gz), gnx = gx / gl, gny = gy / gl, gnz = gz / gl;
      // stability: cap this point's stiffness (along the force direction, |g|^2 k) by the smallest effective mass a
      // rim point can present (fixed per wheel: a geometry-dependent cap would change the stored energy)
      const mEff = this.mEffMin;
      let kPt = kS * w;
      const kCap = kCapBase * mEff * (w < 1 ? w : 1);   // per unit of patch weight (not / gl^2: not conservative)
      if (kPt > kCap) kPt = kCap;
      const pvx = vx + wy * rz - wz * ry, pvy = vy + wz * rx - wx * rz, pvz = vz + wx * ry - wy * rx;
      const penRate = -(pvx * gx + pvy * gy + pvz * gz);        // exact d(pen)/dt
      const vn = pvx * gnx + pvy * gny + pvz * gnz;
      // normal force: through the sward first (soft, lossy), then the tyre itself
      let F, penT = penE;
      if (dMat > 0) {
        const pm = penE < dMat ? penE : dMat;
        penT = penE - pm;
        if (pm > matPen) matPen = pm;
        let kM = kMat * w;
        if (kM > kPt) kM = kPt;                                 // never stiffer than the tyre it sits under
        // the sward pushes back fully while being squashed and only weakly while springing back (it gives back e^2
        // of the work done on it, whatever the speed), so it can never absorb more than it stores
        const hy = eM2 + (1 - eM2) * 0.5 * (1 + Math.tanh(penRate / T.matRateScale));
        F = kM * pm * hy + kPt * penT * (1 + chi * penRate);
      } else F = kPt * penE * (1 + chi * penRate);
      // light linear damping only near rest (Hunt-Crossley alone leaves a resting wheel underdamped)
      const ar = penRate < 0 ? -penRate : penRate;
      if (ar < T.restDampSpeed) F += 2 * T.restZeta * Math.sqrt(kPt * m * w) * penRate * (1 - ar / T.restDampSpeed);
      // tyre's own compression and rim strike (mounted pneumatic tyres)
      let defl = (kS * penT) / kt;
      if (cTread[i] && defl > bump) {
        rimNow = true;
        let kb = T.rimStrikeGain * kt * w;
        if (kb > kCap - kPt) kb = kCap - kPt > 0 ? kCap - kPt : 0;   // stays within the stability cap
        let cb = T.rimStrikeDamp * Math.sqrt(kb * mEff) / (gl * gl);
        const cbCap = 0.5 * mEff / (H * gl * gl);
        if (cb > cbCap) cb = cbCap;
        F += kb * (defl - bump) + cb * (penRate > 0 ? penRate : 0);
      }
      if (defl > pen) defl = pen;
      if (pen > mainPen) {
        mainPen = pen;
        ct.deflection = defl < 0 ? 0 : (this.carcass ? defl + cpOff : defl);
        ct.sink = pen - (defl < 0 ? 0 : defl);
        ct.nx = nx; ct.ny = ny; ct.nz = nz;
        ct.px = cx + rx; ct.py = cy + ry; ct.pz = cz + rz;
      }
      const slot = cSlot[i], s3 = slot * 3;
      if (F <= 0) { stOn[slot] = 0; continue; }
      // F is the scalar along g; the actual normal force is F |g| along the unit gn
      F *= gl;
      // stick-slip friction: anchor spring with a stored tangential stretch per contact slot
      const tvx = pvx - vn * gnx, tvy = pvy - vn * gny, tvz = pvz - vn * gnz;
      const vt = Math.sqrt(tvx * tvx + tvy * tvy + tvz * tvz);
      const mT = T.tangentMassFrac * m * (w < 1 ? w : 1);
      let kTan = T.tanStiffFrac * kPt;
      const kTanCap = kCapBase * mT;
      if (kTan > kTanCap) kTan = kTanCap;
      let cTan = 2 * T.tanZeta * Math.sqrt(kTan * mT);
      if (cTan > 0.5 * mT / H) cTan = 0.5 * mT / H;
      let sx, sy, sz;
      if (stOn[slot]) { sx = stS[s3] + tvx * H; sy = stS[s3 + 1] + tvy * H; sz = stS[s3 + 2] + tvz * H; }
      else { sx = tvx * H; sy = tvy * H; sz = tvz * H; }
      const sn = sx * gnx + sy * gny + sz * gnz;
      sx -= sn * gnx; sy -= sn * gny; sz -= sn * gnz;
      let ftx = -kTan * sx - cTan * tvx, fty = -kTan * sy - cTan * tvy, ftz = -kTan * sz - cTan * tvz;
      const ftm = Math.sqrt(ftx * ftx + fty * fty + ftz * ftz);
      const fMaxS = (stOn[slot] === 2 ? muS : mu) * F;
      if (ftm > fMaxS) {
        const fk = mu * F;
        const sc = fk / ftm;
        ftx *= sc; fty *= sc; ftz *= sc;
        sx = -(ftx + cTan * tvx) / kTan; sy = -(fty + cTan * tvy) / kTan; sz = -(ftz + cTan * tvz) / kTan;
        stOn[slot] = 1;                                 // slipping
      } else stOn[slot] = 2;                            // sticking
      stS[s3] = sx; stS[s3 + 1] = sy; stS[s3 + 2] = sz;
      const fX = F * gnx + ftx, fY = F * gny + fty, fZ = F * gnz + ftz;
      Fx += fX; Fy += fY; Fz += fZ;
      Tx += ry * fZ - rz * fY; Ty += rz * fX - rx * fZ; Tz += rx * fY - ry * fX;
      nTot += F;
      if (cTread[i]) { nTread += F; treadSlip += vt * F; Fr += F; } else { nSide += F; pivot += F; }
      if (vt > slipMax) slipMax = vt;
    }
    this._matPen = matPen;
    if (rimNow && !this._rimHit) { this._emit('rimStrike', { speed: this._v0, force: nTot }); }
    this._rimHit = rimNow;
    ct.active = mainPen > 0;
    ct.force = nTot;
    this._penMain = mainPen;
    if (!ct.active) { ct.deflection = 0; ct.sink = 0; }
    const ar0 = a;
    if (pivot > 0) {
      // ring contact spinning about the normal (tyre spinning flat on its side): friction torque mu N r
      const wn = wx * nx + wy * ny + wz * nz;
      let tq = mu * pivot * ar0 * 0.8 * clamp(wn * ar0 / T.vReg, -1, 1);
      const capT = 0.5 * this.Id * Math.abs(wn) / H;
      if (Math.abs(tq) > capT) tq = Math.sign(tq) * capT;
      Tx -= tq * nx; Ty -= tq * ny; Tz -= tq * nz;
      // rolling resistance of the sidewall ring as it rolls around its edge (kills Euler's-disk wobble)
      const tX = wx - wn * nx, tY = wy - wn * ny, tZ = wz - wn * nz;
      const wt = Math.sqrt(tX * tX + tY * tY + tZ * tZ);
      if (wt > 1e-6) {
        let tr = T.ringRollRes * this.rrTotal * pivot * ar0 * Math.min(1, wt / 0.5);
        const capR = 0.5 * this.Id * wt / H;
        if (tr > capR) tr = capR;
        Tx -= tr * tX / wt; Ty -= tr * tY / wt; Tz -= tr * tZ / wt;
      }
    }
    const lyingness = Math.abs(nu);
    const spd = Math.sqrt(vx * vx + vy * vy + vz * vz);
    // --- soil: rut depth state (Bekker pressure-sinkage from the current load, plastic, rate-limited)
    {
      const tf = H / T.loadFilterTime;
      this._nTf += (nTread - this._nTf) * tf;
      this._nSf += (nSide - this._nSf) * tf;
      let zt = 0;
      const soil = this.soil;
      if (soil && nTot > 0) {
        // rigid-wheel Bekker sinkage, limited by the tyre's own contact pressure (a soft tyre flattens instead)
        let zT = bekkerZ(soil, this._nTf, this.W, 2 * this.R);
        const zP = Math.pow(this.pContact / (soil.kc / this.W + soil.kphi), 1 / soil.n);
        if (zT > zP) zT = zP;
        const zR = bekkerZ(soil, this._nSf, 2 * a, 2 * a);
        zt = (zT > zR ? zT : zR) + (this._nTf + this._nSf) / this.kG;   // plastic (Bekker) + elastic soil give
        if (zt > this.zsCap) zt = this.zsCap;
      }
      if (nTot <= 0) {
        // airborne: the rut is left behind as the wheel moves on (no contact, so no energy effect)
        this._airT += H;
        const vh = Math.sqrt(vx * vx + vz * vz);
        this.zs -= Math.min(this.zs, (vh * this.zs / T.rutClimbLength + 0.05) * H);
      } else {
        this._airT = 0;
        if (zt > this.zs) {
          // the soil yields as fast as the load arrives: impacts (normal speed) or rolling into softer ground
          // (the rut deepens over about rutClimbLength of travel), never faster than the soil's own rate
          const vh = Math.sqrt(vx * vx + vz * vz);
          let rate = (vh * (zt - this.zs)) / T.rutClimbLength + 0.5 * this._v0 + 0.02;
          const rMax = soil && soil.rateUp ? soil.rateUp : T.rutRateUp;
          if (rate > rMax) rate = rMax;
          this.zs = Math.min(zt, this.zs + rate * H);
        }
        else {
          // climbing out of the rut as the wheel moves on (or onto firmer ground): rate-limited
          const vh = Math.sqrt(vx * vx + vz * vz);
          let dz = Math.min(T.rutRateDown, vh * this.zs / T.rutClimbLength) * H;
          if (this.zs - dz < zt) dz = this.zs - zt;
          this.zs -= dz;
          // the rut's exit is a ramp: lifting the wheel out of it costs kinetic energy (horizontal resistance
          // N * dz/dx), so climbing out of mud onto a road cannot gain energy
          if (dz > 0 && vh > 1e-3) {
            let kc = (nTot * dz / H) / (vh * vh);
            if (kc * H > 0.5 * m) kc = 0.5 * m / H;
            Fx -= kc * vx; Fz -= kc * vz;
          }
        }
      }
      // compaction resistance (Bekker) as a rolling-resistance coefficient
      if (soil && this._nTf > 1e-3 && this.zs > 0) {
        const n1 = soil.n + 1;
        const Rc = (soil.kc + this.W * soil.kphi) * Math.pow(this.zs, n1) / n1;
        this.rrSoil = Math.min(this.soilMax, this.soilScale * Rc / this._nTf);
      } else this.rrSoil = 0;
    }
    this.rrTotal = this.crr + (this.hard ? this.rrGround : this.rrGround + this.rrSoil);
    if (nTread > 0) {
      // rolling resistance about the axle, fading out as the tyre lies down
      const wu = wx * ux + wy * uy + wz * uz;
      const rr = this.rrTotal * nTread * this.R * (1 - lyingness) * clamp(wu * this.R / 0.05, -1, 1);
      Tx -= rr * ux; Ty -= rr * uy; Tz -= rr * uz;
      // pivot scrub about the normal (contact patch twisting), mostly at low speed
      const wn = wx * nx + wy * ny + wz * nz;
      const sc = mu * nTread * this.W * T.pivotScrub * clamp(wn / 0.5, -1, 1) / (1 + spd / 0.5);
      // slope steer: on a side slope a tyre turns down the hill. A rigid shape cannot do that at speed: it balances
      // plumb on its uphill shoulder and its spin holds it on a line straight across (a fast tyre crossing a 27 degree
      // slope took over 150 m to turn half way down). A real tyre's wide tread and sidewalls keep it nearer square to
      // the ground, so gravity pulls its top downhill and, the tyre being a spinning gyroscope, that turns it down the
      // fall line. Modelled as the torque gravity would have about the contact if the tyre sat square to the ground,
      // m g R (y x n), times slopeSteer: zero on level ground (a leaning tyre still carves toward its lean, unchanged),
      // without its part about the axle (that would speed or slow the roll), and only while the tread carries the tyre.
      const kss = T.slopeSteer;
      if (kss > 0 && lyingness < 0.85) {
        // (share: the load on the tread as a part of the tyre's weight. Not capped at 1: a tyre bouncing down a rough
        // hill is in the air most of the time and lands in short hard knocks, many times its weight, and over a bounce
        // the ground still carries its whole weight on average, so it turns down the hill as much as one that rolls.
        // Capped at the hardest landing worth counting, so one fall from a height does not spin it round)
        const share = Math.min(T.slopeSteerPeak, nTread / (m * G * (ny > 0.3 ? ny : 0.3))) * (1 - lyingness / 0.85);
        const g0 = kss * share * m * G * this.R;
        const sx = nz * g0, sz = -nx * g0;                       // g0 (y x n): y x n = (n_z, 0, -n_x)
        const su = sx * ux + sz * uz;
        let tx = sx - su * ux, ty = -su * uy, tz = sz - su * uz;
        // and none along the spin either: it only turns the spin, never adds to it or takes from it (a torque square
        // to the spin does no work; a wobbling tyre's spin is not quite along its axle)
        const ww = wx * wx + wy * wy + wz * wz;
        if (ww > 1e-8) { const k = (tx * wx + ty * wy + tz * wz) / ww; tx -= k * wx; ty -= k * wy; tz -= k * wz; }
        Tx += tx; Ty += ty; Tz += tz;
      }
      Tx -= sc * nx; Ty -= sc * ny; Tz -= sc * nz;
    }
    if (nTot > 0) {
      // vegetation (long grass, scrub): F = W (e_b + 1/2 mu_A v^2), and ploughing in mud/sand: 1/2 rho b z v^2
      const veg = this.veg, soil = this.soil;
      let Fd = 0;
      if (veg) Fd += this.W * (veg.eb * Math.min(1, spd / 0.3) + 0.5 * veg.mA * spd * spd);
      if (soil && soil.plough && this.zs > 0) Fd += 0.5 * T.soilDensity * this.W * this.zs * spd * spd;
      if (Fd > 0 && spd > 1e-6) {
        const share = Math.min(1, nTot / (0.3 * m * G));
        let k = (Fd * share) / spd;                     // as a linear coefficient, capped for stability
        if (k * H > 0.5 * m) k = 0.5 * m / H;
        Fx -= k * vx; Fy -= k * vy; Fz -= k * vz;
      }
      this.ground = ground;
      this._sinceContact = 0;
    } else {
      this._sinceContact += H;
    }
    // --- bare tyre carcass ovalisation mode (tyre-mechanics.md 4.3, 12.2), driven by the tread load
    if (this.carcass) {
      const C = this.carcass;
      const loaded = Fr > 0;
      if (loaded && !this._cLoaded) {
        // touchdown: project the ringing mode onto the new contact direction (n = 2: cos 2d)
        const ox = this._oLx, oy = this._oLy, oz = this._oLz;
        const { qx, qy, qz, qw } = this;
        // world = q * local
        const tx = 2 * (qy * oz - qz * oy), ty = 2 * (qz * ox - qx * oz), tz = 2 * (qx * oy - qy * ox);
        const wxA = ox + qw * tx + (qy * tz - qz * ty), wyA = oy + qw * ty + (qz * tx - qx * tz), wzA = oz + qw * tz + (qx * ty - qy * tx);
        const cd = wxA * ePx + wyA * ePy + wzA * ePz;
        const c2 = 2 * cd * cd - 1;
        this.cp *= c2; this.cvp *= c2;
      }
      this._cLoaded = loaded;
      if (loaded) {
        // remember the contact direction in body coordinates (local = q^-1 * world)
        const { qx, qy, qz, qw } = this;
        const ix = -qx, iy = -qy, iz = -qz;
        const tx = 2 * (iy * ePz - iz * ePy), ty = 2 * (iz * ePx - ix * ePz), tz = 2 * (ix * ePy - iy * ePx);
        this._oLx = ePx + qw * tx + (iy * tz - iz * ty); this._oLy = ePy + qw * ty + (iz * tx - ix * tz); this._oLz = ePz + qw * tz + (ix * ty - iy * tx);
      }
      if (!this.flopped) {
        const x = Math.abs(this.cp) / C.foldAt;
        const Ks = C.K2 * (1 + (x > 0.6 ? 8 * (x - 0.6) * (x - 0.6) / Math.max(0.02, 1 - x) : 0));
        const C2 = 2 * C.zeta2 * Math.sqrt(C.K2 * C.M2);
        this.cvp += ((upright * Fr - Ks * this.cp - C2 * this.cvp) / C.M2) * H;
        this.cp += this.cvp * H;
        if (this.cp > C.foldAt) { this.cp = C.foldAt; if (this.cvp > 0) this.cvp = 0; }
        else if (this.cp < -C.foldAt) { this.cp = -C.foldAt; if (this.cvp < 0) this.cvp = 0; }
      }
    }
    this.contactForce = nTot;
    this._nTread = nTread; this._nSide = nSide;
    this.slipSpeed = nTread > 0 ? treadSlip / nTread : slipMax;
    this._sticking = nTot > 0 && slipMax < 0.02;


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

    // ---- wheel weights: a lopsided or wobbly wheel shakes itself as it spins --------------------------------
    // (spec.imbalance, from buildWheelSpec opts.weights.) A lump of lead at radius r makes the wheel's centre swing
    // round the true centre of mass once a turn: seen from the centre, a force m r w^2 toward the lump, plus the
    // lump's weight acting off-centre. Two lumps on opposite sides and faces cancel that force but leave a twisting
    // couple. Both are capped so a silly amount of lead at speed gallops rather than exploding.
    if (this.imb) {
      const im = this.imb;
      const { qx, qy, qz, qw } = this;
      // a direction fixed in the wheel, at right angles to the axle (body +X in the world)
      const ex = 1 - 2 * (qy * qy + qz * qz), ey = 2 * (qx * qy + qw * qz), ez = 2 * (qx * qz - qw * qy);
      const ws = wx * ux + wy * uy + wz * uz, w2 = ws * ws;
      if (im.mr > 0) {
        let f = im.mr * w2;
        const fMax = TUNING.imbMaxG * m * G;
        if (f > fMax) f = fMax;
        Fx += f * ex; Fy += f * ey; Fz += f * ez;
        const tg = im.mr * G;
        Tx += tg * ez; Tz -= tg * ex;
      }
      if (im.couple > 0) {
        let t = im.couple * w2;
        const tMax = TUNING.imbMaxG * m * G * this.W;
        if (t > tMax) t = tMax;
        // u x e
        Tx += t * (uy * ez - uz * ey); Ty += t * (uz * ex - ux * ez); Tz += t * (ux * ey - uy * ex);
      }
    }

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
    // Rotation: exact torque-free motion of an axisymmetric body for this step (L held fixed over the step):
    // precession about L at |L|/Id (world frame) composed with spin about the body axle at (1/Ia - 1/Id)(L.u).
    // A plain exp(omega h) update drifts the rotational energy of a tumbling wheel (+6 %/s), this does not.
    this._axis();
    {
      const Lx = this.Lx, Ly = this.Ly, Lz = this.Lz;
      const Lm = Math.sqrt(Lx * Lx + Ly * Ly + Lz * Lz);
      let { qx, qy, qz, qw } = this;
      if (Lm > 1e-12) {
        const ang = 0.5 * Lm * H / this.Id, sn = Math.sin(ang) / Lm, cs = Math.cos(ang);
        const rx = Lx * sn, ry = Ly * sn, rz = Lz * sn;
        // q = r * q   (world-frame rotation)
        const nw = cs * qw - rx * qx - ry * qy - rz * qz;
        const nx = cs * qx + rx * qw + ry * qz - rz * qy;
        const ny = cs * qy - rx * qz + ry * qw + rz * qx;
        const nz = cs * qz + rx * qy - ry * qx + rz * qw;
        qx = nx; qy = ny; qz = nz; qw = nw;
      }
      const Lu = Lx * this.ux + Ly * this.uy + Lz * this.uz;
      const spin = (1 / this.Ia - 1 / this.Id) * Lu;
      if (spin !== 0) {
        const ang = 0.5 * spin * H, sy = Math.sin(ang), cy = Math.cos(ang);
        // q = q * (0, sy, 0, cy)   (body-frame rotation about local +Y = the axle)
        const nw = qw * cy - qy * sy;
        const nx = qx * cy - qz * sy;
        const ny = qy * cy + qw * sy;
        const nz = qz * cy + qx * sy;
        qx = nx; qy = ny; qz = nz; qw = nw;
      }
      const ql = 1 / Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw);
      this.qx = qx * ql; this.qy = qy * ql; this.qz = qz * ql; this.qw = qw * ql;
    }
    this._omega();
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
      // (ghost: the bullet train once it has hit the tyre, for the rest of its pass: its box would otherwise hold the
      // tyre still inside it, as if the train stood still. The hit's own throw does the rest)
      if (!c || c.broken || c.ghost) continue;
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
        // things that give way (TUNING.give): above a walking pace, a building, a big thing or anything that breaks or
        // moves lets the tyre through once it has taken this much of its push, instead of all of it
        const GV = TUNING.give;
        rec.gave = false;
        // (Release Phase 1: never more than the thing's own breaking impulse c.breakJ, N·s, where it says one: the share
        // of the push grows with the tyre's mass, so a 2-tonne tyre paid tonnes of N·s to fell a tree that breaks at 200)
        if (c.onGive && penRate >= GV.minSpeed) {
          const Jg = m * ((c.giveFrac ?? GV.frac) * penRate + GV.add), bJ = c.breakJ;
          rec.Jgive = bJ > 0 && bJ < Jg ? bJ : Jg;
        } else rec.Jgive = Infinity;
        if (now - rec.lastImpact > 0.3) { rec.reported = false; rec.lastImpact = now; }
        if (c.type === 'wire') { rec.nx = nX; rec.ny = nY; rec.nz = nZ; }
      }
      rec.last = now;
      // finite-mass colliders: stop pushing once a momentum-conserving collision impulse has been delivered
      if (finite && rec.J >= rec.Jcap) F = 0;
      if (rec.gave) F = 0;
      else if (rec.J >= rec.Jgive) {
        // (what it does when it gives: falls, bursts, is bowled away; false: it cannot, and holds as before)
        if (c.onGive(c, -nX, -nZ, Math.hypot(this.vx, this.vz))) {
          rec.gave = true; F = 0;
          // a thing bowled out of the way: its push is one more touch for the other phone to replay (net/propSync.js)
          const gp = c.givePush;
          if (gp && gp.J > 0) {
            if (this.onPropContact) {
              const info = this._info;
              info.force = gp.J / this._h; info.impulse = gp.J; info.dt = this._h; info.relSpeed = penRate;
              info.point.x = hit.px; info.point.y = hit.py; info.point.z = hit.pz;
              info.normal.x = gp.nx; info.normal.y = gp.ny; info.normal.z = gp.nz;
              info.tyreVelocity.x = this.vx; info.tyreVelocity.y = this.vy; info.tyreVelocity.z = this.vz;
              info.penetration = hit.pen; info.collider = c;
              this.onPropContact(c, info);
            }
            gp.J = 0; c.givePush = null;
          }
        } else rec.Jgive = Infinity;
      }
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
      rec.J += F * this._h;
      this._propT = this.simTime; this._pnX = nX; this._pnY = nY; this._pnZ = nZ;     // (settle(): touching a prop counts)
      if (c.onContact) {
        const info = this._info;
        info.force = F; info.impulse = F * this._h; info.dt = this._h; info.relSpeed = penRate;
        info.point.x = hit.px; info.point.y = hit.py; info.point.z = hit.pz;
        // normal: direction the COLLIDER is pushed (from tyre into collider)
        info.normal.x = -nX; info.normal.y = -nY; info.normal.z = -nZ;
        info.tyreVelocity.x = this.vx; info.tyreVelocity.y = this.vy; info.tyreVelocity.z = this.vz;
        info.penetration = hit.pen;
        info.collider = c;
        try { c.onContact(info); } catch (e) { /* ignore listener errors */ }
        if (this.onPropContact) this.onPropContact(c, info);      // (two-player: what the other phone is told, net/propSync.js)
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
    if (this.carcass) {
      // oval axis = remembered contact direction, carried round with the body in flight
      const { qx, qy, qz, qw } = this, ox = this._oLx, oy = this._oLy, oz = this._oLz;
      const tx = 2 * (qy * oz - qz * oy), ty = 2 * (qz * ox - qx * oz), tz = 2 * (qx * oy - qy * ox);
      this.ovalAxis.set(ox + qw * tx + (qy * tz - qz * ty), oy + qw * ty + (qz * tx - qx * tz), oz + qw * tz + (qx * ty - qy * tx));
      this.oval = this.flopped ? TUNING.flopOval : this.cp / this.R;
    }
  }

  /** Total mechanical energy (J) relative to y = 0 - handy for tests/debug. */
  energy() {
    const v2 = this.vx * this.vx + this.vy * this.vy + this.vz * this.vz;
    const Lu = this.Lx * this.ux + this.Ly * this.uy + this.Lz * this.uz;
    const L2 = this.Lx * this.Lx + this.Ly * this.Ly + this.Lz * this.Lz;
    const rot = 0.5 * (Lu * Lu / this.Ia + (L2 - Lu * Lu) / this.Id);
    const modal = this.carcass ? 0.5 * this.carcass.M2 * this.cvp * this.cvp + 0.5 * this.carcass.K2 * this.cp * this.cp : 0;
    return 0.5 * this.m * v2 + rot + this.m * G * this.py + modal;
  }
}

const DEFAULT_GROUND = { id: 'default', mu: 0.6, rollRes: 0.02, restitution: 0.3, stiffness: 1e6, damping: 1e4, sinkage: 0, drag: 0, isWater: false };
