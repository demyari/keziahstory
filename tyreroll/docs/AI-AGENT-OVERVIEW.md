# Tyre Roll: Awhitu — overview for another AI coding agent

Written 2026-12-09, at version 1.26 (Android versionCode 32). This document is for a coding agent
that has not seen the project before, in particular one working inside **Google AI Studio**
(Gemini). It explains what the game is, how the code is built, the rules the code follows, and how
to change it without breaking anything. Section 12 is written for AI Studio specifically, and
section 13 is a block you can paste into AI Studio's system instructions.

Where this document and the code disagree, the code wins. Where this document and
`CLAUDE.md` (repo root) disagree, `CLAUDE.md` wins.

---

## Contents

1. What the game is
2. How a round plays
3. Hard rules (read before writing any code)
4. Technology and how it runs
5. Repository map
6. The simulation: tyre physics, ground, colliders
7. The world: areas, terrain, props, launch spots
8. Game systems: throwing, scoring, mayhem, run end, progress
9. Rendering, camera and effects
10. Sound and music
11. Two-player
12. Working on this project from Google AI Studio
13. A system-instruction block to paste into AI Studio
14. Testing and verification tools
15. Build, CI and release
16. Current state and what comes next
17. Pitfalls that have already bitten this project
18. Glossary

---

## 1. What the game is

**Tyre Roll: Awhitu** is a free mobile 3D physics game, played in landscape on a phone. You pick a
tyre (from a kid's bike tyre up to a 3.9-tonne mining-truck tyre), optionally a rim, pick a launch
spot at the top of a hill, flick it, and watch it roll, bounce and smash its way down. Points come
from distance, air time, bounces and what it breaks: fences, posts, gates, letterboxes, sheds,
utes, fuel drums, sheep, cows. It is silly, physical and short: one throw takes about 20 to 60
seconds.

- **Setting.** The home hill is the Awhitu Peninsula in Aotearoa New Zealand: sheep country above
  the Manukau Harbour, black sand, gorse, No. 8 wire fences. Three more areas: **Kumano** (rice
  country in the Japanese hills, with a toll-road tunnel), **Ghandruk** (a stone village on a
  ridge in the Annapurna foothills of Nepal) and **Kenepuru** (a sheep station in the
  Marlborough Sounds, New Zealand).
- **Platform.** Android first: the game is a plain web page wrapped in a small Android WebView app
  (the APK), which loads the same files from its assets and runs with **no network**. The same
  files are also published as a web page on GitHub Pages (for iPhones, via Add to Home Screen).
- **Tone.** Kiwi humour, plain English labels ("Out of puff", "TYRE ON FIRE!", "The paddock is
  alight!"). Physics is meant to be believable (real tyre masses and pressures, real-world soil
  models), then exaggerated for fun only where the player asked for it (any tyre can be launched
  at any speed).
- **Money.** None yet. There are in-game **credits** earned by playing (about 10 a throw) and
  spent on **cosmetic looks** (131 items in 8 slots, 200 to 4000 credits). Looks never change how
  a tyre rolls or scores. There are no ads, no purchases and no accounts.
- **Players.** Single-player, offline, always works. Two-player exists over the same Wi-Fi (TCP
  between phones), phone to phone over the internet (WebRTC) and through public message brokers
  (MQTT) as a fallback. Modes: taking turns, or both at once.

## 2. How a round plays

The screens are a stack (the UI never owns game state; `js/main.js` does):

1. **Title.** Play, two-player, settings, mute, about.
2. **Garage** (`js/ui/menu.js`), three tabs:
   - *Tyre*: type, tyre and size (18 tyre types, several sizes each).
   - *Tune*: rim (11 kinds including none and wooden), air pressure, lead weights.
   - *Shop*: cosmetic looks bought with credits.
3. **Spot picker.** An area, then a launch spot. Each spot card shows what is there, the best
   score, and bronze/silver/gold medal scores (each coin carries a letter; never colour alone).
4. **Aim** (`js/ui/flick.js`). The held wheel stands on a launch ramp. A swipe up throws it; the
   swipe sets power and direction. After the first few throws (`js/game/learning.js`) loft, spin,
   tilt (frisbee) and broadside appear. An alternative "spot" aim mode (in Settings) lets the
   player drag a target marker and the game solves aim and power (`js/game/aimSolve.js`). A
   predicted path band is drawn (`js/game/predict.js`). Ramp steepness is adjustable.
5. **Run.** The tyre rolls. The HUD shows speed in km/h, distance, height, air time and a
   ticker of hits. Camera modes: hilltop (a fixed spotter on the hill), chase, drone. Effects:
   shake, hit-stop on the biggest hit, slow motion, speed lines, fire, explosions, debris.
6. **Run end.** The tyre stops, sinks, floats away, leaves the map, or runs **out of puff**
   (after the first 20 s, slower than 4 m/s for 4 s; `js/game/runEnd.js`).
7. **Result card** (`js/ui/hud.js`). The score counts up; the three best moments lead; records
   and rare feats burst in (no more than three bursts a second); personal best and medal stamps;
   credits earned; "Share picture"; a best-moment replay. Buttons: again, change tyre, change spot.

Around that loop: a **daily challenge** (one seeded tyre + spot + seed a day, `js/game/daily.js`),
**goals** that pay credits (`js/game/goals.js`), **targets/hoops** placed on hills
(`js/game/targets.js`, `targetData.js`), **launch ramps** (`js/world/ramps.js`, `rampData.js`), a
**progress code** to move progress between phones (`js/game/progressCode.js`), and an **about**
screen with credits, privacy and "reset progress".

## 3. Hard rules (read before writing any code)

These come from `CLAUDE.md` and `ARCHITECTURE.md`. Every one of them exists because breaking it
broke the game once. A change that breaks one of these is wrong even if it looks right.

**The stack**

1. Plain ES modules. **No build step, no bundler, no TypeScript, no React, no npm runtime
   packages.** The browser loads `index.html` → `js/main.js` directly.
2. three.js **r187** is vendored as one file: `vendor/three.module.min.js`. Import it by relative
   path: `import * as THREE from '../vendor/three.module.min.js'` (adjust `../`). Do not import
   `'three'` by bare name: `index.html` has no import map today. No three.js add-ons are vendored
   yet. If one is needed (for example `GLTFLoader`), copy it from the same r187 release into
   `vendor/` and add a **local** import map to `index.html` that maps `'three'` to
   `./vendor/three.module.min.js` (`CLAUDE.md` rule 14), because the add-ons import the bare name
   `'three'`. Never point an import map at a CDN.
3. **Nothing loads from the network at run time.** No CDN, no esm.sh, no unpkg, no Google Fonts,
   no analytics. The APK must run in flight mode. (Two-player networking is the only exception,
   and single-player must never depend on it.)
4. **Stay on `WebGLRenderer`.** No WebGPU, no TSL, no node materials: they silently disable the
   game's shader patches.
5. Simulation code (`js/physics`, `js/world` logic, `js/game`, `js/data`, `js/net` logic,
   `js/audio/musicDirector.js`, `songs.js`) must stay **importable in Node with no DOM, canvas
   or WebGL**, because the tests run there. Importing the vendored three.js for its maths and
   geometry objects is fine and common (`tyreBody.js`, `props.js`, `mayhem.js` do it; the core
   loads in Node). No `document`, `window`, canvas or renderer in those paths.

**Physics and time**

6. `TyreBody.step(dt)` runs **fixed 1 ms substeps** (1 kHz). Never change the step size. The frame
   loop is `requestAnimationFrame` with dt clamped to 50 ms. Never cap steps per frame by count;
   cap by time.
7. Effects (shake, hit-stop, slow motion) scale what feeds the accumulator, or move the camera.
   They **never touch the tyre's state**.
8. Randomness that affects gameplay goes through the **seeded generator** (`mulberry32` in
   `js/world/terrain/noise.js`), never `Math.random`. Two phones build the same hill from the same
   seed; one `Math.random` in layout code desynchronises them.
9. Smooth with `1 - Math.exp(-rate * dt)`, never "a fixed fraction per frame". Reset smoothing on
   a teleport or restart (`rig.snap()`).
10. **No allocation in per-frame or per-substep code.** Reuse module-level scratch vectors and
    matrices (`const _v = new THREE.Vector3()` at the top of the file). Garbage collection pauses
    on a phone are visible.

**Rendering**

11. The game patches three.js shaders with string `.replace()` (`js/render/shaderPatch.js`). A
    replace whose search text is not in the shader does nothing and reports nothing, so **every
    patch asserts that it changed the shader**. Use the existing helper; do not write a bare
    `.replace()` on shader source.
12. Read the vendored three.js source for an API rather than memory: three.js changes monthly and
    APIs in tutorials are often removed (`THREE.Clock` is deprecated, `PCFSoftShadowMap` is
    removed in r187, `examples/js` and `three.min.js` are gone). Check `THREE.REVISION`.

**Feel, sound, UI**

13. Every state change the player can see gets a visible and audible answer within 100 ms.
    Silence reads as broken.
14. Shake, flashes, vibration, music, effects and ambience volume each have a setting. No more than
    three flashes a second. Honour `prefers-reduced-motion`.
15. Sound must survive Android pausing the page: resume the AudioContext on every gesture, on
    `visibilitychange` and when a network message arrives. Never drop a sound silently.
16. Touch targets at least 48 × 48 CSS px (primary actions 64+). Text contrast at least 4.5:1 over
    the 3D scene. Nothing important under safe-area insets or in the left/right edge strips where
    Android's back gesture lives. Never colour alone.
17. In the HTML layer, animate only `transform` and `opacity`.

**Two-player**

18. Every network message carries a protocol version (`pv`, currently **20**, in
    `js/net/session.js`), and every field read from the network is range-checked before use.
    Bump `PROTOCOL` whenever the hill layout, physics or messages change in a way that makes two
    builds disagree.

**Process**

19. Every bug fix gets a test that is seen to **fail before the fix**.
20. A change the player can see is not done until it has been run and looked at (section 14).
    Report results as OBSERVED (ran it, saw it), NOT VERIFIED (and why) or N/A. Never claim phone
    frame rate or feel as fact from a desktop or headless browser.
21. Never skip, weaken or delete a test to get a green build.
22. Every third-party model, texture, sound or dataset is recorded with its licence in
    `CREDITS.md` before it is committed. One palette and one light story for the whole scene.

**Code style that the codebase follows**

- Short plain-English comments that say *why*, often with numbers and sources. File headers list
  the file's API in a small table (see any file in `js/game/`). Keep that style.
- Plain objects for state; classes for systems with a lifetime (`TyreBody`, `Props`, `Hud`).
- SI units everywhere: metres, kilograms, seconds, newtons, radians. Y is up.
- Player-facing text is short, friendly NZ English ("tyre", "colour", "paddock").

## 4. Technology and how it runs

| Thing | What |
|---|---|
| Language | JavaScript ES modules (2022+), no transpiling |
| 3D | three.js r187, `WebGLRenderer`, vendored |
| Physics | hand-written, `js/physics/tyreBody.js` (no physics library) |
| Audio | Web Audio API, every sound and every note synthesised in code (no audio files) |
| UI | HTML/CSS overlay built by JS (`js/ui/*`, `css/game.css`), over one `<canvas id="game">` |
| Storage | `localStorage`, keys prefixed `tyreroll.` (wrapped in try/catch) |
| Tests | `node --test tests/*.test.mjs` (Node 22; no test framework beyond `node:test`) |
| Headless checks | Playwright + Chromium driving the real page (`tools/*.cjs`) |
| Android | Kotlin, one `MainActivity` with a WebView, `minSdk 26`, `targetSdk 36` |
| CI | GitHub Actions `.github/workflows/tyreroll.yml` |

**Running it locally**

```bash
cd tyreroll
python3 -m http.server 8090      # or: npm start
# open http://localhost:8090/          (any static server works; ES modules need http, not file://)
npm test                         # 70 test files, about 820 tests, all must pass
```

**Size.** About 42,000 lines of game JavaScript in 122 files, plus 70 test files. `main.js` is the
biggest (about 2,600 lines: the glue, the frame loop, the screens' wiring and the test hooks).

**The frame loop** (in `main.js`): read input → `body.step(dt, terrain, props)` (1 ms substeps
inside) → props/mayhem/scoring update from events → camera `rig.follow()` → grass, tracks,
particles → HUD → `renderer.render()`. Menus are drawn at 30 fps (`MENU_FPS`). A graphics level
(0 best, 1 balanced, 2 battery saver) is guessed from the phone (`js/game/graphics.js firstGfx`)
and the game steps down by itself if frames are slow, until the player picks one.

**The Android wrapper** (`tyreroll-android/src/main/java/nz/storystars/tyreroll/`):

- `MainActivity.kt` — a full-screen WebView loading
  `https://appassets.androidplatform.net/index.html`. Its own `shouldInterceptRequest` answers
  every request on that host from the APK's assets, so the page has a secure origin and needs no
  network. Any request to another host gets a 403 "Offline" and all navigation is blocked
  (`shouldOverrideUrlLoading`), so a new `fetch` or `<img>` to another origin **silently fails in
  the APK** even though it works in a desktop browser. WebSocket and WebRTC are not intercepted,
  which is why two-player works.
- `onRenderProcessGone`: the first crash recreates the activity at normal graphics; a second
  within 10 minutes reloads with `?gfx=2&lowres`; a third closes the app.
- The back button calls `window.tyreBack()` (`main.js`): it closes an open panel first (pause
  sheet, diagnostics, chat, lobby); during a run it pauses; on the aim screen it goes back to the
  spot list; otherwise back through the menus; in two-player, twice leaves the game. If the page
  does not handle it, the activity finishes. Audio focus is handled too.
- JavaScript bridges, each optional (the web build works without them):
  - `window.TyreNet` (`NetBridge.kt`) — a real TCP socket for same-Wi-Fi two-player.
  - `window.TyreHaptics` (`HapticsBridge.kt`) — vibration with strength.
  - `window.TyreShare` (`ShareBridge.kt` + `PictureProvider.kt`) — the Android share sheet for the
    result picture.
  - `window.TyreAudio` (`AudioBridge` in `MainActivity.kt`) — asks for and releases audio focus.
- The game files are copied into the APK's assets at build time; the APK and the web page are the
  same files.

## 5. Repository map

```
/                                  repo root (also holds an unrelated "storybook" app: ignore it)
├─ CLAUDE.md                       the working rules (authoritative)
├─ .github/workflows/tyreroll.yml  CI: test → APK + web build
├─ tyreroll-android/               the Android wrapper (Kotlin)
└─ tyreroll/                       THE GAME
   ├─ index.html                   one canvas, a boot screen, loads js/main.js
   ├─ css/game.css                 all UI styles
   ├─ vendor/three.module.min.js   three.js r187 (do not edit)
   ├─ ARCHITECTURE.md              module contracts (read this next)
   ├─ README.md                    player-facing and developer readme
   ├─ CREDITS.md                   every third-party thing and its licence
   ├─ docs/PLAN-1.16.md            an earlier plan and the audit behind it
   ├─ docs/research/*.md           research the design is built on (physics, netcode, audio,
   │                               UI, graphics, world assets); each says what it could not verify
   ├─ js/
   │  ├─ main.js                   glue, frame loop, screens, two-player wiring, window.__tyre
   │  ├─ version.js                '1.26' / build 32
   │  ├─ physics/                  tyreBody (1617 lines), collide, throw, tuning
   │  ├─ data/                     tyres, cosmetics, spotMedals, credits, placeWords, featRarity
   │  ├─ world/                    terrain, areas, grounds, props (+ props/*), ramps, rampData
   │  │  ├─ terrain/               build (Awhitu), kumano, ghandruk, kenepuru, areaKit, mesh,
   │  │  │                         patch (detail patch), surface, groundMaterial, noise, micro, geom
   │  │  └─ props/                 fences, flora, animals, stuff (+stuffData), traffic, buildings,
   │  │                            wrecks, fire, debris, extras, highway, edgeWall, layout, kits ...
   │  ├─ game/                     scoring, mayhem, runEnd, targets, predict, aimSolve, daily,
   │  │                            goals, wallet, settings, graphics, replay, highlights, timeFx ...
   │  ├─ render/                   cameraRig, grass, tracks, sky, particles, shaderPatch,
   │  │                            wheelMesh + wheel/ (tyre, rims, deform, textures, geo)
   │  ├─ audio/                    sfx, ambience, music, musicSynth, musicDirector, songs
   │  ├─ net/                      session, transport, internet (WebRTC), mqtt, playout,
   │  │                            propSync, propState, turnGate
   │  └─ ui/                       menu, hud, flick, settings, lobby, chat, about, diag, sharePic ...
   ├─ tests/*.test.mjs             Node tests (+ a few *-preview.html pages for eyeballing)
   └─ tools/                       capture.cjs, mp-check.cjs, spot-scores.cjs, plan-*.mjs,
                                   simulate.mjs, validate.mjs, audio-check.cjs, music-check.cjs ...
```

### Biggest files (lines), so you know where the weight is

| File | Lines | What |
|---|---|---|
| `js/main.js` | 2596 | everything wired together |
| `js/world/rampData.js` | 2323 | generated ramp placements per spot (from `tools/plan-ramps.mjs`) |
| `js/game/targetData.js` | 1854 | generated hoops/targets (from `tools/plan-targets.mjs`) |
| `js/physics/tyreBody.js` | 1617 | the tyre's physics |
| `js/world/props.js` | 1239 | the hill's objects and their collider index |
| `js/audio/sfx.js` | 1053 | all sound effects |
| `js/world/props/fences.js` | 1026 | fences, wires, posts, gates, stone walls |
| `js/world/props/flora.js` | 970 | trees and plants (27 species) |
| `js/ui/menu.js` | 951 | title, garage, shop, spot picker |
| `js/render/grass.js` | 933 | instanced grass that bends under the tyre |

Generated data files (`rampData.js`, `targetData.js`, `props/endData.js`, `spotMedals.js`) are
written by tools. `plan-ramps.mjs`, `plan-targets.mjs` and `plan-ends.mjs` throw simulated tyres
in Node with the game's own physics (`tools/lib/throws.mjs`); `spot-scores.cjs` throws tyres
through the real game in headless Chromium. Do not hand-edit these files; rerun the tool
(section 14).

## 6. The simulation: tyre physics, ground, colliders

### Units and axes

SI units. Y up, gravity −9.81. The world spans x, z in [−1024, 1024] m; sea level y = 0. On
Awhitu, **downhill runs toward −Z**: the hilltop launch spots are near z ≈ 600..850,
y ≈ 160..190 m; five spots (`campChaos`, `showDay`, `homestead`, `wreckers`, `possumRun`) start
lower down the hill. The harbour shore is around z ≈ −730. Heading 0 = throwing toward −Z; positive yaw turns left (−X).

### Wheels — `js/data/tyres.js`

```js
buildWheelSpec(tyreId, rimId, sizeIndex) -> spec
// spec: { name, outerRadius, width, sectionHeight, innerRadius, mass, tyreMass, rimMass,
//         inertia: { axial, diametral }, radialStiffness, radialDamping, mu, rollingResistance,
//         hasRim, rimType, airPressureKPa, visual: { treadPattern, sidewallColor, rimColor, ... } }
```

- 18 tyre types: `kidsBike, roadBike, mtb, bmx, wheelbarrow, atv, motoRoad, motoDirt, car, van,
  truck, tractorRear, tractorFront, earthmover, dumpTruck, aircraft, dragSlick, forklift`.
- 11 rims: `none, steel, alloy, chrome, bikeSpoked, motoWire, motoCast, truckSteel,
  aircraftAlloy, tractorSteel, wood`.
- Masses, pressures and sizes are from real catalogues (sources in the file header). Sizes are
  parsed from real size codes ("205/55R16", "25-622", "18.4R38").
- Vertical stiffness is an air part from pressure (a formula per construction: radial, heavy-duty
  radial, round bike, bias, agricultural) plus a capped carcass part; see `buildWheelSpec` in
  `tyres.js` (the file's header comment gives an older formula). A bare tyre (no rim) has an
  ovalisation mode that rings after impacts (`body.oval`).

### The body — `js/physics/tyreBody.js`

```js
const body = new TyreBody(spec);
body.reset(position, quaternion, linearVelocity, angularVelocity);
body.applyThrow({ ...params, position, heading, terrain });   // see section 8
body.step(dt, terrain, props);     // fixed 1 ms substeps inside; at most 0.05 s per call
body.position, body.quaternion, body.velocity, body.angularVelocity, body.axis
body.state   // 'flying'|'rolling'|'sliding'|'wobbling'|'lying'|'floating'|'sunk'|'stopped'
body.onEvent = (type, data) => {}   // 'bounce','impact','splash','groundChange','stopped','toppled','rimStrike'
body.onPropContact = (collider, info) => {}   // every substep in contact (two-player uses it)
body.stats   // distance, maxSpeed, maxHeightAboveGround, airTime, longestAir, bounces
body.contact // { active, deflection, sink, nx,ny,nz, px,py,pz, force } (for the wheel renderer)
```

What it models: rolling on slopes with the right inertia, gyroscopic precession (a leaning tyre
curves), wobble-and-fall, sliding, rolling resistance per ground, air drag, water buoyancy (a bare
tyre floats a while, a rimmed truck wheel sinks), soil sinkage (Bekker-style, with ruts and rate
effects), grass/scrub "mat" drag (`TUNING.MAT`, `TUNING.VEG`), a scanned tread contact (the
crown is sampled ±53° either side of "down" in steps of about 13°, finer for big tyres, plus
sidewall points), rim strikes when the tyre bottoms out, and a "hit assist" that, in spot-aim
mode, steers the tyre back toward the spot the player picked. Since 1.24 it no longer pulls
toward objects (`TUNING.hitAssist.objects = false`: "it felt like a magnet").

All constants live in `js/physics/tuning.js` (`TUNING`, `THROW`), each with a comment saying where
the number came from. Change numbers there, not inline.

### Grounds — `js/world/grounds.js`

`GROUNDS` = `pasture, longGrass, mud, gravelRoad, sealedRoad, sand, rock, scrub, shell, water,
paddy`. Each has `mu`, `rollRes`, `restitution`, `stiffness`, `damping`, `sinkage`, `drag`,
`isWater`. Areas can rename grounds for the HUD (`look.groundNames`, e.g. pasture → "Rice
stubble" in Kumano).

### Colliders (plain objects owned by props, read by physics)

```js
{ type:'cylinder', x, z, y0, y1, r, ... }            // posts, trunks, poles
{ type:'box', cx, cy, cz, hx, hy, hz, yaw, ... }     // bales, sheds, utes, rocks (yaw about Y only)
{ type:'sphere', cx, cy, cz, r, ... }                // animals, boulders
{ type:'wire', ax, ay, az, bx, by, bz, ... }         // one fence wire span
// common: material {mu, restitution, stiffness, damping}, mass (Infinity or kg), kind, name, id,
//         onContact(info)  -> props react (info: force, impulse, point, normal, relSpeed, dt)
//         onGive(...)      -> true if it gives way (breaks/topples) instead of stopping the tyre
//         giveFrac, givePush, broken
```

- `props.queryColliders(x, z, radius, out)` is the broad phase (a spatial hash).
- **Give-way** (`TUNING.give = { minSpeed: 4, frac: 0.25, add: 0.5 }`): any breakable thing hit
  faster than 4 m/s gives way and the tyre bowls through, losing a share of its speed. This is a
  deliberate design decision by the owner: every tyre over 4 m/s smashes through anything
  breakable (fences, trees, buildings). A jack-knifed tanker does *not* give way.
- Wires are springs (`F = k·pen + c·penRate`); props bends them, leans posts and breaks the wire
  past `breakForce`.
- Colliders may move between frames; physics treats them as fixed within a substep. Collider ids
  are the hill's build order and must be identical on both phones for the same seed.

## 7. The world: areas, terrain, props, launch spots

### Areas — `js/world/areas.js`

One area (one hill) is built at a time: `main.js` calls `new Terrain(undefined, { area })`, so
**the hill itself is always built from the fixed `DEFAULT_SEED` (20251, `terrain.js`)** and is the
same on every phone. The `seed` of a throw (`?seed=`, `startAim({ seed })`, the daily, the
two-player round) only deals the loose stuff: `props.shuffle(seed, siteId)`. Swapping area
rebuilds the world in place.

| id | Name | Place | Spots |
|---|---|---|---|
| `awhitu` | Awhitu | Awhitu Peninsula, NZ | 15 |
| `kumano` | Kumano | Kumano hills, Japan | 7 |
| `ghandruk` | Ghandruk | Annapurna foothills, Nepal | 6 |
| `kenepuru` | Kenepuru | Marlborough Sounds, NZ | 6 |

Each area has `look` data (all optional; Awhitu's values are the defaults): ground palette slots,
sea colours by depth, the land beyond the play square, a skyline function for far hills, sky and
sun (`sky.sunDir`, `sun`, `sunI`, hemisphere light), grass tint by height, ground names. And a
`kit` naming which props it uses (`nz`, `kumano`, `ghandruk`, `sounds`).

**Launch spots** (ids, for `?site=`):

- Awhitu: `trig, woolshedRidge, gully, teHihi, harbourView, lighthouse, damPaddock, switchback,
  hamiltonsGap, campChaos, showDay, homestead, wreckers, possumRun` (night), `bigAir`.
- Fuji (area id `kumano`, remade as Mount Fuji's flank in 1.28): `fjTea` (Tea Fields), `fjAsh` (Ash Run),
  `fjSnow` (Snowline), `fjGully` (Osawa Gully), `fjLava` (Lava Fields), `fjHairpins` (a road spot),
  `fjPagoda` (Chureito Pagoda), and `kmHighway` (Toll Road, kept from Kumano: starts inside a highway tunnel, through a toll booth, over a
  cliff edge, with traffic the tyre bowls through; the site has a `roof` so the aim camera stays
  under the tunnel roof, and a `spotter` so the hilltop camera can see past the cliff).
- Ghandruk: `npRidge, npVillage, npTerraces, npStupa, npBridge, npTrail`.
- Kenepuru: `msSaddle, msBush, msClearfell, msBach, msRidge, msRoad`.

### Terrain — `js/world/terrain.js` and `js/world/terrain/*`

```js
terrain.heightAt(x, z)            // bilinear on the physics grid
terrain.sample(x, z, out)         // out.h, out.nx/ny/nz, out.ground — no allocation
terrain.groundAt(x, z)
terrain.waterLevel                // 0
terrain.mesh                      // terrain + sea + far scenery
terrain.launchSites               // [{ id, name, description, position, heading, difficulty, ... }]
terrain.features                  // roads, streams, ponds, the highway, ...
terrain.setFocus(x, z)            // keeps a fine "detail patch" under the tyre whose surface
                                  // is exactly the physics surface (no visual clipping)
```

The physics grid is 1025 × 1025 at 2 m. Awhitu is built in `terrain/build.js`; the other areas
have their own builder (`kumano.js`, `ghandruk.js`, `kenepuru.js`) using helpers in `areaKit.js`
(`site()` copies a spot's `launch`, `roof` and `spotter` fields). The ground shader is
`terrain/groundMaterial.js` + `surface.js` (a palette of slots, chosen per vertex).

Design notes the owner gave that the terrain must respect:

- Slopes should be smooth and fun to roll down. Big staircases of terraces were removed from
  Kumano and Ghandruk in 1.26 ("an entire cliff of steps ... boring watching it just bounce to
  the bottom hitting nothing"). Sheer drops are fine.
- Things to hit should sit on the lines tyres actually take (the planner tools measure this).
- Every map has big unbreakable edge walls (`props/edgeWall.js`) so tyres do not leave the map
  too easily.

### Props — `js/world/props.js` and `js/world/props/*`

`new Props(terrain, seed)` builds everything standing on the hill: fences and stone walls
(`fences.js`), trees and plants (`flora.js`), animals that wander and flee (`animals.js`,
`roam.js`), about 140 kinds of loose breakable "stuff" from data (`stuff.js`, `stuffData.js`,
`stuffAreas.js`: drums, bales, crates, letterboxes, lanterns, prayer wheels...), buildings that
collapse (`buildings.js`, `wrecks.js`), road traffic, boats and farmers on quads (`traffic.js`),
fire and things that burn (`fire.js`), debris (`debris.js`), a plane and balloon (`extras.js`),
the Kumano highway (`highway.js`), per-area kits (`kits.js`, `scenery.js`), and the layout
(`layout.js`, `layout2.js`). Repeated meshes are `InstancedMesh`.

`props.update(dt)` animates; `props.reset()` restores everything after a run; `props.puppet`
(two-player) means "do not decide breakages yourself, wait to be told" (section 11).

## 8. Game systems

### Throwing — `js/physics/throw.js`, `js/ui/flick.js`

Throw parameters, one plain object:

```js
{ power,      // 0..1
  aimYaw,     // rad, added to the spot's heading; + = left
  loft,       // rad elevation, 0 = along the ground
  tilt,       // rad, 0 upright, ±PI/2 flat like a frisbee
  yawOffset,  // rad, 0 rolls on landing, ±PI/2 broadside
  spin,       // -1..1, + = topspin
  style }     // 'roll' | 'lob' | 'frisbee' | 'tumble' | 'custom'
```

Since 1.22 **every wheel launches alike whatever it weighs** (the owner's call: it is a launcher,
not a person). `throwLimits(spec)` gives the limits; `throwPose()` poses the held wheel live
without allocating; `body.applyThrow()` releases it. Launch ramps (`js/world/ramps.js`) sit at
spots and can be made steeper or shallower.

### Scoring — `js/game/scoring.js` (pure, Node-tested)

```js
const s = new Scoring({ tyreSpec, site, onAward });
s.start();
s.onBodyEvent(type, data) / s.onPropEvent(type, data) -> award | null
s.update(dt, body.stats) -> award | null     // e.g. "Carry 7.4 m"
s.finish(body.stats) -> { total, lines, medals, headline, subline, stats }
```

`POINTS` table: wire twang 25, wire break 100, post snap 150, sheep 150, cow 250, letterbox 300,
trig 500, splash into the harbour 300, and so on. Combos (`combo.js`), feat rarity
(`data/featRarity.js`), place words (`data/placeWords.js`: "into the harbour", "past the
woolshed") and highlights (`highlights.js`) build the result card.

### Mayhem — `js/game/mayhem.js`

The world says what happened ("that fuel drum went up", "the tyre should catch fire"); mayhem
draws it, makes the noise and does to the tyre what is owed: sets it alight (with cosmetic fire
colours), throws it, soaks it. Tyre fire, grass fires that spread, burning animals, explosions,
the flying fox. Screen flashes go through `FlashLimiter` (three a second at most).

### Run end, progress, money

- Run end: `runEnd.js` calls "Out of puff" after 20 s if slower than 4 m/s for 4 s; `main.js`
  also ends a run at 2 minutes, and "Adrift" when the tyre floats at under 0.4 m/s after 8 s. The
  end message travels to the other phone (`END_SAY`).
- `wallet.js`: credits per throw (one per 300 points, at most 20, +2 for a best, +2 for a win).
- `data/cosmetics.js`: 131 looks in 8 slots (8 free stock items, 123 for sale: 39 common,
  40 uncommon, 22 rare, 16 epic, 6 legendary) (`tread, wall, words, rim, fire, smoke, trail,
  puff`), tiers common 200 / uncommon 500 / rare 1000 / epic 2000 / legendary 4000 credits.
  `cleanLook()` sanitises any look from storage or the network.
- `goals.js`, `daily.js`, `spotMedals.js`, `progressCode.js` (export/import progress as a code).
- `settings.js`: one versioned record `tyreroll.settings`; fields `shake, music, effects,
  ambience, flashes, vibration, motion, textSize` (+ graphics stored separately). Adding a setting
  is a line in `FIELDS` (stored, range-checked) plus a row in `SETTING_ROWS` (shown on the
  Settings screen). Only settings the player changed are stored.

**localStorage keys**: `tyreroll.settings`, `tyreroll.selection.v1`, `tyreroll.best.v1`,
`tyreroll.gfx`, `tyreroll.gfxChosen`, `tyreroll.muted`, `tyreroll.aim`, `tyreroll.throw.v1`,
`tyreroll.throws`, `tyreroll.learn`, `tyreroll.thrownOnce`, `tyreroll.flickMode`,
`tyreroll.rampLevel`, `tyreroll.lineBests`, `tyreroll.diag.live`, `tyreroll.mp.turns`,
`tyreroll.mp.lastIp`, `tyreroll.wallet.v1`, `tyreroll.goals.v1`, `tyreroll.daily.v1`. Every read is range-checked; every access is wrapped in try/catch.

## 9. Rendering, camera and effects

- **Renderer.** `WebGLRenderer`, `NeutralToneMapping`, sRGB output, one directional sun with a
  `PCFShadowMap` (a 46 m shadow box around the tyre at graphics 0; at 1 and 2 only the tyre casts
  a shadow), hemisphere light, fog. No post-processing (fill rate on phones). Pixel ratio is
  capped; `?lowres` lowers it further.
- **Sky** (`render/sky.js`), **grass** (`render/grass.js`: instanced tufts within ~40 m, wind
  sway, flattened under the tyre), **tracks** (`render/tracks.js`: ruts and flattened grass behind
  the tyre), **particles** (`render/particles.js`), **wheel** (`render/wheelMesh.js` +
  `render/wheel/*`: procedural tyre with tread pattern, sidewall lettering, rims, and vertex-shader
  deformation where it meets the ground).
- **Shader patches.** `render/shaderPatch.js` provides the asserting replace. Used by the ground,
  grass, wheel deformation and more. After any three.js change, every patch must still apply
  (`tests/shaderpatch.test.mjs`).
- **Camera** (`render/cameraRig.js`). Modes: hilltop (a spotter point on the hill;
  `spotterPoint()` export), chase, drone, plus the aim pose. All easing via
  `ease(x, from, to, rate, dt)`, exact for any frame rate. `rig.snap()` on teleports. Shake is
  trauma (0..1), squared, times the player's setting, applied as camera rotation only, decaying in
  wall-clock time.
- **Feel** (`game/timeFx.js`, `render/punch.js`, `ui/speedLines.js`, `game/haptics.js`):
  hit-stop on the biggest impact only, slow motion, field-of-view punch at speed, vibration.
- **Measured load** at 1.26 (headless, graphics 0): about 515k triangles and 280–310 draw calls.
  The documented budget is 250k / 120, so the scene is over budget. The plan to fix it is
  `docs/research/graphics-fidelity.md`.

## 10. Sound and music

Everything is synthesised; there are **no audio files**.

- **Effects** (`audio/sfx.js`). Loops (rolling per ground, tread, wind) driven every frame; one-shots
  are recipes in a `RECIPES` table rendered once into buffers with `OfflineAudioContext` and played
  through 16 voices with priorities. Sounds are placed in 3D (`sfx.at(x,y,z)`), full volume within
  10 m, halving per doubling. `ensureRunning()` on every gesture, visibility change, network
  message and a 1 s watchdog.
- **Ambience** (`audio/ambience.js`): breeze, sea, sheep.
- **Music** (`audio/songs.js`, `musicSynth.js`, `musicDirector.js`, `music.js`). Two original
  tunes stored as text data ("Smoko" for menus, "Down the Hill" for runs, six layers) and seven
  stingers. Instruments are oscillators and filters rendered offline at 24 kHz. The director
  (pure, Node-tested) brings layers in and out with excitement, speeds up on fire, filters in the
  air and under water, and lands stingers on the beat. Endings: fanfare for a best, "shave and a
  haircut" for an ordinary run, sad trombone for nothing.

## 11. Two-player

Single-player never touches this code path. Files: `js/net/*` and the `mp*`/`ghost*` functions in
`main.js`.

- **Transports** (`transport.js`): same Wi-Fi TCP through `window.TyreNet` in the APK; WebRTC
  phone-to-phone over the internet (`internet.js`); MQTT public brokers as a relay fallback
  (`mqtt.js`). `?mp=tab` makes two tabs of one browser play each other through a
  `BroadcastChannel`.
- **Session** (`session.js`): lobby, turns, reliable and unreliable paths, `PROTOCOL = 20`, every
  message range-checked, every message tagged with its round.
- **Taking turns** = a **recording**: the watcher plays the thrower's run a little behind, holding
  on stalls and never extrapolating, so everything is shown (`playout.js`). `turnGate.js` holds
  the next turn until the recording reaches the end.
- **What happened to the hill** (`propSync.js`): the thrower's contacts are summed per collider
  and replayed on the watcher's hill (with distance and time checks); outcomes (wire broke, drum
  exploded, building fell, plane down) are sent and applied with `force*` methods. While
  `props.puppet` is true the hill decides nothing by itself. Told events are shown and heard but
  never scored.
- **Both at once**: live picture, the hill is not synced.
- Any change here is checked with `tools/mp-check.cjs` over a simulated bad link (delay, loss,
  reorder, stalls), from the watcher's side.

## 12. Working on this project from Google AI Studio

This section is for an agent running in Google AI Studio (Gemini), and for the person driving it.

### 12.1 What AI Studio will try to do, and why it is wrong here

AI Studio's app builder tends to scaffold a new **React + TypeScript** app with an **import map
pointing at a CDN** (esm.sh or similar), Tailwind from a CDN, and sometimes a call to the Gemini
API. **All of that breaks this project:**

| AI Studio default | Why it breaks Tyre Roll | Do this instead |
|---|---|---|
| New React/TS app, JSX | No build step exists; the APK serves raw files | Edit the existing plain `.js` modules |
| `import ... from "three"` or esm.sh | No CDN reaches the APK; game code imports by path | `import * as THREE from '../vendor/three.module.min.js'` |
| Tailwind / Google Fonts CDN | No network | Edit `css/game.css`; system fonts |
| Gemini API calls in the game | Offline game, no keys, privacy | Never add runtime AI calls |
| "Rewrite main.js cleanly" | 2,600 lines of tested glue and test hooks | Small, targeted diffs |
| Upgrade three.js / use WebGPU | Breaks shader patches silently | Stay on r187 `WebGLRenderer` |
| Physics library (cannon, rapier) | Replaces 1,600 tuned lines | Change `tuning.js` or `tyreBody.js` |
| `Math.random()` in layout | Two phones disagree | Seeded `mulberry32` |

### 12.2 How to give it the code

- The game's own JavaScript is about 42,000 lines (about 2 MB of text, very roughly 0.5–0.7 M tokens). That may fit in a long
  context window, but it is better to give the agent **the files the task touches plus their
  contracts**: always `CLAUDE.md`, `tyreroll/ARCHITECTURE.md` and this file, then the modules
  named in the task and the test file for them.
- **Never upload `vendor/three.module.min.js`** (it is about 700 KB of minified code and adds
  nothing; tell the agent "three.js r187 is vendored").
- Leave out the generated data files (`rampData.js`, `targetData.js`) unless the task is about
  them.
- If the AI Studio workspace offers a GitHub import, import the repo and point the agent at the
  `tyreroll/` folder; otherwise zip `tyreroll/js`, `tyreroll/tests`, `tyreroll/css`,
  `tyreroll/index.html` and the docs.

### 12.3 How to ask for changes

- Ask for **changes to existing files as unified diffs or exact search/replace blocks**, never a
  regenerated whole file (whole-file rewrites lose comments, test hooks and edge cases).
- Ask for the **test first**: a new or changed `tests/*.test.mjs` case that fails before the
  change and passes after.
- Ask it to name which hard rules (section 3) the change touches and how it respects them.
- One feature per request. This codebase is dense; a broad request produces a broad, broken diff.

### 12.4 What AI Studio cannot do here, and who does it

AI Studio's preview is a browser sandbox. It cannot run `node --test`, Playwright, Gradle or the
Android build, and its preview is not a phone. So:

1. The agent writes the change and its test.
2. A human (or a local agent) runs, from `tyreroll/`:
   ```bash
   npm test                                   # all must pass
   node tools/capture.cjs screens             # every screen; errors must be 0
   node tools/capture.cjs run                 # a fixed throw; compare state and pictures
   ```
3. Look at the screenshots in `tyreroll/.capture/`.
4. Commit with `[skip ci]` for work in progress; a release commit (version bump) has no
   `[skip ci]` and CI builds the APK.

If the AI Studio preview is used at all, it must serve the existing `index.html` unchanged; any
change the agent made to get the preview working (an import map, a CDN script) must not be kept.

### 12.5 Prompt patterns that work

- "Here are `js/game/scoring.js` and `tests/scoring.test.mjs`. Add a 40-point award for hitting a
  hay bale twice in one run. Write the failing test first, then the smallest diff to
  `scoring.js`. Keep the file's comment style. No new dependencies."
- "Here is `js/physics/tuning.js` and section 6 of the overview. The tyre slows too much in long
  grass. Suggest one tuning change with the reasoning, and the test in
  `tests/feel.test.mjs` that shows the before and after."
- "Here is `js/world/props/stuffData.js`. Add a new breakable kind 'chilly bin' following an
  existing entry exactly; list every other file that must change for it to appear on a hill."

## 13. A system-instruction block to paste into AI Studio

Paste this into AI Studio's *System instructions* for any session on this project:

```text
You are working on "Tyre Roll: Awhitu", an existing mobile 3D physics game. It is NOT a new app.

Non-negotiable:
- Plain JavaScript ES modules. No React, no TypeScript, no JSX, no bundler, no build step,
  no npm runtime packages. Do not scaffold a new project.
- three.js r187 is vendored. Import only by relative path:
  import * as THREE from '../vendor/three.module.min.js'  (adjust ../). No CDN, no esm.sh.
  (A vendored r187 add-on may need a LOCAL import map in index.html mapping 'three' to
  ./vendor/three.module.min.js; never a CDN.) WebGLRenderer only: no WebGPU, TSL or node materials.
- Nothing may load from the network at run time (no CDNs, fonts, analytics or AI APIs). The
  Android app must work in flight mode.
- Physics uses fixed 1 ms substeps in TyreBody.step(); never change that. No allocation in
  per-frame or per-substep code: reuse scratch objects. Gameplay randomness uses the seeded
  mulberry32 generator, never Math.random. Smooth with 1 - Math.exp(-rate * dt).
- Shader patches must use the asserting helper in js/render/shaderPatch.js.
- Simulation and game-logic modules must stay importable in Node: no document, window, canvas
  or renderer in them (importing the vendored three.js for maths is fine).
- Every network message carries the protocol version and every field read from the network is
  range-checked. Bump PROTOCOL in js/net/session.js when the hill or messages change.
- Touch targets >= 48 CSS px, text contrast >= 4.5:1, no colour-only signals, respect safe areas
  and prefers-reduced-motion, animate only transform/opacity in HTML.
- Every bug fix comes with a node:test test that fails before the fix. Never weaken a test.

How to answer:
- Give changes as unified diffs (or exact search/replace blocks) against the files provided.
  Never rewrite a whole existing file. Keep existing comments, the window.__tyre test hooks and
  the file-header API tables.
- Write the test first (tests/*.test.mjs, node:test + node:assert).
- Say which files you did not see but which probably need changing, instead of guessing them.
- Say what must be checked by running the game (npm test, node tools/capture.cjs screens) and on
  a real phone; do not claim it works on a phone.
- Units are SI, Y is up, downhill is -Z on the home hill. Player-facing text is short, friendly
  New Zealand English.
```

## 14. Testing and verification tools

### Unit tests

`cd tyreroll && npm test` runs every `tests/*.test.mjs` with `node:test` (70 files, about 820
tests). They cover physics (`physics`, `feel`, `give`, `collide-box`, `launch`, `hitAssist`),
terrain and areas (`terrain`, `areas`, `area-ghandruk`, `area-kenepuru`, `highway`), props
(`props`, `traffic`, `wrecks`, `debris`, `roam`, `vegetation`, `edgeWall`), game logic
(`scoring`, `mayhem`, `runEnd`, `goals`, `daily`, `cosmetics`, `spotmedals`, `progressCode`,
`settings`), camera, shader patches, audio and music, and two-player (`session`, `transport`,
`playout*`, `propsync*`, `buffered-*`, `rtclink`, `internet`). Shared helpers are in
`tests/lib/`. The physics and many world tests build real hills, so some tests take seconds.

### The test hooks in the page: `window.__tyre`

Every screen and feature is reachable without clicking through menus:

- `snapshot()` → plain data: game state, tyre position/speed/score, draw calls, triangles,
  geometries, textures, shader programs, update and render ms, audio and two-player state.
- `startAim({ tyreId, sizeIndex, rimId, siteId, seed, ramps })`, `launch({ power, aimYaw, loft,
  tilt, yawOffset, spin })`, `finishRun()`, `playOut()`, `startDaily()`.
- `hold(true)` freezes real time; `fastForward(seconds)` steps the simulation at 1/60 s without
  drawing. This is what makes a run repeatable.
- `look(x, y, z, tx, ty, tz)` places the camera (`look()` releases); `freeze(dist, height, angle)`.
- `setGfx(0|1|2)`, `setShake(v)`, `setMusic(v)`, `changeSetting(...)`, `loadArea(id)`,
  `wreck(id)`, `buildings()`, `hill()`, `edgeWall()`, `aimAt(x, z)`, `pause()`, `resume()`.
- Getters for every system: `state, body, terrain, props, scoring, mayhem, rig, mp, ghost,
  targets, wallet, music, sfx, settings, perf, ...`.

### URL parameters

`?go=aim|run|shop`, `site=<spot id>`, `area=<area id>`, `tyre=<id>`, `size=<n>`, `rim=<id>`,
`seed=<n>`, `look=a,b` (cosmetics), `daily` or `daily=YYYY-MM-DD`, `gfx=0..2`, `lowres`,
`calm=1` (act as if the phone asked for reduced motion), `shake=0..1`,
`music=0..1`, `aim=free|spot`, `ramp=...`, `throws=<n>` (pretend throw count),
`diag` (diagnostics panel), `mp=tab` (two tabs play each other), `mplink=...`, `mpmode=...`,
`brokers=...`, `nortc`, `noip` (two-player transports), `go=garage`, `ramps` (with `go`),
`settings`, `about`, `goals` (open those screens), `nodraw`, and every setting by name
(`effects`, `ambience`, `flashes`, `vibration`, `motion`, `textSize`).

Example: `http://localhost:8090/?go=run&site=kmHighway&tyre=truck&seed=7&gfx=0`.

### Tools (`tyreroll/tools/`, run from `tyreroll/`)

| Tool | What it does |
|---|---|
| `capture.cjs screens` | Every screen in headless Chromium; pictures + `report.json`; exits 1 on any page error |
| `capture.cjs run` | A fixed throw at fixed sim times; same seed gives identical state |
| `capture.cjs sizes` | Each screen at five phone sizes; flags small or clipped buttons |
| `capture.cjs closeups` | One close picture of every model kind |
| `capture.cjs look=x,y,z,tx,ty,tz` | One picture from a camera position |
| `mp-check.cjs` | Two real pages over a simulated bad link; ends with a verdict |
| `spot-scores.cjs` | Throws random tyres at each spot through the game to set medal scores |
| `plan-ramps.mjs`, `plan-targets.mjs`, `plan-ends.mjs` | Plan ramps, hoops and run-end stuff from simulated throws; write the data files |
| `simulate.mjs`, `validate.mjs` | Headless throws and data validation in Node |
| `audio-check.cjs`, `music-check.cjs` | Render and measure every sound and tune; write listening files |
| `check-internet-link.mjs`, `net-check.mjs`, `rtc-check.cjs`, `dev-broker.mjs` | Networking checks |

Options for `capture.cjs`: `--out DIR`, `--size WxH`, `--gfx`, `--site`, `--tyre`, `--seed`,
`--dpr 2`. It starts its own server. Output goes to `tyreroll/.capture/` (not committed).

### What a headless run can and cannot tell you

It can tell you: the page starts with no errors, a screen looks right at a size, the simulation
changed or not (compare state by value), draw calls and triangles. It cannot tell you phone frame
rate, heat, feel, whether touches land, how sound is on a phone speaker, or how Android pauses and
resumes. Those are checked by a person on a phone.

## 15. Build, CI and release

`.github/workflows/tyreroll.yml` runs on every push touching `tyreroll/**`, `tyreroll-android/**`,
the workflow or the root `settings.gradle.kts` / `build.gradle.kts` (and on manual
`workflow_dispatch`), unless the commit message contains `[skip ci]`:

1. **test**: Node 22, `npm test`.
2. **internet-link** (allowed to fail): hosts and joins through the real public brokers.
3. **apk** (needs test): Java 17, `./gradlew :tyreroll-android:assembleRelease`, publishes
   `TyreRoll.apk` as the GitHub pre-release **`tyreroll-latest`** (replaced each time).
4. **web** (needs test): copies `index.html, privacy.html, manifest.webmanifest, css, js, vendor,
   icons` to the `gh-pages` branch.

**Releasing a version**: bump `tyreroll/js/version.js` (version string and build number) and
`tyreroll-android/build.gradle.kts` (`versionCode`, `versionName`) together, and push a commit
without `[skip ci]`. Tests (`diag.test.mjs`, `progressCode.test.mjs`) check that the two agree,
so bumping only one fails `npm test`. Work in progress, docs and tooling commits carry `[skip ci]`.

## 16. Current state and what comes next

**1.26 (build 32), released 2026-12-09.** Recent history in brief:

- 1.21: three new areas (Kumano, Ghandruk, Kenepuru).
- 1.22: every tyre launches alike; buildings and stone walls fall down; ramp steepness.
- 1.23–1.24: launch and hit assist reworked; fences give way to every tyre; trees give way.
- 1.25: aim screen simplified (spot aim and ramp steepness moved to Settings); out-of-puff run end.
- 1.26: Kumano and Ghandruk rebuilt without terrace staircases; the Kumano Toll Road start
  (tunnel, toll booth, cliff, traffic); medal scores for the Japan and Nepal spots; bug fixes
  (aim camera under the tunnel roof, the watcher seeing a bowled object in the right place, a
  jack-knifed tanker no longer passable, the hilltop camera seeing past the cliff).

**Known issues**

- The scene is over its draw and triangle budget (about 515k triangles, 280–310 draws vs
  250k / 120).
- In the hilltop view at the Toll Road, the backs of the overhead signs partly hide the tunnel
  mouth at the start.
- `mayhem.js` colours sparks and scorch marks with `Math.random` (looks only, so they differ
  between two phones).

**Next: the graphics plan** (`docs/research/graphics-fidelity.md`, read section 10 first):

- *Phase A, performance first*: shadow casters only near the shadow box, tree LOD with
  `BatchedMesh`, screen-size culling of small props, MSAA with a lower pixel-ratio cap. Measure
  draw calls, triangles and `updateMs` before and after each step.
- *Cheap lighting*: L2 a light story and colour grade in the tone-mapping patch; L1 a sky
  `LightProbe`; L4 contact shade / vertex ambient occlusion; M3 rounded canopy normals on trees;
  height fog.
- *Later*: PMREM reflections on paint, glass, water and iron (L3); flash lights as uniforms not
  `PointLight`s (L5); glints and glow sprites (L6); higher-detail cars with LODs and crumpled
  wrecks (M1), better houses (M2), shaped debris (M4), better animals (M5); a staged explosion and
  an instanced particle system (E1–E5). Budget target: about 300–370k triangles and 150–180 draws.
- An open decision for the owner: how new models are made (in code, as now, recommended; in
  Blender as GLB; or from CC0 packs, which must go in `CREDITS.md`). GLB would need the r187
  `GLTFLoader` vendored.

**Researched but not built**: monetisation (rewarded ads, cosmetic purchases, a supporter pack;
Google Play Billing from a WebView needs a native bridge). Nothing has been decided; do not add ads
or purchases without the owner asking.

## 17. Pitfalls

**Things that have actually gone wrong in this project:**

- **A test that used a type name that does not exist** (`milkTanker`; the real one is
  `tankerTrailer`) passed without testing anything. Check ids against the data files, and make a
  new test fail before the fix.
- **A camera placed by formula** ended up above the Toll Road tunnel's roof (the aim view showed
  the grass on top of the hill), and the hilltop camera lost sight of the tyre after the cliff.
  Spots that need a camera rule now carry it as data (`roof`, `spotter`), with tests.
- **A push that was not sent to the watcher.** When a give-way pushed an object, the thrower's
  phone moved it but did not report it, and the two phones' objects ended up 11 m apart. Anything
  that moves the hill must go through the contact/outcome path in `propSync.js`.
- **A test throw that started on a rock bank** flew over the car it was meant to hit. Test throws
  must start where the throw can actually reach its target; assert the outcome (`hit.wrecked`), not
  just that nothing crashed.

**Traps the rules exist to prevent** (each one fails without an error message):

- A shader patch whose search text is missing after a three.js change does nothing, and the
  effect (grass sway, ground colours, wheel squash) just disappears. The asserting helper in
  `shaderPatch.js` reports it.
- One `Math.random` in hill layout makes two phones build different hills, and contacts replay
  onto the wrong objects.
- Easing by a fixed fraction per frame makes the camera behave differently at 30 and 60 fps.
- `new THREE.Vector3()` inside a substep runs a thousand times a second and causes
  garbage-collection pauses on a phone.
- Rewriting a working module to look tidier loses test hooks, comments carrying measured numbers,
  and edge cases. Make the smallest change.
- Headless and desktop frame times are not phone frame times. Chromium in CI renders in software.

## 18. Glossary

| Term | Meaning |
|---|---|
| Spot / site | A launch place on a hill (`siteId`) |
| Area | One whole hill (`awhitu`, `kumano`, `ghandruk`, `kenepuru`) |
| Stuff | Loose breakable objects defined as data (`stuffData.js`) |
| Give / give way | A breakable collider yielding so the tyre bowls through |
| Mayhem | Fire, explosions and their effects on the tyre (`mayhem.js`) |
| Out of puff | The run is called when the tyre has nearly stopped |
| Puppet | The watcher's hill, which waits to be told what broke |
| Recording / playout | The watcher's delayed but complete replay of the thrower's run |
| Outcome | A two-player message saying something on the hill broke, burned or fell |
| Hilltop / chase / drone | The three run camera modes |
| Spotter | The fixed hilltop camera point for a spot |
| gfx 0 / 1 / 2 | Graphics level: best / balanced / battery saver |
| `[skip ci]` | Commit marker: do not build the APK |
| Paddock, ute, woolshed, trig, bach, chilly bin | NZ English: field, pickup truck, shearing shed, survey marker on a hilltop, holiday cottage, cool box |
