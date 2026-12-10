// Shared by the planners: throw a set of wheels from a launch spot in the real simulation, the way the game does it:
// from the platform of the launch ramp, which points wherever the throw is aimed.
import { buildWheelSpec } from '../../js/data/tyres.js';
import { TyreBody } from '../../js/physics/tyreBody.js';
import { throwLimits } from '../../js/physics/throw.js';
import { RampSet, launchRampDef, areaRampDefs } from '../../js/world/ramps.js';
import { RunEnd } from '../../js/game/runEnd.js';

export const WHEELS = [['car', 'steel', 1], ['car', 'none', 1], ['roadBike', 'bikeSpoked', 0], ['mtb', 'bikeSpoked', 0], ['truck', 'truckSteel', 1],
  ['motoDirt', 'motoWire', 0], ['tractorRear', 'tractorSteel', 0], ['dragSlick', 'steel', 1], ['aircraft', 'aircraftAlloy', 1]];

/**
 * @param stage  ramp definitions that stand on the hill besides the launch ramp (the stage's own ramps), or []
 * @returns runs [{ path: [[x, y, z, vx, vz, airborne 0|1, speed, onRampIndex]...] (60 per second), dist, air, maxH, aim, power, wheel, R }]
 *          Ramp index 0 is the launch ramp; the stage's ramps follow in order.
 */
export function simulateThrows(terrain, props, site, { wheels = WHEELS, aims = [0], powers = [1], stage = [], seconds = 100 } = {}) {
  const runs = [];
  // PLAN_QUICK=1: a rough plan in minutes for trying a map out: the car tyre only, full power, three aims
  // (PLAN_QUICK=car: the car tyre only, every aim and power: enough crossings for plan-targets' hoops)
  if (process.env.PLAN_QUICK === 'car') wheels = wheels.slice(0, 1);
  else if (process.env.PLAN_QUICK) { aims = aims.length > 3 ? [aims[0], aims[aims.length >> 1], aims[aims.length - 1]] : aims; powers = powers.slice(-1); wheels = wheels.slice(0, 1); }
  for (const aim of aims) {
    const own = areaRampDefs(terrain, stage);       // (the place's own jumps, as the game builds them)
    terrain.setRamps(new RampSet(terrain, [launchRampDef(site, aim), ...stage, ...own]));
    if (props.keepOff) props.keepOff([...stage, ...own]);        // (as the game does: ramps clear their own ground)
    const stand = { x: site.position.x, y: terrain.heightAt(site.position.x, site.position.z), z: site.position.z };
    for (const [tid, rid, si] of wheels) for (const power of powers) {
      const spec = buildWheelSpec(tid, rid, si), lim = throwLimits(spec);
      props.reset();
      const b = new TyreBody(spec);
      b.applyThrow({ power, aimYaw: aim, loft: lim.canLift ? 0.08 : 0, tilt: 0, yawOffset: 0, spin: 0.8, position: stand, heading: site.heading, terrain });
      let stopped = false; b.onEvent = (t) => { if (t === 'stopped') stopped = true; };
      const end = new RunEnd();     // (1.25: the game also calls a run over once it is out of puff, game/runEnd.js)
      const path = [];
      for (let i = 0; i < 60 * seconds && !stopped; i++) {
        b.step(1 / 60, terrain, props); props.update(1 / 60);
        if (end.step(1 / 60, (i + 1) / 60, b.stats.speed)) stopped = true;
        const g = b.contact && b.contact.active ? b.ground : null;
        path.push([b.position.x, b.position.y, b.position.z, b.velocity.x, b.velocity.z, g ? 0 : 1, b.stats.speed, g && g.id === 'ramp' ? g.rampIndex : -1]);
      }
      runs.push({ path, dist: b.stats.distance, air: b.stats.longestAir || 0, maxH: b.stats.maxHeightAboveGround || 0, aim, power, wheel: tid, R: spec.outerRadius });
    }
  }
  terrain.setRamps(null);
  if (props.keepOff) props.keepOff(null);
  return runs;
}

/** The Big Air stage's giant ski jump: straight down the line from the foot of its launch ramp. */
export function bigAirJump(site) {
  const fx = -Math.sin(site.heading), fz = -Math.cos(site.heading), A = 44;
  const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;
  return { kind: 'ski', x: r1(site.position.x + fx * A), z: r1(site.position.z + fz * A), dx: r3(fx), dz: r3(fz), L: 36, W: 14, lip: 0.2 };
}
