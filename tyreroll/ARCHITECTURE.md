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

- `js/ui/menu.js`: `class Menu` — DOM overlay. Screens: title → garage (tyre type, size, rim yes/no + rim type, with live stats:
  mass, diameter, pressure, a little spinning preview handled by main via a callback) → launch site picker → aim/flick.
  Emits callbacks: `onStart({ tyreId, sizeIndex, rimId, siteId })`.
- `js/ui/flick.js`: `class FlickInput(element)` — swipe-up gesture (touch + mouse). Measures swipe speed/direction/curve →
  `{ power 0..1, aimYaw (rad), spin (topspin/backspin -1..1), lean (rad) }`. Also a power meter mode for accessibility.
- `js/ui/hud.js`: `class Hud` — live speed (km/h), distance, height, air time, what it just hit; end-of-run result card with
  score breakdown and best scores (localStorage, wrapped in try/catch); buttons: replay same, change tyre, change site.
- `js/game/scoring.js`: `class Scoring` — consumes body events/stats + impacts → points: distance, max height, longest air, bounces,
  things hit (fence wire twang, post snapped, sheep bowled, woolshed, ute, letterbox…), splash into harbour bonus,
  multipliers for heavier/odd choices. Pure logic, unit-testable in Node.
- `js/audio/sfx.js`: WebAudio-synthesised sounds only (no files). Two kinds:
  - *Loops* (rolling, tread, wind) are real-time: `rolling(speed, groundId, airborne, radius)` and `wind(speed)` each frame,
    placed by `tyreAt(x, y, z)`.
  - *One-shots* are recipes in the `RECIPES` table (a few tones and noise bursts each, with `gap`, `poly`, `prio`, the
    intensities to render and how many variants). Each is rendered once into an `AudioBuffer` by an
    `OfflineAudioContext` (`warm('core')` at start-up, the rest on first use) and played through one of 16 voices
    (gain + stereo panner). A sound not yet in memory, or on a WebView that cannot render offline, is played as the live
    recipe instead, so nothing is ever silent for that reason. When all voices are busy the oldest of the least
    important is cut; a more important sound is never cut for a lesser one.
  - *Place*: `listener(x, y, z, rightX, rightZ)` each frame (main.js `placeEar()`: on the line from the tyre to the
    camera, at most 8 m from the tyre), then `sfx.at(x, y, z)` before the sounds of an event and `sfx.here()` after.
    Full volume within 10 m, half per doubling of distance, not started beyond about 250 m (big bangs always are).
  - *Staying alive*: `ensureRunning()` on every gesture, visibility change, network message and a 1 s watchdog; a
    sound asked for while the context is suspended waits 0.3 s. `report()` and `stats` feed the diagnostics panel:
    nothing is dropped silently.
  - `tools/audio-check.cjs` measures every sound in real Chromium (`--bank` for the rendered ones).

All DOM/CSS: mobile-first, portrait and landscape, safe-area insets, big touch targets, 16 px min gutters.

---

# Pass 2 contract (throwing, deformation, ground detail)

Player feedback driving this pass: the tyre clips into the ground; ground types are hard to tell apart (wants proper
grass and visible deformation); rolling/bouncing and rubber behaviour (with/without rim) don't feel right yet; and the
tyre should be *thrown*, with the player choosing its orientation.

## Camera and settings: `js/render/cameraRig.js`, `js/game/settings.js`

- `CameraRig` has three follow modes (hilltop, chase, drone) and the aim pose. Every eased value goes through
  `ease(x, from, to, rate, dt)`: the exact answer of `x' = rate * (target - x)` for a target that moved in a straight
  line during the frame. That makes the trail behind a rolling tyre the same at any frame rate and steady when frame
  times are uneven (`tests/camera.test.mjs`). `RATE` holds the per-second rates.
- A teleport calls `rig.snap(body, radius)`: the camera cuts to where it would settle and nothing is left to ease out.
  Never use a large `dt` to fake a cut.
- Shake is "trauma": `addTrauma(0..1)` (or `addShake(a)` on the game's older scale); it drains at `SHAKE.decay` per
  second of wall-clock time (`follow(dt, body, radius, realDt)`), and the shake is trauma squared times the player's
  setting. It only turns the camera, after the follow has placed it, by summed sines (no randomness), sized as a share
  of the field of view so it reads the same zoomed in. It never reads or writes anything but the camera.
- `settings.js` keeps the player's settings as one versioned record (`tyreroll.settings`); every value read from
  storage is range-checked, and a phone that asks for reduced motion starts with shake off. Add a setting by adding a
  line to `FIELDS`. Hooks: `?shake=0..1`, `__tyre.settings`, `__tyre.setShake(v)`.

## Two-player — `js/net/*`, and the `mp*` / `ghost*` functions in `js/main.js`

Single-player never touches any of this. Every message carries `pv` (`PROTOCOL` in `session.js`) and every field read
from the network is range-checked before use (`playout.js` `cleanEvent`, `propSync.js` `clean*`).

- `session.js`: lobby, turns, the reliable and unreliable paths (`sendEvent`, `sendState`); transports under it
  (`transport.js`, `internet.js`, `mqtt.js`).
- `playout.js`: the watcher's side of a tyre. `Playout` takes sender-stamped position samples and draws a Hermite
  curve through them a little in the past (the delay follows how uneven the link has been). `EventQueue` holds
  time-stamped events and plays each when the delayed picture reaches its moment; kinds `h x c o` must happen even if
  late, the rest are dropped when stale.
- `propSync.js` (taking turns only): what the thrower's tyre did to the hill.
  - `ContactTap` (thrower): `TyreBody.onPropContact` feeds it every 1 ms substep in contact; per collider it adds up
    impulse, peak force, deepest dent, last point; `take()` once per send tick gives flat 16-number records.
  - `replayContacts` (watcher): each record goes through that collider's own `onContact` as one square pulse, so wires
    twang and drums rock, after checking the point is within 3 m of the local collider.
  - Outcomes: `outcomeOf(type, data)` turns the thrower's prop events (wire break, post snap, gate burst, tree
    felled, animal burst, stuff smash/boom/squash/topple/zone/jack) into `{e:'o'}` messages; `applyOutcome` calls the
    matching `force*` method on the watcher's hill.
  - `props.puppet` is true only while watching a run. While it is true **nothing on the hill decides a breakage by
    itself**: it waits to be told. Events caused by a told outcome carry `data.told` and are heard and seen but never
    scored.
  - Animal positions ride on position updates (`m.an`) and lead the watcher's animals (`animals.steer`).
  - Collider ids are the build order of the hill (`props.colliders[id - 1]`), identical on both phones for the same
    deal. `propState.js` `brokenOn(props)` lists what is broken, for tests and `__tyre.hill()`.
- Not synced (decided locally on the watcher from the replayed contacts): knocks, bends and bounces of loose things,
  fire spreading, the plane and balloon, animal behaviour other than position. The both-at-once mode does not sync
  the hill at all.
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
