// The catalogue of stuff a tyre can get into (see stuff.js for what each field does).
//
// Shapes are built from a short parts list. The helpers below take real sizes in metres, centre at (x, y, z), feet on
// y = 0, the thing's length along z:
//   B box (w, h, d)   C upright cylinder (r, h)   T open tube   K cone   H open cone   P 4-sided open pyramid
//   S ball (r, squash y, squash z)   O octahedron   D flat disc on the ground   W wheel, axle along x   Wz axle along z
// body: ['box', half x, half y, half z] | ['cyl', r, height] | ['sphere', r]   mass in kg (none = it does not move)

import { AREA_STUFF } from './stuffAreas.js';

const B = (c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => ['box', c, x, y, z, w, h, d, rx, ry, rz];
// (Phase 5) the same, in one of stuff.js's bevelled shapes: 'rbox', 'rboxs', 'rbar', 'vanBody', 'caravanBody', 'boatHull', 'trough', 'archBox'
const X = (shape, c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => [shape, c, x, y, z, w, h, d, rx, ry, rz];
const C = (c, x, y, z, r, h, rx = 0, ry = 0, rz = 0) => ['cyl', c, x, y, z, r * 2, h, r * 2, rx, ry, rz];
const T = (c, x, y, z, r, h, rx = 0, ry = 0, rz = 0) => ['tube', c, x, y, z, r * 2, h, r * 2, rx, ry, rz];
const K = (c, x, y, z, r, h, rx = 0, ry = 0, rz = 0) => ['cone', c, x, y, z, r * 2, h, r * 2, rx, ry, rz];
const H = (c, x, y, z, r, h, rx = 0, ry = 0, rz = 0) => ['hat', c, x, y, z, r * 2, h, r * 2, rx, ry, rz];
const P = (c, x, y, z, w, h, d, ry = 0) => ['pyr', c, x, y, z, w, h, d, 0, ry, 0];
const S = (c, x, y, z, r, ky = 1, kz = 1) => ['ico', c, x, y, z, r * 2, r * 2 * ky, r * 2 * kz];
const O = (c, x, y, z, r, ky = 1, kz = 1) => ['oct', c, x, y, z, r * 2, r * 2 * ky, r * 2 * kz];
const D = (c, x, y, z, r, kz = 1) => ['disc', c, x, y, z, r * 2, 1, r * 2 * kz];
const W = (c, x, y, z, r, w) => ['wheel', c, x, y, z, r * 2, r * 2, w, 0, Math.PI / 2, 0];
const Wz = (c, x, y, z, r, w) => ['wheel', c, x, y, z, r * 2, r * 2, w];

const aw = (key, pts, hit, line, destructive = false, group = 'stuff') => ({ key, pts, hit, line, group, destructive });

const WOOD = 0x8a6a45, DARK = 0x5d4630, STEEL = 0x9aa0a6, WHITE = 0xf2f2ee, BLACK = 0x222222, RED = 0xc8281e, BLUE = 0x2a62c8;
const GREEN = 0x3e8a3a, YELLOW = 0xe8c21a, ORANGE = 0xe8801a, SAND = 0xd9c9a0, GLASS = 0xbfe3ea, RUST = 0x8a4a2a, PINK = 0xe87aa8;
const RUBBER = 0x1c1c1c, STONE = 0x8d8a84, STRAW = 0xd8c070, MUD = 0x5a4530, WATER = 0x4a9ad0;
const BRIGHT = [0xe84a3a, 0x3a7ae8, 0xe8c21a, 0x3aa85a, 0xe87ab0, 0xf28a1a, 0x8a5ad8, 0x2ab8b0];
const PLANKS = [14, [WOOD, DARK, 0xa8845a], 0.22, 4];

export const STUFF = {
  // ------------------------------------------------------------------ round the house
  scarecrow: {
    name: 'Scarecrow', mass: 12, body: ['cyl', 0.28, 1.9], flam: 6, snd: 'straw', pop: 6,
    parts: [B(WOOD, 0, 0.95, 0, 0.07, 1.9, 0.07), B(WOOD, 0, 1.4, 0, 1.3, 0.06, 0.06), B(0x3a5a9a, 0, 1.25, 0, 0.5, 0.6, 0.22), S(STRAW, 0, 1.75, 0, 0.17), H(DARK, 0, 1.98, 0, 0.26, 0.2), B(RED, 0, 1.5, 0.02, 0.9, 0.2, 0.2)],
    spill: [8, [STRAW, 0xc8a850], 0.1, 2.5], award: aw('scarecrow', 120, 'Scared the scarecrow!', 'Scarecrows scared'),
  },
  gnome: {
    name: 'Garden gnome', mass: 4, body: ['cyl', 0.16, 0.55], snd: 'clink', pop: 8, vmax: 30, tints: [0xffffff],
    parts: [C(0x3a62b8, 0, 0.16, 0, 0.13, 0.32), S(0xe8b89a, 0, 0.38, 0, 0.1), K(RED, 0, 0.58, 0, 0.11, 0.28), S(WHITE, 0, 0.3, 0.07, 0.07)],
    award: aw('gnome', 150, 'Gnome punted!', 'Gnomes punted'),
  },
  wheelieBin: {
    name: 'Wheelie bin', mass: 14, body: ['box', 0.3, 0.55, 0.32], snd: 'plastic',
    parts: [X('rbar', 0x2e6a3a, 0, 0.52, 0, 0.55, 0.58, 0.95, Math.PI / 2, 0, 0), B(YELLOW, 0, 1.03, 0, 0.6, 0.08, 0.64), W(BLACK, 0, 0.1, -0.26, 0.1, 0.62)],
    spill: [10, [WHITE, 0x3a3a3a, BLUE, 0xc8b070], 0.12, 4], award: aw('wheelieBin', 90, 'Bin day!', 'Bins tipped'),
  },
  washingLine: {
    name: 'Rotary washing line', body: ['cyl', 0.1, 2.1], spin: 1, snd: 'ting', double: true,
    parts: [C(STEEL, 0, 1.05, 0, 0.04, 2.1), B(STEEL, 0, 2.0, 0, 2.6, 0.04, 0.04), B(STEEL, 0, 2.0, 0, 0.04, 0.04, 2.6),
      B(WHITE, 0.9, 1.7, 0, 0.5, 0.55, 0.02), B(RED, -0.8, 1.72, 0, 0.4, 0.5, 0.02), B(BLUE, 0, 1.68, 0.9, 0.02, 0.6, 0.45), B(PINK, 0, 1.78, -0.85, 0.02, 0.38, 0.3)],
    spill: [6, [WHITE, RED, BLUE, PINK], 0.2, 4], award: aw('washingLine', 130, 'Spun the washing line!', 'Washing lines spun'),
  },
  trampoline: {
    name: 'Trampoline', body: ['cyl', 1.5, 0.8], soft: true, bounce: 13, snd: 'boing',
    parts: [T(0x2a4a9a, 0, 0.74, 0, 1.55, 0.12), D(0x18181c, 0, 0.8, 0, 1.45), C(STEEL, 1.2, 0.37, 0, 0.04, 0.74), C(STEEL, -1.2, 0.37, 0, 0.04, 0.74), C(STEEL, 0, 0.37, 1.2, 0.04, 0.74), C(STEEL, 0, 0.37, -1.2, 0.04, 0.74)],
    award: aw('trampoline', 250, 'Boing! Trampoline!', 'Trampoline bounces'),
  },
  paddlingPool: {
    name: 'Paddling pool', zone: { r: 1.1, h: 0.5, douse: true, fx: 'water', n: 26, flatten: true, wide: true }, flat: 0.7, snd: 'splash',
    parts: [T(0x3ab0d8, 0, 0.17, 0, 1.1, 0.34), D(WATER, 0, 0.26, 0, 1.05), S(YELLOW, 0.4, 0.32, 0.2, 0.1)],
    award: aw('paddlingPool', 80, 'Splash! Paddling pool', 'Paddling pools'),
  },
  bbq: {
    name: 'Barbecue', mass: 35, body: ['box', 0.5, 0.5, 0.3], fire: [0.5, 0.7, 0.8], snd: 'clang',
    parts: [X('archBox', 0x2a2a2e, 0, 0.78, 0, 0.55, 0.36, 0.9, 0, Math.PI / 2, 0), B(STEEL, 0, 0.62, 0, 0.8, 0.04, 0.45), B(0x2a2a2e, -0.4, 0.3, 0, 0.05, 0.6, 0.5), B(0x2a2a2e, 0.4, 0.3, 0, 0.05, 0.6, 0.5), C(0x8a3a2a, 0.15, 0.96, 0, 0.03, 0.14, 0, 0, 1.57), C(0x8a3a2a, -0.1, 0.96, 0.08, 0.03, 0.14, 0, 0, 1.57)],
    spill: [6, [0x8a3a2a, 0x6a2a1a], 0.1, 4], award: aw('bbq', 140, 'Wrecked the barbie!', 'Barbies wrecked', true),
  },
  kennel: {
    name: 'Dog kennel', body: ['box', 0.5, 0.5, 0.6], smash: { J: 250, bits: PLANKS }, snd: 'wood',
    parts: [X('rbox', 0xa83a2a, 0, 0.35, 0, 0.9, 0.7, 1.1), P(0x4a4a50, 0, 0.9, 0, 1.0, 0.45, 1.2), B(BLACK, 0, 0.25, 0.56, 0.35, 0.45, 0.02)],
    award: aw('kennel', 150, 'Kennel flattened!', 'Kennels flattened', true),
  },
  chickenCoop: {
    name: 'Chook house', body: ['box', 1.0, 0.75, 0.8], smash: { J: 450, bits: PLANKS }, fx: 'feathers', fxColor: WHITE, snd: 'wood',
    parts: [X('rbox', WOOD, 0, 0.7, 0, 1.9, 0.9, 1.5), B(0x7a8088, 0, 1.28, 0, 2.1, 0.08, 1.75, 0, 0, 0.15), C(DARK, 0.8, 0.13, 0.6, 0.05, 0.26), C(DARK, -0.8, 0.13, 0.6, 0.05, 0.26), C(DARK, 0.8, 0.13, -0.6, 0.05, 0.26), C(DARK, -0.8, 0.13, -0.6, 0.05, 0.26), B(DARK, 0.5, 0.2, 0.9, 0.3, 0.03, 0.6, 0.5)],
    award: aw('chickenCoop', 200, 'Chook house demolished!', 'Chook houses demolished', true),
  },
  beehive: {
    name: 'Beehive', mass: 25, body: ['box', 0.28, 0.42, 0.28], fx: 'bees', snd: 'bees', spill: [0, [WHITE], 0.1, 1],
    parts: [B(WHITE, 0, 0.3, 0, 0.5, 0.28, 0.5), X('rbar', 0xe8dca0, 0, 0.58, 0, 0.5, 0.5, 0.26, Math.PI / 2, 0, 0), B(STEEL, 0, 0.74, 0, 0.56, 0.05, 0.56), B(DARK, 0, 0.08, 0, 0.56, 0.16, 0.4)],
    award: aw('beehive', 160, 'Angry bees!!', 'Beehives upset'),
  },
  glasshouse: {
    name: 'Glasshouse', body: ['box', 1.5, 1.2, 2.2], smash: { J: 0, bits: [22, [GLASS, WHITE, 0xd8f0f4], 0.2, 3] }, fx: 'glass', fxColor: GLASS, snd: 'glass', double: true,
    parts: [B(GLASS, 1.5, 1.0, 0, 0.03, 2.0, 4.4), B(GLASS, -1.5, 1.0, 0, 0.03, 2.0, 4.4), B(GLASS, 0, 1.0, 2.2, 3.0, 2.0, 0.03), B(GLASS, 0, 1.0, -2.2, 3.0, 2.0, 0.03),
      B(GLASS, 0.75, 2.3, 0, 1.7, 0.03, 4.4, 0, 0, -0.42), B(GLASS, -0.75, 2.3, 0, 1.7, 0.03, 4.4, 0, 0, 0.42), B(WHITE, 0, 2.62, 0, 0.06, 0.06, 4.4), B(0x4a8a3a, 0.9, 0.3, 0, 0.5, 0.6, 3.6), B(0x4a8a3a, -0.9, 0.3, 0, 0.5, 0.6, 3.6), S(RED, 0.9, 0.7, 0.8, 0.1), S(RED, -0.9, 0.7, -0.6, 0.1)],
    award: aw('glasshouse', 300, 'Through the glasshouse!', 'Glasshouses', true),
  },
  pumpkin: {
    name: 'Pumpkin', body: ['sphere', 0.3], smash: { J: 0, bits: [9, [ORANGE, 0xf2a03a, 0xe8c070], 0.16, 3] }, fx: 'splat', fxColor: ORANGE, snd: 'splat', mat: { stiffness: 2e4 },
    parts: [S(ORANGE, 0, 0.26, 0, 0.32, 0.8), B(GREEN, 0, 0.55, 0, 0.05, 0.1, 0.05)],
    award: aw('pumpkin', 60, 'Pumpkin soup!', 'Pumpkins pulped'),
  },
  watermelon: {
    name: 'Watermelon', body: ['sphere', 0.24], smash: { J: 0, bits: [9, [0xe83a4a, 0xe83a4a, 0x2a6a2a], 0.14, 3] }, fx: 'splat', fxColor: 0xe83a4a, snd: 'splat', mat: { stiffness: 2e4 },
    parts: [S(0x2a6a2a, 0, 0.2, 0, 0.22, 0.9, 1.3)],
    award: aw('watermelon', 60, 'Watermelon!', 'Watermelons burst'),
  },
  manureHeap: {
    name: 'Manure heap', body: ['sphere', 1.0], soft: true, squash: 'mud', dust: MUD, flat: 0.5, snd: 'squelch',
    parts: [S(MUD, 0, 0.3, 0, 1.2, 0.5), S(0x6a5238, 0.4, 0.5, 0.2, 0.6, 0.6), B(WOOD, -0.7, 0.8, 0.3, 0.05, 1.3, 0.05, 0, 0, 0.5)],
    award: aw('manureHeap', 100, 'Into the manure heap!', 'Manure heaps'),
  },
  gardenShed: {
    name: 'Garden shed', body: ['box', 1.1, 1.1, 0.9], smash: { J: 2200, bits: [18, [0x5a7a5a, STEEL, WOOD], 0.3, 4] }, snd: 'tin',
    parts: [X('rboxs', 0x5a7a5a, 0, 1.0, 0, 2.2, 2.0, 1.8), B(STEEL, 0, 2.1, 0, 2.4, 0.08, 2.0, 0.12), B(0x3a4a3a, 0.3, 0.9, 0.91, 0.8, 1.8, 0.02)],
    award: aw('gardenShed', 350, 'Garden shed flattened!', 'Garden sheds flattened', true), awards: { clang: aw('shedClang', 40, 'Clanged the garden shed', 'Shed clangs') },
  },
  wheelbarrow: {
    name: 'Wheelbarrow', mass: 16, body: ['box', 0.35, 0.3, 0.65], snd: 'clang',
    parts: [X('trough', 0x3a8a4a, 0, 0.42, 0, 0.6, 0.3, 0.9), W(BLACK, 0, 0.18, -0.6, 0.18, 0.1), B(WOOD, 0.28, 0.4, 0.7, 0.04, 0.04, 0.8), B(WOOD, -0.28, 0.4, 0.7, 0.04, 0.04, 0.8), S(MUD, 0, 0.55, 0, 0.28, 0.6)],
    spill: [6, [MUD, 0x6a5238], 0.14, 3], award: aw('wheelbarrow', 90, 'Tipped the wheelbarrow', 'Wheelbarrows tipped'),
  },
  rainTank: {
    name: 'Rain tank', body: ['cyl', 1.2, 2.2], smash: { J: 6000, bits: [16, [0x5a7a6a, 0x4a6a5a], 0.35, 4] }, fx: 'water', fxColor: WATER, douse: true, snd: 'tank',
    parts: [C(0x5a7a6a, 0, 1.05, 0, 1.2, 2.1), K(0x4a6a5a, 0, 2.25, 0, 1.22, 0.3)],
    award: aw('rainTank', 400, 'Burst the rain tank!', 'Rain tanks burst', true), awards: { clang: aw('tankDong', 50, 'Donged the rain tank', 'Rain tanks donged') },
  },
  woodpile: {
    name: 'Woodpile', body: ['box', 0.9, 0.5, 0.35], smash: { J: 350, bits: [16, [WOOD, DARK, 0xc8a070], 0.3, 5] }, flam: 10, snd: 'wood',
    parts: [B(DARK, 0, 0.5, 0, 1.8, 1.0, 0.6), B(0xc8a070, 0, 0.5, 0.31, 1.7, 0.9, 0.02), B(WOOD, 0, 1.03, 0, 1.8, 0.06, 0.7)],
    award: aw('woodpile', 130, 'Scattered the woodpile', 'Woodpiles scattered', true),
  },
  piano: {
    name: 'Old piano', body: ['box', 0.75, 0.62, 0.3], smash: { J: 150, bits: [16, [DARK, BLACK, WHITE, 0x3a2a1a], 0.25, 4] }, snd: 'piano',
    parts: [X('rboxs', 0x3a2a1a, 0, 0.62, 0, 1.5, 1.25, 0.5), B(WHITE, 0, 0.75, 0.32, 1.3, 0.05, 0.2), B(BLACK, 0, 0.72, 0.42, 1.4, 0.04, 0.04)],
    award: aw('piano', 250, 'Piano! (Key change)', 'Pianos played', true),
  },
  gumboot: {
    name: 'Giant gumboot', mass: 40, body: ['cyl', 0.5, 1.8], snd: 'rubber', pop: 7,
    parts: [C(BLACK, 0, 1.0, 0, 0.42, 1.6), B(BLACK, 0, 0.25, 0.4, 0.8, 0.5, 1.5), T(0xc83a2a, 0, 1.75, 0, 0.44, 0.15)],
    award: aw('gumboot', 200, 'Booted the gumboot!', 'Giant gumboots booted'),
  },
  // ------------------------------------------------------------------ the campground
  tent: {
    name: 'Tent', body: ['sphere', 1.15], soft: true, squash: 'dust', flam: 5, snd: 'flap', tints: BRIGHT, flat: 0.9,
    parts: [P(WHITE, 0, 0.7, 0, 2.2, 1.4, 2.2), B(0x3a3a3a, 0, 0.45, 1.05, 0.6, 0.9, 0.03, -0.45)],
    award: aw('tent', 180, 'Flattened a tent!', 'Tents flattened', true),
  },
  caravan: {
    name: 'Caravan', body: ['box', 1.1, 1.25, 2.6], smash: { J: 5000, bits: [24, [WHITE, 0xe8dcc0, STEEL, 0x5ab0c8], 0.4, 4] }, snd: 'tin', lift: 0.35,
    parts: [X('caravanBody', 0xf0ead8, 0, 1.3, 0, 2.2, 1.9, 5.0), B(0x5ab0c8, 0, 1.0, 0, 2.24, 0.25, 4.9), B(0x3a4a5a, 1.11, 1.6, 0.8, 0.02, 0.6, 1.2), B(0x3a4a5a, -1.11, 1.6, -0.6, 0.02, 0.6, 1.2), W(BLACK, 0, 0.35, 0.3, 0.35, 2.3), B(STEEL, 0, 0.45, -3.0, 0.08, 0.08, 1.1)],
    award: aw('caravan', 500, 'Caravan destroyed!!', 'Caravans destroyed', true), awards: { clang: aw('caravanRock', 60, 'Rocked the caravan', 'Caravans rocked') },
  },
  portaloo: {
    name: 'Portaloo', mass: 90, body: ['box', 0.55, 1.1, 0.55], fx: 'splat', fxColor: 0x3a8ae8, snd: 'plastic', pop: 4,
    parts: [X('rbar', 0x2a7ac8, 0, 1.1, 0, 1.1, 1.1, 2.2, Math.PI / 2, 0, 0), B(WHITE, 0, 2.25, 0, 1.2, 0.1, 1.2), B(0x1a5a9a, 0, 1.0, 0.56, 0.8, 1.8, 0.02)],
    spill: [8, [0x3a8ae8, WHITE], 0.12, 3], award: aw('portaloo', 250, 'Portaloo down!!', 'Portaloos tipped', true),
  },
  picnicTable: {
    name: 'Picnic table', mass: 45, body: ['box', 0.9, 0.4, 0.75], snd: 'wood',
    parts: [B(WOOD, 0, 0.75, 0, 1.8, 0.06, 0.8), B(WOOD, 0, 0.45, 0.65, 1.8, 0.05, 0.28), B(WOOD, 0, 0.45, -0.65, 1.8, 0.05, 0.28), B(DARK, 0.7, 0.38, 0, 0.08, 0.76, 1.5), B(DARK, -0.7, 0.38, 0, 0.08, 0.76, 1.5)],
    spill: [5, [WHITE, RED, YELLOW], 0.1, 3], award: aw('picnicTable', 110, 'Picnic is over', 'Picnics ruined'),
  },
  chillyBin: {
    name: 'Chilly bin', mass: 8, body: ['box', 0.3, 0.2, 0.2], snd: 'plastic', pop: 6,
    parts: [X('rbar', 0x2a62c8, 0, 0.18, 0, 0.6, 0.4, 0.32, Math.PI / 2, 0, 0), B(WHITE, 0, 0.37, 0, 0.62, 0.07, 0.42)],
    spill: [9, [0xc8a020, STEEL, 0x3a8a3a], 0.09, 4], award: aw('chillyBin', 90, 'Not the chilly bin!', 'Chilly bins spilt'),
  },
  gasBottle: {
    name: 'Gas bottle', mass: 12, body: ['cyl', 0.17, 0.55], rocket: 1.5, boom: { J: Infinity, r: 5, vy: 0 }, snd: 'whoosh',
    parts: [C(0xd8d8d0, 0, 0.24, 0, 0.16, 0.44), S(0xd8d8d0, 0, 0.46, 0, 0.16, 0.6), T(STEEL, 0, 0.56, 0, 0.09, 0.1)],
    award: aw('gasBottle', 300, 'Gas bottle rocket!', 'Gas bottles launched', true),
  },
  campfire: {
    name: 'Campfire', fire: [0.7, 1.0, 0], flamR: 0.7,
    parts: [O(STONE, 0.55, 0.1, 0, 0.16), O(STONE, -0.55, 0.1, 0, 0.16), O(STONE, 0, 0.1, 0.55, 0.16), O(STONE, 0, 0.1, -0.55, 0.16), O(STONE, 0.4, 0.1, 0.4, 0.15), O(STONE, -0.4, 0.1, -0.4, 0.15), O(STONE, 0.4, 0.1, -0.4, 0.15), O(STONE, -0.4, 0.1, 0.4, 0.15),
      B(DARK, 0, 0.14, 0, 0.7, 0.1, 0.1, 0, 0.6, 0.3), B(DARK, 0, 0.14, 0, 0.1, 0.1, 0.7, 0.3, 0.3), K(ORANGE, 0, 0.3, 0, 0.18, 0.4)],
  },
  campChair: {
    name: 'Camp chair', mass: 3, body: ['box', 0.28, 0.42, 0.28], snd: 'flap', tints: BRIGHT, pop: 6, double: true,
    parts: [B(WHITE, 0, 0.4, 0, 0.5, 0.03, 0.45), B(WHITE, 0, 0.65, -0.24, 0.5, 0.5, 0.03, 0.15), B(0x4a4a4a, 0.24, 0.2, 0, 0.03, 0.4, 0.44), B(0x4a4a4a, -0.24, 0.2, 0, 0.03, 0.4, 0.44)],
    award: aw('campChair', 50, 'Chair!', 'Chairs sent flying'),
  },
  kayak: {
    name: 'Kayak', mass: 20, body: ['box', 0.32, 0.18, 1.6], snd: 'plastic', tints: BRIGHT, mu: 0.25, fly: 2.5,
    parts: [O(WHITE, 0, 0.18, 0, 0.3, 0.6, 5.4), D(BLACK, 0, 0.365, 0, 0.2, 2)],
    award: aw('kayak', 100, 'Launched a kayak', 'Kayaks launched'),
  },
  gazebo: {
    name: 'Gazebo', body: ['box', 1.4, 1.25, 1.4], soft: true, squash: 'dust', flam: 5, snd: 'flap', tints: [WHITE, 0x3a7ae8, 0xe84a3a, 0x3aa85a], flat: 0.92, double: true,
    parts: [P(WHITE, 0, 2.25, 0, 3.0, 0.7, 3.0), C(STEEL, 1.35, 0.95, 1.35, 0.03, 1.9), C(STEEL, -1.35, 0.95, 1.35, 0.03, 1.9), C(STEEL, 1.35, 0.95, -1.35, 0.03, 1.9), C(STEEL, -1.35, 0.95, -1.35, 0.03, 1.9)],
    award: aw('gazebo', 180, 'Gazebo folded!', 'Gazebos folded', true),
  },
  fireworks: {
    name: 'Box of fireworks', body: ['box', 0.3, 0.2, 0.3], boom: { J: 0, r: 5, vy: 5, bits: [RED, YELLOW, BLUE, GREEN, PINK] }, fx: 'fireworks', snd: 'fireworks', mat: { stiffness: 2e4 },
    parts: [B(0x8a2a2a, 0, 0.2, 0, 0.6, 0.4, 0.6), K(YELLOW, 0.12, 0.55, 0.1, 0.06, 0.3), K(BLUE, -0.14, 0.52, -0.08, 0.06, 0.25), K(GREEN, 0.05, 0.5, -0.16, 0.05, 0.22)],
    award: aw('fireworks', 350, 'Fireworks!!', 'Fireworks set off', true),
  },
  longDrop: {
    // (hit it and the tyre goes down the hole and is fired back out through the roof)
    name: 'Long-drop dunny', body: ['box', 0.6, 1.15, 0.6], smash: { J: 60, bits: PLANKS, vy: 13 }, fx: 'splat', fxColor: 0x5a4020, snd: 'wood',
    parts: [B(0x9a8a6a, 0, 1.05, 0, 1.2, 2.1, 1.2), B(STEEL, 0, 2.2, 0, 1.4, 0.06, 1.5, 0.15), B(0x6a5a40, 0, 0.95, 0.61, 0.7, 1.7, 0.02), O(BLACK, 0, 1.5, 0.63, 0.08, 1.5, 0.1), C(STEEL, 0.45, 1.9, -0.66, 0.07, 3.2), K(STEEL, 0.45, 3.6, -0.66, 0.16, 0.2)],
    award: aw('longDrop', 300, 'Fired out of the long-drop!', 'Long-drop launches', true), cost: 900,
  },
  // ------------------------------------------------------------------ show day
  bouncyCastle: {
    name: 'Bouncy castle', body: ['box', 2.4, 0.7, 2.4], soft: true, bounce: 16, snd: 'boing',
    parts: [B(0xe84a3a, 0, 0.6, 0, 4.8, 1.2, 4.8), C(YELLOW, 2.1, 1.9, 2.1, 0.35, 1.6), C(YELLOW, -2.1, 1.9, 2.1, 0.35, 1.6), C(YELLOW, 2.1, 1.9, -2.1, 0.35, 1.6), C(YELLOW, -2.1, 1.9, -2.1, 0.35, 1.6),
      K(BLUE, 2.1, 3.0, 2.1, 0.4, 0.6), K(BLUE, -2.1, 3.0, 2.1, 0.4, 0.6), K(BLUE, 2.1, 3.0, -2.1, 0.4, 0.6), K(BLUE, -2.1, 3.0, -2.1, 0.4, 0.6), B(0x3a7ae8, 0, 1.6, -2.3, 4.0, 0.9, 0.3)],
    award: aw('bouncyCastle', 300, 'BOING! Bouncy castle!', 'Bouncy castle bounces'),
  },
  foodStall: {
    name: 'Sausage sizzle', body: ['box', 1.2, 1.1, 0.8], smash: { J: 800, bits: [18, [WHITE, RED, WOOD, 0x8a3a2a], 0.25, 4] }, snd: 'wood', double: true,
    parts: [B(WOOD, 0, 0.5, 0.5, 2.3, 1.0, 0.5), P(RED, 0, 2.35, 0, 2.6, 0.6, 1.8), C(STEEL, 1.1, 1.0, 0.7, 0.03, 2.0), C(STEEL, -1.1, 1.0, 0.7, 0.03, 2.0), C(STEEL, 1.1, 1.0, -0.7, 0.03, 2.0), C(STEEL, -1.1, 1.0, -0.7, 0.03, 2.0), B(WHITE, 0, 1.75, 0.82, 2.0, 0.35, 0.02)],
    award: aw('foodStall', 220, 'Sausage sizzle cancelled!', 'Sausage sizzles cancelled', true),
  },
  hayBale: {
    name: 'Hay bale', mass: 20, body: ['box', 0.45, 0.22, 0.25], flam: 8, snd: 'straw', soft: true,
    parts: [X('rtop', STRAW, 0, 0.22, 0, 0.5, 0.44, 0.9, 0, Math.PI / 2, 0), X('sleeve', 0xb89a50, 0, 0.22, 0, 0.52, 0.46, 0.3, 0, Math.PI / 2, 0)],
    spill: [5, [STRAW, 0xc8a850], 0.1, 2.5], award: aw('hayBale', 40, 'Hay everywhere', 'Hay bales scattered'),
  },
  dunkTank: {
    name: 'Dunk tank', body: ['cyl', 0.95, 1.7], smash: { J: 1300, bits: [14, [0x3a7ae8, GLASS, STEEL], 0.3, 4] }, fx: 'water', fxColor: WATER, douse: true, snd: 'splash',
    parts: [C(0x3a7ae8, 0, 0.75, 0, 0.95, 1.5), D(WATER, 0, 1.52, 0, 0.9), B(STEEL, 0, 2.0, -0.8, 1.6, 0.05, 0.05), D(RED, 1.3, 1.9, 0, 0.25)],
    award: aw('dunkTank', 260, 'Dunked!', 'Dunk tanks burst', true),
  },
  canStack: {
    name: 'Stack of tin cans', body: ['box', 0.3, 0.3, 0.12], smash: { J: 0, bits: [12, [STEEL, 0xc8ccd0, RED], 0.1, 4] }, snd: 'cans', lift: 0.8, mat: { stiffness: 2e4 },
    parts: [B(WOOD, 0, 0.4, 0, 0.9, 0.8, 0.5), C(STEEL, -0.2, 0.87, 0, 0.07, 0.14), C(STEEL, 0, 0.87, 0, 0.07, 0.14), C(STEEL, 0.2, 0.87, 0, 0.07, 0.14), C(RED, -0.1, 1.01, 0, 0.07, 0.14), C(RED, 0.1, 1.01, 0, 0.07, 0.14), C(STEEL, 0, 1.15, 0, 0.07, 0.14)],
    award: aw('canStack', 100, 'Knocked all the cans! Pick a prize', 'Can stacks knocked'),
  },
  balloonArch: {
    name: 'Balloon arch', body: ['box', 2.4, 1.7, 0.3], smash: { J: 0, bits: [0, [RED], 0.1, 1] }, fx: 'pop', snd: 'pop', mat: { stiffness: 5e3 },
    parts: [S(RED, -2.3, 0.4, 0, 0.32), S(YELLOW, -2.25, 1.0, 0, 0.32), S(BLUE, -2.0, 1.6, 0, 0.32), S(GREEN, -1.6, 2.15, 0, 0.32), S(PINK, -1.0, 2.6, 0, 0.32), S(ORANGE, -0.35, 2.85, 0, 0.32),
      S(RED, 0.35, 2.85, 0, 0.32), S(YELLOW, 1.0, 2.6, 0, 0.32), S(BLUE, 1.6, 2.15, 0, 0.32), S(GREEN, 2.0, 1.6, 0, 0.32), S(PINK, 2.25, 1.0, 0, 0.32), S(ORANGE, 2.3, 0.4, 0, 0.32)],
    award: aw('balloonArch', 120, 'Popped the balloon arch', 'Balloon arches popped'),
  },
  giantPumpkin: {
    name: 'Prize pumpkin', body: ['sphere', 0.75], smash: { J: 220, bits: [20, [ORANGE, 0xf2a03a, 0xe8c070], 0.3, 4] }, fx: 'splat', fxColor: ORANGE, snd: 'splat',
    parts: [S(ORANGE, 0, 0.6, 0, 0.8, 0.75), C(GREEN, 0, 1.25, 0, 0.06, 0.2), B(0x2a5ac8, 0.5, 0.9, 0.5, 0.25, 0.3, 0.02)],
    award: aw('giantPumpkin', 200, 'The prize pumpkin!!', 'Prize pumpkins pulped', true),
  },
  flag: {
    name: 'Flag', body: ['cyl', 0.05, 3.2], bend: 1, snd: 'swish', tints: [0xe8c21a, 0xe84a3a, 0xffffff, 0x3a7ae8], double: true,
    parts: [C(0xd8d8d8, 0, 1.6, 0, 0.03, 3.2), B(WHITE, 0.4, 2.85, 0, 0.8, 0.5, 0.02)],
    award: aw('flag', 30, 'Flattened a flag', 'Flags flattened'),
  },
  vintageTractor: {
    name: 'Vintage tractor', body: ['box', 0.9, 0.9, 1.6], snd: 'clang', kind: 'tractor', lift: 0.05,
    parts: [X('rbox', 0x4a7ab8, 0, 1.0, -0.5, 0.7, 0.6, 1.6), X('rbox', 0x3a3a3a, 0, 0.75, 0.6, 0.6, 0.5, 0.9), W(BLACK, 0, 0.75, 0.75, 0.75, 1.75), W(BLACK, 0, 0.4, -1.1, 0.4, 1.3), C(0x2a2a2a, 0.2, 1.7, -0.9, 0.04, 0.8), B(0x3a3a3a, 0, 1.45, 0.75, 0.5, 0.08, 0.5)],
    awards: { clang: aw('vintageTractor', 150, 'Clanged the vintage tractor', 'Vintage tractors clanged') },
  },
  barrier: {
    name: 'Crowd barrier', mass: 15, body: ['box', 1.1, 0.55, 0.14], snd: 'clang',
    parts: [B(STEEL, 0, 1.05, 0, 2.2, 0.05, 0.05), B(STEEL, 0, 0.25, 0, 2.2, 0.05, 0.05), B(STEEL, -0.8, 0.65, 0, 0.03, 0.8, 0.03), B(STEEL, -0.4, 0.65, 0, 0.03, 0.8, 0.03), B(STEEL, 0, 0.65, 0, 0.03, 0.8, 0.03), B(STEEL, 0.4, 0.65, 0, 0.03, 0.8, 0.03), B(STEEL, 0.8, 0.65, 0, 0.03, 0.8, 0.03), B(STEEL, 1.05, 0.1, 0, 0.05, 0.2, 0.5), B(STEEL, -1.05, 0.1, 0, 0.05, 0.2, 0.5)],
    award: aw('barrier', 70, 'Crowd control: failed', 'Barriers flattened'),
  },
  iceCreamVan: {
    name: 'Ice-cream van', body: ['box', 1.0, 1.15, 2.3], smash: { J: 7000, bits: [24, [WHITE, PINK, 0xf2e0b0, STEEL], 0.4, 4] }, snd: 'jingle', lift: 0.3,
    parts: [X('archBox', WHITE, 0, 1.25, 0.3, 2.0, 1.9, 3.6), X('rbar', PINK, 0, 0.75, 0, 2.04, 0.3, 4.4), X('vanBody', WHITE, 0, 0.95, -1.9, 2.0, 1.1, 0.9, 0, Math.PI, 0), B(0x3a4a5a, 0, 1.55, -1.52, 1.8, 0.6, 0.05), W(BLACK, 0, 0.33, 1.3, 0.33, 2.1), W(BLACK, 0, 0.33, -1.4, 0.33, 2.1), K(0xf2d090, 0, 2.5, 0.3, 0.25, 0.6, 3.14), S(PINK, 0, 2.85, 0.3, 0.28)],
    award: aw('iceCreamVan', 500, 'Mr Whippy is no more', 'Ice-cream vans destroyed', true), awards: { clang: aw('vanJingle', 120, 'Rocked the ice-cream van', 'Ice-cream vans rocked') },
  },
  teddy: {
    name: 'Giant teddy', mass: 6, body: ['sphere', 0.55], soft: true, snd: 'squeak', pop: 7, grav: 0.8,
    parts: [S(0xc89a5a, 0, 0.5, 0, 0.5, 1.1), S(0xc89a5a, 0, 1.2, 0, 0.35), S(0xc89a5a, 0.28, 1.5, 0, 0.12), S(0xc89a5a, -0.28, 1.5, 0, 0.12), S(0xe8d0a0, 0, 1.12, 0.3, 0.14), S(0xc89a5a, 0.5, 0.75, 0.15, 0.16, 1, 1), S(0xc89a5a, -0.5, 0.75, 0.15, 0.16)],
    award: aw('teddy', 150, 'Won the giant teddy!', 'Giant teddies won'),
  },
  skittle: {
    name: 'Giant skittle', mass: 3, body: ['cyl', 0.16, 0.9], snd: 'skittle', pop: 5, roll: true,
    parts: [C(WHITE, 0, 0.3, 0, 0.16, 0.6), K(WHITE, 0, 0.78, 0, 0.14, 0.44), T(RED, 0, 0.62, 0, 0.125, 0.07)],
    award: aw('skittle', 50, 'Skittled!', 'Skittles skittled'),
  },
  // ------------------------------------------------------------------ the beach
  beachUmbrella: {
    name: 'Beach umbrella', mass: 4, body: ['cyl', 0.8, 2.0], soft: true, snd: 'flap', tints: BRIGHT, drag: 0.9, grav: 0.6, pop: 8, double: true,
    parts: [C(0xd8d8d8, 0, 1.0, 0, 0.025, 2.0), H(WHITE, 0, 1.95, 0, 1.2, 0.4)],
    award: aw('beachUmbrella', 80, 'Umbrella away!', 'Umbrellas blown away'),
  },
  sandcastle: {
    name: 'Sandcastle', body: ['sphere', 0.55], soft: true, squash: 'dust', dust: SAND, flat: 0.85, snd: 'crunch',
    parts: [B(SAND, 0, 0.2, 0, 0.9, 0.4, 0.9), ...[[0.4, 0.4], [-0.4, 0.4], [0.4, -0.4], [-0.4, -0.4]].map(([x, z]) => ['cyl5', SAND, x, 0.35, z, 0.28, 0.7, 0.28]), K(SAND, 0, 0.6, 0, 0.2, 0.4), B(RED, 0.05, 0.9, 0, 0.12, 0.08, 0.01)],
    award: aw('sandcastle', 70, 'Flattened a sandcastle. Monster.', 'Sandcastles flattened'),
  },
  surfboard: {
    name: 'Surfboard', mass: 7, body: ['box', 0.28, 1.0, 0.1], snd: 'plastic', tints: BRIGHT, pop: 7,
    parts: [O(WHITE, 0, 1.0, 0, 0.28, 3.6, 0.2), B(BLACK, 0, 0.3, -0.08, 0.02, 0.2, 0.12)],
    award: aw('surfboard', 90, 'Wipeout!', 'Surfboards wiped out'),
  },
  lifeguardTower: {
    name: 'Lifeguard tower', body: ['box', 0.9, 1.7, 0.9], smash: { J: 1600, bits: [20, [WHITE, RED, WOOD, YELLOW], 0.3, 4] }, snd: 'wood',
    parts: [C(WOOD, 0.75, 0.9, 0.75, 0.06, 1.8), C(WOOD, -0.75, 0.9, 0.75, 0.06, 1.8), C(WOOD, 0.75, 0.9, -0.75, 0.06, 1.8), C(WOOD, -0.75, 0.9, -0.75, 0.06, 1.8), B(WHITE, 0, 1.85, 0, 1.8, 0.1, 1.8), B(RED, 0, 2.5, -0.3, 1.6, 1.2, 1.1), B(YELLOW, 0, 3.15, -0.2, 1.9, 0.08, 1.6, 0.1), B(WOOD, 0, 0.9, 1.2, 0.5, 0.04, 2.0, 1.1)],
    award: aw('lifeguardTower', 300, 'Lifeguard tower: wiped out', 'Lifeguard towers wrecked', true), awards: { clang: aw('towerKnock', 40, 'Knocked the lifeguard tower', 'Tower knocks') },
  },
  bonfire: {
    name: 'Driftwood bonfire', fire: [1.4, 2.4, 0], flamR: 1.4,
    parts: [B(0xa89a88, 0.4, 0.8, 0, 0.14, 1.9, 0.14, 0, 0, 0.5), B(0x9a8c78, -0.4, 0.8, 0, 0.14, 1.9, 0.14, 0, 0, -0.5), B(0xa89a88, 0, 0.8, 0.4, 0.14, 1.9, 0.14, -0.5), B(0x8a7c68, 0, 0.8, -0.4, 0.14, 1.9, 0.14, 0.5),
      B(0x9a8c78, 0.3, 0.75, 0.3, 0.12, 1.8, 0.12, -0.4, 0, 0.4), B(0xa89a88, -0.3, 0.75, -0.3, 0.12, 1.8, 0.12, 0.4, 0, -0.4), K(ORANGE, 0, 0.6, 0, 0.45, 1.2), D(0x3a3430, 0, 0.03, 0, 1.5)],
  },
  beachBall: {
    name: 'Beach ball', mass: 0.5, body: ['sphere', 0.36], snd: 'bop', grav: 0.45, drag: 0.5, rest: 0.75, pop: 9, roll: true, tints: BRIGHT, mat: { stiffness: 6e3, damping: 60 },
    parts: [S(WHITE, 0, 0.36, 0, 0.36)],
    award: aw('beachBall', 60, 'Beach ball!', 'Beach balls booted'),
  },
  dinghy: {
    name: 'Dinghy', mass: 60, body: ['box', 0.7, 0.3, 1.5], snd: 'wood', mu: 0.3, fly: 2.2,
    parts: [X('boatHull', 0xe8e0d0, 0, 0.3, -0.05, 1.3, 0.5, 2.9, 0, Math.PI, 0), X('boatHull', 0x3a6a9a, 0, 0.56, -0.05, 1.36, 0.06, 2.95, 0, Math.PI, 0), B(WOOD, 0, 0.45, 0.3, 1.2, 0.05, 0.3)],
    award: aw('dinghy', 140, 'Launched the dinghy', 'Dinghies launched'),
  },
  // ------------------------------------------------------------------ the wreckers
  carWreck: {
    name: 'Car wreck', mass: 750, mu: 0.9, fly: 7, body: ['box', 0.9, 0.62, 2.1], snd: 'crunch', kind: 'wreck', tints: [0x9a4a3a, 0x5a7a9a, 0xb8b8a8, 0x6a8a5a, 0x8a6a2a],
    // (Clean-Slate M3: a bevelled body and glasshouse, not boxes; dark empty windows, one door hanging open, a
    // slight list, rust on the bonnet)
    parts: [['carBody', WHITE, 0, 0.55, 0, 1.75, 0.62, 4.2, 0, 0, 0.03], ['carCabin', WHITE, 0, 1.1, -0.15, 1.56, 0.5, 2.2, 0, 0, 0.03],
      ['carCabin', 0x1c2228, 0, 1.1, -0.15, 1.5, 0.42, 2.1, 0, 0, 0.03], B(0x7a4a2a, 0, 0.87, 1.4, 1.2, 0.02, 0.9, 0.05, 0, 0.03),
      B(WHITE, 0.95, 0.62, -0.1, 0.05, 0.5, 0.95, 0, 0.5, 0), B(BLACK, 0, 0.33, 2.08, 1.8, 0.16, 0.12), B(BLACK, 0, 0.33, -2.08, 1.8, 0.16, 0.12),
      W(BLACK, 0, 0.3, 1.3, 0.3, 1.85), W(BLACK, 0, 0.3, -1.3, 0.3, 1.85)],
    award: aw('carWreck', 120, 'Shunted a wreck', 'Wrecks shunted'),
  },
  oldTyre: {
    name: 'Old tyre', mass: 9, body: ['cyl', 0.34, 0.22], snd: 'rubber', roll: true, pop: 6, mat: { restitution: 0.6 },
    parts: [T(RUBBER, 0, 0.11, 0, 0.34, 0.22), D(RUBBER, 0, 0.22, 0, 0.34), D(0x3a3a3a, 0, 0.225, 0, 0.19)],
    award: aw('oldTyre', 70, 'Tyre on tyre', 'Old tyres scattered'),
  },
  oilDrum: {
    name: 'Oil drum', mass: 18, body: ['cyl', 0.29, 0.88], snd: 'drum', roll: true, tints: [0x3a6a9a, 0x5a8a4a, 0x8a8a8a, 0xb8922a],
    parts: [C(WHITE, 0, 0.44, 0, 0.29, 0.88), T(0xd8d8d8, 0, 0.3, 0, 0.3, 0.03), T(0xd8d8d8, 0, 0.6, 0, 0.3, 0.03)],
    award: aw('oilDrum', 80, 'Bonged an oil drum', 'Oil drums bonged'),
  },
  redDrum: {
    name: 'Fuel drum', body: ['cyl', 0.29, 0.88], boom: { J: 0, r: 7, vy: 9 }, snd: 'boom', mat: { stiffness: 2e4 },
    parts: [C(RED, 0, 0.44, 0, 0.29, 0.88), T(YELLOW, 0, 0.5, 0, 0.3, 0.2), T(BLACK, 0, 0.5, 0, 0.302, 0.05)],
    award: aw('redDrum', 400, 'KABOOM!', 'Fuel drums blown up', true),
  },
  container: {
    name: 'Shipping container', body: ['box', 1.22, 1.3, 3.05], snd: 'bong', tints: [0xa8442a, 0x2a5a8a, 0x3a7a4a, 0xb8962a],
    parts: [X('rboxs', WHITE, 0, 1.3, 0, 2.44, 2.6, 6.1), B(0xcccccc, 0, 1.3, 3.06, 2.2, 2.4, 0.02), B(0x888888, 0, 1.3, 3.08, 0.05, 2.3, 0.02)],
    awards: { clang: aw('container', 100, 'BONG! Shipping container', 'Containers bonged') },
  },
  fridge: {
    name: 'Old fridge', mass: 60, body: ['box', 0.35, 0.85, 0.33], snd: 'clang',
    parts: [X('rbar', 0xe8e8e0, 0, 0.85, 0, 0.7, 0.66, 1.7, Math.PI / 2, 0, 0), B(0xc8c8c0, 0.2, 1.2, 0.34, 0.04, 0.5, 0.03), B(0x9a9a92, 0, 1.12, 0.335, 0.46, 0.02, 0.01)],
    award: aw('fridge', 130, 'Fridge down', 'Fridges toppled'),
  },
  trolley: {
    name: 'Shopping trolley', mass: 18, body: ['box', 0.3, 0.5, 0.5], snd: 'rattle', mu: 0.12, fly: 3, double: true,
    parts: [T(STEEL, 0, 0.65, 0, 0.42, 0.5, 0, Math.PI / 4), B(STEEL, 0, 0.4, 0, 0.55, 0.03, 0.9), B(RED, 0, 0.98, 0.5, 0.6, 0.04, 0.04), W(BLACK, 0, 0.06, 0.4, 0.06, 0.55), W(BLACK, 0, 0.06, -0.4, 0.06, 0.55)],
    award: aw('trolley', 120, 'Trolley dash!', 'Trolleys dashed'),
  },
  palletStack: {
    name: 'Stack of pallets', body: ['box', 0.6, 0.5, 0.5], smash: { J: 220, bits: PLANKS }, flam: 8, snd: 'wood',
    parts: [B(WOOD, 0, 0.08, 0, 1.2, 0.14, 1.0), B(0xa8845a, 0, 0.28, 0, 1.2, 0.14, 1.0), B(WOOD, 0, 0.48, 0, 1.2, 0.14, 1.0), B(0xa8845a, 0, 0.68, 0, 1.2, 0.14, 1.0), B(WOOD, 0, 0.88, 0, 1.2, 0.14, 1.0)],
    award: aw('palletStack', 110, 'Pallets: splintered', 'Pallet stacks splintered', true),
  },
  roadCone: {
    name: 'Road cone', mass: 2, body: ['cyl', 0.18, 0.62], snd: 'bop', pop: 8, roll: true,
    parts: [K(ORANGE, 0, 0.34, 0, 0.15, 0.6), B(ORANGE, 0, 0.02, 0, 0.4, 0.04, 0.4), T(WHITE, 0, 0.36, 0, 0.085, 0.1)],
    award: aw('roadCone', 40, 'Cone!', 'Road cones punted'),
  },
  roadSign: {
    name: 'Road sign', body: ['cyl', 0.06, 2.3], bend: 0.8, snd: 'ting', double: true,
    parts: [C(STEEL, 0, 1.1, 0, 0.035, 2.2), B(YELLOW, 0, 2.15, 0.04, 0.62, 0.62, 0.02, 0, 0, Math.PI / 4), B(BLACK, 0, 2.15, 0.055, 0.2, 0.3, 0.01)],
    award: aw('roadSign', 60, 'Flattened a road sign', 'Road signs flattened'),
  },
  burningDrum: {
    name: 'Burning drum', mass: 16, body: ['cyl', 0.29, 0.88], fire: [0.45, 1.1, 0.7], snd: 'drum', roll: true,
    parts: [T(0x3a322e, 0, 0.44, 0, 0.29, 0.88), D(0x1a1614, 0, 0.6, 0, 0.27), K(ORANGE, 0, 1.0, 0, 0.2, 0.5)],
    award: aw('burningDrum', 100, 'Kicked over the fire drum', 'Fire drums kicked over'),
  },
  tv: {
    name: 'Old telly', body: ['box', 0.35, 0.3, 0.3], smash: { J: 0, bits: [10, [BLACK, GLASS, 0x3a3a3a], 0.14, 3] }, fx: 'sparks', snd: 'glass', mat: { stiffness: 3e4 },
    parts: [X('rbar', 0x3a3a3a, 0, 0.3, 0, 0.7, 0.6, 0.6, Math.PI / 2, 0, 0), B(0x7a9aa8, 0, 0.32, 0.305, 0.52, 0.42, 0.01), B(STEEL, 0.12, 0.75, 0, 0.02, 0.4, 0.02, 0, 0, 0.4), B(STEEL, -0.12, 0.75, 0, 0.02, 0.4, 0.02, 0, 0, -0.4)],   // (rabbit ears: a rod 2 cm thick needs no round section)
    award: aw('tv', 110, 'Smashed a telly', 'Tellies smashed', true),
  },
  toilet: {
    name: 'Toilet', body: ['box', 0.22, 0.4, 0.34], smash: { J: 40, bits: [12, [WHITE, 0xe8e8e8], 0.15, 4] }, snd: 'china',
    parts: [C(WHITE, 0, 0.2, 0.06, 0.2, 0.4), B(WHITE, 0, 0.6, -0.22, 0.42, 0.45, 0.18), T(0xe0e0e0, 0, 0.43, 0.08, 0.22, 0.06)],
    award: aw('toilet', 150, 'Toilet obliterated', 'Toilets obliterated', true),
  },
  bathtub: {
    name: 'Bathtub', mass: 70, body: ['box', 0.38, 0.3, 0.85], snd: 'bong', mu: 0.3,
    parts: [X('trough', WHITE, 0, 0.32, 0, 0.75, 0.5, 1.7), B(0x7ab0c8, 0, 0.42, 0, 0.54, 0.03, 1.34), X('cyl5', STEEL, 0.3, 0.05, 0.7, 0.08, 0.1, 0.08), X('cyl5', STEEL, -0.3, 0.05, 0.7, 0.08, 0.1, 0.08), X('cyl5', STEEL, 0.3, 0.05, -0.7, 0.08, 0.1, 0.08), X('cyl5', STEEL, -0.3, 0.05, -0.7, 0.08, 0.1, 0.08)],
    award: aw('bathtub', 100, 'Bath time is over', 'Bathtubs shunted'),
  },
  couch: {
    name: 'Couch', mass: 35, body: ['box', 0.95, 0.42, 0.45], soft: true, flam: 8, snd: 'thump', tints: [0x8a5a3a, 0x5a6a8a, 0x7a8a5a, 0x9a4a4a],
    parts: [X('rbar', WHITE, 0, 0.3, 0.05, 0.8, 0.4, 1.9, 0, Math.PI / 2, 0), B(WHITE, 0, 0.6, -0.35, 1.9, 0.6, 0.2), B(WHITE, 0.87, 0.5, 0.05, 0.18, 0.4, 0.8), B(WHITE, -0.87, 0.5, 0.05, 0.18, 0.4, 0.8)],
    award: aw('couch', 120, 'Couch surfing', 'Couches surfed'),
  },
  mattress: {
    name: 'Mattress', body: ['box', 0.75, 0.16, 1.0], soft: true, bounce: 9, flam: 7, snd: 'boing', burnDown: true,
    parts: [X('rbar', 0xe8e0d0, 0, 0.16, 0, 1.5, 0.32, 2.0), B(0x9ab0c8, 0, 0.16, 0, 1.46, 0.06, 2.02)],
    award: aw('mattress', 150, 'Mattress bounce!', 'Mattress bounces'),
  },
  // ------------------------------------------------------------------ out on the farm
  firePit: {
    name: 'Fire pit', fire: [0.9, 1.2, 0], flamR: 0.9,
    parts: [T(0x4a4642, 0, 0.14, 0, 0.9, 0.28), D(0x1a1614, 0, 0.1, 0, 0.85), B(DARK, 0, 0.22, 0, 1.0, 0.12, 0.12, 0, 0.5, 0.25), B(DARK, 0, 0.22, 0, 0.12, 0.12, 1.0, 0.25, 0.2), K(ORANGE, 0, 0.45, 0, 0.3, 0.6)],
  },
  mudWallow: {
    name: 'Mud wallow', zone: { r: 3.2, h: 0.6, slow: 0.72, fx: 'mud', n: 22, color: MUD, again: true, cool: 1.2, wide: true }, snd: 'squelch',
    parts: [D(MUD, 0, 0.04, 0, 3.4, 0.8), D(0x4a3826, 0.3, 0.06, 0.2, 2.2, 0.8)],
    award: aw('mudWallow', 60, 'Mud bath!', 'Mud baths'),
  },
  cowPat: {
    name: 'Cow pat', zone: { r: 0.4, h: 0.4, fx: 'splat', n: 10, color: 0x5a4a20, once: true, wide: true }, snd: 'squelch',
    parts: [D(0x4a3c1c, 0, 0.03, 0, 0.36), D(0x5a4a24, 0.03, 0.06, 0.02, 0.22), D(0x4a3c1c, 0, 0.09, 0, 0.1)],
    award: aw('cowPat', 30, 'Cow pat. A fresh one', 'Cow pats found'),
  },
  speedCamera: {
    name: 'Speed camera', zone: { r: 12, h: 6, minSpeed: 50 / 3.6, camera: true, fx: 'flash', again: true, cool: 6, wide: true }, snd: 'camera',
    parts: [C(0x8a8a8a, 6.5, 1.5, 0, 0.07, 3.0), B(YELLOW, 6.5, 3.1, 0, 0.5, 0.6, 0.4), B(BLACK, 6.22, 3.15, 0, 0.06, 0.25, 0.25)],
    award: aw('speedCamera', 150, 'FLASH! Speed camera', 'Speed camera fines'),
  },
  blowhole: {
    name: 'Blowhole', zone: { r: 1.5, h: 1.0, vy: 15, douse: true, fx: 'geyser', n: 40, color: WHITE, again: true, cool: 2.5, wide: true }, snd: 'geyser',
    parts: [T(0x5a5650, 0, 0.12, 0, 1.4, 0.24), D(0x1c2a34, 0, 0.08, 0, 1.3), S(0x6a665e, 1.3, 0.15, 0.6, 0.3, 0.7), S(0x6a665e, -1.2, 0.12, -0.8, 0.26, 0.7)],
    award: aw('blowhole', 200, 'Blowhole!', 'Blowhole launches'),
  },
  toadstool: {
    name: 'Giant toadstool', body: ['cyl', 0.9, 1.0], soft: true, bounce: 11, snd: 'boing',
    parts: [C(0xe8e0d0, 0, 0.4, 0, 0.25, 0.8), S(RED, 0, 0.85, 0, 0.95, 0.45), O(WHITE, 0.4, 1.12, 0.2, 0.14, 0.5), O(WHITE, -0.35, 1.1, -0.3, 0.16, 0.5), O(WHITE, 0, 1.24, -0.05, 0.12, 0.5), O(WHITE, -0.2, 1.08, 0.5, 0.12, 0.5)],
    award: aw('toadstool', 150, 'Bounced off a toadstool', 'Toadstool bounces'),
  },
  rugbyPosts: {
    name: 'Rugby posts', zone: { r: 2.7, hmin: 3.0, h: 13, again: true, cool: 4, fx: 'pop', n: 18, wide: true }, snd: 'whistle',
    parts: [C(WHITE, -2.8, 5.5, 0, 0.09, 11), C(WHITE, 2.8, 5.5, 0, 0.09, 11), C(WHITE, 0, 3.0, 0, 0.07, 5.6, 0, 0, Math.PI / 2), C(0x2a62c8, -2.8, 0.9, 0, 0.22, 1.8), C(0x2a62c8, 2.8, 0.9, 0, 0.22, 1.8)],
    award: aw('rugbyPosts', 300, 'Converted! Through the posts', 'Conversions'),
  },
  slipSlide: {
    name: "Slip 'n' slide", zone: { r: 2.0, h: 0.5, slow: 1.22, douse: true, fx: 'water', n: 14, color: WATER, again: true, cool: 1.0, wide: true }, snd: 'splash',
    parts: [B(YELLOW, 0, 0.03, 0, 1.6, 0.03, 9.0), B(0x7ac8e8, 0, 0.05, 0, 1.1, 0.02, 8.6)],
    award: aw('slipSlide', 100, "Slip 'n' slide!", "Slip 'n' slides"),
  },
  sheepDip: {
    name: 'Sheep dip', zone: { r: 1.5, h: 0.5, douse: true, slow: 0.85, fx: 'water', n: 24, color: 0x8ab04a, again: true, cool: 2, wide: true }, snd: 'splash',
    parts: [B(0x8a8a82, 0, 0.12, 0, 1.5, 0.24, 3.6), B(0x7a9a3a, 0, 0.2, 0, 1.2, 0.1, 3.3)],
    award: aw('sheepDip', 120, 'Sheep dip! Tick-free tyre', 'Sheep dips'),
  },
  paintTin: {
    name: 'Tin of paint', body: ['cyl', 0.16, 0.34], smash: { J: 0, bits: [3, [STEEL], 0.12, 3] }, fx: 'paint', snd: 'splat', tints: BRIGHT, mat: { stiffness: 2e4 },
    parts: [C(0xd0d0d0, 0, 0.16, 0, 0.16, 0.32), D(WHITE, 0, 0.33, 0, 0.15)],
    award: aw('paintTin', 70, 'Paint job!', 'Paint tins splattered'),
  },
  // ------------------------------------------------------------------ the hāngī, the big things, the tanker
  hangi: {
    name: 'Hāngī pit', zone: { r: 1.3, h: 0.7, vy: 14, fx: 'steam', n: 46, again: true, cool: 3, wide: true, bits: [10, [0x6a8a3a, 0xc87a3a, 0xd8c8a0, 0x8a5a3a], 0.16] }, snd: 'geyser',
    parts: [S(0x5a4530, 0, 0.1, 0, 1.35, 0.26), S(0x6a5238, 0.2, 0.26, 0.1, 0.85, 0.3), B(0xb8a888, 0, 0.44, 0, 1.3, 0.04, 1.1, 0, 0.3), O(STONE, 1.25, 0.1, 0.4, 0.2), O(STONE, -1.15, 0.1, -0.5, 0.2), O(STONE, 0.2, 0.1, -1.3, 0.18), O(STONE, -0.4, 0.1, 1.25, 0.2),
      B(STEEL, 1.55, 0.55, -0.6, 0.05, 1.1, 0.05, 0, 0, 0.3), B(STEEL, 1.72, 0.08, -0.6, 0.24, 0.3, 0.03, 0, 0, 0.3)],
    award: aw('hangi', 220, "Hāngī's up! Steamed", 'Hāngī pits opened'), cost: 350,
  },
  bigBottle: {
    name: 'Giant fizzy bottle', body: ['cyl', 1.25, 7.6], topple: { J: 240 }, snd: 'bong',
    parts: [B(STONE, 0, 0.2, 0, 3.2, 0.4, 3.2), C(0x2f7a3a, 0, 2.7, 0, 1.2, 4.6), K(0x2f7a3a, 0, 5.7, 0, 1.2, 1.5), C(0x2f7a3a, 0, 6.6, 0, 0.42, 1.4), C(ORANGE, 0, 7.4, 0, 0.5, 0.3), T(WHITE, 0, 2.9, 0, 1.23, 2.0), T(ORANGE, 0, 3.0, 0, 1.25, 0.5)],
    award: aw('bigThing', 600, 'Toppled the giant fizzy bottle!!', 'Big Things toppled', true), cost: 85000,
  },
  bigCarrot: {
    name: 'Giant carrot', body: ['cyl', 1.0, 7.4], topple: { J: 200 }, snd: 'bong',
    parts: [B(STONE, 0, 0.2, 0, 2.6, 0.4, 2.6), K(ORANGE, 0, 3.5, 0, 0.95, 6.2, Math.PI), K(GREEN, 0.25, 7.0, 0, 0.3, 1.4, 0, 0, -0.3), K(GREEN, -0.25, 7.0, 0, 0.3, 1.4, 0, 0, 0.3), K(0x4ea03a, 0, 7.1, 0.2, 0.3, 1.5, 0.3)],
    award: aw('bigThing', 600, 'Toppled the giant carrot!!', 'Big Things toppled', true), cost: 60000,
  },
  bigGumboot: {
    name: 'Giant gumboot', body: ['cyl', 1.3, 5.6], topple: { J: 240 }, snd: 'bong',
    parts: [B(STONE, 0, 0.2, 0, 3.4, 0.4, 4.6), C(0x1c1c1c, 0, 3.2, -0.6, 1.05, 4.8), T(0xc8281e, 0, 5.5, -0.6, 1.08, 0.3), B(0x1c1c1c, 0, 1.0, 0.9, 2.1, 1.2, 2.6), S(0x1c1c1c, 0, 1.0, 2.1, 1.05, 0.58), B(0xd8c070, 0, 0.5, 0.5, 2.2, 0.2, 4.4)],
    award: aw('bigThing', 600, 'Toppled the giant gumboot!!', 'Big Things toppled', true), cost: 70000,
  },
  tankerCab: {
    name: 'Milk tanker', body: ['box', 1.25, 1.5, 1.5], jack: { J: 120, dir: -1, pz: -1.9, a: 0.45 }, snd: 'tin',
    parts: [X('vanBody', 0x2a62c8, 0, 1.75, 0.1, 2.5, 2.3, 2.6), B(GLASS, 0, 2.25, 1.22, 2.2, 0.9, 0.05, -0.44, 0, 0), B(0x1c1c1c, 0, 0.75, 1.5, 2.5, 0.4, 0.2), B(0x333338, 0, 0.85, -0.6, 2.2, 0.3, 3.0),
      W(RUBBER, 0, 0.5, 0.8, 0.5, 2.6), W(RUBBER, 0, 0.5, -1.1, 0.5, 2.6), C(STEEL, 1.15, 2.9, -1.0, 0.07, 1.6), C(STEEL, -1.15, 2.9, -1.0, 0.07, 1.6), B(WHITE, 0, 3.0, 0.6, 2.3, 0.25, 1.2)],
  },
  tankerTrailer: {
    name: 'Milk tanker', body: ['box', 1.25, 1.6, 4.6], jack: { J: 120, dir: 1, pz: 4.6, a: 0.95, main: true }, snd: 'tank',
    parts: [Wz(0xeeeeea, 0, 2.05, 0, 1.2, 9.0), S(0xeeeeea, 0, 2.05, 4.5, 1.2, 1, 0.3), S(0xeeeeea, 0, 2.05, -4.5, 1.2, 1, 0.3), B(0x333338, 0, 0.85, 0, 2.2, 0.25, 9.2), B(0x2a62c8, 0, 2.05, 0, 2.46, 0.5, 6.4),
      W(RUBBER, 0, 0.5, -3.7, 0.5, 2.6), W(RUBBER, 0, 0.5, -2.5, 0.5, 2.6), W(RUBBER, 0, 0.5, 3.2, 0.5, 2.6), B(STEEL, 0, 3.28, 0, 0.5, 0.08, 7.5), C(STEEL, 0, 3.35, 1.5, 0.3, 0.15)],
    awards: { jack: aw('tanker', 700, 'Jack-knifed the milk tanker!!', 'Milk tankers jack-knifed', true), clang: aw('tankerDong', 60, 'Donged the milk tanker', 'Milk tankers donged') }, cost: 310000,
  },
  // ------------------------------------------------------------------ the petrol station
  petrolPump: {
    name: 'Petrol pump', body: ['box', 0.42, 0.95, 0.32], boom: { J: 40, r: 9, vy: 11 }, snd: 'boom',
    parts: [B(STEEL, 0, 0.06, 0, 1.3, 0.12, 0.95), X('rbox', RED, 0, 0.9, 0, 0.8, 1.6, 0.56), B(WHITE, 0, 1.3, 0.29, 0.6, 0.45, 0.02), B(WHITE, 0, 1.3, -0.29, 0.6, 0.45, 0.02), B(BLACK, 0.45, 1.0, 0, 0.07, 0.55, 0.12), B(WHITE, 0, 1.82, 0, 0.9, 0.2, 0.62)],
    award: aw('petrolPump', 450, 'BOOM! Petrol pump', 'Petrol pumps blown up', true), cost: 45000,
  },
  servoCanopy: {
    name: 'Forecourt canopy', mass: 1600, body: ['box', 5.6, 0.28, 3.7], lift: 4.4, snd: 'tin', fly: 99, rest: 0.05,
    parts: [B(WHITE, 0, 4.68, 0, 11.2, 0.56, 7.4), B(RED, 0, 4.68, 0, 11.3, 0.22, 7.5), C(STEEL, 4.6, 2.2, 2.7, 0.13, 4.4), C(STEEL, -4.6, 2.2, 2.7, 0.13, 4.4), C(STEEL, 4.6, 2.2, -2.7, 0.13, 4.4), C(STEEL, -4.6, 2.2, -2.7, 0.13, 4.4)],
  },
  servoShop: {
    name: 'Servo shop', body: ['box', 3.2, 1.6, 2.4], smash: { J: 700, bits: [22, [GLASS, WHITE, RED, 0xd8c070], 0.22, 4] }, fx: 'glass', flam: 9, snd: 'glass',
    parts: [B(0xe8e4d8, 0, 1.5, 0, 6.4, 3.0, 4.8), B(RED, 0, 3.15, 0, 6.6, 0.4, 5.0), B(GLASS, 0, 1.5, 2.42, 4.6, 1.9, 0.04), B(0x2a62c8, 2.6, 1.0, 2.5, 0.9, 1.9, 0.5), B(WHITE, -2.7, 0.6, 2.7, 0.8, 1.2, 0.7), B(YELLOW, 0, 2.75, 2.45, 2.6, 0.4, 0.05)],
    award: aw('servoShop', 500, 'Through the servo shop! No pies left', 'Servo shops demolished', true), awards: { clang: aw('servoKnock', 40, 'Rattled the servo shop', 'Servo shops rattled') }, cost: 240000,
  },
  priceSign: {
    name: 'Fuel price sign', body: ['cyl', 0.3, 6.4], topple: { J: 110 }, snd: 'tin',
    parts: [C(STEEL, 0, 3.2, 0, 0.14, 6.4), B(RED, 0, 5.5, 0, 2.3, 1.5, 0.28), B(WHITE, 0, 4.0, 0, 2.3, 1.3, 0.24), B(BLACK, -0.4, 4.2, 0.13, 1.0, 0.3, 0.02), B(BLACK, -0.4, 3.75, 0.13, 1.0, 0.3, 0.02), B(YELLOW, 0, 5.5, 0.15, 1.5, 0.7, 0.02)],
    award: aw('priceSign', 200, 'Prices are falling!', 'Price signs dropped', true), cost: 18000,
  },
  fuelTank: {
    // (under the forecourt: nothing to hit, it goes up a moment after the first pump does)
    name: 'Underground fuel tank', boom: { J: Infinity, r: 17, vy: 20, delay: 0.8, n: 40, bits: [0x3a3a3a, 0xc8281e, 0xf2f2ee, 0x9aa0a6, 0x222222] }, snd: 'boom',
    parts: [D(0x4a4a50, 1.2, 0.03, 0.8, 0.42), D(0x4a4a50, -0.8, 0.03, -0.6, 0.42), D(0xc8281e, 0.2, 0.03, -1.4, 0.3)],
    award: aw('servo', 1500, 'THE WHOLE SERVO WENT UP!!!', 'Petrol stations levelled', true), cost: 850000,
  },
  // ------------------------------------------------------------------ the wedding
  marquee: {
    name: 'Wedding marquee', body: ['box', 4, 1.7, 6], soft: true, squash: 'dust', flat: 0.93, flam: 9, snd: 'flap', dust: WHITE, double: true,
    parts: [P(WHITE, 0, 3.4, 0, 8.6, 1.9, 12.6), B(WHITE, 0, 2.45, 0, 8.6, 0.3, 12.6), B(PINK, 0, 2.3, 0, 8.64, 0.1, 12.64),
      C(0xd8d8d0, 4.1, 1.2, 6.1, 0.07, 2.4), C(0xd8d8d0, -4.1, 1.2, 6.1, 0.07, 2.4), C(0xd8d8d0, 4.1, 1.2, -6.1, 0.07, 2.4), C(0xd8d8d0, -4.1, 1.2, -6.1, 0.07, 2.4), C(0xd8d8d0, 4.1, 1.2, 0, 0.07, 2.4), C(0xd8d8d0, -4.1, 1.2, 0, 0.07, 2.4),
      B(WHITE, 0, 1.2, -6.1, 8.2, 2.4, 0.03)],
    award: aw('marquee', 500, 'Brought down the wedding marquee!', 'Marquees brought down', true), cost: 14000,
  },
  weddingCake: {
    name: 'Wedding cake', body: ['cyl', 0.5, 1.6], smash: { J: 0, bits: [16, [WHITE, PINK, 0xf8e8c8], 0.16, 3] }, fx: 'paint', fxColor: 0xfff4e0, snd: 'splat', mat: { stiffness: 2e4 },
    parts: [C(WHITE, 0, 0.4, 0, 0.62, 0.8), C(0xfff4e0, 0, 0.96, 0, 0.44, 0.32), C(0xfff4e0, 0, 1.25, 0, 0.32, 0.26), C(0xfff4e0, 0, 1.48, 0, 0.21, 0.2), T(PINK, 0, 0.84, 0, 0.45, 0.06), T(PINK, 0, 1.14, 0, 0.33, 0.06), S(PINK, 0, 1.64, 0, 0.08)],
    award: aw('weddingCake', 400, 'Cut the cake!', 'Wedding cakes cut', true), cost: 1200,
  },
  banquetTable: {
    name: 'Banquet table', mass: 35, body: ['box', 0.5, 0.42, 1.2], snd: 'china',
    parts: [B(WHITE, 0, 0.42, 0, 1.0, 0.84, 2.4), C(0x2f7a3a, 0.1, 0.99, 0.6, 0.04, 0.3), C(0x2f7a3a, -0.15, 0.99, -0.5, 0.04, 0.3), S(PINK, 0, 0.98, 0, 0.14), D(0xe8e8e0, 0.25, 0.86, 0.9, 0.12), D(0xe8e8e0, -0.25, 0.86, 0.9, 0.12), D(0xe8e8e0, 0.25, 0.86, -0.9, 0.12), D(0xe8e8e0, -0.25, 0.86, -0.9, 0.12), D(0xe8e8e0, 0.25, 0.86, 0.3, 0.12), D(0xe8e8e0, -0.25, 0.86, -0.3, 0.12)],
    spill: [10, [WHITE, GLASS, 0x2f7a3a, PINK], 0.1, 3], award: aw('banquetTable', 140, 'Dinner is served!', 'Banquet tables upended'), cost: 900,
  },
  weddingChair: {
    name: 'Wedding chair', mass: 3, body: ['box', 0.22, 0.45, 0.22], snd: 'wood', pop: 6,
    parts: [B(WHITE, 0, 0.45, 0, 0.42, 0.05, 0.42), B(WHITE, 0, 0.7, -0.2, 0.42, 0.5, 0.04), B(WHITE, 0.18, 0.22, 0.18, 0.04, 0.44, 0.04), B(WHITE, -0.18, 0.22, 0.18, 0.04, 0.44, 0.04), B(WHITE, 0.18, 0.22, -0.18, 0.04, 0.44, 0.04), B(WHITE, -0.18, 0.22, -0.18, 0.04, 0.44, 0.04), B(PINK, 0, 0.92, -0.22, 0.3, 0.1, 0.02)],
    award: aw('weddingChair', 30, 'Chair!', 'Wedding chairs scattered'), cost: 40,
  },
  cello: {
    name: 'Cello', mass: 5, body: ['cyl', 0.26, 1.3], snd: 'strings', pop: 7,
    parts: [S(0x8a4a1a, 0, 0.42, 0, 0.3, 1.15, 0.4), S(0x8a4a1a, 0, 0.82, 0, 0.23, 1.0, 0.4), B(0x2a1c12, 0, 1.1, 0.06, 0.06, 0.8, 0.04), S(0x2a1c12, 0, 1.52, 0.04, 0.06), C(STEEL, 0, 0.06, 0, 0.012, 0.14)],
    spill: [4, [0x8a4a1a, 0x2a1c12], 0.12, 3], award: aw('cello', 180, 'The string quartet has stopped playing', 'Cellos silenced', true), cost: 9000,
  },
  musicStand: {
    name: 'Music stand', mass: 1.5, body: ['cyl', 0.2, 1.2], snd: 'ting', pop: 6,
    parts: [C(0x222222, 0, 0.55, 0, 0.015, 1.1), B(0x222222, 0, 1.15, 0, 0.45, 0.32, 0.02, -0.3), B(WHITE, 0, 1.16, 0.015, 0.36, 0.26, 0.01, -0.3), B(0x222222, 0, 0.02, 0, 0.4, 0.02, 0.03), B(0x222222, 0, 0.02, 0, 0.03, 0.02, 0.4)],
    spill: [6, [WHITE], 0.16, 4], award: aw('musicStand', 40, 'Sheet music everywhere', 'Music stands flattened'), cost: 60,
  },
  // ------------------------------------------------------------------ the cricket
  cricketPitch: {
    name: 'Cricket pitch',
    parts: [B(0xc9b98a, 0, 0.025, 0, 3.0, 0.03, 22), B(WHITE, 0, 0.045, 8.84, 2.64, 0.012, 0.06), B(WHITE, 0, 0.045, -8.84, 2.64, 0.012, 0.06), B(WHITE, 0, 0.045, 10.06, 3.0, 0.012, 0.06), B(WHITE, 0, 0.045, -10.06, 3.0, 0.012, 0.06)],
  },
  stump: {
    name: 'Stump', body: ['cyl', 0.07, 0.74], smash: { J: 0, bits: [3, [0xe8d8a8], 0.12, 3] }, snd: 'skittle', mat: { stiffness: 2e4 },
    parts: [C(0xe8d8a8, 0, 0.36, 0, 0.024, 0.72), B(0xe8d8a8, 0, 0.735, 0, 0.13, 0.022, 0.022)],
    award: aw('stump', 60, 'Stump out of the ground!', 'Stumps knocked out'), setAward: aw('howzat', 500, 'HOWZAT!! All three stumps', 'Wickets taken (all three stumps)'), setSnd: 'cheer', cost: 35,
  },
  sightScreen: {
    name: 'Sight screen', mass: 70, body: ['box', 2.1, 1.6, 0.4], snd: 'wood',
    parts: [B(WHITE, 0, 1.85, 0, 4.2, 2.7, 0.08), B(WOOD, 0, 0.4, 0, 4.2, 0.1, 0.9), W(RUBBER, 1.6, 0.2, 0, 0.2, 0.9), W(RUBBER, -1.6, 0.2, 0, 0.2, 0.9), B(WOOD, 2.05, 1.7, 0, 0.08, 3.0, 0.08), B(WOOD, -2.05, 1.7, 0, 0.08, 3.0, 0.08)],
    award: aw('sightScreen', 120, 'Moved the sight screen', 'Sight screens moved'), cost: 2500,
  },
  scoreboard: {
    name: 'Scoreboard', body: ['cyl', 0.6, 3.6], topple: { J: 130 }, snd: 'wood',
    parts: [B(0x1c3a1c, 0, 2.5, 0, 3.2, 2.0, 0.16), B(WOOD, 1.3, 0.8, 0, 0.12, 1.6, 0.12), B(WOOD, -1.3, 0.8, 0, 0.12, 1.6, 0.12), B(WHITE, -0.9, 3.0, 0.09, 0.5, 0.5, 0.01), B(WHITE, 0.2, 3.0, 0.09, 0.5, 0.5, 0.01), B(WHITE, 0.9, 3.0, 0.09, 0.5, 0.5, 0.01), B(WHITE, -0.9, 2.1, 0.09, 0.5, 0.5, 0.01), B(WHITE, 0.9, 2.1, 0.09, 0.5, 0.5, 0.01)],
    award: aw('scoreboard', 220, 'All out! Scoreboard down', 'Scoreboards toppled', true), cost: 3200,
  },
  pitchRoller: {
    name: 'Pitch roller', mass: 260, body: ['box', 0.65, 0.45, 0.48], roll: true, snd: 'bong', mu: 0.12,
    parts: [W(0x8a8f96, 0, 0.45, 0, 0.45, 1.2), B(0x3e8a3a, 0, 0.5, 0.75, 1.3, 0.06, 0.06), B(0x3e8a3a, 0.62, 0.5, 0.36, 0.05, 0.05, 0.8), B(0x3e8a3a, -0.62, 0.5, 0.36, 0.05, 0.05, 0.8), B(0x3e8a3a, 0, 0.75, 1.3, 0.05, 0.05, 1.2, -0.4)],
    award: aw('pitchRoller', 160, 'Rolled the roller', 'Pitch rollers rolled'), cost: 1800,
  },
  // ------------------------------------------------------------------ the shearing gang
  fleece: {
    name: 'Fleece', mass: 2.5, body: ['cyl', 0.5, 0.32], soft: true, snd: 'flap', drag: 1.6, grav: 0.55, pop: 5, flam: 4,
    parts: [S(0xf2ecdc, 0, 0.15, 0, 0.56, 0.3, 0.8), S(0xe8e0cc, 0.2, 0.2, 0.12, 0.3, 0.55), S(0xf6f0e2, -0.22, 0.18, -0.15, 0.26, 0.55)],
    spill: [6, [0xf2ecdc, WHITE], 0.14, 3], award: aw('fleece', 40, 'Fleece-o!', 'Fleeces flung'), cost: 25,
  },
  woolBale: {
    name: 'Wool bale', mass: 180, body: ['box', 0.38, 0.6, 0.55], soft: true, snd: 'thump', flam: 8,
    parts: [X('rbar', 0xd8cfa8, 0, 0.6, 0, 0.76, 1.1, 1.2, Math.PI / 2, 0, 0), B(BLACK, 0, 0.75, 0.56, 0.42, 0.28, 0.01), B(0xc8be96, 0, 1.21, 0, 0.5, 0.02, 1.12)],
    award: aw('woolBale', 110, 'Shunted a wool bale', 'Wool bales shunted'), cost: 1100,
  },
  woolPress: {
    name: 'Wool press', body: ['box', 0.62, 1.15, 0.62], snd: 'tin',
    parts: [B(0x3a6ab0, 0, 1.15, 0, 1.24, 2.3, 1.24), B(STEEL, 0, 2.55, 0, 0.2, 0.5, 0.2), B(0xd8cfa8, 0, 0.6, 0.63, 0.9, 1.0, 0.04), B(YELLOW, 0.4, 1.8, 0.63, 0.2, 0.2, 0.02)],
    awards: { clang: aw('woolPress', 60, 'Rang the wool press', 'Wool presses rung') }, cost: 400,
  },
  shearingStand: {
    name: 'Shearing stand', body: ['box', 0.8, 0.5, 0.7], smash: { J: 110, bits: PLANKS }, snd: 'wood',
    parts: [B(WOOD, 0, 0.06, 0, 1.6, 0.12, 1.4), C(STEEL, 0.6, 1.15, -0.55, 0.04, 2.3), B(STEEL, 0.3, 2.25, -0.55, 0.7, 0.05, 0.05), B(BLACK, 0.02, 1.6, -0.55, 0.04, 1.3, 0.04), B(STEEL, 0.02, 0.92, -0.5, 0.06, 0.06, 0.2)],
    award: aw('shearingStand', 130, "Smoko! Shearing stand's had it", 'Shearing stands smashed', true), cost: 2600,
  },
  woolTable: {
    name: 'Wool table', mass: 30, body: ['box', 0.9, 0.5, 0.6], snd: 'wood',
    parts: [B(WOOD, 0, 0.86, 0, 1.8, 0.06, 1.2), B(WOOD, 0.8, 0.42, 0.5, 0.07, 0.84, 0.07), B(WOOD, -0.8, 0.42, 0.5, 0.07, 0.84, 0.07), B(WOOD, 0.8, 0.42, -0.5, 0.07, 0.84, 0.07), B(WOOD, -0.8, 0.42, -0.5, 0.07, 0.84, 0.07), S(0xf2ecdc, 0, 1.0, 0, 0.6, 0.28, 0.8)],
    spill: [10, [0xf2ecdc, WHITE], 0.16, 3], award: aw('woolTable', 100, 'Skirted the fleece', 'Wool tables tipped'), cost: 500,
  },
  // ------------------------------------------------------------------ the flying fox, the bull, the hot wires
  zipStart: {
    name: 'Flying fox', zone: { r: 2.4, h: 3.5, again: true, cool: 9, wide: true, minSpeed: 1.5 }, snd: 'swish',
    parts: [B(WOOD, 0, 0.12, 0, 3.6, 0.24, 3.6), B(DARK, 1.7, 0.6, 1.7, 0.1, 1.0, 0.1), B(DARK, -1.7, 0.6, 1.7, 0.1, 1.0, 0.1), B(YELLOW, 0, 1.4, 1.75, 1.4, 0.5, 0.04), B(DARK, 0.6, 0.7, 1.75, 0.07, 1.4, 0.07), B(DARK, -0.6, 0.7, 1.75, 0.07, 1.4, 0.07)],
    award: aw('zipline', 400, 'Wheee! Flying fox!', 'Flying fox rides'),
  },
  bullSign: {
    name: 'Beware of the bull sign', mass: 4, body: ['cyl', 0.22, 1.4], snd: 'tin', pop: 6,
    parts: [C(WOOD, 0, 0.65, 0, 0.04, 1.3), B(YELLOW, 0, 1.2, 0, 0.8, 0.5, 0.03), B(BLACK, 0, 1.24, 0.02, 0.34, 0.2, 0.01), B(BLACK, 0.2, 1.36, 0.02, 0.08, 0.1, 0.01), B(BLACK, -0.2, 1.36, 0.02, 0.08, 0.1, 0.01)],
    award: aw('bullSign', 50, 'Ignored the bull sign', 'Bull signs ignored'), cost: 30,
  },
  shockSign: {
    name: 'Electric fence sign', double: true,
    parts: [B(YELLOW, 0, 0.95, 0, 0.02, 0.2, 0.3), B(BLACK, 0.012, 0.97, 0, 0.005, 0.12, 0.05, 0.5), B(BLACK, -0.012, 0.97, 0, 0.005, 0.12, 0.05, 0.5)],
  },
};

// (Awhitu's catalogue; the other places' stuff is added after: see stuffAreas.js)
export const STUFF_IDS = Object.keys(STUFF);
for (const k of Object.keys(AREA_STUFF)) if (STUFF[k]) throw new Error('stuffAreas.js: ' + k + ' is already one of Awhitu\'s kinds');
Object.assign(STUFF, AREA_STUFF);
export const AREA_STUFF_IDS = Object.keys(AREA_STUFF);
