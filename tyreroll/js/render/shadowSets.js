// Which groups of props throw a shadow (props.mesh children, by name). Plain data: main.js uses it, a test checks it.
//
// BAKE_CAST: baked into the map's shadow texture (render/bakedShadow.js). LIVE_CAST: drawn into the live shadow box
// that follows the tyre at the top detail level, where the live shadow takes the place of the baked one near the
// tyre, so anything baked must cast live too or its shadow disappears in a square around the tyre (1.27 review).
// (the launch ramps are baked and cast live as well: main.js sets them apart, as they are not props)
export const BAKE_CAST = new Set(['fences', 'trees', 'power', 'troughs', 'rocks', 'farmBuildings', 'looseProps', 'stuff', 'edgeWall']);
export const LIVE_CAST = new Set([...BAKE_CAST, 'animals', 'extras', 'traffic']);
