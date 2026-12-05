> Research report written by a research agent on 2026-12-05 for the v1.16 plan. Kept as delivered.
> Each claim is marked by the report itself as read from the source or taken from a search snippet;
> nothing here was tested on a phone. Paths under `/tmp/...` were temporary and no longer exist.

# Visual upgrade research: Three.js r170 game in Android WebView (as of 2026-12-05)

## Read this first

**Access limits.** This session could only reach github.com, raw.githubusercontent.com, developer.android.com and the npm registry. threejs.org, the three.js forum, developer.chrome.com, chromestatus.com, caniuse.com, developer.arm.com, docs.qualcomm.com, khronos.org, jcgt.org, iquilezles.org and gdcvault.com were all blocked. To compensate I read:
- the three.js repository directly (tag r170, and `dev` at 2026-12-05, which is r188dev);
- Chromium source on GitHub;
- the Arm-authored art guides re-hosted on developer.android.com.

Everything else is marked "snippet" and should be treated as unconfirmed.

**Source marks.** [source] = code or docs I read directly in a repo checkout. [read] = page fetched and read (GitHub pages via a summarising fetch tool, so wording may be approximate). [snippet] = search-result snippet only.

**Biggest single finding: upgrade three.js before building anything.** r170 dates from 2024-10-31; the current release is r187 (2026-10-30) [npm registry, read]. Since r170, `WebGLRenderer` gained three things that directly serve this brief:
- **Cheaper shadow filtering (r182).** r170 `PCFShadowMap` does 17 manual RGBA-unpacked depth compares per pixel and `PCFSoftShadowMap` does 16 [source: r170 `shadowmap_pars_fragment.glsl.js`]. Current code uses native depth textures with `sampler2DShadow` and 5 Vogel-disk taps [source: dev]. The PR author reported one test going from 8 to 18 fps on a Pixel 3a [read: https://github.com/mrdoob/three.js/pull/32303].
- **Built-in cascaded sun shadows (r186).** The `SunLight` addon gives two cascades in one atlas, fitted with a bounding sphere, texel-snapped and blended [source: dev `examples/jsm/lights/SunLightShadow.js`; read: https://github.com/mrdoob/three.js/pull/34221].
- **Clouds in the `Sky` addon (r186)** [source: dev `Sky.js`; read: https://github.com/mrdoob/three.js/releases/tag/r186].

Migration notes are at https://github.com/mrdoob/three.js/wiki/Migration-Guide [read]. The ones that matter here: `PCFSoftShadowMap` is deprecated in r182, and the `Sky` look changed in r183 and r186.

---

## 1. Shadows

**1a. Two-cascade sun shadows.**
- **Gain:** large. Real tree, fence and prop shadows out to a few hundred metres instead of a 14-46 m patch.
- **Cost:** every cascade re-submits the shadow-casting scene, so 150-200 draw calls becomes roughly that times (1 + cascades). On r170 add 17 taps per shaded pixel.
- **Risk:** medium. The danger is vertex and draw-call load, not fill.
- **On r170:** use `CSM` from `three/addons/csm/CSM.js` [source]:
  - Defaults are `cascades` 3, `shadowMapSize` 2048, `mode` 'practical', `lightMargin` 200, `maxFar` 100000, `fade` false. Set `maxFar` explicitly.
  - Each cascade is a separate `DirectionalLight` with its own map. Extents are fixed and the centre is texel-snapped, so it is stable.
  - `csm.setupMaterial()` overwrites `material.onBeforeCompile`, and the constructor replaces the global `ShaderChunk.lights_fragment_begin` and `lights_pars_begin`. Any existing `onBeforeCompile` (wind, grass) must be chained by hand.
  - `CSMShadowNode` is WebGPURenderer-only.
- **On r186+:** `SunLight` from `three/addons/lights/SunLight.js`. Direction comes from `sun.position`; the only tuning value is `sun.shadow.camera.far`; default is 1024 px per cascade.
- **Avoid:** `VSMShadowMap` (receivers also cast, plus a two-pass blur per map [source]) and PCSS (not built in; needs a shader patch with many taps).

**1b. Cached far shadow, updated rarely.**
- **Gain:** keeps distant shadows at a fraction of the cost.
- **How:** `light.shadow.autoUpdate = false`, then `light.shadow.needsUpdate = true` when a refresh is wanted. This is honoured per light [source: r170 `LightShadow.js`, `WebGLShadowMap.js` line 110].
- **Caveat (my inference from the code):** both `CSM` and `SunLight` refit cascades to the view frustum every frame, so a stale map stops covering the view when the camera turns. Build the far layer as a separate player-centred, texel-snapped `DirectionalLight` with a wide ortho box. Refresh it every N frames or after the player moves some distance.
- **Also:** let only trees and large props cast into it. Arm: "limit the amount of geometry that casts shadows" [read: https://developer.android.com/games/optimize/lighting-for-mobile-games-with-unity].
- **Risk:** low to medium (popping on refresh).

**1c. Baked terrain shadow map for static trees.**
- **Gain:** grounds every tree across the 2 km with no runtime shadow pass; replaces blob shadows at distance.
- **How:** a build step casts the heightfield and tree canopies towards the sun into a single-channel world-space texture, sampled in the terrain shader.
- **Cost:** one texture fetch.
- **Risk:** the sun direction is fixed, which conflicts with time-of-day unless several angles are baked.
- **Support:** Arm calls baked lighting "the best initial approach to lighting on a mobile platform" [read, same page]. This is a design recommendation; I found no three.js-specific write-up.

Contact shadows: the only official three.js example is WebGPU-only (r182 notes [read]). Skip.

## 2. Ambient occlusion and grounding

**2a. Bake AO into vertex colours.**
- **Gain:** high for low-poly Lambert meshes (canopy depth, dark trunk bases). Runtime cost is zero.
- **How:** compute at generation or build time and multiply into the existing colour attribute.
- **Support:** Arm: "Instead of calculating effects like ambient occlusion… at runtime, consider 'baking' them" [read: https://developer.android.com/games/optimize/textures].
- **Risk:** low.

**2b. Terrain AO and occlusion map.**
- Pack it with 1c into one texture: sun shadow, heightfield sky occlusion and canopy density in separate channels, for one fetch.
- Apply AO to the ambient/hemisphere term only. Lambert has `aoMap` in r170 [source], but a world-space lookup through `onBeforeCompile` is simpler for terrain.

**2c. Do not use screen-space AO as a baseline.**
- r170 `GTAOPass` re-renders the whole scene with a normal override material into a half-float target with depth. It then runs a full-screen GTAO pass, a Poisson denoise (16 samples by default) and a blend [source: `GTAOPass.js`].
- That is one extra geometry pass plus three full-screen passes.
- Arm notes SSAO forces a depth prepass with bandwidth cost on tile-based GPUs [snippet: Arm "deferred shading on mobile"]. I found no vendor GTAO timings for mobile.

## 3. Terrain shading

**3a. Splat-mapped terrain from a KTX2 array texture.**
- **Gain:** large; it replaces flat vertex colour up close.
- **How:**
  - Use 3-4 layers in one array texture. r170 `KTX2Loader` returns a `CompressedArrayTexture` when `layerCount > 1` [source].
  - Drive weights from slope, height or a splat map.
  - Keep the current vertex colours as macro tint.
  - Fade to macro colour with distance and show the detail normal only near the camera (my recommendation).
  - Keep it on Lambert.
- **Cost:** texture fetches on a screen-filling surface are the main cost. Arm:
  - "Texture filtering may account for up to half of the total GPU energy consumption."
  - Bilinear with 2x anisotropic usually beats trilinear.
  - "Beyond 2x is extremely costly."
  - Mipmaps add 33% memory. [read: textures page]
- **Risk:** medium.

**3b. Anti-tiling.**
- Hex tiling samples each texture three times and is fussy with normal maps [read: https://github.com/mmikk/hextile-demo; three-sample figure is snippet].
- On mid-range phones, apply it at most to the dominant grass layer. Otherwise rely on macro variation plus a two-scale blend.
- Triplanar triples fetches; restrict it to steep-slope pixels.

**3c. KTX2/Basis compression.**
- **Why:** PNG and JPG "are fully decompressed in GPU memory". Khronos's example went from 96 MB to 21 MB of GPU memory [read: https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXArtistGuide.md].
- **Encoding:** ETC1S for colour, UASTC for normals and packed maps. Dimensions should be power-of-two multiples of 4, at most about 2048. Use `toktx --genmipmap` or `gltf-transform`.
- **r170 loader:** `KTX2Loader` plus the Basis transcoder files from the same three release, then `detectSupport(renderer)`. Targets are ASTC 4x4 where available, ETC2 otherwise [source].
- **Device coverage:** ASTC over 80% and ETC2 over 95% of Play devices [read: https://developer.android.com/guide/playcore/asset-delivery/texture-compression].
- I found no vendor-published texture memory budget in MB.

## 4. Vegetation

**4a. Grass: keep instanced geometry blades and adopt the Ghost of Tsushima ideas.**
- **Ideas to take:** curved blades bent in the vertex shader, clump-level variation, view-space widening of edge-on blades, fewer vertices and lower density with distance, and root colour matched to the terrain so the far field merges.
- **Why it suits phones:** no alpha test, so early-Z still works.
- **Cost:** vertex-bound; scale by blade count.
- **Sources:** GDC 2021 "Procedural Grass in Ghost of Tsushima" (vault page not readable; details via [snippet] of the GodotGrass and Unity reimplementations).

**4b. Trees: keep solid low-poly canopies near and mid distance.**
- **Why:** Arm says transparency is "comparatively more expensive" on mobile and layered overdraw should be avoided [read: https://developer.android.com/games/optimize/materials]. Discard and alpha-to-coverage force late-Z on Mali [snippet: Arm hidden-surface-removal blog]; Adreno reportedly behaves similarly under MSAA [snippet: Qualcomm forum].
- **If leaf cards are wanted:** use them on the outer shell only, with `material.alphaTest` plus `material.alphaToCoverage = true` (present in r170 [source]; needs an MSAA canvas). Draw them after opaques.
- **Risk:** high for overdraw.
- **Wind:** the Crysis scheme of main bending plus vertex-colour-weighted detail bending with triangle waves, all in the vertex shader [snippet: GPU Gems 3 ch. 16].

**4c. LOD, per-instance culling and far impostors.**
- **Arm guidance:** halve triangles per LOD level; "keep triangles above 10 pixels in area" [read: https://developer.android.com/games/optimize/geometry].
- **Library option:** `@three.ez/instanced-mesh` (`InstancedMesh2`), version 0.3.16, peer `three >= 0.159`. It offers per-instance frustum culling, a BVH, `addLOD` and `addShadowLOD` [read: https://github.com/agargaro/instanced-mesh; npm].
- **Impostors:** `agargaro/octahedral-impostor` describes itself as "wip" [read]. three.js dev has an experimental `Impostor`/`ImpostorAtlas` addon, but it imports from `three/webgpu`, so it is not usable with `WebGLRenderer` [source]. A hand-rolled multi-view billboard atlas baked into a render target at load is the low-risk route.
- **Where it pays:** with only about 1,800 trees, mostly in shadow passes and distant triangles.

## 5. Sky, atmosphere and water

**5a. Physically based sky, rendered once and cached.**
- **Cost if drawn every frame:** `Sky` (`three/addons/objects/Sky.js`) evaluates analytic scattering with `acos`, `pow` and `exp` for every sky pixel [source].
- **How:** render it into a cube target only when the sun moves. Use that as `scene.background`, as the water reflection and as the lighting source in section 7.
- **Clouds:** the r170 version has none. r186+ adds `cloudCoverage`, `cloudDensity`, `cloudElevation`, `cloudScale` and `cloudSpeed` uniforms [source].
- **Gain:** large. **Risk:** low.

**5b. Height fog tinted by sun direction.**
- **Gain:** very high for the cost; it gives aerial perspective and hides the far LOD. A few arithmetic operations, no texture, no pass.
- **How:** r170 only ships linear `Fog` and exp-squared `FogExp2` [source]. Override the fog shader chunks with exponential height falloff and a colour that blends towards the sun. Match the horizon colour to the sky.
- **Reference:** Quilez's "Fog" article [snippet: https://iquilezles.org/articles/fog/].

**5c. Custom cheap sea, not the `Water` addons.**
- **Why not `Water`:** it re-renders the whole scene into a 512 px mirror target every frame and takes four normal fetches [source: `Water.js`]. `Water2` uses a `Reflector` and a `Refractor`, so two extra scene renders [source].
- **Instead:** reflect the cached sky cube with fresnel, use two scrolling normal fetches and a sun glint. Take shoreline foam from a baked shore-distance or height texture (no depth pass needed).
- **Risk:** low.

## 6. Post-processing

Background facts:
- r170 `EffectComposer` allocates full-resolution half-float targets and runs one pass per effect [source].
- `UnrealBloomPass` is a bright pass, five mip levels each blurred twice, and a composite, all half-float [source].
- r170 MSAA render targets are resolved with `blitFramebuffer` [source: `WebGLTextures.js`]. They therefore lose the near-free on-tile resolve Arm describes for 4x MSAA ("typically 1-2% speed hit" in Arm's sample [snippet]).
- Chromium caps MSAA at 4x on Android [source: Chromium `gpu_driver_bug_list.json` entry 268].

**6a. Default to no composer.**
- Keep canvas `antialias: true` and inline tone mapping. r170 applies `NeutralToneMapping` inside material shaders when drawing to the canvas.
- Do colour grading and vignette inline through `CustomToneMapping` or a tone-mapping chunk override (my suggestion). No extra pass.

**6b. If bloom or a LUT is wanted, use pmndrs `postprocessing`.**
- Version 6.39.6, peer `three >= 0.168 < 0.188` [npm].
- `EffectPass` "automatically organizes and merges any given combination of effects" into one pass.
- `BloomEffect` uses `mipmapBlur`.
- Composer options are `multisampling` and `frameBufferType`, defaulting to `UnsignedByteType`.
- Recommended renderer flags are `antialias:false, stencil:false, depth:false`.
- Set `renderer.toneMapping = NoToneMapping` and add a `ToneMappingEffect`.
- [read: https://github.com/pmndrs/postprocessing and its `EffectComposer.js`, `BloomEffect.js`]
- It does not target WebGPURenderer. Treat it as a high-tier option.

**6c. Dynamic resolution.**
- Adjust `renderer.setPixelRatio()` in coarse steps with hysteresis, because each change reallocates buffers.
- The cap of 1.5-2 on device pixel ratio is a community heuristic, not official guidance [snippet: three.js forum].
- Feed it from Android's thermal headroom (0.0 to 1.0, where 1.0 means heavy throttling) through a JS bridge [read: https://developer.android.com/games/optimize/adpf/thermal].

**Avoid on mid-range:** depth of field, motion blur, SSR, SMAA, GTAO.

## 7. Materials and lighting

**7a. Keep Lambert for terrain and foliage; replace the hemisphere light with a `LightProbe` built from the sky.**
- In r170, `scene.environment` only reaches `MeshStandardMaterial` and `MeshPhysicalMaterial`; Lambert gets nothing from it [source: `WebGLRenderer.js` lines 1655, 1791].
- `LightProbeGenerator.fromCubeRenderTarget(renderer, target)` (`three/addons/lights/LightProbeGenerator.js`) gives sky-matched ambient at negligible cost.

**7b. `MeshStandardMaterial` for hero objects only (tyre, metal props, water).**
- Light them with `PMREMGenerator.fromScene()` or `fromCubemap()` on the cached sky, regenerated only on sun change.
- Forum reports say Standard is markedly dearer than Lambert on phones [snippet]; I found no benchmark.

**7c. Tone mapping and colour.**
- `NeutralToneMapping` is the Khronos PBR Neutral operator [source: `constants.js`]. It is designed to preserve base colour, so it suits authored vertex-colour palettes.
- AgX gives a softer highlight roll-off but is "less saturated than ACES by design"; ACES shifts hue [snippet: three.js forum].
- Vertex colours must be in Linear-sRGB [source: manual `color-management.html`].
- HDR canvas output is not worth pursuing: Chromium's `WebGLToneMapping` feature is still "experimental" [source: `runtime_enabled_features.json5`].

## 8. Performance techniques

**Instancing in r170.**
- `InstancedMesh` culls with one bounding sphere for all instances [source]. Split by spatial cell, or use `InstancedMesh2`.
- `BatchedMesh` has `perObjectFrustumCulled` and `sortObjects`, both CPU work per instance per frame and again per shadow pass. It needs `WEBGL_multi_draw`; without it, it issues one draw and one uniform update per instance [source: `WebGLRenderer.js` line 873].
- `BatchedMesh` fits the roughly 2,100 mixed props. Fixes landed in r182-r187 [read: release notes].

**Opaque sort order.** Opaques sort by material id before depth [source: `WebGLRenderLists.js`]. Front-to-back order only holds within one material, so set `renderOrder` to draw the sky and large far surfaces last.

**Budgets with a source.**
- Arm's "Armies" demo renders about 210,000 triangles per frame at about 30 fps, with a static camera on older hardware [read: geometry page].
- 65,535 vertices per mesh for 16-bit indices [read, same].
- Draw calls: Arm community posts mention about 100 per render target as typical and about 500 as an aim [snippet]. I could not read a number in the Arm or Qualcomm guides themselves.
- The game's 400-490k triangles is already above the Arm demo figure, so shadow passes must use reduced caster sets.

**Shader precision.** Qualcomm advises "medium precision where possible" [snippet]. three.js exposes the renderer `precision` option, but keep `highp` in vertex code for a 2 km world (my caution).

**GPU timing.** Chromium enables the WebGL timer-query extensions "on platforms with site isolation" with an explicit Android exception [source: `gpu_driver_bug_list.json` entry 256]. `EXT_disjoint_timer_query_webgl2` is therefore unavailable in Chrome and WebView on Android by default. Profile with `renderer.info`, A/B toggles and native tools.

**WebView specifics.**
- Same Chromium engine, but the GPU service runs inside the app process and the graphics architecture is "somewhat different to Chrome's" [source: Chromium `android_webview/docs/architecture.md`, `web-platform-compatibility.md`].
- Android 15 defaults games to 60 Hz. Higher rates must be requested by the host app with `setFrameRate()` and may be overridden for heat or battery [read: https://developer.android.com/games/optimize/display-refresh-rate-change].

## 9. WebGPU

**Chrome for Android.**
- Chromium 121 on Android 12+ for ARM, Qualcomm and Intel GPUs; Imagination on Android 16+ from 139; Samsung Xclipse and others "TBD" [read: https://github.com/gpuweb/gpuweb/wiki/Implementation-Status, last edited 2026-10-02].
- Chromium `main` on 2026-12-05 matches, and additionally blocks Huawei GPUs and disables WebGPU under Android Advanced Protection Mode [source: `gpu/config/webgpu_blocklist_impl.cc`, `gpu_data_manager_impl_private.cc`].
- Compatibility mode (OpenGL ES 3.1, opt-in via `featureLevel: "compatibility"`) shipped in 146 for Android and WebView [snippet: Chrome 146 blog and blink-dev intent].

**Android WebView.**
- A blink-dev reply states "WebGPU is supported on Android WebView as well" [snippet].
- In source, `kWebGPUService` is enabled by default for all Android builds, and I found no WebView-specific disable in the files checked [source: `gpu_finch_features.cc`].
- I could not open chromestatus or caniuse, so there is no official per-version WebView table behind this. Treat it as "very likely available on supported GPUs, not guaranteed".

**three.js.**
- The current manual says WebGPURenderer "is still in an experimental state" and that you may see "a better performance with `WebGLRenderer`".
- It says `WebGLRenderer` "is still maintained and the recommended choice for pure WebGL 2 applications", though no large new features are planned.
- `ShaderMaterial`, `onBeforeCompile` and `EffectComposer` are unsupported and must be rewritten in TSL. [source: dev `manual/pages/webgpurenderer.html`]
- A high-priority performance issue is still open: a maintainer measured 19 vs 57 fps on a Pixel 8a in January 2026, and the latest comment is from September 2026 [read: https://github.com/mrdoob/three.js/issues/30560].
- TSL APIs were renamed in most releases from r171 to r187 [read: migration guide].

**Verdict.** Migration is risky for a shipped WebView game and not advisable now. Stay on `WebGLRenderer`, upgrade to r187, and keep custom shader code isolated so a later TSL port is tractable.

---

## Suggested priority (best visual gain per frame-time cost first)

1. Upgrade three.js from r170 to r187 (cheaper shadow filtering, `SunLight`, cloud sky).
2. Height fog with sun tint, matched to the sky horizon.
3. Baked vertex AO, plus the packed terrain shadow/AO map (1c, 2a, 2b).
4. Cached `Sky` cube driving background, `LightProbe` ambient and PMREM for hero objects.
5. Per-cell or per-instance culling, tree LODs and reduced shadow-caster sets. This buys the budget for step 6.
6. Two-cascade sun shadows, with a cached far layer.
7. KTX2 splat terrain with macro tint and distance fade.
8. Custom sky-reflecting sea with baked shore foam.
9. Grass upgrade (curved blades, clumping, root colour match).
10. Inline grading and vignette; canvas MSAA retained.
11. High tier only: merged-pass bloom via pmndrs, far-tree impostors, alpha-to-coverage leaf cards.
12. Defer: WebGPURenderer/TSL, GTAO, planar reflections, depth of field, motion blur.

## Could not verify

- Any official per-version WebGPU status for Android WebView (chromestatus, caniuse and developer.chrome.com were unreachable).
- The Arm GPU Best Practices Developer Guide and Qualcomm Adreno guide texts themselves. No official draw-call or triangle budget for Mali-G5x/G7x or Adreno 6xx was read; the only read figure is Arm's 210k-triangle demo.
- `requestAnimationFrame` behaviour in WebView on 90/120 Hz panels. One developer reports Chrome Android capping main-thread frames at 60 Hz except during touch [snippet]; unconfirmed.
- Whether WebView's WebGL performance differs measurably from Chrome's on the same device (no benchmark found).
- `WEBGL_multi_draw` availability in Android WebView (snippets suggest Chrome Android supports it; not confirmed).
- GTAO/SSAO, bloom, Standard-vs-Lambert and CSM frame-time costs on the target GPU classes. No measured numbers were found; the cost statements above come from pass and tap counts in source.
- The Pixel 3a "8 to 18 fps" shadow claim and PR discussion details come through a summarising fetch tool; the tap counts I read in source myself.
- GDC Ghost of Tsushima grass slides, the JCGT hex-tiling paper, Quilez's fog article, GPU Gems 3 and Golus's alpha-to-coverage article were not readable; they are cited from snippets.
- Maturity of `agargaro/octahedral-impostor` beyond its "wip" label, and any three.js forum claims (forum unreachable).
- I did not find a SimonDev three.js grass repository.

Nothing was written to the project. Scratch clones are in `/tmp/claude-0/-home-user-keziahstory/0431afc1-d795-5d27-bf4d-df6a6832795b/scratchpad/dl`.
