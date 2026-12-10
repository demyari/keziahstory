// The places to throw a tyre. Each area is a whole hill of its own (terrain, look and what stands on it); one is
// built at a time (Terrain(seed, { area })) and the game swaps the world when the player picks another.
//
//   AREAS                      [{ id, name, place, blurb, build?, look, kit, siteIds, meshScale? }]   meshScale: x the ground mesh's triangles
//   areaById(id)               the area (Awhitu for anything unknown)
//   areaOfSite(siteId)         the id of the area a launch spot is in ('' when no area has it)
//   ALL_SITE_IDS               every launch spot in every area (fixed: known without building any hill)
//   siteName(id)               its name ('' for none)
//
// look (all optional; Awhitu's own values are the defaults, in terrain/mesh.js, terrain/surface.js and render/sky.js):
//   palette { slot: 0xrrggbb }   the ground shader's colours (surface.js PALETTE slots)
//   sea [shallow, mid, deep]     water colours by depth
//   ring { grass, high, sand, shallow }   the land beyond the play square
//   outer(x, z, n2) -> height    the land beyond the play square (it blends from the square's edge)
//   skyline(sd, n2) -> { h, snow }   the far hills around the horizon at bearing sd (degrees, 0 = -Z, +90 = +X)
//   hills { near, haze, far, snow }  their colours
//   sky { top, horizon, fog, near, far, sunDir, sun, sunI, hemiSky, hemiGround, hemiI }
//   tint { high: [from, to] }    heights over which the grass pales toward the tops
//   groundNames { groundId: label }   what the HUD calls a ground here
import { buildKumano, SITES as KM_SITES, fujiOuter, fujiFarColor } from './terrain/kumano.js';
import { SITE_DEFS, EXTRA_SITES } from './terrain/build.js';
import { buildGhandruk, SITES as NP_SITES, LOOK as NP_LOOK } from './terrain/ghandruk.js';
import { buildKenepuru, SITES as MS_SITES, LOOK as MS_LOOK } from './terrain/kenepuru.js';

const AWHITU_SITE_IDS = ['trig', 'woolshedRidge', 'gully', 'teHihi', 'harbourView', 'lighthouse', 'damPaddock', 'switchback',
  'hamiltonsGap', 'campChaos', 'showDay', 'homestead', 'wreckers', 'possumRun', 'bigAir'];

export const AREAS = [
  {
    id: 'awhitu', name: 'Awhitu', place: 'Awhitu Peninsula, Aotearoa',
    blurb: 'Sheep country above the Manukau Harbour. Black sand, gorse and fences.',
    build: null, look: null, kit: 'nz', siteIds: AWHITU_SITE_IDS,
  },
  {
    id: 'kumano', name: 'Fuji', place: 'Mount Fuji, Japan',
    blurb: 'Down the north side of Fuji: snow and black ash, a ravine, old lava under the pines, tea, a pagoda, the bullet train and the lake.',
    build: buildKumano, kit: 'kumano', siteIds: KM_SITES.map((s) => s.id),
    meshScale: 1.3,       // (the ground mesh needs more squares to show the ash ribs, the lava and the crater)
    look: {
      palette: {
        0: 0x5d7a2c,   // pasture -> tea rows, village grass: deep green
        1: 0x3c4a2a,   // long grass -> the forest floor under the pines (dark: from afar it reads as the woods)
        2: 0x4e4234,   // mud -> paddy mud
        3: 0x4a403b,   // sand -> the ash and scoria of the mountain, and the lake's dark volcanic sand: red-black
        4: 0x4a4440,   // rock -> old lava: near black
        5: 0x46542a,   // scrub -> bamboo litter
        6: 0xeef0f2,   // shell -> snow
        7: 0x6e6a60,   // mudflat -> stream bed
        8: 0x6a625a,   // gravel -> railway ballast, paths
        9: 0x3e4044,   // asphalt
        10: 0x6f8a86,  // paddy water: grey-green, sky in it
        11: 0xe8e4d4,  // road paint
        12: 0x4f6a26,  // darker tea rows
        13: 0x6a5a48,  // worn
      },
      sea: [0x8fb6a8, 0x4f8a84, 0x2f6670],
      ring: { grass: 0x3c5a30, high: 0x2f4a2a, sand: 0x3a3634, shallow: 0x5e6a5c, color: fujiFarColor },
      outer: (x, z, n2) => Math.max(150 + 140 * (0.5 + 0.5 * n2.fbm(x / 700, z / 700, 3)), fujiOuter(x, z)),   // (the mountain goes on up to the north-west)
      skyline: (sd, n2, a) => {
        const ridge = 0.5 + 0.5 * n2.fbm(a * 6, 2.3, 4);
        return { h: 220 + 380 * ridge * ridge + 120 * Math.pow(Math.abs(n2.noise(a * 24, 1.7)), 0.8) * ridge, snow: 0 };
      },
      hills: { near: 0x2d4a32, far: 0x4f6a5c, haze: 0xb8c8cc },
      sky: { top: 0x4a86c0, horizon: 0xdbe4e2, fog: 0xc8d4d2, near: 320, far: 2500, sunDir: [0.62, 0.62, 0.48],
        sun: 0xffdcae, sunI: 2.7, hemiSky: 0xd2e0ee, hemiGround: 0x6a5a3a, hemiI: 1.0 },
      tint: { high: [210, 320] },
      groundNames: { pasture: 'Tea field', longGrass: 'Forest floor', rock: 'Old lava', sand: 'Black sand', shell: 'Snow' },
    },
  },
  {
    id: 'ghandruk', name: 'Khumbu', place: 'Everest region, Nepal',
    blurb: 'From base camp on the glacier down past Lukla\'s runway, Namche, the monastery and the rice to the Dudh Kosi. Yaks, prayer flags and a plane to dodge.',
    build: buildGhandruk, kit: 'ghandruk', siteIds: NP_SITES.map((s) => s.id),
    look: { ...NP_LOOK, groundNames: { pasture: 'Terrace', longGrass: 'Hill grass', rock: 'Moraine rock', sand: 'Glacial silt', mud: 'Trail mud', shell: 'Glacier ice', ash: 'Scree', scrub: 'Juniper' } },
  },
  {
    id: 'kenepuru', name: 'Kenepuru', place: 'Marlborough Sounds, Aotearoa',
    blurb: 'A sheep station on a steep spur between bush gullies and the sea. Pines, a woolshed, baches and the jetty.',
    build: buildKenepuru, kit: 'sounds', siteIds: MS_SITES.map((s) => s.id),
    look: { ...MS_LOOK, groundNames: { scrub: 'Slash and scrub' } },
  },
];

export const ALL_SITE_IDS = AREAS.flatMap((a) => a.siteIds);

// every spot's name, without building any hill (the daily challenge's button names a spot that may be in another area)
const NAMES = new Map([...SITE_DEFS, ...EXTRA_SITES, { id: 'bigAir', name: 'Big Air' }, ...KM_SITES, ...NP_SITES, ...MS_SITES].map((s) => [s.id, s.name]));
export function siteName(id) { return NAMES.get(id) || ''; }

export function areaById(id) {
  return AREAS.find((a) => a.id === id) || AREAS[0];
}

export function areaOfSite(siteId) {
  const a = AREAS.find((x) => x.siteIds.includes(siteId));
  return a ? a.id : '';
}

