// Ground materials for Tyre Roll: Awhitu. Owned by the terrain agent; read by physics, audio, scoring.
//
// Field meanings (see ARCHITECTURE.md):
//   mu          Coulomb friction, rubber on that surface.
//   rollRes     extra rolling-resistance coefficient the ground adds (soft ground >> road).
//   restitution ground bounciness contribution (0..1).
//   stiffness   N/m per metre of contact; damping N*s/m - ground compliance in series with the tyre.
//   sinkage     metres the tyre sinks before the ground firms up.
//   drag        extra velocity-proportional resistance while touching/pushing through the surface, as a
//               deceleration per unit speed (1/s): a_drag = drag * v (multiply by mass for a force).
//   isWater     buoyancy + water drag instead of solid contact.
//   color       base render colour (terrain vertex colours start from this).
//
// Friction numbers are from typical rubber-on-surface tables (vehicle/tyre literature, ASTM skid data):
// dry asphalt chip-seal 0.8-0.9, loose gravel 0.55-0.65, grass 0.35-0.6 depending on dew/length,
// mud 0.25-0.35, dry sand ~0.5 (but very high rolling resistance, 0.15-0.3, because the tyre bulldozes).
// Rolling resistance values are ground-added coefficients (a truck tyre on asphalt has ~0.006-0.01 itself).
//
// Every entry also gets `index` (0..n-1), used by Terrain's Uint8 ground map. GROUND_LIST[index] -> entry.

export const GROUNDS = {
  // Short, sheep-grazed ryegrass/clover over clay loam. Morning dew common on Awhitu -> mid friction.
  pasture: { id: 'pasture', name: 'Pasture', mu: 0.55, rollRes: 0.05, restitution: 0.25, stiffness: 2.0e5, damping: 6e3, sinkage: 0.015, drag: 0, isWater: false, color: 0x5f8f3a },
  // Rank / ungrazed grass, kikuyu and dune grass: slippery stalks (0.45), grabs the tyre (drag) and soaks up bounce.
  longGrass: { id: 'longGrass', name: 'Long grass', mu: 0.45, rollRes: 0.1, restitution: 0.16, stiffness: 1.4e5, damping: 7e3, sinkage: 0.04, drag: 0.35, isWater: false, color: 0x84984a },
  // Pugged gateway / trough mud and the Manukau tidal mudflat: low friction (0.3), deep and sticky, almost no bounce.
  mud: { id: 'mud', name: 'Mud', mu: 0.3, rollRes: 0.2, restitution: 0.04, stiffness: 5e4, damping: 1.2e4, sinkage: 0.12, drag: 0.25, isWater: false, color: 0x5a5038 },
  // Farm track: compacted grey gravel with a loose top layer (0.6).
  gravelRoad: { id: 'gravelRoad', name: 'Gravel road', mu: 0.6, rollRes: 0.025, restitution: 0.32, stiffness: 6e5, damping: 8e3, sinkage: 0.005, drag: 0, isWater: false, color: 0x9d978a },
  // Awhitu Road chip-seal: dry rubber on asphalt 0.85, hard and lively.
  sealedRoad: { id: 'sealedRoad', name: 'Sealed road', mu: 0.85, rollRes: 0.012, restitution: 0.45, stiffness: 2.0e6, damping: 1.0e4, sinkage: 0, drag: 0, isWater: false, color: 0x404245 },
  // West-coast black ironsand (titanomagnetite): fair grip (0.5) but the tyre ploughs - huge rolling resistance and sinkage.
  sand: { id: 'sand', name: 'Black sand', mu: 0.5, rollRes: 0.24, restitution: 0.06, stiffness: 8e4, damping: 1.0e4, sinkage: 0.08, drag: 0.1, isWater: false, color: 0x2f2d2c },
  // Papa (mudstone) / sandstone outcrop on the steepest faces: hard, bouncy, slightly greasy when damp (0.65).
  rock: { id: 'rock', name: 'Papa rock', mu: 0.65, rollRes: 0.015, restitution: 0.5, stiffness: 3.0e6, damping: 1.0e4, sinkage: 0, drag: 0, isWater: false, color: 0x9a8f79 },
  // Gorse, mānuka and bush scrub in gullies: springy, high drag - tyres plough in and stop.
  scrub: { id: 'scrub', name: 'Gorse scrub', mu: 0.45, rollRes: 0.12, restitution: 0.12, stiffness: 9e4, damping: 9e3, sinkage: 0.05, drag: 2.5, isWater: false, color: 0x3d5a2a },
  // Crushed cockle-shell bank on the harbour edge: firm, grippy, light-coloured.
  shell: { id: 'shell', name: 'Shell bank', mu: 0.6, rollRes: 0.06, restitution: 0.22, stiffness: 4e5, damping: 8e3, sinkage: 0.02, drag: 0, isWater: false, color: 0xd8d0bc },
  // Sea, harbour and farm dam. Contact values describe the soft silty bed in case the tyre reaches the bottom;
  // drag here is extra water drag on top of whatever buoyancy/drag model physics applies.
  water: { id: 'water', name: 'Water', mu: 0.3, rollRes: 0.25, restitution: 0.02, stiffness: 5e4, damping: 1.5e4, sinkage: 0.15, drag: 1.5, isWater: true, color: 0x2f6f78, density: 1025 },
  // A flooded rice paddy (Kumano, 1.21): a hand of water over soft, sticky mud. Not deep enough to float a tyre (it
  // rolls on the mud underneath) but it grabs and splashes. Added last so every older ground keeps its index.
  paddy: { id: 'paddy', name: 'Rice paddy', mu: 0.3, rollRes: 0.22, restitution: 0.03, stiffness: 5e4, damping: 1.3e4, sinkage: 0.1, drag: 0.9, isWater: false, color: 0x5a6a50 },
  // Volcanic ash and scoria on the flank of Fuji (1.28): packed cinders, loose on top. Fast (the tyre rides on it rather
  // than ploughing, as climbers run down the 'sand run'), a little loose (0.5), and dead underfoot: almost no bounce.
  // Added last so every older ground keeps its index.
  ash: { id: 'ash', name: 'Volcanic ash', mu: 0.5, rollRes: 0.03, restitution: 0.1, stiffness: 2.5e5, damping: 9e3, sinkage: 0.02, drag: 0, isWater: false, color: 0x3a302c },
};

// Display-only extras (do not affect physics): HUD label, a short player hint, the colour a tyre track leaves,
// and the micro-relief character (see terrain/micro.js) for anyone placing tufts/stones.
const DISPLAY = {
  pasture: { label: 'Pasture', hint: 'short grazed grass, a bit bumpy', trackColor: 0x4f7a2e, rough: 'tussock humps, the odd rabbit hole' },
  longGrass: { label: 'Long grass', hint: 'grabby rank grass, slows you down', trackColor: 0x6e7f3a, rough: 'hidden clumps' },
  mud: { label: 'Mud', hint: "boggy, it'll bog down", trackColor: 0x2e261c, rough: 'hoof-pocked, pugged' },
  gravelRoad: { label: 'Gravel track', hint: 'loose gravel, fast but skittish', trackColor: 0x6f685c, rough: 'washboard, potholes' },
  sealedRoad: { label: 'Sealed road', hint: 'smooth and fast', trackColor: 0x232426, rough: 'smooth' },
  sand: { label: 'Black sand', hint: 'soft ironsand, digs in', trackColor: 0x1a1918, rough: 'ripples, hummocks' },
  rock: { label: 'Papa rock', hint: 'hard and bouncy', trackColor: 0x8a8f8f, rough: 'ledges' },
  scrub: { label: 'Gorse', hint: 'prickly scrub, stops you dead', trackColor: 0x3a4424, rough: 'roots and hummocks' },
  shell: { label: 'Shell bank', hint: 'crunchy cockle shell', trackColor: 0xbdb6a5, rough: 'gentle' },
  water: { label: 'Water', hint: 'splash!', trackColor: 0x2f5c60, rough: 'flat' },
  paddy: { label: 'Rice paddy', hint: 'water over mud: it grabs', trackColor: 0x3a4436, rough: 'flat' },
  ash: { label: 'Volcanic ash', hint: 'loose cinders, fast and dead', trackColor: 0x241c1a, rough: 'ribs and cinders' },
};
for (const [k, d] of Object.entries(DISPLAY)) Object.assign(GROUNDS[k], d);

export const GROUND_LIST = Object.values(GROUNDS);
GROUND_LIST.forEach((g, i) => { g.index = i; });

/** Look up a ground entry by numeric index (as stored in Terrain.groundMap). */
export function groundByIndex(i) {
  return GROUND_LIST[i] || GROUNDS.pasture;
}
