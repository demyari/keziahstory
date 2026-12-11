// The stuff of the other places (world/areas.js): the same kind of entries as stuffData.js (read that file's header for
// the parts helpers and stuff.js for what each field does), kept apart so that Awhitu's catalogue, and everything
// measured against it, stays as it was. stuffData.js merges these into STUFF.
//
// Barrels first, always: every place has its own as well as the oil drums and the red ones that go bang.

const B = (c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => ['box', c, x, y, z, w, h, d, rx, ry, rz];
// (Phase 5) the same, in one of stuff.js's bevelled shapes: 'rbox', 'rboxs', 'rbar', 'vanBody', 'caravanBody', 'boatHull', 'trough', 'archBox'
const X = (shape, c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => [shape, c, x, y, z, w, h, d, rx, ry, rz];
const C = (c, x, y, z, r, h, rx = 0, ry = 0, rz = 0) => ['cyl', c, x, y, z, r * 2, h, r * 2, rx, ry, rz];
const T = (c, x, y, z, r, h, rx = 0, ry = 0, rz = 0) => ['tube', c, x, y, z, r * 2, h, r * 2, rx, ry, rz];
const K = (c, x, y, z, r, h, rx = 0, ry = 0, rz = 0) => ['cone', c, x, y, z, r * 2, h, r * 2, rx, ry, rz];
const P = (c, x, y, z, w, h, d, ry = 0) => ['pyr', c, x, y, z, w, h, d, 0, ry, 0];
const S = (c, x, y, z, r, ky = 1, kz = 1) => ['ico', c, x, y, z, r * 2, r * 2 * ky, r * 2 * kz];
const D = (c, x, y, z, r, kz = 1) => ['disc', c, x, y, z, r * 2, 1, r * 2 * kz];
const W = (c, x, y, z, r, w) => ['wheel', c, x, y, z, r * 2, r * 2, w, 0, Math.PI / 2, 0];
const aw = (key, pts, hit, line, destructive = false, group = 'stuff') => ({ key, pts, hit, line, group, destructive });

const WOOD = 0x8a6a45, DARK = 0x5d4630, STEEL = 0x9aa0a6, WHITE = 0xf2f2ee, BLACK = 0x222222, RED = 0xc8281e;
const STRAW = 0xd8c070, STONE = 0x8d8a84, BRIGHT = [0xe84a3a, 0x3a7ae8, 0xe8c21a, 0x3aa85a, 0xe87ab0, 0xf28a1a, 0x8a5ad8, 0x2ab8b0];
const VERMILION = 0xd8401e, GOLD = 0xd8a830;
const PLANKS = [14, [WOOD, DARK, 0xa8845a], 0.22, 4];
const STRAWBITS = [14, [STRAW, 0xc8a850, 0xe0d090], 0.14, 3];

export const AREA_STUFF = {
  // ------------------------------------------------------------------ Kumano (Japan)
  sakeBarrel: {
    name: 'Sake barrel', mass: 70, body: ['cyl', 0.32, 0.64], snd: 'drum', roll: true, tints: [0xffffff, 0xf4ecd8],
    parts: [C(0xe0d4a8, 0, 0.32, 0, 0.32, 0.64), T(0xc8b880, 0, 0.12, 0, 0.33, 0.05), T(0xc8b880, 0, 0.52, 0, 0.33, 0.05),
      B(WHITE, 0, 0.34, 0.3, 0.34, 0.3, 0.06), B(RED, 0, 0.34, 0.33, 0.1, 0.2, 0.01), D(WOOD, 0, 0.645, 0, 0.3)],
    spill: [12, [0xf8f4e8, STRAW], 0.1, 3], award: aw('sakeBarrel', 110, 'Kanpai! Sake barrel', 'Sake barrels bowled'),
  },
  hasaRack: {
    name: 'Rice drying rack', body: ['box', 2.4, 0.9, 0.25], smash: { J: 260, bits: STRAWBITS }, flam: 8, snd: 'straw',
    parts: [C(WOOD, -2.2, 0.9, 0, 0.05, 1.8), C(WOOD, 0, 0.95, 0, 0.05, 1.9), C(WOOD, 2.2, 0.9, 0, 0.05, 1.8),
      B(WOOD, 0, 1.55, 0, 4.7, 0.06, 0.06), B(STRAW, -1.1, 1.18, 0, 2.0, 0.72, 0.34), B(STRAW, 1.1, 1.18, 0, 2.0, 0.72, 0.34),
      B(0xc8a850, -1.1, 1.5, 0, 2.0, 0.12, 0.4), B(0xc8a850, 1.1, 1.5, 0, 2.0, 0.12, 0.4)],
    award: aw('hasaRack', 150, 'Rice everywhere!', 'Rice racks flattened', true),
  },
  riceStook: {
    name: 'Rice sheaf', mass: 9, body: ['cyl', 0.3, 1.0], snd: 'straw', pop: 6, flam: 5,
    parts: [K(STRAW, 0, 0.5, 0, 0.3, 1.0), T(0xa88a40, 0, 0.62, 0, 0.16, 0.06)],
    spill: STRAWBITS, award: aw('riceStook', 60, 'Scattered a sheaf', 'Rice sheaves scattered'),
  },
  stoneLantern: {
    name: 'Stone lantern', body: ['cyl', 0.34, 1.9], topple: { J: 160 }, snd: 'crunch',
    parts: [C(STONE, 0, 0.12, 0, 0.34, 0.24), C(STONE, 0, 0.62, 0, 0.11, 0.8), B(0x9a968e, 0, 1.08, 0, 0.42, 0.1, 0.42),
      B(STONE, 0, 1.3, 0, 0.34, 0.34, 0.34), B(0xf0d890, 0, 1.3, 0.172, 0.16, 0.16, 0.01), P(0x7e7a74, 0, 1.6, 0, 0.8, 0.28, 0.8), S(STONE, 0, 1.8, 0, 0.08)],
    award: aw('stoneLantern', 260, 'Toppled a stone lantern!', 'Stone lanterns toppled', true),
  },
  jizo: {
    name: 'Jizo statue', mass: 55, body: ['cyl', 0.2, 0.75], snd: 'crunch', tints: [0xffffff],
    parts: [C(STONE, 0, 0.32, 0, 0.17, 0.64), S(0x9a968e, 0, 0.68, 0, 0.12), K(RED, 0, 0.46, 0.04, 0.2, 0.22, Math.PI, 0, 0), C(RED, 0, 0.82, 0, 0.1, 0.05)],
    award: aw('jizo', 140, 'Sorry, Jizo-san!', 'Jizo statues bowled'),
  },
  vendingMachine: {
    name: 'Vending machine', mass: 320, mu: 0.8, body: ['box', 0.5, 0.92, 0.4], snd: 'clang', tints: [WHITE, 0xd83a2a, 0x2a6ac8],
    parts: [X('rboxs', WHITE, 0, 0.92, 0, 1.0, 1.84, 0.8), B(0xbfe3ea, 0, 1.22, 0.405, 0.86, 0.9, 0.01), B(0x26262c, 0, 0.3, 0.405, 0.6, 0.2, 0.01),
      ...[0, 1, 2].flatMap((r) => [-0.3, -0.1, 0.1, 0.3].map((x, i) => B(BRIGHT[(r * 4 + i) % 8], x, 0.95 + r * 0.26, 0.41, 0.12, 0.16, 0.01)))],
    spill: [12, BRIGHT, 0.08, 4], award: aw('vendingMachine', 220, 'Vending machine down! Free drinks', 'Vending machines toppled'),
  },
  keiTruck: {
    name: 'Kei truck', mass: 700, mu: 0.9, fly: 6, body: ['box', 0.72, 0.62, 1.7], snd: 'crunch', kind: 'wreck', tints: [WHITE, 0xd8d8d0, 0xb8c0c8],
    parts: [X('vanBody', WHITE, 0, 0.62, -0.95, 1.42, 1.0, 1.3, 0, Math.PI, 0), B(0x2a3a44, 0, 0.88, -1.49, 1.3, 0.36, 0.03, 0.5, 0, 0), B(WHITE, 0, 0.52, 0.65, 1.42, 0.12, 1.95),
      B(WHITE, 0.7, 0.72, 0.65, 0.03, 0.36, 1.95), B(WHITE, -0.7, 0.72, 0.65, 0.03, 0.36, 1.95), B(WHITE, 0, 0.72, 1.62, 1.42, 0.36, 0.03),
      W(BLACK, 0, 0.27, -0.95, 0.27, 1.4), W(BLACK, 0, 0.27, 1.05, 0.27, 1.4), S(0xf07818, 0.3, 0.75, 0.6, 0.22), S(0xf07818, -0.2, 0.72, 0.9, 0.2)],
    spill: [10, [0xf07818, 0xe8601a], 0.1, 4], award: aw('keiTruck', 180, 'Shunted a kei truck', 'Kei trucks shunted'),
  },
  paperLantern: {
    name: 'Paper lantern', body: ['cyl', 0.06, 2.4], bend: 0.6, snd: 'flap', double: true,
    parts: [C(0x8aa04a, 0, 1.2, 0, 0.03, 2.4), S(VERMILION, 0, 2.0, 0, 0.24, 1.3), C(BLACK, 0, 2.33, 0, 0.12, 0.04), C(BLACK, 0, 1.67, 0, 0.12, 0.04)],
    award: aw('paperLantern', 70, 'Swatted a lantern', 'Lanterns swatted'),
  },
  koiPole: {
    name: 'Carp streamers', body: ['cyl', 0.07, 6.5], bend: 1.0, snd: 'flap', double: true,
    parts: [C(0xd8d0c0, 0, 3.25, 0, 0.05, 6.5), B(0x2a62c8, 0, 6.6, 0.15, 0.04, 0.04, 0.3), B(BLACK, 0, 5.6, 1.0, 0.08, 0.55, 1.9), B(RED, 0, 4.7, 0.85, 0.08, 0.5, 1.6), B(0x2a62c8, 0, 3.9, 0.7, 0.08, 0.42, 1.3)],
    award: aw('koiPole', 120, 'Carp streamers flying!', 'Carp streamers bent'),
  },
  kakiCrate: {
    name: 'Crate of persimmons', mass: 16, body: ['box', 0.3, 0.16, 0.22], smash: { J: 90, bits: PLANKS }, snd: 'wood',
    parts: [B(WOOD, 0, 0.14, 0, 0.6, 0.28, 0.44), S(0xf07818, -0.15, 0.3, -0.1, 0.1), S(0xf07818, 0.12, 0.31, 0.08, 0.1), S(0xe8601a, 0.0, 0.32, -0.02, 0.1), S(0xf07818, 0.16, 0.3, -0.12, 0.1)],
    spill: [12, [0xf07818, 0xe8601a, 0xd88a2a], 0.1, 4], award: aw('kakiCrate', 90, 'Persimmons everywhere!', 'Persimmon crates spilled', true),
  },
  taiko: {
    name: 'Taiko drum', mass: 90, body: ['cyl', 0.5, 0.8], soft: true, bounce: 9, snd: 'boing',
    parts: [['wheel', 0x8a3a1e, 0, 0.55, 0, 1.0, 1.0, 0.8], ['wheel', 0xe8dcc0, 0, 0.55, 0, 0.96, 0.96, 0.84], B(DARK, 0, 0.12, 0, 0.9, 0.24, 0.5)],
    award: aw('taiko', 200, 'DON! Taiko drum!', 'Taiko drums struck'),
  },
  // ------------------------------------------------------------------ Fuji, 1.29: launchers and speed (the user: things to hit
  // that speed the tyre up, all over the map). zone.push: m/s added along the way it is going (never past zone.cap); vy: up.
  onsenVent: {
    name: 'Onsen steam vent', zone: { r: 1.5, h: 1.0, vy: 15, push: 3, fx: 'geyser', n: 40, color: WHITE, again: true, cool: 2.5, wide: true }, snd: 'geyser',
    parts: [D(0x9ac8c8, 0, 0.03, 0, 1.3), ...[0, 1, 2, 3, 4, 5, 6].map((k) => S(k % 2 ? 0x6e6a64 : STONE, Math.cos(k * 0.9) * 1.45, 0.12, Math.sin(k * 0.9) * 1.45, 0.24, 0.6)), D(0xe8f2f2, 0, 0.05, 0, 0.5)],
    award: aw('onsenVent', 160, 'Steam blast! Up she goes', 'Steam vents ridden'),
  },
  flume: {
    name: 'Bamboo water flume', zone: { r: 2.2, h: 0.6, push: 4, cap: 42, douse: true, fx: 'water', n: 10, color: 0xa8d8f0, again: true, cool: 0.8, wide: true }, snd: 'splash',
    parts: [B(0x7ab8e0, 0, 0.05, 0, 1.1, 0.04, 4.4), B(0x8aa04a, 0.6, 0.12, 0, 0.14, 0.24, 4.4), B(0x7a9040, -0.6, 0.12, 0, 0.14, 0.24, 4.4), B(0xc8d8a0, 0, 0.02, 0, 1.4, 0.02, 4.5)],
    award: aw('flume', 70, 'Down the flume! Wheee', 'Flumes ridden'),
  },
  icePatch: {
    name: 'Ice sheet', zone: { r: 3.2, h: 0.5, push: 5, cap: 45, fx: 'dust', n: 14, color: 0xf2f8ff, again: true, cool: 1.0, wide: true }, snd: 'swish',
    parts: [D(0xcfe6f2, 0, 0.03, 0, 3.2), D(0xe8f4fa, 0.6, 0.04, -0.4, 1.6, 0.6)],
    award: aw('icePatch', 90, 'On the ice! Zoom', 'Ice sheets slid'),
  },
  snowCannon: {
    name: 'Snow cannon', zone: { r: 2.2, h: 1.4, vy: 9, push: 6, cap: 45, fx: 'dust', n: 34, color: 0xffffff, again: true, cool: 3, wide: true }, snd: 'whoosh',
    parts: [C(0x3a3a40, 0, 0.9, 0, 0.06, 1.8, 0.4, 0, 0), C(0x3a3a40, 0.4, 0.9, 0.3, 0.06, 1.8, -0.4, 0, 0.3), B(0xe8c21a, 0, 1.9, 0, 0.8, 0.8, 1.1, -0.5, 0, 0), T(0x2a2a2e, 0, 2.2, 0.4, 0.45, 0.4, -0.5, 0, 0), D(0xf2f8ff, 0, 0.03, -1.4, 1.6)],
    award: aw('snowCannon', 180, 'Snow cannon blast!', 'Snow cannons ridden'),
  },
  odaiko: {
    name: 'Odaiko drum', mass: 400, body: ['cyl', 1.1, 2.3], soft: true, bounce: 15, snd: 'boing',
    parts: [['wheel', 0x7a2e18, 0, 1.25, 0, 2.2, 2.2, 1.6], ['wheel', 0xe8dcc0, 0, 1.25, 0, 2.14, 2.14, 1.66], B(DARK, 0, 0.15, 0, 2.0, 0.3, 1.2), B(DARK, 0.9, 0.6, 0, 0.2, 1.0, 0.3), B(DARK, -0.9, 0.6, 0, 0.2, 1.0, 0.3), T(GOLD, 0, 1.25, 0, 1.12, 0.06, Math.PI / 2, 0, 0)],
    award: aw('odaiko', 320, 'DOOOON! The great drum!', 'Great drums struck'),
  },
  futonPile: {
    name: 'Futon pile', mass: 60, body: ['box', 1.0, 0.45, 1.1], soft: true, bounce: 11, snd: 'boing',
    parts: [X('rbar', 0xf2ece0, 0, 0.12, 0, 2.0, 0.24, 2.2), X('rbar', 0x3a62a8, 0, 0.36, 0, 1.96, 0.22, 2.16), X('rbar', 0xe8a0b0, 0, 0.58, 0, 1.92, 0.22, 2.12), X('rbar', 0xf8f4ea, 0, 0.78, 0, 1.9, 0.18, 2.1)],
    award: aw('futonPile', 200, 'Boing! Futon pile', 'Futon piles bounced'),
  },
  sumoRing: {
    name: 'Sumo ring', zone: { r: 2.6, h: 0.9, vy: 10, push: 3, cap: 40, fx: 'dust', n: 26, color: 0xc8b080, again: true, cool: 3, wide: true }, snd: 'thump',
    parts: [D(0xc8b080, 0, 0.04, 0, 3.4), T(STRAW, 0, 0.1, 0, 2.3, 0.18), D(0xd8c898, 0, 0.06, 0, 2.2), B(WHITE, 0.4, 0.08, 0, 0.06, 0.01, 0.8), B(WHITE, -0.4, 0.08, 0, 0.06, 0.01, 0.8)],
    award: aw('sumoRing', 220, 'Thrown out of the ring! Yokozuna!', 'Sumo rings crossed'),
  },
  yagura: {
    name: 'Festival tower', body: ['box', 1.7, 2.8, 1.7], topple: { J: 240 }, snd: 'wood',
    parts: [...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => B(DARK, a * 1.5, 2.6, b * 1.5, 0.18, 5.2, 0.18)), B(WOOD, 0, 2.6, 0, 3.4, 0.16, 3.4),
      B(RED, 0, 2.15, 1.72, 3.4, 0.7, 0.02), B(WHITE, 0, 2.15, -1.72, 3.4, 0.7, 0.02), B(RED, 1.72, 2.15, 0, 0.02, 0.7, 3.4), B(WHITE, -1.72, 2.15, 0, 0.02, 0.7, 3.4),
      P(0x5a4a3e, 0, 5.6, 0, 4.4, 1.0, 4.4), ...[-1.2, 0, 1.2].flatMap((x) => [S(VERMILION, x, 3.0, 1.85, 0.18, 1.3), S(VERMILION, x, 3.0, -1.85, 0.18, 1.3)])],
    award: aw('yagura', 650, 'BROUGHT DOWN THE FESTIVAL TOWER!', 'Festival towers toppled', true),
  },
  // ---------------------------------------------------------------- Fuji, 1.29: things that blow up
  hanabiRack: {
    name: 'Fireworks mortar rack', body: ['box', 0.65, 0.45, 0.3], boom: { J: 0, r: 6, vy: 13, bits: BRIGHT }, fx: 'fireworks', snd: 'fireworks', mat: { stiffness: 2e4 },
    parts: [B(WOOD, 0, 0.12, 0, 1.3, 0.24, 0.6), ...[-0.5, -0.3, -0.1, 0.1, 0.3, 0.5].map((x, i) => C(i % 2 ? 0x3a3a3a : 0x5a4a3e, x, 0.55, 0, 0.09, 0.7)), B(0xe8c21a, 0, 0.3, 0.31, 1.2, 0.1, 0.01)],
    award: aw('hanabiRack', 350, 'HANABI!! The fireworks went up', 'Fireworks racks set off', true),
  },
  hanabiShell: {
    name: 'Firework shell', mass: 30, body: ['sphere', 0.42], boom: { J: 0, r: 8, vy: 16, n: 30, bits: BRIGHT }, fx: 'fireworks', snd: 'fireworks', roll: true, mat: { stiffness: 2e4 },
    parts: [S(0x3a3632, 0, 0.42, 0, 0.42), C(0x8a6a45, 0, 0.88, 0, 0.03, 0.12), B(RED, 0, 0.42, 0.42, 0.3, 0.1, 0.01)],
    award: aw('hanabiShell', 420, 'TAMAYA! Big shell went off', 'Big shells set off', true),
  },
  lpgCage: {
    name: 'Propane cylinders', body: ['box', 0.55, 0.75, 0.3], boom: { J: 50, r: 8, vy: 12 }, snd: 'clang',
    parts: [C(0x9aa0a6, -0.25, 0.6, 0, 0.21, 1.2), S(0x9aa0a6, -0.25, 1.2, 0, 0.21, 0.5), C(0x9aa0a6, 0.25, 0.6, 0, 0.21, 1.2), S(0x9aa0a6, 0.25, 1.2, 0, 0.21, 0.5),
      C(0x2a62c8, -0.25, 0.9, 0, 0.215, 0.12), C(0x2a62c8, 0.25, 0.9, 0, 0.215, 0.12), B(STEEL, 0, 0.75, 0.3, 1.1, 1.5, 0.02), B(STEEL, 0, 1.45, 0, 1.1, 0.04, 0.6)],
    award: aw('lpgCage', 380, 'BOOM! The propane went up', 'Propane cages blown up', true),
  },
  kerosene: {
    name: 'Kerosene can', mass: 18, body: ['box', 0.2, 0.3, 0.14], boom: { J: 30, r: 5, vy: 7 }, snd: 'plastic',
    parts: [B(0xd8281e, 0, 0.28, 0, 0.4, 0.56, 0.28), C(0x2a62c8, 0.1, 0.6, 0, 0.05, 0.08), B(0xd8281e, -0.08, 0.6, 0, 0.18, 0.05, 0.05)],
    award: aw('kerosene', 220, 'Kerosene! WHOOMPH', 'Kerosene cans blown up', true),
  },
  gsPump: {
    name: 'Fuel pump', body: ['box', 0.45, 1.0, 0.35], boom: { J: 40, r: 9, vy: 11 }, snd: 'boom',
    parts: [B(STEEL, 0, 0.06, 0, 1.4, 0.12, 1.0), B(WHITE, 0, 0.95, 0, 0.86, 1.7, 0.6), B(0x1e8a4a, 0, 0.5, 0.31, 0.88, 0.2, 0.02), B(0x1e8a4a, 0, 0.5, -0.31, 0.88, 0.2, 0.02),
      B(0x1a1a1e, 0, 1.4, 0.31, 0.5, 0.3, 0.01), B(0xd8281e, 0.3, 1.0, 0.31, 0.12, 0.3, 0.02), B(0xe8c21a, 0, 1.0, 0.31, 0.12, 0.3, 0.02), B(0x1e8a4a, 0, 1.86, 0, 0.9, 0.14, 0.64)],
    award: aw('gsPump', 450, 'BOOM! Fuel pump', 'Fuel pumps blown up', true),
  },
  gsTank: {
    // (under the forecourt: nothing to hit, it goes up a moment after the first pump does)
    name: 'Underground fuel tank', boom: { J: Infinity, r: 17, vy: 20, delay: 0.8, n: 40, toast: '💥 There goes the petrol station', bits: [0x3a3a3a, 0x1e8a4a, 0xf2f2ee, 0x9aa0a6, 0x222222] }, snd: 'boom',
    parts: [D(0x4a4a50, 1.2, 0.03, 0.8, 0.42), D(0x4a4a50, -0.8, 0.03, -0.6, 0.42), D(0x1e8a4a, 0.2, 0.03, -1.4, 0.3)],
    award: aw('gsTank', 1500, 'THE WHOLE PETROL STATION WENT UP!!!', 'Petrol stations levelled', true),
  },
  // ---------------------------------------------------------------- Fuji, 1.29: the festival, the shrine, the town
  yatai: {
    name: 'Festival stall', body: ['box', 1.2, 1.2, 0.8], smash: { J: 110, bits: [16, [WOOD, RED, WHITE, 0xe8a040], 0.24, 4] }, flam: 8, snd: 'wood',
    parts: [B(WOOD, 0, 0.5, 0, 2.4, 1.0, 1.2), B(0xf2ece0, 0, 1.02, 0, 2.5, 0.06, 1.3), C(DARK, -1.15, 1.4, 0.6, 0.04, 2.8), C(DARK, 1.15, 1.4, 0.6, 0.04, 2.8), C(DARK, -1.15, 1.4, -0.6, 0.04, 2.8), C(DARK, 1.15, 1.4, -0.6, 0.04, 2.8),
      B(RED, 0, 2.6, 0, 2.6, 0.08, 1.6, 0.12, 0, 0), B(WHITE, 0, 2.48, 0.8, 2.6, 0.3, 0.02), B(RED, 0, 2.2, 0.81, 2.0, 0.3, 0.01), S(VERMILION, -0.9, 2.1, 0.7, 0.16, 1.3), S(VERMILION, 0.9, 2.1, 0.7, 0.16, 1.3),
      ...[-0.6, -0.2, 0.2, 0.6].map((x) => S(0xc87a3a, x, 1.12, 0.2, 0.09))],
    spill: [14, [0xc87a3a, 0xe8d0a0, 0x3a2a1a, 0x8ab04a], 0.1, 4], award: aw('yatai', 280, 'Takoyaki everywhere!', 'Festival stalls flattened', true),
  },
  mikoshi: {
    name: 'Portable shrine', mass: 260, body: ['box', 1.0, 0.95, 1.0], snd: 'wood', fly: 3,
    parts: [B(DARK, 0, 0.5, 0, 1.4, 0.6, 1.4), B(0x1a1a1e, 0, 0.95, 0, 1.2, 0.5, 1.2), P(GOLD, 0, 1.55, 0, 2.0, 0.7, 2.0), S(GOLD, 0, 2.0, 0, 0.16),
      B(WOOD, 0.45, 0.35, 0, 0.12, 0.12, 4.0), B(WOOD, -0.45, 0.35, 0, 0.12, 0.12, 4.0), B(VERMILION, 0, 0.8, 0.61, 1.0, 0.2, 0.02)],
    award: aw('mikoshi', 420, 'Dropped the mikoshi! The gods are cross', 'Portable shrines dropped'),
  },
  kingyo: {
    name: 'Goldfish pool', zone: { r: 1.2, h: 0.5, douse: true, fx: 'water', n: 24, flatten: true, wide: true, color: 0xf08a2a }, flat: 0.7, snd: 'splash',
    parts: [C(0x2a8ad8, 0, 0.18, 0, 1.2, 0.36), D(0x8ac8f0, 0, 0.37, 0, 1.12), ...[0, 1, 2, 3, 4].map((k) => B(0xf07818, Math.cos(k * 1.3) * 0.6, 0.38, Math.sin(k * 1.3) * 0.6, 0.14, 0.02, 0.06, 0, k, 0))],
    award: aw('kingyo', 120, 'Goldfish everywhere!', 'Goldfish pools splashed'),
  },
  daruma: {
    name: 'Daruma doll', mass: 7, body: ['sphere', 0.36], snd: 'bop', roll: true, pop: 6,
    parts: [S(0xc8201e, 0, 0.36, 0, 0.36, 1.05), S(0xf2e8d8, 0, 0.46, 0.27, 0.17, 1, 0.4), B(BLACK, -0.07, 0.48, 0.34, 0.05, 0.05, 0.01), B(GOLD, 0, 0.2, 0.33, 0.3, 0.06, 0.01)],
    award: aw('daruma', 120, 'Daruma down! Up again next time', 'Daruma dolls bowled'),
  },
  manekiNeko: {
    name: 'Lucky cat', mass: 5, body: ['box', 0.2, 0.3, 0.16], snd: 'china', pop: 6,
    parts: [B(WHITE, 0, 0.2, 0, 0.36, 0.4, 0.28), S(WHITE, 0, 0.5, 0, 0.17), B(WHITE, 0.15, 0.6, 0.06, 0.08, 0.2, 0.08), P(WHITE, -0.08, 0.66, 0, 0.08, 0.1, 0.06), P(WHITE, 0.08, 0.66, 0, 0.08, 0.1, 0.06),
      B(RED, 0, 0.36, 0.15, 0.3, 0.05, 0.01), S(GOLD, 0, 0.3, 0.15, 0.05)],
    award: aw('manekiNeko', 100, 'Unlucky cat!', 'Lucky cats bowled'),
  },
  gachapon: {
    name: 'Capsule toy machine', mass: 45, body: ['box', 0.3, 0.62, 0.3], snd: 'plastic',
    parts: [B(0xe84a3a, 0, 0.3, 0, 0.6, 0.6, 0.6), B(0xbfe3ea, 0, 0.88, 0, 0.56, 0.56, 0.56), ...BRIGHT.slice(0, 6).map((c, k) => S(c, (k % 3 - 1) * 0.15, 0.75 + Math.floor(k / 3) * 0.16, 0.05, 0.07)), B(WHITE, 0, 1.2, 0, 0.6, 0.06, 0.6)],
    spill: [16, BRIGHT, 0.08, 4], award: aw('gachapon', 150, 'Capsule toys everywhere!', 'Capsule machines toppled'),
  },
  templeBell: {
    name: 'Temple bell', body: ['box', 1.3, 2.0, 1.3], topple: { J: 420 }, snd: 'bong',
    parts: [...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => B(DARK, a * 1.15, 1.6, b * 1.15, 0.2, 3.2, 0.2)), B(DARK, 0, 3.25, 0, 2.6, 0.2, 2.6), P(0x4a3e34, 0, 3.8, 0, 3.4, 0.9, 3.4),
      C(0x6a5a3a, 0, 1.9, 0, 0.6, 1.6), S(0x6a5a3a, 0, 2.7, 0, 0.6, 0.5), C(WOOD, 0.9, 1.6, 0, 0.1, 1.8, 0, 0, Math.PI / 2)],
    award: aw('templeBell', 520, 'BONG! Down came the bell tower', 'Bell towers toppled', true), awards: { clang: aw('bellRing', 160, 'BONG! Rang the temple bell', 'Temple bells rung') },
  },
  sakeVat: {
    name: 'Cedar sake vat', body: ['cyl', 1.05, 2.1], smash: { J: 200, bits: [18, [0xa8845a, 0x8a6a45, 0xf8f4e8], 0.3, 5] }, fx: 'water', fxColor: 0xf8f4e8, douse: true, snd: 'splash',
    parts: [C(0xa8845a, 0, 1.05, 0, 1.05, 2.1), T(0x5a4630, 0, 0.4, 0, 1.07, 0.1), T(0x5a4630, 0, 1.05, 0, 1.07, 0.1), T(0x5a4630, 0, 1.7, 0, 1.07, 0.1), D(0x8a6a45, 0, 2.11, 0, 1.0), B(WHITE, 0, 1.2, 1.05, 0.5, 0.7, 0.02)],
    award: aw('sakeVat', 380, 'Burst a sake vat! Kanpai!!', 'Sake vats burst', true),
  },
  bonsai: {
    name: 'Bonsai', body: ['box', 0.3, 0.35, 0.2], smash: { J: 15, bits: [12, [0x3a6a2a, 0x5a8a3a, 0x6a4a2a, 0x3a5a8a], 0.12, 3] }, snd: 'china',
    parts: [B(0x3a5a8a, 0, 0.08, 0, 0.6, 0.16, 0.4), C(0x6a4a2a, 0, 0.3, 0, 0.04, 0.3, 0, 0, 0.4), S(0x3a6a2a, -0.12, 0.5, 0, 0.18, 0.55), S(0x4a7a2a, 0.15, 0.56, 0.05, 0.15, 0.5)],
    award: aw('bonsai', 110, 'Sorry, bonsai master', 'Bonsai trimmed', true),
  },
  kadomatsu: {
    name: 'Kadomatsu', body: ['cyl', 0.35, 1.5], smash: { J: 15, bits: [12, [0x8aa04a, 0x3a6a2a, STRAW], 0.2, 4] }, snd: 'wood',
    parts: [C(0x8aa04a, 0, 0.75, 0, 0.08, 1.5), C(0x8aa04a, 0.12, 0.62, 0.05, 0.08, 1.24), C(0x8aa04a, -0.1, 0.55, 0.08, 0.08, 1.1), C(STRAW, 0, 0.25, 0, 0.32, 0.5), S(0x2a5a2a, 0, 0.7, -0.15, 0.25, 0.8)],
    award: aw('kadomatsu', 90, 'Kadomatsu scattered', 'Kadomatsu scattered', true),
  },
  shishiOdoshi: {
    name: 'Bamboo deer-scarer', body: ['cyl', 0.06, 0.9], bend: 0.5, snd: 'wood', double: true,
    parts: [S(STONE, 0, 0.12, 0, 0.3, 0.5), C(0x8aa04a, 0, 0.45, 0.1, 0.05, 1.0, 1.1, 0, 0), C(0x6a8a3a, 0, 0.3, -0.3, 0.03, 0.5)],
    award: aw('shishiOdoshi', 80, 'Clack!', 'Deer-scarers clacked'),
  },
  ema: {
    name: 'Wish plaque rack', body: ['box', 1.0, 0.8, 0.15], smash: { J: 30, bits: [16, [0xd8b878, WOOD, RED], 0.14, 3] }, snd: 'wood',
    parts: [B(DARK, -0.95, 0.8, 0, 0.1, 1.6, 0.1), B(DARK, 0.95, 0.8, 0, 0.1, 1.6, 0.1), B(DARK, 0, 1.55, 0, 2.0, 0.1, 0.1), B(DARK, 0, 0.95, 0, 2.0, 0.05, 0.05),
      ...[-0.7, -0.35, 0, 0.35, 0.7].flatMap((x) => [B(0xd8b878, x, 1.32, 0.06, 0.28, 0.2, 0.02), B(0xd8b878, x + 0.12, 0.8, 0.06, 0.28, 0.2, 0.02)])],
    award: aw('ema', 140, 'Wishes everywhere!', 'Wish racks smashed', true),
  },
  omikuji: {
    name: 'Fortune rack', body: ['box', 0.8, 0.7, 0.15], smash: { J: 20, bits: [18, [WHITE, 0xf2ece0], 0.1, 3] }, snd: 'flap',
    parts: [B(DARK, -0.75, 0.7, 0, 0.08, 1.4, 0.08), B(DARK, 0.75, 0.7, 0, 0.08, 1.4, 0.08), ...[0.5, 0.85, 1.2].map((y) => B(WHITE, 0, y, 0, 1.5, 0.12, 0.06))],
    award: aw('omikuji', 120, 'Bad luck! Fortunes everywhere', 'Fortune racks scattered', true),
  },
  mamachari: {
    name: 'Granny bike', mass: 18, body: ['box', 0.15, 0.5, 0.85], snd: 'ting', pop: 5,
    parts: [W(BLACK, 0, 0.33, 0.6, 0.33, 0.05), W(BLACK, 0, 0.33, -0.6, 0.33, 0.05), B(0x8ab0c8, 0, 0.55, 0, 0.05, 0.05, 1.1, 0.4, 0, 0), C(0x8ab0c8, 0, 0.6, -0.3, 0.025, 0.6),
      B(BLACK, 0, 0.92, -0.3, 0.14, 0.06, 0.26), C(0x8ab0c8, 0, 0.75, 0.55, 0.025, 0.8), B(STEEL, 0, 1.12, 0.55, 0.55, 0.03, 0.03), B(STEEL, 0, 0.85, 0.75, 0.32, 0.2, 0.25)],
    award: aw('mamachari', 100, 'Bowled a granny bike', 'Granny bikes bowled'),
  },
  swanBoat: {
    name: 'Swan pedal boat', mass: 140, body: ['box', 0.85, 0.7, 1.3], snd: 'plastic', fly: 2,
    parts: [B(WHITE, 0, 0.35, 0, 1.7, 0.7, 2.6), S(WHITE, 0, 0.9, -0.9, 0.5, 1.0, 0.9), C(WHITE, 0, 1.5, -1.35, 0.12, 1.3), S(WHITE, 0, 2.15, -1.25, 0.2, 0.9, 1.3), K(0xf07818, 0, 2.1, -1.0, 0.07, 0.25, Math.PI / 2, 0, 0),
      B(0x2a62c8, 0, 0.75, 0.4, 1.4, 0.1, 1.2), B(0xe84a6a, 0, 1.3, 0.3, 1.5, 0.08, 1.4)],
    award: aw('swanBoat', 220, 'Swan boat sent flying!', 'Swan boats sent flying'),
  },
  koiPond: {
    name: 'Koi pond', zone: { r: 3.0, h: 0.5, douse: true, slow: 0.85, fx: 'water', n: 26, color: 0x8ac8d8, again: true, cool: 2, wide: true }, snd: 'splash',
    parts: [D(0x3a6a7a, 0, 0.03, 0, 3.0), ...[0, 1, 2, 3, 4, 5].map((k) => S(k % 2 ? 0x8a867c : STONE, Math.cos(k) * 3.1, 0.1, Math.sin(k) * 3.1, 0.35, 0.5)),
      ...[0, 1, 2].map((k) => B(k === 1 ? WHITE : 0xf07818, Math.cos(k * 2) * 1.2, 0.06, Math.sin(k * 2) * 1.2, 0.4, 0.02, 0.15, 0, k, 0))],
    award: aw('koiPond', 150, 'Splashed the koi!', 'Koi ponds splashed'),
  },
  // ---------------------------------------------------------------- Fuji, 1.29: the ski field
  snowman: {
    name: 'Snowman', body: ['cyl', 0.45, 1.6], smash: { J: 0, bits: [16, [WHITE, 0xe8eef2, 0xf07818], 0.2, 3] }, snd: 'thump',
    parts: [S(WHITE, 0, 0.42, 0, 0.45), S(WHITE, 0, 1.0, 0, 0.32), S(WHITE, 0, 1.45, 0, 0.22), K(0xf07818, 0, 1.45, 0.25, 0.04, 0.2, Math.PI / 2, 0, 0), C(0x2a2a2e, 0, 1.72, 0, 0.17, 0.2), B(RED, 0, 1.25, 0, 0.5, 0.08, 0.5)],
    award: aw('snowman', 120, 'Decapitated a snowman!', 'Snowmen knocked down', true),
  },
  kamakura: {
    name: 'Snow hut', body: ['box', 1.4, 0.9, 1.4], soft: true, squash: 'dust', flat: 0.85, snd: 'thump', dust: WHITE,
    parts: [S(0xf2f6fa, 0, 0.4, 0, 1.5, 0.75), B(0x3a4048, 0, 0.45, 1.25, 0.7, 0.8, 0.1), C(0xf07818, 0, 0.2, 0.8, 0.1, 0.1)],
    award: aw('kamakura', 260, 'Flattened a snow hut!', 'Snow huts flattened', true),
  },
  snowmobile: {
    name: 'Snowmobile', mass: 260, body: ['box', 0.55, 0.5, 1.4], snd: 'crunch', fly: 4,
    parts: [X('boatHull', 0xd8281e, 0, 0.55, 0.2, 1.0, 0.5, 2.0), X('rbar', 0x1a1a1e, 0, 0.85, -0.3, 0.6, 0.18, 1.0), B(0x9ac8d8, 0, 1.0, 0.7, 0.8, 0.35, 0.05, -0.5, 0, 0),
      B(STEEL, 0.4, 0.08, 1.1, 0.12, 0.06, 1.0), B(STEEL, -0.4, 0.08, 1.1, 0.12, 0.06, 1.0), B(0x2a2a2e, 0, 0.22, -0.6, 0.8, 0.35, 1.4)],
    award: aw('snowmobile', 240, 'Snowmobile flipped!', 'Snowmobiles flipped'),
  },
  skiRack: {
    name: 'Ski rack', body: ['box', 1.1, 0.8, 0.2], smash: { J: 40, bits: [16, BRIGHT, 0.2, 4] }, snd: 'clang',
    parts: [B(STEEL, -1.0, 0.6, 0, 0.06, 1.2, 0.3), B(STEEL, 1.0, 0.6, 0, 0.06, 1.2, 0.3), B(STEEL, 0, 1.0, 0, 2.0, 0.05, 0.05),
      ...[-0.8, -0.55, -0.3, -0.05, 0.2, 0.45, 0.7].map((x, i) => B(BRIGHT[i % 8], x, 0.85, 0.05, 0.08, 1.7, 0.02, 0.1, 0, 0))],
    award: aw('skiRack', 150, 'Skis everywhere!', 'Ski racks smashed', true),
  },
  // ---------------------------------------------------------------- Fuji, 1.29: the station and the line
  ekiBench: {
    name: 'Station bench', body: ['box', 0.9, 0.4, 0.25], smash: { J: 50, bits: [12, [0x2a62c8, STEEL], 0.2, 4] }, snd: 'clang',
    parts: [B(STEEL, -0.8, 0.22, 0, 0.06, 0.44, 0.4), B(STEEL, 0.8, 0.22, 0, 0.06, 0.44, 0.4), ...[-0.6, -0.2, 0.2, 0.6].map((x) => B(0x2a62c8, x, 0.48, 0, 0.36, 0.06, 0.42)), ...[-0.6, -0.2, 0.2, 0.6].map((x) => B(0x2a62c8, x, 0.75, -0.2, 0.36, 0.4, 0.05))],
    award: aw('ekiBench', 90, 'Through the station bench', 'Station benches smashed', true),
  },
  suitcase: {
    name: 'Suitcase', mass: 16, body: ['box', 0.25, 0.35, 0.13], snd: 'plastic', pop: 6, tints: [0xffffff, 0xe8a0b0, 0xa0c8e8, 0xe8d0a0],
    parts: [B(0x3a3a4a, 0, 0.37, 0, 0.5, 0.66, 0.26), B(STEEL, 0, 0.78, 0, 0.3, 0.04, 0.04), W(BLACK, 0.18, 0.04, 0.1, 0.04, 0.03), W(BLACK, -0.18, 0.04, 0.1, 0.04, 0.03)],
    spill: [12, BRIGHT, 0.12, 4], award: aw('suitcase', 90, 'Lost luggage!', 'Suitcases bowled'),
  },
  ekibenCart: {
    name: 'Bento trolley', mass: 60, body: ['box', 0.35, 0.5, 0.6], snd: 'clang',
    parts: [B(0xc8281e, 0, 0.5, 0, 0.7, 0.8, 1.2), B(WHITE, 0, 0.95, 0, 0.72, 0.1, 1.22), ...[-0.35, 0, 0.35].map((z) => B(BRIGHT[Math.round(z * 10 + 4) % 8], 0, 1.05, z, 0.5, 0.1, 0.25)), W(BLACK, 0, 0.08, 0.45, 0.08, 0.6), W(BLACK, 0, 0.08, -0.45, 0.08, 0.6)],
    spill: [14, [WHITE, 0xc87a3a, 0x3a6a2a, 0xe8c21a, RED], 0.1, 4], award: aw('ekibenCart', 160, 'Ekiben everywhere!', 'Bento trolleys bowled'),
  },
  stationSign: {
    name: 'Station sign', body: ['cyl', 0.2, 2.4], topple: { J: 100 }, snd: 'tin',
    parts: [C(STEEL, -0.9, 1.1, 0, 0.05, 2.2), C(STEEL, 0.9, 1.1, 0, 0.05, 2.2), B(WHITE, 0, 2.0, 0, 2.2, 0.6, 0.08), B(0x1e6a3a, 0, 1.82, 0.045, 2.2, 0.12, 0.01), B(BLACK, 0, 2.08, 0.045, 1.0, 0.22, 0.01)],
    award: aw('stationSign', 160, 'Knocked down the station sign', 'Station signs knocked down', true),
  },
  railMast: {
    // (laid out with its arm along local +x, over the track: props/railway.js)
    name: 'Overhead line mast', body: ['cyl', 0.2, 6.8], topple: { J: 140 }, snd: 'clang', reach: 450, giveFrac: 0.06,
    parts: [B(0x8a8e92, 0, 3.4, 0, 0.32, 6.8, 0.32), B(0x8a8e92, 1.3, 6.5, 0, 2.8, 0.14, 0.14), B(0x8a8e92, 1.3, 6.05, 0, 2.6, 0.08, 0.08, 0, 0, 0.18), C(0x6a4a3a, 2.4, 6.3, 0, 0.07, 0.4), C(0x6a4a3a, 0.4, 6.3, 0, 0.07, 0.3)],
    award: aw('railMast', 350, 'Brought down the overhead line!', 'Line masts brought down', true),
  },
  railSignal: {
    name: 'Rail signal', body: ['cyl', 0.15, 4.2], topple: { J: 70 }, snd: 'clang',
    parts: [C(0x8a8e92, 0, 2.1, 0, 0.08, 4.2), B(BLACK, 0, 3.8, 0.1, 0.4, 0.9, 0.2), S(0xe8281e, 0, 4.05, 0.21, 0.09), S(0xe8c21a, 0, 3.8, 0.21, 0.09), S(0x2ac85a, 0, 3.55, 0.21, 0.09)],
    award: aw('railSignal', 150, 'Red light! Signal down', 'Rail signals knocked down', true),
  },
  platformRoof: {
    name: 'Platform roof', mass: 1800, body: ['box', 4.0, 0.15, 2.0], lift: 3.4, snd: 'tin', fly: 99, rest: 0.05,
    parts: [B(0xe8e6e0, 0, 3.55, 0, 8.2, 0.3, 4.2, 0.06, 0, 0), B(0x2a62c8, 0, 3.4, 2.1, 8.2, 0.16, 0.04), C(STEEL, -3, 1.7, 0, 0.12, 3.4), C(STEEL, 3, 1.7, 0, 0.12, 3.4)],
    award: aw('platformRoof', 220, 'Took the platform roof with it!', 'Platform roofs knocked down', true),
  },
  // ---------------------------------------------------------------- Fuji, 1.29: tea, the forecourt, the konbini, the fun park
  frostFan: {
    name: 'Frost fan', body: ['cyl', 0.15, 7.2], topple: { J: 120 }, snd: 'clang', reach: 400,
    parts: [C(0x9aa0a6, 0, 3.4, 0, 0.09, 6.8), B(0x5a5a60, 0, 6.9, 0.1, 0.3, 0.3, 0.6), C(0x5a5a60, 0, 6.9, 0.5, 0.08, 0.1, Math.PI / 2, 0, 0), B(0xd8dcdc, 0, 6.9, 0.55, 0.12, 1.6, 0.02, 0, 0, 0.5), B(0xd8dcdc, 0, 6.9, 0.55, 0.12, 1.6, 0.02, 0, 0, -1.07)],
    award: aw('frostFan', 220, 'Toppled a frost fan!', 'Frost fans toppled', true),
  },
  teaSacks: {
    name: 'Sacks of tea', mass: 24, body: ['box', 0.45, 0.25, 0.3], snd: 'thump', pop: 5,
    parts: [B(0xd8c8a0, -0.2, 0.22, 0, 0.5, 0.44, 0.6), B(0xc8b890, 0.25, 0.22, 0, 0.45, 0.44, 0.55), B(0x3a7a2a, -0.2, 0.3, 0.31, 0.3, 0.2, 0.01)],
    spill: [14, [0x3a6a2a, 0x5a8a3a, 0x8aa04a], 0.08, 4], award: aw('teaSacks', 100, 'Green tea everywhere!', 'Tea sacks burst'),
  },
  konbini: {
    name: 'Konbini', body: ['box', 3.4, 1.6, 2.6], smash: { J: 700, bits: [22, [0xbfe3ea, WHITE, 0x1e8a4a, 0x2a62c8, 0xe8c21a], 0.22, 4] }, fx: 'glass', flam: 9, snd: 'glass',
    parts: [X('rboxs', 0xf2f2ee, 0, 1.6, 0, 6.8, 3.2, 5.2), X('rboxs', 0x2a62c8, 0, 3.0, 0, 6.9, 0.3, 5.3), X('rboxs', 0x1e8a4a, 0, 2.75, 0, 6.9, 0.2, 5.3), B(0xbfe3ea, 0, 1.3, 2.62, 5.4, 2.1, 0.04),
      B(WHITE, 2.4, 0.5, 2.9, 0.8, 1.0, 0.5), B(0x2a62c8, -2.6, 0.6, 2.85, 0.9, 1.2, 0.4), B(0xe8c21a, 0, 3.25, 2.66, 3.0, 0.35, 0.04)],
    award: aw('konbini', 500, 'Through the konbini! Onigiri everywhere', 'Konbini demolished', true), awards: { clang: aw('konbiniKnock', 40, 'Rattled the konbini', 'Konbini rattled') },
  },
  pachinko: {
    name: 'Pachinko machine', mass: 70, body: ['box', 0.4, 0.85, 0.25], snd: 'clang',
    parts: [B(0xd8a830, 0, 0.85, 0, 0.8, 1.7, 0.5), B(0xbfe3ea, 0, 1.2, 0.26, 0.6, 0.7, 0.01), ...[0, 1, 2, 3].map((k) => S(BRIGHT[k], (k - 1.5) * 0.12, 1.2, 0.27, 0.04)), B(STEEL, 0, 0.6, 0.3, 0.5, 0.1, 0.12), B(RED, 0, 1.68, 0, 0.82, 0.1, 0.52)],
    spill: [18, [0xd8dcdc, 0xb8bcc0], 0.05, 4], award: aw('pachinko', 200, 'Jackpot! Pachinko balls everywhere', 'Pachinko machines toppled'),
  },
  ferrisWheel: {
    name: 'Ferris wheel', body: ['box', 1.6, 6, 1.6], topple: { J: 900 }, snd: 'clang', reach: 900,
    parts: [B(WHITE, 1.2, 5.5, 0, 0.3, 11.4, 0.3, 0, 0, 0.15), B(WHITE, -1.2, 5.5, 0, 0.3, 11.4, 0.3, 0, 0, -0.15), B(WHITE, 0, 0.15, 0, 4, 0.3, 2),
      ...Array.from({ length: 16 }, (_, k) => { const a = k / 16 * Math.PI * 2; return B(k % 2 ? 0xe84a6a : 0x3a7ae8, 0, 11 + Math.cos(a) * 8.6, Math.sin(a) * 8.6, 0.25, 3.4, 0.25, a, 0, 0); }),
      ...Array.from({ length: 8 }, (_, k) => B(0xd8dcdc, 0, 11, 0, 0.12, 17, 0.12, k / 8 * Math.PI, 0, 0)),
      ...Array.from({ length: 12 }, (_, k) => { const a = k / 12 * Math.PI * 2; return B(BRIGHT[k % 8], 0, 11 + Math.cos(a) * 8.6 - 0.8, Math.sin(a) * 8.6, 1.0, 1.1, 1.0); })],
    award: aw('ferrisWheel', 1200, 'THE FERRIS WHEEL IS DOWN!!', 'Ferris wheels toppled', true),
  },
  teacups: {
    name: 'Teacup ride', body: ['cyl', 3.0, 1.0], spin: 2, snd: 'china',
    parts: [D(0xe8e0d0, 0, 0.1, 0, 3.4), C(0xd8a830, 0, 0.5, 0, 0.3, 1.0), ...[0, 1, 2, 3, 4].map((k) => C(BRIGHT[k + 1], Math.cos(k * 1.257) * 2.3, 0.5, Math.sin(k * 1.257) * 2.3, 0.55, 0.8))],
    award: aw('teacups', 260, 'Spun the teacups!', 'Teacup rides spun'),
  },
  bumperCar: {
    name: 'Bumper car', mass: 150, body: ['box', 0.65, 0.45, 0.95], snd: 'rubber', tints: [0xffffff, 0xffd0d0, 0xd0e0ff, 0xd8ffd0],
    parts: [B(0x1a1a1e, 0, 0.18, 0, 1.4, 0.28, 2.0), B(0xe8281e, 0, 0.5, 0.1, 1.2, 0.45, 1.6), B(0x1a1a1e, 0, 0.8, -0.3, 0.9, 0.2, 0.5), C(STEEL, 0, 1.6, -0.7, 0.03, 1.8)],
    award: aw('bumperCar', 180, 'Bumper car!', 'Bumper cars bumped'),
  },
  coasterCar: {
    name: 'Coaster car', mass: 300, body: ['box', 0.75, 0.55, 1.4], snd: 'clang', fly: 3,
    parts: [B(0xe8c21a, 0, 0.55, 0, 1.5, 0.7, 2.8), B(0x1a1a1e, 0, 0.95, 0.5, 1.2, 0.2, 0.6), B(0x1a1a1e, 0, 0.95, -0.6, 1.2, 0.2, 0.6), K(0xe8281e, 0, 0.6, 1.6, 0.6, 0.6, Math.PI / 2, 0, 0), W(BLACK, 0, 0.15, 0.9, 0.15, 1.3), W(BLACK, 0, 0.15, -0.9, 0.15, 1.3)],
    award: aw('coasterCar', 300, 'Derailed a coaster car!', 'Coaster cars derailed'),
  },
  // ---------------------------------------------------------------- Fuji, 1.29: the fields on the open hill (fujiFields.js)
  solarPanel: {
    // (a row of panels on legs, tilted to the sun: glass and aluminium, it goes to pieces)
    name: 'Solar panel row', reach: 320, body: ['box', 3.0, 0.75, 1.0], smash: { J: 0, bits: [18, [0x1e2a4a, 0x3a5a9a, 0xbfe3ea, STEEL], 0.2, 4] }, fx: 'glass', fxColor: 0x3a5a9a, snd: 'glass', giveFrac: 0.08,
    parts: [B(0x1e2a4a, 0, 1.05, 0, 6.0, 0.06, 2.0, -0.45, 0, 0), B(0x9aa8c8, 0, 1.06, 0, 0.04, 0.07, 2.02, -0.45, 0, 0), B(0x9aa8c8, -1.5, 1.06, 0, 0.04, 0.07, 2.02, -0.45, 0, 0), B(0x9aa8c8, 1.5, 1.06, 0, 0.04, 0.07, 2.02, -0.45, 0, 0),
      C(STEEL, -2.6, 0.5, -0.6, 0.05, 1.0), C(STEEL, 2.6, 0.5, -0.6, 0.05, 1.0), C(STEEL, -2.6, 0.75, 0.6, 0.05, 1.5), C(STEEL, 2.6, 0.75, 0.6, 0.05, 1.5)],
    award: aw('solarPanel', 120, 'Smashed a row of solar panels!', 'Solar panels smashed', true),
  },
  solarInverter: {
    name: 'Solar farm inverter', body: ['box', 0.9, 1.0, 0.6], boom: { J: 30, r: 9, vy: 13, n: 24, bits: [0x9aa0a6, 0xe8c21a, 0x222222, 0x3a5a9a] }, snd: 'boom',
    parts: [B(0xd8d8d2, 0, 1.0, 0, 1.8, 2.0, 1.2), B(0xe8c21a, 0, 1.4, 0.61, 0.5, 0.4, 0.02), B(BLACK, 0, 1.4, 0.615, 0.2, 0.2, 0.01), B(0x9aa0a6, 0, 2.05, 0, 1.9, 0.1, 1.3), C(0x2a2c30, 0.7, 0.2, 0.7, 0.08, 0.4)],
    award: aw('solarInverter', 420, 'ZAP! The inverter blew', 'Inverters blown', true),
  },
  vinylHouse: {
    // (a long tunnel of plastic sheet on hoops, strawberries inside: the tyre tears right through it)
    name: 'Vinyl greenhouse', reach: 380, body: ['box', 2.6, 1.4, 8.0], smash: { J: 0, bits: [26, [0xeef4f0, 0xd8e8e0, 0x3e8a3a, 0xd8281e], 0.25, 4] }, snd: 'crunch', giveFrac: 0.06,
    // (Phase 5: the sheet is one hooped tunnel, arched over and closed at the ends, with the beds showing along its foot)
    parts: [X('archBox', 0xe8f0ec, 0, 1.3, 0, 5.04, 2.6, 16.04), B(0xd8e4de, 2.53, 0.5, 0, 0.02, 0.06, 16), B(0xd8e4de, -2.53, 0.5, 0, 0.02, 0.06, 16),
      B(0x3e8a3a, 1.2, 0.2, 0, 0.8, 0.4, 15), B(0x3e8a3a, -1.2, 0.2, 0, 0.8, 0.4, 15),
      ...[-6, -2, 2, 6].map((z) => S(0xd8281e, 1.2, 0.45, z, 0.12)), ...[-4, 0, 4].map((z) => S(0xd8281e, -1.2, 0.45, z, 0.12))],
    award: aw('vinylHouse', 260, 'Tore through the greenhouse! Strawberries everywhere', 'Vinyl greenhouses torn', true),
  },
  sunflower: {
    name: 'Sunflowers', reach: 170, body: ['cyl', 0.6, 2.2], squash: true, flat: 0.8, snd: 'straw',
    parts: [C(0x4a7a2a, -0.3, 1.1, 0, 0.04, 2.2), C(0x4a7a2a, 0.3, 1.0, 0.2, 0.04, 2.0), C(0x4a7a2a, 0, 1.2, -0.3, 0.04, 2.4),
      D(0xf2c21a, -0.3, 2.2, 0.08, 0.32), D(0x5a3a1a, -0.3, 2.21, 0.09, 0.14), D(0xf2c21a, 0.3, 2.0, 0.28, 0.3), D(0x5a3a1a, 0.3, 2.01, 0.29, 0.13), D(0xf2c21a, 0, 2.4, -0.22, 0.34), D(0x5a3a1a, 0, 2.41, -0.21, 0.15)],
    spill: [10, [0xf2c21a, 0x4a7a2a, 0x5a3a1a], 0.1, 3], award: aw('sunflower', 40, 'Sunflowers down!', 'Sunflowers flattened'),
  },
  lavender: {
    name: 'Lavender bush', reach: 150, body: ['sphere', 0.6], soft: true, squash: 'dust', flat: 0.6, snd: 'straw', dust: 0x9a7ac8,
    parts: [S(0x6a8a5a, 0, 0.35, 0, 0.55, 0.6), ...[0, 1, 2, 3, 4, 5].map((k) => C(0x8a6ac8, Math.cos(k) * 0.35, 0.7, Math.sin(k) * 0.35, 0.05, 0.45))],
    award: aw('lavender', 25, 'Lavender everywhere', 'Lavender bushes flattened'),
  },
  sprinkler: {
    // (a field's irrigation gun: a jet of water that throws whatever crosses it into the air)
    name: 'Irrigation sprinkler', reach: 200, zone: { r: 1.6, h: 0.8, vy: 11, push: 2, douse: true, fx: 'water', n: 24, color: 0xa8d8f0, again: true, cool: 1.5, wide: true }, snd: 'splash',
    parts: [D(0x5a4a3a, 0, 0.02, 0, 1.0), C(STEEL, 0, 0.5, 0, 0.06, 1.0), B(STEEL, 0.2, 1.0, 0, 0.6, 0.08, 0.08, 0, 0, 0.5), K(0x2a62c8, 0.5, 1.15, 0, 0.08, 0.2, 0, 0, -1.0)],
    award: aw('sprinkler', 140, 'Sprinkler launch! Up and soaked', 'Sprinklers ridden'),
  },
  viewTower: {
    // (the flower park's wooden viewing tower: too heavy to push, it goes over when hit hard)
    name: 'Viewing tower', body: ['box', 1.6, 3.5, 1.6], topple: { J: 500 }, snd: 'creak', reach: 300,
    parts: [C(WOOD, -1.4, 3.5, -1.4, 0.15, 7), C(WOOD, 1.4, 3.5, -1.4, 0.15, 7), C(WOOD, -1.4, 3.5, 1.4, 0.15, 7), C(WOOD, 1.4, 3.5, 1.4, 0.15, 7),
      B(WOOD, 0, 7.0, 0, 3.6, 0.2, 3.6), B(DARK, 0, 7.6, -1.7, 3.6, 1.0, 0.1), B(DARK, 0, 7.6, 1.7, 3.6, 1.0, 0.1), B(DARK, -1.7, 7.6, 0, 0.1, 1.0, 3.6), P(0xc8281e, 0, 8.8, 0, 4.2, 1.4, 4.2), B(WOOD, 0, 3.5, 0, 0.3, 0.2, 3.0, 0.9, 0, 0)],
    award: aw('viewTower', 900, 'TIMBER! The viewing tower went over', 'Viewing towers toppled', true),
  },
  fertiliserSilo: {
    name: 'Fertiliser silo', body: ['cyl', 1.2, 5.0], boom: { J: 120, r: 12, vy: 16, delay: 0.3, n: 36, bits: [0xd8d8d2, 0x8a8e92, 0x3e8a3a, 0x222222] }, snd: 'boom',
    parts: [C(0xd8d8d2, 0, 2.8, 0, 1.2, 4.0), K(0xd8d8d2, 0, 5.2, 0, 1.2, 0.8), K(0x8a8e92, 0, 0.4, 0, 1.2, 0.8, Math.PI), C(0x8a8e92, -0.9, 0.4, 0, 0.08, 0.8), C(0x8a8e92, 0.9, 0.4, 0, 0.08, 0.8), B(0x3e8a3a, 0, 3.4, 1.21, 1.2, 0.5, 0.02)],
    award: aw('fertiliserSilo', 700, 'KABOOM! The fertiliser silo went up', 'Fertiliser silos blown', true),
  },
  // ------------------------------------------------------------------ Ghandruk (Nepal)
  waterDrum: {
    name: 'Blue water drum', mass: 22, body: ['cyl', 0.29, 0.9], snd: 'plastic', roll: true, tints: [0xffffff, 0xd8e8ff],
    parts: [C(0x2a62c8, 0, 0.45, 0, 0.29, 0.9), T(0x1a4a9a, 0, 0.3, 0, 0.3, 0.04), T(0x1a4a9a, 0, 0.62, 0, 0.3, 0.04), C(WHITE, 0.1, 0.92, 0.1, 0.04, 0.04)],
    spill: [10, [0x8ab8e0, 0xc8e0f0], 0.1, 3], award: aw('waterDrum', 80, 'Sploosh! Water drum', 'Water drums bowled'),
  },
  doko: {
    name: 'Doko basket', mass: 14, body: ['cyl', 0.34, 0.9], snd: 'straw', pop: 5, flam: 6,
    parts: [K(0xb89a5a, 0, 0.45, 0, 0.36, 0.9, Math.PI, 0, 0), T(0x8a6a3a, 0, 0.82, 0, 0.36, 0.06), S(0x6a8a3a, 0, 0.9, 0, 0.26, 0.5)],
    spill: [10, [0x6a8a3a, 0xb89a5a, 0xc8a050], 0.12, 3], award: aw('doko', 100, 'Knocked over the doko!', 'Doko baskets bowled'),
  },
  prayerWheel: {
    name: 'Prayer wheel', body: ['cyl', 0.3, 1.6], spin: 0.6, snd: 'ting',
    parts: [C(DARK, 0, 0.3, 0, 0.06, 0.6), C(GOLD, 0, 0.95, 0, 0.28, 0.7), T(RED, 0, 0.75, 0, 0.29, 0.1), T(RED, 0, 1.15, 0, 0.29, 0.1), K(GOLD, 0, 1.45, 0, 0.18, 0.3)],
    award: aw('prayerWheel', 120, 'Spun a prayer wheel. Good karma', 'Prayer wheels spun'),
  },
  milletStack: {
    name: 'Millet stack', body: ['cyl', 0.9, 2.6], squash: true, flat: 0.75, snd: 'straw', flam: 8,
    parts: [C(DARK, 0, 1.4, 0, 0.06, 2.8), K(0xb8a060, 0, 1.2, 0, 0.9, 2.2), K(0x9a8048, 0, 2.4, 0, 0.3, 0.5)],
    spill: STRAWBITS, award: aw('milletStack', 140, 'Flattened the millet stack', 'Millet stacks flattened'),
  },
  trekkerPack: {
    name: "Trekker's pack", mass: 16, body: ['box', 0.22, 0.4, 0.17], snd: 'thump', pop: 6, tints: [0xffffff],
    parts: [B(0xd83a2a, 0, 0.4, 0, 0.44, 0.8, 0.32), B(0x26262c, 0, 0.84, 0, 0.42, 0.14, 0.3), C(0x3a7a3a, 0, 0.95, -0.06, 0.08, 0.5, 0, 0, Math.PI / 2), B(0x8a8a8a, 0.18, 0.5, 0.17, 0.06, 0.4, 0.04)],
    spill: [10, BRIGHT, 0.1, 4], award: aw('trekkerPack', 90, "Bowled a trekker's pack", "Trekkers' packs bowled"),
  },
  gasCylinder: {
    name: 'Gas cylinder', mass: 30, body: ['cyl', 0.16, 0.9], boom: { J: 140, r: 5, vy: 7 }, snd: 'clang', roll: true,
    parts: [C(0xc8281e, 0, 0.42, 0, 0.16, 0.84), S(0xc8281e, 0, 0.84, 0, 0.16, 0.5), C(STEEL, 0, 0.98, 0, 0.04, 0.1)],
    award: aw('gasCylinder', 300, 'BOOM! Gas cylinder', 'Gas cylinders blown up', true),
  },
  // ------------------------------------------------------------------ walls (Kumano and Ghandruk, in place of wire fences)
  // A wall is laid out as a row of these, each 2.4 m long (stretched or shortened to fit: stuff.add's sx), standing a
  // little into the hill (the stones go 0.5 m down so a piece on a slope never shows daylight under it). A tyre going
  // hard enough bursts a piece and goes on, a little slower; one going too slowly bounces off it. At smash.J 60 a car
  // tyre at 11-13 m/s came out of a stone wall at 2-5 m/s and most runs ended at the second wall; at 30 (1.26) it comes
  // out at 5-8 m/s, about what an Awhitu fence takes off it. Drawn from 450 m, so the walls down the hill show from the top.
  stoneWall: {
    name: 'Stone wall', body: ['box', 1.2, 0.45, 0.31], smash: { J: 30, bits: [12, [STONE, 0x7a766e, 0xa29d94, 0x5f6a48], 0.3, 6] }, snd: 'crunch', reach: 450,
    tints: [0xffffff, 0xeeebe4, 0xf6f6f0, 0xe4e8dc],
    parts: [B(0xb0aca2, 0, 0.15, 0, 2.4, 1.3, 0.56),
      S(0xa8a498, -0.9, 0.8, 0, 0.3, 0.55), S(0x8e9474, -0.3, 0.83, 0.02, 0.32, 0.5), S(0xbcb8ae, 0.3, 0.8, -0.02, 0.3, 0.6), S(0x9a968c, 0.9, 0.82, 0, 0.31, 0.5),
      ['oct', 0x8a867c, -0.75, 0.22, 0.28, 0.55, 0.36, 0.2], ['oct', 0xc8c4ba, 0.1, 0.5, 0.28, 0.6, 0.34, 0.2], ['oct', 0x7e7a70, 0.8, 0.2, 0.28, 0.5, 0.4, 0.2],
      ['oct', 0xc8c4ba, -0.5, 0.52, -0.28, 0.6, 0.34, 0.2], ['oct', 0x8a867c, 0.35, 0.2, -0.28, 0.55, 0.38, 0.2], ['oct', 0x9c988e, 0.95, 0.55, -0.28, 0.4, 0.3, 0.2]],
    award: aw('wall', 160, 'Smashed through a stone wall!', 'Walls smashed', true, 'fence'),
    awards: { clang: aw('wallBump', 20, 'Bounced off the stone wall', 'Walls bounced off', false, 'fence') },
  },
  bambooFence: {
    name: 'Bamboo fence', body: ['box', 1.2, 0.5, 0.08], smash: { J: 15, bits: [12, [0xc8b878, 0x9a8a58, 0x5a4a30], 0.28, 4] }, snd: 'wood', reach: 450,
    tints: [0xffffff, 0xf0ece0, 0xe8e8d8],
    parts: [B(0x5a4a30, -1.15, 0.35, 0, 0.09, 1.5, 0.09), B(0x5a4a30, 1.15, 0.35, 0, 0.09, 1.5, 0.09),
      B(0xc8b878, 0, 0.3, 0.05, 2.4, 0.05, 0.05), B(0xc8b878, 0, 0.62, 0.05, 2.4, 0.05, 0.05), B(0xc8b878, 0, 0.94, 0.05, 2.4, 0.05, 0.05),
      B(0xb4a46a, -0.8, 0.45, -0.02, 0.045, 1.3, 0.045), B(0xb4a46a, -0.4, 0.45, -0.02, 0.045, 1.3, 0.045), B(0xb4a46a, 0, 0.45, -0.02, 0.045, 1.3, 0.045),
      B(0xb4a46a, 0.4, 0.45, -0.02, 0.045, 1.3, 0.045), B(0xb4a46a, 0.8, 0.45, -0.02, 0.045, 1.3, 0.045)],
    award: aw('wall', 90, 'Flattened a bamboo fence!', 'Walls smashed', true, 'fence'),
    awards: { clang: aw('wallBump', 20, 'Bounced off the bamboo fence', 'Walls bounced off', false, 'fence') },
  },
  dryStoneWall: {
    name: 'Dry stone wall', body: ['box', 1.2, 0.47, 0.33], smash: { J: 30, bits: [12, [0x8a7f6e, 0x6e665a, 0xa49a88], 0.3, 6] }, snd: 'crunch', reach: 450,
    tints: [0xffffff, 0xf2ede4, 0xe8e2d6, 0xf8f4ee],
    parts: [B(0xaa9e88, 0, 0.18, 0, 2.4, 1.36, 0.6),
      B(0x857a68, -0.8, 0.9, 0, 0.86, 0.1, 0.72, 0, 0.12, 0), B(0x9a8e7a, 0, 0.92, 0, 0.84, 0.1, 0.7, 0, -0.08, 0), B(0x7c7262, 0.8, 0.9, 0, 0.84, 0.1, 0.72, 0, 0.1, 0),
      ['oct', 0xc2b6a0, -0.7, 0.2, 0.3, 0.7, 0.14, 0.2], ['oct', 0x7c7262, 0.25, 0.42, 0.3, 0.8, 0.12, 0.2], ['oct', 0xc2b6a0, 0.85, 0.64, 0.3, 0.6, 0.13, 0.2],
      ['oct', 0x7c7262, -0.4, 0.62, -0.3, 0.8, 0.13, 0.2], ['oct', 0xc2b6a0, 0.5, 0.2, -0.3, 0.7, 0.14, 0.2], ['oct', 0x8e8270, -1.0, 0.42, -0.3, 0.5, 0.12, 0.2]],
    award: aw('wall', 160, 'Smashed through a stone wall!', 'Walls smashed', true, 'fence'),
    awards: { clang: aw('wallBump', 20, 'Bounced off the stone wall', 'Walls bounced off', false, 'fence') },
  },
  fieldWall: {
    name: 'Field wall', body: ['box', 1.2, 0.34, 0.28], smash: { J: 22, bits: [10, [0x8a7f6e, 0x6e665a, 0x5a6a3a], 0.26, 6] }, snd: 'crunch', reach: 450,
    tints: [0xffffff, 0xf2ede4, 0xe8e2d6],
    parts: [B(0xaa9e88, 0, 0.07, 0, 2.4, 1.14, 0.52),
      B(0x857a68, -0.6, 0.66, 0, 1.15, 0.1, 0.56, 0, 0.1, 0), B(0x7c7262, 0.6, 0.67, 0, 1.15, 0.1, 0.54, 0, -0.08, 0), B(0x6a7a44, 0.1, 0.73, 0, 0.6, 0.06, 0.4, 0, 0.3, 0),
      ['oct', 0xc2b6a0, -0.6, 0.28, 0.26, 0.7, 0.13, 0.18], ['oct', 0x7c7262, 0.45, 0.42, 0.26, 0.8, 0.12, 0.18],
      ['oct', 0x7c7262, -0.3, 0.4, -0.26, 0.8, 0.12, 0.18], ['oct', 0xc2b6a0, 0.7, 0.22, -0.26, 0.7, 0.13, 0.18]],
    award: aw('wall', 120, 'Knocked a hole in a field wall!', 'Walls smashed', true, 'fence'),
    awards: { clang: aw('wallBump', 20, 'Bounced off the field wall', 'Walls bounced off', false, 'fence') },
  },
  // ------------------------------------------------------------------ Kenepuru (Marlborough Sounds)
  crayPot: {
    name: 'Cray pot', mass: 12, body: ['cyl', 0.42, 0.55], snd: 'plastic', pop: 5,
    parts: [T(0x3a3a3a, 0, 0.28, 0, 0.42, 0.55), D(0x2a2a2a, 0, 0.555, 0, 0.42), T(0xe8c21a, 0, 0.56, 0, 0.12, 0.08), S(0xe86a1a, 0.2, 0.7, 0, 0.12)],
    award: aw('crayPot', 90, 'Cray pot punted', 'Cray pots punted'),
  },
  fishBin: {
    name: 'Fish bin', mass: 25, body: ['box', 0.55, 0.3, 0.4], snd: 'plastic', tints: [0xffffff],
    parts: [B(0x2a8ab8, 0, 0.3, 0, 1.1, 0.6, 0.8), B(0x1a6a8a, 0, 0.61, 0, 1.12, 0.04, 0.82)],
    spill: [10, [0xc8d0d8, 0x8aa0b0, 0xd8dce0], 0.1, 4], award: aw('fishBin', 110, 'Fish everywhere!', 'Fish bins tipped'),
  },
  logPile: {
    name: 'Pine logs', body: ['box', 1.6, 0.6, 1.1], smash: { J: 520, bits: [10, [0x8a6a45, 0xc8a878, 0x6a5038], 0.3, 4] }, snd: 'wood',
    parts: [['wheel', 0x8a6a45, 0, 0.3, -0.6, 0.6, 0.6, 3.2, 0, Math.PI / 2, 0], ['wheel', 0x7a5a3a, 0, 0.3, 0.0, 0.6, 0.6, 3.2, 0, Math.PI / 2, 0], ['wheel', 0x8a6a45, 0, 0.3, 0.6, 0.6, 0.6, 3.2, 0, Math.PI / 2, 0],
      ['wheel', 0x7a5a3a, 0, 0.82, -0.3, 0.6, 0.6, 3.2, 0, Math.PI / 2, 0], ['wheel', 0x8a6a45, 0, 0.82, 0.3, 0.6, 0.6, 3.2, 0, Math.PI / 2, 0]],
    award: aw('logPile', 200, 'Log pile! Timber!', 'Log piles scattered', true),
  },
  pineStump: {
    name: 'Pine stump', body: ['cyl', 0.42, 0.7], snd: 'thump', awards: { clang: aw('pineStump', 30, 'Stumped', 'Pine stumps hit') },
    parts: [C(0x6a5038, 0, 0.35, 0, 0.42, 0.7), D(0xc8a878, 0, 0.705, 0, 0.38)],
  },
  musselBuoy: {
    name: 'Mussel buoy', body: ['sphere', 0.45], soft: true, bounce: 7, snd: 'boing', flat: 0.4,
    parts: [S(0x1a1a1c, 0, 0.0, 0, 0.45, 0.85)],
    award: aw('musselBuoy', 80, 'Boinged a mussel buoy', 'Mussel buoys boinged'),
  },
  // ------------------------------------------------------------------ the Kumano Expressway (1.26: props/highway.js)
  // (a booth breaks at 30 N s: a car tyre at 15 m/s goes through it for about 3.5 m/s; the give-way, physics/tuning.js,
  // would let it through for a little more anyway)
  tollBooth: {
    // (giveFrac: a booth is a shed of glass and tin; the tyre bursts through it keeping most of its way)
    name: 'Toll booth', body: ['box', 1.4, 1.35, 1.2], smash: { J: 30, bits: [18, [WHITE, 0x9ac8d8, 0x2a6ac8, STEEL], 0.25, 5] }, snd: 'crunch', giveFrac: 0.08,
    parts: [B(0x8a8a86, 0, 0.1, 0, 2.8, 0.2, 2.4), X('rboxs', WHITE, 0, 0.7, 0, 2.7, 1.0, 2.25), B(0x9ac8d8, 0, 1.65, 0, 2.72, 0.9, 2.28),
      B(0x2a6ac8, 0, 1.15, 0, 2.74, 0.12, 2.31), B(0xe0dcd2, 0, 2.25, 0, 3.0, 0.22, 2.7), B(0x1e6a3a, 0, 2.58, 0, 1.6, 0.42, 0.06),
      B(WHITE, 0, 2.58, 0.035, 1.1, 0.12, 0.01), B(0x5a5a60, 1.36, 0.95, 0, 0.04, 1.6, 1.05), B(0xe8c21a, -1.36, 1.15, 0, 0.04, 0.3, 1.5)],
    award: aw('tollBooth', 600, 'SMASHED THROUGH THE TOLL BOOTH!', 'Toll booths smashed', true),
  },
  guardRail: {
    name: 'Guard rail', body: ['box', 2.0, 0.45, 0.12], smash: { J: 14, bits: [10, [0xd8dcdc, 0x8a8e92, STEEL], 0.3, 5] }, snd: 'clang', reach: 450,
    parts: [B(0x8a8e92, -1.8, 0.4, -0.05, 0.12, 1.3, 0.12), B(0x8a8e92, 1.8, 0.4, -0.05, 0.12, 1.3, 0.12),
      B(0xd8dcdc, 0, 0.62, 0.05, 4.0, 0.32, 0.06), B(0xb8bcbc, 0, 0.62, 0.09, 4.0, 0.1, 0.04)],
    award: aw('guardRail', 90, 'Through the guard rail!', 'Guard rails broken'),
  },
  chevronSign: {
    name: 'Bend sign', body: ['cyl', 0.06, 1.9], bend: 0.8, snd: 'ting', double: true,
    parts: [C(STEEL, 0, 0.95, 0, 0.035, 1.9), B(0xf2c21a, 0, 1.6, 0.05, 0.9, 0.6, 0.03),
      B(0x1c1c1e, -0.14, 1.6, 0.07, 0.1, 0.4, 0.01, 0, 0, 0.55), B(0x1c1c1e, 0.14, 1.6, 0.07, 0.1, 0.4, 0.01, 0, 0, 0.55)],
    award: aw('chevronSign', 60, 'Flattened a bend sign', 'Road signs flattened'),
  },
  bachBbq: {
    name: 'Bach barbecue', mass: 40, body: ['box', 0.55, 0.5, 0.35], fire: [0.5, 0.7, 0.8], snd: 'clang',
    parts: [B(0x26262c, 0, 0.75, 0, 1.0, 0.32, 0.6), B(STEEL, 0, 0.93, 0, 0.9, 0.04, 0.5), B(0x26262c, -0.45, 0.3, 0, 0.05, 0.6, 0.55), B(0x26262c, 0.45, 0.3, 0, 0.05, 0.6, 0.55), C(0x2a6ac8, 0.7, 0.35, 0, 0.15, 0.7)],
    spill: [6, [0x8a3a2a, 0x6a2a1a], 0.1, 4], award: aw('bachBbq', 150, 'Snags everywhere!', 'Bach barbies wrecked', true),
  },
};
