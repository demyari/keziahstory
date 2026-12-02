// Throwing a wheel: what one ordinary adult can do with it, and the pose/velocity it leaves the hands with.
// Owned by the physics agent. Pure maths, no allocation in throwPose (called live while the player adjusts).
//
// Conventions (same as ARCHITECTURE.md "Pass 2 contract"; THREE yaw, Y up, downhill = -Z):
//   heading/aimYaw  rad; heading 0 = throw toward -Z; + turns LEFT (toward -X). Throw direction
//                   d = (-sin(heading + aimYaw), 0, -cos(heading + aimYaw)).
//   loft            rad elevation of the release velocity, 0 = along the ground (bowl/shove) .. limits.maxLoft.
//   tilt            rad, 0 = upright wheel (axle horizontal); +-PI/2 = flat like a frisbee/discus; + = top tilted to
//                   the thrower's right (seen from behind, looking along d). Clamped to +-limits.maxTilt.
//   yawOffset       rad, 0 = wheel plane along d (rolls on landing); +-PI/2 = broadside (axle along d); + turns the
//                   wheel's front to the left. Clamped to +-limits.maxYawOffset.
//   spin            -1..1 about the axle, scaled by limits.maxSpin. Sign: + = topspin (rolls forward along d) for an
//                   upright-ish wheel; for a flat (frisbee) wheel + = anticlockwise seen from above (omega along +Y);
//                   for a broadside upright wheel + = omega along d. Flat throws get flatSpinFactor of the spin
//                   (a wrist/discus spin is less than a rolling spin).
//   Wheel body frame: axle = local +Y (TyreBody / wheelMesh).
//
// Human model (constants in tuning.js THROW): speed falls smoothly with a size-penalised mass m*
// (m* = m (1 + 0.6 (D - 0.6 m)) for wheels wider than 0.6 m): a 1 kg bike wheel ~13 m/s, a 9 kg bare car tyre
// ~7 m/s, an 18 kg car wheel ~5 m/s two-handed lob from ~1 m. Liftability L = 1/(1 + (m*/35 kg)^4) blends the
// carried throw into a shove of a wheel stood on the ground (energy-limited ~600 J: v = sqrt(2E/(m + Ia/R^2)),
// release on the ground, no loft, tilt only what you can hold). Everything is continuous in mass and size.

import { THROW } from './tuning.js';

const cache = new WeakMap();
function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }

/**
 * Human limits for throwing this wheel.
 * @returns {{maxSpeed:number, maxLoft:number, releaseHeight:number, canLift:boolean, maxSpin:number,
 *   maxTilt:number, maxYawOffset:number, liftFactor:number, mode:'fling'|'lob'|'heave'|'shove', note:string}}
 */
export function throwLimits(spec) {
  if (spec && typeof spec === 'object' && cache.has(spec)) return cache.get(spec);
  const T = THROW;
  const m = spec.mass, R = spec.outerRadius, D = 2 * R;
  const Ia = spec.inertia ? spec.inertia.axial : 0.6 * m * R * R;
  const mStar = m * (1 + T.sizePenalty * Math.max(0, D - T.sizeRefDiameter));
  const L = 1 / (1 + Math.pow(mStar / T.mLift, T.liftExp));
  const vThrow = T.vThrow0 / (1 + Math.pow(mStar / T.mThrowRef, T.throwExp));
  const mEff = m + Ia / (R * R);
  const vShove = Math.min(T.shoveMaxSpeed, Math.sqrt((2 * T.shoveEnergy) / mEff));
  const maxSpeed = L * vThrow + (1 - L) * vShove;
  const maxLoft = T.maxLoftLight * L * L;
  const releaseHeight = R + L * Math.max(0, T.releaseHeightHands - R);
  const maxTilt = L * (Math.PI / 2) + (1 - L) * T.heldTiltHeavy;
  const maxYawOffset = (Math.PI / 2) * (0.3 + 0.7 * L);
  const wRoll = (T.spinOverRoll * maxSpeed) / R;
  const eRot = T.spinEnergyFrac * 0.5 * m * maxSpeed * maxSpeed + T.spinEnergyBase * L;
  const wEnergy = Math.sqrt((2 * eRot) / Ia);
  const maxSpin = Math.min(T.maxSpinAbs, wRoll, wEnergy + (1 - L) * wRoll);
  const mode = mStar < 12 ? 'fling' : L > 0.5 ? 'lob' : L > 0.15 ? 'heave' : 'shove';
  const kg = m < 10 ? m.toFixed(1) : m.toFixed(0);
  const note = mode === 'fling' ? `${kg} kg: light enough to fling, spin or frisbee it`
    : mode === 'lob' ? `${kg} kg: a two-handed lob, not far`
    : mode === 'heave' ? `${kg} kg: too heavy to lob, you can only heave it off low`
    : `${kg} kg: too heavy to lift, stand it up and shove it`;
  const out = { maxSpeed, maxLoft, releaseHeight, canLift: L >= 0.5, maxSpin, maxTilt, maxYawOffset, liftFactor: L, mode, note };
  if (spec && typeof spec === 'object') cache.set(spec, out);
  return out;
}

// scratch for throwPose (no allocation)
const S = { h: 0, nx: 0, ny: 1, nz: 0, ground: null, waterY: -Infinity };
const POSE = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, ux: 1, uy: 0, uz: 0, dx: 0, dz: -1, onGround: false, gnx: 0, gny: 1, gnz: 0 };

/** Clamped copy of the params' orientation/aim values (no allocation: writes into `o`). */
function clampParams(lim, p, o) {
  o.power = clamp(p.power ?? 0.7, 0, 1);
  o.aimYaw = p.aimYaw || 0;
  o.loft = clamp(p.loft || 0, 0, lim.maxLoft);
  o.tilt = clamp(p.tilt || 0, -lim.maxTilt, lim.maxTilt);
  o.yawOffset = clamp(p.yawOffset || 0, -lim.maxYawOffset, lim.maxYawOffset);
  o.spin = clamp(p.spin || 0, -1, 1);
  return o;
}
const CP = { power: 0, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 0 };

function computePose(spec, lim, cp, site, terrain) {
  const R = spec.outerRadius, W = spec.width;
  const rs = Math.min(spec.shoulderRadius ?? W * 0.45, W * 0.5 - 1e-4);
  const a = R - rs, b = Math.max(0, W / 2 - rs);
  const psi = (site.heading || 0) + cp.aimYaw;
  const dx = -Math.sin(psi), dz = -Math.cos(psi);
  // orientation: yaw (psi + yawOffset) about Y, then tilt+base about Z (local Y axle -> world X), as applyLaunch
  const yaw = psi + cp.yawOffset;
  const th = -Math.PI / 2 - cp.tilt;
  const qzz = Math.sin(th / 2), qwz = Math.cos(th / 2);
  const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2);
  const qx = sy * qzz, qy = sy * qwz, qz = cy * qzz, qw = cy * qwz;
  const ux = 2 * (qx * qy - qw * qz), uy = 1 - 2 * (qx * qx + qz * qz), uz = 2 * (qy * qz + qw * qx);
  const L = lim.liftFactor;
  const fwd = THROW.releaseForward * L + (1 - L) * (R + 0.3);
  const sp = site.position || { x: 0, y: 0, z: 0 };
  const px = sp.x + dx * fwd, pz = sp.z + dz * fwd;
  let gy = sp.y, gnx = 0, gny = 1, gnz = 0;
  if (terrain && terrain.sample) { terrain.sample(px, pz, S); gy = S.h; gnx = S.nx; gny = S.ny; gnz = S.nz; }
  else if (terrain && terrain.heightAt) gy = terrain.heightAt(px, pz);
  // resting on the ground: centre = contact + (ground normal projected into the disc plane) * a + n * rs
  const nu = gnx * ux + gny * uy + gnz * uz;
  let upx = gnx - nu * ux, upy = gny - nu * uy, upz = gnz - nu * uz;
  const ul = Math.hypot(upx, upy, upz);
  if (ul > 1e-6) { upx /= ul; upy /= ul; upz /= ul; } else { upx = 0; upy = 0; upz = 0; }
  const restX = px + upx * a + gnx * rs, restY = gy + upy * a + gny * rs, restZ = pz + upz * a + gnz * rs;
  // held: centre at release height, but never with any part of the wheel below the ground
  const ext = a * Math.sqrt(Math.max(0, 1 - uy * uy)) + b * Math.abs(uy) + rs;
  const heldMin = gy + ext + 0.02;
  const P = POSE;
  if (L >= 0.5) {
    P.x = px; P.z = pz; P.y = Math.max(gy + lim.releaseHeight, heldMin); P.onGround = false;
  } else {
    P.x = restX; P.z = restZ; P.y = Math.max(restY, gy + lim.releaseHeight - (R - (upy * a + gny * rs))); P.onGround = true;
    if (P.y > restY + 0.005) P.onGround = false;
  }
  P.qx = qx; P.qy = qy; P.qz = qz; P.qw = qw; P.ux = ux; P.uy = uy; P.uz = uz; P.dx = dx; P.dz = dz;
  P.gnx = gnx; P.gny = gny; P.gnz = gnz;
  return P;
}

/**
 * The held pose before release (exactly what applyThrow starts from).
 * @param spec   wheel spec
 * @param params throw params { power, aimYaw, loft, tilt, yawOffset, spin, style }
 * @param site   { position:{x,y,z} (thrower's feet, on the ground), heading }
 * @param terrain Terrain (heightAt/sample) or null
 * @param out    { position: Vector3-like (set via .set or x/y/z), quaternion: Quaternion-like }
 */
export function throwPose(spec, params, site, terrain, out) {
  const lim = throwLimits(spec);
  const cp = clampParams(lim, params || {}, CP);
  const P = computePose(spec, lim, cp, site || {}, terrain);
  if (!out) out = { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } };
  setXYZ(out.position, P.x, P.y, P.z);
  const q = out.quaternion;
  if (q.set) q.set(P.qx, P.qy, P.qz, P.qw); else { q.x = P.qx; q.y = P.qy; q.z = P.qz; q.w = P.qw; }
  return out;
}
function setXYZ(v, x, y, z) { if (v.set) v.set(x, y, z); else { v.x = x; v.y = y; v.z = z; } }

/**
 * Full release state for applyThrow: pose + linear and angular velocity (world). Writes into `out`.
 * @returns out { position{x,y,z}, quaternion{x,y,z,w}, velocity{x,y,z}, angularVelocity{x,y,z}, speed, loft,
 *               releaseHeight (centre above the ground at release), onGround }
 */
export function throwRelease(spec, params, site, terrain, out = {}) {
  const lim = throwLimits(spec);
  const cp = clampParams(lim, params || {}, CP);
  const P = computePose(spec, lim, cp, site || {}, terrain);
  const speed = cp.power * lim.maxSpeed;
  let vx, vy, vz;
  if (P.onGround && cp.loft < 1e-3) {
    // shoved along the ground: follow the slope
    let dx = P.dx, dy = 0, dz = P.dz;
    const dn = dx * P.gnx + dz * P.gnz;
    dx -= dn * P.gnx; dy -= dn * P.gny; dz -= dn * P.gnz;
    const l = Math.hypot(dx, dy, dz) || 1;
    vx = dx / l * speed; vy = dy / l * speed; vz = dz / l * speed;
  } else {
    const cl = Math.cos(cp.loft), sl = Math.sin(cp.loft);
    vx = P.dx * cl * speed; vy = sl * speed; vz = P.dz * cl * speed;
  }
  // spin direction (see header)
  const rx = P.dz, rz = -P.dx;                      // topspin axis = Y x d = (dz, 0, -dx)
  const ur = P.ux * rx + P.uz * rz;
  let sgn;
  if (Math.abs(ur) > 0.3) sgn = ur >= 0 ? 1 : -1;
  else if (Math.abs(P.uy) > 0.3) sgn = P.uy >= 0 ? 1 : -1;
  else sgn = (P.ux * P.dx + P.uz * P.dz) >= 0 ? 1 : -1;
  const flat = Math.abs(Math.sin(cp.tilt));
  const om = sgn * cp.spin * lim.maxSpin * (1 - (1 - THROW.flatSpinFactor) * flat);
  out.position = out.position || { x: 0, y: 0, z: 0 };
  out.quaternion = out.quaternion || { x: 0, y: 0, z: 0, w: 1 };
  out.velocity = out.velocity || { x: 0, y: 0, z: 0 };
  out.angularVelocity = out.angularVelocity || { x: 0, y: 0, z: 0 };
  setXYZ(out.position, P.x, P.y, P.z);
  const q = out.quaternion; q.x = P.qx; q.y = P.qy; q.z = P.qz; q.w = P.qw;
  setXYZ(out.velocity, vx, vy, vz);
  setXYZ(out.angularVelocity, P.ux * om, P.uy * om, P.uz * om);
  out.speed = speed;
  out.loft = cp.loft;
  const gy = terrain && terrain.heightAt ? terrain.heightAt(P.x, P.z) : (site.position ? site.position.y : 0);
  out.releaseHeight = P.y - gy;
  out.onGround = P.onGround;
  return out;
}
