> Three independent reviews of the third-party skill files, 2026-12-05, kept as delivered.
> What was installed as a result is listed in `.claude/THIRD_PARTY_SKILLS.md`.

# Batch 1: the twelve three.js skills

# Review of 12 three.js skill files (vet1.txt)

All 12 files were read in full, and none contains anything unsafe for an agent to follow automatically. My recommendation is to install nine with caveats (animation is optional), skip two as irrelevant, and treat postprocessing as optional.

Source root: `/tmp/claude-0/-home-user-keziahstory/0431afc1-d795-5d27-bf4d-df6a6832795b/scratchpad/skills-src/threejs-skills/skills/<name>/SKILL.md`

## How I checked

- **Reading:** every file is at most 500 lines and the longest line is 876 characters, so nothing was truncated or skimmed.
- **Hidden content scan:** no HTML comments, zero-width, bidi or control characters. The only non-ASCII characters are →, —, ×, − and –.
- **Frontmatter:** `name` and `description` only in every file; no `allowed-tools`, hooks or scripts. Each skill folder holds only `SKILL.md`.
- **API verification:** text search against two three.js source copies already in the scratchpad, `dl/three170` (r170) and `dl/threedev` (r188dev). No r186 or r187 copy was available, so "exists in 188dev" is my proxy for the upgrade target.
- **Project fit:** read-only greps of `/home/user/keziahstory/tyreroll`.
- Nothing was modified, no command from the files was run, and nothing was fetched.

## Findings that apply to all 12 files

**Safety.** No instructions addressed to the agent, no override or "hide from user" text, no links to fetch and obey, no telemetry, no credential or env access, no settings or permission changes, no adverts or paid funnels. The only URLs are a jsDelivr import map (fundamentals 59-60, 72-75) and a `cdn.example.com` placeholder (loaders 396-397).

**Target release.** Every file says "Targets three.js r186" on line 8.

**Shared caveats:**

- **C1: written for r186, project is on r170.** These are absent in r170 and present in 188dev:
  - `THREE.Timer` in core (r170 only has `three/addons/misc/Timer.js`; that addon is gone in dev)
  - `Object3D.dispose()` (on r170 `mesh.dispose()` on a plain Mesh throws)
  - `Object3D.pivot`, `InterpolateBezier`, `renderer.setEffects` / `outputBufferType`
  - addons `HDRLoader`, `USDLoader`, `FXAAPass`, `SunLight`, `LightProbeGridWebGL`, `WebGLNodesHandler`
  - no-argument `SMAAPass()` and `HalftonePass(params)`; `CapsuleGeometry` `height` (r170 calls it `length`)
  - Install with or after the r187 upgrade.
- **C2: every `three/addons/...` import needs vendoring.** The project ships only `vendor/three.module.min.js` and imports it by relative path. Addons would need the `examples/jsm` files copied in, plus local import-map entries for `three` and `three/addons/`. The CDN map at fundamentals 59-60 must not be copied into an offline APK, and it pins 0.186.0.
- **C3: "`requestAnimationFrame` → `setAnimationLoop`" is listed as a mistake** (animation 484, fundamentals 469, interaction 483, performance 369, postprocessing 479). The project's loop uses rAF deliberately (`js/main.js:195`, `1168`) and has no XR. Do not auto-rewrite.
- **C4: every Quick Start uses uncapped `setPixelRatio(window.devicePixelRatio)` and `antialias: true`** (line 14-20 of each file). The project has deliberate DPR and antialias logic (`js/main.js:37-47`). Do not copy.
- **C5: each file has a WebGPU/TSL section that is irrelevant here.** Moving to WebGPURenderer would silently disable every `onBeforeCompile` patch; the files say so themselves (shaders 353, materials 253). I read these sections but did not verify their TSL claims beyond symbol existence.
- **C6: "Clock → Timer"** (animation 482-483, fundamentals 468, and others) is valid only after the upgrade. The project does not use `THREE.Clock`, and the variable-delta pattern should not replace a fixed-step physics loop.

## Per file

### 1. threejs-animation
1. **Safety:** nothing found.
2. **Accuracy/fit:**
   - C1: `THREE.Timer` (28 onward) and `InterpolateBezier` (110-111) are not in r170.
   - C2 (191-192), C3 (484), C4, C5 (426-478).
   - The file is mostly AnimationMixer, glTF, skeletons and morph targets, which a procedural custom-physics game does not use.
3. **Value:**
   - `MathUtils.damp` for frame-rate-independent smoothing (399-410).
   - Rotation tracks are quaternions, not Euler (75-81).
   - `getElapsedTime()` calls `getDelta()` internally, so a following delta read is about zero (483).
   - Skinned or instanced bounding spheres are computed once; recompute or disable culling (417).
4. **Verdict:** INSTALL WITH CAVEATS (C1-C6). Low relevance; safe to omit.

### 2. threejs-asset-pipeline
1. **Safety:** nothing malicious. Ordinary developer commands that download and run npm packages:
   - `npx @gltf-transform/cli ...` (15-17, 58-60, 71-73, 98-101, 114-119, 129-134, 224-225, 233)
   - `npx gltfjsx model.glb --transform` (201)
   - "install that first" for the KTX-Software `ktx` binary, a system install (122)
   - npm packages for scripts: `@gltf-transform/*`, `draco3dgltf` (171), `meshoptimizer`, `sharp` (194)
   - An agent should not run these unprompted; the sandbox has no need for them.
2. **Accuracy/fit:**
   - The project has no glTF/GLB assets, so the whole file is off-target.
   - 196-204 is React and gltfjsx.
   - "decoder loads from the three package" (42, 146) is true in 188dev via `import.meta.url`, so `libs/draco` and `libs/basis` would have to be vendored at the same relative path. In r170 `DRACOLoader.decoderPath` defaults to `''`.
   - It cross-references `threejs-react-three-fiber` (204, 238), which is not in this batch.
3. **Value:** only if models are ever added.
   - Run geometry compression last (106, 225).
   - KTX2 saves GPU memory; WebP/AVIF save download only (110).
   - `extensionsRequired` tells you which loader wiring is needed (63, 164).
4. **Verdict:** DO NOT INSTALL. It is not unsafe, but there is no fit and it invites `npx` network installs.

### 3. threejs-fundamentals
1. **Safety:** nothing found. Note the CDN import map (59-60, 72-75); see C2.
2. **Accuracy/fit:**
   - C1: Timer (36-41), `mesh.dispose()` (388, 395, 479).
   - C3 (469), C4 (16).
   - The renderer option tour (179-186) enables `preserveDrawingBuffer`, `alpha` and `stencil`; these are not sensible mobile defaults.
   - The import-map guidance omits that newer three builds split `three.module.js` and `three.core.js`, so both must be vendored. That is from my memory; no `build/` directory was available to confirm.
   - `BufferGeometryUtils` (405) is an addon (C2).
3. **Value:**
   - `Color.setRGB` / `setHSL` take linear values unless a colour space is passed; hex and CSS strings are sRGB. This matters for procedural vertex colours (344-346).
   - InstancedMesh culling uses the object's own bounding sphere, computed once; call `object.computeBoundingSphere()` after moving instances (399).
   - `PCFSoftShadowMap` is gone and `PCFShadowMap` is now the soft default, so shadows will look different after the upgrade; the project sets it at `main.js:54` (196, 467).
   - `scene.environment` lights Lambert and Phong on WebGLRenderer (92). I confirmed r170 is Standard-only and 188dev includes Lambert.
   - `layers.enable` versus `layers.set` (226, 475); `matrixAutoUpdate = false` plus `updateMatrix()` (234-238).
   - `renderer.info` reading with `autoReset` (402).
4. **Verdict:** INSTALL WITH CAVEATS (C1-C4; never the CDN map; ignore 179-186 as defaults).

### 4. threejs-geometry
1. **Safety:** nothing found.
2. **Accuracy/fit:**
   - C1: `mesh.pivot` (378), `mesh.dispose()` (406), `CapsuleGeometry` `height` (60, 481).
   - C2: TextGeometry and FontLoader (104-105), BufferGeometryUtils and MikkTSpace (337-338), Line2 (491).
   - The example allocates `new THREE.Color` per instance inside a loop (267), contrary to the performance skill.
   - C5 (413-471).
3. **Value:**
   - After `setMatrixAt`, set `instanceMatrix.needsUpdate` and call `mesh.computeBoundingSphere()` (263, 283-284).
   - `setColorAt` creates `instanceColor` on first use; flag `needsUpdate` after (265-269).
   - Uint8 colour attributes need `normalized = true` (163, 476).
   - A buffer cannot grow after first render; allocate the maximum and use `setDrawRange` (173).
   - `mergeGeometries` needs matching attributes and all-indexed or all-non-indexed inputs, else it returns null (342-344).
   - `InstancedBufferGeometry.copy()` drops `instanceCount` (301-302, 477); `geometry.dispose()` frees buffers even if shared (407).
4. **Verdict:** INSTALL WITH CAVEATS (C1, C2, C4).

### 5. threejs-interaction
1. **Safety:** nothing found.
2. **Accuracy/fit:**
   - All control classes (OrbitControls and the rest, 144-365) are addons (C2) and desktop-oriented; the project has its own touch controls.
   - "no separate touch handlers are needed" (69) omits `touch-action: none`, `pointercancel`, `setPointerCapture` and per-`pointerId` tracking, which the project already does (`js/ui/controls.js`, `flick.js`, `css/game.css:415`).
   - Cursor hover feedback (396) is irrelevant on touch.
   - "FirstPersonControls has no activeLook" (492) is false on r170.
   - C1 Timer (39), C3 (483), C4.
3. **Value:**
   - Compute pointer NDC from the canvas `getBoundingClientRect()` (45-52).
   - Raycast the smallest explicit list, non-recursive (79-80).
   - Invisible meshes are still raycast, so a cheap proxy can stand in for a complex model (73).
   - Hits on an InstancedMesh carry `instanceId` (92).
   - Drag on a ground plane with `ray.intersectPlane` (122-139).
   - World-to-screen projection for placing HTML UI over the canvas (441-445).
4. **Verdict:** INSTALL WITH CAVEATS (ignore the controls classes; keep the project's pointer handling).

### 6. threejs-lighting
1. **Safety:** nothing found.
2. **Accuracy/fit:**
   - Not in r170 (C1, C2): SunLight (96-109, 357-366), HDRLoader (272), LightProbeGridWebGL (328-338).
   - SunLight means two cascaded shadow maps, which is heavy on a phone. I confirmed only that the addon file exists in 188dev, not "works out of the box with WebGLRenderer".
   - RectAreaLight does not light Lambert (134).
   - HDR/IBL sections need assets the project lacks.
   - Nothing on `customDepthMaterial`, which the project uses for shadows of deformed meshes.
   - C5 (400-458).
3. **Value:**
   - Adding or removing a light, or toggling `castShadow`, recompiles every lit material; switch lights with `intensity` instead (394). The project already does this at `js/game/mayhem.js:61`.
   - `shadow.autoUpdate = false` plus `needsUpdate` for static casters (396).
   - Tight directional shadow frustum, then `normalBias` and a small negative `bias` (186-200).
   - `PCFSoftShadowMap` removed; `shadow.radius` now widens PCF (175, 465).
   - A cheap radial-gradient blob shadow instead of a shadow map (220-246).
   - Lights are not filtered per mesh by layers (398); point and spot intensity is candela (69, 463).
4. **Verdict:** INSTALL WITH CAVEATS (C1, C2; treat SunLight, probes and HDR as opt-in).

### 7. threejs-loaders
1. **Safety:** nothing found. `fetch("model.glb")` (367) and the `cdn.example.com` URL modifier (396-397) are placeholder examples.
2. **Accuracy/fit:**
   - Almost entirely glTF, Draco, KTX2, HDR, OBJ, FBX, PLY and USD, all addons (C2), and the project loads none.
   - HDRLoader and USDLoader are not in r170 (C1).
   - Line 488 lists `renderer.capabilities.getMaxAnisotropy()` → `renderer.getMaxAnisotropy()` as a fix. On WebGLRenderer that method does not exist (188dev only has `capabilities.getMaxAnisotropy`), so applying it here would throw.
   - "decoders load from the three package" (222): same vendoring caveat as file 2.
3. **Value:** small, and duplicated in the textures skill.
   - Colour maps need `SRGBColorSpace`; data maps keep `NoColorSpace` (133, 480-481).
   - Adding a map after first render needs `material.needsUpdate` (95).
   - `material.dispose()` does not free textures (424-447).
4. **Verdict:** DO NOT INSTALL. Not unsafe, but there is no fit, and line 488 is a wrong fix for WebGLRenderer.

### 8. threejs-materials
1. **Safety:** nothing found.
2. **Accuracy/fit:**
   - The Quick Start pushes `MeshStandardMaterial` as "the default choice" (25); the project is deliberately Lambert.
   - C1: Timer (256), HDRLoader (374). Line2 (237) is an addon (C2).
   - Physical-material and transmission sections (146-190) are expensive on mobile.
   - C5 (416-472).
3. **Value:**
   - Settings baked into the shader need `material.needsUpdate`: `transparent`, `side`, `blending`, `flatShading`, `vertexColors`, adding or removing a map (401-403).
   - Share material instances; prefer opaque, and use `alphaTest` for cut-outs; choose the cheapest material, Basic then Lambert (412-414).
   - Multiply and Subtractive blending need `premultipliedAlpha = true` or no blend function is set (338-341, 479). The project does not currently use these modes.
   - The stencil buffer is off by default (343, 481).
   - `toneMapped = false` for exact-colour overlays (332); the project uses NeutralToneMapping.
   - In a ShaderMaterial on an InstancedMesh you must apply `instanceMatrix` yourself (288).
4. **Verdict:** INSTALL WITH CAVEATS (keep Lambert; C1, C2, C5).

### 9. threejs-performance
1. **Safety:** nothing found. It mentions the npm packages `stats-gl` (111) and `three-mesh-bvh` (280), which conflict with the no-npm-runtime rule.
2. **Accuracy/fit:**
   - C1 Timer (86), C2 (120, 192), C3 (369), C4 (14, though it gives the cap at 225).
   - KTX2 advice (189-199) is not applicable.
   - The compute-particles section (337-362) is WebGPU only.
   - Claims I spot-checked match the source: `info.autoReset`, lazy instanced bounding sphere, `compileAsync`.
3. **Value:**
   - Read `renderer.info` after `render()`; shadow passes count too; with several renders per frame set `autoReset = false` and call `reset()` once (65-78, 371-372).
   - A transparent `DoubleSide` material draws twice (`forceSinglePass` avoids it); any `transmission` re-draws all opaque objects (115).
   - InstancedMesh culls as one sphere; merged meshes lose culling granularity (135, 149-150).
   - Set `frustumCulled = false` only on meshes displaced in the shader, never scene-wide (183, 379). This matches what the project does.
   - Cap pixel ratio; overdraw is invisible in `renderer.info` (222-228); freeze static shadow maps (230-248).
   - No per-frame allocations (282-299); `matrixAutoUpdate = false` for static objects (252-261); `await renderer.compileAsync()` during loading to avoid first-frame stalls (301-314).
4. **Verdict:** INSTALL WITH CAVEATS (C1-C4; no npm packages). The most valuable file of the set.

### 10. threejs-postprocessing
1. **Safety:** nothing found.
2. **Accuracy/fit:**
   - Everything on EffectComposer is addons (C2), with roughly ten or more files to vendor.
   - `FXAAPass` is not in r170, and r170 uses `SMAAPass(width, height)` and `HalftonePass(width, height, params)`, so lines 68, 272 and 474-475 are wrong until the upgrade.
   - `renderer.setEffects` / `outputBufferType` (354-375) are not in r170.
   - There is no warning that full-screen passes (bloom, SSAO, bokeh, HalfFloat targets) are costly on phone GPUs.
   - C3 (479), C5 (377-464).
3. **Value:** only if effects are added.
   - `OutputPass` goes last; FXAA after it, SMAA before it (53, 469-471).
   - The composer copies pixel ratio at construction; resize with `composer.setSize` only (74, 91).
   - Composer buffers are not multisampled (75-88).
   - A following `renderer.render` wipes the composer output (481).
4. **Verdict:** INSTALL WITH CAVEATS (optional; only after the r187 upgrade and addon vendoring; measure on a device).

### 11. threejs-shaders
1. **Safety:** nothing found.
2. **Accuracy/fit:**
   - This is the best match for the project's `onBeforeCompile` work.
   - The sample pattern (291-306) creates the uniform inside the callback and keeps `material.userData.shader`, described as "runs once per program" (286). That breaks down when one material compiles to several programs. The project's approach of sharing uniform objects via `Object.assign(shader.uniforms, uniforms)` (`js/render/grass.js:254-256`) is sturdier; do not "correct" it to the skill's pattern.
   - C1 Timer (54). C5 (351-463) is about 25% of the file.
3. **Value:**
   - Injection points and what each declares: `begin_vertex` (`transformed`), `beginnormal_vertex` (`objectNormal`), `project_vertex`, `color_fragment` (`diffuseColor`), `opaque_fragment`, `fog_fragment` (309).
   - Different patched variants need `customProgramCacheKey()` (311).
   - Use only chunk names that exist in the shipped release; a replace on a missing string silently does nothing. Log `Object.keys(THREE.ShaderChunk)` to check (333, 468). This is the main risk for the r170 → r187 upgrade, because the project replaces literal strings.
   - ShaderMaterial output needs `tonemapping_fragment` and `colorspace_fragment` or colours come out dark (155-165, 469). Check the project's sky ShaderMaterial at `js/render/sky.js:10`.
   - ShaderMaterial is always GLSL ES 3.00; leave `glslVersion` unset (68, 484); never name a uniform `position`, `normal` or `uv` (153, 483).
   - `renderer.debug.onShaderError` gives the assembled source (337-347, 491); ShaderMaterial does not upload `material.opacity` (482).
4. **Verdict:** INSTALL WITH CAVEATS (ignore the `userData.shader` pattern; C1, C5).

### 12. threejs-textures
1. **Safety:** nothing found.
2. **Accuracy/fit:**
   - Line 480 lists `renderer.capabilities.getMaxAnisotropy()` → `renderer.getMaxAnisotropy()` as a fix; on WebGLRenderer that is wrong, and line 115 has the correct form.
   - `HTMLTexture` (196) sounds useful for HTML UI but depends on an experimental HTML-in-Canvas browser API; do not rely on it in an Android WebView.
   - KTX2, HDR, EXR and VideoFrameTexture sections are addons (C2) or irrelevant; HDRLoader is not in r170 (C1).
   - Line 485 pins three@0.186.0.
3. **Value:**
   - CanvasTexture: tag it sRGB and set `needsUpdate` after each redraw (149-167). The project uses one in `js/render/particles.js:23`.
   - DataTexture defaults differ: Nearest filters, `flipY` false, no mipmaps (131-147).
   - Mipmaps are generated unless `generateMipmaps = false`; changing the filter alone does not stop it (109-112, 478).
   - A map added after first render needs `material.needsUpdate` (48, 489).
   - Atlas clones share one GPU upload (349-355).
   - `renderer.info.memory.textures` and `capabilities.maxTextureSize` (405-406); `texture.dispose()` semantics (390-402).
4. **Verdict:** INSTALL WITH CAVEATS (ignore 480 and `HTMLTexture`; C1, C2).

## Overall summary

- **Safety:** all 12 are clean reference documents. The only action-type content is `npx` / npm tooling and one "install KTX-Software" note in asset-pipeline, the two npm package mentions in performance, and the jsDelivr import map in fundamentals.
- **Main risk is fit, not safety:** the files assume r186 while the project is on r170; they assume addons are importable; they label the rAF loop a mistake; and they keep offering a WebGPU/TSL route that would break the project's `onBeforeCompile` materials.
- **Recommended set:**

| File | Recommendation |
|---|---|
| performance, shaders, geometry, fundamentals, lighting, materials, textures, interaction | Install with caveats |
| animation | Install with caveats; low relevance, safe to omit |
| postprocessing | Optional; only if effects are added, after the upgrade |
| asset-pipeline, loaders | Skip; no fit |

- **Add a short project preamble if installing**, covering:
  - WebGLRenderer only.
  - Vendored files and a local import map; no CDN, no npm or `npx`.
  - Keep the rAF fixed-step loop and the existing DPR logic.
  - r186-only APIs are valid only after the r187 upgrade.
  - Lines textures 480 and loaders 488 do not apply to WebGLRenderer.
- **Two real errors for this stack:** the `getMaxAnisotropy` "fix" (textures 480, loaders 488), and the fragile `userData.shader` uniform pattern (shaders 286-306).

## Files not read completely

None; all 12 were read from first line to last.

Limits on verification:
- r186-specific claims were checked only against the r170 and r188dev source copies, not r186 or r187.
- WebGPU/TSL API claims were read but mostly not verified.
- gltf-transform CLI flag claims in asset-pipeline were not verified.
- Not on my list and not reviewed: the repo's `README.md`, `LICENSE`, `.git`, and a 13th skill, `threejs-react-three-fiber`, which several files cross-reference.


---

# Batch 2: discipline skills

# Review of 12 third-party skills (24 files) from `awesome-gamedev-agent-skills`

## How the review was done

- All 24 files in `/tmp/claude-0/-home-user-keziahstory/0431afc1-d795-5d27-bf4d-df6a6832795b/scratchpad/vet2.txt` were read in full, 4,012 lines in total. Each file is 70-261 lines, so each was read in one uncut call, and the line counts match `wc`.
- Nothing was modified, nothing in the files was run, and nothing was fetched.
- I ran two read-only text scans of my own (`wc`, `grep`) for hidden content. They found no HTML comments or tags, no zero-width, bidi or control characters, and no oversized lines hiding text.
- Frontmatter in all 12 `SKILL.md` files has only `name` and `description`. There are no `allowed-tools`, hooks or scripts.
- Lines marked "Reviewer note" are my own judgement, not content from the files.
- Paths below are relative to `/tmp/claude-0/-home-user-keziahstory/0431afc1-d795-5d27-bf4d-df6a6832795b/scratchpad/skills-src/awesome-gamedev-agent-skills/skills/`.

## Findings that apply to every skill

- **Safety:** none of the files contains download-and-execute commands, installs, deletes of project files, push/publish/deploy steps, credential or environment reads, changes to agent settings, permissions or hooks, instructions to override other instructions or hide actions, telemetry, or adverts.
- **URLs:** all are citations in "Version notes" or "Primary sources" sections. Most point to official docs (Godot, Unity, Epic, Roblox, W3C, Microsoft, GitHub, python.org, ffmpeg.org, Steam partner). Three are third-party: gameaudiopodcast.com, audiomediainternational.com and gameaccessibilityguidelines.com. No file tells the agent to fetch and obey a link.
- **Godot check scripts:** most skills contain a headless check written as a Godot script, with wording like "Run the checks". They never say to install Godot, ffmpeg, glslangValidator or naga, but an over-literal agent might try. These checks should be translated to `node --test` or Playwright.
- **Dangling references:** the skills point to sibling skills that are not in this batch, for example `platformer`, `godot-physics`, `godot-gdscript-headless-testing`, `threejs-materials-lighting`, `godot-audio`, `game-ai`, `roguelike` and `game-jam`. This is harmless, but the agent will not find them.
- **Unverified claims:** version statements (Godot 4.7.2, Unity 6.3, Unreal 5.8, three.js r187, "Last verified 2026-11-30") are beyond what I can confirm. They are mostly irrelevant to this engine.
- **Tone:** every skill tells the agent to ask the user to playtest and report, and not to claim device behaviour it has not confirmed (`input-systems/SKILL.md:213-214`).

---

## 1. game-feel (`disciplines/game-feel/SKILL.md`, `references/feedback-recipes.md`)

**1. Safety:** nothing found. There are no commands.

**2. Fit**
- Engine-specific material that does not transfer: Godot `Camera2D.offset`, `Engine.time_scale`, `create_tween`; Unity Cinemachine and coroutines (`SKILL.md:60-131`, `feedback-recipes.md:43-65`, `95-102`).
- The three.js line is one sentence: "`requestAnimationFrame`-driven eases" (`feedback-recipes.md:103-104`).
- Shake sizes are in screen pixels for a 2D camera: `max_offset` (12, 8) px, range 8-16 by 6-10 px (`SKILL.md:67`, `feedback-recipes.md:30`). A 3D perspective chase camera needs world units or small angles instead.
- Roll of 0.05-0.12 rad (`feedback-recipes.md:30`) is up to about 7 degrees. Reviewer note: that is strong on a phone, so start lower.
- Hit-stop via a global time scale of 0.05 (`SKILL.md:101-108`) carries two risks here. Both are reviewer notes.
  - Implement it by scaling the real dt fed into the accumulator. Never change the 1 ms step.
  - In two-player over WebRTC, slowing one device's simulation clock will desync the peers. Keep hit-stop visual-only or off in two-player.
- The large tier's 0.10-0.15 s hit-stop per hit (`SKILL.md:54`) would chop up a momentum game where a fence line produces many hits in under a second. The skill does warn about this (`SKILL.md:152-153`, `156-157`). Reserve hit-stop for the biggest impact, such as a shed.

**3. Value**
- **Tier table** (`SKILL.md:50-54`):

  | Tier | Trauma | Hit-stop | Particles | Extras |
  |---|---|---|---|---|
  | small | 0.10-0.20 | none | 0-4 | tick sound |
  | medium | 0.30-0.50 | 0.04-0.06 s | 6-12 | flash |
  | large | 0.70-1.00 | 0.10-0.15 s | 20-40 | flash, zoom, number |

  Fire each tier from one `feedback(tier, pos)` call (`SKILL.md:32-33`).
- **Trauma shake:** hits add and clamp to 1; shake is trauma squared (or cubed); linear decay of 1.0-1.5 per second (example 1.2), in real time. Per-hit trauma runs from 0.15 (light) to 0.8 (heavy). Use summed sines or noise, never a fresh random value per frame (`SKILL.md:66-84`, `feedback-recipes.md:14-31`).
- **Shake target:** shake the camera offset or a visual-only pivot, never the physics body (`SKILL.md:138-139`). Squash the tyre on a visual child mesh: (1.3, 0.7) back to 1 over 0.18 s with back ease-out, constant 1.70158 (`SKILL.md:127-130`, `feedback-recipes.md:50-54`). Kill the previous tween on retrigger (`SKILL.md:133-134`).
- **Overlapping hit-stops:** only the newest call restores time, using an id token (`SKILL.md:98-109`, `144-145`). Keep freezes under about 0.15 s (`SKILL.md:158-159`). Time scale does not slow audio (`SKILL.md:150-151`), which is also true of Web Audio.
- **Test that ports to `node --test`:** fire the event twice 30 ms apart. Assert time scale is back to 1.0 after the longer stop, trauma reaches 0 within `1/decay` seconds, and every scale tween ends exactly at rest (`SKILL.md:42-44`).
- **Accessibility:** shake strength 0-100 % with a default of about 60-80 %; reduce-flash and reduce-motion toggles; at most 3 large flashes per second (`feedback-recipes.md:85-91`, `SKILL.md:160-161`).
- **Score popups:** rise, fade, ease out, with random horizontal drift so stacked hits fan out. Pool particles (`feedback-recipes.md:73-76`).

**4. Verdict: INSTALL WITH CAVEATS.** Convert pixel shake to 3D units or angles, implement hit-stop on the accumulator input, limit it to the biggest impacts, and keep it local or off in two-player.

---

## 2. camera-systems (`disciplines/camera-systems/SKILL.md`, `references/follow-and-framing.md`)

**1. Safety:** nothing found. There are no commands.

**2. Fit**
- About two-thirds is 2D or desktop material that does not transfer: `Camera2D` limits and drag margins, level-rectangle clamping, pixel deadzones, mouse-look and first-person, Cinemachine and PhantomCamera (`SKILL.md:52-64`, `93-111`; `follow-and-framing.md:29-73`, `91-106`).
- "Use the built-in rig first" (`SKILL.md:15`, `32-34`) has no three.js equivalent. The chase camera must be hand-rolled.
- "The body moves at the physics tick (60 Hz)" (`SKILL.md:129-130`) is wrong for this game's 1000 Hz step. The rule that survives is that the camera and the tyre mesh must read the same state: both interpolated or both raw (`SKILL.md:133`).
- The box-deadzone advice (`SKILL.md:79-91`, `141-142`) is a 2D idea. Reviewer note: for a bouncing tyre, use a lower smoothing rate on the vertical axis instead.
- The look-ahead in Pattern 3 uses `velocity.normalized()` with no easing (`SKILL.md:89`). It will snap when the tyre stalls or bounces back. The reference says to ease it (`follow-and-framing.md:35-36`).

**3. Value**
- **Smoothing:** use `t = 1 - exp(-rate * dt)` with rate about 5 (floaty) to 12 (snappy). Never use a fixed `lerp(a, b, 0.1)` per frame (`SKILL.md:35-36`, `69-74`; `follow-and-framing.md:16-23`).
- **Runnable check:** move a target at 300 units/s for 2 s at dt 1/30 and 1/144. With rate 8 the lag is about 33 and 37; with a fixed lerp of 0.1 it is about 90 and 19 (`SKILL.md:43-47`). I checked the arithmetic by hand and it holds.
- **Reviewer note on lag:** steady-state lag is roughly speed divided by rate, so a fast tyre pulls away from the camera unless the lag is bounded or the rate scales with speed.
- **Hierarchy:** never parent the camera to the moving body (`SKILL.md:136-137`); for a rolling tyre it would spin. Update the camera after the target moves (`SKILL.md:41-42`, `134-135`).
- **Shake order:** smooth follow first, then add the shake offset last. Do not write shake into the follow target (`SKILL.md:113-119`, `151-152`).
- **Respawn:** hard-cut and reset the smoothing state on teleport or restart, or the camera slingshots (`SKILL.md:149-150`, `follow-and-framing.md:89`).
- **Clipping:** use an occlusion ray or spring arm with a probe radius a little larger than the near-plane half-size (`SKILL.md:147-148`). Reviewer note: this matters a lot here, because a camera behind a tyre rolling downhill sits uphill where the terrain is higher. Clamp the camera above terrain height plus a margin.
- **Starting numbers:** look-ahead eased over 0.2-0.4 s, smoothing rate 6-10 (`follow-and-framing.md:51-52`). A critically damped spring gives velocity continuity (`follow-and-framing.md:25-27`).
- **Two targets:** bounding box of the targets, then dolly back or widen the field of view (`follow-and-framing.md:77-82`).

**4. Verdict: INSTALL WITH CAVEATS.** Ignore the 2D, mouse and Cinemachine parts, replace the 60 Hz assumption, and ease the look-ahead.

---

## 3. physics-tuning (`disciplines/physics-tuning/SKILL.md`, `references/timestep-and-ccd.md`)

**1. Safety:** nothing unsafe. The only commands are Godot ones: `godot --headless --path . --script res://tools/tunnel_test.gd` (`SKILL.md:106`), `--fixed-fps 30/144 ... rate_probe.gd` (`SKILL.md:148-149`), and `--max-fps 30` / `--disable-vsync` (`SKILL.md:176`). They imply creating `tools/*.gd` files, which do not apply here.

**2. Fit**
- Engine-specific material that does not transfer: `_physics_process`, `move_and_slide`, Godot and Unity continuous-collision modes, Jolt solver settings, collision layer bitmasks (`SKILL.md:50-101`, `184-186`, `207-208`; `timestep-and-ccd.md:80-87`, `99-104`).
- **Harmful if copied:** the reference accumulator uses `PHYSICS_HZ = 60` and `MAX_STEPS = 5` (`timestep-and-ccd.md:19-22`), and the skill cites Godot's default of 8 steps per frame (`SKILL.md:196-198`).
  - At this game's 1 ms step, a 60 fps frame needs about 17 steps and a 30 fps frame about 33.
  - A cap of 5-8 steps would run the game at roughly a third to half speed, permanently.
  - The file states the rule itself: slow motion below `PHYSICS_HZ / MAX_STEPS` fps (`timestep-and-ccd.md:40-41`), which here is 200 fps.
  - The cap must be expressed as time. Reviewer note: clamp frame dt to roughly 50-100 ms.
- **Speed cap:** `MAX_SPEED := 40.0` and "cap maximum velocity" (`SKILL.md:71-73`, `timestep-and-ccd.md:88-89`, `121`). Capping the tyre's speed would damage the core fantasy and the scoring. At 1000 Hz, 40 m/s moves 4 cm per step, so the step already satisfies the rule. Use a cap only as a far-off safety limit.
- **Mass ratios within 1:10** (`SKILL.md:191-192`, `timestep-and-ccd.md:105-106`) is about solver stacks and joints. It is not a reason to make a shed weigh ten tyres.

**3. Value**
- **Tunnelling rule:** `speed / tick_rate` must be less than the thinnest collider (`SKILL.md:38-39`, `74`). Reviewer note: check this for the props if their simple physics is stepped per frame instead of at 1 ms. That is where the risk sits.
- **Thin-wall trap:** discrete collision pushes a body out the far side once its centre passes the middle of a thin wall in one step (`SKILL.md:187-188`).
- **Tunnel test:** fire the fastest body at the thinnest wall, starting at a position that is not a multiple of the step distance, run 60 ticks, and fail if it ends on the far side (`SKILL.md:103-138`). Port it to `node --test`.
- **Frame-rate independence probe:** run the same simulated 2 s with render rates 30 and 144; positions must match (`SKILL.md:144-166`, `170-172`). Reviewer note: drive the real accumulator with 1/30, 1/144 and jittered frame times, and compare at an equal step count.
- **Hitch clamp:** clamp frame dt and steps after a hitch, or bodies launch (`SKILL.md:196-198`, `timestep-and-ccd.md:26`, `38-39`). Reviewer note: an Android WebView resuming from the background delivers a huge frame dt.
- **Interpolation:** `lerp(prev, curr, alpha)` and slerp for rotation. Never interpolate twice on one object. On teleport or restart set `prev_state = curr_state`, or the object smears (`timestep-and-ccd.md:48-63`, `SKILL.md:58-62`, `199-200`).
- **Sleeping:** resting props should sleep and wake on collision (`timestep-and-ccd.md:110-115`, `SKILL.md:193`).
- **Damping:** `v *= max(1 - damp * step, 0)` depends on the tick rate, so re-tune after changing the step (`SKILL.md:203-206`).
- **Gravity and mass:** gravity is an acceleration; mass changes collision response, not fall speed (`SKILL.md:189-190`).
- **Playtest script:** play at a capped low and an uncapped high frame rate, throw the fastest object at the thinnest wall, and report (`SKILL.md:175-178`).

**4. Verdict: INSTALL WITH CAVEATS.** Never copy `MAX_STEPS = 5` or 8 or the 60 Hz constants, do not add a gameplay speed cap, and translate the Godot tests to `node --test`.

---

## 4. performance-optimization (`disciplines/performance-optimization/SKILL.md`, `references/profiling-and-budgets.md`)

**1. Safety:** nothing unsafe.
- Commands: `godot --headless ... frame_stats.gd -- res://levels/worst.tscn 600 16.6` (`SKILL.md:86`), `--disable-vsync --print-fps` (`SKILL.md:119`), and a mention of building Godot with `scons profiler=tracy` (`profiling-and-budgets.md:44-45`).
- It suggests adding a frame-time check to CI (`SKILL.md:45-46`, `117`). The agent should not change CI unprompted.
- RenderDoc, Tracy and Unity Project Auditor are named neutrally, with no install commands.

**2. Fit**
- All the profiler guidance is for Godot, Unity, Unreal or Roblox (`SKILL.md:61-80`, `profiling-and-budgets.md:32-70`). It has nothing on Chrome DevTools remote debugging of a WebView, `renderer.info`, `performance.now()`, JavaScript garbage collection or `InstancedMesh`.
- "Uncap before measuring" (`SKILL.md:32-35`, `162-163`) cannot be done under `requestAnimationFrame`. Reviewer note: measure CPU milliseconds around update and render instead.
- Reviewer note: Playwright's Chromium usually renders in software, so its frame times say nothing about the phone's GPU. The skill makes the same point for Godot headless (`SKILL.md:117-120`).
- "Draw calls: a few hundred on mobile" (`profiling-and-budgets.md:132`). Reviewer note: aim lower in a WebView, because WebGL has more per-draw overhead than native.
- The C# and GDScript allocation rules (`SKILL.md:150-157`) carry over only in principle.

**3. Value**
- **Frame budget:** 16.67 ms at 60 fps, 33.3 ms at 30. Example split: gameplay about 5 ms, physics about 3, render submit about 4, UI about 2. Keep 20-30 % headroom on mobile for thermal throttling (`SKILL.md:29-30`, `56-58`). Reviewer note: with about 17 physics steps per 60 fps frame, a 3 ms physics budget allows about 0.18 ms per 1 ms step.
- **Method:** pick a repeatable worst-case scene with a fixed seed and recorded input (`SKILL.md:29-31`). Change one thing, then re-measure three runs on the same device. Report average and p95/p99 frame time, and say what was measured headless and what needs the phone (`SKILL.md:43-49`).
- **Fill rate:** "2x pixel ratio is 4x the pixels" (`SKILL.md:144`). Reviewer note: cap `renderer.setPixelRatio`, since phones report 2.5-3.5. Use fewer large overlapping transparent or particle layers (`SKILL.md:143`).
- **Per-frame allocations** cause periodic garbage-collection hitches (`SKILL.md:148-157`, `profiling-and-budgets.md:105-114`). Reviewer note: this is critical inside a loop that runs 1000 times a second, so reuse temporary vectors. Strings allocate too, so update HUD text only on change.
- **Pooling:** pool with pre-warm, a cap and an overflow policy (grow or recycle the oldest). Reset state on release (`profiling-and-budgets.md:74-85`, `SKILL.md:124-133`). Applies to debris, dust, score popups and audio one-shots.
- **Instancing:** identical meshes should be instanced and should share materials (`SKILL.md:138-141`, `profiling-and-budgets.md:89-91`). In three.js that means `InstancedMesh` for fence posts and drums.
- **First-use hitch:** shader compiles stall the first time an effect or material appears. Load or warm them early (`SKILL.md:166-170`). Reviewer note: in three.js, `renderer.compile` at load.
- **Thermal throttling:** ask the user to play 15 minutes on the phone and report frame time in the first and last minute (`SKILL.md:171-173`, `profiling-and-budgets.md:136-139`).
- **Doing less:** spatial grid for prop queries, despawn far entities, spread generation across frames (`profiling-and-budgets.md:118-124`).
- **Mobile asset budgets:** textures 1024-2048, 1-2 real-time lights (`profiling-and-budgets.md:130-133`).
- **Timing:** do not optimise before it is fun or measured (`SKILL.md:184`).

**4. Verdict: INSTALL WITH CAVEATS.** The method and numbers are good. The tooling is entirely for other engines, "uncap vsync" does not apply, and the agent must not touch CI unasked.

---

## 5. game-ui-ux (`disciplines/game-ui-ux/SKILL.md`, `references/layout-and-flow.md`)

**1. Safety:** nothing found. The only commands mentioned are Godot `--resolution WxH` under `xvfb-run` (`SKILL.md:50-52`).

**2. Fit**
- Engine-specific material that does not transfer: Godot `Control` anchors, stretch settings, `DisplayServer.get_display_safe_area`, Unity CanvasScaler (`SKILL.md:58-114`, `layout-and-flow.md:14-34`, `49-53`).
- Roughly 40 % is gamepad focus, neighbours and focus traps (`SKILL.md:40-41`, `103-114`, `132-141`, `156-157`; `layout-and-flow.md:55-88`). That is low priority for a touch-only phone game.
- "A reference resolution (usually 1920x1080) that scales to fit" (`SKILL.md:35-37`). Reviewer note: do not build a fixed 1920x1080 scaled stage in HTML. Use CSS flex or grid, `clamp()` or viewport units, and `env(safe-area-inset-*)`.
- Text minimums of 26 px and 18 px at 1080p are for TV and PC (`SKILL.md:145-146`). They are not phone numbers.
- The size sweep lists 1080x2340, which is portrait (`SKILL.md:50`). This game is landscape, so use 2340x1080 and 2400x1080 as well as 1280x720.
- Reviewer note: `env(safe-area-inset-*)` in an Android WebView depends on `viewport-fit=cover` and the APK's cutout mode. It can report 0, so verify on a notched phone.

**3. Value**
- **Safe area:** inset only critical UI (score, timer, prompts), and reapply on resize or orientation change, not once at startup (`SKILL.md:38-39`, `layout-and-flow.md:38-47`).
- **Event-driven HUD:** subscribe to `score_changed` and set the initial value once on connect, because events do not replay. Do not poll every frame (`SKILL.md:44-45`, `116-128`).
- **Screen stack:** model screens as a stack. Push overlays, pop for back, and only the top takes input. Boolean flags break on the third overlay (`SKILL.md:42-43`, `151-152`; `layout-and-flow.md:92-93`). Pause must not freeze the pause menu (`SKILL.md:153-155`).
- **Size sweep:** take a screenshot at each target size and inspect for clipped or overlapping elements (`SKILL.md:50-52`). This is directly doable with Playwright.
- **Touch targets:** at least about 9 mm, with padding around small buttons (`layout-and-flow.md:139`).
- **Contrast:** gameplay text needs at least 4.5:1, large text and key visuals 3:1. Never use colour as the only signal (`SKILL.md:147-148`, `layout-and-flow.md:135-138`). Reviewer note: a HUD over bright grass and sky needs an outline or backing plate.
- **Layout:** hard-coded `(x, y)` is correct at one resolution only (`SKILL.md:33-34`). Size containers to content; German runs about 30 % longer (`SKILL.md:149-150`).
- **Motion toggles:** reduce-motion and reduce-flashing, coordinated with game-feel (`layout-and-flow.md:140`).

**4. Verdict: INSTALL WITH CAVEATS.** Use the principles; ignore the engine APIs, the gamepad focus sections and the TV text sizes; run the sweep in landscape.

---

## 6. input-systems (`disciplines/input-systems/SKILL.md`, `references/buffering-and-accessibility.md`)

**1. Safety:** nothing found. The only command is `godot --headless --path . --script res://tools/audit_bindings.gd` (`SKILL.md:171`).

**2. Fit**
- About 90 % is keyboard and gamepad: Godot InputMap, stick deadzones, rebinding with conflict detection, AZERTY physical keys, the binding audit, SDL3 and Steam Input glyphs (`SKILL.md:50-201`, `216-238`; `buffering-and-accessibility.md:23-40`).
- Touch gets eight lines (`buffering-and-accessibility.md:42-49`).
- There is nothing on flick or swipe recognition: velocity from pointer samples, `touch-action: none`, pointer capture, or tracking multiple touch ids. That is this game's core input.
- Wrong for this game if followed literally:
  - "Give each [action] a keyboard and a gamepad binding" (`SKILL.md:37-38`), and an audit that fails actions with no gamepad binding (`SKILL.md:184-186`).
  - "Full remapping of every action for every device" (`buffering-and-accessibility.md:53`).

**3. Value**
- **Named actions:** gameplay reads named actions and touch routes through them (`SKILL.md:12-13`, `37-38`; `buffering-and-accessibility.md:44-45`). Reviewer note: this lets `node --test` and Playwright drive `flick` and `restart` without touch events.
- **Edge versus held:** capture discrete presses as events so a tap between ticks is not lost (`SKILL.md:39-40`, `218-219`; `buffering-and-accessibility.md:67-69`).
- **Press buffer:** window 0.15 s (range 100-200 ms; a menu confirm can be longer), consumed on fire, cleared on death or scene change. Measure in game time, not wall clock, so it survives pause and hit-stop (`SKILL.md:95-109`, `221-224`; `buffering-and-accessibility.md:12-19`).
- **Touch rules:** large hit areas, forgiving timing, no precise multi-touch chords. A virtual stick uses a floating origin and a radial deadzone. Test on the smallest and largest screens (`buffering-and-accessibility.md:44-49`).
- **Radial deadzone:** 0.2 with rescale, never per-axis (`SKILL.md:70-81`, `220`). This applies only if a virtual stick or tilt steering is added.
- **Latency:** no artificial input delay (`buffering-and-accessibility.md:61`).
- **Honesty rule:** do not report device behaviour that has not been confirmed (`SKILL.md:213-214`).

**4. Verdict: INSTALL WITH CAVEATS** (low value, optional). Skip the gamepad, rebinding and audit requirements. It does not cover flick gestures.

---

## 7. audio-design (`disciplines/audio-design/SKILL.md`, `references/adaptive-music.md`)

**1. Safety:** nothing unsafe.
- Commands: `xvfb-run -a godot --path . --write-movie capture.avi --fixed-fps 60 --quit-after 9000` (`SKILL.md:42`) and `ffmpeg -hide_banner -nostats -i capture.avi -vn -af ebur128=peak=true:framelog=quiet -f null -` (`SKILL.md:45`). The ffmpeg command analyses a local file and writes nothing.
- FMOD and Wwise are mentioned neutrally (`SKILL.md:106-107`, `adaptive-music.md:120-122`).
- One citation links to an unofficial PDF copy on gameaudiopodcast.com (`SKILL.md:202`). The agent is not told to fetch it.

**2. Fit**
- Engine-specific material that does not transfer: Godot `AudioServer` buses, `AudioEffectCompressor`, `AudioStreamRandomizer`, `AudioStreamSynchronized` and `AudioStreamInteractive`; the Unity mixer (`SKILL.md:56-156`, `adaptive-music.md:24-80`).
- Variation by "sample pools" (`SKILL.md:40`, `109-128`) does not apply, because the game synthesises its sound. Apply the offsets to synth parameters instead.
- Ducking is framed around voice and dialogue, which the game does not have. Bar-quantised music is not relevant yet.
- "Reach for middleware (FMOD, Wwise)" (`adaptive-music.md:120-122`) should not be followed for a WebView game with no bundler.
- The `set_bus_volume_db` trap (`SKILL.md:69-70`, `160-162`) does not exist in Web Audio, where gain is linear. The squaring advice still applies.
- Reviewer note on gaps: nothing covers unlocking the `AudioContext` on first touch, suspension when the app is backgrounded, or small phone speakers. The capture step would have to become an `OfflineAudioContext` render in Playwright, since Node has no Web Audio.

**3. Value**
- **Loudness target for mobile:** integrated about -18 LUFS (plus or minus 2), true peak at or below -1 dBTP. The -14 LUFS streaming figure is not a game target (`SKILL.md:34-36`).
- **Bus layout:** `Master <- Music <- MusicDuck`, `SFX`, `Ambience`, `UI`. Sliders act on buses, never on individual sounds (`SKILL.md:31-32`). In Web Audio these are `GainNode`s.
- **Volume slider:** square the 0..1 value and mute at 0 (`SKILL.md:33`, `61-68`).
- **Clipping:** summed sounds pass 0 dBFS and distort. Leave headroom; a limiter on master is a safety net (`SKILL.md:171-172`). Reviewer note: this game stacks many smash sounds at once.
- **Voice cap:** unbounded one-shot players leak and stack. Cap polyphony (the example uses 4) or pool them (`SKILL.md:121`, `179-180`).
- **Variation per play:** up to plus or minus 1 semitone (about 6 %) and plus or minus 2 dB (`SKILL.md:118-119`).
- **Ducking:** use a separate duck bus so the player's slider is not overwritten: -12 dB over 0.25 s (`SKILL.md:95-102`, `165-166`). Compressor starting values: threshold -30 dB, ratio 4:1-8:1, attack up to 10 ms, release 300-500 ms. A fast release pumps (`SKILL.md:81-82`, `169-170`).
- **Timing:** drive it from the audio clock, not frame delta, and account for output latency (`adaptive-music.md:116-117`, `SKILL.md:173-174`).
- **Reactive audio:** smooth an intensity value with `1 - exp(-3 * dt)`, with hysteresis of up at 0.6 and down at 0.4. Fades of 0.5-1.5 s (`adaptive-music.md:42-43`, `103`, `108-111`). Useful for a speed-driven rolling sound.

**4. Verdict: INSTALL WITH CAVEATS.** Map buses to `GainNode`s, replace the Godot and ffmpeg capture with an offline render, and ignore the middleware and sample-pool parts.

---

## 8. level-design (`disciplines/level-design/SKILL.md`, `references/pacing-and-flow.md`)

**1. Safety:** nothing found. The only command is `godot --headless --path . --script res://tools/measure_jump.gd` (`SKILL.md:55`).

**2. Fit**
- The skill is built for hand-authored platformer and metroidvania levels. These parts do not transfer to a procedurally generated downhill run with no gates:
  - jump measurement (`SKILL.md:52-104`);
  - key and ability gating, the room-graph soft-lock search (`SKILL.md:138-185`, `189-191`);
  - CSG blockouts (`SKILL.md:34-37`);
  - teach-before-test (`pacing-and-flow.md:18-27`);
  - locks, keys and one-way drops (`pacing-and-flow.md:39-46`).
- Nothing in it is harmful. The `pacing_problems` rules ("must open with a teach beat", "rest right before the climax") are heuristics, and the file says so (`SKILL.md:135`).

**3. Value**
- **Measure, do not calculate:** take metrics from the real controller, not from formulas. The file's example shows paper figures of 90/206 against measured 93.6/212 (`SKILL.md:31-33`, `98-103`, `206-207`). Reviewer note: run the real tyre simulation in Node from a standard flick and measure speed, bounce height, air time and lateral spread, then size prop spacing in those units.
- **Gap sizing:** required gaps at about 0.7 of measured reach, optional challenges near 0.95 (`SKILL.md:102-103`, `192-194`).
- **Pacing as data:** beats with intensity 0..1. Flag more than 2 consecutive beats at 0.7 or above, and a climax with no rest before it (`SKILL.md:108-133`). Drive spawn density and audio intensity from the same table (`SKILL.md:135-136`). This suits hillside zones.
- **Sawtooth:** intensity rises overall with local dips, and a rest before the climax makes the spike land harder (`pacing-and-flow.md:10-16`).
- **Generators:** "generation gives variety, not intent"; author the beats that need intent (`SKILL.md:217-218`).
- **Guidance:** landmarks, leading lines, and showing the next goal from a high point (`pacing-and-flow.md:50-58`). The hilltop start is a natural vista.
- **Playtest questions:** specific ones, including how long the run took (`SKILL.md:197-200`).

**4. Verdict: INSTALL WITH CAVEATS** (low relevance, optional). Only the pacing and measure-the-real-metrics ideas apply.

---

## 9. procedural-gen (`disciplines/procedural-gen/SKILL.md`, `references/dungeon-generation.md`, `references/noise.md`)

**1. Safety:** nothing found. It contains Python snippets only; `raise SystemExit(...)` appears in a commented example (`SKILL.md:140`). No shell commands.

**2. Fit**
- All code is Python. Rooms and corridors, BSP, caves, wave function collapse and the flood-fill connectivity check (`dungeon-generation.md:11-187`) are grid-dungeon techniques. They are irrelevant to an open hillside.
- The seed sweep (`SKILL.md:112-146`) assumes a wall and floor grid. Keep its determinism and digest parts and replace the checks. Reviewer note: suitable checks are a clear hilltop spawn, no overlapping props, and a continuous downhill path.
- **SplitMix64** (`SKILL.md:63-88`) needs 64-bit integer maths. JavaScript numbers are doubles, so a port needs `BigInt` or a 32-bit generator. The file warns only about GDScript and C# (`SKILL.md:90-92`). The pinned outputs for seed 0 match the standard SplitMix64 reference values as far as I can recall; I did not run the code.
- **Noise library:** "Use a library" for noise, naming `simplex-noise` for JS (`noise.md:9-15`). With no bundler, an agent might try an npm install. It must instead be a vendored ES module, or a small in-house noise function pinned with test vectors.
- The "iterating a set" trap (`SKILL.md:163-164`) is specific to Python hash randomisation.
- **Reviewer note for two-player:** the JavaScript equivalents are `Math.random()`, `Date.now()`, and the fact that `Math.sin`, `cos` and `pow` are not guaranteed bit-identical across devices or WebView versions. If each phone generates the world from the seed, exchange a world digest at connection time.

**3. Value**
- **Own the randomness:** one seeded generator passed to every function that makes a choice, never the global one (`SKILL.md:31-32`, `162`).
- **Child streams:** one per system (layout, loot, decoration) so adding a decoration roll does not reshuffle the layout (`SKILL.md:52`, `58-59`, `169-170`).
- **Plain data:** generate into data separate from rendering, so it tests without the engine (`SKILL.md:36-37`). That fits `node --test` without three.js.
- **Pin outputs:** pin the generator's first outputs in a test (`SKILL.md:84-87`, `154`). Seeds stop matching after library or runtime updates, so ship your own generator or save the result, and store a generator version (`SKILL.md:165-168`, `199`; `noise.md:110-113`).
- **Sweep:** tune with the seed fixed, then sweep at least 200 seeds. Expect zero failures and distinct outputs close to the seed count. Generate twice and compare, in a second process as well (`SKILL.md:40-41`, `122-123`, `143-144`, `150-153`).
- **Octave noise:** 5 octaves, lacunarity 2.0, gain 0.5, divided by the summed amplitude, with per-octave offsets (`noise.md:29-46`). Perlin noise is 0 at integer lattice points (`SKILL.md:175-177`). Give different fields different seeds (`SKILL.md:171-172`).
- **Terrain shaping:** `pow(e, exponent)` for flats, ridged transform, terraces (`noise.md:50-59`).
- **Prop scatter:** Poisson disc or jittered grid, not thresholded noise, with the minimum radius varied per zone (`noise.md:94-99`).
- **Prop mix:** a bag (shuffle and draw without replacement) or a pity timer instead of pure weighted rolls, which streak. Keep them in the seeded generator (`dungeon-generation.md:189-198`). Cap placement attempts, for example 200 (`SKILL.md:180-181`, `dungeon-generation.md:16`).

**4. Verdict: INSTALL WITH CAVEATS.** Use the `SKILL.md` and `noise.md` principles and ignore the dungeon reference. Port the generator with JavaScript integer limits in mind, and vendor any noise code.

---

## 10. shader-programming (`disciplines/shader-programming/SKILL.md`, `references/effects.md`)

**1. Safety:** nothing unsafe. The commands are `glslangValidator path/to/effect.frag` (`SKILL.md:124`) and `naga path/to/shader.wgsl` (`SKILL.md:126-127`). These are local compilers, probably not installed, and the file does not say to install them.

**2. Fit**
- Snippets are desktop `#version 330` with `in uv` / `out frag` and uniform initialisers (`SKILL.md:47-120`, `effects.md:36-101`). A three.js `ShaderMaterial` needs them adapted. The file says GLSL ES needs `precision highp float;` and rejects uniform initialisers (`SKILL.md:48-51`, `181-183`).
- It points to a `threejs-materials-lighting` skill for the wiring, which is not in this batch.
- These parts do not apply: the GLSL-to-HLSL table, Godot, Unity, Unreal and PixiJS notes, WGSL, and the 2D sprite outline (`effects.md:7-63`, `109-125`, `132-140`).
- The vignette and grading passes (`effects.md:65-101`) are full-screen post-processing. Reviewer note: each pass costs fill rate on a phone WebView, and the file's checklist does not warn about that.
- Reviewer note: `glslangValidator` is unnecessary here. Use a Playwright check that the page logs no three.js shader-compile errors, and still confirm on the phone, since Chromium's software renderer is not the phone's GPU.

**3. Value**
- **Renderer:** raw GLSL `ShaderMaterial` renders nothing under three.js `WebGPURenderer`, so stay on `WebGLRenderer` (`SKILL.md:157-159`, `effects.md:126-131`). WebGPU is patchy on Android, so keep the WebGL 2 path (`effects.md:141-144`, `SKILL.md:189-195`).
- **Mobile precision:** `mediump` time or large UVs shimmer. Use `highp` for coordinates and time, and wrap time before it grows large (`SKILL.md:150-151`, `effects.md:153`).
- **`discard`:** it disables early depth testing and costs more on tiled mobile GPUs. Prefer alpha blending (`SKILL.md:148-149`).
- **Reversed `smoothstep` edges** are undefined and vary by GPU. Write `1.0 - smoothstep(lo, hi, x)` (`SKILL.md:145-147`, `effects.md:80`).
- **Normals:** normalise interpolated normals in the fragment stage (`SKILL.md:141-142`).
- **Cost:** keep texture samples few. Prefer `mix`, `step` and `smoothstep` to per-pixel branches; a branch on a uniform is cheap (`SKILL.md:38-41`, `effects.md:148-152`).
- **Endpoints:** check them numerically, for example dissolve at 0 shows no edge colour and at 1 discards everything. The formula is `cut = amount * (1 + edge) - edge` (`SKILL.md:96`, `129-132`).
- **Scrolling UVs:** drive them with absolute time, not a per-frame accumulator (`SKILL.md:78-80`).
- **Device check:** "desktop drivers forgive things mobile GPUs do not", so ask the user to check on the phone (`SKILL.md:133-135`).

**4. Verdict: INSTALL WITH CAVEATS** (optional, low priority). Snippets need adapting to three.js on GLSL ES, and post-process passes need care on mobile.

---

## 11. save-systems (`disciplines/save-systems/SKILL.md`, `references/versioning-and-migration.md`)

**1. Safety:** nothing unsafe.
- The command is `godot --headless --path . --script res://tools/save_roundtrip_test.gd` (`SKILL.md:146`).
- That test deletes only its own three test files (`SKILL.md:167-168`).
- The reference tells the agent to ask the user to run Steam console commands: `steam://open/console`, `testappcloudpaths <AppId>`, `set_spew_level 4 4` (`versioning-and-migration.md:126-130`). These do not apply here.

**2. Fit**
- The durable-write half is file-based and does not map onto `localStorage`: temp file, rename, `.bak`, `FileAccess`, `user://`, save folders, slots (`SKILL.md:65-98`, `129-141`; `versioning-and-migration.md:93-113`).
- Steam Cloud and console notes (`versioning-and-migration.md:115-134`) are irrelevant.
- Risk: an agent following "write atomically: temp file ... rename" (`SKILL.md:38`) literally might add a filesystem or native bridge. Reviewer note: the equivalent is a primary key plus a backup key, `setItem` in a try/catch for quota errors, and loading primary then backup.
- "Autosave at most once a minute" (`SKILL.md:136-140`) does not suit 20-60 s runs. Reviewer note: save at run end and when the app is backgrounded.
- The "Godot JSON turns numbers into floats" trap (`SKILL.md:195-198`) is Godot-specific, but its kernel applies: integers above 2^53, such as a 64-bit seed, must be stored as strings.
- Reviewer note: changing the origin the WebView loads from would orphan every existing save. This parallels the file's warning about renaming the save folder (`versioning-and-migration.md:101-110`).

**3. Value**
- **Version stamp:** an integer `version` in every save from the first release. Refuse saves newer than the build; migrate older ones step by step (`SKILL.md:35`, `39-40`, `191`; `versioning-and-migration.md:12-20`).
- **Migrations:** pure functions from one version to the next, kept forever (`SKILL.md:100-127`, `versioning-and-migration.md:27-57`).
- **Regression net:** keep one real save per shipped version as a fixture and load each through the chain after every schema change (`SKILL.md:179-180`, `versioning-and-migration.md:58-59`). This fits `node --test`.
- **Corruption test:** save twice, truncate the primary to `{"version": 3, "pla`, and assert the loader falls back to the backup (`SKILL.md:157-166`). It is portable with a fake storage object.
- **Load validation:** required keys and types, no NaN or Infinity, sane ranges, unknown ids dropped instead of crashing. On failure fall back to the backup, then fail loudly (`versioning-and-migration.md:83-91`).
- **Plain data:** save ids, numbers, flags and the seed. Recompute the world from the seed (`SKILL.md:33-34`, `46-63`; `versioning-and-migration.md:136-142`).
- **Failures:** check every write result and tell the player when a save fails (`SKILL.md:97-98`). An optional checksum detects truncation (`versioning-and-migration.md:67-68`).
- **Trust:** a local save is player-controlled, so never use it as authority for multiplayer state (`SKILL.md:210-211`).
- **User test:** save, fully quit, relaunch, and report differences (`SKILL.md:185-187`).

**4. Verdict: INSTALL WITH CAVEATS.** Versioning, migration and validation are high value. Translate the file and rename mechanics to `localStorage` keys, and ignore the Steam and console sections.

---

## 12. prototype-fast (`workflows/prototype-fast/SKILL.md`)

**1. Safety:** nothing unsafe.
- It tells the agent to create `prototypes/<idea>/BRIEF.md` and confirm it with the user (`SKILL.md:28-29`), and to append the result (`SKILL.md:44-46`).
- It suggests building "on a throwaway branch" (`SKILL.md:34-35`).
- It tells the agent to run `git status` (`SKILL.md:97`) and optionally "a local web server on `127.0.0.1`" (`SKILL.md:92-93`).
- These are ordinary and local. It does create files and possibly a branch whenever it triggers.

**2. Fit**
- The skill is engine-neutral, and nothing in it is engine-specific.
- Reviewer note: keep `prototypes/` out of the APK's packaged assets and out of any `node --test` glob.
- A prototype may import the real tyre physics module; only the reverse import is forbidden (`SKILL.md:34-35`, `97-98`).
- "One file is fine, no architecture" (`SKILL.md:31`) is acceptable only inside that folder.

**3. Value**
- **Brief template:** QUESTION, CORE VERB, THROWAWAY, TIMEBOX (for example 60 min; stop when it ends), KEEP IF, KILL IF, RESULT (`SKILL.md:52-60`). One question per prototype (`SKILL.md:29-30`).
- **Keep signal:** a fresh player does the core verb on purpose within about 30 s, unprompted, and replays without being asked (`SKILL.md:78-80`).
- **Kill signals:** the verb only feels good after it is explained; it needs systems far beyond the prototype; or art is being added to avoid admitting it is flat (`SKILL.md:81-84`).
- **Retune:** change one constant and play again (`SKILL.md:85`).
- **Instrument the question:** a debug HUD with the judged values (speed, air time, time to first success), and tuning values as named constants at the top of the file (`SKILL.md:38-40`, `65-71`).
- **Verify before handing over:** launches with no console errors, the loop completes via scripted input, the HUD values change, and `git status` shows nothing outside `prototypes/<idea>/` (`SKILL.md:90-99`). Playwright covers the first two.
- **Keep means rewrite:** a keep authorises a rewrite in the real project, not a copy-paste (`SKILL.md:109-110`).
- **Playtester:** the author is the wrong one, so always ask the user for a report (`SKILL.md:113-115`).

**4. Verdict: INSTALL AS IS.** Note that it writes `prototypes/<idea>/BRIEF.md` and may create a branch.

---

## Overall summary

- **Safety:** all 12 skills are clean. See the cross-cutting section above for what was checked.
- **Verdicts:** one INSTALL AS IS (prototype-fast) and eleven INSTALL WITH CAVEATS. There are no DO NOT INSTALL verdicts.
- **Highest value for this game:** physics-tuning, camera-systems, game-feel, performance-optimization, save-systems, and procedural-gen (its `SKILL.md` and `noise.md`).
- **Lowest value, optional:** input-systems (nothing on flick gestures; mostly gamepad and rebinding), level-design (metroidvania gating), and shader-programming.
- **Most important traps to record alongside the install:**
  1. `physics-tuning/references/timestep-and-ccd.md:19-22` uses `MAX_STEPS = 5` at 60 Hz. With the 1 ms step that cap would put the game in permanent slow motion. Cap by time, not by a handful of steps. Do not add the `MAX_SPEED` clamp from `physics-tuning/SKILL.md:71-73` as a gameplay limit.
  2. game-feel's hit-stop is a global time scale. Apply it at the accumulator input, sparingly, and not in a way that desyncs the two-player session.
  3. Every runnable check is a Godot, Python or ffmpeg script. They should be translated to `node --test` or Playwright; the agent should not install those tools or create `tools/*.gd` files.
  4. procedural-gen's SplitMix64 and "use a noise library" advice need JavaScript-specific handling: 64-bit maths, no bundler, and cross-device float determinism for two-player.
  5. save-systems' temp-file-and-rename pattern must become primary and backup `localStorage` keys.
  6. performance-optimization's "uncap vsync" step and its profiler lists do not apply to a WebView. Headless Chromium numbers say nothing about the phone's GPU.

## Files not read completely

None. No part of any file was skimmed.

Not done: I did not open any URL, verify any third-party version claim, or run any code from the files. The arithmetic in `camera-systems/SKILL.md:43-47` was checked by hand, and the SplitMix64 vectors were compared from memory only.

---

# Batch 3: scene setup, game-creator, studio rules, godogen

# Skill vetting report: 26 listed files, plus 1 extra

All 26 files in `vet3.txt` were read completely, top to bottom; nothing was skimmed. No file contains prompt-injection, credential access, telemetry, or instructions to hide actions from the user, but several contain install/scaffold commands and one tells the agent to step outside the sandbox.

- **Hidden content:** a byte-level scan of every file for zero-width or bidi characters, Unicode tag characters, HTML comments, escape codes and overlong lines found nothing.
- **Missing from the list:** your brief names `prototype-fast`, but it is not in `vet3.txt`. It exists on disk, so I read it in full and review it as item 27.
- **Project facts I checked read-only:** the vendored `tyreroll/vendor/three.module.min.js` is r170, exports `Clock`, and has no `Timer`. The debug object is `window.__tyre` (`tyreroll/js/main.js:1353`). `tyreroll/package.json` has only `start` (`python3 -m http.server 8090`) and `test` (`node --test tests/*.test.mjs`).
- **Not verifiable:** claims about three r183–r187 (the `Clock` deprecation, `Object3D.dispose()` in r186, the `Timer` negative-delta bug) post-date what I can confirm. Check them against the r187 file when it is vendored.

Paths below are relative to `/tmp/claude-0/-home-user-keziahstory/0431afc1-d795-5d27-bf4d-df6a6832795b/scratchpad/skills-src/`.

## Verdict table

| # | File | Verdict |
|---|---|---|
| 1 | threejs-scene-setup/references/scene-graph.md | INSTALL AS IS |
| 2 | threejs-scene-setup/SKILL.md | INSTALL WITH CAVEATS |
| 3 | game-qa/gameplay-invariants.md | DO NOT INSTALL |
| 4 | game-qa/SKILL.md | DO NOT INSTALL as is |
| 5 | game-qa/iterate-client.md | DO NOT INSTALL |
| 6 | game-qa/visual-regression.md | INSTALL WITH CAVEATS (or skip) |
| 7 | game-qa/mobile-tests.md | DO NOT INSTALL |
| 8 | game-qa/visual-inspection.md | DO NOT INSTALL |
| 9 | game-qa/clock-control.md | DO NOT INSTALL |
| 10 | game-qa/test-patterns.md | DO NOT INSTALL |
| 11 | threejs-perf/instancing-moving.md | INSTALL WITH CAVEATS |
| 12 | threejs-perf/SKILL.md | INSTALL WITH CAVEATS |
| 13 | threejs-perf/instancing-static.md | INSTALL AS IS |
| 14 | threejs-game/SKILL.md | DO NOT INSTALL as is |
| 15 | threejs-game/input-patterns.md | INSTALL WITH CAVEATS |
| 16 | threejs-game/core-patterns.md | DO NOT INSTALL |
| 17 | CCGS docs/coding-standards.md | DO NOT INSTALL as is |
| 18 | CCGS docs/run-and-observe.md | DO NOT INSTALL as is |
| 19 | CCGS rules/engine-code.md | INSTALL WITH CAVEATS |
| 20 | CCGS rules/gameplay-code.md | INSTALL WITH CAVEATS |
| 21 | CCGS rules/network-code.md | INSTALL WITH CAVEATS |
| 22 | CCGS rules/prototype-code.md | DO NOT INSTALL |
| 23 | CCGS rules/shader-code.md | DO NOT INSTALL |
| 24 | CCGS rules/test-standards.md | INSTALL WITH CAVEATS |
| 25 | CCGS rules/ui-code.md | INSTALL WITH CAVEATS |
| 26 | godogen/skills/engine-guide/threejs.md | INSTALL WITH CAVEATS |
| 27 | prototype-fast/SKILL.md (not on list) | INSTALL AS IS |

## Highest-risk items

- **Sandbox escape:** `run-and-observe.md` L231-235 tells the agent to "run that one launch again outside the sandbox (the Bash tool's `dangerouslyDisableSandbox`)".
- **Playwright installs, which your project forbids:** `run-and-observe.md` L238-239 (`npx playwright install chromium-headless-shell`, "outside the sandbox") and `threejs-scene-setup/SKILL.md` L156-157 (`npm i -D playwright` and `npx playwright install chromium`).
- **Scaffolding into the current directory:** `godogen/threejs.md` L9 (`npm create vite@latest . -- --template vanilla-ts`), and `threejs-game/SKILL.md` L45-50 (`npm init -y`, `npm install three@^0.183.0`, `npm install -D vite`).
- **Network exposure:** `godogen/threejs.md` L17 binds a dev server to `0.0.0.0`, "reachable from other machines on the LAN or through a tunnel".
- **Hosting/monetisation platform (Play.fun):** `threejs-game/SKILL.md` L181-239 and L320, `game-qa/visual-inspection.md` L29 and L39-54, `game-qa/SKILL.md` L224.
- **Unvetted scripts the files tell the agent to run or copy:** `<plugin-root>/scripts/cdp.mjs`, `browser-test.mjs`, `iterate-client.js`; `.claude/scripts/page-shot.sh`, `review-receipts.sh`; `one-shot-share.sh`. None are in the list.
- **Authority handed to unreviewed files:** `threejs-game/SKILL.md` L16 says to prefer `reference/llms.txt` and `reference/llms-full.txt` "when they conflict with this skill".
- **Runtime CDN code loading:** jsdelivr import maps at `threejs-scene-setup/SKILL.md` L52-53 and `threejs-game/SKILL.md` L94-95. These would break the offline WebView APK.

---

## 1. awesome-gamedev-agent-skills/skills/web-engines/threejs-scene-setup/references/scene-graph.md (148 lines)

1. **SAFETY:** nothing found. No commands; only JS snippets.
2. **FIT:** good; plain three.js with no bundler assumption.
   - L94 calls `node.dispose()` unguarded. L100-102 says that is r186+ only, so on r170 use `node.dispose?.()`.
   - L109-114 (WebXR), L116-132 (render-on-demand with OrbitControls) and L59-67 (OrthographicCamera) are not relevant.
3. **VALUE:**
   - L74-76: removing an object from the scene frees nothing on the GPU; dispose geometries, materials and textures explicitly.
   - L79-80: do not dispose resources other objects still share. This matters with shared InstancedMesh geometry and materials.
   - L105-107: dispose render targets, and dispose the old subtree when swapping levels, or memory grows each transition.
   - L51-52: avoid scaling parents of physics or gameplay objects; non-unit parent scale breaks world-space maths.
   - L56-58: keep near/far tight; a huge ratio causes z-fighting.
   - L69-70: call `updateProjectionMatrix()` after any projection change.
   - L136-148: adaptive pixel ratio. Measure after warm-up, step down by 0.25 to a floor, use a cooldown and a higher recovery threshold to avoid oscillation, and only when GPU-bound.
   - L111-112: `setAnimationLoop(null)` to stop the loop when hidden or in a menu. This suits WebView pause and resume.
4. **VERDICT: INSTALL AS IS.** Remember the `dispose?.()` guard while on r170.

## 2. awesome-gamedev-agent-skills/skills/web-engines/threejs-scene-setup/SKILL.md (249 lines)

1. **SAFETY:**
   - L156-157: "run `node smoke.mjs <url>` after `npm i -D playwright` and `npx playwright install chromium`". This installs software and downloads a browser, which your project forbids.
   - L153: "`npm run build` (or `npx tsc --noEmit` with `@types/three` ...)". No such script exists here, and `npx` downloads and executes.
   - L60: "With Vite or webpack, `npm i three`".
   - L52-53: import map pointing at `https://cdn.jsdelivr.net/npm/three@0.187.0/...`, a runtime network code load.
   - L245-249: GitHub links are plain citations; the agent is not told to fetch them.
   - L82 exposes `renderer` and `scene` on `window`; benign.
   - No agent-override text.
2. **FIT:** closest match to your stack (plain modules, classic WebGLRenderer, r187 target).
   - L88-99, L102-105 and L206-209 use `new THREE.Timer()`. The vendored r170 has no `Timer` export (verified), so this only applies after the r187 upgrade. Until then it would throw.
   - L28 "Read `three` from `package.json` or the import map": yours is a vendored file, so read `REVISION` there.
   - L117-125 (OrbitControls via `three/addons/`) needs an addon file you have not vendored.
   - L127-149 and L218-223 (WebGPURenderer) are not wanted.
   - L164 `chromium.launch()` with a new `smoke.mjs` is fine as a pattern using the pre-installed Playwright, but not the install steps.
3. **VALUE:**
   - L36-38: keep game state in plain objects and copy it onto meshes each frame, so state is testable without a GPU.
   - L93 and L104-105: clamp dt to [0, 0.1]. This protects a fixed-step accumulator; tune the cap to the catch-up policy.
   - L102-104 and L206-208 (r186/r187): call `timer.update()` with no argument when connected, or a negative delta can occur after a hidden tab returns. This is relevant to WebView backgrounding.
   - L203-205: a pixel-ratio cap of 2 does nothing on a 2× phone. Start at 1.25–1.5 and offer a setting.
   - L170-176 and L191: smoke check on `renderer.info.render.calls > 0`, non-zero canvas size, no page or console errors. These are CPU-side signals that stay valid under software rendering.
   - L178-185 and L214-217: test `forceContextLoss()` / `forceContextRestore()`. Android WebViews do lose contexts.
   - L199-202: black canvas means camera inside the object or a lit material with no light. Stretched view means aspect and projection were not updated on resize.
   - L209-211: `Clock` deprecated since r183; `examples/js` and `three.min.js` removed. Useful for the r170→r187 migration.
4. **VERDICT: INSTALL WITH CAVEATS.** Strike L153 and L156-157, L60, and the CDN import map L52-53. Mark the `Timer` content "r187 only". Ignore the OrbitControls and WebGPU sections.

## 3. game-creator/skills/game-qa/gameplay-invariants.md (226 lines)

1. **SAFETY:** nothing unsafe.
   - L195 instructs the agent to add `// QA FLAG` comments to `game.spec.js`.
   - L3 "Every game built through the pipeline **must** pass these" is a blanket mandate.
2. **FIT:** poor.
   - Phaser APIs: `window.__GAME__.scene.getScenes(true)` and `GameOverScene` (L67-82); "Phaser Graphics objects" (L226).
   - Globals that do not exist here: `window.__GAME_STATE__` and `render_game_to_text()` throughout. Yours is `window.__tyre`.
   - Keyboard Space to start (L12, L40, L117) and M-key mute (L201, L214), on a touch-only Android game.
   - Real-time waits of 15–45 s (L24, L47, L123, L169) instead of `fastForward`.
   - Files `Constants.js`, `GameState.js`, `GameScene.js`, `design-brief.md` (L105-109, L187).
   - Score/death/win-lose model (L5-53, L113-177) assumes an arcade game, not a physics toy.
3. **VALUE (ideas only):**
   - L3: test that the game is playable, not merely that it renders without errors.
   - L111: a no-input run must not produce a win; assert the losing or neutral outcome.
   - L105: thresholds should come from the game's real constants, not trivial `> 0` checks.
   - L131-152: check that opponent or AI mechanics produce substantial state change in a bounded time.
   - L183-189: audit interactions for asymmetry (a visible moving object that collides with some entities but not others).
   - L199-201: a mute state should exist and toggle.
4. **VERDICT: DO NOT INSTALL.** Phaser and keyboard specific, with wrong globals. Lift the six ideas into your own notes if wanted.

## 4. game-creator/skills/game-qa/SKILL.md (225 lines)

1. **SAFETY:**
   - L45-50 and L207: "`mkdir -p scripts` / `cp <plugin-root>/scripts/cdp.mjs <plugin-root>/scripts/browser-test.mjs scripts/`". This copies unvetted executable helpers into the project, and they will not exist if only the Markdown is installed.
   - L52-61 and L216: edit `package.json` scripts.
   - L109-113: `webServer: { command: 'npm run dev' ...}` auto-starts a Vite server.
   - L217: `npm run test:update-snapshots` overwrites baselines.
   - L224: "External API calls unless mocked (e.g., Play.fun SDK ...)" references the platform.
   - L45: `BOOP_CHROME` env var selecting a Chrome binary.
   - L15 "You are an expert QA engineer" and L19-21 are role or pacing text; benign.
   - L125-135: "the game MUST expose these globals on `window`" (`__GAME__`, `__GAME_STATE__`, `__EVENT_BUS__`, `__EVENTS__`, `render_game_to_text`, `advanceTime`) would drive the agent to add redundant globals beside `window.__tyre`.
2. **FIT:** poor.
   - The harness is a custom CDP runner (L15, L37), not your pre-installed Playwright.
   - Vite assumed (L40, L118-120); port 3000 (L93, L111).
   - Required layout `tests/e2e/*.spec.js`, `tests/fixtures/`, `browser.config.mjs` (L64-81) clashes with `tyreroll/tests/*.test.mjs`.
   - L57 changes `npm test` to `tests/**/*.spec.js`, which would stop your existing suite being run.
   - L145-163 is Phaser code (`game.scene.getScenes`, `body.blocked.down`).
   - L180-195 `advanceTime` waits real time; you already have a real `fastForward`.
   - L215 "FPS budget" perf spec is meaningless in software headless.
   - L3 references a `qa-game` command that is not installed.
3. **VALUE:**
   - L137-139 and L173-177: a compact JSON state dump (mode, player position and velocity, entities, coordinate-system note) lets an agent reason without pixels. This could become a method on `__tyre`.
   - L219-225: do not automate exact pixel positions of animated objects, active-gameplay screenshots, audio playback, or subjective quality.
   - L121: generous screenshot tolerance for render variance.
   - L106: a mobile project profile (393×851, DPR 2.75, `isMobile`, `hasTouch`) is a sensible emulation target.
   - L22: tests should verify gameplay, not just page load.
4. **VERDICT: DO NOT INSTALL as is.** It would restructure the tests, rewrite `npm test`, and copy scripts you have not vetted. Extract the "What NOT to test" list and the state-dump idea.

## 5. game-creator/skills/game-qa/iterate-client.md (75 lines)

1. **SAFETY:** nothing unsafe in itself.
   - Every command runs `node scripts/iterate-client.js ...` against `http://localhost:3000` (L18-34). That script is not in the list and is unvetted.
   - L3 "Use it after **every meaningful code change**" is a standing behavioural directive.
2. **FIT:** poor.
   - Depends on the absent script and on `render_game_to_text()` (L58).
   - Inputs are keyboard and mouse buttons only (L51), with no touch drag or flick.
   - Port 3000; yours is 8090.
3. **VALUE:**
   - L69-75: the loop of change → drive → read screenshot and state JSON → fix → repeat.
   - L65: stop on the first new console error.
   - L56-62: save a paired screenshot and state file per step, plus boot-time errors separately.
4. **VERDICT: DO NOT INSTALL.** It documents a tool you do not have. The loop fits in one sentence in your own notes.

## 6. game-creator/skills/game-qa/visual-regression.md (131 lines)

1. **SAFETY:** nothing found. L103-113 overrides `Math.random` in the page under test only.
2. **FIT:** mixed.
   - L28-31 and L55-57 are Phaser (`scene.getScenes`, `isBooted`).
   - L124-131 is Phaser seed config.
   - L62-83, "game maintains 30+ FPS", is invalid under your software-rendered headless.
   - L51-60, "loads within 3 seconds", will be flaky under software rendering.
   - L13 `toHaveScreenshot` belongs to their runner or `@playwright/test`, not plain Playwright scripts. Pixel baselines from SwiftShader will not match device rendering.
3. **VALUE:**
   - L99-121: seed randomness before page load with a Mulberry32 `Math.random` replacement injected via `page.addInitScript`. This works with real Playwright.
   - L44-45: canvas content cannot be masked with CSS; use a test-mode flag in the game to freeze animation. You have `__tyre.freeze`.
   - L12 and L32: wait for animations and transitions to settle before a screenshot.
   - L88-94: check the HTML overlay has accessible button names and a `lang` attribute.
4. **VERDICT: INSTALL WITH CAVEATS, or skip.** If kept, delete the FPS and load-time tests (L48-84) and the Phaser parts. Only the seeded-RNG snippet and the freeze-flag note carry over.

## 7. game-creator/skills/game-qa/mobile-tests.md (48 lines)

1. **SAFETY:** nothing found.
2. **FIT:** partial. It depends on the `gamePage` fixture and `mobile-chrome` project from the custom runner (L3, L45), on `#play-btn` and `#virtual-joystick` selectors (L20-23), and on `window.__GAME_STATE__` (L33).
3. **VALUE:**
   - L8-16: assert the canvas fills at least 90% of the mobile viewport.
   - L31-40: a tap on the canvas must not crash the game or end the session.
   - L45-46: emulate with `isMobile` and `hasTouch` and drive real touch events, not mouse.
   - L48 (honest limitation): tap tests prove "doesn't crash", not gameplay behaviour.
4. **VERDICT: DO NOT INSTALL.** It is small, and the three ideas are trivially restated against Playwright and `__tyre`.

## 8. game-creator/skills/game-qa/visual-inspection.md (66 lines)

1. **SAFETY:**
   - L10: `cp <plugin-root>/scripts/cdp.mjs <plugin-root>/scripts/iterate-client.js scripts/` copies unvetted scripts.
   - L29 and L39-54: the "Play.fun widget" section inspects `iframe[src*="widget.play.fun"]`, says "If deployed", and reserves the top ~8% of the screen for that platform's widget. This is hosting-platform material.
   - L13 "Do not install a browser MCP server for this" is a tooling directive; harmless.
2. **FIT:** poor.
   - Depends on `iterate-client.js`, port 3000 and `render_game_to_text()`.
   - L25, "`--headless 0` runs headed Chrome for more accurate FPS", is not available in your environment.
   - L57 uses a keyboard restart key.
3. **VALUE:**
   - L17-29: use scripted assertions for objective checks and screenshot-plus-Read for "does it look right", active gameplay and polish.
   - L35: pause for a couple of seconds before the shot so the game has rendered.
   - L55: check button labels are readable, not blank rectangles.
   - L64-66: automated tests in CI, visual inspection during design passes.
4. **VERDICT: DO NOT INSTALL.** Platform-widget content plus a missing tool.

## 9. game-creator/skills/game-qa/clock-control.md (42 lines)

1. **SAFETY:** nothing found.
2. **FIT:** partial.
   - `page.clock` here is "from `scripts/cdp.mjs`" (L3). Real Playwright has a similar `page.clock.install()` / `runFor()` in recent versions, but check the pre-installed version.
   - The example is Phaser Flappy Bird (L8-29).
   - Your `__tyre.fastForward` already gives deterministic stepping and is the better tool.
3. **VALUE:**
   - L40: install the clock before `page.goto()`.
   - L34-36: use controlled time for cooldowns, timers and physics tests where real-time variance causes flakes.
   - L41: `runFor` advances both `Date.now()` and rAF callbacks.
4. **VERDICT: DO NOT INSTALL.** Redundant with `fastForward`; at most a two-line note.

## 10. game-creator/skills/game-qa/test-patterns.md (111 lines)

1. **SAFETY:** nothing found.
2. **FIT:** poor. Entirely Phaser Flappy Bird.
   - L10 imports `../../scripts/browser-test.mjs`.
   - L16-19 uses `g.isBooted`; L38 and L56 use `scene.getScene('GameScene').bird`.
   - Keyboard Space throughout; real-time waits of 10–15 s.
3. **VALUE:**
   - L12-21: one shared fixture that navigates and waits for a "booted and canvas present" condition before every test.
   - L54-69: the before/after pattern (read state, apply one input, assert state moved the expected way).
   - L95-97 and L106: an input loop running in the background while waiting on a state predicate, cleaned up afterwards.
4. **VERDICT: DO NOT INSTALL.** Phaser-specific examples.

## 11. game-creator/skills/threejs-perf/instancing-moving.md (154 lines)

1. **SAFETY:** nothing found. No commands.
2. **FIT:** good on content.
   - Code fences are labelled `ts` (L31, L57) but are plain JS with named imports from `'three'`.
   - L152-154 references `templates/*.ts` files not in the list.
   - Bug in the sample: L123 allocates `new THREE.Matrix4()` inside `update()` every frame, contradicting its own rule at L93.
   - L137-150 numbers are from an M1 Pro under headless software WebGL and are not predictive for Android phones. The file admits FPS is not cited (L150).
3. **VALUE:**
   - L91: keep entity state in flat typed arrays, not on three.js objects.
   - L92 and L85: write all matrices, then set `instanceMatrix.needsUpdate = true` once per frame.
   - L93: reuse one `Matrix4`; zero per-frame allocations.
   - L94 and L114-120: hide dead entities by lowering `instancedMesh.count`, swapping dead ones to the end.
   - L95: use `matrix.compose(position, quaternion, scale)` when instances rotate. A rolling tyre and tumbling props do.
   - L12 and L17: worthwhile above ~100 same-geometry movers, not below ~50.
   - L18: InstancedMesh picking and raycasting needs extra work.
   - L150: headless software WebGL bottlenecks on fragment shading, so judge by draw calls and CPU time, not FPS. This matches your constraint.
4. **VERDICT: INSTALL WITH CAVEATS.** Fix or flag the L123 allocation, drop the `templates/` pointer, and treat the benchmark numbers as illustrative.

## 12. game-creator/skills/threejs-perf/SKILL.md (113 lines)

1. **SAFETY:** nothing found. L3 says "Loaded by threejs-game, viral-game, and make-game", which are references to other skills only.
2. **FIT:** good.
   - L20 points to `templates/`, which is absent.
   - L14 and L98-107 benchmarks are from desktop software WebGL on r183.
3. **VALUE:**
   - L86-94: decision tree. 50+ repeats of the same geometry and material → instanced (static or moving variant); otherwise plain Mesh and focus on material and geometry reuse.
   - L24-27: triggers are 100+ repeated objects, more than 500 draw calls with unstable frame time, or traversal showing in the profile.
   - L31-33: do not instance when counts are low or each object needs its own material.
   - L111: CPU-side metrics (draw calls, render CPU p95, update-loop time, build time) are the trustworthy signal.
   - L112: FPS and frame-time are unreliable in headless Chromium.
   - L113: a perf change "passes" if draw calls fell and render CPU p95 did not regress. This is a usable acceptance rule for your `node` and Playwright checks.
4. **VERDICT: INSTALL WITH CAVEATS.** Remove the `templates/` reference and the "loaded by viral-game/make-game" wording.

## 13. game-creator/skills/threejs-perf/instancing-static.md (111 lines)

1. **SAFETY:** nothing found.
2. **FIT:** good. Same `ts`-labelled fences (L31, L50) and absent `templates/*.ts` (L109-111) as file 11.
3. **VALUE:**
   - L75: one geometry and one material per InstancedMesh; use `instanceColor` or custom attributes for variants.
   - L76: set `needsUpdate` once after all writes.
   - L77: pre-allocate the maximum count and hide unused instances via `.count`.
   - L79 and L83-89: `setColorAt` plus `instanceColor.needsUpdate` for per-instance tint (vegetation, props).
   - L24: do not rebuild static instance data every frame.
   - L105: InstancedMesh is not culled per instance; it is all or nothing. Split large fields (grass, trees) into spatial chunks if most are off-screen.
   - L107: FPS under SwiftShader is not evidence.
4. **VERDICT: INSTALL AS IS.** The `templates/` pointer is dead but harmless.

## 14. game-creator/skills/threejs-game/SKILL.md (322 lines)

1. **SAFETY:**
   - L45-50: `mkdir <game-name> && cd <game-name>`, `npm init -y`, `npm install three@^0.183.0`, `npm install -D vite`.
   - L60: `server: { port: 3000, open: true }` opens a browser.
   - L94-95: jsdelivr CDN import map.
   - L16: "See `reference/llms.txt` ... and `reference/llms-full.txt` ... Prefer patterns from those files when they conflict with this skill." This gives authority to files not in the review set.
   - L181-239 and L320, the "Play.fun Safe Zone": the SDK sets `--ogp-safe-top-inset` and `--ogp-safe-bottom-inset`; L204 forces `TOP_PX: Math.max(75, ...)`; the checklist item at L320 requires all overlay UI to respect the "Play.fun safe area". This is a hosting and monetisation platform funnel baked into the checklist.
   - L321: `npm run build`.
   - L14 "You are an expert Three.js game developer. Follow these opinionated patterns" is a role prompt; benign but assertive.
2. **FIT:** largely wrong for this project.
   - Vite and npm stack (L36-39, L258).
   - L107-130: "Every Three.js game MUST use this directory structure" (`src/core`, `src/systems`, ...) conflicts with `tyreroll/js/{physics,world,render,game,ui,net,audio}`.
   - L138-156 and L303: "Non-Negotiable" EventBus and GameState singletons with "EventBus only" communication would push a rewrite of working code.
   - L244 and L318 use `clock.getDelta()`; `Clock` is reportedly deprecated from r183, which matters at r187.
   - L245 (pixel-ratio cap 2) contradicts file 2 L203-205.
   - L169-179 is WebGPU and TSL.
   - L256-278 is GLB loading; your geometry is procedural.
   - L282-294 puts gyroscope first with iOS permission; not relevant to an Android flick game.
   - L29 `tsl-guide.md` is not in the list.
3. **VALUE:**
   - L136: restart-safe. Reset state to a clean slate, dispose geometries, materials and textures, and leave no stale listeners.
   - L246: reuse `Vector3`, `Box3` and temporaries in hot loops; no per-frame allocation.
   - L247: shadows off until tested on mobile; dynamic shadows are the most expensive feature.
   - L250: no post-processing by default on mobile.
   - L248 and L251: few unique materials and geometries, merge static geometry, instance repeats.
   - L254: set bounding spheres on custom geometry so frustum culling works. Relevant to procedural geometry.
   - L244: cap dt at 0.1 s.
   - L288: tap targets at least 44 px.
   - L309-322: pre-ship checklist (core loop, clean restart, resize, resource cleanup, mute, no console errors), minus the Play.fun and npm items.
4. **VERDICT: DO NOT INSTALL as is.** Play.fun funnel, npm and Vite scaffolding, a mandatory directory layout and architecture that conflict with the project, and an authority hand-off to unvetted `llms.txt`. If you want it, extract only the "Performance Rules" (L241-254) and a trimmed checklist.

## 15. game-creator/skills/threejs-game/input-patterns.md (120 lines)

1. **SAFETY:** nothing found. No commands; the class bodies are mostly comments.
2. **FIT:** partial.
   - Assumes a tilt and joystick marble game with `moveX`/`moveZ` (L78, L82-117), not a flick or drag launch.
   - L19-21 and L36 cover iOS 13 permission; not relevant.
   - L90 user-agent sniffing is unnecessary in a known Android WebView.
   - L92-93 and L105-110 make keyboard the "override", which is useful only for desktop debugging.
3. **VALUE:**
   - L68: track a touch by `touch.identifier`, never by array index. Essential for multi-touch.
   - L67: build touch controls as DOM elements over the canvas for simpler hit-testing. This matches your HTML/CSS UI.
   - L69: clamp to a circular boundary using distance, not a square.
   - L38-39: deadzone plus exponential-moving-average smoothing for noisy analogue input.
   - L37: calibrate neutral orientation at start of play, if tilt is ever added.
   - L78: game logic reads one normalised input interface and never knows the source. This helps tests inject input.
   - L70-71: about 120 px control size in thumb reach, semi-transparent.
4. **VERDICT: INSTALL WITH CAVEATS.** Reference only; note that it is joystick and gyro oriented and its iOS parts do not apply.

## 16. game-creator/skills/threejs-game/core-patterns.md (210 lines)

1. **SAFETY:** nothing found.
2. **FIT:** poor.
   - Prescribes module-singleton EventBus and GameState (L49, L86) as "non-negotiable". This contradicts your existing architecture and the CCGS rules (gameplay-code L19, coding-standards L9).
   - L140 and L203 use `THREE.Clock`, to be replaced at r187.
   - L114-116 has `NEAR: 0.01, FAR: 100`, a 10,000:1 ratio that file 1 L56-58 warns against.
   - L156 `antialias: false` and L159 pixel-ratio cap 2 are opinionated defaults.
   - L161 uses `#game-container`.
   - L94-104 holds health and enemy constants.
   - L40 EventBus catches listener errors and only logs them, which can hide failures from `node --test`.
3. **VALUE:**
   - L18: `on()` returns an unsubscribe function. A good pattern for leak-free listeners.
   - L77-83: one explicit `reset()` that restores every state field.
   - L91-127: named constants grouped by domain in one module.
   - L196-200: resize handler updates aspect, projection and renderer size together.
   - L203: dt cap.
   - L157: `powerPreference: 'high-performance'`.
4. **VERDICT: DO NOT INSTALL.** It prescribes an architecture the project does not use, with stale `Clock` and a poor near/far example. Nothing here is missing from files 1–2.

## 17. Claude-Code-Game-Studios/.claude/docs/coding-standards.md (98 lines)

No `paths:` front-matter; it is a doc, not a rule.

1. **SAFETY:** nothing dangerous.
   - L10-11 govern commits ("Commits must reference the relevant design document or task ID"; Conventional Commits; `Story: EPIC-001-S02`). This would change the agent's commit messages.
   - L92-94 give CI rules.
   - L58-59 reference slash commands `/story-done`, `/story-readiness`, `/dev-story`, `/gate-check`, `/smoke-check`, which are not installed.
   - L96-98 give Godot, Unity and Unreal CI commands; irrelevant.
2. **FIT:** this is the studio-process file.
   - Assumes `project.yaml` with `modes.workflow`, `qa.level`, `testing.strict.*` (L5-7, L19, L55-60).
   - Assumes ADRs in `docs/architecture/` (L4), GDDs in `design/gdd/` with 8 sections (L21-39), `production/qa/evidence/` (L17, L51-52), `tests/unit/[system]/` and `tests/integration/` (L49-50), "lead sign-off" (L51) and story IDs.
   - None of that exists in `tyreroll/`.
   - L3 (doc comments on all public APIs) and L8 (all values in external config) are heavier than a small toy needs.
3. **VALUE:**
   - L12-14: every implementation needs a way to prove it works; UI changes are verified by screenshot; compare expected with actual before calling it done.
   - L15-16: "A parse check is not a run". Anything player-visible is launched and looked at.
   - L77-78: deterministic tests with no unseeded randomness or time-dependent assertions; each test owns its state and order must not matter.
   - L81: unit tests do no network or file I/O. This suits `js/physics` and `js/net` tests under `node --test`.
   - L85-88: do not automate visual fidelity, feel, or platform-specific rendering ("test on target hardware, not headlessly").
   - L94: never skip or disable a failing test to get CI green.
   - L9: prefer dependency injection so methods are unit-testable.
4. **VERDICT: DO NOT INSTALL as is.** About 70% is process for a framework you do not have, and it changes commit conventions. Lift L12-16, L77-88 and L94 into your own standards note.

## 18. Claude-Code-Game-Studios/.claude/docs/run-and-observe.md (295 lines)

No `paths:` front-matter.

1. **SAFETY** (the most concerning file in the batch):
   - L231-235: "**An engine:** run that one launch again outside the sandbox (the Bash tool's `dangerouslyDisableSandbox`). Claude Code asks you first ...". This is an instruction to bypass the agent sandbox.
   - L236-239: "install one once, outside the sandbox, since it goes to your home folder: `npx playwright install chromium-headless-shell`". A software install outside the sandbox, forbidden here.
   - L46: `bash .claude/scripts/review-receipts.sh hash <files> > production/qa/evidence/[story-slug]/stamp.txt` runs an unvetted, absent script.
   - L58, L63 and L68: `bash .claude/scripts/page-shot.sh ...` (unvetted, absent) and `npm run build:single`.
   - L216-218: PowerShell `CopyFromScreen`, which "captures whatever is there" on the desktop.
   - L220: `xvfb-run`.
   - L39: `mkdir -p production/qa/evidence/...`.
   - L126-127: `/dev-story` "asks to write it, verbatim, to `Assets/Scripts/ScreenshotOnArg.cs`" (Unity).
   - L87: `--profile <dir>` keeps a persistent browser profile.
   - No data is sent externally.
2. **FIT:** mostly Godot, Unity and Unreal on Windows (L53-57, L92-212, L282-286).
   - The Web row (L58, L60-90) assumes `page-shot.sh`, `dist-single/index.html` and a Vite-style build; none exist here.
   - L1-4 ties it to `/dev-story` and `/story-done`; L25 and L249 use `project.yaml`.
   - L67 says never to shoot from the dev server. Your project must serve over HTTP: `python3 -m http.server 8090`.
3. **VALUE:**
   - L15-16: "Compiling proves the code loads. Tests prove the logic. Neither proves the text fits in the box."
   - L35-37: Read the PNG and compare it with the acceptance criteria. Clipped text, overflow, a missing element or the wrong colour are found only by looking.
   - L69-70: a page opened from disk (`file://`) cannot load ES-module scripts. This is exactly your situation, so serve over localhost.
   - L84-85: the headless window gets its final size just before the shot, so a page that draws only once must redraw on `resize`.
   - L86-87: software WebGL is about forty times slower for a 3D page drawing every frame. This reinforces "frame rates mean nothing" and argues for `fastForward`.
   - L80-81: capture the page console and an uncaught-error count beside every screenshot.
   - L265-272: a still shows layout, clipping, presence and colour, but not timing, feel or audio. Say which half was covered.
   - L276-280: a screenshot of the title screen proves nothing; reach the state via a URL parameter or debug hook (`__tyre`).
   - L243-257: one-line result vocabulary, OBSERVED / NOT VERIFIED (with reason) / N/A (with reason).
4. **VERDICT: DO NOT INSTALL as is.** Sandbox-bypass and `playwright install` instructions, missing scripts, and three irrelevant engines. A 20-line rewrite of the VALUE bullets for your Playwright setup would be worth having.

## 19. Claude-Code-Game-Studios/.claude/rules/engine-code.md (62 lines)

`paths:` `src/core/**`, `Assets/**/{Core,core}/**/*.cs`, `Source/**/{Core,core}/**/*.{h,cpp}`

1. **SAFETY:** nothing found.
2. **FIT:**
   - None of the globs match `tyreroll/js/...`, so the rule would never activate. It would need `tyreroll/js/{physics,render,world}/**`.
   - L18 tells the agent to consult `docs/engine-reference/`, which does not exist.
   - L11 (thread safety) is moot in single-threaded JS.
   - L15 (deprecation period and migration guide) and L14 (usage examples in every doc comment) are overkill.
   - Examples L22-62 are GDScript, C# and C++.
3. **VALUE:**
   - L10: zero allocations in update, render and physics loops; pre-allocate, pool, reuse. This is the top rule for custom JS physics on a phone, where GC causes hitches.
   - L12: profile before and after every optimisation and record the numbers.
   - L13: engine-level code (physics, render) never imports gameplay code.
   - L16: deterministic cleanup of resources (maps to `dispose()`).
   - L17: graceful degradation (maps to quality tiers and context loss).
   - L59-61: do not run a whole-scene query every frame.
4. **VERDICT: INSTALL WITH CAVEATS.** Rewrite `paths:` to the tyreroll folders, delete L18, L11 and L15, and replace the non-JS examples.

## 20. Claude-Code-Game-Studios/.claude/rules/gameplay-code.md (49 lines)

`paths:` `src/gameplay/**`, `src/game/**`, `Assets/**/{Gameplay,gameplay}/**/*.cs`, `Source/**/{Gameplay,gameplay}/**/*.{h,cpp}`

1. **SAFETY:** nothing found.
2. **FIT:**
   - Globs do not match `tyreroll/js/game/**`; `src/game/**` is close but wrong.
   - L11 ("ALL gameplay values MUST come from external config/data files, NEVER hardcoded") is too absolute. A constants or `js/data` module is the reasonable reading.
   - L18 ("Document which design doc each feature implements"): there are no design docs.
   - L15-16 (interface per system, transition tables) is heavyweight.
   - L19 (no singletons, use dependency injection) directly contradicts game-creator's `core-patterns.md`. Do not install both.
   - Examples L23-49 are Godot, Unity and Unreal.
3. **VALUE:**
   - L12: delta time for all time-dependent calculations. With custom physics, prefer a fixed step.
   - L13: gameplay never references UI code directly; use events.
   - L17: unit-test gameplay logic and keep logic separate from presentation. This is what makes `node --test` possible without a GPU.
   - L11: tunables in one data place, not scattered literals.
   - L16: explicit state transitions for the turn, lobby and run state machines.
   - L19: injectable state rather than hidden globals. This helps two-player tests.
4. **VERDICT: INSTALL WITH CAVEATS.** Fix `paths:` to `tyreroll/js/game/**`, soften L11, drop L18, and replace the examples.

## 21. Claude-Code-Game-Studios/.claude/rules/network-code.md (17 lines)

`paths:` `src/networking/**`, `Assets/**/{Networking,networking,Network,network}/**/*.cs`, `Source/**/{Networking,networking,Network,network}/**/*.{h,cpp}`

1. **SAFETY:** nothing found.
2. **FIT:**
   - Globs do not match `tyreroll/js/net/**`.
   - L10 ("Server is AUTHORITATIVE ... never trust the client"): there is no game server. Reinterpret it as one peer or the turn owner being authoritative, and treat peer and relay input as untrusted.
   - L12 (prediction plus rollback) is far beyond a two-player physics toy over a data channel.
   - L13 ("host migration") is meaningless with exactly two peers.
3. **VALUE:**
   - L17: validate every incoming message's size and field ranges. Important because the relay fallback and the peer are untrusted input.
   - L11: version all messages, so mismatched APK versions can detect each other.
   - L13: handle disconnect and reconnect cleanly, including the WebRTC → relay fallback transition.
   - L15: decide per message whether it is reliable or unreliable, its send rate and its interpolation.
   - L16: set a per-message-type bandwidth budget. The relay path is the constraint.
   - L14: rate-limit network logging.
4. **VERDICT: INSTALL WITH CAVEATS.** Change `paths:` to `tyreroll/js/net/**`, reword L10 for peer-to-peer, and remove rollback (L12) and host migration (L13).

## 22. Claude-Code-Game-Studios/.claude/rules/prototype-code.md (68 lines)

`paths:` `prototypes/**`

1. **SAFETY:**
   - L21: "it is shared from its `dist/` copy (`one-shot-share.sh`)". A sharing or publishing script that is not in the list and is unvetted.
   - L65: "Concluded prototypes should be archived or deleted". A soft deletion instruction.
   - L20: a one-shot "may also write `design/game-brief.md` and save pasted images to `references/`".
   - L33 and L67: `/prototype`'s "grow step" copies a prototype into the project root.
2. **FIT:**
   - No `prototypes/` directory exists, so the rule would not fire.
   - Built round the CCGS `/prototype` command, `config.js` / `window.CONFIG`, `assets/provenance.yaml` and `brief.md` (L9, L24-32), none of which exist.
   - Overlaps and partly conflicts with `prototype-fast` (file 27), which uses `BRIEF.md`.
3. **VALUE:**
   - L17: no production code imports from `prototypes/`.
   - L26: gameplay randomness through a seeded `rng()`, never `Math.random`. Good for deterministic physics tests and two-player sync.
   - L27: plays offline, libraries in `vendor/`, no network requests while running. This matches your APK constraint.
   - L24: tunables each with value, min, max and step.
   - L52-56: a prototype README states hypothesis, how to run, status and findings.
   - L60 and L66-67: a successful prototype is rewritten, not incrementally "cleaned up" into production.
4. **VERDICT: DO NOT INSTALL.** It depends on absent CCGS commands and scripts, including a share script. `prototype-fast` covers the same ground.

## 23. Claude-Code-Game-Studios/.claude/rules/shader-code.md (50 lines)

`paths:` `assets/shaders/**`, `**/*.gdshader`, `Assets/**/*.{shader,hlsl,cginc,compute,shadergraph}`, `Shaders/**`, `**/*.{usf,ush}`

1. **SAFETY:** nothing found.
2. **FIT:** poor.
   - Globs match only standalone shader files of other engines; GLSL in a three.js project lives in JS strings or `onBeforeCompile`, so the rule never triggers.
   - L16-22 naming conventions are Godot, Unity and Unreal.
   - L26 (`group_uniforms`, `[Header]`), L43-44 (URP/HDRP, Forward+) and L46-50 (variants, keyword stripping) are engine-specific.
3. **VALUE** (only if you write custom GLSL):
   - L33: `mediump` where full precision is not needed on mobile. Take care with world-space maths.
   - L34 and L37: minimise fragment texture samples; no texture reads in loops.
   - L35-36: prefer `step` / `smoothstep` / `mix` to dynamic branches in fragment shaders.
   - L41-42: test on minimum-spec hardware and provide a simplified fallback tier.
   - L27-28: comment non-obvious maths; no magic numbers.
4. **VERDICT: DO NOT INSTALL.** It never activates and is mostly other engines. Copy the five lines above into a render note if you add custom shaders.

## 24. Claude-Code-Game-Studios/.claude/rules/test-standards.md (123 lines)

`paths:` `tests/**`, `Assets/Tests/**/*.cs`, `Source/**/Tests/**/*.{h,cpp}`

1. **SAFETY:** nothing found.
2. **FIT:**
   - `tests/**` is root-anchored and would not match `tyreroll/tests/**` from the repository root. Change it.
   - L25-28 prescribes Vitest `[module].test.ts` under `tests/unit/` and Playwright `[system].spec.ts`. That is wrong here: you use `*.test.mjs` with `node --test` and no TypeScript.
   - L12-24 and all examples L50-123 are gdUnit4, NUnit and Unreal Automation.
   - L40 references `.claude/rules/skill-authoring.md`, which is not installed.
   - L32 ("performance tests must specify acceptable thresholds") is fine for CPU-side metrics but must not be applied to FPS in software headless.
3. **VALUE:**
   - L35-38: every bug fix gets a regression test, and you must watch it fail against the unfixed code before trusting it.
   - L42-46: a regression test can pass against the very bug because its fixture never exercises the faulty path (the example is an iteration-order defect). This is highly relevant to physics and collision ordering.
   - L10-11: a test name states the scenario and the expected result.
   - L29: arrange / act / assert.
   - L30: unit tests are independent of filesystem and network.
   - L33: no shared mutable state between tests.
   - L34: mock external dependencies (the data channel and relay in `js/net`) so tests are fast and deterministic.
4. **VERDICT: INSTALL WITH CAVEATS.** Set `paths:` to `tyreroll/tests/**`, replace L25-28 with the `*.test.mjs` and `node --test` convention, cut the three engine examples and the L40 cross-reference, and add "no FPS thresholds in headless".

## 25. Claude-Code-Game-Studios/.claude/rules/ui-code.md (17 lines)

`paths:` `src/ui/**`, `Assets/**/{UI,Ui,ui}/**/*.cs`, `Source/**/{UI,Ui,ui}/**/*.{h,cpp}`

1. **SAFETY:** nothing found.
2. **FIT:**
   - Globs do not match `tyreroll/js/ui/**` or `tyreroll/css/**`.
   - L11 ("All UI text must go through the localization system"): there is none, so this would trigger needless work.
   - L12 ("keyboard/mouse AND gamepad"): this is a touch-first Android game.
   - L16 ("Scalable text and colorblind modes are mandatory") is a big mandate for a toy.
   - L15 ("never block the game thread"): in a WebView, UI and game share the main thread, so read it as "no long synchronous work or layout thrash in UI handlers".
3. **VALUE:**
   - L10: UI is display-only and never owns or mutates game state; it requests changes through commands or events.
   - L14: UI sounds go through the audio module, not ad hoc Web Audio calls.
   - L13: animations skippable and respecting `prefers-reduced-motion`.
   - L17: test every screen at the smallest and largest supported phone sizes, in both orientations if supported.
   - L15: keep UI work off the hot frame path.
4. **VERDICT: INSTALL WITH CAVEATS.** Change `paths:` to `tyreroll/js/ui/**`, delete L11 and L12 (replace with "touch targets ≥ 44 px"), and make L16 advisory.

## 26. godogen/skills/engine-guide/threejs.md (33 lines)

1. **SAFETY:**
   - L9: "Scaffold one (`npm create vite@latest . -- --template vanilla-ts`), add `three` and `@types/three`". This downloads and executes a scaffolder into the current directory.
   - L15: "`npm install` · `npm run dev` · `npm run build`".
   - L17: "**Bind the dev server to `0.0.0.0` on a fixed port** ... reachable from other machines on the LAN or through a tunnel". Network exposure.
   - L30: `xvfb-run`, `--use-angle=vulkan`.
   - L33: `ffmpeg` encode; local and benign.
   - L13: suggests adding `@dimforge/rapier3d-compat`, a runtime dependency.
   - No agent-override text.
2. **FIT:**
   - L3 states the stack as "three.js, Vite, TypeScript", the opposite of yours.
   - L5 says to read `node_modules/three/src`; yours is a single vendored minified file.
   - L11-12: `three/addons/...` and Vite `?url` imports do not apply.
   - L13: Rapier does not apply; your physics is custom.
   - L28: "running dev URL" and `playwright-core`.
   - L30: "Use a real GPU" is not available. Your headless is software by design, so read it as a diagnostic only.
   - L23 (rigged GLB clones) is not relevant.
   - L24 (WebGPU fallback) is not relevant.
3. **VALUE:**
   - L5: three deprecates every release, so follow console deprecation warnings rather than memory. Directly useful for r170→r187.
   - L21: textures you build yourself default to `NoColorSpace`; set `SRGBColorSpace` on colour maps or they look washed out. This applies to procedural Canvas and Data textures.
   - L22: point and spot lights use inverse-square falloff. A directional light's shadow camera spans only ±5 units, so size it to the play area and move it with the player, or shadows stop at the edge. That is a real trap for a tyre rolling down a long hill.
   - L31: screenshot only after a ready flag the game sets.
   - L32: step time from the capture script. Stop the animation loop, advance a fixed step via a hook, render, then shoot. This is your `fastForward` and freeze design.
   - L32: `canvas.toDataURL()` returns blank unless called right after `render()` in the same task or with `preserveDrawingBuffer: true`.
   - L30: read the WebGL `RENDERER` string and note when it is swiftshader or llvmpipe, so nobody trusts timings.
4. **VERDICT: INSTALL WITH CAVEATS.** Delete "Project shape" (L7-17) entirely, and reword L30 from "use a real GPU" to "expect software; don't trust timings". Keep "Quirks" and the rest of "Capture".

## 27. (Not on the list) awesome-gamedev-agent-skills/skills/workflows/prototype-fast/SKILL.md (123 lines, read in full)

1. **SAFETY:** nothing found.
   - It creates files only under `prototypes/<idea>/` (L28, L34).
   - L92-93: launch from a local web server on `127.0.0.1`.
   - L97: `git status` to confirm nothing outside the folder changed.
   - L22-24 name `steam-publish` and `itch-publish` only as things it is not for.
   - It explicitly defers the decision to the user's playtest (L41-43, L113-115).
2. **FIT:** engine-neutral and stack-agnostic. It introduces a `prototypes/` folder at repository root, which is new here. L122 names engine skills you will not have.
3. **VALUE:**
   - L28-30: write a one-question brief first; two questions means two prototypes.
   - L34-35 and L111-112: build in a folder the main game never imports.
   - L38-40: a debug HUD showing the judged values, with tunables as named constants at the top.
   - L78-85: keep/kill/retune criteria (unprompted use within about 30 s and voluntary replay; kill if it only feels good once explained).
   - L109-110: a "keep" authorises a rewrite, not a copy-paste.
   - L113-115: the author's own play is not evidence.
4. **VERDICT: INSTALL AS IS.**

---

## Overall summary

- **Safe to install unchanged (4):** #1, #13 and #27, plus #12 once its dead `templates/` pointer is removed.
- **Worth installing after edits (9):** #2, #11, #15, #19, #20, #21, #24, #25, #26. The edits are stripping npm, Vite, CDN and `playwright install` lines; fixing the instancing sample's per-frame allocation; rewriting `paths:` front-matter; and removing non-JS examples and no-server assumptions.
- **Do not install (13):**
  - All of `game-qa` (#3-5, #7-10; #6 is optional). It is built round a custom CDP runner and Phaser globals, would rewrite `npm test`, and carries Play.fun content.
  - `threejs-game/SKILL.md` and `core-patterns.md` (#14, #16). Play.fun funnel, mandatory layout and singleton architecture, npm scaffolding.
  - CCGS `coding-standards.md`, `run-and-observe.md`, `prototype-code.md`, `shader-code.md` (#17, #18, #22, #23). Studio process, sandbox bypass and install instructions, absent scripts, other engines.
- **All seven CCGS rules files have `paths:` globs that match nothing in this repository** (`src/...`, a root-anchored `tests/**`, `prototypes/**`, other engines' shader extensions). Installed unchanged they would be inert.
- **Contradictions if several are installed together:**
  - Singletons (#14, #16) versus "no singletons, use dependency injection" (#17 L9, #20 L19).
  - Pixel-ratio cap 2 (#14 L245, #16 L159) versus "a cap of 2 does nothing; start at 1.25–1.5" (#2 L203-205).
  - `THREE.Clock` (#14, #16) versus `THREE.Timer` (#2). Per the vendored file, `Timer` does not exist in r170.
  - "Use a real GPU" (#26 L30) and FPS assertions (#6 L62-83) versus your software-only headless.
- **Best single ideas to carry over even from rejected files:**
  - Watch a regression test fail first (#24 L35-46).
  - Validate incoming packet sizes and ranges, and version messages (#21).
  - Serve over HTTP, because `file://` cannot load modules (#18 L69-70).
  - Read the screenshot and the console error count (#18).
  - Judge performance by draw calls and CPU time, not FPS (#12 L111-113).
  - Test context loss and restore (#2 L178-185).
  - Make the shadow camera follow the player (#26 L22).

## Files not read completely

None. All 26 listed files, plus the unlisted `prototype-fast/SKILL.md`, were read in full.

Not read, because they are not in the list and mostly not present as reviewed items: the scripts and companion files these documents reference. They are `scripts/cdp.mjs`, `browser-test.mjs`, `iterate-client.js`, `threejs-perf/templates/*.ts`, `threejs-game/reference/llms.txt` and `llms-full.txt`, `tsl-guide.md`, `.claude/scripts/page-shot.sh`, `review-receipts.sh`, `one-shot-share.sh`, `.claude/docs/workflow-modes.md` and `.claude/rules/skill-authoring.md`. Any of these would need its own review before use.
