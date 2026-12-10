// The stuff of Nepal's Khumbu (1.30: the Everest region replaced the Ghandruk ridge village): the same kind of entries as
// stuffData.js (read that file's header for the parts helpers and stuff.js for what each field does). stuffAreas.js
// merges these into AREA_STUFF. What each one is for, by place:
//   the ice and base camp ... ladders over the crevasses and blue ice (speed), seracs, expedition tents, oxygen
//   the airstrip ............ avgas drums, the fuel bowser, the rescue helicopter (bang), the windsock, baggage carts
//   the monastery ........... the great drum (a bounce), butter lamps (bang), long horns, the sand mandala, flag poles
//   the village ............. lodge mattresses (a bounce), kerosene, gear racks, solar heaters, the satellite dish
//   the rice ................ irrigation channels (speed), straw heaps (a bounce), rice sacks, scarecrows
//   the landslide ........... scree chutes (speed), the road crew's dynamite (bang), gabions, the digger, warning signs
//   the highway ............. speed humps (a hop), petrol in bottles (bang), chai stalls, milestones
//   the river ............... hot springs (a geyser), kayaks on the bank
// Every place has things that speed the tyre up and things that blow up (CLAUDE.md 22b).

const B = (c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => ['box', c, x, y, z, w, h, d, rx, ry, rz];
const C = (c, x, y, z, r, h, rx = 0, ry = 0, rz = 0) => ['cyl', c, x, y, z, r * 2, h, r * 2, rx, ry, rz];
const T = (c, x, y, z, r, h, rx = 0, ry = 0, rz = 0) => ['tube', c, x, y, z, r * 2, h, r * 2, rx, ry, rz];
const K = (c, x, y, z, r, h, rx = 0, ry = 0, rz = 0) => ['cone', c, x, y, z, r * 2, h, r * 2, rx, ry, rz];
const P = (c, x, y, z, w, h, d, ry = 0) => ['pyr', c, x, y, z, w, h, d, 0, ry, 0];
const S = (c, x, y, z, r, ky = 1, kz = 1) => ['ico', c, x, y, z, r * 2, r * 2 * ky, r * 2 * kz];
const D = (c, x, y, z, r, kz = 1) => ['disc', c, x, y, z, r * 2, 1, r * 2 * kz];
const aw = (key, pts, hit, line, destructive = false, group = 'stuff') => ({ key, pts, hit, line, group, destructive });

const WOOD = 0x8a6a45, DARK = 0x5d4630, STEEL = 0x9aa0a6, WHITE = 0xf2f2ee, BLACK = 0x222222, RED = 0xc8281e;
const STRAW = 0xd8c070, STONE = 0x8d8a84, GOLD = 0xd8a830, MAROON = 0x7a1e1e, SAFFRON = 0xe8961a, ICE = 0xbfe3f2;
const FLAGS = [0x2a5ab8, WHITE, RED, 0x2e8a4a, 0xe8c21a];       // the five colours of the prayer flags, in their order
const BRIGHT = [0xe84a3a, 0x3a7ae8, 0xe8c21a, 0x3aa85a, 0xe87ab0, 0xf28a1a, 0x8a5ad8, 0x2ab8b0];
const STRAWBITS = [14, [STRAW, 0xc8a850, 0xe0d090], 0.14, 3];
const PLANKS = [14, [WOOD, DARK, 0xa8845a], 0.22, 4];

export const NEPAL_STUFF = {
  // ---------- 1.30, the fields and farms over the open hill (khumbuFields.js)
  potatoSacks: {
    // (Khumbu's crop: potatoes dug and bagged at the field's edge, waiting for the porters)
    name: 'Potato sacks', mass: 90, body: ['box', 0.8, 0.45, 0.5], smash: { J: 0, bits: [22, [0xb89a6a, 0x8a6a40, 0xd8c08a], 0.16, 4] }, snd: 'thump',
    parts: [S(0xb89a6a, -0.4, 0.3, 0, 0.42, 0.75, 0.6), S(0xa88a5a, 0.4, 0.3, 0.05, 0.42, 0.75, 0.6), S(0xc0a070, 0, 0.7, 0, 0.4, 0.7, 0.6)],
    award: aw('potatoSacks', 130, 'Spud explosion!', 'Potato sacks burst', true),
  },
  marigoldBasket: {
    // (marigolds picked for the Tihar garlands, heaped in a basket)
    name: 'Marigold basket', mass: 8, body: ['cyl', 0.45, 0.6], smash: { J: 0, bits: [26, [0xf28a1a, 0xe86a10, 0xf2b81a, DARK], 0.12, 3] }, snd: 'straw',
    parts: [K(0x8a6a45, 0, 0.3, 0, 0.45, 0.6, Math.PI, 0, 0), S(0xf28a1a, 0, 0.62, 0, 0.42, 0.5), S(0xe86a10, 0.15, 0.7, 0.1, 0.2, 0.8)],
    award: aw('marigoldBasket', 90, 'Marigolds everywhere!', 'Marigold baskets scattered'),
  },
  firecrackerStall: {
    // (Tihar: a stall of rockets and firecrackers by the field)
    name: 'Firecracker stall', body: ['box', 1.1, 0.8, 0.6], boom: { J: 40, r: 9, vy: 14, n: 30, toast: '🎆 The Tihar fireworks went up all at once', bits: [RED, 0xe8c21a, 0x3a7ae8, WOOD] }, snd: 'fireworks', fx: 'fireworks',
    parts: [B(WOOD, 0, 0.45, 0, 2.2, 0.9, 1.2), B(RED, 0, 1.6, 0, 2.4, 0.05, 1.4, 0.1, 0, 0), ...[-0.8, -0.4, 0, 0.4, 0.8].map((x, k) => C(BRIGHT[k], x, 1.05, 0, 0.08, 0.3)), ...[-0.6, 0, 0.6].map((x) => K(RED, x, 1.25, 0.3, 0.06, 0.2))],
    award: aw('firecrackerStall', 420, 'FIRECRACKER STALL! Happy Tihar!', 'Firecracker stalls set off', true),
  },
  polytunnel: {
    // (the plastic greenhouses of Namche and Khumjung, where the lodges grow their greens)
    name: 'Polytunnel', body: ['box', 2.2, 1.1, 5.0], smash: { J: 0, bits: [24, [0xe8f0ee, 0xd0dcd8, 0x5a8a2a, STEEL], 0.3, 4] }, snd: 'plastic', giveFrac: 0.15,
    parts: [C(0xdce8e4, 0, 0, 0, 2.2, 10, Math.PI / 2, 0, 0), B(0x5a8a2a, -0.9, 0.12, 0, 1.0, 0.24, 9.6), B(0x5a8a2a, 0.9, 0.12, 0, 1.0, 0.24, 9.6), B(DARK, 0, 0.9, 5.02, 1.0, 1.8, 0.05)],
    award: aw('polytunnel', 240, 'Ripped through a greenhouse!', 'Greenhouses ripped', true),
  },
  appleCrate: {
    name: 'Crate of apples', mass: 22, body: ['box', 0.4, 0.3, 0.3], smash: { J: 0, bits: [20, [0xc8281e, 0xa81a14, 0x8ab83a, WOOD], 0.13, 3] }, snd: 'wood',
    parts: [B(WOOD, 0, 0.27, 0, 0.8, 0.5, 0.6), ...[[-0.2, -0.12], [0.2, -0.12], [-0.2, 0.12], [0.2, 0.12], [0, 0]].map(([x, z], k) => S(k % 3 ? 0xc8281e : 0x8ab83a, x, 0.56, z, 0.11))],
    award: aw('appleCrate', 110, 'Apple sauce!', 'Apple crates smashed'),
  },
  lingePing: {
    // (the Dashain swing: four bamboo poles lashed at the top, the rope seat hanging)
    name: 'Dashain swing', body: ['cyl', 0.6, 7.0], topple: { J: 160 }, snd: 'creak',
    parts: [B(0xa8a050, -1.6, 3.5, 0, 0.16, 7.2, 0.16, 0, 0, -0.22), B(0xa8a050, 1.6, 3.5, 0, 0.16, 7.2, 0.16, 0, 0, 0.22), B(0xa8a050, 0, 3.5, -1.6, 0.16, 7.2, 0.16, 0.22, 0, 0),
      B(0xa8a050, 0, 3.5, 1.6, 0.16, 7.2, 0.16, -0.22, 0, 0), B(0x8a6a45, 0, 4.0, 0, 0.03, 6.0, 0.03), B(WOOD, 0, 1.0, 0, 0.6, 0.06, 0.25), ...FLAGS.map((c, k) => B(c, 0, 6.6 - k * 0.15, 0, 0.5, 0.1, 0.02))],
    award: aw('lingePing', 260, 'Knocked down the Dashain swing!', 'Dashain swings toppled'),
  },
  buckwheatStook: {
    name: 'Buckwheat stook', mass: 15, body: ['cyl', 0.5, 1.4], squash: true, flat: 0.6, snd: 'straw',
    parts: [K(0x9a6a4a, 0, 0.7, 0, 0.55, 1.4), S(0xe8b8c8, 0, 1.3, 0, 0.18)],
    spill: [14, [0x9a6a4a, 0xe8b8c8, 0xc8a070], 0.12, 3], award: aw('buckwheatStook', 70, 'Buckwheat everywhere!', 'Buckwheat stooks flattened'),
  },
  volleyNet: {
    // (every school yard in the hills has one)
    name: 'Volleyball net', body: ['box', 4.5, 1.2, 0.15], topple: { J: 90 }, snd: 'flap',
    parts: [C(STEEL, -4.5, 1.2, 0, 0.05, 2.4), C(STEEL, 4.5, 1.2, 0, 0.05, 2.4), B(WHITE, 0, 2.2, 0, 9.0, 0.06, 0.02), B(0x2a2a2e, 0, 1.85, 0, 9.0, 0.7, 0.01), S(WHITE, 2, 0.12, 1.5, 0.11)],
    award: aw('volleyNet', 120, 'Spiked the volleyball net!', 'Volleyball nets flattened'),
  },
  hydroTurbine: {
    // (the micro-hydro: a tin powerhouse at the foot of its pipe, the turbine and the transformer humming)
    name: 'Micro-hydro powerhouse', body: ['box', 1.4, 1.1, 1.2], boom: { J: 45, r: 10, vy: 13, n: 30, toast: '⚡ The village lights just went out', bits: [STEEL, 0x2a5ab8, BLACK, 0xe8c21a] }, snd: 'boom', fx: 'sparks',
    parts: [B(0xa8a49a, 0, 1.0, 0, 2.8, 2.0, 2.4), B(0x7a776e, 0, 2.1, 0, 3.0, 0.1, 2.6, 0.12, 0, 0), C(0x2a5ab8, 0, 0.6, 1.4, 0.4, 0.6, Math.PI / 2, 0, 0), C(STEEL, 0, 1.2, -1.8, 0.25, 1.6, Math.PI / 2, 0, 0), B(0xe8c21a, 1.0, 1.4, 1.21, 0.5, 0.4, 0.02)],
    award: aw('hydroTurbine', 480, 'BLEW THE MICRO-HYDRO!', 'Powerhouses blown', true),
  },
  helipadBeacon: {
    name: 'Helipad beacon', mass: 30, body: ['cyl', 0.25, 0.6], boom: { J: 25, r: 6, vy: 10 }, snd: 'glass',
    parts: [C(0x26323c, 0, 0.25, 0, 0.25, 0.5), S(0xe8961a, 0, 0.6, 0, 0.18)],
    award: aw('helipadBeacon', 150, 'Popped the helipad light!', 'Helipad lights popped', true),
  },
  runwayLight: {
    // (set into the runway down its middle and across its ends: the plane's wheels roll over them, a tyre pops them)
    name: 'Runway light', mass: 6, body: ['cyl', 0.24, 0.12], flush: true, smash: { J: 0, bits: [14, [0xf6f2d8, 0x26323c, 0x9ad8f0], 0.08, 3] }, snd: 'glass',
    parts: [C(0x26323c, 0, 0.04, 0, 0.24, 0.08), C(0xf6f2d8, 0, 0.09, 0, 0.13, 0.04)],
    award: aw('runwayLight', 60, 'Popped a runway light!', 'Runway lights popped', true),
  },
  // ---------- 1.30, the set pieces (khumbuExtras.js; the valley floor's cricket uses Awhitu's pitch, stumps and screens)
  drinksCooler: {
    name: 'Drinks cooler', mass: 20, body: ['box', 0.45, 0.3, 0.3], smash: { J: 0, bits: [12, [0x2a5ab8, WHITE], 0.12, 3] }, snd: 'plastic',
    parts: [B(0x2a5ab8, 0, 0.26, 0, 0.9, 0.5, 0.6), B(WHITE, 0, 0.55, 0, 0.94, 0.08, 0.64)],
    spill: [16, [0xe8c21a, RED, 0x3aa85a, STEEL], 0.08, 3], award: aw('drinksCooler', 140, 'Drinks break, everybody!', 'Coolers spilt', true),
  },
  marketStall: {
    // (Namche's Saturday market: Tibetan traders' tarps of shoes, cloth, noodles and Chinese thermoses)
    name: 'Market stall', body: ['box', 1.3, 1.1, 1.0], smash: { J: 0, bits: [20, [0x2a5ab8, RED, WOOD, 0xe8c21a], 0.2, 4] }, snd: 'flap', giveFrac: 0.08,
    parts: [B(WOOD, 0, 0.45, 0, 2.6, 0.9, 1.6), B(0x2a5ab8, 0, 2.2, 0, 3.0, 0.06, 2.2, 0.1, 0, 0), ...[[-1.3, -0.9], [1.3, -0.9], [-1.3, 0.9], [1.3, 0.9]].map(([x, z]) => C(DARK, x, 1.1, z, 0.04, 2.2)),
      ...[-0.9, -0.3, 0.3, 0.9].map((x, i) => B(BRIGHT[i * 2], x, 1.0, 0.1, 0.45, 0.2, 1.0))],
    spill: [16, BRIGHT, 0.12, 4], award: aw('marketStall', 260, 'Market stall flattened! Half price!', 'Market stalls flattened', true),
  },
  yetiStatue: {
    // (Khumjung keeps a "yeti scalp" in its gompa; the lodges put up a yeti of their own)
    name: 'Yeti statue', body: ['cyl', 1.1, 4.2], smash: { J: 0, bits: [36, [0xe8e4dc, 0xc8c0b0, 0x8a8478, BLACK], 0.35, 6] }, snd: 'crunch', giveFrac: 0.1,
    parts: [B(STONE, 0, 0.3, 0, 2.2, 0.6, 2.2), S(0xe8e4dc, 0, 1.8, 0, 0.9, 1.4), S(0xe8e4dc, 0, 3.4, 0, 0.6, 1.1), S(0xc8c0b0, 0, 3.9, 0.1, 0.35, 0.9),
      S(BLACK, -0.2, 3.55, 0.5, 0.08), S(BLACK, 0.2, 3.55, 0.5, 0.08), S(0xe8e4dc, -1.0, 2.2, 0.2, 0.3, 2.4), S(0xe8e4dc, 1.0, 2.2, 0.2, 0.3, 2.4),
      S(0xe8e4dc, -0.4, 0.8, 0.2, 0.32, 1.6), S(0xe8e4dc, 0.4, 0.8, 0.2, 0.32, 1.6)],
    award: aw('yetiStatue', 900, 'DECAPITATED THE YETI!!', 'Yetis toppled', true),
  },
  avalancheDebris: {
    // (the cone of old snow and ice at the foot of a gully: up it and off)
    name: 'Avalanche debris', zone: { r: 3.2, h: 1.0, vy: 8, push: 3, cap: 44, fx: 'dust', n: 20, color: 0xf6faff, again: true, cool: 1.5, wide: true }, snd: 'swish',
    award: aw('avalanche', 110, 'Up the avalanche cone and off!', 'Avalanche cones jumped'),
    parts: [S(0xf2f6fa, 0, 0.3, 0, 3.2, 0.25, 0.8), S(0xe4eef6, 0.8, 0.55, 0.4, 1.4, 0.45), S(0xf6faff, -0.9, 0.45, -0.3, 1.2, 0.4), S(ICE, 0.2, 0.7, -0.6, 0.6, 0.6)],
  },
  frozenFall: {
    // (a waterfall frozen down a rock step: the tyre brings it all down)
    name: 'Frozen waterfall', body: ['box', 1.6, 3.5, 0.8], smash: { J: 0, bits: [40, [ICE, 0xe8f4fa, 0x9ad0e8, WHITE], 0.3, 6] }, snd: 'glass', giveFrac: 0.1,
    parts: [K(ICE, 0, 3.5, 0, 1.4, 7.0, Math.PI, 0, 0), K(0xe8f4fa, -0.8, 3.0, 0.2, 0.6, 6.0, Math.PI, 0, 0), K(0x9ad0e8, 0.8, 3.2, -0.1, 0.7, 6.4, Math.PI, 0, 0), S(ICE, 0, 0.3, 0.3, 1.6, 0.3, 0.7)],
    award: aw('frozenFall', 500, 'Brought the frozen waterfall down!!', 'Frozen waterfalls brought down', true),
  },
  spccBin: {
    // (the Sagarmatha Pollution Control Committee's bins along the trail: "carry in, carry out")
    name: 'Rubbish bin', mass: 15, body: ['cyl', 0.35, 1.0], smash: { J: 0, bits: [10, [0x2e8a4a, STEEL], 0.12, 3] }, snd: 'tin',
    parts: [C(0x2e8a4a, 0, 0.5, 0, 0.35, 1.0), C(0x1e6a3a, 0, 1.02, 0, 0.37, 0.06), B(WHITE, 0, 0.6, 0.35, 0.4, 0.25, 0.02)],
    spill: [16, [WHITE, 0x3a7ae8, RED, 0xe8c21a, 0x6a6a5a], 0.1, 3], award: aw('spccBin', 90, 'Rubbish everywhere! Carry it out!', 'Bins knocked over', true),
  },
  trailSign: {
    name: 'Trail sign', body: ['box', 0.6, 1.2, 0.1], topple: { J: 50 }, snd: 'wood',
    parts: [C(WOOD, 0, 1.0, 0, 0.06, 2.0), B(0x2a5ab8, 0.35, 1.8, 0, 0.9, 0.22, 0.04), B(0x2a5ab8, -0.3, 1.45, 0, 0.8, 0.22, 0.04, 0, 0.4, 0), B(WHITE, 0.35, 1.8, 0.025, 0.7, 0.06, 0.01)],
    award: aw('trailSign', 70, 'Knocked down the sign: EBC is that way', 'Trail signs knocked down'),
  },
  solarPanels: {
    name: 'Solar panels', body: ['box', 1.6, 0.8, 0.9], smash: { J: 0, bits: [22, [0x1e2a4a, 0x3a5a8a, STEEL, WHITE], 0.15, 4] }, snd: 'glass',
    parts: [B(0x1e2a4a, 0, 1.0, 0, 3.0, 0.06, 1.6, -0.5, 0, 0), B(STEEL, -1.4, 0.5, 0.5, 0.06, 1.0, 0.06), B(STEEL, 1.4, 0.5, 0.5, 0.06, 1.0, 0.06), B(STEEL, -1.4, 0.8, -0.5, 0.06, 1.6, 0.06), B(STEEL, 1.4, 0.8, -0.5, 0.06, 1.6, 0.06)],
    award: aw('solarPanels', 220, 'Smashed the solar panels! Cold showers tonight', 'Solar panels smashed', true),
  },
  waterMill: {
    // (the ghatta: a stone mill over a stream, the water through it turning the stone; in its race the tyre goes with it)
    name: 'Water mill race', zone: { r: 2.4, h: 0.8, push: 6, vy: 5, cap: 46, douse: true, fx: 'water', n: 18, color: 0xa8d0d8, again: true, cool: 1.0, wide: true }, snd: 'splash',
    parts: [B(STONE, 0, 1.0, -3.2, 2.4, 2.0, 2.2), P(0x6a6a6e, 0, 2.4, -3.2, 3.0, 0.8, 2.8), B(0x7ab0c0, 0, 0.05, 0.4, 1.0, 0.05, 5.0), B(WOOD, 0.6, 0.18, 0.4, 0.12, 0.3, 5.0), B(WOOD, -0.6, 0.18, 0.4, 0.12, 0.3, 5.0)],
    award: aw('waterMill', 140, 'Down the mill race!', 'Mill races ridden'),
  },
  yakSaddles: {
    name: 'Yak saddles', mass: 40, body: ['box', 0.7, 0.4, 0.5], smash: { J: 0, bits: [16, [WOOD, MAROON, SAFFRON, DARK], 0.18, 4] }, snd: 'wood',
    parts: [B(WOOD, 0, 0.2, 0, 1.4, 0.4, 0.9), B(MAROON, 0, 0.5, 0, 1.2, 0.2, 0.8), B(SAFFRON, 0, 0.62, 0, 1.0, 0.06, 0.7)],
    award: aw('yakSaddles', 120, 'Saddles flying!', 'Yak saddle piles scattered'),
  },
  mossLog: {
    // (a fallen fir across the forest floor, moss on its back: the tyre rides up it and off the end)
    name: 'Mossy log', zone: { r: 2.0, h: 0.9, vy: 4.5, push: 3, cap: 40, fx: 'dust', n: 10, color: 0x6a8a3a, again: true, cool: 1.0 }, snd: 'wood',
    parts: [C(0x5d4630, 0, 0.35, 0, 0.35, 4.2, Math.PI / 2, 0, 0), B(0x5a7a2e, 0, 0.62, 0, 0.5, 0.12, 3.6), S(0x4e6e28, 0.2, 0.66, 1.2, 0.22, 0.5)],
    award: aw('mossLog', 110, 'Up the mossy log!', 'Mossy logs jumped'),
  },
  // ---------------------------------------------------------------- things that speed the tyre up
  crevasseLadder: {
    // (aluminium ladders lashed end to end over a crevasse in the icefall: across it at speed, a ramp off the far lip)
    name: 'Icefall ladder', zone: { r: 2.0, h: 0.8, vy: 12, push: 4, cap: 44, fx: 'dust', n: 22, color: 0xf2f8ff, again: true, cool: 2, wide: true }, snd: 'clang',
    parts: [B(0x1a2a3a, 0, 0.02, 0, 1.6, 0.04, 3.6), B(STEEL, 0.38, 0.12, 0, 0.06, 0.08, 4.6), B(STEEL, -0.38, 0.12, 0, 0.06, 0.08, 4.6),
      ...[-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2].map((z) => B(STEEL, 0, 0.14, z, 0.76, 0.04, 0.05)), B(SAFFRON, 0.9, 0.3, -2.4, 0.04, 0.6, 0.04), B(SAFFRON, -0.9, 0.3, -2.4, 0.04, 0.6, 0.04)],
    award: aw('crevasseLadder', 220, 'Over the crevasse on the ladder!', 'Icefall ladders crossed'),
  },
  blueIce: {
    name: 'Blue ice', zone: { r: 3.4, h: 0.5, push: 6, cap: 46, fx: 'dust', n: 14, color: 0xe8f4fa, again: true, cool: 1.0, wide: true }, snd: 'swish',
    parts: [D(0x8ac4e0, 0, 0.03, 0, 3.4), D(ICE, 0.8, 0.04, -0.5, 1.8, 0.6), D(0xe8f4fa, -1.0, 0.045, 0.9, 0.9, 0.5)],
    award: aw('blueIce', 100, 'Blue ice! Zoom', 'Blue ice slid'),
  },
  screeChute: {
    name: 'Scree chute', zone: { r: 3.0, h: 0.6, push: 5, cap: 44, fx: 'dust', n: 18, color: 0x8a8780, again: true, cool: 1.2, wide: true }, snd: 'crunch',
    parts: [D(0x7a776e, 0, 0.03, 0, 3.0, 1.6), ...[0, 1, 2, 3, 4, 5].map((k) => S(k % 2 ? 0x6a6760 : STONE, Math.cos(k * 1.3) * 1.8, 0.1, Math.sin(k * 1.3) * 3.2, 0.22, 0.6))],
    award: aw('screeChute', 90, 'Down the scree! Rattle rattle', 'Scree chutes ridden'),
  },
  kulo: {
    // (the stone-lined channel that waters the rice: in it, the tyre goes with the water)
    name: 'Irrigation channel', zone: { r: 2.2, h: 0.6, push: 4, cap: 42, douse: true, fx: 'water', n: 10, color: 0xa8d0d8, again: true, cool: 0.8, wide: true }, snd: 'splash',
    parts: [B(0x7ab0c0, 0, 0.04, 0, 0.9, 0.04, 4.6), B(STONE, 0.55, 0.12, 0, 0.2, 0.24, 4.6), B(0x7a776e, -0.55, 0.12, 0, 0.2, 0.24, 4.6), B(0x6e9a3a, 0, 0.02, 0, 1.6, 0.02, 4.7)],
    award: aw('kulo', 70, 'Down the rice channel! Splash', 'Rice channels ridden'),
  },
  tatopani: {
    // (a hot spring by the river: the pool steams, and a tyre that goes in comes out in a cloud)
    name: 'Hot spring', zone: { r: 1.8, h: 1.0, vy: 14, push: 3, fx: 'geyser', n: 40, color: WHITE, again: true, cool: 2.5, wide: true, douse: true }, snd: 'geyser',
    parts: [D(0x9ac8c0, 0, 0.03, 0, 1.6), ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => S(k % 2 ? 0x6e6a64 : STONE, Math.cos(k * 0.8) * 1.75, 0.14, Math.sin(k * 0.8) * 1.75, 0.26, 0.6)), D(0xe8f2f2, 0, 0.05, 0, 0.6)],
    award: aw('tatopani', 170, 'Hot spring blast! Tatopani!', 'Hot springs ridden'),
  },
  speedHump: {
    name: 'Speed hump', zone: { r: 2.6, h: 0.4, vy: 6, push: 2, cap: 40, fx: 'dust', n: 10, color: 0x8a8070, again: true, cool: 1.0, wide: true }, snd: 'thump',
    parts: [B(0x3e4044, 0, 0.08, 0, 5.4, 0.16, 0.9), ...[-2, -1, 0, 1, 2].map((x) => B(x % 2 ? 0xe8c21a : BLACK, x, 0.17, 0, 0.9, 0.02, 0.92))],
    award: aw('speedHump', 60, 'Over the speed hump! Hop', 'Speed humps hopped'),
  },
  ngaDrum: {
    // (the monastery's great drum on its frame: a tyre that hits the skin bounces off it, booming)
    name: 'Great drum', mass: 300, body: ['cyl', 1.0, 2.2], soft: true, bounce: 15, snd: 'drum',
    parts: [['wheel', MAROON, 0, 1.2, 0, 2.0, 2.0, 0.9], ['wheel', 0xe8dcc0, 0, 1.2, 0, 1.94, 1.94, 0.96], T(GOLD, 0, 1.2, 0, 1.02, 0.06, Math.PI / 2, 0, 0),
      B(RED, 0, 0.1, 0, 1.6, 0.2, 0.9), B(RED, 0.9, 1.1, 0, 0.14, 2.2, 0.14), B(RED, -0.9, 1.1, 0, 0.14, 2.2, 0.14), B(GOLD, 0, 2.25, 0, 2.0, 0.12, 0.16)],
    award: aw('ngaDrum', 320, 'BOOOM! The great drum!', 'Great drums struck'),
  },
  lodgeMattresses: {
    name: 'Lodge mattresses', mass: 55, body: ['box', 1.0, 0.42, 1.1], soft: true, bounce: 11, snd: 'boing',
    parts: [B(0x2a5ab8, 0, 0.12, 0, 2.0, 0.24, 2.2), B(0xc8281e, 0, 0.36, 0, 1.96, 0.22, 2.16), B(0xe8c21a, 0, 0.58, 0, 1.92, 0.22, 2.12), B(0x3a7a3a, 0, 0.76, 0, 1.9, 0.14, 2.1)],
    award: aw('lodgeMattresses', 190, 'Boing! Off the lodge mattresses', 'Mattress piles bounced'),
  },
  strawHeap: {
    name: 'Rice straw heap', mass: 80, body: ['cyl', 1.3, 1.6], soft: true, bounce: 10, snd: 'straw', flam: 8,
    parts: [S(STRAW, 0, 0.7, 0, 1.4, 0.55), S(0xc8a850, 0.3, 1.2, 0.2, 0.8, 0.5), C(DARK, 0, 1.6, 0, 0.05, 0.8)],
    spill: STRAWBITS, award: aw('strawHeap', 150, 'Bounced off the straw heap!', 'Straw heaps bounced'),
  },

  // ---------------------------------------------------------------- things that blow up
  oxygenBottle: {
    name: 'Oxygen bottle', mass: 6, body: ['cyl', 0.11, 0.65], boom: { J: 20, r: 6, vy: 10, bits: [SAFFRON, STEEL, BLACK] }, snd: 'clang', roll: true,
    parts: [C(SAFFRON, 0, 0.3, 0, 0.11, 0.6), S(SAFFRON, 0, 0.6, 0, 0.11, 0.6), C(STEEL, 0, 0.7, 0, 0.04, 0.1), C(BLACK, 0, 0.74, 0, 0.06, 0.04)],
    award: aw('oxygenBottle', 260, 'PSSHH-BOOM! An oxygen bottle', 'Oxygen bottles blown', true),
  },
  avgasDrum: {
    name: 'Avgas drum', mass: 200, body: ['cyl', 0.3, 0.9], boom: { J: 50, r: 9, vy: 12 }, snd: 'clang', roll: true,
    parts: [C(0x2a62c8, 0, 0.45, 0, 0.3, 0.9), T(0x1a4a9a, 0, 0.3, 0, 0.31, 0.04), T(0x1a4a9a, 0, 0.62, 0, 0.31, 0.04), B(WHITE, 0, 0.45, 0.3, 0.3, 0.2, 0.02), B(RED, 0, 0.45, 0.305, 0.12, 0.1, 0.01)],
    award: aw('avgasDrum', 320, 'AVGAS BOOM!', 'Avgas drums blown up', true),
  },
  fuelBowser: {
    name: 'Airport fuel bowser', body: ['box', 2.4, 1.1, 1.0], boom: { J: 60, r: 15, vy: 18, n: 40, toast: '💥 There goes the airport\'s fuel', bits: [RED, WHITE, STEEL, BLACK] }, snd: 'boom',
    parts: [C(WHITE, -0.6, 1.25, 0, 0.85, 3.2, 0, 0, Math.PI / 2), T(RED, -0.6, 1.25, 0, 0.86, 0.2, 0, 0, Math.PI / 2), B(RED, 1.7, 1.0, 0, 1.2, 1.4, 1.9), B(0x26323c, 2.1, 1.3, 0, 0.5, 0.5, 1.92),
      B(BLACK, 0, 0.35, 0, 4.6, 0.3, 1.4), ...[[1.8, 0.9], [1.8, -0.9], [-1.4, 0.9], [-1.4, -0.9]].map(([x, z]) => ['wheel', BLACK, x, 0.36, z, 0.72, 0.72, 0.26, 0, Math.PI / 2, 0])],
    award: aw('fuelBowser', 1100, 'THE FUEL BOWSER WENT UP!!', 'Fuel bowsers blown up', true),
  },
  rescueHeli: {
    // (the red rescue helicopter parked on its pad: hit it hard enough and it goes up)
    name: 'Rescue helicopter', body: ['box', 2.2, 1.2, 1.0], boom: { J: 120, r: 14, vy: 16, n: 40, toast: '💥 Nobody was in the helicopter', bits: [RED, WHITE, 0x26323c, BLACK] }, snd: 'boom', giveFrac: 0.1,
    parts: [S(RED, 0.4, 1.3, 0, 1.2, 0.85, 0.85), B(RED, -2.2, 1.45, 0, 3.0, 0.4, 0.4), B(RED, -3.6, 1.9, 0, 0.6, 1.1, 0.08), S(0x26323c, 1.2, 1.5, 0, 0.65, 0.7, 0.9),
      B(WHITE, 0.4, 1.0, 0.98, 1.6, 0.16, 0.02), B(WHITE, 0.4, 1.0, -0.98, 1.6, 0.16, 0.02), C(BLACK, 0.4, 2.45, 0, 0.12, 0.3),
      B(BLACK, 0.4, 2.62, 0, 10.6, 0.04, 0.3), B(BLACK, 0.4, 2.62, 0, 0.3, 0.04, 10.6), B(STEEL, 0.4, 0.1, 0.9, 3.2, 0.08, 0.08), B(STEEL, 0.4, 0.1, -0.9, 3.2, 0.08, 0.08),
      B(STEEL, 1.0, 0.4, 0.75, 0.06, 0.6, 0.06), B(STEEL, -0.3, 0.4, 0.75, 0.06, 0.6, 0.06), B(STEEL, 1.0, 0.4, -0.75, 0.06, 0.6, 0.06), B(STEEL, -0.3, 0.4, -0.75, 0.06, 0.6, 0.06)],
    award: aw('rescueHeli', 1400, 'BLEW UP THE RESCUE HELICOPTER!!', 'Helicopters blown up', true),
  },
  butterLamps: {
    name: 'Butter lamps', body: ['box', 0.7, 0.5, 0.35], boom: { J: 30, r: 5, vy: 8, bits: [GOLD, 0xf2c21a, DARK] }, snd: 'clink', flam: 4,
    parts: [B(DARK, 0, 0.35, 0, 1.4, 0.7, 0.7), ...[-0.5, -0.25, 0, 0.25, 0.5].flatMap((x) => [C(GOLD, x, 0.76, 0.15, 0.07, 0.12), C(GOLD, x, 0.76, -0.15, 0.07, 0.12), S(0xffd060, x, 0.86, 0.15, 0.03, 1.6)])],
    award: aw('butterLamps', 240, 'Butter lamps! WHOOF', 'Butter lamp racks lit', true),
  },
  petrolBottles: {
    // (petrol sold by the litre in old drink bottles on a stand by the road)
    name: 'Petrol in bottles', body: ['box', 0.6, 0.6, 0.3], boom: { J: 30, r: 7, vy: 10, bits: [0xe8961a, 0xf2c21a, WOOD] }, snd: 'glass',
    parts: [B(WOOD, 0, 0.5, 0, 1.2, 0.06, 0.6), B(WOOD, 0, 0.9, 0, 1.2, 0.06, 0.6), ...[-0.5, -0.3, -0.1, 0.1, 0.3, 0.5].flatMap((x, i) => [C(i % 2 ? 0xe8961a : 0xf2c21a, x, 0.65, 0.12, 0.06, 0.26), C(0xe8961a, x, 1.05, -0.1, 0.06, 0.26)]),
      B(DARK, 0.58, 0.6, 0, 0.04, 1.2, 0.04), B(DARK, -0.58, 0.6, 0, 0.04, 1.2, 0.04)],
    award: aw('petrolBottles', 300, 'Roadside petrol went up!', 'Petrol stands blown up', true),
  },
  keroseneJerry: {
    name: 'Kerosene jerrycan', mass: 20, body: ['box', 0.18, 0.25, 0.12], boom: { J: 30, r: 5, vy: 7 }, snd: 'plastic',
    parts: [B(0x2e8a4a, 0, 0.25, 0, 0.36, 0.5, 0.24), B(0x2e8a4a, 0, 0.53, 0.06, 0.2, 0.06, 0.05), C(BLACK, 0.1, 0.55, -0.06, 0.04, 0.08)],
    award: aw('keroseneJerry', 220, 'Kerosene! WHOOMPH', 'Kerosene cans blown up', true),
  },
  dynamiteBox: {
    // (the road crew's blasting powder, left by the landslide where they are cutting the road through again)
    name: "Road crew's dynamite", body: ['box', 0.45, 0.3, 0.3], boom: { J: 0, r: 13, vy: 17, n: 36, toast: '💥 That was the road crew\'s dynamite', bits: [RED, WOOD, BLACK] }, snd: 'boom',
    parts: [B(WOOD, 0, 0.3, 0, 0.9, 0.6, 0.6), B(RED, 0, 0.3, 0.305, 0.5, 0.2, 0.01), B(RED, 0, 0.62, 0, 0.6, 0.04, 0.4), ...[-0.2, 0, 0.2].map((x) => C(RED, x, 0.7, 0, 0.05, 0.2))],
    award: aw('dynamiteBox', 700, 'KABOOM! The road crew\'s dynamite', 'Dynamite boxes set off', true),
  },

  // ---------------------------------------------------------------- the ice and base camp
  serac: {
    name: 'Serac', body: ['box', 1.2, 1.6, 1.0], smash: { J: 0, bits: [24, [ICE, 0xe8f4fa, 0x8ac4e0], 0.3, 4] }, fx: 'glass', fxColor: ICE, snd: 'glass', giveFrac: 0.08,
    parts: [B(ICE, 0, 1.5, 0, 2.2, 3.0, 1.8, 0.1, 0.3, 0.06), B(0xe8f4fa, 0.3, 3.1, 0.1, 1.4, 0.6, 1.2, 0.2, 0.5, -0.1), B(0x8ac4e0, -0.6, 0.8, 0.5, 0.8, 1.4, 0.6, 0, 0.2, 0.1)],
    award: aw('serac', 260, 'Smashed through a serac!', 'Seracs smashed', true),
  },
  expeditionTent: {
    name: 'Expedition tent', mass: 18, body: ['box', 1.0, 0.6, 1.0], squash: true, flat: 0.8, snd: 'flap',
    parts: [S(0xf2c21a, 0, 0.55, 0, 1.05, 0.58), B(0xe8961a, 1.05, 0.35, 0, 0.6, 0.7, 0.8), T(0x2a2a2e, 0, 0.55, 0, 1.06, 0.05, 0, 0, 1.2), T(0x2a2a2e, 0, 0.55, 0, 1.06, 0.05, 0, 0, -1.2)],
    spill: [12, [0xf2c21a, 0xe8961a, RED, 0x2a5ab8], 0.12, 4], award: aw('expeditionTent', 180, 'Flattened an expedition tent!', 'Expedition tents flattened'),
  },
  pujaAltar: {
    // (the stone altar every expedition builds at base camp, the prayer flags running out from its pole)
    name: 'Puja altar', body: ['box', 1.0, 1.0, 1.0], smash: { J: 0, bits: [18, [STONE, 0x6e6a64, ...FLAGS], 0.25, 4] }, snd: 'crunch',
    parts: [B(STONE, 0, 0.5, 0, 2.0, 1.0, 2.0), B(0x6e6a64, 0, 1.15, 0, 1.4, 0.3, 1.4), C(DARK, 0, 2.6, 0, 0.06, 3.0), S(WHITE, 0, 1.4, 0, 0.3),
      ...FLAGS.map((c, k) => B(c, 0.4 + k * 0.5, 3.3 - k * 0.3, 0, 0.36, 0.3, 0.02, 0, 0, -0.55))],
    award: aw('pujaAltar', 300, 'Knocked down the puja altar! Bad luck', 'Puja altars toppled', true),
  },
  stoneCairn: {
    name: 'Stone cairn', body: ['cyl', 0.6, 1.6], smash: { J: 0, bits: [14, [STONE, 0x6e6a64, 0xa8a49a], 0.25, 4] }, snd: 'crunch',
    parts: [S(STONE, 0, 0.3, 0, 0.6, 0.55), S(0x6e6a64, 0.05, 0.75, 0, 0.45, 0.6), S(0xa8a49a, 0, 1.12, 0.05, 0.32, 0.6), S(STONE, 0, 1.4, 0, 0.2, 0.8), B(FLAGS[0], 0.3, 1.5, 0, 0.3, 0.2, 0.02, 0, 0, -0.5)],
    award: aw('stoneCairn', 110, 'Knocked over a cairn', 'Cairns knocked over'),
  },

  // ---------------------------------------------------------------- the airstrip
  windsock: {
    name: 'Windsock', body: ['cyl', 0.2, 5.0], topple: { J: 120 }, snd: 'flap',
    parts: [C(WHITE, 0, 2.5, 0, 0.07, 5.0), ...[0, 1, 2, 3].map((k) => K(k % 2 ? WHITE : 0xe8961a, 0.45 + k * 0.5, 4.85, 0, 0.32 - k * 0.04, 0.5, 0, 0, Math.PI / 2))],
    award: aw('windsock', 160, 'Took out the windsock', 'Windsocks toppled'),
  },
  baggageCart: {
    name: 'Baggage cart', mass: 120, body: ['box', 1.2, 0.55, 0.7], smash: { J: 0, bits: [16, [STEEL, ...BRIGHT], 0.2, 4] }, snd: 'clang',
    parts: [B(STEEL, 0, 0.45, 0, 2.4, 0.08, 1.3), B(STEEL, 1.15, 0.75, 0, 0.06, 0.6, 1.3), ...[[0.8, 0.5], [0.8, -0.5], [-0.8, 0.5], [-0.8, -0.5]].map(([x, z]) => ['wheel', BLACK, x, 0.18, z, 0.36, 0.36, 0.12, 0, Math.PI / 2, 0]),
      B(RED, -0.5, 0.75, 0.3, 0.7, 0.5, 0.45), B(0x2a5ab8, 0.3, 0.72, -0.3, 0.8, 0.45, 0.5), B(0x3a7a3a, -0.2, 1.15, 0, 0.6, 0.35, 0.4), C(0x2a2a2e, 0.5, 1.05, 0.3, 0.16, 0.9, 0, 0, Math.PI / 2)],
    spill: [12, BRIGHT, 0.12, 4], award: aw('baggageCart', 230, 'Trekkers\' bags everywhere!', 'Baggage carts smashed', true),
  },
  riceSacks: {
    name: 'Rice sacks', mass: 50, body: ['box', 0.6, 0.35, 0.4], pop: 6, snd: 'thump',
    parts: [B(0xe8e0c8, -0.3, 0.2, 0, 0.55, 0.4, 0.8), B(0xe8e0c8, 0.3, 0.2, 0, 0.55, 0.4, 0.8), B(0xe0d8c0, 0, 0.55, 0, 0.55, 0.36, 0.78), B(0x2a5ab8, 0, 0.56, 0.4, 0.3, 0.14, 0.01)],
    spill: [16, [0xf2f2ee, 0xe8e0c8], 0.08, 3], award: aw('riceSacks', 120, 'Rice everywhere!', 'Rice sacks burst'),
  },

  // ---------------------------------------------------------------- the monastery
  dungchen: {
    // (the monks' long horns on their stands, longer than a person)
    name: 'Long horns', body: ['box', 1.6, 0.5, 0.5], smash: { J: 0, bits: [14, [GOLD, 0xb88a2a, MAROON], 0.2, 4] }, snd: 'bong',
    parts: [C(GOLD, 0, 0.55, 0.3, 0.06, 3.2, 0, 0, Math.PI / 2 - 0.08), K(GOLD, 1.65, 0.68, 0.3, 0.22, 0.4, 0, 0, -Math.PI / 2), C(GOLD, 0, 0.55, -0.3, 0.06, 3.2, 0, 0, Math.PI / 2 - 0.08), K(GOLD, 1.65, 0.68, -0.3, 0.22, 0.4, 0, 0, -Math.PI / 2),
      B(MAROON, 1.4, 0.3, 0, 0.12, 0.6, 0.9), B(MAROON, -1.2, 0.2, 0, 0.12, 0.4, 0.9)],
    award: aw('dungchen', 260, 'BRRRRMMM! The long horns', 'Long horns knocked over'),
  },
  sandMandala: {
    name: 'Sand mandala', body: ['box', 1.1, 0.1, 1.1], squash: true, flat: 0.9, snd: 'swish', fx: 'paint',
    parts: [B(DARK, 0, 0.12, 0, 2.3, 0.24, 2.3), D(0x2a5ab8, 0, 0.25, 0, 1.0), D(RED, 0, 0.255, 0, 0.75), D(0xe8c21a, 0, 0.26, 0, 0.5), D(0x2e8a4a, 0, 0.265, 0, 0.25), D(WHITE, 0, 0.27, 0, 0.08)],
    spill: [16, [0x2a5ab8, RED, 0xe8c21a, 0x2e8a4a, WHITE], 0.06, 3], award: aw('sandMandala', 200, 'Ruined the sand mandala! Impermanence', 'Mandalas swept'),
  },
  darchog: {
    // (a tall pole of prayer flags hung down its length, at a lodge's door or a pass)
    name: 'Prayer flag pole', body: ['cyl', 0.2, 7.0], topple: { J: 140 }, snd: 'flap',
    parts: [C(WOOD, 0, 3.5, 0, 0.08, 7.0), ...FLAGS.map((c, k) => B(c, 0.36, 6.4 - k * 1.05, 0, 0.62, 0.9, 0.02)), K(GOLD, 0, 7.15, 0, 0.12, 0.3)],
    award: aw('darchog', 170, 'Down came the prayer flags', 'Flag poles toppled'),
  },

  // ---------------------------------------------------------------- the village
  gearRack: {
    // (down jackets on a rail outside a gear shop, the cheapest copies of the best brands)
    name: 'Gear shop rack', body: ['box', 1.1, 0.95, 0.35], smash: { J: 0, bits: [16, [RED, 0x2a5ab8, 0xe8c21a, 0x2e8a4a, BLACK], 0.15, 4] }, snd: 'flap',
    parts: [B(STEEL, 0, 1.75, 0, 2.2, 0.05, 0.05), B(STEEL, 1.08, 0.88, 0, 0.05, 1.76, 0.05), B(STEEL, -1.08, 0.88, 0, 0.05, 1.76, 0.05),
      ...[-0.8, -0.4, 0, 0.4, 0.8].map((x, i) => B([RED, 0x2a5ab8, 0xe8c21a, 0x2e8a4a, BLACK][i], x, 1.3, 0, 0.36, 0.8, 0.28))],
    spill: [12, [RED, 0x2a5ab8, 0xe8c21a], 0.1, 4], award: aw('gearRack', 200, 'Knocked off a rack of North Fakes!', 'Gear racks smashed', true),
  },
  solarHeater: {
    name: 'Solar water heater', body: ['box', 1.0, 0.8, 0.7], smash: { J: 0, bits: [18, [0x1e2a4a, STEEL, 0xbfe3ea], 0.2, 4] }, fx: 'glass', fxColor: 0x3a5a9a, snd: 'glass',
    parts: [B(0x1e2a4a, 0, 0.75, 0.15, 2.0, 0.06, 1.3, -0.6, 0, 0), ...[-0.8, -0.4, 0, 0.4, 0.8].map((x) => C(0x3a3a40, x, 0.76, 0.16, 0.04, 1.3, -0.6 + Math.PI / 2, 0, 0)),
      C(0xd8d8d2, 0, 1.3, -0.4, 0.22, 2.0, 0, 0, Math.PI / 2), B(STEEL, 0.9, 0.5, -0.3, 0.05, 1.0, 0.05), B(STEEL, -0.9, 0.5, -0.3, 0.05, 1.0, 0.05)],
    award: aw('solarHeater', 220, 'Smashed a solar water heater!', 'Solar heaters smashed', true),
  },
  satDish: {
    name: 'Satellite dish', body: ['cyl', 0.6, 2.0], topple: { J: 110 }, snd: 'tin',
    parts: [C(STEEL, 0, 0.9, 0, 0.05, 1.8), ['disc', 0xe8e8e2, 0, 1.9, 0.1, 1.5, 1, 1.5, -1.1, 0, 0], C(STEEL, 0, 1.95, 0.55, 0.03, 0.7, -1.1, 0, 0)],
    award: aw('satDish', 150, 'There goes the lodge\'s wifi', 'Satellite dishes knocked down'),
  },
  yakDung: {
    name: 'Yak dung cakes', body: ['cyl', 0.8, 0.9], squash: true, flat: 0.7, snd: 'splat', flam: 10,
    parts: [...[0, 1, 2, 3].map((k) => C(k % 2 ? 0x5a4630 : 0x4a3a26, 0, 0.12 + k * 0.2, 0, 0.75 - k * 0.12, 0.18))],
    spill: [14, [0x5a4630, 0x4a3a26], 0.12, 3], award: aw('yakDung', 120, 'Splattered the yak dung! Fuel for the winter', 'Dung stacks splattered'),
  },

  // ---------------------------------------------------------------- the rice and the highway
  chaiStall: {
    name: 'Chai stall', body: ['box', 1.2, 1.2, 0.8], smash: { J: 0, bits: [18, [WOOD, DARK, 0x2a5ab8, STEEL], 0.22, 4] }, snd: 'wood', giveFrac: 0.08,
    parts: [B(WOOD, 0, 0.5, 0, 2.4, 1.0, 1.2), B(0x2a5ab8, 0, 2.3, 0, 2.8, 0.06, 1.8, 0.12, 0, 0), B(DARK, 1.15, 1.4, 0.8, 0.08, 1.8, 0.08), B(DARK, -1.15, 1.4, 0.8, 0.08, 1.8, 0.08),
      C(STEEL, -0.6, 1.15, 0, 0.2, 0.3), C(0xd8a830, 0.3, 1.08, 0.1, 0.05, 0.14), C(0xd8a830, 0.5, 1.08, -0.1, 0.05, 0.14), C(0xd8a830, 0.7, 1.08, 0.1, 0.05, 0.14), B(RED, 0, 0.6, 0.61, 1.6, 0.3, 0.02)],
    award: aw('chaiStall', 280, 'Smashed the chai stall! No tea today', 'Chai stalls smashed', true),
  },
  milestone: {
    name: 'Milestone', body: ['box', 0.3, 0.45, 0.2], smash: { J: 0, bits: [10, [WHITE, 0xe8c21a, STONE], 0.2, 3] }, snd: 'crunch',
    parts: [B(WHITE, 0, 0.35, 0, 0.55, 0.7, 0.35), S(0xe8c21a, 0, 0.72, 0, 0.27, 0.6, 0.65), B(BLACK, 0, 0.42, 0.18, 0.36, 0.1, 0.01)],
    award: aw('milestone', 90, 'Knocked out a milestone', 'Milestones knocked out'),
  },

  // ---------------------------------------------------------------- the landslide
  gabion: {
    name: 'Gabion basket', body: ['box', 1.0, 0.5, 0.5], smash: { J: 0, bits: [18, [STONE, 0x6e6a64, STEEL], 0.25, 4] }, snd: 'crunch', giveFrac: 0.1,
    parts: [B(STONE, 0, 0.5, 0, 2.0, 1.0, 1.0), ...[-0.6, 0, 0.6].map((x) => B(STEEL, x, 0.5, 0.505, 0.03, 1.0, 0.01)), B(STEEL, 0, 0.5, 0.505, 2.0, 0.03, 0.01), B(STEEL, 0, 1.005, 0, 2.0, 0.01, 1.0)],
    award: aw('gabion', 180, 'Burst a gabion!', 'Gabions burst', true),
  },
  digger: {
    // (the road crew's digger, parked on the slide where it has been clearing the road)
    name: 'Road crew digger', body: ['box', 1.9, 1.4, 1.2], smash: { J: 0, bits: [26, [0xe8c21a, BLACK, STEEL, 0x26323c], 0.3, 4] }, snd: 'clang', giveFrac: 0.12,
    parts: [B(BLACK, 0, 0.4, 0, 3.6, 0.8, 2.4), B(0xe8c21a, -0.3, 1.3, 0, 2.6, 1.0, 2.2), B(0xe8c21a, 0.6, 2.2, 0.5, 1.2, 1.6, 1.1), B(0x26323c, 0.9, 2.4, 0.5, 0.9, 1.0, 1.12),
      B(0xe8c21a, 2.0, 2.4, -0.4, 2.8, 0.3, 0.3, 0, 0, -0.5), B(0xe8c21a, 3.2, 1.2, -0.4, 0.3, 2.2, 0.3, 0, 0, 0.2), B(STEEL, 3.4, 0.25, -0.4, 0.8, 0.5, 0.9)],
    award: aw('digger', 600, 'SMASHED THE DIGGER!', 'Diggers smashed', true),
  },
  slideSign: {
    name: 'Landslide sign', body: ['box', 0.5, 1.2, 0.1], topple: { J: 60 }, snd: 'tin',
    parts: [C(STEEL, 0, 0.8, 0, 0.04, 1.6), P(0xe8c21a, 0, 1.9, 0, 1.1, 0.95, 0.04), P(RED, 0, 1.88, 0.025, 1.0, 0.85, 0.01), S(BLACK, -0.1, 1.75, 0.04, 0.08), S(BLACK, 0.12, 1.7, 0.04, 0.06)],
    award: aw('slideSign', 80, 'Knocked down the landslide sign. Irony', 'Signs knocked down'),
  },
  looseBoulder: {
    name: 'Loose boulder', mass: 400, body: ['sphere', 0.8], roll: true, snd: 'crunch',
    parts: [S(STONE, 0, 0.8, 0, 0.8, 0.9), S(0x6e6a64, 0.3, 1.0, 0.2, 0.4)],
    award: aw('looseBoulder', 150, 'Set a boulder rolling!', 'Boulders set rolling'),
  },
};
