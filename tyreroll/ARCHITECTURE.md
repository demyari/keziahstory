# Tyre Roll: Awhitu — architecture contract

A mobile-first 3D web game (also wrapped as an Android APK). Pick a tyre, pick a rim (or none),
pick a launch spot on an Awhitu Peninsula hill, flick it, and watch it go.

Plain ES modules, no build step, no network at runtime. Three.js r187 is vendored at
`vendor/three.module.min.js`; import it as `import * as THREE from '../vendor/three.module.min.js'`
(adjust relative path). No other dependencies.

## Units and axes

- SI everywhere: metres, kilograms, seconds, newtons, radians.
- Y is up. Gravity is `-9.81` on Y.
- The world spans x, z in [-1024, 1024] m. Sea level is y = 0.
- **Downhill runs toward -Z.** Launch sites sit near the summit at the +Z end (z ≈ 600..800,
  y ≈ 150..190 m). The hill falls through paddocks toward the Manukau Harbour shoreline
  around z ≈ -700, with water (y < 0) beyond. The Tasman (west coast) side is -X.
- Plain `{x, y, z}` objects or THREE.Vector3 are both fine in interfaces (only read .x/.y/.z).

## Performance budget (mid-range phone)

- Whole scene under ~250k triangles, under ~120 draw calls (use InstancedMesh for repeats).
- No shadow maps on the terrain beyond one cheap directional shadow (main.js decides); no post-processing.
- Physics runs on the CPU at a fixed 1 kHz substep for one tyre — keep per-substep work small,
  allocate nothing per substep (reuse scratch objects).

## Modules and who owns them

| File | Owner | Exports |
|---|---|---|
| `js/data/tyres.js` | physics agent | `TYRES`, `RIMS`, `buildWheelSpec(tyreId, rimId, sizeIndex)` |
| `js/physics/tyreBody.js` | physics agent | `class TyreBody` |
| `js/physics/collide.js` | physics agent | tyre vs collider primitives |
| `js/world/grounds.js` | terrain agent | `GROUNDS` material table |
| `js/world/terrain.js` | terrain agent | `class Terrain` |
| `js/world/props.js` (+ helpers) | props agent | `class Props` |
| `js/ui/*`, `js/audio/*`, `js/game/scoring.js` | ui agent | see below |
| `js/main.js`, `js/render/*`, `index.html` | integrator | game loop, camera, glue |

### Ground materials — `js/world/grounds.js`

```js
export const GROUNDS = {
  pasture:  { id:'pasture', name:'Pasture', mu: 0.55, rollRes: 0.06, restitution: 0.25, stiffness: 2.0e5, damping: 6e3, sinkage: 0.02, drag: 0, isWater:false, color:0x5f8f3a },
  // also: longGrass, mud, gravelRoad, sealedRoad, sand, rock, scrub (gorse/bush), water ...
};
```
Field meanings (physics reads these; terrain agent picks realistic values):
- `mu` Coulomb friction coefficient for rubber on that surface.
- `rollRes` extra rolling-resistance coefficient the ground adds (soft ground ≫ road).
- `restitution` ground bounciness contribution (0..1).
- `stiffness` (N/m per metre of contact) and `damping` (N·s/m): ground compliance in series with the tyre.
- `sinkage` metres the tyre sinks before the ground firms up (mud, sand).
- `drag` extra velocity-proportional resistance (long grass, scrub).
- `isWater` true → buoyancy + water drag instead of solid contact (sea, ponds).

### Terrain — `js/world/terrain.js`

```js
const terrain = new Terrain(seed?)       // deterministic, builds heightfield in < 400 ms on a phone
terrain.heightAt(x, z) -> number         // bilinear on the physics grid (<= 2 m spacing)
terrain.sample(x, z, out) -> out         // fills out.h, out.nx, out.ny, out.nz (unit normal), out.ground (a GROUNDS entry); no allocation
terrain.groundAt(x, z) -> GROUNDS entry
terrain.waterLevel                       // 0 (sea). terrain.sample returns ground=GROUNDS.water where h < waterLevel AND reports h = terrain height (the seabed); physics handles water surface at waterLevel.
terrain.mesh -> THREE.Object3D           // terrain + sea + distant scenery, vertex coloured, cheap material
terrain.launchSites -> [{ id, name, description, position:{x,y,z} (on ground), heading (rad, 0 = toward -Z), difficulty }]
terrain.features -> [{ type, name, ... }] // roads, streams, ponds, etc. for props/scoring to use
terrain.isRoad(x,z) etc. are optional helpers
```

### Props — `js/world/props.js`

```js
const props = new Props(terrain, seed?)
props.mesh -> THREE.Object3D             // fences, trees, sheep, cattle, bales, woolshed, troughs, letterbox ...
props.update(dt)                          // animates wire flex recovery, post lean, fleeing sheep etc. (called once per frame)
props.queryColliders(x, z, radius, outArray) -> count   // broad phase (spatial hash); fills outArray with colliders near (x,z)
props.reset()                             // restore fences/sheep after a run
```

Collider objects (plain objects, owned by props, read by physics):

```js
{ type:'cylinder', x, z, y0, y1, r,            // vertical: fence posts, tree trunks, power poles
  material:{ mu, restitution, stiffness, damping }, mass: Infinity | kg,
  kind:'post'|'tree'|'pole'|..., name, id,
  onContact(info) }                             // info: { force (N, scalar), impulse (N·s), point, normal, relSpeed, dt }
{ type:'box', cx, cy, cz, hx, hy, hz, yaw, ... }  // bales, trough, shed, ute, rocks (oriented around Y only)
{ type:'sphere', cx, cy, cz, r, ... }             // sheep / cattle bodies, round bales lying, boulders
{ type:'wire', ax, ay, az, bx, by, bz, ... }      // one fence wire span between two posts (thin)
```
- Colliders may move between frames (props updates their fields); physics treats them as static within a substep,
  except that `mass` finite means physics applies the reaction impulse to them by calling `onContact` and props moves them.
- Wires: physics computes the tyre's penetration into the (straight) wire segment, applies a spring force
  `F = c.stiffness * pen + c.damping * penRate` along the contact normal, and reports it via `onContact`.
  Props uses the force to deflect the wire visually (sag/bulge), push its posts (lean), and break it if
  `force > c.breakForce` (then sets `c.broken = true`; physics skips broken colliders).
  Tensioned No.8 wire: lateral stiffness ≈ 4T/L at mid-span (T ≈ 1–2 kN, L ≈ 4–5 m spacing) — so a fence catches and flings,
  rarely stops, a light tyre; a truck tyre flattens it.
- `onContact` may be called at every substep the contact persists; props should accumulate and act once per frame.

### Tyre physics — `js/data/tyres.js`, `js/physics/tyreBody.js`

```js
buildWheelSpec(tyreId, rimId, sizeIndex) -> spec
// spec: { name, outerRadius, width, sectionHeight, innerRadius (bead/rim radius), mass, tyreMass, rimMass,
//         inertia:{ axial, diametral }, radialStiffness, radialDamping, mu (rubber factor), rollingResistance,
//         hasRim, rimType, airPressureKPa, visual:{ treadPattern, sidewallColor, rimColor, rimStyle, spokes } }

const body = new TyreBody(spec)
body.reset(position, quaternion, linearVelocity, angularVelocity)
body.step(dt, terrain, props)            // integrates one frame (internally fixed 1 kHz substeps; cap 0.05 s per call)
body.position, body.quaternion (THREE.Vector3 / THREE.Quaternion), body.velocity, body.angularVelocity
body.axis                                 // world-space unit axle direction
body.state -> 'flying'|'rolling'|'sliding'|'wobbling'|'lying'|'floating'|'sunk'|'stopped'
body.onEvent = (type, data) => {}         // 'bounce' {height, speed, ground}, 'impact' {collider, impulse, speed},
                                          // 'splash' {speed}, 'groundChange' {ground}, 'stopped', 'toppled'
body.stats                                // live: distance (horizontal from launch), maxSpeed, maxHeightAboveGround, airTime, longestAir, bounces
```
Physics must produce: correct rolling acceleration on slopes (a = g·sinθ /(1 + I/(m R²))), bounces whose height scales with tyre
stiffness/pressure and ground restitution, gyroscopic precession (a leaning rolling tyre curves), wobble-and-fall when it slows,
lying flat and sliding to a stop, rolling resistance by ground and tyre, air drag, water buoyancy (tyre with no rim can float a while;
a heavy rimmed truck wheel sinks), and believable responses to fences/posts/trees/animals.

### UI, input, scoring, audio — `js/ui/*.js`, `js/game/scoring.js`, `js/audio/sfx.js`

- `js/ui/menu.js`: `class Menu` — DOM overlay. Screens: title → garage → launch site picker → aim/flick. The garage has
  five tabs, each with its picture: Tyre (type, tyre, size), Rim, Air (pressure), Lead (weights) and Shop; each tab
  says what is picked on it. Over the wheel, a spec sheet of bars with their numbers (bounce, roll, heft; size,
  width, weight, air). The Shop sells looks (`js/data/cosmetics.js`: 123 items in eight slots, priced by tier) with the credits in
  `js/game/wallet.js`. A tap tries a look on (the garage wheel shows it, nothing else does); Buy keeps it. The look
  travels in the selection (`selection.look`) and only ever reaches a wheel spec's `.visual` (`applyLook`, called by
  main.js `specFor`) and the effect colours (`lookItems`, worked out once a throw: fire and smoke in
  `js/game/mayhem.js`, trail and landing burst in main.js). Two players: `cleanSel` in `js/net/session.js` carries the
  look's non-stock items, checked against the catalogue (protocol 12). `?go=shop` opens the Shop; `?look=a,b` puts
  looks on a `?go=aim`/`?go=run` throw. The site picker shows a card for the chosen spot: what is there, the best score at it, and its
  bronze/silver/gold medals (`js/data/spotMedals.js`; each coin carries a letter, never colour alone).
  Emits callbacks: `onStart({ tyreId, sizeIndex, rimId, siteId })`; `onPlay()` lets main take the first Play straight
  to a throw (the first run, `js/game/learning.js`).
- The look (1.30, "workshop"): `css/game.css` ends with the workshop theme over the older glass rules. Panels are
  framed with `assets/ui/panel_frame.webp` (CSS 9-slice), main buttons are `btn_primary.webp` plates and the rest
  `btn_secondary.webp` pills, with the insets from `assets/manifest.json` (a test keeps them equal). `js/ui/art.js`
  lists the pictures (places, garage tabs, grips, medals); `dom.js medalCoin()` draws a medal with its letter, and
  `dom.js bindPressFeedback()` gives every button its 2 px press and, through `haptics.play('press')`, a tick.
- `js/ui/flick.js`: `class FlickInput(element)` — swipe-up gesture (touch + mouse). Measures swipe speed/direction/curve →
  `{ power 0..1, aimYaw (rad), spin (topspin/backspin -1..1), lean (rad) }`. Also a power meter mode for accessibility.
  Keeps the player's throw count: for the first `LEARN_THROWS` throws only the swipe and its hints show; then loft,
  spin and the ways to hold it arrive, with a note and a sound. Players from builds before the count are past it.
- `js/ui/hud.js`: `class Hud` — live speed (km/h), distance, height, air time, what it just hit; end-of-run result card with
  score breakdown and best scores (localStorage, wrapped in try/catch); buttons: replay same, change tyre, change site.
  The card counts the score up, leads with the three best moments (`highlights.js topMoments`: records first, then
  points) with every line one tap away, bursts records and rare feats in (`highlights.js revealPlan`, at most three
  bursts a second), stamps a personal best and a spot medal, and offers "Share picture" (`hud.onShare`).
- `js/ui/sharePic.js`: the share picture (the hill as the throw ended, score, spot, tyre, best moments, stamp) and how
  it is sent: the app's `TyreShare` bridge (Android share sheet: `tyreroll-android` `ShareBridge.kt` and a read-only
  `PictureProvider.kt`, no androidx), else Web Share with a file, else a download.
- `js/game/learning.js`: the first-run rules (pure): which aim screen a throw count gets, the first Play's tyre and spot.
- `js/data/spotMedals.js`: medal scores per spot, measured with `tools/spot-scores.cjs`, which throws random tyres
  through the game itself (`__tyre.startAim`, `launch`, `playOut`) in headless Chromium.
- `js/game/scoring.js`: `class Scoring` — consumes body events/stats + impacts → points: distance, max height, longest air, bounces,
  things hit (fence wire twang, post snapped, sheep bowled, woolshed, ute, letterbox…), splash into harbour bonus,
  multipliers for heavier/odd choices. Pure logic, unit-testable in Node.
- `js/game/runEnd.js`: `class RunEnd` (1.25) — after the first 20 s, a tyre slower than 4 m/s for 4 s has run out of puff
  and the run is called ('Out of puff' and a bell). `runEnds` in main.js (shared by the frame loop and `playOut`) and the
  planners' `tools/lib/throws.mjs` both use it, so what the planners plan for is where runs end in the game.
- `js/audio/sfx.js`: WebAudio-synthesised sounds only (no files). Two kinds:
  - *Loops* (rolling, tread, wind) are real-time: `rolling(speed, groundId, airborne, radius)` and `wind(speed)` each frame,
    placed by `tyreAt(x, y, z)`.
  - *One-shots* are recipes in the `RECIPES` table (a few tones and noise bursts each, with `gap`, `poly`, `prio`, the
    intensities to render and how many variants). Each is rendered once into an `AudioBuffer` by an
    `OfflineAudioContext` (`warm('core')` at start-up, the rest on first use) and played through one of 16 voices
    (gain + stereo panner). A sound not yet in memory, or on a WebView that cannot render offline, is played as the live
    recipe instead, so nothing is ever silent for that reason. When all voices are busy the oldest of the least
    important is cut; a more important sound is never cut for a lesser one. Recipes playing live do not hold a voice:
    they have their own count (`MAX_LIVE`), and a big moment is always let through.
  - *Place*: `listener(x, y, z, rightX, rightZ)` each frame (main.js `placeEar()`: on the line from the tyre to the
    camera, at most 8 m from the tyre), then `sfx.at(x, y, z)` before the sounds of an event and `sfx.here()` after.
    Full volume within 10 m, half per doubling of distance, not started beyond about 250 m (big bangs always are).
  - *Staying alive*: `ensureRunning()` on every gesture, visibility change, network message and a 1 s watchdog; a
    sound asked for while the context is suspended waits 0.3 s. `report()` and `stats` feed the diagnostics panel:
    nothing is dropped silently.
  - `tools/audio-check.cjs` measures every sound in real Chromium (`--bank` for the rendered ones).
- **Music** (`js/audio/songs.js`, `musicSynth.js`, `musicDirector.js`, `music.js`). Original tunes, made by the
  game's own code, and (1.30) two recorded beds that take their place once decoded (see *Recorded beds* below).
  - *The tunes are data* (`songs.js`): notes as text, a bar a string, 16 steps to the bar. Two tunes: `menu`
    ("Smoko", 100 a minute, three layers: rhythm, chords, a whistler) and `roll` ("Down the Hill", 150 a minute,
    six layers: drums, bass, the rest of the kit, organ, lead, "mayhem"), and seven stingers (the throw, an
    orchestra hit, sheep, a slide whistle, and three endings). Tempos are chosen so a step is a whole number of
    samples. Tests check that every bar adds up and that every note belongs to the chord under it.
  - *The band* (`musicSynth.js`): every instrument is oscillators, noise and filters in an `OfflineAudioContext`.
    Each layer is rendered once at 24 kHz mono, exactly as long as its tune, with 1.5 s of tail folded back onto
    its start so the loop has no seam. A layer says how loud it is as an average (`level`) or, for drums, as its
    loudest moment (`peak`). About 15 MB of memory in all; one layer is rendered at a time, the waiting tune first.
  - *The director* (`musicDirector.js`, no Web Audio, tested in Node): told the scene (`title`, `menu`, `aim`,
    `roll`) and the tyre's speed, air, fire and water every frame, and poked by `bump(kind)` when something
    happens. It decides which layers are in (an excitement value from speed and events, smoothed, with two
    thresholds a layer so nothing flickers), the tune's speed (up to 5%, 7% on fire, in steps), two filters (thin
    in the air, muffled under water), and stingers placed on the next half beat and moved to the chord of the
    moment. It hands `music.js` a short list of things to do at exact times; its command objects are reused.
    `RateClock` knows exactly where the tune is while its speed is changing.
  - *Playing* (`music.js`): all layers of a tune are looping buffer sources started at the same instant, each
    through its own gain and pan, then a bus (dipped under an explosion), the two filters, the music volume, and
    into the sound engine's master: mute, master volume, the speaker filter and the compressor apply to music too.
    A layer still being rendered when its tune starts joins at the place and speed the others have reached. A new
    AudioContext (Android closed the old one) starts the tune again on it; a hidden page is silent at once. Music
    volume 0 means none is rendered. `report()` feeds the diagnostics panel.
  - *The game's side* (`main.js`): `musicScene()` maps the game's state to a scene (watching the other player's
    tyre counts as rolling), `musicFor()` turns hill events into bumps for thrower and watcher alike, and
    `music.finish()` plays the ending: a fanfare for a best (or a win), "shave and a haircut" for an ordinary run,
    a sad trombone for nothing scored (or a loss). Setting `music` (full, half, off) is on the title screen;
    `?music=0..1` and `__tyre.setMusic` for checks.
  - `tools/music-check.cjs` renders and measures all of it in real Chromium and writes listening files.
  - *Recorded beds* (1.30): `assets/audio/music_garage_menu.mp3` (menus) and `music_hillside_run.mp3` (runs),
    from the manifest, are fetched and decoded on the engine's context when the music is on. A tune with a decoded bed
    plays it as one loop (`BED_GAIN` brings it to the band's level; the director's layers and tempo changes do not
    apply to it, its filters, ducks, stingers and endings do). A bed that arrives while the band is playing that tune
    cross-fades in; the band then stops making that tune. A bed that cannot be had (offline with the file missing, no
    decoder, Node) leaves the band's tune playing, and `report().beds` says why.
  - *Voice callouts* (1.30): `js/audio/callouts.js` (pure, tested in Node) decides which recorded line is said
    for what: a hard throw, a fence, a letterbox, a sheep hit or near miss, big air, a high score or a gold medal.
    After any line nothing more is said for 6 s. `js/audio/voice.js` decodes the clips (`assets/audio/callout_*.mp3`)
    and plays them through the master, dipping the music under each. Setting `voice` (on, off).

All DOM/CSS: mobile-first, portrait and landscape, safe-area insets, big touch targets, 16 px min gutters.

### Pictures, Android and Play Games (1.30)

- **Asset loader** (`js/render/assets.js`): `assets/manifest.json` lists every picture and sound. Textures load with
  the right colour space and wrapping; anything missing (or Node) gets a procedural stand-in.
  `averageColour(tex)` lets a shader use a photo as detail (divided by its own mean) without changing the palette.
- **Ground** (`world/terrain/groundMaterial.js`, `render/biomes.js`): four biomes, each with grass, an alternative
  (iron sand, cobbles, slate) and gravel, splatted at two scales.
- **Sky** (`render/sky.js`): an equirect sky picture per biome, with its horizon tint lent to the fog.
- **Tyres** (`data/treadArt.js`, `render/wheelMesh.js`): tread albedo and normal maps and a moulded sidewall, chosen
  by the Tread cosmetic slot.
- **Trim sheet** (`render/trim.js`): corrugated iron, timber and painted bands on buildings, fences and ramps
  (world-space, `textureGrad`).
- **Cut-outs**: replaced in 1.31 by 3D scenery (`render/scenery3d.js`): low-poly plants and roadside things, instanced.
- **glTF models** (1.32; `assets/models/manifest.json`, `render/models.js`, `render/modelKit.js`,
  `world/props/modelGeo.js`):
  - Loading: boot loads every model with three's vendored GLTFLoader while the hill is made, and waits for it (up to
    6 s) before the props. Under Node, with `?models=0`, or when a file fails, nothing is loaded and everything is
    built in code as before.
  - Materials: the models' PBR materials are dropped. Each part's base colour becomes a vertex colour on the game's
    own Lambert/Phong materials, so models sit in the stylised light and each kind of prop stays one draw call.
  - Fitting: models are turned a quarter turn (+Z in the files, +X in the game) and fitted onto the game's own boxes.
    The sheep and cones are scaled evenly to the built-in length or height. The utes and woolshed are fitted to their
    colliders axis by axis. The torii's posts land on the collider posts. No collider changes (`tests/models.test.mjs`
    builds whole areas with and without the models and compares every collider).
  - Wheels: the five shed wheels (`data/tyres.js` `GARAGE_WHEEL_MODELS`, on their own rims only) are scaled by the
    user's rule (`modelKit.wheelScale`: spec.width / sectionWidth along the axle, spec.outerRadius / outerRadius
    across it) and squash on the ground through `aDef` worked out from their own rubber. A bought tread pattern or
    words switches back to the built-in wheel, which can show them; colour looks go on the model.
  - Sheep level of detail: the herd uses a lighter copy (vertex clustering, 420 triangles). Up to 24 sheep within
    45 m of the eye use the whole model, in a second instanced mesh (`AnimalSystem._lod`).
- **Decals**:
  - skid marks in `render/tracks.js`;
  - the bullseye on the target marker;
  - scrolling chevrons on the aim path (`game/predict.js`).
- **Particles** (`render/particles.js`): a 4 x 4 atlas holding the effect sprites.
- **Camera** (`cameraRig.js` `chaseFov`): the field of view widens above 22 m/s.
- **Resolution** (`game/graphics.js` `AutoRes`): the pixel ratio follows a rolling 2 s frame time, between 0.85 and
  `min(dpr, 2)`. `?autores=0` turns it off; `tools/capture.cjs` always does.
- **Android** (`tyreroll-android`):
  - `AndroidBridge.kt` is window.AndroidBridge: `hapticTick`, `hapticLaunch` and `hapticImpact(0..1)`, using
    VibrationEffect, with Composition primitives on Android 11 and later.
    - `game/haptics.js` prefers it, falls back to TyreHaptics, and never uses `navigator.vibrate`.
    - Hits are felt in proportion to their impulse (`timeFx.js` `impactBuzz`).
  - When hidden, or when the app pauses, the AudioContext is suspended (`sfx.setVisible(false)`).
  - The app runs edge to edge, into the display cutout.
  - The adaptive icon is in `mipmap-anydpi-v26`.
  - Nothing flashes before the game draws: window, WebView and page all start in the loading picture's colour.
- **Play Games** (`game/gameServices.js`, `GameServices.kt`): optional.
  - Built in only with `-PplayGames=true -Pandroid.useAndroidX=true`, and used only once `game_services_project_id` is set.
  - It does a silent sign-in, sends each spot's leaderboard score, unlocks medal achievements, and keeps the cloud
    save of the progress code.
  - Release signing reads the gitignored `keystore.properties`.
  - Both are described in `docs/play-store-listing/README.md`.

---

# Pass 2 contract (throwing, deformation, ground detail)

Player feedback driving this pass: the tyre clips into the ground; ground types are hard to tell apart (wants proper
grass and visible deformation); rolling/bouncing and rubber behaviour (with/without rim) don't feel right yet; and the
tyre should be *thrown*, with the player choosing its orientation.

## Light and shadows: `js/render/light.js`, `js/render/sky.js`, `js/render/bakedShadow.js`

The light story is in `docs/ART-BIBLE.md`. `light.js` (pure) works out the sky light probe and the colour grade, which
goes into three.js's tone-mapping chunk. `bakedShadow.js` bakes the sun's shadows over the whole map when a hill is
built (`main.js` `bakeWorld`): a hill pass traced over the height grid, then the standing props' shadows tile by tile
(depth from the sun on layer 3, then a mask pass at 0.5 m per texel). Receivers patch the sun's shadow line in
`lights_fragment_begin` (`receiveBaked`); the live shadow map still follows the tyre. Prop events mark tiles to bake
again; `Props.onReset` puts back what was baked broken. `__tyre.baked.peek('hill' | 'obj', n, rect)` reads a mask back.

Effects: `particles.js` keeps the particles as plain arrays (`ParticleSim`, no DOM, tested in Node) and draws the live ones,
packed at the front, as instanced quads with premultiplied blending (glow adds, cover hides, one draw). `flashLights.js`
adds four light slots to every lit built-in material by patching `lights_pars_begin` and `lights_fragment_begin` once at
start; the slots are a shared `Float32Array` (three.js copies Vector uniforms per material but not typed arrays).
`main.js` compiles the particle shader behind the loading screen (hidden meshes are skipped by `renderer.compile`).

Models up close (graphics stage D):
- Buildings: `scenery.js` `StaticBuilder` builds every building into the one static mesh with helpers that work in a
  wall's own frame (`sub`, `wallsOf`): `corr`/`corrPlane` (ridged iron, with an underside), `lap` (weatherboards),
  `window`, `door`, `eaves`; `buildings.js` uses them per area (`ROOF` kinds). `GeoBuilder.fxSet(shine, glow)` adds a
  per-vertex `aFx` (vec2) once anything shines or glows; the mesh is then drawn with `util.js` `buildingMaterial()`, a
  Phong whose specular is scaled by `aFx.x` (so plain surfaces are Lambert) and whose emissive is `aFx.y` times
  `buildingGlow.value` (`props.setNight`). `WreckSystem` zeroes a fallen building's glow and `reset` puts it back.
- Cars: `carModels.js` builds a close model (paint, glass, lamps; `MeshStandardMaterial`) and a far one beside the
  middle model; `traffic.js` `_lod` picks by distance from `props.eye` (`NEAR_M`, `FAR_M`, a few metres either way
  before it changes back). On a wreck `crumple` dents a copy of the close model; a crushed car stays crushed.
- Reflections: `render/envMap.js` `SkyEnv` makes a small PMREM of the sky dome (again on a look change or night);
  `shine(material)` removes the diffuse light the env map would also add, so it only reflects.
- Debris: `debris.js` `KINDS` (chunk, shard, plank, sheet, ...) with a shape each; `kindOfColour` picks one when the
  caller does not name it.
- Ground marks: `render/groundMarks.js` `GroundMarks` lays each mark as a small polar grid on `terrain.heightAt`, with a
  ragged soft edge and a depth bias toward the eye; `Mayhem.splat` uses it.

## Camera and settings: `js/render/cameraRig.js`, `js/game/settings.js`

- `CameraRig` has three follow modes (hilltop, chase, drone) and the aim pose. Every eased value goes through
  `ease(x, from, to, rate, dt)` (`easeVec` for a vector, written out in one piece so that it leaves no garbage): the
  exact answer of `x' = rate * (target - x)` for a target that moved in a straight line during the frame. That makes
  the trail behind a rolling tyre the same at any frame rate and steady when frame times are uneven
  (`tests/camera.test.mjs`). `RATE` holds the per-second rates.
- A teleport calls `rig.snap(body, radius)`: the camera cuts to where it would settle and nothing is left to ease out.
  Never use a large `dt` to fake a cut.
- Starting to chase is always a clean cut (the camera button, the throw, a change of followed tyre, coming back from a
  menu or the aim view): the chase camera is held within a few metres of the tyre, so easing into it from elsewhere
  would cut the position and leave the aim and zoom easing. The hilltop and drone cameras glide into place. A frame
  whose tyre position is not a finite number is skipped.
- Shake is "trauma" (0 to 1). Game events call `addShake(a)`: `a` is a share of full shake (`SHAKE.full` = 1.2 and
  over is full) and hits add up as shake. `addTrauma(0..1)` adds trauma directly (the setting's preview). It drains at
  `SHAKE.decay` per second of wall-clock time (`follow(dt, body, radius, realDt)`; `realDt` comes from the frame time
  before the 50 ms clamp, capped at 0.25 s), and the shake is trauma squared times the player's setting. It only turns
  the camera, after the follow has placed it, by summed sines (no randomness), sized as a share of the field of view
  so it reads the same zoomed in. It never reads or writes anything but the camera. While a menu is up (`idle()`)
  `addShake` does nothing and a run's shake is dropped: the hill carries on behind the menu.
- `settings.js` keeps the player's settings as one versioned record (`tyreroll.settings`); every value read from
  storage is range-checked, and a phone that asks for reduced motion starts with shake off. **Only settings the
  player has chosen are stored** (`setSetting` merges one field into the stored record), so an untouched setting
  keeps following the defaults. Add a setting by adding a line to `FIELDS`. Hooks: `?shake=0..1` (not stored; parsed
  by `settingFromText`), `__tyre.settings`, `__tyre.setShake(v)`. `tools/capture.cjs` runs with `shake=0` unless told
  otherwise, so the same moment is the same picture.

## Two-player — `js/net/*`, and the `mp*` / `ghost*` functions in `js/main.js`

Single-player never touches any of this. Every message carries `pv` (`PROTOCOL` in `session.js`, now 11) and every
field read from the network is range-checked before use (`playout.js` `cleanSample`, `cleanEvent`, `propSync.js`
`clean*`). Every event, state and bundle also carries the round it belongs to (`r`); one from another round is
counted (`stats.stale`) and not acted on.

- `session.js`: lobby, turns, the reliable and unreliable paths (`sendEvent`, `sendState`); transports under it
  (`transport.js`, `internet.js`, `mqtt.js`).
- `playout.js`: the watcher's side of a tyre. `Playout` takes sender-stamped position samples and draws a Hermite
  curve through them a little in the past (the delay follows how uneven the link has been). `EventQueue` holds
  time-stamped events and plays each when the delayed picture reaches its moment; kinds `h x c o` must happen even if
  late, the rest (thuds, animal and plane places) are dropped when stale. When the queue is full, one of "the rest"
  makes way first; a must-happen event is never turned away for one of those, and the queue grows up to a hard cap
  (8 times its size). Past the cap the furthest-future event makes way and is counted in `stats.lost`, which the
  diagnostics panel flags.
- Taking turns, the picture is a **recording** (`Playout.configure(link, true)`, `LINK.*.turns`). Nobody is waiting
  on the watcher, so it gives up being nearly live in exchange for playing everything: states travel `pack` at a time
  on the must-arrive path, together with the events of that stretch (`Session.sendState(s, pack, sendMs)` and
  `sendEvent`, one message `sb {r, b, e}`; 30 samples a second phone to phone, 15 through the relay, 5 to 10 messages
  a second however busy the hill is; a bundle is also closed by time, so a phone with long frames does not hold it
  back; any other must-arrive message flushes the bundle first, so nothing overtakes it). The clock never snaps and
  never runs more than 6% fast while the tyre moves (quickly while it is still), and when the link stalls the picture
  is `held` on the last update and carries on from there, further behind. Nothing is extrapolated, no sample is
  dropped before it is played, and events are never "too late" (`EventQueue.play(k, Infinity)`, `limit(4096)`). The
  HUD's distance, score, aim and ground come out of the playout with the picture (`out.d/sc/a/g`).
  - The one thing not played out is time in which the thrower's own page stood still. A sample carries the clock (`k`)
    and the game time (`sk`, at most 50 ms a frame); where `k` ran more than `STOPPED_MS` (200) further than `sk`
    between two samples, the picture holds on the first (as their screen did), the hold is cut short if the recording
    is behind its target, and the game time that did pass is played at true speed at the end of the stretch. Without
    this a 5 s glance at another app left the recording 4.6 s behind for the rest of the go.
  - No two samples share a stamp (`nextStamp`): the last moving one and the "stopped" one are made in the same frame.
  - Because the news that their tyre stopped (`done {k}`) outruns the recording, `turnGate.js` holds what follows
    (`onTurn`, `onBothDone`, `onStartAim`, `onNext`, and the session ending, wrapped by `gated()` in `main.js`) until
    the recording reaches `k`, with a limit so it can never wait for ever. The limit is counted in frames drawn (at
    most 250 ms each, like the recording's own clock): while this phone draws nothing the recording gets no nearer.
    Where the recording is comes from `Playout.where()`, which before the first frame of a round is the start of what
    has arrived.
  - A recording begins at the first sample it holds, however late the watcher's first frame is, and it never
    refuses a sample for being "stamped ahead" (that check is for the live picture: on the in-order path it is simply
    the next sample, after a stop that happened while the link was quiet). `stats.skippedMs` counts any of the
    sender's time it passed over that was not a stop; it should stay 0 and `tools/mp-check.cjs` fails on it.
  - The round changes hands by a handshake. Each game calls `Session.scoresShown()` when the scores go up
    (`mpShowResults`) and `Session.frame(dt)` every frame; after `CARD_MS` (2.5 s) of frames drawn the session says
    `seen`. The host's `next()` returns false and waits (`onNextWaiting`) until the other phone has said
    so, or `NEXT_WAIT_MS` (35 s) has passed since the scores. Should a `start` or `next` still reach a phone that has
    not shown the scores, `Session._dispatch` keeps it and everything after it (chat and `bye` excepted, at most
    `HELD_MAX` messages), and `seen()` lets them through in order: a new round is never fed into the old recording.
    What arrives is range-checked in `Session._handle`: `done` numbers, a `start` only for the next round with a
    known-shaped spot and two cleaned tyre choices, `unready` only in the tyre shed.
  Both at once still uses the live picture (and the same handshake).
- `propSync.js` (taking turns only): what the thrower's tyre did to the hill.
  - `ContactTap` (thrower): `TyreBody.onPropContact` feeds it every 1 ms substep in contact; per collider it adds up
    impulse, peak force, deepest dent, last point; `take()` once per send tick gives flat 16-number records.
  - `replayContacts` (watcher): each record goes through that collider's own `onContact` as one square pulse, so wires
    twang and drums rock, after checking the point is within 3 m of the local collider, on the hill at all (`HILL`,
    `HIGH`), and within 20 m of where the watched tyre is drawn. A contact played late is checked against where the
    tyre was drawn at that time, looked up in a `Trail` (a ring of 128 drawn places at least 30 ms apart, straight
    lines between them except across a jump of 30 m or more, such as a cave): the sender's time stamp cannot widen
    the check. A contact later than 2 s, or late with no trail, is refused. A contact also cannot fetch a thing from
    far away: if the animal or loose thing is more than 40 m (`FETCH`) from where the message puts it, the record is
    refused. A record that fails is counted as refused and nothing is shown for it. `main.js` keeps the trail
    (`ghostAt.trail`, pushed in `ghostUpdate`, cleared where the watched tyre's playout is reset).
  - Outcomes: `outcomeOf(type, data)` turns the thrower's prop events into `{e:'o', ty, id, w?, a?}` messages and
    `applyOutcome` calls the matching `force*` method on the watcher's hill. Kinds (`KINDS`): `w` wire, `p` post,
    `g` gate, `t` tree, `a` animal burst, `s` stuff (`w` = smash, boom, squash, topple, zone, jack; a jack-knife sends
    which way it folded), `e` extras (`plane` down with where on its loop and which way, balloon `pop` or `loose`),
    `f` a fire item lit (`id` is its number in `fire.items`, from 1), `b` an animal alight, `r` an animal roasted.
    What follows by the clock from a told outcome (a fire burning down to charred, the plane falling, a fuse) is not
    sent: both phones run the same timers.
  - `hillEvent(props, ev, run, tyre, stats, lateMs)` is the one way in for events from the other phone: contacts,
    animal places and the plane's place (`{e:'f', s}`, its fraction round its loop, sent with position updates) are
    acted on only while a run is being watched; outcomes always.
  - `props.puppet` is true while watching a run, **and on the second thrower's phone until they let go**
    (`prepareRound(sel, keep)` to `release()`), so the aftermath of the first throw is still told, not decided, while
    they aim. While it is true **nothing on the hill decides a breakage, a fire or a plane crash by itself**: it waits
    to be told. Events caused by a told outcome carry `data.told` and are heard and seen but never scored.
  - Whose doing it is: a fire item or animal lit by being told carries `ns` ("no score"), and so does anything it
    spreads to. So does a loose thing blown up or pushed over by being told, whatever its blast throws, lights the
    fuse of or knocks off a stack, whatever a toppling thing lands on (animals included), and the plane brought down
    by being told (the fire its wreck starts is passed `from` the plane).
    `props.disownFires()` (called when the second thrower lets go) marks everything still playing out the same way:
    fires, burning animals, loose things with a lit fuse, still moving or still toppling, the plane on its way down. The first
    thrower's aftermath then scores nothing for the second. A real touch by this player's own tyre makes a loose
    thing theirs again. An explosion this phone is told about lights nothing by itself (what caught is told).
  - Animal positions ride on position updates (`m.an`) and lead the watcher's animals (`animals.steer`), only within
    120 m of the watched tyre.
  - Collider ids are the build order of the hill (`props.colliders[id - 1]`), identical on both phones for the same
    deal. `propState.js` `brokenOn(props)` lists what is broken, for tests and `__tyre.hill()`.
- Not synced (decided locally on the watcher from the replayed contacts): knocks, bends and bounces of loose things,
  how burning animals run (what they set alight is told), animal behaviour other than position. Known gaps: a
  contact that arrives more than 2 s late is not felt (what broke still arrives as an outcome); the glue in `main.js`
  (told mode on the second thrower's phone until they let go, the trail, sending the plane's place) has no Node test
  and is covered only by `tools/mp-check.cjs`; `mayhem.js` turns its scorch marks and colours its sparks with
  `Math.random` (looks only, so they differ between the phones). Fuses and things knocked off a stack use the hill's
  seeded generator.
  The both-at-once mode does not sync the hill at all.
- `tools/mp-check.cjs` plays two real pages against each other over a simulated bad link and compares the two hills.

## Throwing (physics agent owns `js/physics/throw.js` + TyreBody; UI agent owns `js/ui/flick.js`)

Throw parameters (one plain object, used live for the preview pose and at release):

```js
{ power,      // 0..1 of what a person can give THIS wheel (see throwLimits)
  aimYaw,     // rad, added to site.heading; + = left (THREE yaw)
  loft,       // rad elevation of the release velocity: 0 = along the ground (a bowl/shove), up to limits.maxLoft
  tilt,       // rad, -PI/2..PI/2: 0 = upright wheel (axle horizontal); ±PI/2 = flat like a frisbee/discus. Sign: + = top tilted right
  yawOffset,  // rad, -PI/2..PI/2: 0 = wheel plane along the throw direction (rolls on landing); ±PI/2 = broadside
  spin,       // -1..1 about the axle: + = topspin (rolling forward), - = backspin; scaled by limits.maxSpin
  style }     // id of the preset the UI started from: 'roll' | 'lob' | 'frisbee' | 'tumble' | 'custom' (informational)
```

```js
// js/physics/throw.js
throwLimits(spec) -> { maxSpeed (m/s at power 1), maxLoft (rad), releaseHeight (m, wheel centre above ground at release),
                       canLift (bool: light enough to pick up and lob), maxSpin (rad/s), note (short player-facing text
                       e.g. "102 kg: too heavy to lob, you can only shove it") }
throwPose(spec, params, site, terrain, out) -> out { position: Vector3, quaternion: Quaternion }  // the held pose before release
body.applyThrow(params + { position: site.position, heading: site.heading, terrain }) -> { speed, loft, releaseHeight }
```
Human limits should be realistic: what one adult can do with a wheel of that mass and size (energy/impulse limited,
release height and loft drop with mass; a 250 kg tractor tyre can only be tipped off its stand and shoved).
`applyLaunch` stays for tests/simulator.

UI: `FlickInput` gains presets + fine controls for tilt / yawOffset / loft / spin, and
`onPose(params)` (live while adjusting, so main can pose the held 3D wheel with `throwPose`) and
`onThrow(params)` at release (`onFlick` kept as an alias until main switches). `flick.setLimits(limits, spec)` lets the UI
show the limits and the note.

## Contact + deformation outputs (physics agent) → wheel renderer (wheel agent)

```js
body.contact = { active (bool), deflection (m, tyre radial compression at the main ground contact), sink (m, depth into soft ground),
                 nx, ny, nz (ground normal), px, py, pz (contact point on the ground surface), force (N) }   // updated every step, no allocation
body.oval    // signed dimensionless amplitude of the carcass's first ovalisation mode (0 for a rigid/rimmed wheel; a bare tyre
             // rings after impacts: + = squashed along body.ovalAxis (world unit vector), wider across it)
```

```js
// js/render/wheelMesh.js (wheel agent)
buildWheelMesh(spec) -> THREE.Group            // axle = local +Y, as before
updateWheelDeform(group, { active, px, py, pz, nx, ny, nz, bulge?, oval?, ovalAxis? })
   // vertex-shader deformation: vertices below the world-space ground plane are flattened onto it and the sidewall bulges;
   // oval squashes the whole carcass along ovalAxis. Called by main every frame; must be cheap; `active:false` = no deformation.
disposeWheel(group)
```

## Ground detail (terrain agent) and vegetation (grass agent)

```js
terrain.setFocus(x, z)        // per frame: keeps a detail patch (physics-grid resolution, radius >= 48 m) centred near (x,z) whose
                              // surface is EXACTLY the physics surface (heightAt), blended to the coarse mesh at its rim.
// js/render/grass.js
new Grass(terrain, opts?)  .mesh  .update(dt, time, focus {x,y,z}, tyre { position, radius, width, speed, onGround } | null)
   // instanced tufts within ~40 m of the focus, on terrain.heightAt, styled per ground type; wind sway; bends/flattens under the tyre
// js/render/tracks.js
new Tracks(terrain)  .mesh  .addPoint(x, z, width, ground, strength 0..1)  .clear()
   // a ribbon draped on the ground along where the tyre has rolled/landed: flattened grass, mud ruts, sand grooves
```
Budget for pass 2 additions: grass + tracks ≤ 60k triangles and ≤ 4 draw calls; detail patch ≤ 20k triangles, ≤ 2 draw calls.

## Settings, the Shed studio, the career and the chase music (1.33)

- **Settings can never trap** (`ui/settingsModal.js`, `tests/settingsModal.test.mjs`):
  - Every setting runs inside `guard`, which logs `[Settings]` and carries on.
  - The state to go back to is the real game state (`RETURN_STATES`), never "SETTINGS".
  - Four ways out (✕, backdrop, Escape, Android Back) all end in `forceClose`. It hides the card, makes one closing
    sound, resumes a paused run, and hands the touch layer the mode for the state the game is in *now*.
  - If the card cannot be built at all, the modal closes itself.
- **Shed sky studio** (`world/shellProps.js` `STUDIO`):
  - The Shed's workbench and camera move to (0, 600, 0) with `camera.near` 0.08, above every map.
  - The world's props are hidden while it is open, so no hill or wall can come between the camera and the tyre.
  - `leaveStudio` puts everything back. The `career` capture checks it from Toll Road.
- **Progression** (`game/progression.js`, Release Phase 2): no ranks, missions, Rank Road or sandbox. Every area,
  spot, tyre family (`SHED_TYRES`: all 18 plus the whitewall preset), size and rim (the bare tyre included) is free and
  open from the first boot; `unlocked()` is always true. Saved under `tyreroll_career_v3`: the equipped tyre and rims,
  throws, bests, the best score at each spot and medal counts (`recordThrow`). An old v1 career keeps its tyre, rims
  and throw count. Lug-Nuts buy looks only: `canAffordCosmetic(wallet)` lights the Shed's dot, and the top-left pill
  is the Lug-Nut count (a tap opens the Shed on Looks). `creditsFor` pays a medal bonus (4 / 8 / 15) and 10 for a
  daily throw on top of the throw's own pay.
- **Chase music** (`audio/musicDirector.js`, `audio/music.js`, `audio/songs.js`, `audio/musicScene.js`):
  - On the pad: the roll tune plays low-passed at 550 Hz and half volume (the tiptoe).
  - Rolling:
    - The NZ cruise bed plays below 16 m/s.
    - The overdrive bed crossfades in at 16 m/s, or at a combo of 3, and the rate rises 1.00 → 1.18 by 38 m/s.
    - Big air (over 0.35 s) muffles to 600 Hz and drops the drums. The landing slams back to 20 kHz with a crash.
  - Endings:
    - A medal or a best plays `stinger_run_finish.mp3`.
    - A dud (under 40 m, nothing scored, or a dead stop against a wall or building) slows the record to 0.55× in
      0.45 s, then fades.
  - Kumano and Ghandruk have their own synthesised chase tunes ("Kumano Dash", "Ghandruk Gallop"). They are made
    only when the game goes there, ahead of anything else waiting.

## Plumb-level props, the movable ramp and the country beds (1.34)

- **Benches** (`world/terrain/bench.js`, `Terrain.gradePad`):
  - Every building, shed and parked vehicle stands level (pitch and roll 0) on a cut-and-fill bench graded into the
    2 m height grid before the terrain mesh is built. `main.js` builds the props first for this reason.
  - The bench is the footprint plus 3 m, then a 2.5–4 m quintic apron easing into a bank no steeper than the cap
    (0.7, or 1.5 × the hill's own slope on steep ground), for at most 26 m.
  - Left alone: roads and water (except right under the thing), launch spots (12 m), planted trees (`padKeep`) and
    earlier benches. Within 4 m of anything kept the ground does not move; past that the cut grows by at most the cap
    per metre, so nothing is left on a ridge or under a step.
  - Parked things whose bench would reach a road are moved off it, a metre at a time, up to 8 m (`roadUnder`). Toll
    booths stand in the road on purpose.
  - The bench is gravel with the micro-relief taken off; its apron is tinted toward clay (`padAt`, `surface.js`).
  - `ungrade()` puts the hill back, so a second set of props built on the same terrain (the tests' two phones) starts
    from the same ground.
- **Footings** (`world/props/footing.js`): timber buildings stand on stilts to 0.35 m below the ground, X-braced where
  a stilt is over 1.1 m; stone ones on a plinth to 0.5 m below the lowest ground under them; steps and sheep ramps
  reach the ground. Each records itself in `props.placements`.
- **Traffic** follows the road's pitch only (roll 0) and no bumper dips into the road. Where a road falls across a
  bend, the downhill wheels stand off it by that fall. A box coming down over a tyre (normal up) never counts as the
  tyre hitting it.
- **Fences**: posts plumb, sunk `EMBED` 0.25 m, re-seated after every bench is cut; wires follow the slope.
- **Checking it**: `node tools/check-prop-placement.mjs` builds every area and checks:
  - everything placed is plumb;
  - no floor is below the highest ground under it, nothing floats, stilts and plinths reach into the ground;
  - traffic is never leant over or buried;
  - every launch spot's ground is as the terrain build left it.

  `tests/placement.test.mjs` runs it for each area.
- **Ghandruk** gets the per-100 m-square filler Kumano has: at least two things that blow up and eight things in all
  in every square of land (`kits.js`, end of `layoutGhandruk`).
- **Movable ramp** (1.34, taken out in 1.36): see 1.36 below. The ready camera sits 3.6 m up and 4.8 m back, and
  ducks under the Toll Road tunnel's roof.
- **Nothing is locked** (Release Phase 2; 1.35 had ranks open only later places and Shed items). `hudFor()`
  (`ui/shellState.js`) shows the Lug-Nut pill, gear, Menu, Tyre Shed, stances and Map on the pad from the first run
  (`HUD_CEILING` 6); the first-run finger prompt shows with them. `nextCard` is always false.
- **The Main Menu** (`shell.mainMenu`, `section.sh-mainmenu`) is a view over the pad, not a game state: `menuOpen` in
  `main.js`, flag 256 in `syncShell()`. It opens on a plain launch (not with `?go`, `?shell`, `?daily` or `?menu=0`)
  and from the HUD's Menu button on the pad or a result card; the touches are off under it and the camera circles the
  spot. PLAY closes it; TYRE SHED, MAPS & SPOTS, DAILY CHALLENGE and 1v1 close it and open their screen; SETTINGS opens
  over it. Android Back on the pad opens it; Back on it closes it.
- **The Shed's tabs**: Tyre, Rim, Air, Weights (and Looks). Air and Weights show the equipped tyre with the pressure or
  balance dial; Back to Hill sits beside the main button on every tab.
- **`tools/ui-smoke.cjs`** is the click-through: a cold boot with empty storage to the menu, then the Shed and its tabs,
  the map and a spot, the pad's buttons, Settings in and out, and a throw to the result card, all with real clicks and a
  check that each button is on the screen and not covered. It exits 1 on any failure or any page or console error.

## The ramp turns on its pad, the cards scroll, walls and towers footed (1.36)

- **The launch stand never moves.** It stands at its spot's authored `site.position` for good (two players throwing
  together still stand side by side, as before). The 1.34 drag along the hill, `game/rampMove.js`, its "Drag ramp"
  chip and the camera's lift while dragging are gone. Off the tyre's own lean and flick reach, a mostly sideways drag
  anywhere, on the launch ramp, the hill below it or the sky, turns the aim (`touchRig`, sub-gesture `aim`); a flick
  up from below the tyre still throws, and only a drag on the tyre itself leans it. The ramp, the tyre and the yellow
  path swing together about the pad (`site.heading + aimYaw`, `launchRampDef`, `turnAim`), inside the aim limit.
  `__tyre.rampHit(x, y)` says whether a screen point is on the whole launch ramp (platform and slope), for checks. The steepness levels (Low to Very steep) are as they were.
  `node tools/capture.cjs rampaim` drags on the ramp and in the sky at each level with real pointer events and fails
  if the aim does not turn, the ramp does not turn with it, or the pad moves.
- **Cards**: the Tyre Shed card is at most `min(50dvh, 440px)` tall and scrolls (contained) instead of cutting its
  stats, dials or buttons off; its words wrap, and its Back to Hill and main button stay in view along its foot. On a phone on its side the run-end card's buttons take two rows, share,
  replay and Tyre Shed, then ROLL AGAIN the whole width of the card. `node tools/capture.cjs cards` opens every Shed
  tab and the run-end card at portrait, short and landscape sizes and fails on anything cut off or a squeezed ROLL AGAIN.
- **Mani walls** are laid in level courses of at most 2 m stepping down the hill, each on the highest ground under
  it on a plumb stone plinth to 0.5 m below the lowest (no bench is cut: one would move the ground under the course
  beside it). **Suspension bridge towers** stand on plumb concrete footings, their tops level with the deck's end (buried
  where the bank rises across it, never above the deck), their feet 0.5 m below the lowest bank under them, the legs
  running down into them (placement class `footing`). Both record themselves in `props.placements` for the placement check.
- **No WebGL** (hardware acceleration turned off): the recovery card says "3D hardware acceleration / WebGL is turned
  off in this browser" and how to turn it on, never the raw error (`boot/watchdog.js` `verdict`, reason `nowebgl`).

## The Workshop: Home button, Title Board and the five-bench Tyre Shed (Release Phase 3)

- **Home** (`shell.menuBtn`, `.sh-menubtn`): a house (`HOME_SVG`) and the word Home, beside the gear on the pad and on
  a result card; never in two-player or while rolling (`hudFor(...).menu`). It calls `onMenu` as before.
- **The Main Menu** is the Workshop Title Board (`.sh-board`, `panel_frame.webp` 9-slice): the TYRE ROLL wordmark, the
  tilted hazard-stripe Awhitu plate and PLAY (`btn_primary.webp`) with the tyre and spot on it
  (`shell.setMenuSummary`, from `menuSummary()` in `main.js`); cards for TYRE SHED (Lug-Nuts and the amber dot, from
  `setWallet`), MAPS & SPOTS (the place's postcard), DAILY CHALLENGE (`setMenuDaily`), 1v1 MULTIPLAYER, and a riveted
  iron SETTINGS plate. Two columns on a phone on its side, one board upright. The `data-menu` hooks are unchanged.
- **The Tyre Shed** is `ui/shedPanel.js` (a view: `render(model)`, every tap to `onShedPick(kind, value)`) drawing
  `game/shedBench.js` `shedModel(ctx)`; `main.js` `shedPick` hands each tap to `shedApply(ctx, kind, value)`, saves,
  sounds and draws again. Benches: Tyre (kind chips, `tyreIcon` cards of `SHED_TYRES`, a chip per size of its family,
  `picks.sizes`), Rim ("No rim" for air-filled tyres and `rimsFor`), Air (a role=slider of our own, `picks.psi`
  0.33..1.6, snapping to 1 within 0.04), Lead (`picks.weightKind`, `picks.weightAmount` 0.05 / 0.2 / 0.5), Shop (the nine
  `SLOTS`, swatch cards, a try-on in `shedView.trying` shown on the Shed wheel only, and Buy). Old saves' `pressure` and
  `balance` dial stops are read once through `PRESSURE_PSI` and `BALANCE` (`selection.js cleanPicks`). Tap a card,
  chip or rim and it is on: there is no Equip button. The 7-bar spec sheet is `telemetry(spec)`.
- **Scripted checks**: `__tyre.openShed(tab)`, `shedCategory(tab)` ('tyre' | 'rim' | 'air' | 'lead' | 'weights' |
  'shop' | 'look'), `shedPick(kind, value)`, `shedView`, `shedCycle(d)`; `?go=garage&bench=air`, `?go=shop`.
- **The woolshed** (`render/shellProps.js Workbench`): a pitched iron roof on rafters (it throws no shadow), a left
  gable wall with a sunlit window, a timber-framed right half-wall, a shadow board of spanners over the bench, two spare
  tyres, a red compressor with its hose. `view(eye, look, aspect, fov)` sizes the distance so the wheel fills the
  preview window: the left half on its side, the top 42 % upright (a giant wheel on a tall screen is held at
  6 R + 1.4 m and may reach the spec sheet). `tests/shedStudio.test.mjs` projects the wheel and casts rays to it.

## Maps & Spots: the live spot preview and the workshop map panel (Release Phase 4)

- **No map pins.** The screen-projected `.sh-pin` labels (and their 2-letter `.is-compact` initials) are gone, and the
  3D `SpotPins` signposts are never shown (`__tyre.pins` is kept so a check does not throw). A spot is always called by
  its whole name.
- **The model** is `game/mapPicker.js` (pure: Node tests drive it): `mapModel(ctx)` (the tyre badge, the Spot Detail
  Card from `spotCard`, the four `areaCards` postcards with `AREA_ART` and medals won per area, the `spotRows`, the
  Jumps switch, Daily / 1v1 or Take turns, the LET'S ROLL! label) and `mapApply(ctx, kind, value)` ('spot': a first
  tap previews, a second on the same spot goes; 'go'; 'jumps'; 'area'; 'turns'). `previewWorld(site, picks)` and
  `syncWorld(world, want, have)` say which of `setNight`, `setRamps` and `targets.setSite` to call; `main.js`
  `mapRestore()` puts the pad's own spot back on Back, Daily or 1v1 from the map.
- **The view** is `ui/mapPanel.js` (`render(model)`, taps to `onMapPick(kind, value)`): the open preview window (left
  half on its side, top 38 % upright) and the `panel_frame.webp` panel with the sticky `btn_primary.webp` footer.
- **The camera** is `spotView(site, { aspect, fov, heightAt }, eye, look)`: back, to one side and above the pad, the
  view turned until a point down the throw sits in the window's middle; >= 3 m over the ground under it and lifted
  over any rise in front. `tests/mapPicker.test.mjs` projects the pad and run-out for every spot of all four areas.
- **Scripted checks**: `__tyre.openOverlook()`, `closeOverlook()`, `overlookPick(id)`, `overlookBiome(id)`,
  `mapPick(kind, value)`, `mapView`, `mapModel()`; `?shell=overlook`, `?go=sites`.

## The 1.37 release (build 43): end of the release roadmap

1.37 is the six phases of `docs/RELEASE-ROADMAP.md` together: heavy tyres keep their momentum through fences and on
turf (Phase 1), everything unlocked with Lug-Nuts for looks only (2), the Workshop Main Menu, Home button and
five-bench Tyre Shed (3), Maps & Spots with the live preview and no pins (4), trees grown into their crowns and
bevelled props (5). Phase 6 changed one rule: `TUNING.TURF_RR` (turf compaction × sqrt(refR / R), capped at `max`)
applies only to wheels with `R > refR` (0.35 m), as its comment always said; a car or road-bike wheel keeps the
pasture and long-grass ploughing it had before Phase 1. `copyGame` (APK) and the `web` job ship `index.html`,
`privacy.html`, `manifest.webmanifest`, `css/`, `js/`, `vendor/`, `icons/` and `assets/`; never `tests/`, `tools/`
or `docs/`.
