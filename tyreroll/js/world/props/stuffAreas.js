// The stuff of the other places (world/areas.js): the same kind of entries as stuffData.js (read that file's header for
// the parts helpers and stuff.js for what each field does), kept apart so that Awhitu's catalogue, and everything
// measured against it, stays as it was. stuffData.js merges these into STUFF.
//
// Barrels first, always: every place has its own as well as the oil drums and the red ones that go bang.

const B = (c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => ['box', c, x, y, z, w, h, d, rx, ry, rz];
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
    parts: [B(WHITE, 0, 0.92, 0, 1.0, 1.84, 0.8), B(0xbfe3ea, 0, 1.22, 0.405, 0.86, 0.9, 0.01), B(0x26262c, 0, 0.3, 0.405, 0.6, 0.2, 0.01),
      ...[0, 1, 2].flatMap((r) => [-0.3, -0.1, 0.1, 0.3].map((x, i) => B(BRIGHT[(r * 4 + i) % 8], x, 0.95 + r * 0.26, 0.41, 0.12, 0.16, 0.01)))],
    spill: [12, BRIGHT, 0.08, 4], award: aw('vendingMachine', 220, 'Vending machine down! Free drinks', 'Vending machines toppled'),
  },
  keiTruck: {
    name: 'Kei truck', mass: 700, mu: 0.9, fly: 6, body: ['box', 0.72, 0.62, 1.7], snd: 'crunch', kind: 'wreck', tints: [WHITE, 0xd8d8d0, 0xb8c0c8],
    parts: [B(WHITE, 0, 0.62, -0.95, 1.42, 1.0, 1.3), B(0x2a3a44, 0, 0.85, -1.61, 1.3, 0.4, 0.03), B(WHITE, 0, 0.52, 0.65, 1.42, 0.12, 1.95),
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
    parts: [B(0x8a8a86, 0, 0.1, 0, 2.8, 0.2, 2.4), B(WHITE, 0, 0.7, 0, 2.7, 1.0, 2.25), B(0x9ac8d8, 0, 1.65, 0, 2.72, 0.9, 2.28),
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
