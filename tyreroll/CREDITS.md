# Credits

Every third-party model, texture, sound, font, library or dataset in the game is listed here with its
licence before it is committed.

| What | Where in the repo | Source | Licence |
|---|---|---|---|
| three.js r187 (npm `three@0.187.0`) | `vendor/three.module.min.js`: the package's `build/three.module.js` and `build/three.core.js`, joined and minified into one file with esbuild 0.28.2 (`esbuild build/three.module.js --bundle --minify --format=esm --target=es2020`) on the development machine. Licence text in `vendor/three.LICENSE`. | https://github.com/mrdoob/three.js | MIT |
| three.js r187 add-ons (npm `three@0.187.0`) | `vendor/addons/loaders/GLTFLoader.js`, `vendor/addons/utils/BufferGeometryUtils.js`, `vendor/addons/utils/SkeletonUtils.js`: copied unchanged from the package's `examples/jsm/` (Clean-Slate M3; GLTFLoader loads the models in `assets/models/`, render/models.js). Same licence as the core, `vendor/three.LICENSE`. | https://github.com/mrdoob/three.js | MIT |
| Tyre Roll art pack (UI pictures, area postcards, icons, medals, badges, rarity stamps, coach cards, ground and tyre textures, sky pictures, plant, prop, decal and effect cut-outs, app icons) | `tyreroll/assets/ui/`, `tyreroll/assets/textures/`, `tyreroll/assets/manifest.json`, `tyreroll/icons/icon-192.png` and `icon-512.png`, the launcher icon in `tyreroll-android/src/main/res/`, `docs/play-store-listing/`: unpacked from `tyreroll_complete_assets.zip` and `tyreroll_ultimate_bundle.zip` on 2026-12-10. | Generated with Nano Banana 3 under the direction of the game's owner (the owner's statement, 2026-12-10). | The owner's own work, made with that tool and used under its terms; no third-party licence |
| Tyre Roll 3D models (five shed wheels: `wheel_ute_radial`, `wheel_tractor_lug`, `wheel_racing_slick`, `wheel_whitewall_cruiser`, `wheel_monster_mudder`; five props: `sheep`, `farm_ute`, `woolshed`, `torii_gate`, `road_cone`; glTF 2.0 binary, flat colours, no textures) | `tyreroll/assets/models/*.glb` and `tyreroll/assets/models/manifest.json`: unpacked unchanged from `tyreroll_3d_models.zip`, supplied by the game's owner on 2026-12-10. | Supplied by the game's owner; the bundle does not say how they were made. **To confirm with the owner** (asked in the 1.32 report). | The owner's own, as supplied; no third-party licence stated in the bundle |
| Tyre Roll sound pack (two music loops, eight spoken call-outs) | `tyreroll/assets/audio/`: from `tyreroll_ultimate_bundle.zip`, 2026-12-10. | Generated with Nano Banana 3 under the direction of the game's owner (the owner's statement, 2026-12-10, given for the asset bundles as a whole). | The owner's own work, made with that tool and used under its terms; no third-party licence |
| Tyre Roll NZ chase music (`music_nz_cruise.mp3`, `music_nz_overdrive.mp3`, `stinger_run_finish.mp3`) | `tyreroll/assets/audio/`: from `tyreroll_bugfix_and_adaptive_music.zip`, 2026-12-10. | Supplied by the game's owner in that bundle. The bundle does not say how they were made; recorded here as the owner's, like the earlier sound pack (not separately confirmed). | The owner's own, as supplied; no third-party licence stated |
| Tyre Roll Japan and Nepal chase music (`music_japan_cruise.mp3`, `music_japan_overdrive.mp3`, `music_nepal_cruise.mp3`, `music_nepal_overdrive.mp3`) | `tyreroll/assets/audio/`: from `tyreroll_all_fixes_and_music.zip`, 2026-12-10 (the NZ files and the stinger in it are byte-for-byte the ones already here). | Supplied by the game's owner in that bundle. The bundle does not say how they were made; recorded here as the owner's (not separately confirmed). | The owner's own, as supplied; no third-party licence stated |

Everything else in the game (the other models, and every model when the files above are not loaded; sound effects, the in-run music layers and stingers, and the textures not in the art pack) is generated
by the game's own code. That music is original: two tunes and seven short phrases written for this game as notes in `js/audio/songs.js` and played by
synthesised instruments in `js/audio/musicSynth.js`. No recording, sample or melody from any existing game or
song is used.

The picture `docs/research/awhitu-real-elevation.jpg` is drawn from LINZ elevation data
(sourced from the LINZ Data Service, licensed for reuse under CC BY 4.0; modified). It is a planning
picture and is not part of the game.
