// The stuff of Kenepuru, the Marlborough Sounds (1.31: the station filled edge to edge): the same kind of entries as
// stuffData.js (read that file's header for the parts helpers and stuff.js for what each field does). stuffAreas.js
// merges these into AREA_STUFF. Each is a thing really there on a Sounds sheep station, its forestry block and its bay:
//   the station ....... baleage in its plastic (a bounce), the overhead diesel tank (bang), the topdressing loader's
//                       fertiliser bin and its heap of super (a ramp), fun letterboxes along the road
//   the forestry ...... skid tracks across the slash (speed), the burn-off heap and the chainsaw fuel (bang), the
//                       hauler's tower
//   the bush .......... fallen logs over the floor and the gully streams (speed), DOC trap boxes and track signs
//   the bay ........... kelp heaped on the shingle (speed), outboard tanks and campervans (bang)
// Every place has things that speed the tyre up and things that blow up (CLAUDE.md 22b).

const B = (c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => ['box', c, x, y, z, w, h, d, rx, ry, rz];
const C = (c, x, y, z, r, h, rx = 0, ry = 0, rz = 0) => ['cyl', c, x, y, z, r * 2, h, r * 2, rx, ry, rz];
const T = (c, x, y, z, r, h, rx = 0, ry = 0, rz = 0) => ['tube', c, x, y, z, r * 2, h, r * 2, rx, ry, rz];
const S = (c, x, y, z, r, ky = 1, kz = 1) => ['ico', c, x, y, z, r * 2, r * 2 * ky, r * 2 * kz];
const D = (c, x, y, z, r, kz = 1) => ['disc', c, x, y, z, r * 2, 1, r * 2 * kz];
const W = (c, x, y, z, r, w) => ['wheel', c, x, y, z, r * 2, r * 2, w, 0, Math.PI / 2, 0];
const aw = (key, pts, hit, line, destructive = false, group = 'stuff') => ({ key, pts, hit, line, group, destructive });

const WOOD = 0x8a6a45, DARK = 0x5d4630, STEEL = 0x9aa0a6, WHITE = 0xf2f2ee, BLACK = 0x222222, RED = 0xc8281e;
const DOC = 0x2e5a3a, DOCY = 0xe8c21a, PINE = 0xc8a878, SLASH = 0x6a5a40, SUPER = 0xd8d4c8;

export const SOUNDS_STUFF = {
  // ---------------------------------------------------------------- things that speed the tyre up
  baleage: {
    // (a round bale wrapped in plastic, left at the paddock's edge for winter: a tyre that hits it bounces off)
    name: 'Baleage', mass: 600, body: ['cyl', 0.75, 1.2], soft: true, bounce: 12, snd: 'rubber',
    parts: [C(0xe8ece4, 0, 0.75, 0, 0.75, 1.2, 0, 0, Math.PI / 2), D(0xd8dcd4, 0.61, 0.75, 0, 0.7), B(0x2e7a3a, 0, 1.3, 0, 1.24, 0.06, 0.3)],
    award: aw('baleage', 150, 'Boing! Off the baleage', 'Baleage bounced'),
  },
  skidTrack: {
    // (a bulldozed track across the slash of the clear-fell: churned clay, ruts down it, a lip where it crosses a bank)
    name: 'Skid track', zone: { r: 3.0, h: 0.7, vy: 6, push: 4, cap: 44, fx: 'dust', n: 18, color: 0x8a6a4a, again: true, cool: 1.2, wide: true }, snd: 'crunch',
    parts: [D(0x6a5038, 0, 0.03, 0, 3.0, 1.7), B(0x4e3a28, 0.7, 0.05, 0, 0.35, 0.06, 5.4), B(0x4e3a28, -0.7, 0.05, 0, 0.35, 0.06, 5.4), B(SLASH, 2.6, 0.2, 1.2, 1.4, 0.4, 0.3, 0, 0.6, 0)],
    award: aw('skidTrack', 90, 'Down the skid track!', 'Skid tracks ridden'),
  },
  fallenLog: {
    // (a rimu blown down across the bush floor, moss and kidney fern on it: the tyre rides up it and off the end)
    name: 'Fallen rimu', zone: { r: 2.2, h: 1.0, vy: 5, push: 3, cap: 40, fx: 'dust', n: 12, color: 0x5a7a3a, again: true, cool: 1.0 }, snd: 'wood',
    parts: [C(0x5a4632, 0, 0.4, 0, 0.42, 4.8, Math.PI / 2, 0, 0), B(0x4e6e28, 0, 0.78, 0, 0.5, 0.12, 4.0), S(0x3e6a2a, 0.25, 0.82, 1.4, 0.25, 0.5), D(0x8a6a45, 0, 0.4, 2.41, 0.4)],
    award: aw('fallenLog', 110, 'Up the fallen rimu!', 'Fallen logs jumped'),
  },
  bushStream: {
    // (the stream down a bush gully over mossy stones: in it, the tyre goes with the water)
    name: 'Bush stream', zone: { r: 2.6, h: 0.6, push: 5, cap: 44, douse: true, fx: 'water', n: 14, color: 0xa8d0d0, again: true, cool: 0.9, wide: true }, snd: 'splash',
    parts: [D(0x4a7a7a, 0, 0.03, 0, 2.4, 1.8), ...[0, 1, 2, 3, 4, 5].map((k) => S(k % 2 ? 0x6a7a5a : 0x7a7a70, Math.cos(k * 1.1) * 1.9, 0.12, Math.sin(k * 1.1) * 3.4, 0.28, 0.6))],
    award: aw('bushStream', 80, 'Down the bush stream! Splash', 'Bush streams ridden'),
  },
  kelpPile: {
    // (bull kelp heaped on the shingle by the last storm: slippery as)
    name: 'Kelp', zone: { r: 2.6, h: 0.5, push: 6, cap: 44, fx: 'water', n: 10, color: 0x6a5a2a, again: true, cool: 1.0, wide: true }, snd: 'splat',
    parts: [D(0x4a4a1e, 0, 0.04, 0, 2.4, 0.8), S(0x5a5a22, 0.8, 0.18, 0.3, 0.6, 0.3), S(0x6a5a2a, -0.9, 0.16, -0.4, 0.5, 0.3), B(0x7a6a2a, 0.2, 0.08, 0.8, 2.6, 0.08, 0.3, 0, 0.5, 0)],
    award: aw('kelpPile', 70, 'Slid on the kelp!', 'Kelp heaps slid'),
  },
  superHeap: {
    // (a heap of superphosphate tipped by the topdressing strip for the loader: up it and off)
    name: 'Heap of super', zone: { r: 2.8, h: 1.4, vy: 9, push: 3, cap: 44, fx: 'dust', n: 24, color: SUPER, again: true, cool: 1.5, wide: true }, snd: 'crunch',
    parts: [['cone', SUPER, 0, 0.7, 0, 5.4, 1.4, 5.4], S(0xc8c4b8, 0.8, 0.5, 0.6, 0.8, 0.5)],
    award: aw('superHeap', 120, 'Off the super heap! Topdressed', 'Super heaps jumped'),
  },

  // ---------------------------------------------------------------- things that blow up
  farmFuelTank: {
    // (the overhead diesel tank on its stand by the woolshed, a hose hanging off it for the ute and the tractor)
    name: 'Farm diesel tank', body: ['box', 1.2, 1.6, 0.8], boom: { J: 60, r: 14, vy: 18, n: 40, toast: '💥 There goes the farm diesel', bits: [RED, STEEL, BLACK] }, snd: 'boom',
    parts: [C(RED, 0, 2.6, 0, 0.75, 2.2, 0, 0, Math.PI / 2), ...[[-0.8, -0.5], [-0.8, 0.5], [0.8, -0.5], [0.8, 0.5]].map(([x, z]) => B(STEEL, x, 1.0, z, 0.1, 2.0, 0.1)),
      B(STEEL, 0, 1.85, 0, 1.8, 0.1, 1.2), C(BLACK, 1.1, 1.4, 0, 0.04, 1.6), B(BLACK, 1.1, 0.5, 0, 0.12, 0.2, 0.12)],
    award: aw('farmFuelTank', 900, 'THE FARM DIESEL TANK WENT UP!!', 'Diesel tanks blown up', true),
  },
  chainsawFuel: {
    // (the faller's combi can: two-stroke one end, bar oil the other)
    name: 'Chainsaw fuel', mass: 6, body: ['box', 0.3, 0.15, 0.1], boom: { J: 25, r: 5, vy: 8 }, snd: 'plastic',
    parts: [B(RED, -0.15, 0.15, 0, 0.3, 0.3, 0.2), B(0x2e8a4a, 0.15, 0.15, 0, 0.3, 0.3, 0.2), B(BLACK, 0, 0.33, 0, 0.5, 0.06, 0.06)],
    award: aw('chainsawFuel', 220, 'Two-stroke BOOM!', 'Chainsaw fuel cans blown up', true),
  },
  burnPile: {
    // (slash bulldozed into a heap for the winter burn-off, a drum of diesel left by it: a tyre sets it going)
    name: 'Burn-off heap', body: ['cyl', 2.2, 1.8], boom: { J: 40, r: 10, vy: 12, n: 30, bits: [SLASH, 0x3a2a1a, 0xe86a1a] }, snd: 'crackle', flam: 9,
    parts: [S(SLASH, 0, 0.9, 0, 2.2, 0.45), S(0x5a4a32, 0.6, 1.3, 0.4, 1.1, 0.6), ...[0, 1, 2, 3, 4].map((k) => B(PINE, Math.cos(k * 1.3) * 1.4, 1.1, Math.sin(k * 1.3) * 1.4, 0.18, 0.18, 2.6, 0.4, k, 0)), C(0x2a62c8, 2.6, 0.45, 0, 0.3, 0.9)],
    award: aw('burnPile', 450, 'The burn-off heap went up!', 'Burn-off heaps lit', true),
  },
  outboardTank: {
    name: 'Outboard tank', mass: 15, body: ['box', 0.3, 0.17, 0.2], boom: { J: 25, r: 6, vy: 9 }, snd: 'plastic',
    parts: [B(RED, 0, 0.17, 0, 0.6, 0.34, 0.4), C(BLACK, 0.2, 0.37, 0.1, 0.05, 0.06), B(BLACK, -0.1, 0.36, 0, 0.3, 0.04, 0.06)],
    award: aw('outboardTank', 240, 'Outboard tank KABOOM!', 'Outboard tanks blown up', true),
  },
  campervan: {
    // (a rental campervan at the camping ground, the gas bottle on its back: hit hard enough, it goes up)
    name: 'Campervan', body: ['box', 1.05, 1.4, 3.0], boom: { J: 120, r: 13, vy: 15, n: 40, toast: '💥 There goes the rental. No insurance', bits: [WHITE, 0x2ab8b0, STEEL, BLACK] }, snd: 'boom', giveFrac: 0.1,
    parts: [B(WHITE, 0, 1.5, -0.3, 2.1, 2.2, 5.0), B(WHITE, 0, 1.1, 2.6, 2.0, 1.4, 1.2), B(0x26323c, 0, 1.4, 3.21, 1.8, 0.6, 0.02), B(0x2ab8b0, 0, 1.0, -0.3, 2.12, 0.4, 5.02),
      B(0x26323c, 1.06, 1.9, -0.3, 0.02, 0.6, 2.0), C(0xd8d8d0, 0, 0.55, -3.0, 0.16, 0.5), W(BLACK, 0, 0.38, 2.2, 0.38, 2.2), W(BLACK, 0, 0.38, -2.0, 0.38, 2.2)],
    award: aw('campervan', 1100, 'BLEW UP A CAMPERVAN!!', 'Campervans blown up', true),
  },

  // ---------------------------------------------------------------- the station, the bush and the road
  funLetterbox: {
    // (a Kiwi roadside letterbox made of whatever was spare: an old microwave on a post, a milk can, a fridge)
    name: 'Letterbox', mass: 15, body: ['box', 0.3, 0.7, 0.25], topple: { J: 8 }, snd: 'tin', tints: [0xe8e4d8, RED, 0x2a62c8, 0x3a7a3a],
    parts: [B(WOOD, 0, 0.5, 0, 0.1, 1.0, 0.1), B(WHITE, 0, 1.15, 0, 0.6, 0.36, 0.42), B(0x26323c, 0.12, 1.15, 0.215, 0.28, 0.22, 0.01), B(STEEL, -0.2, 1.15, 0.215, 0.1, 0.26, 0.01)],
    spill: [8, [WHITE, 0xe8dcc0, 0xd8c8a8], 0.1, 3], award: aw('funLetterbox', 120, 'Letterbox down! Bills everywhere', 'Letterboxes flattened'),
  },
  docTrap: {
    // (a DOC 200 trap in its wooden box on the trap line: stoats, rats, and now a tyre)
    name: 'DOC trap box', mass: 8, body: ['box', 0.4, 0.13, 0.12], snd: 'wood', pop: 5,
    parts: [B(0x9a7a50, 0, 0.13, 0, 0.8, 0.26, 0.24), B(STEEL, 0.41, 0.13, 0, 0.02, 0.2, 0.2), B(STEEL, -0.41, 0.13, 0, 0.02, 0.2, 0.2), B(DOCY, 0, 0.27, 0, 0.12, 0.02, 0.06)],
    award: aw('docTrap', 70, 'Sprung a DOC trap!', 'Trap boxes sprung'),
  },
  docSign: {
    name: 'Track sign', body: ['cyl', 0.08, 1.6], topple: { J: 10 }, snd: 'wood',
    parts: [B(WOOD, 0, 0.8, 0, 0.12, 1.6, 0.12), B(DOC, 0.35, 1.4, 0, 0.8, 0.26, 0.04), B(DOCY, 0.35, 1.4, 0.025, 0.6, 0.06, 0.01), B(DOC, -0.3, 1.1, 0, 0.7, 0.22, 0.04), B(DOCY, -0.3, 1.1, 0.025, 0.5, 0.05, 0.01)],
    award: aw('docSign', 80, 'Knocked down the track sign', 'Track signs flattened'),
  },
  haulerTower: {
    // (the hauler's steel tower on its tracks at the skid site, the skyline rope off its top to the tail hold)
    name: 'Hauler tower', body: ['box', 2.0, 2.2, 1.5], topple: { J: 220 }, snd: 'clang',
    parts: [B(0xe8c21a, 0, 0.9, 0, 4.0, 1.4, 3.0), B(BLACK, 0, 0.25, 1.3, 4.4, 0.5, 0.5), B(BLACK, 0, 0.25, -1.3, 4.4, 0.5, 0.5), B(0x26323c, -1.2, 2.0, 0, 1.4, 1.0, 1.6),
      C(0xe8c21a, 0.8, 8.0, 0, 0.3, 14.0), C(STEEL, 0.8, 15.2, 0, 0.5, 0.4), B(STEEL, 0.8, 8, 0.9, 0.04, 14, 0.04, 0.12), B(STEEL, 0.8, 8, -0.9, 0.04, 14, 0.04, -0.12)],
    award: aw('haulerTower', 800, 'TOPPLED THE HAULER TOWER!!', 'Hauler towers toppled', true),
  },
  stripTyre: {
    // (the topdressing strip's edge markers: old tyres painted white, half dug in, every 30 m down both sides)
    name: 'Strip marker', mass: 9, body: ['cyl', 0.34, 0.22], snd: 'rubber', roll: true, pop: 6, mat: { restitution: 0.6 },
    parts: [T(WHITE, 0, 0.11, 0, 0.34, 0.22), D(WHITE, 0, 0.22, 0, 0.34), D(0x3a3a3a, 0, 0.225, 0, 0.19)],
    award: aw('stripTyre', 80, 'Knocked a strip marker flying!', 'Strip markers scattered'),
  },
  fertiliserBin: {
    // (the topdressing loader's bin on legs at the strip, full of super: a tyre into a leg and it all comes down)
    name: 'Fertiliser bin', body: ['box', 1.4, 2.0, 1.4], smash: { J: 60, bits: [30, [SUPER, 0xc8c4b8, STEEL, 0xe8c21a], 0.2, 4] }, snd: 'crunch',
    parts: [B(STEEL, 0, 3.0, 0, 2.6, 1.6, 2.6), ['cone', STEEL, 0, 1.9, 0, 3.6, 0.8, 3.6, Math.PI, 0, 0], ...[[-1.2, -1.2], [-1.2, 1.2], [1.2, -1.2], [1.2, 1.2]].map(([x, z]) => B(STEEL, x, 1.2, z, 0.12, 2.4, 0.12)),
      B(0xe8c21a, 0, 3.4, 1.31, 1.6, 0.3, 0.02), D(SUPER, 0, 0.03, 0, 1.4)],
    award: aw('fertiliserBin', 500, 'The super bin came down! White out', 'Fertiliser bins smashed', true),
  },
};
