> Research report written by a research agent on 2026-12-08. No game code was changed. Every number about this game
> was read from the code or measured in headless Chromium (software rendering: SwiftShader). Nothing here was run
> on a phone. Paths under `/tmp/...` are temporary and will disappear.

# Better picture, lower frame time, same view distance (as of 2026-12-08)

## Read this first

**What this report answers.** How to make Tyre Roll look much better and run much faster at the same time, on
phones from low-end Android to recent iPhones, without shortening how far the player can see. It builds on
`graphics.md` (2026-12-05) and the G1 to G11 list in `PLAN-1.16.md` section 5.4. It does not repeat them. It adds
a code audit, measured numbers, and a ranked plan that puts *buying frame time* ahead of *spending it*.

**The short answer.** The game draws the whole 2 km map every frame: every tree, fence post, batten, drum and
animal, whether it is in view, behind the camera or one pixel tall. The same is true for the shadow pass. It casts
the whole map's animals and junk, plus every tree in each 1 km quarter that touches the box, into a shadow box 46 m
across. That waste is about half of the frame's triangles and draw calls. The big wins all come from removing
it:

1. Shadow casters only near the shadow box.
2. Per-instance culling and levels of detail for trees.
3. Screen-size culling of things too small to see (fence battens, posts, junk).
4. 4x MSAA together with a lower pixel-ratio cap.

Those four pay for the visual items:

1. Height fog with aerial perspective, so the far hills read as far.
2. A baked hill-and-tree shadow map, so shade reaches the horizon.
3. A frame-time governor that keeps the frame rate steady.

**Looks (section 10, added 2026-12-09).** Better lighting (sky-coloured shade, one light story per area, contact shade, reflections on cars, glass and water, blasts that light the ground), more detailed cars and houses close up, and staged explosions with a fireball, smoke column and shockwave. Most of the lighting gain is almost free per frame. Models and effects spend part of the frame time the four items above free.

None of this shortens the view. Trees and hills stay visible out to the fog, and the fog is made to show distance
better.

**Access limits.** In this session I could reach only these hosts:
- github.com and raw.githubusercontent.com;
- the npm registry;
- developer.android.com, developer.apple.com and developer.chrome.com.

These were blocked: threejs.org, discourse.threejs.org, developer.arm.com, docs.imgtec.com, docs.qualcomm.com,
caniuse.com, web3dsurvey.com, khronos.org, iquilezles.org and gpuopen.com. Web search snippets from those sites
are marked [snippet].

**Marks.**
- [source]: code I read myself: this repo, the vendored `vendor/three.module.min.js` (`REVISION` "187"), a sparse
  checkout of three.js tag r187, Chromium's `gpu_driver_bug_list.json`, or MDN `browser-compat-data`.
- [read]: a page fetched and read in full.
- [snippet]: a search-result snippet only. Unconfirmed.
- OBSERVED / NOT VERIFIED: in the sense CLAUDE.md rule 2 gives them.

**What headless can and cannot say.**
- *Can say:* draw calls, triangles, programs, which objects are drawn, and pictures. These are real.
- *Cannot say:* frame time on a phone. The `updateMs`/`renderMs` figures below are a desktop CPU driving a
  software GPU. Use them only as relative numbers within one run.
- *One trap for pictures:* headless runs at `--dpr 1`, and the game turns MSAA on only when `devicePixelRatio < 2`
  (`main.js` line 80). So **headless pictures are antialiased and almost every phone's are not**. Phones look worse
  than the screenshots: fence lines, posts and tree edges shimmer.

---

## 1. What is drawn now (audit from the code)

| Part | Where | How it is drawn | What limits view distance |
|---|---|---|---|
| Renderer | `js/main.js` 80-112 | `WebGLRenderer({antialias: dpr < 2, powerPreference:'high-performance'})`. Pixel ratio capped at 1.75 (gfx 0/1), 1.3 (gfx 2), 1 (`?lowres`). `NeutralToneMapping`, sRGB output, `PCFShadowMap` (5 native taps in r187, see `graphics.md`). No post-processing, no shader precompile (`compile`/`compileAsync` never called). | Camera `PerspectiveCamera(60, ·, 0.1, 6500)`. |
| Detail levels | `main.js` 84-103, 2207-2226; `js/game/graphics.js` | gfx 0 = 46 m shadow box at 2048² with every prop casting. gfx 1 = 14 m box at 1024², only the tyre casts. gfx 2 = gfx 1 plus DPR 1.3. A first guess comes from cores, memory and pixels. After that, one step down for good if the phone averages under 25 fps for 4 s; the step is saved in `localStorage`. | Nothing in the levels changes what is drawn in the main pass (measured below). |
| Sky | `js/render/sky.js` | 24×12 sphere with a gradient `ShaderMaterial` (`pow(s,900)`, `pow(s,12)`, stars at night), drawn **first** (`renderOrder -1`, `depthWrite:false`, z forced to the far plane). 18 cloud `Sprite`s (one draw each; about 10 in view). `HemisphereLight` and one `DirectionalLight`. | n/a |
| Fog | `sky.js` 34 | Linear `THREE.Fog(colour, 350, 2600)`. At night 40 to 700 m. Areas set their own (e.g. 320 to 2500). | Land is fully fogged at 2.6 km. A fog-free "skyline" ring of far hills stands at 3.35 to 3.7 km (`mesh.js buildDistantSkyline`). |
| Terrain land | `js/world/terrain/mesh.js` | **One mesh, one draw, the whole 2 km map.** 64 m blocks at 4/8/16/32/64 m spacing are chosen **once at build time** by zone: error 0.1 m within 160 m of a launch site, 0.3 m where tyres roll, 1.5 m elsewhere, under a 115k-triangle budget. The choice ignores where the camera is. Its bounding sphere covers the world, so it is never culled. 87.8k triangles (OBSERVED, Awhitu). | Always drawn to the map edge. |
| Ground shader | `js/world/terrain/groundMaterial.js` | Lambert + `onBeforeCompile`. **6 texture fetches** per fragment (3 procedural 256² RGBA8 textures at several scales), 3 `tGrad()` calls (each 4 derivative ops), `fwidth`, road/creek branches, a sheen term, shadow and fog. The fragment shader contains a **`discard`** (land inside the detail-patch rectangles; patch grids inside each other). It runs on most of the screen. | n/a |
| Detail patch | `terrain/patch.js` | Physics-exact grids round the focus: 128 m at 2 m, 36 m at 0.5 m, and an anchor at the launch spot. One draw, 26.4k triangles, re-centred by shift-copy. | n/a |
| Outer ring, sea | `mesh.js` | Tensor grids out to 3.58 km: ring 7.5k triangles, sea 5.8 to 7.5k triangles. The sea is transparent Lambert with a 64² ripple texture. | Map plus ring. |
| Grass | `js/render/grass.js` | Two instanced draws (blades, clutter). Three toroidal grids out to 42 m, 4,655 instances, 53k triangles (OBSERVED). Re-seeded per cell only when the focus scrolls. | 42 m, then the ground shader carries it. |
| Trees | `js/world/props/flora.js` | One `InstancedMesh` per species **per 1024 m quarter** (`TREE_CELL = 1024`), plus trunks. Canopies are 46 to 138 triangles each; 1,287 trees and 538 bushes. Wind and "dapple" `onBeforeCompile` patches. **No LOD.** A quarter's bounding sphere is huge, so nearly every quarter is drawn. | Whole map. |
| Tree shade | `props/shade.js` | 1,825 transparent blended quads (one per tree), whole map, `frustumCulled:false`: the cheap stand-in for shadows beyond the 46 m box. | Whole map. |
| Fences | `props/fences.js`, `props/util.js` | Instanced, `frustumCulled:false` ("instances span the whole map"): 5,095 posts × 8 triangles, **14,564 battens × 2**, 344 strainers × 22, 1,725 insulators × 4, 45 gates × 96. Wire as `LineSegments` that fade with fog depth. 88k triangles (OBSERVED). | Whole map, including posts thinner than a pixel. |
| Junk, animals | `props/stuff.js`, `animals.js`, `traffic.js`, `extras.js` | 415 `InstancedMesh`es in the scene, 30,332 instances. Roaming kinds are `frustumCulled:false`. 10,904 "stuff" items of 108 types; 409 animals. | Whole map. |
| Buildings | `props/scenery.js` `StaticBuilder` | One merged mesh (with wreck pieces tracked by range). | Whole map. |
| Particles | `render/particles.js` | One `Points`, 600 max, transparent. | n/a |
| Post-processing | none | r187 core has `renderer.setEffects()`. It needs `outputBufferType: HalfFloatType` [source: vendored build]. Not used. | n/a |

**Shader patches.** 52 patches applied, 0 failed (`snapshot().shaders`, OBSERVED). All go through
`render/shaderPatch.js` (rule 12).

## 2. Measured numbers (headless, Awhitu, seed 20251, 915×412 CSS px)

`node tools/capture.cjs run --gfx 0` and `--gfx 2`: 0 errors, 0 warnings (OBSERVED).

| Moment | gfx 0: draws / triangles | gfx 2: draws / triangles |
|---|---|---|
| Aim (on the ramp) | 310 / 669,330 | 219 / 521,842 |
| Run 1 s | 282 / 662,182 | 191 / 515,002 |
| Run 6 s | 239 / 639,094 | 143 / 485,075 |
| Run 18 s | 260 / 665,292 | 158 / 504,897 |
| Result | 287 / 678,420 | 178 / 511,711 |

Other gfx 0 figures:
- 43 programs, 132 geometries, 15 textures.
- Load 4.2 s (software).
- Scene graph: 535 objects (531 with `matrixAutoUpdate`), 415 `InstancedMesh`es, 79 meshes with
  `frustumCulled:false`.
- `scene.updateMatrixWorld()` 0.07 ms (desktop CPU, so not a cost worth chasing).
- WebGL extensions offered by headless Chromium include `WEBGL_multi_draw`, `EXT_clip_control`,
  `WEBGL_compressed_texture_astc`/`etc`/`s3tc` and `OES_texture_float_linear`; `MAX_VERTEX_TEXTURE_IMAGE_UNITS` 32.
  That says nothing about phones.

**Breakdown by part, main pass against shadow pass.** I wrote a scratch script (not in the repo:
`/tmp/.../scratchpad/breakdown.cjs`). For each scene group it hides the group and reads `renderer.info` with the
shadow map updating, then with `shadowMap.autoUpdate = false`. Three camera positions, all OBSERVED:

| | Aim, gfx 0 | Hilltop looking across the map | Low, across the flats | Aim, gfx 2 |
|---|---|---|---|---|
| **Main pass** draws / triangles | 215 / 515,176 | 213 / 514,609 | 204 / 514,941 | 216 / 515,524 |
| **Shadow pass** draws / triangles | 95 / 153,146 | 80 / 121,110 | 76 / 113,259 | 3 / 5,614 |

The main pass draws the same ~515k triangles wherever the camera is, and at every graphics level. Culling is
doing almost nothing.

Main pass at aim, gfx 0, by group (triangles, draws):

| Group | Triangles | Draws | Note |
|---|---|---|---|
| Trees (canopies + trunks) | 148,189 | 67 | ~1,800 instances, all drawn, no LOD |
| Terrain (land 87.4k, patch 25.2k, outer ring 7.6k, sea 6.3k, skyline 0.3k) | 130,862 | 5 | static LOD, never culled |
| Fences | 88,232 | 6 | battens and posts map-wide |
| Grass (`vegetation`) | 52,770 | 2 | within 42 m; fine |
| Stuff | 29,070 | 35 | |
| Animals | 26,833 | 24 | |
| Wheel | 6,124 | 4 | |
| Edge wall, tree shade, buildings, extras, power, traffic, troughs, rocks, loose | ~17,000 | ~22 | |
| Targets (hoops, discs, beams) | 2,640 | **27** | one mesh per part |
| Clouds (sprites) | ~0 | **10** | one draw per sprite |

The shadow pass at aim, gfx 0, is 95 draws and 153k triangles to fill a 46 m box:
- trees: 30 draws, ~80k triangles;
- animals: 25 draws, ~27k triangles;
- stuff: 28 draws, ~27k triangles;
- the wheel: 4 draws, 6k triangles.

The reason is in r187's `WebGLShadowMap.renderObject` [source]: an object is drawn into the shadow map if
`castShadow && (!object.frustumCulled || object.intersectsFrustum(shadowFrustum))`. So:
- every caster with `frustumCulled:false` (roaming animals, roaming junk) is drawn into the shadow map whatever its
  distance;
- an `InstancedMesh` whose 1 km bounding sphere touches the box is drawn in full.

Only a few hundred triangles of all that actually land in the box (my estimate from the box size; not counted).

**CPU timings in the capture** (`perf.updateMs` / `renderMs`, gfx 0: 1.1-7.3 / 2.8-21 ms). These are software and
only good for "renderMs ≫ updateMs": the cost is in drawing, not in the game logic.

**Against the project's own budget.** ARCHITECTURE.md says "Whole scene under ~250k triangles, under ~120 draw
calls". The game is at 2.5 to 2.7 times the triangle budget and 2.3 to 2.6 times the draw-call budget at gfx 0. At
gfx 2 ("Battery saver") it is still 2 times and 1.6 times, because the low levels only shrink the shadow and the
pixel count, never the scene.

## 3. Where the frame goes, and what limits the view

- **Triangles, mostly too small to see.** Arm's guide (re-hosted by Google) says:
  - "keep triangles above 10 pixels in area";
  - micro triangles "affect memory bandwidth";
  - LOD should cut "triangles by 50% for each level";
  - its Armies demo runs about 210,000 triangles a frame at about 30 fps.

  [read: developer.android.com/games/optimize/geometry]

  Some arithmetic (mine). At gfx 0 on a phone 915×412 CSS px at DPR 1.75, the picture is 1601×721 px with a 60°
  vertical field, about 624 px per radian. So:
  - a 2.5 cm × 1.2 m batten is a full pixel wide only within ~16 m;
  - a 0.1 m post is under a pixel wide beyond ~60 m;
  - a 4 m tree is 10 px tall at ~250 m.

  Of the 14,564 battens, nearly all are drawn as sub-pixel slivers. That costs vertex and binning work on every
  tile-based GPU and shimmers on a phone without MSAA.
- **Binning cost on tile-based GPUs.** Apple: a TBDR GPU "process[es] all of the geometry of a render pass at the
  same time" before shading any tile [read: developer.apple.com, "Tailor your apps for Apple GPUs and tile-based
  deferred rendering"]. Mali and Adreno bin the same way. So off-screen and sub-pixel triangles are not free just
  because they shade no pixels.
- **Draw calls.** Chrome: in WebGL 2 "every object is a separate draw call that JavaScript issues and the browser
  validates again on every frame" [read: developer.chrome.com, Large scene rendering]. I found no measured cost per
  draw for WebGL on Android: an Arm forum post suggests ~500 a frame as a mobile aim [snippet]; MDN says batch.
  310 a frame, a third of them shadow work for a 46 m box, is the clearest CPU waste.
- **Fill.** At DPR 1.75 the ground shader runs about 0.8 Mpx a frame (of 1.15 Mpx) with 6 fetches, derivatives and
  a `discard`:
  - Arm/Google: "texture filtering may account for up to half of the total GPU energy consumption" [read:
    developer.android.com/games/optimize/textures]; "minimize texture samplers" [read: /materials].
  - Arm: conditional `discard` forces late depth update and turns off Forward Pixel Kill on Mali [snippet: Arm
    "Hidden surface removal in Mali GPUs"].
  - Apple asks for "opaque first, then alpha test/discard" because discard limits hidden-surface removal [snippet:
    WWDC20 10632]. Apple also says A11 and later "improve fragment discard performance" [read].
  - Adreno sources disagree on whether discard costs LRZ [snippet: Qualcomm FAQ vs Mesa freedreno docs].
- **What limits the view.**
  - Linear fog from 350 to 2600 m. At 1 km the land is already about 20% fog colour (three.js applies `smoothstep(near, far, depth)` for linear fog [source: r187 `fog_fragment`]). Beyond 2.6 km it is flat fog, and
    behind that stands a fog-free painted skyline at 3.35 km.
  - In the hilltop picture (`look=0,260,900,0,60,-400`) the far harbour flats wash into one pale band. The middle
    distance has no depth cue except the fog fraction: no shadows, no aerial colour shift. That is why the hill
    looks smaller than 2 km.
  - Geometry is not what limits the view. Everything is drawn to the map edge. What limits it is how far detail
    *reads*.

## 4. Techniques, with evidence and fit

### 4.1 Culling and levels of detail

**Per-instance culling with `BatchedMesh` (in r187 core) [source: r187 `src/objects/BatchedMesh.js`].**
- `perObjectFrustumCulled` (default true) tests each instance's bounding sphere in `onBeforeRender`.
- **`onBeforeShadow` culls again against the shadow camera.**
- `sortObjects` sorts opaque instances front to back, which helps early-Z.
- `setGeometryIdAt(instanceId, geometryId)` swaps an instance's geometry, which is how LOD is done.
- `setColorAt` exists.
- Draws with `WEBGL_multi_draw` when present; without it, one draw per instance [source: renderer
  `renderMultiDraw`, `extensionMultiDraw`].
- `WEBGL_multi_draw` is listed for Chrome 86, Chrome Android and Android WebView ("mirror"), Safari 15 and iOS
  ("mirror") [source: MDN browser-compat-data `api/WEBGL_multi_draw.json`]. Not verified on real devices.
- Chromium's driver bug list has no entry disabling it [source: `gpu_driver_bug_list.json`, searched].
- Where the GL driver lacks native multi-draw, ANGLE may loop in the GPU process. That still saves the per-draw
  JavaScript and validation cost. Not verified for WebView.
- Forum reports of `BatchedMesh` being CPU-heavy exist [snippet]. That is why item 2 below says to measure.

**Libraries I did not pick.** `@three.ez/instanced-mesh` (InstancedMesh2: BVH culling, LOD, shadow LOD) and
`@three.ez/batched-mesh-extensions` do this off the shelf [read: GitHub READMEs]. The three.js
`webgl_batch_lod_bvh` example loads them, plus `three-mesh-bvh` and `meshoptimizer`, from jsDelivr [source: r187
example]. They are runtime npm packages, which CLAUDE.md does not allow (section 7). The same ideas are small enough
to hand-roll on `BatchedMesh`/`InstancedMesh`.

**Shadow-only objects via layers (r187) [source: vendored build and r187 `WebGLShadowMap.js` line 293].** The shadow
pass uses `shadow.camera.layers` instead of the view camera's layers whenever the shadow camera has any layer other
than 0 enabled. So meshes on layer 1, with `sun.shadow.camera.layers.set(1)`, are drawn into the shadow map and never
in the picture. The game can then fill a small "casters near the box" set each frame.

**Impostors.**
- The three.js dev `Impostor` addon imports `three/webgpu` (per `graphics.md`), which rule 13 rules out.
- A WebGL octahedral-impostor library exists. Its 2025 demo runs 200k trees with a mesh LOD to ~100 units and
  impostors beyond, and its author flags overdraw as a concern [snippet: three.js forum "A forest of octahedral
  impostors"].
- For this game's solid, low-poly canopies (46 to 138 triangles), a hand-made 12 to 24 triangle blob LOD is
  simpler, needs no alpha test and no atlas, and keeps the stylised look.
- Impostors pay off for detailed trees. These are not detailed.

**Terrain LOD.**
- *Geometry clipmaps*: nested grids round the viewer, heights read from a texture in the vertex shader. GPU Gems 2
  reports 90 fps on a 20-billion-sample US dataset [snippet: GPU Gems 2 ch. 2, Asirvatham and Hoppe].
- *CDLOD*: quadtree with vertex morphing; "requires quite a lot of draw calls" in WebGL [snippet: tschie/terrain-cdlod].
- The Trigger Rally WebGL racer drew a clipmap with vertex texture fetch [snippet: Game Developer].
- WebGL2 (GLES 3.0) guarantees vertex texture fetch.
- `R16F` is filterable in core GLES 3.0. `R32F` needs `OES_texture_float_linear`, which many phones lack, so manual
  bilinear on `texelFetch` would be needed for exact 2 m heights. (This is from the GLES 3.0 spec as I know it; I
  did not fetch it.)
- *Fit for this game:* the land is only 2 km and fits in memory. The physics-exact detail patch and the exact
  coarse-attribute interpolation that grass and patch rely on (`coarseLocate`) would all have to move to textures.
  The land is 87k triangles, 17% of the main pass. A clipmap is a big refactor for a medium gain. Tiling the
  existing mesh for culling and distance LOD (item P3) gets most of it for much less.

### 4.2 Lighting, shadows, atmosphere

**Baked lighting.**
- Arm/Google: "consider 'baking' [ambient occlusion and highlights] into the diffuse texture" [read: /textures].
- `graphics.md` 1c and 2a give the same advice.
- The sun direction is fixed per area (`sky.setLook`), so a load-time bake of hill shadow and sky occlusion is
  valid until night.

**Cascaded shadows.**
- r187 ships `SunLight`/`SunLightShadow` (CSM) in `examples/jsm/lights/`. Defaults: 1024² per cascade, cascades
  fitted to the view frustum out to `camera.far` [source: r187 `SunLightShadow.js`].
- Every cascade re-draws its casters. After item 1 that is cheap, but a baked far layer plus one near box gives
  shade to the horizon for less.

**Height fog and aerial perspective.**
- r187 has only linear `Fog` and `FogExp2` [source: `fog_fragment.glsl.js`].
- Exponential height fog has a closed-form integral along the view ray [snippet: Quilez "Better fog"]. My
  derivation: for density `a·exp(-b·y)` along a ray from height `oy` with rise `ky` over length `T`, the optical
  depth is `a·exp(-b·oy)·(1 - exp(-b·ky·T))/(b·ky)`. It tends to `a·T·exp(-b·oy)` as `ky → 0`. Check it against
  the article before use.
- Hillaire's LUT sky runs on "a low-end Apple iPhone 6s" [snippet: EGSR 2020], but needs render-to-LUT passes. An
  analytic sun-tinted fog is the mobile-sized version.

### 4.3 Resolution, antialiasing, frame pacing

**MSAA.**
- Chromium caps MSAA at 4x on Android [source: driver bug list entry 268].
- Chromium enables WebGL antialiasing through `EXT_multisampled_render_to_texture` where available [snippet:
  codereview.chromium.org 1142273003]. That extension resolves on tile.
- Arm puts 4x MSAA at "typically 1-2%" in its sample [snippet, via `graphics.md`].
- Not verified on any phone.
- Post-process AA (FXAA/SMAA) needs a full-screen render target and pass. Through `setEffects` that means a
  half-float target [source]. Avoid on mobile.

**Dynamic resolution.**
- PlayCanvas: mid-range phones "can have high resolution screens but low graphics capability", so the full device
  pixel ratio is costly [snippet: PlayCanvas manual].
- Unity scales when "the application [is] GPU-bound" [snippet].
- On Android, Chrome and WebView do not expose `EXT_disjoint_timer_query_webgl2` (driver bug list entry 256, per
  `graphics.md`). A governor therefore has to work from `requestAnimationFrame` intervals.
- Android thermal headroom runs 0.0 to 1.0. Do "not call it more than once every 10 seconds" or it returns NaN
  [read: developer.android.com/games/optimize/adpf/thermal]. It needs a small Java bridge in the APK.

**iPhone frame caps.**
- Safari caps `requestAnimationFrame` at 30 fps in Low Power Mode ("This is intentional") [snippet: WebKit bug
  215745].
- It caps at about 60 on ProMotion screens unless a feature flag is turned off [snippet: WebKit bugs 173434,
  272165].
- WKWebView apps stay at 60 [snippet].
- A governor that reads a steady 33.3 ms as "too slow" would drop resolution for nothing.

**Shader compile hitches.**
- `renderer.compileAsync(scene, camera)` exists in r187. It polls `program.isReady()`, which uses
  `KHR_parallel_shader_compile` when present [source: vendored build].
- MDN lists that extension for Chrome 76+, Android WebView and Safari 14.1+/iOS [source: BCD].
- Forum reports: `compile` misses objects not in the scene, and texture upload can be the real first-use stall
  [snippet].

### 4.4 Textures and precision

**Texture compression.**
- ETC2 is on "over 90%" of active Android devices and ASTC on "over 75%"; "ASTC is generally the best primary
  option" [read: /textures]. `graphics.md` quotes a newer Play page with higher figures.
- The game today has only procedural 256² textures (about 1 MB with mips), so KTX2 buys nothing now. It matters
  once G7 (textured ground) arrives.
- Use r187's `KTX2Loader` and Basis transcoder, vendored from the same release (rule 14).

**Precision.**
- three.js can compile in `mediump` (`precision` option) [source].
- World-space ground coordinates reach 1,024 m; in fp16 that is 0.5 m steps, which would wreck the texture
  coordinates. `vWPos` is already declared `highp`, which helps. Lighting and fog could be `mediump`.
- No measured gain found for WebGL. Experiment only.

## 5. The ranked plan

Before any of it: add a **breakdown scenario** to `tools/capture.cjs`. It should report main and shadow draws and
triangles per group, as in section 2, so every item below has a before and after in the repo (tooling commit,
`[skip ci]`). Every item also gets a URL switch (rule 3) so A/B checks run on the phone without menus.

How to read the frame-time column:
- No phone was measured.
- Gains are stated as the share of the measured triangles and draws removed, plus my reasoning on what that does on
  a mid-range phone: Adreno 6xx or Mali-G7x class, tile-based, about 300-700k triangles a frame and about 100-500
  draws as a practical range (Arm demo figure and forum figures above).
- On a tile-based GPU, vertex and binning cost scales with triangles submitted. CPU cost scales with draw calls.
  Fragment cost scales with pixels × shader.
- **The user checks the real numbers with the diagnostics panel** (frames a second, worst frame, drawing time,
  draw calls) before and after.

### Big wins first

| # | Change (files) | Visual gain | Frame-time gain, mid-range phone (reasoning) | Risk | Effort | Verify |
|---|---|---|---|---|---|---|
| **1** | **Shadow casters only near the box.** Put shadow "twins" on layer 1 and call `sun.shadow.camera.layers.set(1)` (r187 behaviour above). Each frame, copy into small `InstancedMesh` twins (capacity ~64-256 per kind, reused, no allocation: rule 10) only the instances within the shadow box plus a margin: trees, animals, stuff, buildings, traffic. The wheel and other single meshes get `layers.enable(1)`. Files: `main.js` (`setupShadows`, `aimShadow`), new `js/render/shadowCasters.js`, read-only hooks in `flora.js`, `stuff.js`, `animals.js`. Needs a per-kind spatial index, or a linear scan of ~30k instance positions (well under 1 ms in JS on a desktop; NOT VERIFIED on a phone; can be spread over frames). | None by itself. It pays for item 9 (a bigger box). | Shadow pass from 76-95 draws / 113-153k triangles to an estimated 5-20 draws / under 15k triangles. That is **27-31% of all draws and 18-23% of all triangles at gfx 0**. Draw-call CPU and shadow-map vertex work fall in proportion. | Low-medium. Felled, burning and moving things must copy the live matrix. Grass and tracks do not cast. | S-M | Headless: shadow draws and triangles before and after (breakdown); pixel diff of `run` shots near the tyre should be ~0. Phone: frames a second at aim with gfx "Best"; shadows under nearby trees and sheep look the same. |
| **2** | **Trees: per-instance culling and distance LOD, kept out to the fog.** Move canopies and trunks from per-species-per-quarter `InstancedMesh` into `BatchedMesh` (one per material: leaf, blade, bark; ~3 draws instead of 67). Each species gets three geometries: today's (to ~200 m); LOD1 at half the triangles (Arm's 50% rule) to ~700 m; LOD2, a 12-24 triangle blob with the canopy's baked colour, beyond. Switch with `setGeometryIdAt`, a few hundred trees a frame or when the camera has moved 10 m. Re-patch the foliage shader for `USE_BATCHING` (`batchingMatrix`, batch colour) through `patching()` (rule 12). Files: `flora.js`, `shade.js`. Hand-rolled fallback if `BatchedMesh` proves CPU-heavy: compact visible instances into `InstancedMesh` per band. | Same trees to the horizon. Far trees stop shimmering. Frees budget for denser woods. | Tree triangles from 148k to an estimated 35-60k (frustum: the landscape view is ~104° wide, so a third to a half is off-screen in most views; LOD bands). Draws 67 to ~3; shadow draws follow item 1. **About 17-22% of main-pass triangles, ~30% of main draws.** | Medium. Instance ids are used for hits, felling, charring and possums, so they must stay stable (`BatchedMesh` ids are). Multi-draw availability on WebView not device-verified. `sortObjects` CPU cost: measure, and turn it off if heavy. | M | Headless: triangles and draws by group; close-ups of each species at 3 distances, before and after; a sweep of LOD band edges for popping (`look=`). Phone: drawing time at the hilltop view; watch the band edges while rolling. |
| **3** | **Screen-size culling of small things; fences that still read far away.** Split fence, stuff and animal instanced meshes into 256 m cells with real bounding spheres (frustum culling starts working). Hide a cell's small kinds beyond the distance where they fall under ~2 px: battens and insulators ~120 m, posts ~350 m, small junk ~250 m. Keep posts on cells near fence lines the player is heading toward (fog-aware). The wire `LineSegments` already fade with distance and keep the line visible. Optional: one cheap far proxy per fence line (a 1-px dark strip). Files: `fences.js`, `stuff.js`, `animals.js`, `util.js instanced()`, `props.js stats()`. Physics colliders untouched (rule 7). | Less shimmer and crawling dots on far fences. No loss of view distance: nothing removed is bigger than ~2 px. | Fences 88k triangles to an estimated 15-30k, stuff and animals 56k to ~20-30k. **Another ~15-20% of main-pass triangles.** Draws: cells add some, frustum culling removes more. Net roughly even. | Medium. Fence state (lean, break) is indexed by instance and must move to (cell, index) as trees do. | M | Headless: breakdown before and after; `look=` pictures across the flats at 1915×862 (`--dpr 2`, which turns MSAA off as on a phone) to compare far fences. Phone: shimmer on far fences while rolling. |
| **4** | **Turn on 4x MSAA everywhere and lower the pixel-ratio cap.** `antialias: true` regardless of DPR. Caps 1.75→1.5 (Best), 1.75→1.4 (Balanced), 1.3→1.1 (Battery saver). Add `?aa=0/1` and `?dpr=` for A/B. File: `main.js` 80-103. | Clean edges on fences, posts, wires, trees and roofs. On a 6-inch screen 4x MSAA at 1.5 usually looks sharper than no AA at 1.75 (my judgement; the user checks). | **-27% pixels shaded at Best** (1601×721 → 1372×618 on a 915×412 phone), -36% at Balanced, -28% at Battery saver. MSAA is said to be "1-2%" on tile-based GPUs [snippet] with on-tile resolve, which Chromium uses where the driver offers it [snippet]. Not verified on any phone. | Medium. `antialias` is a context attribute, so switching needs a reload: keep it a load-time setting. Memory if a driver stores samples. | S | Headless cannot judge MSAA cost. Pictures at `--dpr 2` with and without. Phone: drawing time and frames a second at `?aa=1&dpr=1.5` against `?aa=0&dpr=1.75` on the same spot; look at a fence line 50 m off. |
| **5** | **Height fog with aerial perspective and sun tint** instead of linear fog. Exponential in distance with height falloff (section 4.2). Colour blends from a horizon haze to a warmer tint toward the sun. The fog-free skyline gets the same formula at its distance so the band seam disappears. Night keeps short fog. Implement by replacing `THREE.ShaderChunk.fog_*` once at start through `patch()` (asserted, rule 12) with a world-height varying. Files: `sky.js`, new `js/render/fog.js`, `mesh.js` (skyline colours), `areas.js` (per-area density and falloff). | **Big.** Ridges layer by distance, valleys hold haze, the far shore stays visible. The hill reads bigger. Hides LOD and cell changes far away. | About zero: a few ALU ops and one `exp` per fragment instead of `smoothstep`. The fog density can be set so the land is fully fogged no nearer than today (2.6 km), so the **view distance is kept or lengthened**. | Low. One palette and light story (rule 22): fog colour must match the sky gradient. | S | Headless: hilltop and low `look=` pictures before and after; contrast check of HUD text over the new haze (rule 20). Phone: the user judges the look. |
| **6** | **One baked "shade map" for the whole hill**: hill shadow toward the fixed sun, sky occlusion from the heightfield, and tree and building shadows stamped from the canopy footprints. RG8, 512² or 1024² over 2 km. Built at load in a worker or chunked, and re-stamped in a small rectangle when a tree falls or burns. Sampled once in the ground shader (`groundMaterial.js`) and in grass roots. It **replaces the 1,825 blended `treeShade` quads**. Files: new `js/world/terrain/shadeMap.js`, `groundMaterial.js`, `shade.js` (removed), `grass.js`. Matches G3 in the plan. | **Big.** Every tree and shed casts a soft shadow to the horizon; valleys and lee slopes darken. No more pasted-on look away from the tyre. | +1 fetch on the ground, −1 blended draw of 1,825 quads (overdraw under every tree). About neutral. | Medium. Bake time on a phone (budget ~100-300 ms, off the main thread). Fixed sun per area; night turns it down. | M | Headless: pictures at 3 spots; bake time in the report (software CPU, relative). Unit test: shade values for a known heightfield (logic is Node-importable). Phone: load time. |
| **7** | **Frame-time governor** instead of the one-shot step down. Smooth the `rAF` interval (`1 - exp(-k·dt)`, rule 9). Step the pixel ratio in 0.1 steps between the level's floor and cap with hysteresis (down after 2 s over budget, up after 8 s comfortably under). Change it only at aim, result or menus, or at most every 5 s in a run. Recognise fixed caps: steady 33.3 ms (iOS Low Power Mode) or 16.7 ms is a cap, not slowness. In the APK, read thermal headroom through a bridge no more than every 10 s and lower the target above 0.85. Never write the step-down to `localStorage` without the player choosing. Files: `game/graphics.js` (pure logic, unit-tested), `main.js`, `tyreroll-android` (bridge). | Steadier motion. Highest sharpness the phone can hold. No permanent downgrade after one hot session. | Holds the frame rate instead of halving it under load. The gain is consistency, not a fixed number. | Medium. Resolution pumping if tuned badly. A canvas resize reallocates buffers, which is a small hitch, so change rarely. | M | Unit tests on synthetic interval traces (30 Hz cap, 60 Hz cap, throttled, recovering). Headless: `?gfx` pinned still works. Phone: a 10-minute session, watching the diagnostics readout. |
| **8** | **Cheaper ground pixels and less overdraw.** (a) In the ground fragment shader, branch on camera distance: beyond ~250 m skip the fine fetches (`tA` blades at 0.4/m, `bc2`, terracettes) that are already averaged by the mipmaps there. (b) Draw the sky dome and skyline **after** the opaque scene (`renderOrder`, depth test at the far plane) so covered sky pixels are rejected early on GPUs without full hidden-surface removal. (c) Merge the 18 cloud sprites into one instanced quad mesh (−10 draws). Files: `groundMaterial.js`, `sky.js`, `mesh.js`. | None if thresholds are right (verify by picture diff). | Ground fragment cost down an estimated 15-30% on the far half of the screen; sky overdraw removed on Adreno-class GPUs; −10 draws. | Low. | S | Headless: picture diffs at 3 spots under ~0.5% of pixels. Phone: drawing time at the hilltop view. |

**Where items 1 to 8 should land (estimate):**

| | Main-pass triangles | Draws per frame |
|---|---|---|
| Now, gfx 0 | ~515k (plus 113-153k shadow) | 280-310 |
| After items 1 to 8 | ~280-330k (plus <15k shadow) | ~140-170 |

The 250k / 120 budget comes within reach with P2 and P3 below. Pixels shaded drop by 27% at Best (item 4).

### Polish (after the big wins, roughly in order)

| # | Change | Gain | Risk / effort | Verify |
|---|---|---|---|---|
| P1 | **Warm the shaders at load**: after the world is built, `await renderer.compileAsync(scene, camera)` with every look variant made visible for one frame (fire, explosion, charred, night, other areas' palettes) behind the loading veil. `main.js`. | No first-use hitch when something catches fire or explodes. | Low / S | Headless: `renderer.info.programs` count stays flat during a run. Phone: no stall on first fire. |
| P2 | **Fewer small draws**: targets (27 draws for 2.6k triangles: one instanced mesh per part), stuff types into one `BatchedMesh` per material, animals per material. `targets.js`, `stuff.js`, `animals.js`. | −40 to −70 draws. | Medium / M | Breakdown. |
| P3 | **Terrain tiles**: cut the land mesh into 8×8 tiles of 256 m, each built at two error levels (today's, and about 4× coarser). Pick per tile by camera distance and frustum, with skirts for cracks. In one `BatchedMesh` so it stays 1 draw: same attributes, identity matrices. Shader patch already uses `modelMatrix`; add a `USE_BATCHING` check. `mesh.js`. Keep the patch as is. The GPU clipmap is only for later, if terrain shows up as the bottleneck on the phone. | Land triangles 87k → ~40-55k (estimate); finer far tiles near the camera wherever it is, not only near launch sites. | Medium / M | Breakdown; crack check pictures along tile edges. |
| P4 | **Remove the `discard` from opaque ground**: draw the patch grids first writing stencil, then the land with a stencil test (`stencil:true` context attribute; material stencil properties exist in r187). `groundMaterial.js`, `patch.js`, `main.js`. | Restores early depth and hidden-surface removal on Mali and Apple for most of the screen. Unknown on Adreno. | Medium / M. **Measure first** with a `?nodiscard` hack on the phone. | Phone A/B only. |
| P5 | **Bigger near shadow** once item 1 is in: box 46 → ~80 m at 2048² (texel 2.2 → 3.9 cm). Or, high tier only, r187 `SunLight` with two cascades, with casters limited the same way (check that `SunLightShadow` respects shadow-camera layers before relying on it). | Real shadows on more of the scene round the tyre; the baked map covers the rest. | Low-medium / S | Pictures near the tyre; drawing time. |
| P6 | **Vertex AO and edge darkening baked into prop and building vertex colours** (`StaticBuilder`, `GeoBuilder`, `kits.js`). | Props stop looking pasted on. | Low / M | Close-ups. |
| P7 | **Grass far blend**: colour the ground under the grass ring and the outer blades from the same slope/wetness tint so the 42 m ring edge disappears. | Seamless meadow. | Low / S | Pictures. |
| P8 | **`mediump` experiment** for lighting and fog with `highp` world coordinates. `?prec=m`. | Possibly cheaper fragments on Mali and Adreno. Unmeasured anywhere. | Medium / S | Phone A/B only; picture check for banding. |
| P9 | **KTX2 (ASTC with ETC2 fallback) and a texture array** when real ground textures arrive (G7): vendor r187 `KTX2Loader` plus the Basis transcoder; record in CREDITS.md. | Real textures at a quarter of the memory. | Medium / M | Memory in diagnostics; pictures. |

### Not recommended now

- **Post-processing passes** (FXAA, SMAA, bloom, SSAO) through `EffectComposer` or r187 `setEffects()`. Full-screen
  half-float targets and passes cost fill and bandwidth on a fill-bound phone. ARCHITECTURE.md also says "no
  post-processing". Colour grading belongs in tone mapping (G10).
- **Depth prepass.** Apple and Mali already remove hidden fragments. A prepass doubles the vertex work, which is
  the very thing this game has too much of.
- **WebGPU, TSL, node materials** (rule 13), including the three.js `Impostor` addon.
- **Alpha-tested leaf cards** on the Battery-saver and Balanced levels (discard; overdraw).
- **Third-party runtime libraries** (InstancedMesh2, BVH packages): see section 7.

## 6. How the view distance is kept, or lengthened, while cost falls

- **Nothing visible is removed.**
  - Trees stay drawn to the fog, as blobs far off (item 2).
  - Fence lines keep their wires and, beyond post range, an optional 1-px strip (item 3).
  - Only things under ~2 px are culled. They are currently noise, not detail.
  - The land stays whole to the map edge, plus the ring and the skyline.
- **The fog becomes a distance cue instead of a wall** (item 5). Height and aerial colour make 500 m, 1 km and 2 km
  read as different distances, and the land need not go fully to fog before today's 2.6 km.
- **Shade reaches the horizon** (item 6), so far slopes have form.
- **The money saved buys more.**
  - Optional raise of the fog's full-cover distance toward 3 km.
  - Denser far woods (LOD2 blobs cost ~16 triangles each).
  - A bigger near shadow box (P5).
- **Camera far plane stays 6,500 m.** `EXT_clip_control`/`reversedDepthBuffer` is in r187 and would improve far
  depth precision if z-fighting ever appears on far hills. That is not needed today, and the extension is not on
  every phone.

## 7. Constraint conflicts found

1. **The game breaks its own budget.** ARCHITECTURE.md: "under ~250k triangles, under ~120 draw calls". Measured:
   515-678k triangles and 204-310 draws at gfx 0, and ~500k / ~150-220 even at gfx 2. Either the budget or the
   scene must change; this plan changes the scene.
2. **"No runtime npm packages" (CLAUDE.md) against today's standard three.js answers.**
   - Per-instance culling, BVH and LOD are usually done with `@three.ez/instanced-mesh`,
     `@three.ez/batched-mesh-extensions`, `three-mesh-bvh` and `meshoptimizer`. The official r187
     `webgl_batch_lod_bvh` example even loads them from a CDN.
   - Under the rules these cannot ship. The plan uses r187 core `BatchedMesh` and hand-written LOD geometry instead.
   - LOD meshes for code-built models must also be generated in code. `npx` simplification only helps for
     imported GLBs.
3. **Rule 14's scope** says add-ons are "vendored from the same three.js release". The `SunLight` addon (P5) and
   `KTX2Loader` (P9) qualify. Third-party libraries do not.
4. **Rule 12 and global fog.** Replacing `ShaderChunk.fog_*` is a patch to every material at once. It must go
   through `patch()` with assertions, and a three.js upgrade must re-check it.
5. **`antialias` cannot change at run time.** It is a context attribute, so item 4 is a load-time choice. Today's
   rule (`dpr < 2`) turns MSAA off on nearly every phone, while every headless screenshot (DPR 1) has it on. The
   pictures used for review are better than what players see.
6. **The automatic step-down is saved for good** (`localStorage` `tyreroll.gfx` in `setGfx` with `remember`
   true). One throttled session on a hot day lowers quality permanently unless the player opens Settings. Item 7
   fixes this.
7. **iPhone frame caps** (30 in Low Power Mode, 60 on ProMotion and in WKWebView [snippets]) would fool a naive
   governor.
8. **`BatchedMesh` changes the shader path** (`USE_BATCHING` instead of `USE_INSTANCING`). The foliage, ground and
   grass patches written for instancing need batching variants. Each must assert it applied (rule 12).

## 8. How each item is checked

**Headless, on every change.**
- `npm test`.
- `node tools/capture.cjs run --gfx 0` and `--gfx 2`: draws and triangles at the same moments, 0 errors and 0
  warnings, `shaders.failed` empty.
- The proposed breakdown scenario: main and shadow per group.
- `look=` pictures at the hilltop and the flats, at `--dpr 2` so MSAA matches a phone, compared before and after.
- `closeups` for LOD models.
- Two-tab check for anything a watcher sees (rule 19): culling must follow each phone's own camera.

**On the phone, by the user (NOT VERIFIED here).** Open the diagnostics panel (`?diag`) and note frames a second,
worst frame, drawing time and draw calls at three places:
1. the aim screen at the summit;
2. a run through the trees;
3. the hilltop POV view.

Do this before and after each big item, on the same phone, with the phone cool and charging state noted.

Things to look for:
- LOD pops when rolling toward woods;
- shimmer on fences 50-200 m away;
- whether the far shore reads as far;
- whether shadows under nearby sheep and trees are unchanged (item 1);
- whether the picture stays sharp after 10 minutes of play (item 7);
- on an iPhone, the same in Low Power Mode.

## 9. Could not verify

- Any phone frame time, GPU time or thermal behaviour. Every frame-time gain above is an estimate from triangle,
  draw and pixel counts.
- Per-draw CPU cost of WebGL in Android WebView or iOS Safari. No measured figure found.
- `WEBGL_multi_draw` on real Android WebView and iOS devices. Only MDN compatibility data and the absence of a
  Chromium blocklist entry; web3dsurvey and caniuse were blocked.
- Whether Chromium on a given Android phone resolves MSAA on tile (`EXT_multisampled_render_to_texture`) or by a
  blit. Same question for iOS WKWebView.
- The real cost of `discard` on Adreno (sources disagree) and the Mali and Apple statements beyond snippets (Arm
  and Imagination sites blocked).
- `BatchedMesh` CPU cost on a phone. Forum reports of high CPU were snippets only.
- The Quilez fog formula and the Ghost of Tsushima, GPU Gems 2 and Hillaire figures: snippets only. The fog
  integral above is my own derivation.
- Whether r187 `SunLightShadow` honours `shadow.camera.layers` like `DirectionalLight` shadows do. The layers rule
  is verified only in `WebGLShadowMap.js`. I did not trace the SunLight path through it.
- Safari and WKWebView `requestAnimationFrame` caps: WebKit bug comments only.

## 10. Looks: lighting, models and effects (added 2026-12-09)

Sections 1 to 9 are about drawing less, plus fog and shade. This section covers the other half of the request:
better lighting, more detailed cars, houses and props, and better explosions. Section 10.5 explains how they fit
into the frame-time budget that items 1 to 4 free up.

Marks used only here: **[practice]** is common practice in games, written from what I know. I did not fetch a
page for it in this session, so its cost on a phone is NOT VERIFIED.

### 10.1 What the picture is made of now (OBSERVED, Awhitu, 2026-12-09)

These were measured in the running game (`snapshot`, scene walk) and in "before" pictures taken at `--dpr 2`
(scratch script `gfx/shots.cjs`, not in the repo).

- **Lighting.**
  - One `HemisphereLight` (sky `0xd4e9ff`, ground `0x66703f`, intensity 1.0) and one sun (`0xfff0d8`, 2.5).
    `NeutralToneMapping`.
  - Materials: 446 Lambert, 3 Phong, 35 Basic.
  - No environment map, no light probe, no specular highlights anywhere. A shaded side has the same flat
    colour in every direction and on every object.
  - The grass reads as one saturated green.
  - Nothing shines: not car paint, glass, water or iron roofs.
  - Outside the 46 m shadow box, nothing but trees darkens the ground where it stands. Everything else looks
    pasted on.
- **Models.**
  - Car: 728 triangles, about 30 boxes plus 14-sided wheels. Ute 796, quad 540, boats 44-88.
  - Farmhouse: about ten boxes and a hip roof. All Awhitu farm buildings together come to 3,054 triangles.
  - Houses have dark rectangles for windows, with no frames, sills, gutters or eave depth.
- **Explosion** (`mayhem.js` `fx('boom')`):
  - 68 round soft dots (orange, yellow, dark) and 50 spark dots, with up to 14 cube debris pieces;
  - a 0.45 full-screen flash and a scorch mark.
  - At 25 m it is a small orange cluster about 5% of the screen high. There is no fireball shape, no smoke
    column, no shockwave and no light on the ground or nearby things in daytime.

### 10.2 Lighting (the biggest gain for the least cost)

| # | Change | What the player sees | Cost (reasoning) | Verify |
|---|---|---|---|---|
| **L1** | **Sky light from the sky itself.** Replace the hemisphere light with a `LightProbe` (spherical harmonics, 9 colours) worked out in JS from the same gradient `sky.js` draws, per area and time of day. Keep a weak hemisphere or none. Checked: r187 Lambert includes `lights_fragment_begin`, which adds the probe [source]. Files: `sky.js`, `areas.js`. | Shaded sides turn sky-blue from above and pick up warm green-brown bounce from below, varying smoothly with direction. Japan, Nepal and Awhitu each get their own sky colour on everything. | About the same as the hemisphere light: a few multiply-adds per fragment. | Node test: the probe coefficients for a known gradient. Pictures before and after at three spots. |
| **L2** | **One light story per area, plus a grade in the tone-mapping chunk.** Lower, warmer sun (about 25-35° high: longer shadows, modelled hills); cooler sky fill; a small rim from behind the camera's usual view. Grade by patching `tonemapping_fragment` through `patch()`: lift shadows slightly toward blue, warm highlights, and a saturation curve that tames the neon greens. A/B `NeutralToneMapping` against `AgXToneMapping`. This is the art bible of rule 22: write it down in `tyreroll/docs/` first. | The single biggest "looks like a real game" change. Depth and shape in every view; colour that holds together. | Zero passes. A few ALU ops per pixel in a chunk that already runs. | Pictures across all four areas; contrast check of HUD text (rule 20). |
| **L3** | **Reflections only where things should shine.** At area load, make one small environment map from the sky dome with `PMREMGenerator.fromScene` (core r187 [source]). Use it only on car paint, glass, water, corrugated iron and chrome: car paint and glass on `MeshStandardMaterial` (paint roughness ~0.35, a little metalness), iron roofs and water on Lambert or Phong with `envMap` and `reflectivity`. Everything else stays Lambert. | Cars gleam, windows show the sky, roofs catch the light, the sea gets a sheen. | PBR costs more per pixel than Lambert [practice], but these surfaces cover a small part of the screen. One 128-256 px PMREM texture (a few MB at most). | Close-ups; `programs` count. Phone: drawing time with five cars in view. |
| **L4** | **Contact shade under everything.** (a) Vertex ambient occlusion baked into `StaticBuilder`, `GeoBuilder` and kit models: darker wall bases, under eaves, in wheel arches (this is P6, moved up). (b) A soft dark blob under every car, animal, prop and building beyond the shadow box, stamped into the shade map (item 6) or drawn as one instanced quad mesh until item 6 lands. | Things sit on the ground instead of floating. The cheapest large gain after L2. | (a) free at run time. (b) one draw, or free once it is in the shade map. | Pictures; the draw count. |
| **L5** | **Explosions and fire light the world in daytime.** Up to four "flash lights" as uniforms (position, radius, colour, strength) in the shared Lambert patch: the ground, buildings and props turn orange around a blast for 0.2-0.5 s. They are uniforms, not `PointLight`s, because adding a light changes the light count and recompiles every program mid-run (a hitch). | Blasts feel big and hot; nearby walls and grass flare. | A short loop in every lit fragment, skipped when all four are off (uniform branch). | Pictures at 0.05 s and 0.3 s after a boom; `programs` count stays the same. |
| **L6** | **Glints and glow without post-processing.** Sun glitter on the sea and wet roads (a specular term in the sea shader). Additive camera-facing glow sprites on the sun, fire, headlights and blasts as a stand-in for bloom. | Sparkle and heat with no full-screen pass. | A few sprites; the sea term is per pixel on the sea only. | Pictures. |

### 10.3 Models

The rule: detail goes where the camera is close, and levels of detail handle the rest. Items 2 and 3 free about
200k triangles; a fraction of that buys a lot of close-up detail.

| # | Change | What the player sees | Cost | Verify |
|---|---|---|---|---|
| **M1** | **Cars and utes, three levels.** Close (within ~40 m), about 3-5k triangles: body from an extruded side profile with bevels (`ExtrudeGeometry`, core), wheel arches, rounded roof and bonnet, separate glass (L3), recessed head and tail lights with emissive lenses, spoked rims, bevelled tyres, seats and wheel seen through the glass, mirrors, wipers. Middle (to ~250 m): today's ~730-triangle model. Far: a 12-triangle box. **Wrecks:** on a hard hit, crush the vertices near the hit point (once, on that car's own copy), throw the bonnet, doors and bumper as debris, char the paint by vertex colour, and leave it burning. Files: `traffic.js`, `debris.js`. | Real-looking cars, and a crash that reads as a crash. | Eight cars per road, usually one or two close: about +5-10k triangles in a typical view. | Close-ups at three distances; a crash series of pictures. |
| **M2** | **Houses, sheds, toll booths, shrines.** Roofs with overhang, fascia and gutters; corrugated iron as real ridges near the camera (stripes in the shader further off); weatherboard lines from world height in the shader (no texture); windows with frames, inset glass (L3) and sills; doors with steps; chimney caps; porches with posts and rails. Lit windows at night. When one breaks, it falls into boards, sheets of iron and glass, not cubes. About 1.5-4k triangles per building close up, today's level beyond ~150 m. Files: `scenery.js`, `buildings.js`, `kits.js`, `wrecks.js`. | Buildings that look built. | Few buildings are close at once: about +5-15k triangles in a typical view. | Close-ups of every building kind. |
| **M3** | **Soft tree canopies at no triangle cost.** Point canopy normals outward from the canopy centre ("spherized" normals [practice]) so a low-poly crown shades round and soft instead of faceted; per-tree colour variation; light coming through the leaves when the sun is behind them. Files: `flora.js` (geometry normals, one patch). | Trees look full and soft, not like cut gems. | None: same triangles, one more line in the foliage patch. | Close-ups of each species. |
| **M4** | **Debris shaped by what broke**: planks, glass shards (they glint, L3), iron sheets, tyre chunks, hay tufts, brick bits, instead of cubes. One instanced mesh per shape (4-6 draws instead of 1), same pool rules (rule 10). File: `debris.js`. | Smashes read as wood, glass and metal. | +3-5 draws; the triangle count stays small. | Pictures of each smash kind. |
| **M5** | **Animals and people a little rounder** close up only (more segments at the near level). | Less boxy sheep and cows near the tyre. | Small, near level only. | Close-ups. |

**How models are made (a decision for you).**
1. **Keep building them in code (recommended).** No asset pipeline, full control of the palette, and the APK
   stays small.
2. **Model the hero car in Blender and ship a compressed GLB.** This needs `GLTFLoader` and the meshopt decoder
   vendored from r187 (rule 14). Worth it only if a code-built car does not satisfy.
3. **CC0 model packs** (for example Kenney or Quaternius). Fast, but the style may not match and every file goes
   in `CREDITS.md` (rule 22).

### 10.4 Explosions, fire and smashes

| # | Change | What the player sees | Cost | Verify |
|---|---|---|---|---|
| **E1** | **A staged explosion**, all from fixed pools (rule 10), sized by the blast radius (drum, pump, fuel tank). See the stages below the table. | An explosion with a shape, a fireball, a column of smoke and a hit on the ground. It finally looks like a reward. | Mostly fill rate (big see-through sprites near the camera). Cap the screen area: fade sprites that come close to the camera, fewer and smaller at the lower graphics levels. About 4-6 draws while it lasts. | Picture series at 0.05, 0.2, 0.6, 2 and 5 s; `programs` count flat (P1 pre-compiles at load). Phone: drawing time during a fuel-tank blast. |
| **E2** | **Cars explode as cars**: the body is kicked up and flips (visual only, rule 7), panels fly (M1), and it stays as a burning wreck. | The traffic smash pays off. | Small. | Picture series. |
| **E3** | **Fire as flames, not dots**: crossed quads with an animated noise flame shader (no texture files), heat colours, smoke rising from it. | Burning trees, hay and cars look alight. | A few draws while something burns. | Pictures. |
| **E4** | **Impacts by material**: dust shaped by the ground type, wood splinters, glass sparkle, water sheets and droplets. | Every hit reads as what it hit. | Same pools. | Pictures. |
| **E5** | **The particle system it all needs**: replace the one `Points` cloud with instanced camera-facing quads (rotation, stretch along velocity, size and colour over life, soft fade near the ground). Use a procedural flip-book atlas drawn once at load into a canvas, so there are no image files. Keep one or two draws and fixed pools. File: `particles.js`. | Everything above, plus nicer dust and spray everywhere. | About the same as today for the same count; the shapes cost nothing extra. | Unit test: no allocation after warm-up, and the pool wraps. Pictures. |

**The stages of E1:**
1. 0-60 ms: a white-yellow core flash sprite, the flash light (L5), and the existing screen flash (follows the
   Flashes setting, no more than three a second, rule 16).
2. 0-0.4 s: a fireball of a few noise-displaced spheres. Colour runs white, yellow, orange, dark red; it swells,
   then dissolves into smoke [practice: the "toon fireball"].
3. 0.2-4 s: a smoke column of 10-20 large soft sprites, shaded lighter on the sun side. The big blasts get a
   mushroom.
4. A shockwave: a ground ring that races out in 0.25 s, with a ring of dust in the ground's own colour.
5. Sparks as streaks stretched along their motion; embers that fall and fade.
6. Debris (M4); burning pieces trail smoke.
7. What stays: the scorch mark (exists), small fires, smoke for several seconds.

### 10.5 Order and budget

| Phase | Items | Why in this order |
|---|---|---|
| A. Buy frame time | 1, 2, 3, 4 | Frees about 200k triangles and about 130 draws. Everything after spends it. |
| B. Cheap, large look gains | L2 (light story and grade), L1 (sky probe), L4 (contact shade), M3 (soft canopies), 5 (height fog) | Almost free per frame. This is most of the "looks much better" change. |
| C. Effects | E5, then E1, L5, E2, E3, E4 | Explosions are the game's reward moment; they need E5 first. P1 (pre-compile) goes with it. |
| D. Assets | M1, M2, M4, L3, L6, M5 | Most work. Done after the light so models are judged in the final light. |
| E. The rest | 6 (shade map), 7 (governor), P-items | As in section 5. |

**Budget estimate at gfx 0, typical view:**

| | Triangles | Draws | Today |
|---|---|---|---|
| After phase A (section 5) | ~280-330k | ~140-170 | ~515k / 280-310 |
| Phases B-D add | +20-40k near the camera, +1 env texture | +8-12 while effects run | |
| **Total** | **~300-370k** | **~150-180** | |

That is still well under today's numbers, but above ARCHITECTURE.md's 250k / 120 budget. The P-items close
part of that gap. Either the budget gets raised after phone measurements or the near levels get trimmed. The
user's phone readings decide.

### 10.6 How each look item is checked

- **Before and after pictures** from the same camera (`look=`, `closeups`, a scripted boom series), at
  `--dpr 2`. Keep the before set in `.capture/before` (CLAUDE.md, tyreroll-verify).
- **Unit tests in Node:**
  - L1: probe coefficients for a known gradient.
  - E5: pool wraps with no allocation after warm-up.
  - E1: no more than three flashes a second.
  - M1: the near car stays under its triangle budget.
  - Shader patches assert that they changed the shader (rule 12).
- **Headless numbers:** triangles, draws and `programs` before and after, and no new program on the first
  explosion or fire.
- **The phone (the user):** drawing time and frames a second in the diagnostics panel at the hilltop view,
  during a fuel-tank blast, and with cars close. Whether it looks better is your call.

### 10.7 Could not verify (this section)

- **Lambert against Standard on phones.** No phone was measured for the per-pixel cost of `MeshStandardMaterial`
  against Lambert.
- **Explosion cost on a phone.** The cost of big transparent sprites near the camera (overdraw) is NOT
  VERIFIED.
- **Look.** Whether the light story, grade and models look better is a judgement for the user. Pictures can
  show the change but not decide it.
- **Sources.** The [practice] techniques were not checked against a source in this session.

## Sources

**Read in full.**
- Google/Arm art guides:
  - [geometry](https://developer.android.com/games/optimize/geometry)
  - [textures](https://developer.android.com/games/optimize/textures)
  - [materials](https://developer.android.com/games/optimize/materials)
  - [thermal API](https://developer.android.com/games/optimize/adpf/thermal)
- Apple, [Tailor your apps for Apple GPUs and TBDR](https://developer.apple.com/documentation/metal/tailor-your-apps-for-apple-gpus-and-tile-based-deferred-rendering)
- Chrome, [Large scene rendering](https://developer.chrome.com/docs/modern-web-guidance/guides/performance/large-scene-rendering)
- GitHub READMEs: [agargaro/instanced-mesh](https://github.com/agargaro/instanced-mesh), [agargaro/octahedral-impostor](https://github.com/agargaro/octahedral-impostor)

**Source read.**
- three.js r187: `src/objects/BatchedMesh.js`, `src/renderers/webgl/WebGLShadowMap.js`, `WebGLRenderLists.js`,
  fog chunks, `examples/jsm/lights/SunLight*.js`, `examples/webgl_batch_lod_bvh.html`. Sparse clone of tag r187
  from https://github.com/mrdoob/three.js.
- The vendored `vendor/three.module.min.js`.
- Chromium [`gpu_driver_bug_list.json`](https://github.com/chromium/chromium/blob/main/gpu/config/gpu_driver_bug_list.json).
- MDN browser-compat-data: [`WEBGL_multi_draw`](https://github.com/mdn/browser-compat-data/blob/main/api/WEBGL_multi_draw.json), [`KHR_parallel_shader_compile`](https://github.com/mdn/browser-compat-data/blob/main/api/KHR_parallel_shader_compile.json).

**Snippets only.**
- Arm, [Hidden surface removal in Mali GPUs](https://developer.arm.com/community/arm-community-blogs/b/mobile-graphics-and-gaming-blog/posts/hidden-surface-graphics-removal-methods-in-mali-gpus)
- Apple WWDC20, [10632](https://developer.apple.com/videos/play/wwdc2020/10632)
- Qualcomm, [Adreno FAQ](https://developer.qualcomm.com/sites/default/files/docs/adreno-gpu/snapdragon-game-toolkit/gdg/gpu/faq.html)
- Mesa, [freedreno LRZ](https://docs.mesa3d.org/drivers/freedreno/hw/lrz.html)
- three.js forum:
  - [A forest of octahedral impostors](https://discourse.threejs.org/t/a-forest-of-octahedral-impostors/85735)
  - [BatchedMesh CPU](https://discourse.threejs.org/t/significant-performance-drop-and-high-cpu-usage-with-batchedmesh/67324)
  - [compileAsync](https://discourse.threejs.org/t/reduce-first-render-lag-renderer-compileasync-is-not-doing-anything/86191)
- [GPU Gems 2 ch. 2](https://developer.nvidia.com/gpugems/gpugems2/part-i-geometric-complexity/chapter-2-terrain-rendering-using-gpu-based-geometry)
- [terrain-cdlod](https://github.com/tschie/terrain-cdlod)
- [Trigger Rally terrain](https://www.gamedeveloper.com/programming/webgl-terrain-rendering-in-trigger-rally-part-1)
- [Quilez, Better fog](https://iquilezles.org/articles/fog/)
- [Hillaire 2020](https://diglib.eg.org/handle/10.1111/cgf14050)
- [Chromium MSAA via render-to-texture](https://codereview.chromium.org/1142273003)
- [PlayCanvas device pixel ratio](https://developer.playcanvas.com/user-manual/optimization/runtime-devicepixelratio/)
- WebKit bugs [215745](https://bugs.webkit.org/show_bug.cgi?id=215745), [173434](https://bugs.webkit.org/show_bug.cgi?id=173434), [272165](https://bugs.webkit.org/show_bug.cgi?id=272165)
- [GDC 2021 Ghost of Tsushima grass](https://gdcvault.com/play/1027214/)
