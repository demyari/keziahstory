// Tunable physics constants for TyreBody / throw.js in one place, so research-driven re-tuning is a data edit.
// Every value is read when a TyreBody is constructed (or per ground change), never per substep from here.
// Units SI. Change values here, run `node --test tests/physics.test.mjs` and `node tools/clipcheck.mjs`.

export const TUNING = {
  // ---- integration --------------------------------------------------------------------------------
  substep: 0.001,            // s (1 kHz)
  maxFrame: 0.05,            // s, cap per step() call
  stiffOmegaH: 0.35,
  fineGap: 0.002,            // m of penetration change per 1 ms substep above which the next ms is split
  fineSplit: 4,          // max omega*h of any single penalty contact (k <= (stiffOmegaH^2) m / h^2)

  // ---- ground contact (docs/research/dynamics.md 3, 5, 7.4, 7.5; tyre-mechanics.md 2, 12.3) ---------------
  // Rigid grounds (no SOIL entry and sinkage 0: sealed road, gravel, rock): the tyre alone is the spring.
  // Soft grounds: elastic soil spring k_g = ground.stiffness * groundKScale * 2 sqrt(W R) in series, plus a
  // PLASTIC rut whose depth follows Bekker pressure-sinkage for the current load (rate-limited state).
  groundKScale: 8,
  // Soil constants (n, kc N/m^(n+1), kphi N/m^(n+2)); plough = speed-squared ploughing term. Wong Table 2.3.
  SOIL: {
    pasture: { n: 0.7, kc: 5.27e3, kphi: 1515e3, plough: false },      // sandy loam
    longGrass: { n: 0.7, kc: 5.27e3, kphi: 1515e3, plough: false },
    scrub: { n: 0.7, kc: 5.27e3, kphi: 1515e3, plough: false },
    shell: { n: 1.1, kc: 0.99e3, kphi: 3000e3, plough: true },           // crushed shell: firmer than sand
    sand: { n: 1.1, kc: 0.99e3, kphi: 1528e3, plough: true, kScale: 3, rateUp: 2 }, // dry sand
    mud: { n: 0.5, kc: 3e3, kphi: 100e3, plough: true, kScale: 3, rateUp: 2 }, // "pugged mud" (estimate); soft, dead
    water: { n: 0.5, kc: 3e3, kphi: 100e3, plough: true, kScale: 3, rateUp: 4 }, // silty bed
    gravelRoad: null, sealedRoad: null, rock: null,
  },
  // Grass/turf hysteresis on top of Bekker compaction (small; Bekker already gives 0.03-0.08 on loam)
  SOIL_RR_EXTRA: { pasture: 0.008, longGrass: 0.02, scrub: 0.04 },
  // Release Phase 1: on turf the static Bekker rut over-charges a big, unloaded, free-rolling wheel (an earthmover
  // had rrTotal 0.154 on Awhitu pasture, 5x a road bike's slowing). Its compaction term is scaled by sqrt(refR / R)
  // for wheels bigger than refR m, and capped at max. Mud and sand are not turf: they still plough.
  TURF_RR: { ids: ['pasture', 'longGrass'], refR: 0.35, max: 0.035 },
  soilDensity: 1600,         // kg/m^3 for ploughing 1/2 rho b z v^2
  rutRateUp: 0.5,            // m/s: how fast soil yields under a rising load (rate-strengthening: impacts sink less)
  rutRateDown: 1.0,          // m/s max: climbing out of the rut / onto firmer ground (dynamics.md 7.5)
  rutClimbLength: 0.6,       // m of travel to climb out of the rut at speed
  rutMaxFrac: 0.6, rutMax: 0.35,   // cap: 0.6 x section height (static Bekker overestimates millisecond impacts)
  loadFilterTime: 0.05,      // s, load low-pass for the sinkage
  // Vegetation drag F = W (eb + 1/2 mA v^2) (dynamics.md 5): mA fresh mass flattened per m^2, eb work per m^2
  // Grazed pasture carries about 2000 kg of dry matter per hectare, roughly 1 kg of fresh grass per m^2, of which a
  // rolling tyre throws about half forward; rank grass is two to three times that. Long grass and scrub were halved and
  // more in 1.26 ("the tall grasses, it's too aggressive"): a car tyre at 12 m/s on flat long grass now has 8.1 m/s after
  // 4 s against 8.8 on pasture (it had 7.1).
  VEG: { pasture: { mA: 0.22, eb: 1.2 }, longGrass: { mA: 0.4, eb: 3 }, scrub: { mA: 3, eb: 150 } },
  // The sward: pasture is not bare soil but a springy, lossy mat of grass and thatch that a tyre rides IN. Without a
  // car on top a pumped tyre is far stiffer than that mat, so the mat is what keeps a rolling wheel in touch with the
  // ground over small bumps (and soaks up their kicks). d = depth (m) it compresses before the tyre meets firm
  // ground, E = its stiffness (Pa: pressure to flatten it fully), e = how much of a blow it gives back.
  // The contact spring is  k_mat = (E / d) x tyre width x contact length at depth d  for the first d metres, then
  // the tyre (and soil) as before.
  imbMaxG: 6,                // cap on the shaking force of a lopsided wheel, in multiples of its weight
  matRateScale: 0.08,        // m/s over which the sward's push changes between squashing and springing back
  MAT: {
    pasture: { d: 0.04, E: 40e3, e: 0.35 },
    longGrass: { d: 0.10, E: 25e3, e: 0.25 },
    scrub: { d: 0.12, E: 60e3, e: 0.2 },
  },
  // Ground's own restitution for a rigid indenter (series energy rule e^2 = (kg et^2 + kt eg^2)/(kt + kg))
  GROUND_E: { pasture: 0.35, longGrass: 0.25, scrub: 0.2, shell: 0.3, sand: 0.1, mud: 0.05, water: 0.05,
    gravelRoad: 0.5, sealedRoad: 0.9, rock: 0.9 },
  // Hunt-Crossley normal law F = k d (1 + chi d'), chi = 8(1-e)/(5 e v0) (Flores): no force step at touch-down
  hcMinSpeed: 0.5,           // m/s floor on the episode impact speed
  hcSpeedMemory: 1.0,        // s, impact speed relaxes toward the current approach rate while in contact
  eSpeedSlope: 0.01, eSpeedRef: 4, eSpeedFloor: 0.8,   // e_tyre * max(floor, 1 - slope (v - ref))
  restZeta: 0.1, restDampSpeed: 0.3,                   // light linear damping near rest only
  rimStrikeGain: 10,         // rim strike stiffness = gain x k_tyre beyond spec.bumpStop (lossy)
  rimStrikeDamp: 0.6,
  // Crown scan (dynamics.md 7.4): fixed angles about "down" (filtered normal), deepest sample + parabola refine,
  // extended outward (up to SCAN_MAX in tyreBody) while the deepest sample sits at the edge.
  scanStep: 0.23,            // rad (13 deg); depth error between samples <= a (1 - cos 6.5 deg) = 0.6 % of a
  scanRefine: false,
  scanArc: 0.1,              // m of tread per scan step at most (big tyres scan finer)
  scanSpan: 0.92,            // rad (53 deg) always scanned either side of 'down'
  // (the whole +-scanSpan is always scanned: a partial scan misses risers ahead and then
                             // finds them already deep = energy injection)
  sampleCacheDist: 0.01,     // m: terrain samples are reused (extrapolated along the gradient) within this distance
  farGap: 0.25,              // m: crown well clear of the ground -> skip the scan (airborne)
  normalFilterDist: 0.25,    // m of travel, and
  normalFilterTime: 0.03,    // s: low-pass of the contact normal
  nyRefFreePen: 0.002,       // m: the depth metric's reference normal may move only while the tyre is this lightly loaded
  nyRefRelax: 0.03,          // s
  treadWeights: [0.25, 0.5, 0.25],
  ringFadeEl: 0.3,           // ring weight = 1 - el/ringFadeEl (el = cos of the tyre's tilt from upright)
  shoulderFadeEl: 0.15,      // shoulder/crown tread points fade out below this el (lying flat)
  flopOval: 0.4,             // displayed oval of a collapsed (folding road) bare tyre

  // ---- friction / rolling --------------------------------------------------------------------------
  vReg: 0.1,                 // m/s friction regularisation
  tangentMassFrac: 0.4,      // effective tangential mass at a contact (friction stability caps)
  // Stick-slip friction: anchor spring per contact (dynamics.md 4); mu_static = 1.1 mu on hard ground
  tanStiffFrac: 0.7, tanZeta: 0.7, staticMuHard: 1.1,
  rrSizeRef: 0.35,           // ground rollRes scaled by sqrt(rrSizeRef / R), clamped:
  rrSizeMin: 0.45, rrSizeMax: 1.6,
  slopeSteer: 0.375,         // share of the torque gravity would have on a tyre held square to a side slope (turns it downhill;
                             // 1.5 in 1.22-1.24, a quarter since 1.25, the player's call: throws drifted off the line aimed)
  slopeSteerPeak: 8,         // (30 until 1.23: aims ran together down the fall line) the most load (times the tyre's weight) a landing counts for in slope steer
  // Hit assist (1.23): a tyre rolling on the ground turns gently toward the nearest thing worth hitting a little ahead,
  // so a throw roughly at something reaches it. Turning is a yaw of the whole tyre (velocity, spin and pose together),
  // so it costs no speed. rate: the most it turns (rad/s); near/range: m ahead it looks; cone: half-angle (rad) it looks
  // in; gain: how hard it closes the angle (1 = just in time); minSpeed: m/s below which it does nothing.
  // With a spot aimed at (body.goal) it steers back toward it after a knock, and turns only onto things on the way.
  // It only picks what the tyre goes through: a loose thing up to massRatio times the tyre's mass, or a fixed one no
  // stiffer than softStiff (N/m: a pumpkin, a telly, a drum; not a caravan or a stack of pallets).
  // objects: false since 1.24 (the player's call: it felt like a magnet). Only a spot the player picked is steered for.
  // Giving way (1.26, user: "reduce the slow down of the tyre when hitting buildings and large objects"): a tyre faster than
  // minSpeed m/s that hits anything that can break, fall, burst or be knocked away (a building, a caravan, a car, a
  // lantern pole) goes through once the thing has taken frac of its speed plus add m/s, and the thing goes down. Before
  // this a house took ~220 N s (a car tyre at 12 m/s carries ~220) and a heavy thing bounced the tyre back. Trees give
  // way too (1.26, the user: "trees need to be the same as buildings"; props/flora.js). Rocks, the edge walls and the
  // unbreakable scenery have no give and stop it as before. Any tyre over minSpeed, even a light one, gets through (the user, on review: "keep it like that").
  give: { minSpeed: 4, frac: 0.25, add: 0.5 },
  hitAssist: { objects: false, rate: 0.4, near: 3, range: 20, cone: 0.5236, gain: 1.6, minSpeed: 2.5, massRatio: 3, softStiff: 50000,
    hop: 0.6,                                      // m above the ground it still works at (a fast tyre skips along in little hops)
    goalNear: 5, goalCone: 1.2, onTheWay: 3.5 },  // a spot aimed at: left alone within goalNear m, not chased past goalCone rad, things within onTheWay m of the line to it
  pivotScrub: 0.12,          // pivot (yaw) scrub torque = mu N W * pivotScrub at low speed
  ringRollRes: 6,            // multiple of rolling resistance for a sidewall ring rolling on its edge (wobble decay)
  spinDampAxial: 0.001,      // air spin damping, * Ia (1/s) (was 0.02: 20x too lossy, tyre-mechanics P1-3)
  spinDampDiam: 0.001,

  // ---- air / water ---------------------------------------------------------------------------------
  rhoAir: 1.225,
  waterCd: 1.0,
  waterLinear: 0.6,          // 1/s linear water drag per unit submerged fraction
  waterChop: 0.03,           // rocking torque (fraction of m g rMid) that tips a floating tyre flat
  pondDepth: 1.2,            // m, farm dam depth below its surface when terrain does not say

  // ---- launch (applyLaunch, tests / simulator) ----------------------------------------------------------
  launchEnergy: 350, launchMaxSpeed: 14, launchMinSpeed: 1.5,
};

// Human throwing model (throw.js). One ordinary adult.
export const THROW = {
  launchSpeed: 9,            // m/s at full power, for every wheel alike (1.22: launched, not thrown by a person; 14 in 1.22-1.23,
                             // 9 since 1.24, the player's call: "why do all the tyres fly off the ramp")
  // Free throw speed of a liftable object: v = vThrow0 / (1 + (m* / mThrowRef)^throwExp), m* = size-penalised mass.
  // (~13 m/s for a 1 kg wheel, ~7 m/s for a 9 kg bare car tyre, ~5 m/s for an 18 kg car wheel, ~3 m/s at 40 kg.)
  vThrow0: 15, mThrowRef: 8.2, throwExp: 0.88,
  sizeRefDiameter: 0.6,      // wheels bigger than this are awkward: m* = m * (1 + sizePenalty * (D - ref))
  sizePenalty: 0.6,
  // Liftability L in 0..1 = 1 / (1 + (m* / mLift)^liftExp): 25 kg ~0.8, 35 kg 0.5, 60 kg ~0.1.
  mLift: 35, liftExp: 4,
  // Shove (wheel stood up and pushed): energy-limited, v = sqrt(2 E / (m + Ia/R^2)).
  shoveEnergy: 500, shoveMaxSpeed: 4,       // ~4 m/s for an un-liftable wheel (dynamics.md 8, P1-6)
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
