# Tyre Roll: Awhitu — architecture contract

A mobile-first 3D web game (also wrapped as an Android APK). Pick a tyre, pick a rim (or none),
pick a launch spot on an Awhitu Peninsula hill, flick it, and watch it go.

Plain ES modules, no build step, no network at runtime. Three.js r170 is vendored at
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
- `js/audio/sfx.js`: WebAudio-synthesised sounds only (no files): rolling rumble tied to speed + ground, thud on bounce,
  wire twang, wood crack, baa, splash, wind rush when airborne. Starts on first user gesture.

All DOM/CSS: mobile-first, portrait and landscape, safe-area insets, big touch targets, 16 px min gutters.
