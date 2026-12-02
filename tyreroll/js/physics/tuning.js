// Tunable physics constants for TyreBody / throw.js in one place, so research-driven re-tuning is a data edit.
// Every value is read when a TyreBody is constructed (or per ground change), never per substep from here.
// Units SI. Change values here, run `node --test tests/physics.test.mjs` and `node tools/clipcheck.mjs`.

export const TUNING = {
  // ---- integration --------------------------------------------------------------------------------
  substep: 0.001,            // s (1 kHz)
  maxFrame: 0.05,            // s, cap per step() call
  stiffOmegaH: 0.5,          // max omega*h of any single penalty contact (k <= (stiffOmegaH^2) m / h^2)

  // ---- ground contact -------------------------------------------------------------------------------
  // Ground spring in series with the tyre: k_g = ground.stiffness * groundKScale * 2*sqrt(W*R).
  // (grounds.js stiffness is "per metre of contact"; x8 makes firm turf ~5-10x stiffer than a car tyre, so the
  //  tyre - not the paddock - does most of the squashing, as in reality.)
  groundKScale: 8,
  // Combined restitution = tyre restitution * clamp(restA + restB * ground.restitution, restMin, 1).
  restA: 0.35, restB: 1.3, restMin: 0.2,
  // Soft layer ("sinkage"): the ground yields until its bearing pressure matches the tyre's contact pressure.
  // Effective layer depth = ground.sinkage * clamp((p_contact / sinkRefPressure)^sinkExp, sinkMinFrac, sinkMaxFrac).
  // Narrow high-pressure tyres knife in; wide soft (or bare) tyres float on top.
  sinkRefPressure: 1.0e6, sinkExp: 0.5, sinkMinFrac: 0.08, sinkMaxFrac: 1.5,
  softSupport: 1.1,          // soft layer carries softSupport * m g at full depth (so it sinks ~1/softSupport of it)
  softRebound: 0.3,          // fraction of the soft-layer force given back while unloading (plastic soil)
  bareContactPressureMin: 1.0e4,  // Pa, floor for a bare (unpressurised) tyre's contact pressure
  solidContactPressure: 1.0e6,    // Pa, solid rubber tyre
  carcassContactPressure: 2.0e4,  // Pa added to inflation pressure for a pumped tyre (carcass/belt stiffness)
  rimStrikeFrac: 0.72,       // tyre deflection / section height where a rimmed tyre bottoms out
  bareCollapseFrac: 0.85,    // same for a bare tyre (opposite tread meets)
  rimStrikeGain: 5,          // extra stiffness multiple beyond the strike point

  // Tread sample points (circle, angle from the lowest point toward the direction of travel, weight).
  // Extra crown points at +-17/37/63 deg only engage on concave ground (steps, gullies, terrace risers, bumps
  // between samples) or deep landings (the contact patch growing).
  treadWeights: [0.25, 0.5, 0.25],
  crownExtraAngles: [0.3, -0.3, 0.65, -0.65, 1.1, -1.1],
  crownExtraWeight: 1.0,       // relative to the lowest-point weights; the patch is normalised (see tyreBody)
  concaveGate: 0.005,        // m: sample the next extra angle out only if the ground there rises this much above the plane
  facetCos: 0.985,           // a tread point's local normal turning more than ~10 deg in one substep = facet switch
  penRelax: 0.08,            // s, how fast a facet-switch depth jump is eased in (see tyreBody pass 1)
  ringRadiusFrac: 1.0,       // sidewall ring (lying flat) radius / core radius (its outer shoulder)
  ringFadeEl: 0.3,           // ring weight = 1 - el/ringFadeEl (el = sin of the axle's angle from the normal = cos tilt)
  shoulderFadeEl: 0.15,      // shoulder tread points fade out below this el (lying flat)

  // ---- friction / rolling --------------------------------------------------------------------------
  vReg: 0.1,                 // m/s friction regularisation
  tangentMassFrac: 0.4,      // effective tangential mass at a contact (for the implicit friction cap)
  rrSizeRef: 0.35,           // ground rollRes scaled by sqrt(rrSizeRef / R), clamped:
  rrSizeMin: 0.45, rrSizeMax: 1.6,
  // ground rollRes also scales with how deep this tyre sinks (compaction / bulldozing resistance, Bekker-style):
  // x clamp((sinkFrac / rrSinkRef)^rrSinkExp, rrSinkMin, rrSinkMax); a car tyre is the reference (factor ~1).
  rrSinkRef: 0.5, rrSinkExp: 0.5, rrSinkMin: 0.4, rrSinkMax: 1.6,
  // Vegetation drag (ground.drag, documented as 1/s) is applied as a FORCE that scales with the tyre's frontal
  // contact, not its mass: F = drag * vegRefMass * (W / vegRefWidth) * sqrt(vegRefRadius / R) * share * v.
  // A 20 kg, 0.2 m wide, 0.3 m radius wheel feels exactly ground.drag; a truck wheel ploughs through, a bike stops.
  vegRefMass: 20, vegRefWidth: 0.2, vegRefRadius: 0.3,
  pivotScrub: 0.12,          // pivot (yaw) scrub torque = mu N W * pivotScrub at low speed
  ringRollRes: 6,            // multiple of rolling resistance for a sidewall ring rolling on its edge (wobble decay)
  spinDampAxial: 0.02,       // air spin damping, * Ia (1/s)
  spinDampDiam: 0.002,

  // ---- air / water ---------------------------------------------------------------------------------
  rhoAir: 1.225,
  waterCd: 1.0,
  waterLinear: 0.6,          // 1/s linear water drag per unit submerged fraction
  waterChop: 0.03,           // rocking torque (fraction of m g rMid) that tips a floating tyre flat
  pondDepth: 1.2,            // m, farm dam depth below its surface when terrain does not say

  // ---- carcass ovalisation mode (renderer only, for now) ------------------------------------------------
  // q'' = w^2 (gain * floppy * Fn/(k R) - q) - 2 zeta w q',  w = sqrt(k_tyre / (ovalMassFrac * tyreMass))
  ovalMassFrac: 0.5, ovalZeta: 0.06, ovalGain: 1.0, ovalMax: 0.35, ovalFreqMin: 2 * Math.PI * 4, ovalFreqMax: 2 * Math.PI * 40,

  // ---- launch (applyLaunch, tests / simulator) ----------------------------------------------------------
  launchEnergy: 700, launchMaxSpeed: 14, launchMinSpeed: 1.5,
};

// Human throwing model (throw.js). One ordinary adult.
export const THROW = {
  // Free throw speed of a liftable object: v = vThrow0 / (1 + (m* / mThrowRef)^throwExp), m* = size-penalised mass.
  // (~13 m/s for a 1 kg wheel, ~7 m/s for a 9 kg bare car tyre, ~5 m/s for an 18 kg car wheel, ~3 m/s at 40 kg.)
  vThrow0: 15, mThrowRef: 8.2, throwExp: 0.88,
  sizeRefDiameter: 0.6,      // wheels bigger than this are awkward: m* = m * (1 + sizePenalty * (D - ref))
  sizePenalty: 0.6,
  // Liftability L in 0..1 = 1 / (1 + (m* / mLift)^liftExp): 25 kg ~0.8, 35 kg 0.5, 60 kg ~0.1.
  mLift: 35, liftExp: 4,
  // Shove (wheel stood up and pushed): energy-limited, v = sqrt(2 E / (m + Ia/R^2)).
  shoveEnergy: 600, shoveMaxSpeed: 7,
  maxLoftLight: 0.95,        // rad (~55 deg) for a light wheel, scaled by L^2
  releaseHeightHands: 1.1,   // m, wheel centre at release when carried (chest/waist)
  releaseForward: 0.6,       // m in front of the thrower
  heldTiltHeavy: 0.2,        // rad of tilt a person can hold on an un-liftable wheel standing on the ground
  spinOverRoll: 1.15,        // spin +1 on an upright release = 1.15 x pure rolling at max speed
  spinEnergyFrac: 0.8,       // rotational energy budget = spinEnergyFrac * translational KE at max speed + spinEnergyBase
  spinEnergyBase: 30,
  flatSpinFactor: 0.6,       // spin reduction when the wheel is flat (frisbee/discus wrist spin < rolling spin)
  maxSpinAbs: 60,            // rad/s
};
