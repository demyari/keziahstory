> Research report written by a research agent on 2026-12-05 for the v1.16 plan. Kept as delivered.
> Each claim is marked by the report itself as read from the source or taken from a search snippet;
> nothing here was tested on a phone. Paths under `/tmp/...` were temporary and no longer exist.

REPORT: rules files and agent skills for making games, with evidence, and what to adopt for a Three.js / Android WebView physics toy

Read this first: how far to trust it
- This session's network only reached GitHub (rendered repo pages and raw files), anthropic.com and developer.android.com. Everything else was blocked: dev.to, thenewstack.io, arxiv.org, threejs.org, MDN, gafferongames.com, gamedeveloper.com, GDC Vault, YouTube, Reddit, Hacker News, the Cursor and Godot forums, skills.sh, cursor.directory, Wikipedia. Where a blocked source has its text on GitHub (MDN, Gaffer on Games, three.js llms.txt) I read it there. Otherwise I only have search snippets, and I say so.
- Star and fork counts are what the rendered GitHub page showed on 2026-12-05, read through a fetch tool that summarises the page, so treat them as rounded. The GitHub API was blocked, so I have no last-commit dates.
- The files I read are saved in /tmp/claude-0/-home-user-keziahstory/0431afc1-d795-5d27-bf4d-df6a6832795b/scratchpad/dl (temporary).
- No source was tested by me on a game. "Evidence" below means adoption, authorship, or the source's own published measurements.

A. RANKED SOURCES

| # | Source | URL | Type | Evidence of usefulness | How much I read |
|---|---|---|---|---|---|
| 1 | OpenAI "develop-web-game" skill | originally github.com/openai/skills (skills/.curated/develop-web-game) | Official vendor skill (Codex), web games | Parent repo 29.3k stars, 2.1k forks; now marked deprecated in favour of openai/plugins and the original path 404s. Its two hooks were copied by game-creator (#7). | Full SKILL.md, but from a third-party mirror pinned to a commit (lingxling/awesome-skills-cn), not the original |
| 2 | CloudAI-X/threejs-skills | github.com/CloudAI-X/threejs-skills | 13 Three.js SKILL.md files | 4.8k stars, 556 forks, MIT. Targets three r186; README says every import path and class was checked against the published package. | README and threejs-performance in full; threejs-interaction skimmed; fundamentals and geometry downloaded, not read |
| 3 | htdt/godogen | github.com/htdt/godogen | 2 skills (engine-guide incl. a three.js guide; asset-gen) | 7.5k stars, 691 forks, MIT. Changelog to 2026-11-19 documents which guidance was removed and why. | README, engine-guide SKILL.md, threejs.md, CHANGELOG in full |
| 4 | gamedev-skills/awesome-gamedev-agent-skills | github.com/gamedev-skills/awesome-gamedev-agent-skills | 79 skills, 12 engines, plus discipline skills | 13.4k stars, 1.4k forks, Apache-2.0. Publishes evals/RESULTS.md (2026-11-11); these are model-judged, self-reported. | game-feel, physics-tuning, prototype-fast, evals in full; performance-optimization, input-systems, camera-systems, game-ui-ux text read with code blocks stripped; threejs-scene-setup and game-jam partly |
| 5 | Unity official plugin, "craft-game-floors" skill | github.com/Unity-Technologies/unity-agent-plugin | Official vendor skill: look, feel, audio, menus, done gate | Vendor-authored (v0.1.9-beta); repo 700 stars, 77 forks. Unity Companion License, so paraphrase, do not copy wholesale. | SKILL.md plus game-feel, art-direction, visual-scorecard read; game-shell, game-audio, placeholder-assets first ~45 lines. Read from the copy installed in this session, not from GitHub |
| 6 | Donchitos/Claude-Code-Game-Studios | github.com/Donchitos/Claude-Code-Game-Studios | CLAUDE.md + path-scoped rules + 49 agents | 42.1k stars, 5.5k forks, MIT (one aggregator listed 23.5k, undated). | CLAUDE.md, coding-standards.md, rules for gameplay/engine/network/ui/test/prototype in full; run-and-observe.md first ~150 lines |
| 7 | PlayableIntelligence/game-creator (formerly OpusGameLabs) | github.com/PlayableIntelligence/game-creator | Claude plugin: Three.js and Phaser games, QA, multiplayer | 396 stars, 51 forks, MIT. threejs-perf publishes before/after numbers. | threejs-game and game-qa SKILL.md in full; CLAUDE.md, game-architecture, game-designer, add-multiplayer, threejs-perf and four companion files with code stripped |
| 8 | Anthropic, "Harness design for long-running application development" | anthropic.com/engineering/harness-design-long-running-apps | Vendor engineering post, 2026-03-24, includes a game-maker build | Vendor-authored; reports costs and concrete bugs found. | Via the fetch tool's summary only, so partly |
| 9 | GameDevBench (ICML 2026) | github.com/waynchi/gamedevbench | Academic benchmark, 333 Godot tasks | Peer-reviewed; repo 169 stars. | README partly; paper not read (arxiv blocked) |
| 10 | Glenn Fiedler, Gaffer on Games | github.com/gafferongames/gafferongames (content/post) | Human-written: Fix Your Timestep, Networked Physics series | Long-standing standard references, cited by other skills here. | Timestep: key sections. Lockstep, snapshot, state-sync, FP determinism: targeted extracts only |
| 11 | three.js official llms.txt | github.com/mrdoob/three.js (docs/llms.txt) | Official "instructions for LLMs" | Project-authored. | Full (short) |
| 12 | Phaser official agent skills | github.com/phaserjs/phaser/tree/master/skills | 33 official skills, checked against Phaser 4.3.0 | Engine-authored, ships in the npm package; repo 41.0k stars. | README partly; scale and input skills by keyword only |
| 13 | sickn33/antigravity-awesome-skills, game-development | github.com/sickn33/antigravity-awesome-skills | Community orchestrator + sub-skills | Parent repo 50.8k stars, 7.4k forks (not specific to the game skill). Content is shallow tables. | Orchestrator, mobile-games, multiplayer, web-games, 3d-games in full |
| 14 | Android developer docs and MDN WebGL best practices | developer.android.com; github.com/mdn/content | Official platform docs | Platform owners. | Android accessibility, games/optimize and WebView pages in full; MDN headings plus extracts |
| 15 | "Evaluating AGENTS.md" (ICLR 2026) | arxiv.org/abs/2602.11988 | Academic, critical | Peer-reviewed. | Search snippet only |

Looked at and not worth adopting:
- PatrickJS/awesome-cursorrules (41.2k stars): the "Games and Graphics" section has six entries; the Unity rule is an 829-byte note about one person's Ringcon tower-defence project.
- scoyoc5/godot-ai-agent-rules: README and AGENTS.md read; Godot-3-versus-4 syntax only, and a funnel to a paid kit. Stars not checked.
- bluebirdback/godot-cursorrules: downloaded, not read.
- anthropics/skills webapp-testing (repo 204.5k stars): read the first ~70 lines; a generic Playwright helper, not game-specific.

B. RULES WORTH ADOPTING

B1. Process and verification
- [OpenAI #1] "Build games in small steps and validate every change. Treat each iteration as: implement → act → pause → observe → adjust."
- [OpenAI #1] Expose `window.render_game_to_text`, "a concise JSON string representing the current game state", including "a clear coordinate system note" and player position/velocity, entities, timers and mode flags.
- [OpenAI #1] Expose a deterministic `window.advanceTime(ms)` that steps `update(1/60)` a fixed number of times then renders; "without it, automated tests can be flaky."
- [OpenAI #1] "You must actually open and visually inspect the latest screenshots... Treat the screenshots as the source of truth; if something is missing, it is missing in the build." Go beyond the start screen. "Fix the first new [console] error before continuing."
- [OpenAI #1] For each interaction, verify the whole chain (cause → intermediate states → outcome), and confirm the text state matches the screen.
- [OpenAI #1, game-creator #7] Keep a `progress.md` with the original prompt at the top, plus TODOs, gotchas and decisions, for hand-off between sessions.
- [CCGS #6] "A parse check is not a run." Every player-observable change is launched and observed before it closes, with a retained screenshot. "Compiling proves the code loads. Tests prove the logic. Neither proves the text fits in the box."
- [CCGS #6] Make each feature reachable from a launch argument or URL query, so a capture does not need menu clicks.
- [CCGS #6] Every bug fix gets a regression test, "and you must watch it fail before you trust it."
- [CCGS #6] Do not automate visual fidelity, "feel", platform-specific rendering or full play sessions; those are for people and the target device.
- [godogen #3] Give the game a capture mode (query flag) that stops `setAnimationLoop` and exposes a hook advancing one fixed 1/30 s step.
- [godogen #3] Gate screenshots on a ready flag the game sets.
- [godogen #3] `canvas.toDataURL()` is blank unless it runs right after `render()` or the renderer has `preserveDrawingBuffer: true`.
- [godogen #3] Read the WebGL RENDERER string and warn on swiftshader/llvmpipe.
- [game-creator #7] Gameplay invariants as tests: scoring works, a fail state triggers, restart works "3x in a row" with identical behaviour, text-state returns valid JSON. "Never write a passing test for a no-input win."
- [game-creator #7] Use a seeded PRNG in tests; CCGS adds that gameplay randomness should go through a seeded `rng()`, "never `Math.random`".
- [awesome-gamedev #4, prototype-fast] Write a one-question brief first, with KEEP IF / KILL IF signals and a timebox. "Greybox everything but the verb." Show a debug HUD of the values being judged. "One uncoached player reveals more in two minutes than an hour of self-play."
- [awesome-gamedev #4, physics-tuning] Two headless checks: a tunnel test (fastest body against thinnest wall), and a rate probe (same simulated time at 30 and 144 fps must give the same position). "Feel is their call; the numbers above are yours."
- [Unity #5] "The first capture is a draft, never the deliverable." Finish with scored frames across six axes; all at 3 or better out of 5. Discard a warm-up frame first.
- [Anthropic #8] Agents "reliably skew positive when grading their own work"; a separate, sceptical evaluator that uses the running app is more tractable than self-criticism.

B2. Architecture and code
- [awesome-gamedev #4, threejs-scene-setup] "Keep game state in plain objects and copy it onto meshes each frame. Meshes then stay a view, and state can be saved and tested without a GPU."
- [Fiedler #10] Fixed timestep with an accumulator; render by interpolating previous and current state with alpha = accumulator / dt; clamp steps per frame to avoid the "spiral of death".
- [game-creator #7] Cap delta (`Math.min(delta, 0.1)`), and put every tuning value in one constants file.
- [CCGS #6] One-shot prototypes keep every tuning value with value, min, max and step, read live.
- [game-creator #7] Restart-safe: one `reset()` restores a clean slate; remove listeners and timers and dispose GPU resources.
- [CCGS #6] "ZERO allocations in hot paths"; engine code never depends on gameplay code; UI "must NEVER own or directly modify game state".
- [sickn33 #13, awesome-gamedev #4] Game logic reads named actions or analog axes, never raw keys or touches.
- [godogen #3, three.js #11] Three ships monthly and deprecates as it goes: follow console deprecation warnings and read the installed source, not memory. For a no-build project the official pattern is an import map with a pinned version and `three/addons/`.
- [three.js #11] Stay on WebGLRenderer unless you need TSL or compute.

B3. Game feel
- [Unity #5] "Every player-visible state change gets a visible + audible answer within 100 ms."
- [Unity #5] "Numbers animate, never snap"; "nothing is statuary" (idle bob); milestones are a moment, with input kept live throughout.
- [Unity #5] "Zero audio reads as broken, not minimal." Synthesise placeholders (pitch-enveloped blip, three-note sting, noise bed), vary pitch ±8%, and put a 5 ms fade on every clip.
- [awesome-gamedev #4, game-feel] Juice "never changes the simulation": shake moves the camera, never bodies.
- [awesome-gamedev #4] Use decaying trauma with shake = trauma², driven by noise or summed sines, not per-frame random.
- [awesome-gamedev #4] Three tiers of feedback (small, medium, large); 2–3 channels per event; freezes under about 0.15 s; every effect snaps back to rest.
- [awesome-gamedev #4] Ship shake-strength and reduce-flash options; at most three flashes per second.
- [awesome-gamedev #4, camera-systems] Smooth with `1 - exp(-rate * dt)`, never a fixed `lerp(a, b, 0.1)` per frame. Follow after the target moves. Reset smoothing on teleport. Add shake last.
- [game-creator #7] Design changes are additive: never alter physics, scoring or input during a polish pass. Order is input → movement → fail condition → scoring → restart, then polish.

B4. Performance
- [threejs-skills #2] "Optimize what the numbers name, not what a hunch suspects." Read `renderer.info` after `render()`.
- [threejs-skills #2] `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))`; cost scales with the ratio squared.
- [threejs-skills #2] Merge static geometry, instance repeats, use BatchedMesh for mixed geometry.
- [threejs-skills #2] After editing vertices on the CPU, call `computeBoundingSphere()`; a stale sphere hides the mesh. Do not disable frustum culling scene-wide. (Directly relevant to procedural geometry.)
- [threejs-skills #2] `matrixAutoUpdate = false` for static scenery; freeze shadow maps for static scenes.
- [threejs-skills #2] `await renderer.compileAsync(scene, camera)` during loading to avoid first-use stalls.
- [threejs-skills #2] `material.dispose()` never frees textures; `Object3D.dispose()` does not visit children.
- [threejs-skills #2] Clock is deprecated in r183; use Timer. PCFSoftShadowMap is deprecated in r182.
- [game-creator #7] Shadows and post-processing off on the first pass; `powerPreference: 'high-performance'`; few unique materials.
- [game-creator #7] Its measured instancing result: about 19,365 draw calls down to 2, render CPU p95 28.5 ms down to 0.5 ms (three r183, headless, their own benchmark).
- [awesome-gamedev #4] Budget 16.67 ms at 60 fps. Uncap before measuring, read milliseconds not fps, split CPU from GPU, fix the single biggest cost, re-measure three runs.
- [awesome-gamedev #4] Thermal throttling: ask for a 15-minute session on the device and compare start and end.
- [Android #14] Frame rate may deteriorate "within the first 45-50 minutes"; aim to keep UI update time to 2–3 ms; do not reduce UI resolution.
- [MDN #14] The only acceptable WebGL errors are OUT_OF_MEMORY and CONTEXT_LOST_WEBGL; handle `webglcontextlost`.
- [MDN #14] Avoid `getError`, `getParameter` and CPU `readPixels` in production (they stall); consider a smaller back buffer.
- [MDN #14] `mediump` often corrupts rendering on mobile while looking fine on desktop.

B5. UI/UX and touch
- [Android #14] Touch targets "at least 48dpx48dp. Larger is even better." Text contrast 4.5:1 (3:1 for large text).
- [threejs-skills #2] Pointer events cover mouse, touch and pen in one listener set.
- [game-creator #7] Track fingers by `touch.identifier`, not array index.
- [game-creator #7] DOM-based joystick, about 120 px, circular clamp, 0.4–0.6 opacity.
- [game-creator #7] HTML overlays respect safe-area insets; the 3D canvas may bleed full-screen.
- [Phaser #12] Anything needing a user gesture (fullscreen, audio unlock) must be triggered on pointer up; on touch only the end of a touch counts. Add a drag threshold so a tap is not a drag.
- [sickn33 #13] Create or resume the AudioContext on first tap; pause on `visibilitychange`.
- [Unity #5] Minimum shell: Title, Playing, Paused, Ended in one state machine; restart gives a clean run; 0.3 s fades, because hard cuts "read as broken".
- [awesome-gamedev #4, game-ui-ux] Anchor rather than hard-code positions; model screens as a stack; drive the HUD from events and set the initial value once; never use colour as the only signal.

B6. Networking
- [Fiedler #10] Three ways to network a physics simulation: deterministic lockstep (inputs only, needs exact determinism), snapshot interpolation (buffer snapshots and interpolate; Hermite removes artefacts at low send rates), state synchronisation (both sides simulate; send position and velocity; approximate and lossy).
- [Fiedler #10] Cross-machine floating-point determinism is hard; he calls it "incredibly naive" to expect identical results across compilers or architectures.
- [Fiedler #10] Packets arrive jittered, so hold them in a jitter buffer; send redundant inputs; do not smooth at the simulation level.
- [game-creator #7] "Single-player must work offline"; the network manager catches all connection errors.
- [game-creator #7] All socket calls behind one client wrapper; a PROTOCOL_VERSION constant; default tick rate 20 Hz.
- [game-creator #7] Verify with a two-tab smoke test, a kill-and-restart reconnect test, and pruning of stale players.
- [game-creator #7] Watch for the "welcome race", where the join message arrives before the listener is registered.
- [CCGS #6, sickn33 #13] Version all messages; validate packet sizes and field ranges; "design for 100-200ms"; test loss, reordering and reconnect as well as latency.

B7. Assets and art direction
- [Unity #5] Write a three-line art bible before the first material: style statement, 5–6 named palette colours plus one accent, and a light story.
- [Unity #5] One palette source that every colour reads from; default grey, default sky and default font never appear in a capture.
- [Unity #5] "Style is a system, not a shader on the hero."
- [Unity #5] Primitive characters: silhouette first, exaggerate identifying features about 30%, taper and tilt, two tones minimum.
- [Unity #5] "Primitive but proud": a placeholder that follows the art bible is style; one that ignores it is missing content.
- [godogen #3] Set `colorSpace = SRGBColorSpace` on colour textures you create. Lights are physical (inverse-square). A directional light's shadow camera spans ±5 units by default.
- [OpenAI #1] Avoid overly dark scenes; minimal on-screen text.

C. APPLICABILITY TO A THREE.JS / WEBVIEW MOBILE GAME

Directly applicable:
- All of OpenAI #1.
- threejs-skills #2 (WebGL paths).
- godogen's threejs.md capture and quirks sections.
- three.js llms.txt, including the import-map pattern, which matches plain ES modules.
- Fiedler on timestep and networking.
- The Android and MDN items.
- awesome-gamedev's game-feel, camera, prototype-fast and performance method.
- game-creator's performance rules, QA invariants and offline-first networking rules.

Applicable after translation: Unity #5 (the principles are engine-neutral, the mechanics are Unity); awesome-gamedev physics-tuning (the tests are Godot scripts, the idea ports to a Node or headless test of a custom simulation); CCGS evidence gates.

Engine-specific, skip: Phaser skills, the Godot rule sets, Unity mixer and Cinemachine detail, CCGS's 49-agent studio structure.

Mismatches to know about:
- Most skills assume Vite and npm; this project uses plain ES modules.
- game-creator's `advanceTime` waits in real time and is not deterministic; OpenAI's version steps the simulation and suits a custom physics engine better.
- game-creator says "no title screen by default" (for its hosting platform); Unity says a game that boots straight into gameplay "reads as a demo".
- game-creator's "viral spectacle" rules target social video clips, not a physics toy.
- "Server is authoritative, never trust the client" (CCGS, sickn33) is aimed at competitive games; for a two-player hobby game Fiedler's trade-offs are the relevant ones.
- Headless Chrome falls back to software rendering, so its frame rates say nothing about a phone (game-creator, godogen and CCGS all note this). Performance has to be measured on the device.

D. CRITICAL EVIDENCE, AND WHAT I COULD NOT FIND OR VERIFY

Critical evidence:
- godogen's README says its earlier step-by-step pipeline (planner, architect, per-task sub-agents, external screenshot grading, an 828-line reference) was removed because "each of those became something the agent does better on its own"; what remains is "engine traps, capture recipes and asset tools". The changelog entry for 2026-04-26 says the external verification pass "added no signal".
- Anthropic #8: a solo run of a retro game maker took 20 minutes and $9, and entities did not respond to input; the full harness took 6 hours and $200 and play mode worked. The author later removed parts as models improved: each component "encodes an assumption about what the model can't do on its own".
- GameDevBench README: best result 63.7% in the paper; success falls from 51.4% on gameplay tasks to a lower figure on graphics tasks (the sentence was cut off in my copy); visual feedback raised one model from 41.1% to 52.0%.
- "Evaluating AGENTS.md" (snippet only): context files gave no improvement in task success and raised cost by over 20%; the authors recommend that human-written context files describe only minimal requirements.
- awesome-gamedev's own A/B: one skill tied, and one lost all three tasks before a rewrite; single runs, model-judged.
- Taken together, this argues for a short rules file centred on verification hooks and known traps, not a long architecture mandate. That is my reading, not a tested result.

Could not find or verify:
- No independent, measured evidence that any of these skills improves game quality. Stars and self-reported evals only.
- No skill specifically for Android WebView games, for custom (non-library) physics in JavaScript, or for peer-to-peer two-player play. game-creator's multiplayer is PartyKit on Cloudflare only.
- "Juice it or lose it" (Jonasson and Purho, GDC Europe 2012), "The art of screenshake" (Nijman) and Swink's Game Feel: search snippets only. I could not get the technique lists, so I have not quoted them. The "100 ms" rule above is Unity's, not Swink's; I could not verify a Swink figure.
- Derek Yu's "Finishing a Game", Gabriel Gambetta's client-server articles, the Apple and Xbox touch guidelines (44 pt, 15 mm), thumb-zone research: snippets only.
- User write-ups (the Godot-suits-agents post, the 3D city Playwright article, the Godot forum failed-metroidvania post-mortem): hosts blocked; I saw only search summaries.
- The original OpenAI skill path, the game-creator project site, Unity's skill files on GitHub (the repo page shows only skills/using-unity), and the GameDevBench paper: not reached.
- CCGS star count is inconsistent between sources (42.1k on the page I fetched, 23.5k on an aggregator).
- Dates of last commit for every repo.

To read the blocked sources, these hosts would need to be allowed in the session's network settings: dev.to, thenewstack.io, arxiv.org, gdcvault.com, gamedeveloper.com, forum.godotengine.org, gabrielgambetta.com.
