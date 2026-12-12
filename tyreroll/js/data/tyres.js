// Tyre + rim catalogue and wheel-spec builder for Tyre Roll: Awhitu.
// Owned by the physics agent. Pure data + maths, no THREE dependency (works in Node).
//
// buildWheelSpec(tyreId, rimId, sizeIndex) -> spec consumed by TyreBody (js/physics/tyreBody.js)
// and by the renderer (js/render/wheelMesh.js). SI units throughout (m, kg, s, N, Pa).
//
// Sources for masses / pressures (retail + manufacturer listings, rounded; brands vary by +-15%):
//  - Bicycle: Continental GP5000 700x25c ~215 g, 28c ~250 g; Maxxis Minion DHF 29x2.4 EXO ~950-1000 g;
//    BMX 20x2.2 folding ~550-650 g; kids' 16x2.125 wire bead ~500-600 g. ETRTO bead-seat diameters
//    (ISO 5775): 700c/29" = 622 mm, 27.5" = 584, 20" BMX = 406, 16" = 305, 12" = 203.
//  - Motorcycle: Michelin Pilot Road 120/70ZR17 ~4.5 kg, 180/55ZR17 ~6.5 kg; Dunlop MX 80/100-21 ~3.8 kg,
//    110/100-18 ~5.5 kg; scooter 120/70-12 ~3.2 kg. Pressures 2.5/2.9 bar road, ~1 bar off-road.
//  - Car: 175/65R14 ~6.7 kg, 205/55R16 ~8.5-9 kg, 265/70R17 mud-terrain (BFG KM3) ~23-24 kg; placards 210-240 kPa.
//  - LT/van: 195/75R16C ~12 kg, 215/75R16C ~14 kg, 450-475 kPa.
//  - Truck: 295/80R22.5 61-73 kg (Bohnenkamp: Semperit Runner D2 61.8 kg, Michelin X Works 66.4 kg),
//    11R22.5 57-63 kg (Sailun SDR1 57.8 kg, Windpower WDC53 62.8 kg); 385/65R22.5 ~70 kg. 760-900 kPa.
//  - Tractor: 18.4R38 (=460/85R38) 108-146 kg (Alliance 324 114 kg, BKT TR135 115 kg, CEAT Farmax R85 146 kg),
//    520/85R42 ~230 kg, 650/65R38 ~250 kg; 80-160 kPa. Fronts 380/70R24 ~70 kg, 11.2R24 ~45 kg.
//  - OTR: 29.5R25 L3 loader ~624 kg (Westlake WR03 listing 1375 lb), 23.5R25 ~410 kg; 40.00R57 haul truck ~3.9 t.
//  - Forklift solid resilient: 6.50-10 ~34 kg, 18x7-8 ~15 kg, 28x9-15 ~54 kg.
//  - Rims: pressed steel 16x6.5 ~9.5 kg, cast alloy 16x7 ~8.5 kg, 22.5x8.25 steel truck ~36 kg,
//    W15x38 tractor ~110 kg incl. centre, 25-25.00/3.5 five-piece OTR rim ~350 kg, 700c wheel ~0.9 kg (rim 450 g,
//    hub 250 g, 32 spokes ~180 g), 21" wire moto wheel ~5.5 kg, 17" cast moto 4.4/6 kg.
//  - Vertical tyre stiffness: passenger cars typically 150-300 kN/m, trucks 0.8-1.2 MN/m (ride-model literature,
//    e.g. Flat-Trac studies; ~12-14 % stiffer per +10 % pressure). We use k = 2.4 * p * sqrt(W * D) + carcass,
//    i.e. pressure x growth rate of the contact patch with deflection, which lands in those ranges.

const IN = 0.0254;
const RHO_STEEL = 7850, RHO_ALU = 2700, RHO_WOOD = 700, RHO_TYRE = 1250; // tyre = rubber + steel/textile cords

// ---------------------------------------------------------------------------------------------
// Size parsing
// ---------------------------------------------------------------------------------------------

/**
 * Parse a tyre size code into { width, sectionHeight, rimRadius, outerRadius } (metres).
 * Supported:
 *   ISO metric   "205/55R16", "120/70ZR17", "80/100-21", "195/75R16C", "460/85R38"
 *   ETRTO (bike) "25-622"  (section width - bead seat diameter, mm)
 *   Flotation    "25x8-12", "18x8.50-8", "35x12.50R17", "28x9-15" (overall dia x width - rim, inches)
 *   Inch/numeric "18.4R38", "11R22.5", "29.5R25", "4.00-8", "6.50-10" (width - rim, inches; aspect from opts)
 */
export function parseTyreSize(code, opts = {}) {
  const s = String(code).replace(/\s+/g, '').toUpperCase();
  let m;
  if ((m = s.match(/^(\d{2,3})\/(\d{2,3})Z?[RB-]?-?(\d+(?:\.\d+)?)C?$/))) {
    const width = +m[1] / 1000, aspect = +m[2] / 100, rimRadius = (+m[3] * IN) / 2;
    const sectionHeight = width * aspect;
    return { width, sectionHeight, rimRadius, outerRadius: rimRadius + sectionHeight };
  }
  if ((m = s.match(/^(\d{2})-(\d{3})$/))) {
    const width = +m[1] / 1000, rimRadius = +m[2] / 2000;
    const sectionHeight = width * (opts.aspect ?? 0.95); // bike tyres are ~round in section
    return { width, sectionHeight, rimRadius, outerRadius: rimRadius + sectionHeight };
  }
  if ((m = s.match(/^(\d+(?:\.\d+)?)X(\d+(?:\.\d+)?)[R-](\d+(?:\.\d+)?)$/))) {
    const outerRadius = (+m[1] * IN) / 2, width = +m[2] * IN, rimRadius = (+m[3] * IN) / 2;
    return { width, sectionHeight: outerRadius - rimRadius, rimRadius, outerRadius };
  }
  if ((m = s.match(/^(\d+(?:\.\d+)?)[R-](\d+(?:\.\d+)?)$/))) {
    const width = +m[1] * IN, rimRadius = (+m[2] * IN) / 2;
    const sectionHeight = width * (opts.aspect ?? 0.9);
    return { width, sectionHeight, rimRadius, outerRadius: rimRadius + sectionHeight };
  }
  throw new Error(`Unrecognised tyre size "${code}"`);
}

// ---------------------------------------------------------------------------------------------
// Tyres
// ---------------------------------------------------------------------------------------------
// Per type: family (rim compatibility), crr (rolling resistance on a hard surface, inflated),
// mu (rubber grip factor, multiplies ground.mu), restitution (inflated, on hard ground),
// rimWidthFactor (rim width / section width), shoulder (shoulder radius / sectionHeight, or 'round'),
// rimDuty (rim mass multiplier for heavy-duty fitments).
// Per size: code, label, mass (kg, tyre only), pressureKPa (typical cold pressure), optional aspect,
// pattern override, description override.

export const TYRES = [
  {
    id: 'kidsBike', bead: 'wire', casing: 'thick', preferredRim: 'bikeSpoked', name: "Kids' bike tyre", category: 'bike', family: 'bike',
    description: 'Knobbly little tyre off a hand-me-down bike. Light, bouncy, goes everywhere it should not.',
    blurb: 'Light and bouncy', crr: 0.012, mu: 1.0, restitution: 0.6, rimWidthFactor: 0.55, shoulder: 'round',
    pattern: 'block', tyreColor: 0x202022, sidewallColor: 0x3a3a3a,
    sizes: [
      { code: '57-203', label: '12 x 2.125"', mass: 0.40, pressureKPa: 240 },
      { code: '57-305', label: '16 x 2.125"', mass: 0.55, pressureKPa: 240 },
      { code: '50-406', label: '20 x 1.95"', mass: 0.62, pressureKPa: 280 },
    ],
  },
  {
    id: 'roadBike', bead: 'folding', casing: 'thin', preferredRim: 'bikeSpoked', name: 'Road bike tyre', category: 'bike', family: 'bike',
    description: 'Skinny high-pressure racing slick. Barely weighs a thing and rolls forever on the seal.',
    blurb: 'Skinny and fast', crr: 0.0045, mu: 1.05, restitution: 0.62, rimWidthFactor: 0.72, shoulder: 'round',
    pattern: 'slick', tyreColor: 0x1b1b1d, sidewallColor: 0xb89a62,
    sizes: [
      { code: '25-622', label: '700 x 25c', mass: 0.22, pressureKPa: 620 },
      { code: '28-622', label: '700 x 28c', mass: 0.26, pressureKPa: 550 },
      { code: '32-622', label: '700 x 32c', mass: 0.33, pressureKPa: 450 },
    ],
  },
  {
    id: 'mtb', bead: 'folding', casing: 'thick', preferredRim: 'bikeSpoked', name: 'Mountain bike tyre', category: 'bike', family: 'bike',
    description: 'Fat knobbly trail tyre at low pressure. Grips the paddock, shrugs off the bumps.',
    blurb: 'Grippy and fat', crr: 0.012, mu: 1.0, restitution: 0.55, rimWidthFactor: 0.5, shoulder: 'round',
    pattern: 'knobby', tyreColor: 0x1d1d1f, sidewallColor: 0x2c2c2c,
    sizes: [
      { code: '57-622', label: '29 x 2.25"', mass: 0.75, pressureKPa: 180 },
      { code: '61-622', label: '29 x 2.4"', mass: 0.95, pressureKPa: 165 },
      { code: '66-584', label: '27.5 x 2.6"', mass: 0.95, pressureKPa: 150 },
    ],
  },
  {
    id: 'bmx', bead: 'wire', casing: 'thick', preferredRim: 'bikeSpoked', name: 'BMX tyre', category: 'bike', family: 'bike',
    description: 'Stubby 20 inch tyre pumped hard for the pump track. Pops off everything.',
    blurb: 'Hard and poppy', crr: 0.008, mu: 1.0, restitution: 0.64, rimWidthFactor: 0.55, shoulder: 'round',
    pattern: 'block', tyreColor: 0x1e1e20, sidewallColor: 0x8e2a2a,
    sizes: [
      { code: '47-406', label: '20 x 1.75"', mass: 0.45, pressureKPa: 480 },
      { code: '55-406', label: '20 x 2.2"', mass: 0.60, pressureKPa: 450 },
    ],
  },
  {
    id: 'wheelbarrow', preferredRim: 'steel', name: 'Wheelbarrow tyre', category: 'other', family: 'small',
    description: 'From the old barrow behind the woolshed. Chunky zigzag tread, perpetually a bit flat.',
    blurb: 'Stubby and stubborn', crr: 0.02, mu: 0.95, restitution: 0.5, rimWidthFactor: 0.65, shoulder: 0.45,
    pattern: 'block', tread: 'barrowRib', rimColor: 0xb3261e, tyreColor: 0x222224, sidewallColor: 0x2d2d2d,
    sizes: [
      { code: '3.50-8', label: '3.50-8', mass: 1.6, pressureKPa: 200, aspect: 1.0 },
      { code: '4.00-8', label: '4.00-8', mass: 2.0, pressureKPa: 200, aspect: 1.0 },
    ],
  },
  {
    // (1.39: every size the same knobbly quad / UTV mudder, so S / M / L only scales it; no mower turf tyres)
    id: 'atv', preferredRim: 'steel', name: 'Quad / UTV mudder tyre', category: 'other', family: 'atv',
    description: 'Knobbly balloon tyres off the farm quad and the side-by-side. Soft as a pillow, about 5 psi.',
    blurb: 'Squishy balloon', crr: 0.018, mu: 0.95, restitution: 0.45, rimWidthFactor: 0.8, shoulder: 0.4,
    pattern: 'lug', tread: 'atv', tyreColor: 0x1f1f21, sidewallColor: 0x2b2b2b,
    sizes: [
      { code: '22x8-10', label: 'Quad 22x8-10', mass: 5.4, pressureKPa: 35 },
      { code: '25x10-12', label: 'Quad rear 25x10-12', mass: 8.6, pressureKPa: 35 },
      { code: '28x12-14', label: 'UTV 28x12-14', mass: 12.5, pressureKPa: 40 },
    ],
  },
  {
    id: 'motoRoad', preferredRim: 'motoCast', name: 'Motorbike / scooter tyre', category: 'motorbike', family: 'moto',
    description: 'Round-profile road tyre built to lean. Spins up like a gyroscope and holds its line.',
    blurb: 'Leans and carves', crr: 0.012, mu: 1.05, restitution: 0.6, rimWidthFactor: 0.76, shoulder: 'round',
    pattern: 'road', tyreColor: 0x19191b, sidewallColor: 0xcfcfcf,
    sizes: [
      { code: '120/70-12', label: 'Scooter 120/70-12', mass: 3.2, pressureKPa: 200 },
      { code: '120/70ZR17', label: 'Front 120/70R17', mass: 4.6, pressureKPa: 250 },
      { code: '180/55ZR17', label: 'Rear 180/55R17', mass: 6.5, pressureKPa: 290 },
    ],
  },
  {
    id: 'motoDirt', preferredRim: 'motoWire', name: 'Dirt bike tyre', category: 'motorbike', family: 'moto',
    description: 'Tall skinny motocross knobbly. Built for ruts and air time.',
    blurb: 'Tall and knobbly', crr: 0.02, mu: 1.0, restitution: 0.55, rimWidthFactor: 0.45, shoulder: 'round',
    pattern: 'knobby', tyreColor: 0x1c1c1e, sidewallColor: 0x2b2b2b,
    sizes: [
      { code: '80/100-21', label: 'Front 80/100-21', mass: 3.9, pressureKPa: 100 },
      { code: '110/100-18', label: 'Rear 110/100-18', mass: 5.5, pressureKPa: 100 },
    ],
  },
  {
    id: 'car', preferredRim: 'alloy', name: 'Car tyre', category: 'car', family: 'car',
    description: 'Everyday road radial, from a little hatchback up to a big ute.',
    blurb: 'The classic', crr: 0.010, mu: 1.0, restitution: 0.65, rimWidthFactor: 0.8, shoulder: 0.3,
    pattern: 'road', tyreColor: 0x1b1b1d, sidewallColor: 0x2c2c2e,
    sizes: [
      { code: '175/65R14', label: '175/65R14', mass: 6.7, pressureKPa: 220 },
      { code: '205/55R16', label: '205/55R16', mass: 8.6, pressureKPa: 230 },
      { code: '235/50R18', label: '235/50R18', mass: 11.2, pressureKPa: 240 },
    ],
  },
  {
    id: 'van', preferredRim: 'steel', name: 'Van / light truck tyre', category: 'car', family: 'car',
    description: 'Commercial "C" tyre off a courier van. Stiff carcass, high pressure, heavy for its size.',
    blurb: 'Stiff workhorse', crr: 0.009, mu: 1.0, restitution: 0.62, rimWidthFactor: 0.78, shoulder: 0.28, rimDuty: 1.2,
    pattern: 'road', tyreColor: 0x1b1b1d, sidewallColor: 0x2c2c2e,
    sizes: [
      { code: '195/75R16C', label: '195/75R16C', mass: 12.0, pressureKPa: 450 },
      { code: '215/75R16C', label: '215/75R16C', mass: 14.0, pressureKPa: 475 },
    ],
  },
  {
    id: 'truck', preferredRim: 'truckSteel', name: 'Heavy truck tyre', category: 'truck', family: 'truck',
    description: 'Off a stock truck. 60-70 kg of steel-belted rubber at over 8 bar. Fences beware.',
    blurb: 'Heavy hitter', crr: 0.0065, mu: 0.95, restitution: 0.6, rimWidthFactor: 0.72, shoulder: 0.25,
    pattern: 'road', tread: 'truckRib', tyreColor: 0x1d1d1f, sidewallColor: 0x2e2e30,
    sizes: [
      { code: '11R22.5', label: '11R22.5', mass: 59, pressureKPa: 760, aspect: 0.86 },
      { code: '295/80R22.5', label: '295/80R22.5', mass: 66, pressureKPa: 830 },
      { code: '385/65R22.5', label: '385/65R22.5 trailer', mass: 72, pressureKPa: 900 },
    ],
  },
  {
    id: 'tractorRear', preferredRim: 'tractorSteel', name: 'Tractor rear tyre', category: 'tractor', family: 'ag',
    description: 'Big chevron-lugged drive tyre at barely 1 bar. Taller than you and it knows it.',
    blurb: 'Big and soft', crr: 0.014, mu: 0.9, restitution: 0.45, rimWidthFactor: 0.82, shoulder: 0.35, rimDuty: 1.0,
    pattern: 'lug', tyreColor: 0x202022, sidewallColor: 0x2b2b2b,
    sizes: [
      { code: '18.4R38', label: '18.4R38', mass: 140, pressureKPa: 110, aspect: 0.84 },
      { code: '520/85R42', label: '520/85R42', mass: 230, pressureKPa: 110 },
      { code: '710/70R42', label: '710/70R42 big', mass: 395, pressureKPa: 120 },
      { code: '650/65R38', label: '650/65R38', mass: 255, pressureKPa: 100 },
    ],
  },
  {
    id: 'tractorFront', preferredRim: 'tractorSteel', name: 'Tractor front tyre', category: 'tractor', family: 'ag',
    description: 'Three-rib steering tyre off the front of the tractor. Every size the same ribbed Fergie type.',
    blurb: 'Ribbed and stubborn', crr: 0.02, mu: 0.9, restitution: 0.48, rimWidthFactor: 0.8, shoulder: 0.35, rimDuty: 0.9,
    pattern: 'road', tread: 'triRib', tyreColor: 0x202022, sidewallColor: 0x2b2b2b,
    sizes: [
      { code: '6.00-16', label: '6.00-16 ribbed', mass: 14, pressureKPa: 250, aspect: 1.0 },
      { code: '7.50-16', label: '7.50-16 ribbed', mass: 18, pressureKPa: 250, aspect: 1.0 },
      { code: '10.00-16', label: '10.00-16 ribbed', mass: 29, pressureKPa: 240, aspect: 0.95 },
    ],
  },
  {
    id: 'earthmover', preferredRim: 'tractorSteel', name: 'Earthmover tyre', category: 'earthmover', family: 'otr',
    description: 'Borrowed off a loader at the quarry. Weighs as much as a small car. Nothing stops it.',
    blurb: 'Absolute unit', crr: 0.015, mu: 0.9, restitution: 0.42, rimWidthFactor: 0.85, shoulder: 0.3, rimDuty: 3.0,
    pattern: 'block', tread: 'loader', tyreColor: 0x232325, sidewallColor: 0x2e2e2e,
    sizes: [
      { code: '20.5R25', label: '20.5R25 loader', mass: 310, pressureKPa: 450, aspect: 0.83 },
      { code: '23.5R25', label: '23.5R25 loader', mass: 410, pressureKPa: 450, aspect: 0.83 },
      { code: '29.5R25', label: '29.5R25 loader', mass: 624, pressureKPa: 450, aspect: 0.83 },
    ],
  },
  {
    // Rigid dump truck (quarry / mine haul) tyres: Michelin/Bridgestone data-book masses, 6-7 bar.
    id: 'dumpTruck', preferredRim: 'tractorSteel', name: 'Dump truck tyre', category: 'earthmover', family: 'otr',
    description: 'Off a rigid dump truck at the quarry. Rock tread a hand deep, and it takes a crane to stand it up.',
    blurb: 'Quarry giant', crr: 0.014, mu: 0.9, restitution: 0.42, rimWidthFactor: 0.8, shoulder: 0.3, rimDuty: 3.0,
    pattern: 'block', tread: 'rock', tyreColor: 0x222224, sidewallColor: 0x303030,
    sizes: [
      { code: '18.00R33', label: '18.00R33 · 35 t', mass: 520, pressureKPa: 650, aspect: 0.98 },
      { code: '24.00R35', label: '24.00R35 · 60 t', mass: 900, pressureKPa: 700, aspect: 0.98 },
      { code: '27.00R49', label: '27.00R49 · 100 t', mass: 1750, pressureKPa: 700, aspect: 0.98 },
    ],
  },
  {
    // Aircraft tyres: small, immensely strong, very high pressure (bias ply, ribbed). Sizes are diameter x width - rim (in).
    id: 'aircraft', preferredRim: 'aircraftAlloy', name: 'Aircraft tyre', category: 'aircraft', family: 'aircraft',
    description: 'Ribbed, rock hard and built to hit a runway at 250 km/h. Pumped to pressures a car tyre would burst at.',
    blurb: 'Rock hard, bounces like mad', crr: 0.012, mu: 0.95, restitution: 0.6, rimWidthFactor: 0.7, shoulder: 0.45,
    pattern: 'road', tread: 'ribs', tyreColor: 0x1c1c1e, sidewallColor: 0x2c2c2e,
    sizes: [
      { code: '17.5x6.3-6', label: '6.00-6 Cessna', mass: 3.4, pressureKPa: 290 },
      { code: '22x5.75-12', label: '22x5.75-12 jet', mass: 9.5, pressureKPa: 1100 },
      { code: '44.5x16.5-21', label: 'H44.5x16.5-21 airliner', mass: 95, pressureKPa: 1400 },
    ],
  },
  {
    // Drag racing tyres: wrinkle-wall slicks run at 0.4-0.8 bar (1.39: slicks only, no skinny front runner).
    id: 'dragSlick', preferredRim: 'alloy', name: 'Drag slick', category: 'car', family: 'car',
    description: 'Soft, sticky wrinkle-wall slick off a drag car, run nearly flat. Grips like glue and bounces like a beanbag.',
    blurb: 'Sticky and dead soft', crr: 0.02, mu: 1.2, restitution: 0.5, rimWidthFactor: 0.8, shoulder: 0.35,
    pattern: 'slick', tyreColor: 0x19191b, sidewallColor: 0xe8e2d0,
    sizes: [
      { code: '26x8.5-15', label: '26x8.5-15 slick', mass: 7.4, pressureKPa: 90 },
      { code: '28x10.5-15', label: '28x10.5-15 slick', mass: 9.8, pressureKPa: 80 },
      { code: '33x16-15', label: '33x16-15 big slick', mass: 17, pressureKPa: 55 },
      { code: '36x17.5-16', label: '36x17.5-16 top fuel', mass: 23, pressureKPa: 48 },
    ],
  },
  {
    id: 'forklift', preferredRim: 'steel', name: 'Solid forklift tyre', category: 'other', family: 'small', solid: true,
    description: 'Solid rubber, no air at all. Heavy, dead-ish bounce, and it will never go flat.',
    blurb: 'Solid rubber', crr: 0.02, mu: 0.9, restitution: 0.45, rimWidthFactor: 0.7, shoulder: 0.22, rimDuty: 1.4,
    pattern: 'block', tread: 'solidLug', rimColor: 0xd9a514, tyreColor: 0x2a2a2a, sidewallColor: 0x3a3a3a,
    sizes: [
      { code: '18x7-8', label: '18x7-8', mass: 15, pressureKPa: 0 },
      { code: '6.50-10', label: '6.50-10', mass: 34, pressureKPa: 0, aspect: 0.98 },
      { code: '28x9-15', label: '28x9-15', mass: 54, pressureKPa: 0 },
    ],
  },
];

// ---------------------------------------------------------------------------------------------
// Rims
// ---------------------------------------------------------------------------------------------
// Mass model: m = refMass * (D * Wr) / (refD * refW) * duty   (barrel + disc area scales with D x width),
// plus `hubMass` (kg, fixed) for spoked wheels; spoke mass scales with spoke length.
// Mass split for inertia: barrel (thin shell at rim radius), disc (solid disc to 0.8 r), hub (at ~0.1 r),
// spokes (rods hub -> rim).

export const RIMS = [
  { id: 'none', name: 'No rim', description: 'Just the tyre. Floppy, unpressurised and unpredictable.', style: 'none', families: [] },
  {
    id: 'steel', name: 'Pressed steel', style: 'steel', families: ['car', 'small', 'atv'], density: RHO_STEEL,
    description: 'Plain black pressed-steel wheel. Heavy, cheap, indestructible.',
    ref: { D: 16 * IN, W: 6.5 * IN, mass: 9.5 }, split: { barrel: 0.6, disc: 0.4 }, color: 0x2b2d30,
  },
  {
    id: 'alloy', name: 'Cast alloy', style: 'alloy5', families: ['car', 'atv'], density: RHO_ALU,
    description: 'Five-spoke cast aluminium. Lighter than steel, shinier than steel.',
    ref: { D: 16 * IN, W: 7 * IN, mass: 8.5 }, split: { barrel: 0.55, disc: 0.45 }, color: 0xb9bfc6, spokeCount: 5,
  },
  {
    id: 'chrome', name: 'Chrome mag', style: 'chrome', families: ['car'], density: RHO_STEEL * 0.5 + RHO_ALU * 0.5,
    description: 'Deep-dish chrome bling. Heavy plating, heavy wallet, very shiny.',
    ref: { D: 16 * IN, W: 7 * IN, mass: 11.5 }, split: { barrel: 0.6, disc: 0.4 }, color: 0xe9eef2, spokeCount: 6,
  },
  {
    id: 'bikeSpoked', name: 'Spoked bike wheel', style: 'spoked', families: ['bike'], density: RHO_ALU,
    description: 'Aluminium rim, 32 steel spokes and a hub. Light and springy.',
    ref: { D: 0.622, W: 0.019, mass: 0.45 }, hubMass: 0.25, spokeMassPerM: 0.018, spokeCount: 32,
    split: { barrel: 1, disc: 0 }, color: 0xaeb3b8,
  },
  {
    id: 'bikeAlloy', name: 'Aero alloy bike wheel', style: 'alloy5', families: ['bike'], density: RHO_ALU,
    description: 'Deep aero rim with five fat alloy spokes. Stiff, fast and a bit loud.',
    ref: { D: 0.622, W: 0.021, mass: 0.65 }, split: { barrel: 0.6, disc: 0.4 }, color: 0x333840, spokeCount: 5,
  },
  {
    id: 'motoWire', name: 'Wire-spoked moto wheel', style: 'wire', families: ['moto'], density: RHO_ALU,
    description: 'Laced 36-spoke motorbike wheel, motocross style. Flexes, survives.',
    ref: { D: 21 * IN, W: 1.6 * IN, mass: 2.4 }, hubMass: 1.6, spokeMassPerM: 0.14, spokeCount: 36,
    split: { barrel: 1, disc: 0 }, color: 0x8a8f95,
  },
  {
    id: 'motoCast', name: 'Cast moto wheel', style: 'alloy5', families: ['moto'], density: RHO_ALU,
    description: 'Three-spoke cast aluminium sportsbike wheel.',
    ref: { D: 17 * IN, W: 3.5 * IN, mass: 4.4 }, split: { barrel: 0.55, disc: 0.45 }, color: 0x2a2c30, spokeCount: 3,
  },
  {
    id: 'truckSteel', name: 'Truck steel wheel', style: 'truck', families: ['truck'], density: RHO_STEEL,
    description: '10-stud 22.5 inch steel truck wheel. Thirty-odd kilos of it.',
    ref: { D: 22.5 * IN, W: 8.25 * IN, mass: 36 }, split: { barrel: 0.6, disc: 0.4 }, color: 0xd9d9d6,
  },
  {
    id: 'truckAlloy', name: 'Forged alloy truck wheel', style: 'truck', families: ['truck'], density: RHO_ALU,
    description: 'Polished forged aluminium 22.5 inch truck wheel. Fourteen kilos lighter than steel.',
    ref: { D: 22.5 * IN, W: 8.25 * IN, mass: 22 }, split: { barrel: 0.6, disc: 0.4 }, color: 0xe6ebf0,
  },
  {
    id: 'aircraftAlloy', name: 'Forged aircraft wheel', style: 'aircraft', families: ['aircraft'], density: RHO_ALU,
    description: 'Two forged alloy halves bolted together around the tyre. Light for its size and brutally strong.',
    ref: { D: 21 * IN, W: 12 * IN, mass: 34 }, split: { barrel: 0.55, disc: 0.45 }, color: 0xe2dfd2,
  },
  {
    id: 'tractorSteel', name: 'Tractor / OTR steel rim', style: 'tractor', families: ['ag', 'otr'], density: RHO_STEEL,
    description: 'Heavy farm or quarry steel rim with a bolted centre. Seriously heavy.',
    ref: { D: 38 * IN, W: 15 * IN, mass: 110 }, split: { barrel: 0.65, disc: 0.35 }, color: 0xc8a62a,
  },
  {
    id: 'otrHeavy', name: 'Heavy quarry steel rim', style: 'tractor', families: ['ag', 'otr'], density: RHO_STEEL,
    description: 'Multi-piece quarry rim with a lock ring, in gunmetal. Heavier than the farm one.',
    ref: { D: 38 * IN, W: 15 * IN, mass: 128 }, split: { barrel: 0.6, disc: 0.4 }, color: 0x3a3f45,
  },
  {
    // (1.39: no longer offered on any tyre; kept so an old save or a test can still build one)
    id: 'wood', name: 'Wooden cart wheel', style: 'wood', families: [], density: RHO_WOOD,
    description: 'Hand-made wooden wheel from the old dray. Not airtight, so the tyre is just along for the ride.',
    ref: { D: 0.9, W: 0.08, mass: 22 }, hubMass: 0, split: { barrel: 0.55, disc: 0, spokes: 0.25, hub: 0.2 },
    color: 0x8a5a2b, spokeCount: 12, airtight: false,
  },
];

// Carcass construction per tyre type (stiffness formula, docs/research/tyre-mechanics.md 12.1).
const CONSTRUCTION = {
  kidsBike: 'round', roadBike: 'round', mtb: 'round', bmx: 'round', wheelbarrow: 'bias', atv: 'bias',
  motoRoad: 'round', motoDirt: 'bias', car: 'radial', van: 'radial', truck: 'radialHD', tractorRear: 'ag',
  tractorFront: 'ag', earthmover: 'radialHD', forklift: 'solid',
  dumpTruck: 'radialHD', aircraft: 'bias', dragSlick: 'bias',
};

// (no prototype: an id such as 'constructor' finds nothing, rather than something every object has)
const TYRE_BY_ID = Object.assign(Object.create(null), Object.fromEntries(TYRES.map(t => [t.id, t])));
const RIM_BY_ID = Object.assign(Object.create(null), Object.fromEntries(RIMS.map(r => [r.id, r])));

/**
 * Rims (objects) that fit this tyre type, excluding 'none'; the usual fitment first. Only what that kind of vehicle
 * really runs (1.39): bikes spoked or aero alloy; motorbikes wire or cast; cars steel, alloy or chrome; the quad mudder
 * steel or alloy; a barrow or forklift pressed steel; trucks steel or forged alloy; tractors and quarry tyres the farm
 * or quarry steel rim; aircraft the forged wheel. No wooden cart wheel on anything.
 */
export function rimsFor(tyreId) {
  const t = TYRE_BY_ID[tyreId];
  if (!t) return [];
  const list = RIMS.filter(r => r.id !== 'none' && r.families.includes(t.family));
  // the usual fitment first (menus default to the first entry), the flashy ones last
  const rank = r => (r.id === t.preferredRim ? 0 : r.id === 'chrome' ? 2 : 1);
  return list.sort((x, y) => rank(x) - rank(y));
}

/** Does this rim go on this tyre (one of rimsFor, or no rim on a tyre that has air)? */
export function rimFits(tyreId, rimId) {
  const t = TYRE_BY_ID[tyreId];
  if (!t) return false;
  if (rimId === 'none') return !t.solid;
  return rimsFor(tyreId).some(r => r.id === rimId);
}

// ---------------------------------------------------------------------------------------------
// Inertia helpers (axis = axle). All return { m, ia, id } with ia about the axle, id about a diameter
// through the wheel centre.
// ---------------------------------------------------------------------------------------------
function thinRing(m, r, w) { return { m, ia: m * r * r, id: m * (r * r / 2 + w * w / 12) }; }
function annulusPlates(m, r0, r1, z) { // two flat annular plates at axial +-z
  const rr = (r0 * r0 + r1 * r1);
  return { m, ia: m * rr / 2, id: m * (rr / 4 + z * z) };
}
function solidDisc(m, r, t) { return { m, ia: m * r * r / 2, id: m * (r * r / 4 + t * t / 12) }; }
function solidAnnulus(m, r0, r1, w) { // thick uniform annulus (solid tyre)
  const rr = r0 * r0 + r1 * r1;
  return { m, ia: m * rr / 2, id: m * (rr / 4 + w * w / 12) };
}
function spokes(m, rh, r, w) { // rods from hub to rim, splayed to +-w/2 at the hub
  const ia = m * (r * r + r * rh + rh * rh) / 3;
  return { m, ia, id: ia / 2 + m * w * w / 12 };
}
function sum(...parts) {
  const o = { m: 0, ia: 0, id: 0 };
  for (const p of parts) { o.m += p.m; o.ia += p.ia; o.id += p.id; }
  return o;
}

// Tyre inertia: tread band (thin ring near the outer radius) + sidewalls (annular plates) + bead bundles.
function tyreInertia(mass, R, ri, W, sh, solid) {
  if (solid) return solidAnnulus(mass, ri, R, W);
  const tTread = Math.min(sh * 0.25, 0.012 + sh * 0.08);
  const tread = thinRing(mass * 0.6, R - tTread / 2, W);
  const side = annulusPlates(mass * 0.3, ri + sh * 0.05, R - tTread, W * 0.45);
  const bead = thinRing(mass * 0.1, ri + 0.004, W * 0.7);
  return sum(tread, side, bead);
}

/** Damping coefficient for a linear spring-mass with restitution e. */
export function dampingRatioForRestitution(e) {
  const l = Math.log(Math.min(0.999, Math.max(0.005, e)));
  return -l / Math.sqrt(Math.PI * Math.PI + l * l);
}

// ---------------------------------------------------------------------------------------------
// buildWheelSpec
// ---------------------------------------------------------------------------------------------

/**
 * Build a physics + visual spec for one wheel.
 * @param {string} tyreId   one of TYRES[].id
 * @param {string|null} rimId  one of RIMS[].id, or 'none'/null for a bare tyre. An incompatible rim falls
 *                             back to the first compatible one.
 * @param {number} sizeIndex index into the tyre's sizes (clamped)
 * @param {object} [opts]
 * @param {number} [opts.pressureKPa] inflation pressure, if not the usual one (rimmed, airtight wheels only; clamped to
 *        the tyre's pressureRange). More air: stiffer, bouncier, rolls more freely, less grip, digs into soft ground.
 *        Less air: softer, deader, more grip, more rolling resistance, and it bottoms on the rim sooner.
 * @param {{kind:'none'|'balanced'|'lopsided'|'wobble', amount:number}} [opts.weights] lead on the wheel; amount = added
 *        mass as a fraction of the wheel's own (0..0.6). balanced: spread round the rim (a heavier flywheel);
 *        lopsided: all in one lump (it hops); wobble: two lumps on opposite sides and opposite faces (it shimmies).
 */
export const WEIGHT_KINDS = ['none', 'balanced', 'lopsided', 'wobble'];

/** Lowest and highest pressure (kPa) this tyre size can be set to: a third of the usual up to 1.6 times it. */
export function pressureRange(tyreId, sizeIndex = 0) {
  const t = TYRE_BY_ID[tyreId] || TYRES[0];
  const size = t.sizes[Math.max(0, Math.min(t.sizes.length - 1, sizeIndex | 0))];
  const rated = size.pressureKPa;
  return { min: Math.max(15, Math.round(rated * 0.33)), max: Math.round(rated * 1.6), rated };
}

export function buildWheelSpec(tyreId, rimId = 'none', sizeIndex = 0, opts = {}) {
  const t = TYRE_BY_ID[tyreId] || TYRES[0];
  const si = Math.max(0, Math.min(t.sizes.length - 1, sizeIndex | 0));
  const size = t.sizes[si];
  const dims = parseTyreSize(size.code, size);
  const R = dims.outerRadius, W = dims.width, sh = dims.sectionHeight, ri = dims.rimRadius;

  let rim = rimId && rimId !== 'none' ? RIM_BY_ID[rimId] : null;
  if (rim) {
    const fits = rimsFor(t.id);
    if (!fits.includes(rim)) rim = fits[0] || null;
  }
  const hasRim = !!rim;
  const solid = !!t.solid;
  const tyreMass = size.mass;

  // ---- rim mass + inertia -------------------------------------------------------------------
  let rimMass = 0, rimI = { m: 0, ia: 0, id: 0 }, rimVolume = 0;
  const rimW = W * t.rimWidthFactor;
  if (rim) {
    const ref = rim.ref;
    const duty = t.rimDuty || 1;
    const areaScale = (2 * ri * rimW) / (ref.D * ref.W);
    let mBody = ref.mass * areaScale * duty;
    let mHub = 0, mSpokes = 0;
    if (rim.hubMass != null && rim.spokeMassPerM) {
      mHub = rim.hubMass * Math.sqrt(Math.max(0.2, 2 * ri / ref.D)) * duty;
      mSpokes = rim.spokeMassPerM * rim.spokeCount * ri * 0.9 * duty;
    }
    if (rim.id === 'wood') { // scale whole wooden wheel by size: felloe+spokes+hub
      mBody = ref.mass * Math.pow((2 * ri) / ref.D, 2) * Math.max(0.6, rimW / ref.W);
      mBody = Math.max(1.0, mBody);
    }
    rimMass = mBody + mHub + mSpokes;
    const sp = rim.split;
    const parts = [thinRing(mBody * sp.barrel, ri - 0.004, rimW)];
    if (sp.disc) parts.push(solidDisc(mBody * sp.disc, ri * 0.8, rimW * 0.15));
    if (sp.spokes) parts.push(spokes(mBody * sp.spokes, ri * 0.15, ri * 0.95, rimW));
    if (sp.hub) parts.push(solidDisc(mBody * sp.hub, ri * 0.15, rimW * 1.5));
    if (mHub) parts.push(solidDisc(mHub, Math.min(0.05, ri * 0.12), rimW * 2));
    if (mSpokes) parts.push(spokes(mSpokes, Math.min(0.03, ri * 0.08), ri * 0.98, Math.max(0.05, rimW * 3)));
    rimI = sum(...parts);
    rimVolume = rimMass / rim.density;
  }

  // ---- tyre inertia ---------------------------------------------------------------------------
  const tyreI = tyreInertia(tyreMass, R, ri, W, sh, solid);
  const total = sum(tyreI, rimI);
  const mass = tyreMass + rimMass;

  // ---- stiffness, restitution, rolling resistance (docs/research/tyre-mechanics.md sections 1-4, 12.1) ------
  // Per construction: k = k_air (pressure x contact-patch growth) + k_struct (carcass). Restitution follows the
  // pneumatic share of the stiffness: air is a nearly lossless spring, rubber is not:
  //   e = exp(-(pi/2) (0.35 (1 - phi) + 0.05 phi)),  phi = k_air / k  (whole wheels on rigid ground: 0.85-0.94).
  const airtight = hasRim && rim.airtight !== false && !solid;
  const pr = pressureRange(t.id, si);
  const pKPa = airtight ? Math.max(pr.min, Math.min(pr.max, Number.isFinite(opts && opts.pressureKPa) ? opts.pressureKPa : size.pressureKPa)) : 0;
  const pRatio = airtight ? pKPa / size.pressureKPa : 1;          // 1 = the usual pressure
  const p = pKPa * 1000;
  const construction = CONSTRUCTION[t.id] || 'radial';
  const D = 2 * R, AR = 100 * sh / W;
  // (the carcass's own stiffness does not change with pressure: it is worked out at the usual pressure, and the air
  //  part then scales with whatever pressure has been set)
  const pRated = airtight ? size.pressureKPa * 1000 : 0;
  let kAir = 0, kStruct;
  switch (construction) {
    case 'radial': kAir = 2.75 * pRated * Math.sqrt(Math.max(0.6, 1.03 - 0.004 * AR) * W * D);
      kStruct = Math.min(450 * tyreMass / sh, kAir ? 0.20 * kAir : Infinity); break;
    case 'radialHD': kAir = 0.85 * 2.75 * pRated * Math.sqrt(Math.max(0.6, 1.03 - 0.004 * AR) * W * D);
      kStruct = Math.min(450 * tyreMass / sh, kAir ? 0.15 * kAir : Infinity); break;
    case 'round': kAir = 1.7 * pRated * Math.sqrt(W * D); kStruct = 300 * tyreMass / sh; break;
    case 'bias': kAir = 2.0 * pRated * Math.sqrt(W * D); kStruct = 300 * tyreMass / sh; break;
    case 'ag': kAir = 5.27 * pRated * W * (2 * ri); kStruct = Math.max(60e3, (172 - 1.77 * (2 * ri) / IN) * 1e3); break;
    default: kStruct = 450 * tyreMass / sh;
  }
  kAir *= pRatio;
  if (!Number.isFinite(kStruct)) kStruct = 450 * tyreMass / sh;
  const pattern0 = size.pattern || t.pattern;
  const lugPenalty = { lug: 0.05, knobby: 0.03, block: 0.02 }[pattern0] || 0;
  const eFromPhi = (phi) => Math.exp(-(Math.PI / 2) * (0.35 * (1 - phi) + 0.05 * phi));
  const crrBase = size.crr ?? t.crr;
  let radialStiffness, restitution, rollingResistance, carcass = null, floppy = 0;
  if (solid) {
    radialStiffness = 1.2e7 * W; restitution = 0.58; rollingResistance = crrBase;
  } else if (airtight) {
    radialStiffness = kAir + kStruct;
    // a soft tyre flexes more on every hit and gives less of it back; a hard one rings
    restitution = Math.min(0.95, (eFromPhi(kAir / radialStiffness) - lugPenalty) * Math.max(0.6, Math.min(1.08, Math.pow(pRatio, 0.3))));
    // rolling resistance falls as the tyre is pumped up (less flexing): about pressure^-0.5 (SAE J1269-type fits)
    rollingResistance = crrBase * Math.pow(pRatio, -0.5);
  } else if (hasRim) {                       // wooden wheel: beads held by the rim, no air
    radialStiffness = 1.5 * kStruct; restitution = 0.5; rollingResistance = 0.08; floppy = 0.3;
  } else {
    // Bare tyre: a ring. Ovalisation (n = 2) mode stiffness K2 (section 3.2/4.3); bicycle tyres by bead/casing.
    const Rm = (R + ri) / 2, G_RHO = 1.5e6 / 1150;
    let K2, zeta2 = 0.12;
    if (t.family === 'bike') {
      const EIb = t.bead === 'wire' ? 0.2 : t.casing === 'thick' ? 0.02 : 0.004;     // N m^2, both beads
      K2 = 9 * Math.PI * EIb / (ri * ri * ri) + 0.6 * tyreMass / (Rm * Rm) * (t.casing === 'thin' ? 8 : 60);
      zeta2 = 0.2;
    } else {
      K2 = (construction === 'bias' ? 1.5 : 1) * 0.3375 * G_RHO * tyreMass / (Rm * Rm);
    }
    const sag = tyreMass * 9.81 / K2;
    carcass = {
      K2, M2: 0.625 * tyreMass, zeta2, kc: 1.25 * K2, foldAt: 0.45 * R,
      f2: Math.sqrt(K2 / (0.625 * tyreMass)) / (2 * Math.PI),
      sag, rollable: sag / R < 0.03 ? 'hoop' : sag / R < 0.20 ? 'floppy' : 'collapses',
    };
    radialStiffness = carcass.kc;            // contact spring of the tread against the ground (series with the mode)
    restitution = 0.58;                      // rubber material value; the COM bounce (~0.5) emerges from the mode
    rollingResistance = Math.min(0.08, 1.25 * tyreMass * 9.81 / (K2 * R) + 0.002);
    floppy = carcass.rollable === 'hoop' ? 0.5 : 1;
    if (carcass.rollable === 'collapses') {
      // a folding-bead road tyre cannot even hold its own shape: a limp band that slides, barely bounces, won't roll
      radialStiffness = Math.max(radialStiffness, tyreMass * 9.81 / 0.01);
      restitution = 0.1;
      rollingResistance = 0.3;
    }
  }
  const zeta = dampingRatioForRestitution(restitution);
  const radialDamping = 2 * zeta * Math.sqrt(radialStiffness * mass);
  // rim strike: a mounted pneumatic tyre bottoms onto its rim at this deflection
  const bumpStop = hasRim && !solid ? (t.family === 'bike' ? 0.85 : 0.75) * sh : Infinity;

  // Shoulder (crown) radius of the tread profile.
  const shoulderRadius = t.shoulder === 'round' ? W * 0.48 : Math.min(W * 0.45, sh * (typeof t.shoulder === 'number' ? t.shoulder : 0.3));

  // ---- volumes for buoyancy ---------------------------------------------------------------------
  const tTread = Math.min(sh * 0.25, 0.012 + sh * 0.08);
  const rubberVolume = tyreMass / (solid ? 1180 : RHO_TYRE);
  const envelopeVolume = 2 * Math.PI * (ri + sh / 2) * (0.85 * sh * W);
  const cavityVolume = solid ? 0 : Math.max(0, 2 * Math.PI * (ri + sh / 2) * 0.78 * (sh - tTread) * (W * 0.9) - rubberVolume * 0.3);
  // Sealed (rimmed, airtight): displaces the whole envelope + rim metal. Bare: rubber + air trapped inside the
  // casing, which slowly escapes (trappedAirLeakTime).
  const sealedVolume = solid ? rubberVolume + rimVolume : airtight ? Math.max(envelopeVolume, rubberVolume + cavityVolume) + rimVolume : rubberVolume + rimVolume;
  const trappedAirVolume = airtight || solid ? 0 : cavityVolume * 0.55;

  const pattern = size.pattern || t.pattern;
  const muByPattern = { slick: 1.0, road: 1.0, block: 0.97, knobby: 0.95, lug: 0.92, smooth: 0.88 };

  // Face-on solid fraction of the wheel's disc (air drag when it flies flat): a bare tyre is an annulus, spoked
  // wheels add ~8 % of the open centre (spokes + hub), disc wheels are solid.
  const annulus = 1 - (ri * ri) / (R * R);
  const broadsideSolidity = !rim ? annulus
    : rim.style === 'spoked' || rim.style === 'wire' ? annulus + (1 - annulus) * 0.08
    : rim.style === 'wood' ? annulus + (1 - annulus) * 0.35
    : 1;

  // grip: a softer tyre lays a bigger patch on the ground and keys into it
  const muPressure = airtight ? Math.max(0.85, Math.min(1.25, Math.pow(pRatio, -0.22))) : 1;

  // ---- wheel weights ---------------------------------------------------------------------------
  const wOpt = (opts && opts.weights) || {};
  const wKind = WEIGHT_KINDS.includes(wOpt.kind) ? wOpt.kind : 'none';
  const wAmount = wKind === 'none' ? 0 : Math.max(0, Math.min(0.6, Number(wOpt.amount) || 0));
  const baseMass = mass;
  const wMass = baseMass * wAmount;
  const wRadius = hasRim ? ri * 0.96 : ri + sh * 0.45;             // clipped to the rim flange, or stuffed inside a bare tyre
  let massW = mass, iaW = total.ia, idW = total.id, imbalance = null;
  if (wMass > 0) {
    massW += wMass; iaW += wMass * wRadius * wRadius; idW += wMass * wRadius * wRadius / 2;
    // lopsided: mr = the unbalance (kg m) that throws the wheel about once per turn;
    // wobble: two half-lumps opposite each other on opposite faces: no unbalance, but a twisting couple (kg m^2)
    if (wKind === 'lopsided') imbalance = { kind: 'lopsided', mass: wMass, radius: wRadius, mr: wMass * wRadius, couple: 0 };
    else if (wKind === 'wobble') imbalance = { kind: 'wobble', mass: wMass, radius: wRadius, mr: 0, couple: (wMass / 2) * wRadius * Math.max(0.04, (hasRim ? rimW : W * 0.6)) };
  }

  const pTag = airtight && Math.abs(pRatio - 1) > 0.02 ? ` at ${Math.round(pKPa * 0.145038)} psi` : '';
  const wTag = wMass > 0 ? `, ${wKind === 'balanced' ? 'weighted' : wKind === 'lopsided' ? 'lopsided' : 'wobbly'} +${wMass < 10 ? wMass.toFixed(1) : Math.round(wMass)} kg` : '';
  const name = `${t.name} ${size.label}${rim ? ' on ' + rim.name.toLowerCase() : ' (no rim)'}${pTag}${wTag}`;
  return {
    name,
    tyreId: t.id, rimId: rim ? rim.id : 'none', sizeIndex: si, sizeLabel: size.label, category: t.category,
    outerRadius: R,
    width: W,
    sectionHeight: sh,
    innerRadius: ri,
    rimWidth: hasRim ? rimW : 0,
    shoulderRadius,
    mass: massW,
    tyreMass,
    rimMass,
    weights: { kind: wKind, amount: wAmount, mass: wMass, radius: wRadius },
    imbalance,                   // null, or what TyreBody needs to shake a lopsided / wobbly wheel
    inertia: { axial: iaW, diametral: idW },
    radialStiffness,
    radialDamping,
    restitution,
    construction, kAir, kStruct, bumpStop, carcass,
    mu: (size.mu ?? t.mu) * (muByPattern[pattern] ?? 1) * muPressure,
    rollingResistance,
    hasRim,
    rimType: rim ? rim.id : 'none',
    solid,
    airtight,
    floppy,                      // 0 = rigid-ish pumped wheel, 1 = bare floppy carcass
    airPressureKPa: pKPa,
    ratedPressureKPa: size.pressureKPa,
    pressureRange: airtight ? pr : null,
    pressureRatio: pRatio,
    volume: { sealed: sealedVolume, trappedAir: trappedAirVolume, envelope: envelopeVolume, rubber: rubberVolume, rim: rimVolume },
    trappedAirLeakTime: 90,      // s, e-folding time for air to bubble out of a bare floating tyre
    dragCd: 0.6,               // isolated wheel, edge-on (dynamics.md 6: 0.5-0.65)
    broadsideSolidity,
    visual: {
      treadPattern: pattern,
      tread: size.tread ?? t.tread ?? null,   // look only (render/wheel/tyre.js); physics goes by treadPattern
      sidewallText: size.code || size.label,     // the size as moulded, not the menu label
      tyreColor: t.tyreColor,
      sidewallColor: size.sidewallColor ?? t.sidewallColor,
      rimStyle: rim ? rim.style : 'none',
      rimColor: rim ? (rim.id === 'steel' && (size.rimColor ?? t.rimColor)) || rim.color : null,
      spokeCount: rim ? rim.spokeCount || 0 : 0,
      spokes: rim ? rim.spokeCount || 0 : 0,
      axle: 'localY',            // TyreBody's axle is the body's local +Y, same as wheelMesh (LatheGeometry)
    },
  };
}

export const TYRE_IDS = TYRES.map(t => t.id);
export const RIM_IDS = RIMS.map(r => r.id);

// ---- the five glTF wheels (assets/models/wheel_*.glb) and the shed tyres they are -------------------------------
// keyed by the shed's tyre (game/progression.js SHED_TYRES): Road Radial and the Whitewall Cruiser are both car tyres,
// but different wheels. The model's rim is part of it, so it is used only on the shed tyre's own rim: put a bought rim
// on and the wheel is built in code again (render/wheelMesh.js), so the rim you paid for is the one you see.
export const GARAGE_WHEEL_MODELS = Object.freeze({
  roadRadial: Object.freeze({ model: 'wheel_ute_radial', rim: 'alloy' }),
  tractorLug: Object.freeze({ model: 'wheel_tractor_lug', rim: 'tractorSteel' }),
  semiSlick: Object.freeze({ model: 'wheel_racing_slick', rim: 'alloy' }),
  whitewall: Object.freeze({ model: 'wheel_whitewall_cruiser', rim: 'chrome' }),
  mudder: Object.freeze({ model: 'wheel_monster_mudder', rim: 'steel' }),
});

/**
 * Which model a shed tyre is drawn with, and the look's colours on it: { id, tread, wall, rim } (sRGB hexes or null),
 * or null for the built-in wheel. items: data/cosmetics.js lookItems(look), the look worn; own: the shed tyre's own
 * look ({ slot: id }: the Whitewall's whitewalls are the model's own). A bought tread pattern or moulded words cannot
 * go on a model, so with them on, the built-in wheel (which can show them) is used.
 */
export function wheelModelFor(shedId, rimId, items = null, own = null) {
  const e = Object.hasOwn(GARAGE_WHEEL_MODELS, shedId) ? GARAGE_WHEEL_MODELS[shedId] : null;
  if (!e || rimId !== e.rim) return null;
  const worn = (slot) => {
    const c = items && items[slot];
    return c && c.key !== 'stock' && !(own && own[slot] === c.id) ? c : null;
  };
  if (worn('words')) return null;               // (moulded words cannot go on a model; 1.39: no tread slot any more)
  const hex = (slot) => { const c = worn(slot); return c && Number.isFinite(c.hex) ? c.hex : null; };
  return { id: e.model, tread: hex('tread'), wall: hex('wall'), rim: hex('rim') };
}
