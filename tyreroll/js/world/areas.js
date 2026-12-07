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
import { buildKumano, SITES as KM_SITES } from './terrain/kumano.js';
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
    id: 'kumano', name: 'Kumano', place: 'Kumano hills, Japan',
    blurb: 'A bowl of golden rice terraces under the cedars. Torii, lanterns, a pagoda and the village by the river.',
    build: buildKumano, kit: 'kumano', siteIds: KM_SITES.map((s) => s.id),
    meshScale: 1.3,       // (the ground mesh needs more squares to show a whole bowl of terraces)
    look: {
      palette: {
        0: 0xb29a4a,   // pasture -> harvested paddy: golden rice stubble
        1: 0x4c5e2e,   // long grass -> terrace banks, undergrowth and the forest floor (dark: from afar it reads as the woods)
        2: 0x5a4a36,   // mud -> paddy mud
        3: 0x9a958a,   // sand -> river shingle
        4: 0x8e8c86,   // rock -> stone terrace walls (granite)
        5: 0x46542a,   // scrub -> bamboo litter
        6: 0xd8d2c2,   // shell -> raked shrine gravel, shingle
        7: 0x5c5a50,   // mudflat -> river bed
        8: 0xa8a294,   // gravel paths
        9: 0x3e4044,   // asphalt
        10: 0x6f8a86,  // paddy and river water: grey-green, sky in it
        11: 0xe8e4d4,  // road paint
        12: 0xa08a3c,  // darker stubble rows
        13: 0x8a7a52,  // worn
      },
      sea: [0x8fb6a8, 0x4f8a84, 0x2f6670],
      ring: { grass: 0x3c5a30, high: 0x2f4a2a, sand: 0x8a867a, shallow: 0x5e6a5c },
      outer: (x, z, n2) => 150 + 140 * (0.5 + 0.5 * n2.fbm(x / 700, z / 700, 3)),
      skyline: (sd, n2, a) => {
        const ridge = 0.5 + 0.5 * n2.fbm(a * 6, 2.3, 4);
        return { h: 220 + 380 * ridge * ridge + 120 * Math.pow(Math.abs(n2.noise(a * 24, 1.7)), 0.8) * ridge, snow: 0 };
      },
      hills: { near: 0x2d4a32, far: 0x4f6a5c, haze: 0xb8c8cc },
      sky: { top: 0x4a86c0, horizon: 0xdbe4e2, fog: 0xc8d4d2, near: 320, far: 2500, sunDir: [-0.55, 0.42, -0.72],
        sun: 0xffe2b8, sunI: 2.4, hemiSky: 0xd8e4f0, hemiGround: 0x6a5a3a, hemiI: 1.0 },
      tint: { high: [210, 320] },
      groundNames: { pasture: 'Rice stubble', longGrass: 'Grass bank', rock: 'Stone wall', sand: 'River shingle' },
    },
  },
  {
    id: 'ghandruk', name: 'Ghandruk', place: 'Annapurna foothills, Nepal',
    blurb: 'A stone village on a ridge under the Himalaya. Millet terraces, prayer flags and a long drop to the river.',
    build: buildGhandruk, kit: 'ghandruk', siteIds: NP_SITES.map((s) => s.id),
    look: { ...NP_LOOK, groundNames: { pasture: 'Millet terrace', longGrass: 'Hill grass', rock: 'Stone wall', sand: 'River shingle', mud: 'Trail mud' } },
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

