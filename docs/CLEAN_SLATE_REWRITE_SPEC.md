# Tyre Roll: Awhitu — Clean-Slate Rewrite Specification

## 1. Architectural Mandate

Preserve the 1 kHz rigid-body tyre physics engine, trajectory math, procedural/streamed audio engine, and Cloudflare room-code multiplayer relay intact, while **completely ripping out and rewriting** the DOM UI layer, pre-throw control scheme, art/shader pipeline, and player progression loop to match Play Store physics benchmarks (*Alto's Odyssey*, *True Skate*, *Turbo Dismount 2*, *Golf Battle*).

| Subsystem | Action | Exact Modules & Boundaries |
| :--- | :--- | :--- |
| **Physics & Solvers** | **PRESERVE 100%** | `js/physics/tyreBody.js`, `collide.js`, `throw.js`, `tuning.js`, `js/game/predict.js`, `aimSolve.js` |
| **Terrain Colliders & Relay Netcode** | **PRESERVE CORE** | `js/world/terrain.js`, `terrain/*`, `areas.js`, `ramps.js`, `rampData.js`, `js/net/*`, `tyreroll-relay/*` |
| **Sound & Haptics Core** | **PRESERVE & HOOK** | `js/audio/*`, `js/game/haptics.js` (keep 1 kHz rolling/wind WebAudio, MP3 area loops, Kiwi callouts, Android `VibrationEffect` bridge) |
| **Legacy DOM Menus & HUD** | **DELETE & REPLACE** | Rip out `css/game.css` spreadsheet styles and `js/ui/menu.js`, `controls.js`, `pad.js`, `hud.js`, `hudHold.js`, `overlays.js`, `goals.js`, `about.js`, `diag.js` |
| **Touch Controls** | **REWRITE FROM SCRATCH** | New `js/ui/touchRig.js`: direct-on-tyre 3D lean, curved-flick spin, sky-drag aim, plus optional slingshot pull-back mode (zero sliders or XY pads) |
| **Navigation Shell** | **REWRITE FROM SCRATCH** | New `js/ui/shell.js` + expanded `js/render/cameraRig.js`: 3-state live 3D diegetic world (`READY_HILLTOP`, `SHED_WORKBENCH`, `RIDGE_OVERLOOK`) |
| **3D Art & Shaders** | **UNIFY & UPGRADE** | New `js/render/stylizedShader.js`, vendored `GLTFLoader` hook + beveled 3D prop meshes replacing raw `BoxGeometry` boxes and clashing 2D dark-outlined billboard stickers |
| **Progression & FTUE** | **REWRITE FROM SCRATCH** | New `js/game/progression.js`: zero-menu first throw, 3-active-mission loop, and Shed Rank 1–20 progressive feature unlocking |

## 2. Milestone 0: Bulletproof Boot & Pre-Launch Watchdog (`index.html`, `js/main.js`)

Eliminate the silent `"Mowing the paddocks..."` boot hang that occurs when WebGL context creation, audio decoding, or optional texture fetches fail or stall on Google Play Pre-Launch Report virtual devices.

1. **Non-Blocking First Frame (Target under 800 ms)**:
   - Never `await` external image, font, or audio network loads before constructing the Three.js scene, placing the tyre on the hilltop, hiding `#boot` / `"Mowing the paddocks..."`, and starting `requestAnimationFrame`.
   - Initialize meshes immediately with cohesive stylized palette base colors; swap albedo/normal maps in asynchronously as `js/render/assets.js` resolves each texture, ignoring any missing optional asset gracefully.
2. **WebGL Context Fallback & 5-Second Watchdog**:
   - Attempt `new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })`; if that throws, retry once with `{ canvas, antialias: false, precision: 'mediump', failIfMajorPerformanceCaveat: false }`.
   - Attach a 5-second boot watchdog timer in `index.html` / `js/main.js`. If `window.__tyrerollBooted !== true` within 5,000 ms (or if an uncaught error/rejection fires during init), dismiss the loading spinner and render a clean, self-contained recovery card with a **Retry Low-Spec Mode** button (`?safe=1` disabling shadows, grass instancing, and high-DPI scaling).
   - Handle `webglcontextlost` and `webglcontextrestored` events cleanly without freezing the UI.

## 3. Milestone 1: 3-State Diegetic 3D Camera Shell (`js/render/cameraRig.js`, `js/ui/shell.js`, `css/game.css`)

Delete the multi-layer HTML modal stack. The entire game operates inside **one continuous live 3D scene** controlled by a strict finite state machine (`SHELL_STATE`):

### State 1: `READY_HILLTOP` (Default Cold-Boot Home Screen)
- **Camera**: Positioned 3.4 m behind and 1.55 m above the tyre on the active launch pad, framing the rolling hillside, target landmarks, and horizon sky.
- **Title Wordmark**: On cold boot only, float a clean, bold wordmark (`TYRE ROLL`) in the upper sky area with zero background modal; fade and unmount it permanently the instant the player touches anywhere on screen.
- **Strict 5-Element HUD Ceiling**:
  1. **Top-Left Pill**: Compact Shed Rank badge + Lug-Nut coin counter (`currency_lugnut.webp`).
  2. **Top-Right Button**: Single 48x48px Pause/Settings gear button (tapping slides down a compact card showing the **3 Active Missions** and quick toggles for Music, Voice, Haptics, Slingshot Mode, and Graphics).
  3. **Bottom-Left Thumb Pill**: **Shed** (`icon_tyre.webp` — pulses with an amber dot when the player can afford a new tyre/rim unlock).
  4. **Bottom-Center Compact Chip** (hidden on Rank 1; unlocked at Rank 2): 3-stance physical toggle (**Roll** / **Lob** / **Frisbee**). Ramp tier toggle appears as a small diegetic button next to the 3D wooden ramp only after Rank 3.
  5. **Bottom-Right Thumb Pill**: **Map / 1v1** (opens `RIDGE_OVERLOOK`).
- All interactive pills enforce `min-width: 48px; min-height: 48px`, `touch-action: manipulation`, and `env(safe-area-inset-*)` clearance, using a clean modern tactile game stylesheet (crisp rounded pills, high-contrast typography, tabular numbers, zero HTML `<table>` layouts, zero raw `<input type="range">` sliders).

### State 2: `SHED_WORKBENCH` (Diegetic 3D Garage)
- **Camera Transition**: Tapping **Shed** smoothly springs (`0.55 s` critically damped) the 3D camera into a compact **3D Kiwi Woolshed Workbench corner** built right beside/behind the hilltop spawn pad, illuminated by warm directional sunlight.
- **3D Wheel on Axle Stand**: The live 3D `wheelMesh` sits mounted on a timber-and-steel stand and spins freely when swiped horizontally.
- **Bottom Card (max 28% viewport height)**:
  - Horizontal swipe or left/right arrows cycle tyres and rims directly on the 3D hub with a mechanical clunk SFX and `haptics.tick()`.
  - Displays **Wheel Title**, a 1-line punchy perk tag (for example *"Heavy tractor lugs — crushes fences, huge momentum"*), and **3 normalized visual stat bars** (`Speed`, `Bounce`, `Stability` mapped `1..10` from `js/data/tyres.js` mass/radius/restitution/grip—never raw kg, metres, or moment-of-inertia numbers).
  - Single primary CTA: **EQUIP** (instant return to `READY_HILLTOP`) or **BUY — X Coins**.
- **Progressive "Pro Tune" Drawer (Unlocked at Shed Rank 5+)**:
  - Hidden completely below Rank 5. Once unlocked, a compact **Tune** wrench button expands two simple tactile dials: **Air Pressure** (*Soft Grip* to *Hard Bounce*) and **Wheel Balance** (*True* to *Wild Wobble*).

### State 3: `RIDGE_OVERLOOK` (Diegetic 3D Spot Map & 1v1 Entry)
- **Camera Transition**: Tapping **Map / 1v1** swoops the 3D camera high above the active 3D terrain (`terrain.js`) into an angled diorama overview of the entire island/mountain.
- **3D World-Space Spot Pins**: Render a chunky 3D signpost/flag mesh at each spot's world `(x, y, z)` launch coordinates (`areas.js`), projecting clean floating pill labels (`Spot Name` + highest earned Bronze/Silver/Gold medal icon) that avoid screen-edge clipping.
- **Interaction**:
  - Top bar holds a clean horizontal **Biome Switcher** (*Awhitu*, *Kenepuru*, *Kumano*, *Ghandruk* — locked biomes show `"Unlocks at Rank X"`) and a bold **1v1 MATE** button (opening the clean 4-char Room Code / Quick 1v1 sheet from `lobby.js`).
  - Tapping any spot pin dives the 3D camera straight down to that launch pad in `READY_HILLTOP`.

### State 4 & 5: `ROLLING_CHASE` and `RUN_END_ORBIT`
- **`ROLLING_CHASE`**: The moment the tyre launches, slide all bottom controls off-screen. Show **only** live distance (`0 m` ticking up in bold tabular digits at top-center), brief animated smash popups (`+150 FENCE SMASH!`), and the top-right Pause button.
- **`RUN_END_ORBIT`**: When the run ends (`runEnd.js`), keep the live 3D camera orbiting the resting tyre at its crash site (do not cover the screen in a dark backdrop). Slide up a compact bottom summary card showing:
  - Final Distance + Best Medal stamp (`medal_bronze/silver/gold.webp`),
  - Coins banked + animated checkmarks on any of the **3 Active Missions** progressed or completed,
  - Giant right-thumb primary button **ROLL AGAIN** (resets tyre to `READY_HILLTOP` in under `0.25 s` with zero scene rebuild), plus compact secondary icon buttons for **Share Postcard** (`sharePic.js`), **Replay**, and **Shed**.

## 4. Milestone 2: Direct-on-Tyre 3D Touch Controls (`js/ui/touchRig.js`)

Delete `OrientationPad` and both `Loft` / `Spin` `VSlider` components completely. Map every parameter required by `js/physics/throw.js` directly from natural touch interactions on the 3D tyre and hillside:

1. **Direct 3D Tyre Camber / Lean**:
   - Project the 3D tyre's world position and radius onto screen space (`getTyreScreenBounds()`).
   - When a pointer starts inside (or within `1.4x` radius of) the tyre and drags **horizontally** without flicking upward yet, tilt/camber the 3D tyre mesh live on the pad (`leanAngle` clamped to `[-38°, +38°]`), firing a subtle haptic tick every `5°` and updating the 3D trajectory ribbon (`predict.js`) in real time to show how the lean curves the downhill roll.
2. **Upward Flick Gesture (Default Mode)**:
   - Track a rolling `110 ms` pointer sample ring buffer `[(x, y, t), ...]`.
   - When the pointer releases with upward screen velocity (`vy < -180 px/s`):
     - **Throw Power (`0.18 .. 1.0`)**: Map upward speed via a forgiving smoothstep S-curve so light one-thumb flicks still produce a satisfying launch while fast snaps hit `100%` power with camera FOV punch and `callout_sent_it`.
     - **Spin / Curve Impulse**: Compute lateral curvature (`dx` relative to the initial vertical vector during the final `90 ms` of the stroke) and map it smoothly to yaw/spin angular impulse in `throw.js`.
     - **Natural Wobble & Tumble**: If `Math.abs(leanAngle) > 28°` or lateral flick offset exceeds `0.45 * radius`, automatically blend in off-axis wobble torque so players discover chaotic wobblers physically without a spreadsheet button.
3. **Sky / Hillside Drag Aim & Tap-to-Spot**:
   - Starting a drag anywhere above the tyre zone pans camera & launch azimuth (`aimYaw`) smoothly (`1 px` scaled by FOV + gentle momentum damping), updating the 3D prediction ribbon at 60 FPS.
   - Single-tapping (< `180 ms`, < `10 px` travel) on a hillside terrain point or prop after Rank 3 drops a pulsing 3D target ring at the raycast hit and runs `aimSolve.js` to align azimuth and display a recommended power notch on the prediction arc.
4. **One-Handed "Pull-Back Slingshot" Option (Settings Toggle)**:
   - When enabled in Settings, dragging **downward/backward** from the tyre tensions a visible 3D slingshot power arrow through the tyre (drag distance = power, drag angle = aim + lean; releasing launches). Both modes feed the exact same `throw.js` impulse struct.

## 5. Milestone 3: Cohesive Stylized 3D Art & Shader Pipeline (`js/render/`)

Eliminate the visual clash between sharp `BoxGeometry` primitives, dark-outlined 2D cartoon PNG billboards, and noisy realistic textures by unifying everything under one stylized 3D shading and geometry pipeline:

1. **Unified Stylized Lighting & Atmosphere (`js/render/stylizedShader.js`, `shaderPatch.js`, `light.js`, `fog.js`)**:
   - Apply a shared Three.js `onBeforeCompile` stylized lighting patch across terrain, wheels, and all 3D props:
     - Soft 2-band warm-sun (`#FFF3D1`) to cool-sky-shadow (`#6D86A3`) diffuse ramp (smoothstep transition so surfaces look hand-crafted and crisp rather than muddy Lambert grey).
     - Hemisphere ground-bounce fill tinting underside normals with the biome's ground palette (`#5E8C3E` pasture, `#383C42` ironsand, `#7B846B` Kumano moss, `#7D8894` Ghandruk slate).
     - Subtle Fresnel rim highlight on the tyre, rims, sheep, and airborne debris so silhouettes pop cleanly against hillside backgrounds on small phone screens.
     - Height + distance atmospheric fog (`fog.js`) smoothly blending distant ridges into the horizon sky dome (`sky_coastal.webp` / `sky_alpine.webp`).
2. **Replace `BoxGeometry` Props & Outlined 2D Stickers with Sculpted 3D Meshes + `GLTFLoader` Support**:
   - Vendor a zero-dependency ES module `GLTFLoader` (`js/render/gltfLoader.js` or `vendor/GLTFLoader.js`) that checks an optional `assets/models/manifest.json` so authored `.glb` assets hot-swap in cleanly.
   - Immediately refactor every procedural mesh builder so **zero** props use raw un-beveled `BoxGeometry` or flat dark-outlined 2D tree billboards:
     - **Sheep & Cattle (`props/animals.js`)**: Assemble sheep from clustered organic `IcosahedronGeometry` wool puffs (`detail: 1..2`), rounded snouts/ears, and tapered legs (`InstancedMesh` friendly, ~220 tris/sheep) with warm cream wool + dark charcoal face vertex palette.
     - **Farm Utes, Traffic & Wrecks (`props/carModels.js`, `traffic.js`, `wrecks.js`)**: Extrude rounded cab profiles (`ExtrudeGeometry` with `bevelEnabled: true, bevelSegments: 2`) with recessed windscreens, wheel arches, trays, and headlights instead of sharp boxes.
     - **Woolsheds, Torii, Lanterns & Fences (`props/buildings.js`, `fences.js`, `fujiExtras.js`)**: Build 3D gabled roofs with corrugated overhang eaves, weathered timber posts (`CylinderGeometry` with slight organic tilt variation), 3D vermilion torii beams, and 3D stone lanterns—retiring the flat 2D outlined billboard cutouts (`prop_torii.webp`, `flora_pohutukawa.webp`, etc.) from 3D world placement so 100% of world props cast real 3D directional & contact shadows (`contactShade.js`).
     - **3D Stylized Flora (`props/flora.js`, `render/grass.js`)**: Build NZ cabbage trees, pōhutukawa canopies, flax fans, Kumano cedars, and punga ferns from low-poly 3D curved frond/canopy clusters (`InstancedMesh`) shaded with vertical AO gradients rather than flat 2D outlined sprite cards.
     - **3D Trajectory Ribbon (`predict.js`)**: Render the aim prediction arc as a sleek, tapering world-space 3D chevron ribbon hovering 12 cm above the heightfield (`terrain.js`) with smooth alpha fade-out and an amber lock-on pulse when intersecting a high-value prop collider.

## 6. Milestone 4: First-Throw FTUE & 3-Mission Progression Spine (`js/game/progression.js`)

Replace the overwhelming all-at-once sandbox menus with a tight, rewarding mobile progression loop persisted in `localStorage` (and synced via `progressCode.js` / Android Cloud Save hook):

1. **3-Second First-Time User Experience (FTUE)**:
   - On a fresh profile (`runsCompleted === 0`), boot directly into `READY_HILLTOP` on **Awhitu — Launch Spot 1** with **zero** buttons on screen—only the live 3D tyre on the hill and a subtle animated 3D/SVG finger prompt arcing upward over the tyre (`"Flick Tyre to Roll"`).
   - After Run 1 finishes, award starter coins, slide in the **3 Active Missions** card, and reveal the **Shed** button.
2. **Active Trio of Missions (Inspired by *Alto's Odyssey*)**:
   - Maintain a curated pool of 45+ concrete, fun physics objectives (for example: *"Roll 300m in a single throw"*, *"Snap 3 fence wires in one run"*, *"Bowl a strike through 4 road cones"*, *"Land a 25m airborne jump off a ramp"*, *"Reach the black sand beach"*, *"Earn a Silver Medal with the Tractor Tyre"*).
   - Present **strictly 3 active missions** at any time. Completing a mission awards coins immediately on `RUN_END_ORBIT`; completing all 3 advances **Shed Rank** (`Rank 1 -> Rank 20`) with a celebratory 1.5-second rank-up banner and deals 3 fresh missions.
3. **Progressive Feature Unlock Table**:
   - **Rank 1**: Standard Road Radial, Awhitu opening spots, Direct Flick + Sky Drag Aim.
   - **Rank 2**: **3D Shed Workbench** unlocked + Tractor Lug & Semi-Slick tyres + *Roll / Lob / Frisbee* stance chip.
   - **Rank 3**: **Launch Ramps** + Tap-Hillside Spot Aim reticle.
   - **Rank 4**: **Kenepuru** biome + **1v1 Mate** multiplayer button.
   - **Rank 5**: **Pro Tune** wrench drawer inside the 3D Shed (Air PSI & Wheel Balance Weights) + Whitewall Cruiser tyre.
   - **Rank 7**: **Kumano / Fuji** biome + Off-Road Mudder tyre.
   - **Rank 10**: **Ghandruk** biome + Gold-rimmed Legendary cosmetics.
   - Include a single **"Sandbox Unlock All"** toggle inside Settings so playtesters and players who want every biome/tool immediately can unlock everything in one tap.

## 7. Milestone 5: Verification, Performance Audit & Git Cleanup

1. **Automated Node Tests (`npm test`)**:
   - Keep all physics, area collider, solver, and relay transport tests green (`node --test tests/*.test.mjs`).
   - Add `tests/progression.test.mjs` (verifying FTUE state, 3-mission rotation, Shed Rank unlocks, and Sandbox Unlock All) and `tests/touchRig.test.mjs` (verifying flick ring-buffer power S-curve, lateral spin mapping, and camber bounds).
2. **Mobile Budget & Visual Audit (`tools/capture.cjs`, `tools/validate.mjs`)**:
   - Verify scene draw calls stay under `120` and triangles under `250,000` across all 4 biomes.
   - Capture and visually inspect mobile portrait (`390x844`) and landscape (`844x390`) screenshots of all 5 states:
     1. Cold-boot FTUE `READY_HILLTOP` (confirm clean 3D view, zero spreadsheet widgets),
     2. Rank 5+ `READY_HILLTOP` (confirm max 5 clean floating pills),
     3. `SHED_WORKBENCH` (confirm live 3D wheel on workbench + 3 stat bars),
     4. `RIDGE_OVERLOOK` (confirm 3D terrain overview with projected spot pins & medals),
     5. `RUN_END_ORBIT` (confirm live 3D crash-site orbit + 3-mission card + thumb-zone **ROLL AGAIN**).
   - Test `?safe=1` boot mode and verify `"Mowing the paddocks..."` never hangs even if an asset URL 404s or WebGL antialiasing fails.
3. **Android Build & Commit**:
   - Run `./gradlew assembleDebug` in `tyreroll-android/` to confirm `copyGame` bundles the rewritten game cleanly, delete `CLEAN_SLATE_REWRITE_SPEC.md` if temporary (or move to `docs/CLEAN_SLATE_REWRITE_SPEC.md`), and commit and push to GitHub.
