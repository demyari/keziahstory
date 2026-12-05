# Tyre Roll v1.16: research and plan

Written 5 December 2026, against v1.15 (commit `4a3ac32`). Nothing in the game has been changed yet. This is the
plan to agree before any of it is built.

## 1. The short version

1. **Watching the other player is laggy for reasons I can point to in the code**, not just "the internet". The
   watcher's phone stamps each position update with the time it *arrived* (so every network hiccup becomes a
   stutter), draws straight lines between 8 to 12 updates a second, and the wheel's spin is sampled too slowly to
   look right above about 45 km/h. The direct phone-to-phone link also gives up silently if one set-up message is
   lost, and then everything goes through free public message brokers overseas. All of this is fixable.
2. **Sounds go missing for a specific reason too.** Every one-shot sound is thrown away unless the audio engine is
   in its "running" state, and the only thing that ever restarts it is a finger touching the screen. A run is 20 to
   60 seconds with no touches; the watching player never touches at all. On top of that, most of the sound sits
   below what a phone speaker can reproduce.
3. **The real Awhitu Peninsula is available as open data**: 1 m LiDAR elevation, CC BY 4.0, no account needed. I
   read it from this session and drew the peninsula from it (picture in section 6). The game's hill is currently
   made-up noise. A real 4 km square costs about 0.35 to 1.1 MB.
4. **The models are honest primitives.** A sheep is a 20-sided blob with a head; a cow is five boxes; the tractor,
   van, caravan and couch are boxes. This is the single biggest visual gap up close.
5. **The 3D library is 17 releases behind** (r170, October 2024; current is r187). The newer releases bring much
   cheaper shadow filtering, built-in cascaded sun shadows and a cloud sky. Upgrading comes first because most of
   the graphics work builds on it.
6. **There is no onboarding, no settings screen, no haptics, and the garage shows about 20 buttons at once.**

My recommended order is in section 7: fix what is broken (two-player and sound) first, then feel and UI, then
graphics, then models, then the real terrain. Each step ends in an APK you can try on the phone.

## 2. How this was researched, and how far to trust it

- **My own audit of the code**: I read the networking, audio, rendering loop, physics stepping and the Android
  wrapper, took screenshots of every screen, and close-ups of 22 models. Findings marked **[code]** are things I
  read in the source; they are not guesses, but none were reproduced on a real phone.
- **Six research threads** ran in parallel on: agent skills and rules for making games; netcode; graphics;
  assets and real terrain; audio and game feel; mobile UI/UX and Android. Four reports are in this document. *(The
  netcode and UI/UX threads were still running when this draft was written; those two sections rest on my code
  audit, on the Gaffer On Games articles read by the first thread, and on my own knowledge. See section 9.)*
- **A real limit**: this session's network only reaches GitHub, npm, anthropic.com, developer.android.com and the
  LINZ data buckets. MDN, threejs.org, Arm and Qualcomm's guides, GDC Vault, kenney.nl and most others were
  blocked. Where the same text exists on GitHub (MDN's source, Chromium's source, three.js itself, Gaffer On Games)
  it was read there. Everything else is marked **[snippet]**, meaning seen only in a search result and not
  confirmed.
- **I have never seen this game run on a real phone.** Every frame-rate statement below needs your phone to
  confirm it. Step 0 of the plan builds an on-screen diagnostics panel so that your phone can tell us.
- **Things I checked myself after the reports came in**: three.js 0.187.0 is the current release on npm
  (published 30 October 2026). The LINZ elevation mosaic for map sheet BB31 opens from here without an account
  (24,000 x 36,000 samples at 1 m, heights from sea level to 290 m on the peninsula).

## 3. Rules to build by

The first research thread read the most-used public rule sets for building games with a coding agent. Its honest
conclusion: **nobody has independent, measured evidence that any of these files makes games better** (stars and
self-reported tests only), and two studies point the other way for long rule files. One project (godogen, 7.5k
stars) deleted its long step-by-step pipeline because the agent did better without it and kept only "engine traps,
capture recipes and asset tools". A peer-reviewed study of AGENTS.md files reports no gain in success and 20% more
cost [snippet]. So the rule set I propose is short and is mostly about *checking the work*, which is where this
project has been weakest (I cannot see or feel the game on a phone).

Sources: OpenAI's "develop-web-game" skill (official; read from a mirror), CloudAI-X/threejs-skills (4.8k stars),
gamedev-skills/awesome-gamedev-agent-skills (13.4k stars, publishes its own evals), Unity's official
"craft-game-floors" skill, Donchitos/Claude-Code-Game-Studios (42k stars), PlayableIntelligence/game-creator,
Glenn Fiedler's Gaffer On Games, Android's developer docs, three.js's own `llms.txt`.

**Checking the work**
1. A change the player can see is not done until it has been run and looked at; tests alone do not count. Keep
   the screenshot. *(Claude-Code-Game-Studios: "Compiling proves the code loads. Tests prove the logic. Neither
   proves the text fits in the box.")*
2. Every screen and feature is reachable from a URL parameter, so a check does not depend on clicking through menus.
3. The game exposes its state as text and can be stepped forward deterministically, so tests are not flaky.
   *(OpenAI.)* The game has `fastForward` already; the text state is new.
4. Every bug fix gets a test that is seen to fail first.
5. Do not judge feel, phone performance or looks-on-device from automated runs: software rendering in a headless
   browser says nothing about a phone. Those are measured on the phone or judged by you.
6. A separate, sceptical reviewer checks finished work; an agent grading its own work skews positive. *(Anthropic.)*

**Code**
7. Game state lives in plain objects; meshes are only a view of it.
8. Fixed physics step with an accumulator, rendering interpolated between steps. *(Fiedler.)* The tyre already
   does this at 1 ms; props and the frame-level work do not yet (this matters for multiplayer, section 5.1).
9. Anything random that affects gameplay goes through a seeded generator, never `Math.random`.
10. Smooth with `1 - exp(-rate * dt)`, never a fixed fraction per frame; reset smoothing on a teleport.
11. Follow three.js's own deprecation warnings and read the installed source rather than memory; it changes monthly.

**Feel**
12. Every state change the player can see gets a visible and audible answer within 100 ms. *(Unity.)*
13. Effects never change the simulation: shake moves the camera, never the tyre. Polish passes never touch
    physics, scoring or input.
14. Numbers count up, they do not snap. Silence reads as broken, not as minimal.
15. Shake, flashes and vibration each have a setting; no more than three flashes a second.

**Performance**
16. Optimise what the numbers name. Read frame time in milliseconds, split CPU from GPU, fix the biggest cost,
    measure again.
17. Check for heat: compare the start and the end of a 15-minute session on the phone.

**UI**
18. Touch targets at least 48 x 48 dp; text contrast at least 4.5:1. *(Android.)*
19. The UI never owns game state; screens are a stack; HTML overlays respect the safe-area insets.

**Networking**
20. Single-player always works offline. Every message is versioned and its fields range-checked.
21. Test loss, reordering and reconnection, not only delay. Two tabs is the smoke test.

**Art**
22. Write a three-line art bible before changing any material: a style statement, five or six named colours and
    an accent, and a light story. Every colour reads from one palette. *(Unity: "Style is a system, not a shader
    on the hero.")*

If you agree, step 0 puts these in a `CLAUDE.md` in the repository so that every later session works to them.

## 4. Where the game is today

### 4.1 Two-player [code]

| # | What the code does | What you see |
|---|---|---|
| N1 | The watcher stamps each update with its own arrival time (`ghostPush`, `main.js`). There is no send time in the message and no clock comparison. | Any variation in delivery becomes a speed-up or a pause of the tyre. |
| N2 | 8 to 12 position updates a second, joined by straight lines, drawn 150 to 600 ms behind. | Bounces have their tops cut off; the path is a string of straight pieces. |
| N3 | Rotation is blended between those same samples. A car tyre turns more than half a revolution between samples above about 45 km/h (30 km/h on the relay). | The wheel appears to spin slowly, stop or run backwards. |
| N4 | The watcher's camera follows a velocity worked out from frame-to-frame differences of that drawn position. | The camera jitters with the tyre. |
| N5 | One data channel, ordered and reliable. | One lost packet holds up everything behind it, then it all arrives at once. |
| N6 | The WebRTC set-up messages (offer, answer, candidates) are sent once, unacknowledged, through one broker. There is no retry and no second attempt. | The direct link can fail to form even where it would work, and the game then stays "relayed" for the whole session. |
| N7 | No relay of its own: when the direct link fails, all traffic goes through free public test brokers (HiveMQ, EMQX, Mosquitto), as encrypted JSON. | Measured from GitHub's data centre in the last build: about 130 to 150 ms each way, and one of the three brokers was unreachable. From two phones in New Zealand I have no measurement; I expect worse, since the traffic leaves the country and comes back. |
| N8 | Updates are sent from the render loop, so a slow frame on the sender spaces them unevenly. | More stutter when the sender's phone is working hard. |
| N9 | The watcher's world reacts through a stand-in body that follows the drawn tyre (turn mode only; nothing in side-by-side mode). The real hits happen only on the sender. | Fences, drums and animals do different things on the two phones, or nothing. |
| N10 | While watching, the only sound driven is the rolling loop on a fixed "pasture" surface. No bounce thuds, no wind, no award sounds. | The watcher hears almost nothing. |

### 4.2 Sound [code, plus the audio research]

| # | Finding |
|---|---|
| A1 | One-shots are dropped unless the audio context is `running`; `resume()` is called only on `pointerdown`. Nothing listens for the context changing state, for the app returning to the foreground, or for network events. The `resume()` promise is never caught. |
| A2 | In the APK the usual "browser blocks sound until you tap" rule is already switched off (`mediaPlaybackRequiresUserGesture = false`), so the tap-to-unlock theory is probably not the cause there. Which Android events (a call, another app's sound, a notification, the app being backgrounded) knock the context out of `running` is not documented anywhere I could find. A1 is the best-supported explanation, not a proven one. |
| A3 | Much of the sound is below 200 Hz (rumble at 60 to 400 Hz, tread at 40 to 140 Hz, thud falling to 38 Hz, explosion falling to 24 Hz). Phone speakers reproduce little of that, and the inaudible bass still drives the master compressor, which then turns down what you *can* hear. |
| A4 | Every audio method swallows all errors. A non-finite number from the physics makes a sound vanish with no trace. |
| A5 | Repeats of the same sound inside a short window are discarded (0.4 s for a sheep), so five sheep hit together make one sound. |
| A6 | The fence-wire twang computes a 1.4 second sound sample by sample on the main thread at the moment of impact; the crack and glass sounds build 15 to 30 audio nodes each. That is a frame hitch exactly when you hit something. |
| A7 | No positional sound (everything is equally loud wherever it is), no ambience, no music, no vibration. |

### 4.3 Graphics, models and world [screenshots and code]

- **Models.** Sheep: a 20-sided blob. Cow: boxes. Vintage tractor, ice-cream van, caravan, container, couch, garden
  shed: one to five boxes each, flat colours, no bevels, no textures. Trees were remodelled in 1.15 and are the
  best-looking things in the world; the pōhutukawa flowers are blocky.
- **Lighting.** One sun, one sky light, one shadow map covering 14 to 46 m around the tyre, flat blobs under trees
  beyond that. Objects away from the tyre have no shadow and no shading in their creases, so they look pasted on.
- **Load.** 145 to 203 draw calls and 405,000 to 490,000 triangles in view. Arm's published demo figure for older
  phones is about 210,000 triangles at 30 fps. The game is already over that, so graphics work has to *buy* room
  (levels of detail, culling) before it spends any.
- **Ground.** Two small generated textures blended by code. No real texture detail up close.
- **Terrain.** Noise functions shaped to look like a hill farm; not the real place. 2 m grid, 2 km square.
- **Sea and sky.** A flat scrolling sea; a painted sky with no moving cloud, no sun glare.

### 4.4 UI and UX [screenshots]

- Title: three buttons. No settings, no credits, no "how to play".
- Garage: five tabs, eight tyre classes, models and sizes all visible at once in half the screen; the list is cut
  off and scrolls inside the panel.
- Launch spots: fifteen text buttons with difficulty dots. No picture, no best score, no hint of what is there.
- Aim screen: three text hints, two sliders, a tilt pad and five throw styles on the first ever throw.
- Result: good breakdown, but below the fold; the number does not count up.
- Two-player: sharing an address by hand; no invite link; connection quality shown only as "direct" or "relayed".
- No tutorial, no progression beyond credits, no haptics, no accessibility options.

## 5. The plan, area by area

Sizes: **S** = about one working session, **M** = a few, **L** = many, with real risk of surprises.

### 5.1 Two-player

**A. Make the watched tyre smooth (S to M). Fixes N1 to N5, N8.**
- Stamp every update with the sender's simulation time; estimate the clock difference between the phones over the
  link; keep an adaptive buffer (roughly two send intervals plus measured jitter) instead of the fixed 150 to 600 ms.
- Send velocity and spin rate with each update; draw with a curve through position *and* velocity (Hermite), and
  turn the wheel locally from the spin rate so it never aliases. Fiedler's articles name Hermite interpolation as
  the cure for low send rates.
- Two channels: an unordered, no-retransmit one for positions and a reliable one for events. Binary packing
  (about 40 bytes instead of about 150 of JSON). Send on a fixed timer at 20 to 30 a second on a direct link.
- Give the camera the sent velocity, not a derived one.

**B. Make the direct link actually form (S). Fixes N6.**
- Acknowledge and retry the set-up messages; try again when it fails or drops; show the reason on screen.

**C. Send what happened, not just where the tyre is (M). Fixes N9, N10.**
- A reliable, time-stamped event stream: each bounce (strength and surface), each thing hit (which one, how hard,
  which way it went), awards, boosts, fire. The watcher plays these on its own delayed timeline: same sounds,
  same sparks, same score pop-ups, and the *same* fence breaks and drums explode, because the sender's result is
  applied instead of guessed.

**D. Replay-quality watching (L, optional).**
- Both phones run the same physics code on the same hill and the same deal of objects. The watcher could run the
  throw itself from the throw's settings and be nudged towards the sender's updates. That gives 60 frames a second
  with full physics and sound on a poor link. The catch: results must match closely across different phones, and
  JavaScript maths functions are not guaranteed identical between devices (Fiedler calls expecting that "incredibly
  naive"), so it needs corrections and a fixed step for everything, not just the tyre. I would only do this if A to
  C are not good enough.

**E. A proper relay (S to M, needs a decision from you).**
- When phones cannot connect directly (common on mobile data), replace the public test brokers with either a TURN
  relay or a small relay of our own near New Zealand. Both need an account with a provider, which I cannot create.
  A to C help the relayed case a lot even without this. *(Current providers, limits and prices: netcode thread,
  pending.)*

**How it will be checked**: a two-tab test that injects delay, jitter, loss and reordering and measures how far the
drawn tyre is from the true one, before and after; a recording of what the watcher sees and hears.

### 5.2 Sound

| Step | What | Size |
|---|---|---|
| 1 | One `ensureRunning()` called on state change, on returning to the app, on network events and on every kind of touch; a once-a-second watchdog; always catch the promise. Count and log dropped sounds instead of hiding them. Fixes A1, A4. | S |
| 2 | A test-sound button and a small audio line in the diagnostics panel (state, sample rate, latency, sounds dropped), so that if it still fails on your phone we can see why. Volume keys set to control media volume. | S |
| 3 | Rebalance for a phone speaker: cut the master below about 120 to 150 Hz before the compressor, and move each sound's character into 200 Hz to 6 kHz. Fixes A3. | S to M |
| 4 | Render every one-shot once at load into a buffer (about 9 MB of memory, nothing added to the download); a voice manager with two or three voices per sound, priorities and stealing. Fixes A5, A6. | M |
| 5 | Position: sounds placed in the world, quieter with distance, panned left and right (the cheap panner, not the expensive head-model one). | S |
| 6 | Recorded samples only where synthesis sounds fake: animal voices, an explosion layer, a cheer, a countryside background (birds, wind, distant surf). CC0 sources. About 1.6 to 2.5 MB. | M |
| 7 | Music: three or four short layers that build with speed and combo, plus stings for big moments; background and music dip under explosions. Off by default until you have heard it. | M |
| 8 | Vibration through a small native bridge (the web vibration call needs a permission the app does not hold and only gives a crude buzz). Thud on landing scaled by impact, tick on wire, click on wood, heavy click on a drum. Setting to turn it off. | S to M |

### 5.3 Game feel

In priority order; values are starting points to tune, from the audio and game-feel thread. Each has a setting.

1. **Camera shake from "trauma"**: each event adds to a 0-to-1 trauma value that decays; shake is trauma squared,
   driven by smooth noise, applied to the camera only. (Eiserloh's GDC model, read via an implementation of it.)
2. **Hit-stop**: 40 to 60 ms on fast fence smashes, 80 to 120 ms on drums and sheds, slowing to 5% rather than
   freezing, at most every half second; sound and sparks keep running.
3. **Sense of speed**: field of view widens with speed (about 55 to 68 degrees), camera eases back, speed lines
   above about 70% of top speed.
4. **Combos**: a 2 to 2.5 second window with a visible timer ring, a multiplier, and sounds stepping up a semitone
   per hit; score pop-ups punch in and the total counts up.
5. **Things stay wrecked**: debris, scorch marks, flattened fences and scattered hay last for the whole run.
6. **Slow motion** on very big air or a big explosion: 0.3 to 0.5 speed for up to a second, sound pitched down.
7. **Camera anticipation**: pull in while aiming, a kick on release, a dip on landing, looking ahead along the path.
8. **Near misses**: passing within about a tyre's width of an animal, drum or shed at speed pays a small bonus.
9. **Squash and stretch** on impacts (the tyre already deforms; this exaggerates it briefly).
10. **Best-moment replay** on the result screen: three or four seconds around the top-scoring moment at 0.4 speed
    from a side camera (a 30-a-second record of positions is about 70 kB a run).

### 5.4 Graphics

In the order the graphics thread ranks them: best gain for the frame time spent first.

| # | What | Why | Size / risk |
|---|---|---|---|
| G1 | Upgrade three.js r170 to r187. | Shadow filtering drops from 17 hand-unpacked samples a pixel to 5 native ones; built-in two-cascade sun shadows; cloud sky. | M. Seventeen releases of changes; my custom shader patches (ground, trees, shade, fence wire) must be re-checked one by one. |
| G2 | Height fog tinted by the sun, matched to the horizon. | Depth and distance for a few arithmetic operations; hides far detail changes. | S |
| G3 | Shading baked into the models' vertex colours (dark in creases and under canopies), and one baked ground map holding tree shadow and sky occlusion for the whole hill. | Grounds every object everywhere at no running cost. | M |
| G4 | Render the sky once into a cube (again only when the sun moves) and use it as the background, as the ambient light and as reflections for the tyre and the sea. | Lighting that matches the sky. | S to M |
| G5 | Levels of detail for trees and props, culling per map cell, a smaller set of shadow casters. | Buys the room for G6 to G9. Must come before them. | M |
| G6 | Two-cascade sun shadows across a few hundred metres, with a far layer redrawn only now and then. | Real shadows on everything in view instead of a patch round the tyre. | M. The cost is redrawing the scene per cascade, which is why G5 comes first. |
| G7 | Textured ground: three or four real materials (grass, dirt, sand, rock) blended by slope and wear, with the current colours as the large-scale tint. | The ground is most of the screen. | M. Texture sampling on a full-screen surface is the cost to watch. |
| G8 | A sea that reflects the sky cube, with moving ripples, sun glint and foam along the shore. | Cheap; the stock three.js water re-draws the whole scene and is too dear. | S to M |
| G9 | Grass: curved blades in clumps, bending in wind, roots matching the ground colour so the far field merges. | Ideas from the Ghost of Tsushima grass talk [snippet], kept as solid blades (see-through leaf cards are costly on phones). | M |
| G10 | Colour grading and vignette done inside the existing tone-mapping step. | No extra screen pass. | S |
| G11 | High-detail setting only: bloom on fire, sun and explosions. | A merged single pass. | S |
| Not now | WebGPU. three.js's own manual calls its WebGPU renderer experimental; a maintainer measured 19 against 57 fps on a Pixel 8a in an open issue. Also not now: screen-space occlusion, depth of field, motion blur, real reflections. | | |

### 5.5 Models

Three routes, used together, on one palette (rule 22):

1. **Rebuild the hard-surface things in code, properly** (best return): bevelled edges, rounded forms, baked
   crease shading, colour gradients, and six to ten small tiling textures (corrugated iron, timber, bark, wool,
   rock). Fences, gates, sheds, troughs, drums, tanks, containers, caravans. About 1 to 3 MB. **M to L** (110 kinds).
2. **Free rigged models for animals and vehicles**: Quaternius animal packs and Kenney's car kit, both CC0
   [snippet; the licence pages themselves were blocked, to be re-checked before anything ships]. Animals that walk,
   graze and run instead of sliding. Honest gaps: a sheep is not confirmed in any CC0 pack, nor is a tractor. If
   there is no sheep I build one. **M**.
3. **Scripted plants for the New Zealand species**: no free cabbage tree, toetoe, mānuka or gorse models exist
   that I could find. These are rule-based shapes and can be generated well. Shelter-belt pines and macrocarpa
   from the MIT-licensed `ez-tree` generator at build time. **M**.

Asset loading adds about 30 KB of code (GLB with Meshopt compression). Flocks of animated animals need a baked
animation texture so that 120 sheep are still one draw call. No phone benchmark exists for this; it will be
measured on yours.

Expect agent-written modelling to be good for hard-surface props and plants and only fair for animals and
vehicles, which is why those come from artists' free packs.

### 5.6 World

![The real Awhitu Peninsula, drawn from the LINZ 1 m elevation data](research/awhitu-real-elevation.jpg)

*The peninsula from the national 1 m elevation mosaic (sheet BB31), read from this session at 16 m and shaded.
Elevation: sourced from LINZ, CC BY 4.0; modified.*

**W1. Real terrain (L, the biggest single change in this plan).**
- Data: LINZ 1 m LiDAR, two surveys (2016-17 and 2024), each with ground heights *and* surface heights. The
  difference between the two is the real height of trees and buildings, so real shelter belts and sheds can be
  placed where they stand.
- The real peninsula has many 2 km squares with 220 to 280 m of fall to the water. The game's made-up hill has 190 m.
- Cost: 0.35 MB for a 4 km square at 4 m, about 1 MB at 2 m.
- What it breaks: every launch spot, every stage, all 89 ramps and all hoops are sited on the made-up hill. They
  would all be re-sited (the planners exist), the physics tests re-baselined, and stage names could become real ones.
- Attribution on a credits screen is a licence condition; the exact wording needs checking on LINZ's own page
  (blocked from here).
- I would not use aerial photos as the ground texture (blurry at ground level, shadows and vehicles baked in);
  only shrunk, as a large-scale colour tint and to find tracks and gorse.

**W2. Either way (M):** terracettes (sheep tracks) as contour stripes on steep faces; pugged mud at gateways and
troughs; slip scars; stock camps under trees; plants placed by rule (gorse on steep neglected slopes, mānuka and
tree ferns in gullies, flax and toetoe by water, pōhutukawa on the coastal cliffs); wind-shaped shelter belts.

**W3. Life (S to M):** cloud shadows drifting over the hill, wind moving the grass and flax together, birds in
flocks, a surf line on the black sand.

### 5.7 UI and UX

*(Based on my audit and the sourced rules above; the dedicated research thread is pending.)*

1. **First run teaches by doing**: first launch goes straight to one tyre on the easiest hill with one prompt
   ("drag to aim, flick to throw"). Loft, spin, tilt and throw styles appear after a few runs.
2. **Garage in two levels**: pick a tyre from big picture cards; "Tune" opens rim, pressure and weights.
3. **Launch spots as cards**: a picture of each, your best score, medals at three thresholds, what is special there.
4. **Settings**: graphics level, sound, music and vibration, shake and motion, left-handed layout, sensitivity.
5. **Result screen**: score counts up, the three best moments first, full breakdown one tap away, replay of the
   best moment, share a picture.
6. **Two-player**: a short room code and an invite link through the phone's share sheet, a signal-quality meter,
   automatic reconnection, one-tap rematch, quick emotes as well as typed chat.
7. **Progress**: personal bests and medals per stage, a daily challenge with the same deal of objects for everyone,
   a ghost of your own best run to roll against.
8. **Housekeeping**: 48 dp targets and safe-area insets everywhere, a credits screen (needed for the data and
   asset licences), and an in-app notice when a newer build is on the release page.

### 5.8 Platform, performance and tooling

- **Diagnostics panel** (hidden behind a setting): frame time, draw calls, triangles, detail level, audio state,
  link type, delay and loss. This is how your phone tells us what is true.
- **Heat**: Android reports how close the phone is to throttling; pass that through to the detail-level logic
  instead of waiting for the frame rate to fall.
- **Loading**: compile shaders during the loading screen so the first explosion does not hitch.
- **Lost graphics context**: handle it instead of showing a frozen frame.
- **Build**: an import map and vendored add-ons keep "no bundler" while allowing the loaders; an asset step in CI.

## 6. What the app would weigh

Today about 0.74 MB. With textures, models, sounds and a real heightmap, my estimate is 6 to 15 MB (the parts are
estimates, not measurements; the heightmap and loader figures were measured). A realistic-photo style would be
30 MB or more, which I do not recommend.

## 7. Order of work

Each step ends in a build you can install. Later steps do not start until you have tried the one before.

| Step | Contents | Why here |
|---|---|---|
| 0. Foundations | Rules file; diagnostics panel; text state and URL shortcuts; baseline screenshots; three.js r187. | Everything else is measured with these. |
| 1. Fix what is broken | Two-player A, B, C; sound steps 1 to 5. | These are the faults you named. |
| 2. Feel and first impressions | Game feel 1 to 7; vibration; first-run flow; settings; result screen; garage and stage cards. | Biggest change to how it plays for the least risk. |
| 3. Light and atmosphere | G2 to G6, G8, G10. | The look of everything already in the game. |
| 4. Models | Hard-surface rebuild, animals, vehicles, NZ plants; samples and music. | Needs the lighting from step 3 to judge. |
| 5. The real hill | W1, then W2 and W3 on top; G7 and G9 with it. | Largest and riskiest; re-sites every stage. |

Honestly: steps 0 to 2 are one release's worth of work. Steps 3 to 5 are each about as big again. I can do all of
it as a run of 1.16 builds, or call step 5 "2.0". That is your call (section 8).

## 8. Decisions I need from you

1. **Real terrain**: replace the made-up hill with the real peninsula (every stage re-sited), or keep the current
   hill and only dress it better?
2. **Style**: stay stylised low-poly but much richer (my recommendation), or push towards realism (bigger
   download, harder on phones)?
3. **Size ceiling**: is about 15 MB acceptable?
4. **Relay**: are you willing to create a free account with a provider for a relay, so that mobile-data games do
   not go through public test brokers? I cannot create accounts.
5. **Scope**: everything as a series of 1.16 builds in the order above, or stop after step 2 and review?
6. **Music**: wanted at all?

## 9. What I could not verify

- Anything on a real phone: frame rates, heat, how the sound actually behaves when the app is backgrounded.
- The exact Android events that stop Web Audio in a WebView.
- Relay delay between two phones in New Zealand (only measured from a data centre in the United States).
- The licence pages of Kenney, Quaternius, Poly Haven, ambientCG and LINZ's attribution wording (hosts blocked;
  search snippets only). These will be read in full before any asset ships.
- Whether a free sheep or tractor model exists.
- Published draw-call and triangle budgets from Arm and Qualcomm (their guides were blocked); the 210,000-triangle
  figure is from one Arm demo.
- The original "Juice it or lose it" and "Art of screenshake" talks (only second-hand summaries).
- Refresh rates above 60 Hz inside a WebView.
- Netcode and UI/UX outside sources: pending at the time of writing.

## 10. Main sources

Read in full or in the relevant part unless marked.

- Rules: github.com/openai/skills (develop-web-game, via a mirror); github.com/CloudAI-X/threejs-skills;
  github.com/htdt/godogen; github.com/gamedev-skills/awesome-gamedev-agent-skills;
  github.com/Unity-Technologies/unity-agent-plugin; github.com/Donchitos/Claude-Code-Game-Studios;
  github.com/PlayableIntelligence/game-creator; anthropic.com/engineering/harness-design-long-running-apps;
  github.com/gafferongames/gafferongames; github.com/mrdoob/three.js (docs/llms.txt).
- Audio and haptics: Chromium source (`aw_settings.cc`, `audio_context.cc`, `vibration_controller.cc`); MDN source
  on GitHub (Web Audio best practices, audio for web games); github.com/padenot/web-audio-perf;
  developer.android.com (audio focus, audio latency, haptics principles and APIs).
- Graphics: three.js source at r170 and at the current development head; three.js pull requests 32303 and 34221;
  the three.js migration guide; developer.android.com/games/optimize (Arm's lighting, textures, geometry and
  materials guides); github.com/pmndrs/postprocessing; github.com/gpuweb/gpuweb/wiki/Implementation-Status;
  three.js issue 30560.
- Assets and terrain: github.com/linz/elevation and github.com/linz/imagery; the `nz-elevation` and `nz-imagery`
  public buckets (catalogues and data); github.com/donmccurdy/glTF-Transform; github.com/zeux/meshoptimizer;
  github.com/KhronosGroup/3D-Formats-Guidelines; github.com/dgreenheck/ez-tree; github.com/agargaro/instanced-mesh.
