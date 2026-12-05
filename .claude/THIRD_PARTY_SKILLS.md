# Third-party skills installed in this repo

The files under `.claude/skills/` (except `tyreroll-verify/`, which is this project's own)
were copied from public repositories on 2026-12-05. Every file was read in full by an
independent reviewer before it was installed. Each `SKILL.md` starts with a "Tyre Roll
project note" that says where the upstream advice does not fit this game and lists any
change made to the upstream text. Changed lines inside a file are marked
"[Edited for this project]".

None of these files runs code by itself: they are instructions a coding agent reads.
Nothing in them is packaged into the game or the APK.

## What was installed

| Skills | Source | Commit | Licence |
|---|---|---|---|
| `threejs-fundamentals`, `threejs-geometry`, `threejs-interaction`, `threejs-lighting`, `threejs-materials`, `threejs-performance`, `threejs-postprocessing`, `threejs-shaders`, `threejs-textures`, `threejs-loaders`, `threejs-asset-pipeline` | https://github.com/CloudAI-X/threejs-skills | 0e18186 | MIT, `licenses/threejs-skills-MIT.txt` |
| `game-feel`, `camera-systems`, `physics-tuning`, `performance-optimization`, `game-ui-ux`, `audio-design`, `procedural-gen`, `shader-programming`, `save-systems`, `prototype-fast`, `threejs-scene-setup` | https://github.com/gamedev-skills/awesome-gamedev-agent-skills | 523eb36 | Apache-2.0, `licenses/awesome-gamedev-agent-skills-Apache-2.0.txt` and `-NOTICE.txt` |
| `threejs-perf` | https://github.com/OpusGameLabs/game-creator | 53676bd | MIT according to the skill's own header and the repository README. The repository has no licence file and its `package.json` says ISC; both are permissive. |

## Changes made to upstream files

- Every `SKILL.md`: project note inserted after the header. Every reference file: one
  line at the top pointing to that note.
- `threejs-textures`, `threejs-loaders`: one "common mistake" line each, which gave the
  WebGPURenderer call for maximum anisotropy as a fix, replaced with the WebGLRenderer call.
- `threejs-fundamentals`, `threejs-scene-setup`: the CDN import map replaced by a map to
  vendored files. `threejs-scene-setup`: bundler line and the Verify steps (which told the
  agent to `npm i` Playwright and run `playwright install`) rewritten for this project.
- `threejs-perf`: pointers to an upstream `templates/` directory and to sibling skills
  removed; one per-frame allocation in an example hoisted out of the loop.
- `procedural-gen`: `references/dungeon-generation.md` not installed.

## Reviewed and deliberately not installed

| File or skill | Source | Reason |
|---|---|---|
| `game-qa` (all 8 files) | game-creator | Brings its own browser test runner and rewrites `npm test`; assumes another engine's globals; copies scripts that were not reviewed; contains promotion for a hosting platform. |
| `threejs-game/SKILL.md`, `core-patterns.md` | game-creator | Steers work towards a hosting platform, requires npm/Vite scaffolding and a fixed project layout, and tells the agent to treat a fetched web page as authoritative. |
| `.claude/docs/run-and-observe.md` | Claude-Code-Game-Studios | Tells the agent to re-run commands outside the sandbox and to run `playwright install`. |
| `.claude/docs/coding-standards.md`, `rules/prototype-code.md`, `rules/shader-code.md` | Claude-Code-Game-Studios | Written for a multi-agent studio process and other engines; nothing usable as written. |
| `rules/engine-code.md`, `gameplay-code.md`, `network-code.md`, `test-standards.md`, `ui-code.md` | Claude-Code-Game-Studios | Their path filters match nothing in this repo. The ideas worth keeping were rewritten into `CLAUDE.md` (credited there). |
| `engine-guide/threejs.md` | htdt/godogen | Half of it is Vite/TypeScript scaffolding. The "quirks" and "capture" ideas were rewritten into `CLAUDE.md` and `tyreroll-verify` (credited there). |
| `threejs-animation` | threejs-skills | Safe, but the game has no skinned or keyframed models yet. Install it when it does. |
| `input-systems`, `level-design` | awesome-gamedev-agent-skills | Safe, but about gamepads, key rebinding and hand-built platformer levels. Nothing on flick gestures. |
| `develop-web-game` | openai/skills | No longer present in that repository at the commit checked, so nothing could be copied. Its published ideas (a text state hook, stepping time from the test script, a screenshot loop) are used in `tyreroll-verify`. |

Ideas were also taken, in our own words, from the MIT-licensed Claude-Code-Game-Studios
(`licenses/Claude-Code-Game-Studios-MIT.txt`) and godogen (`licenses/godogen-MIT.txt`).

## Honest limits

- No independent, measured evidence was found that any of these files makes a game
  better. They were chosen because their content could be checked against primary
  documentation and against this game's code, not because of star counts.
- Version claims inside the files (for example "verified against three.js r186") are
  the upstream authors' claims. Check `THREE.REVISION` and the vendored source before
  relying on them.
