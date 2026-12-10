// Which photographed ground textures and which sky each area uses (the upgrade's "four biomes"). Plain data, no
// three.js, so the tests can check every id against assets/manifest.json.
//
//   biomeFor(areaId) -> { grass, alt, gravel, altOn: [sand, rock], sky, horizon }
//
// The ground shader (world/terrain/groundMaterial.js) keeps its own colours and only borrows the *detail* of each
// picture: the texture is divided by its own average colour, so the area's palette and the one light story stay as
// they are and the picture adds grain, stones and blades. Each is read at two scales (near and far) so the repeat
// does not show. `alt` is the area's own stone: it goes on the sand layer (altOn[0]) and the rock layer (altOn[1]).
// `horizon` is the warm colour near the bottom of the sky picture, which the fog and the reflections lean towards.
// Sky pictures are 360-degree strips: `skyU` is where across the picture its painted sun is (the dome is turned so it
// sits where the game's sun is), `skyV0` how far up the picture its horizon is, `skyTop` the height (radians above the
// horizon) the top of the picture is drawn at.

export const BIOMES = Object.freeze({
  awhitu:   Object.freeze({ grass: 'grass', alt: 'ironsand',       gravel: 'gravel_track', altOn: Object.freeze([1, 0]),    sky: 'sky_coastal', skyU: 0.605, skyV0: 0.098, skyTop: 1.0, horizon: 0xd8c4aa }),
  kenepuru: Object.freeze({ grass: 'grass', alt: 'ironsand',       gravel: 'gravel_track', altOn: Object.freeze([0.8, 0]),  sky: 'sky_coastal', skyU: 0.605, skyV0: 0.098, skyTop: 1.0, horizon: 0xd8c4aa }),
  kumano:   Object.freeze({ grass: 'grass', alt: 'kumano_cobble',  gravel: 'gravel_track', altOn: Object.freeze([0.7, 1]),  sky: 'sky_alpine',  skyU: 0.364, skyV0: 0.16, skyTop: 1.1, horizon: 0xc9cbc6 }),
  ghandruk: Object.freeze({ grass: 'grass', alt: 'ghandruk_slate', gravel: 'gravel_track', altOn: Object.freeze([0.8, 1]),  sky: 'sky_alpine',  skyU: 0.364, skyV0: 0.16, skyTop: 1.1, horizon: 0xc9cbc6 }),
});

export function biomeFor(areaId) {
  return BIOMES[areaId] || BIOMES.awhitu;
}
