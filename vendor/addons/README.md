# three.js add-ons (vendored)

From npm `three@0.187.0` (three.js r187, the same release as `../three.module.min.js`), copied unchanged from
`examples/jsm/`. MIT licence: `../three.LICENSE`.

- `loaders/GLTFLoader.js` (imports `../utils/BufferGeometryUtils.js`, `../utils/SkeletonUtils.js`)
- `utils/BufferGeometryUtils.js`
- `utils/SkeletonUtils.js`

They import `three` by name; `index.html` maps it to `./vendor/three.module.min.js` with an import map, so the game
and the add-ons share one copy of three.js. Used by `js/render/models.js` (optional models in
`assets/models/manifest.json`). After a three.js upgrade, replace these from the same release.
