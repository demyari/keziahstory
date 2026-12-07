# Is Tyre Roll ready for Google Play? A quality audit (7 December 2026, build 1.17c plus map fill, best bit, aim pull)

This report checks the game against Google's published quality bar for apps and games and against a "finished game"
checklist. It is about the game itself. Google sign-in, Play Games Services, billing and other Google libraries are
left out on purpose. The store paperwork that every Play game must complete is listed briefly in section 5, because some
of it changes what has to be built.

## Sources and what was checked

| Source | Status | How it was used |
|---|---|---|
| Google's guides: Core app quality, Android vitals, large screens, the Level Up programme, and target API rules | Summarised by a research agent from developer.android.com and the Play Console help, December 2026 | The quality bar |
| The store listing pages | **Not read**, so the listing rules below are from memory | Section 5 only |
| Unity's craft-game-floors skill | Read in full. It is engine-neutral apart from its code. | The finished-game checklist and the six-axis look score |
| The game | 1.17c plus commits 6d50dcf..b22e2ed, run in headless Chromium at 915×412, 412×915 (portrait) and 1280×800 (tablet); `AndroidManifest.xml`, `build.gradle.kts` and `MainActivity.kt` read | Evidence |

Results below are marked **OBSERVED** (the game was run and the result seen here), **READ** (from the code only), or
**NOT VERIFIED** (this needs a phone).

Nothing here was tested on a phone. Frame rate, heat, memory pressure, audio focus, the feel of touches and
battery use are all NOT VERIFIED. Headless Chromium draws in software.

## 1. What is already at a good standard

| Area | Evidence |
|---|---|
| Size | The game ships 2.8 MB of files and three.js is 740 KB (OBSERVED). Google says each extra 6 MB costs about 1% of installs, so this is a real strength. |
| Offline | Single-player needs no network. Assets load from the APK through `shouldInterceptRequest`, and every other host is refused (READ). |
| Loading | The boot screen shows a spinning tyre and "Mowing the paddocks…", which meets Google's rule that a load over 2 s needs a progress cue. It loaded in 1.3 s at tablet size on software rendering (OBSERVED, not a phone time). |
| Core loop | Aim, flick, roll, wreck, score, then Again. The result card has medals, records, a damage bill, a best-bit replay and a share picture (OBSERVED). |
| Content | 15 launch spots, 36 tyres with sizes and tunes, over 100 cosmetics bought with credits, bronze/silver/gold medals per spot, and two-player over local Wi-Fi (READ). |
| First run | A new player's first Play goes straight to the easiest hill with the car tyre and aim-and-flick hints. The garage opens later (OBSERVED). |
| Settings | Sound effects, music, camera shake, screen flashes, vibration and motion, each with off. `prefers-reduced-motion` is honoured (READ). |
| Feel | Hit-stop, shake, speed lines, combo ring, slow motion on big hits and haptics, with flashes capped at 3 a second (READ; feel NOT VERIFIED). |
| Back gesture | `OnBackInvokedDispatcher` with `onBackPressed` as the fallback. Back closes overlays first (READ). |
| Touch and contrast | The capture tool's 48 px check found no warnings at any of the three sizes (OBSERVED). |
| Portrait and tablet | The title, garage, spots, aim, run and result screens all fit at 412×915 and 1280×800, with nothing clipped and 0 errors (OBSERVED). See the note on the run camera in section 2. |
| Tests | 649 unit tests pass, plus a scripted capture of every screen (OBSERVED). |

## 2. Gaps against Google's quality bar (the game itself)

Ranked by how likely each is to cost reviews, ratings or vitals.

### Must fix before a public release

**G1. Losing the WebGL context leaves a dead screen.** (READ)
- Nothing listens for `webglcontextlost` or `webglcontextrestored`.
- Android drops GPU contexts when memory is short, and the game is about 137 MB of heap.
- When that happens, three.js restores its own state, but the game's custom textures, instanced buffers and render targets may come back blank. The page cannot know it happened.
- On a phone this looks like a black or frozen screen after coming back from another app. Players report that as a crash, and it shows up as ANR-like sessions.
- Fix: handle both events, pause the loop while the context is lost, rebuild what is needed on restore, and add a `__tyre` hook that forces a context loss so it can be tested.

**G2. There is no pause.** (READ)
- During a run there is no pause button and no pause screen.
- Google's Core app quality requires the app to pause and resume cleanly. Players expect a pause from an incoming call, a notification shade, or simply putting the phone down.
- Today, Android pausing the WebView stops the frame loop, and the 50 ms time clamp lets the run continue where it was. That is safe, but the player comes back mid-roll with no warning.
- Fix:
  - Add a pause button on the run HUD (48 px or more, outside the edge strips).
  - Pause automatically on `visibilitychange` to hidden, when no two-player game is running. A two-player game cannot pause one phone alone.
  - Show a pause sheet with Resume, Restart, Settings and Quit to menu, and freeze the simulation, sound and music while it is open.
  - Back during a run should open this sheet, not leave the run.

**G3. Saves are lost on reinstall and on a new phone.** (READ)
- `allowBackup="false"`, and all progress is in WebView localStorage: bests, wallet, cosmetics, medals, selection and settings.
- Uninstalling or changing phones wipes everything. Clearing storage does too.
- For a game with a currency and unlockables, that loses 1-star reviews.
- Fix without any Google library: turn on Android Auto Backup, with `allowBackup="true"` and a `dataExtractionRules` file that includes the WebView's storage directory. Test the restore with `adb shell bmgr`.
- Also add an export/import code (a short text or QR code) as a manual fallback that works on the web build too.

**G4. Audio focus is not handled.** (READ, behaviour NOT VERIFIED)
- `MainActivity` never requests audio focus.
- Music and sound will play over a podcast or Spotify, and will not duck for a notification or stop for a call.
- Google's Core app quality asks for this.
- Fix in `MainActivity.kt`: request `AUDIOFOCUS_GAIN` while the game is in front, tell the page when focus is lost (mute or pause), and tell it again when focus returns.
- Respecting "other audio is already playing" by starting with music off is also good practice.

**G5. There is no privacy policy, credits or about screen inside the game.** (READ)
- Play needs a privacy policy link inside the app as well as on the store page.
- `CREDITS.md` exists, but players cannot see it. Some licences require attribution to be visible.
- Fix: add an About screen reached from Settings, showing the version, credits, licences, a privacy policy page shipped in the APK, and a contact address.
- The same screen can hold "Reset progress", which needs a confirmation.

### Should fix (the quality bar's "expected" items)

**G6. The run camera in portrait.** (OBSERVED)
- At 412×915, 3 s into the run, the launch ramp fills the lower two-thirds of the screen and the tyre is a small shape above it.
- The chase camera's framing assumes a wide screen.
- Portrait is allowed by the manifest (`screenOrientation="fullUser"`). Either:
  - make the portrait camera pull back and up (fit the vertical field of view, not the horizontal), or
  - lock to landscape (`sensorLandscape`) and add `android:appCategory="game"`.
- Without the category, Android 16 (API 36) ignores orientation locks on screens 600 dp or wider, so tablets and foldables get portrait anyway.
- Recommendation: support both, because the menus already work in portrait. Fix the camera and add `appCategory="game"`.

**G7. Frame pacing and heat have never been measured on a phone.** (NOT VERIFIED)
- Google counts a session as slow when more than 25% of its frames take over 50 ms, and shows a warning on the store page above that.
- The map fill raised the worst view to about 450 draw calls and 380k triangles. The reviewer measured the instance packing at 1.7-2.9 ms every 0.3 s on desktop, and the slow-collider grid rebuild at 2.1 ms on frames where something moves.
- Fix:
  - Measure on one mid-range phone, for example with Chrome remote debugging or `adb shell dumpsys gfxinfo`. Record the frame-time histogram for one throw.
  - Use `?gfx=0` as the floor for low-end phones and pick it automatically from a short benchmark.
  - Cap the frame rate in menus (30 fps there saves battery).

**G8. No graphics or quality setting for the player.** (READ)
- `?gfx=0..2` exists for checks but is not offered in Settings.
- A "Battery saver / Balanced / Best" choice is expected in 3D mobile games and is the player's own fix for a hot phone.

**G9. Text size and colour-blind support.** (READ)
- Contrast and target size meet the rules. However, there is no larger-text option, and some meanings rely on colour:
  - the green-to-red bars in the garage stats;
  - the medal colours, although the medals carry a B, S or G letter, which helps.
- Add a text-size setting (100/125/150%), and check each coloured meaning also has a shape or word.

**G10. Missing a controller and keyboard.** (READ)
- Google's large-screen and Chromebook guidance, and Level Up, ask games to work with a keyboard, mouse or gamepad on those devices.
- Today it is touch only. This is low priority for a phone game, but a cheap win: Space to throw, arrows to aim, Esc for back and pause.

**G11. One language.** (READ)
- English only. This is fine for a first release in English-speaking markets.
- The UI text is spread through the code rather than kept in one table, which makes adding a language later expensive.
- Low priority. Gather the strings into one module when touching the UI anyway.

### Vitals to watch from day one (Play Console thresholds)

These figures are the research agent's summary of Google's pages.

| Measure | Bad-behaviour threshold | What in this game could cause it |
|---|---|---|
| User-perceived crash rate | 1.09% overall, 8% on any one device | A WebView renderer crash from GPU memory (G1); an out-of-memory kill at about 137 MB of heap plus GPU |
| ANR rate | 0.47% overall, 8% per device | Long main-thread work: the deal is about 39-63 ms, and the props build is about 200 ms longer than before (reviewer finding 4) |
| Slow sessions | More than 25% of frames over 50 ms | G7 |
| Cold start | Flagged at 5 s or more | The WebView start plus three.js plus the world build. NOT VERIFIED on a phone. |

`MainActivity` should handle `onRenderProcessGone`. Today a WebView renderer crash takes the whole app down. Returning
`true` and recreating the WebView turns a crash into a reload (READ).

## 3. The finished-game checklist (craft-game-floors), scored

Each floor is the minimum for a game that does not look unfinished. Scores out of 5; 3 is the floor.

| Floor | Score | Notes |
|---|---|---|
| Art direction and palette | 3 | The palette is consistent: sunlit NZ farmland, yellow and orange UI. There is still no written art bible (CLAUDE.md rule 22 says it does not exist yet). The models are a mix of low-poly kits and built-in-code props, with uneven detail: compare the tyre close-up to the farmers. |
| Lighting | 3 | One sun and a sky, with shadows. The night spots exist. There is no ambient occlusion or contact shadows on props, so stuff can look pasted on. |
| Camera | 4 | Chase camera, hilltop POV, aim pull-in, best-bit replay camera, speed FOV, and a motion setting. The portrait framing lets it down (G6). |
| Game feel | 4 | It meets the game-feel tiers: hit-stop on the biggest hits only, trauma shake, haptics, slow motion. Not felt on a phone. |
| Effects | 3 | Bursts, sparks and speed lines. Explosions read in captures. Dust and grass kicked up by the rolling tyre would add a lot for little cost. |
| Audio | 3 | Synthesised sound effects, adaptive music with layers and stingers, and settings. Nobody has listened on a phone speaker from here. There is no ambient bed: wind, sheep, sea. |
| Game shell (title, playing, paused, ended) | 2 | Title, garage, spots and result are all present and good. **Paused is missing** (G2), and there is no About or credits screen (G5). The craft-game-floors rubric also asks for a short fade between states; today most changes cut. |
| Progression and goals | 3 | Medals per spot, credits, cosmetics and personal bests. Missing a reason to come back tomorrow: a daily challenge (a fixed seed, spot and tyre each day) or a list of goals ("snap 10 wires in one run"). Both can be built offline and seeded, so they suit this game. |
| Saving | 2 | Versioned and robust in code, but lost on reinstall (G3). |
| Live floor (cloud save, leaderboard, remote switch) | 1 | Excluded on purpose, apart from backup (G3). A seeded daily challenge with a shareable score picture gives some of the social pull without a server. |

### The look score (six axes, 1-5, from the captures)

| Axis | Score | Why |
|---|---|---|
| Palette discipline | 3 | Consistent greens, sky and the yellow UI, but the props are saturated primaries that clash a little with the soft landscape |
| Style uniformity | 2 | Detailed PBR tyres next to flat-coloured box farmers and boxy junk. This is the biggest visible gap from a "proper" game. |
| Lighting depth | 3 | Good sun and shadow on the hills; props lack grounding |
| Silhouette readability | 3 | Targets read thanks to the beams and rings; small fill props become dots at distance |
| UI intentionality | 4 | One coherent style: dark glass cards, yellow primary buttons, clear hierarchy, good at all three sizes |
| Feedback visibility | 4 | Points pop, combo ring, result-card bursts, medal ribbon |

The average is 3.2, just over the floor. **Style uniformity is the one axis below 3**.

## 4. What to build, in order

| # | Item | Why | Size |
|---|---|---|---|
| 1 | Pause sheet, auto-pause on background, and Back opening the pause sheet during a run (G2) | Required by the quality bar and expected by every player | Small |
| 2 | Context loss and restore, plus `onRenderProcessGone` (G1) | Black screens and crashes are the top cause of 1-star reviews and of the vitals counted against the game | Medium |
| 3 | Auto Backup of the WebView storage, plus an export code (G3) | Protects the player's credits and unlocks | Small |
| 4 | Audio focus (G4) | Quality bar; it annoys people within the first minute | Small |
| 5 | About screen: version, credits, licences, privacy policy in the APK, Reset progress (G5) | Store requirement and licence attribution | Small |
| 6 | Portrait run camera and `appCategory="game"` (G6) | Tablets, foldables and Android 16 | Small to medium |
| 7 | Measure one throw on a real mid-range phone; graphics setting with an automatic first choice; 30 fps in menus (G7, G8) | Slow sessions get flagged on the store page | Medium (needs the user's phone) |
| 8 | Style pass on people and junk props toward the tyres' level, written down as an art bible | The one look axis under the floor | Large, can be done in steps |
| 9 | Daily seeded challenge and a goals list | A reason to return; works offline | Medium |
| 10 | Text size, colour checks, keyboard and controller, one string table (G9-G11) | Accessibility and large screens | Small each |
| 11 | Dust kicked up behind the tyre, an ambient sound bed, 0.3 s fades between screens | Polish the rubric asks for | Small each |

The reviewer's findings on the map fill (two-player layout mismatch and the frame-time risks) should be fixed before any of this, and before the next release.

## 5. Store paperwork that affects what is built (brief, not the subject of this audit)

- **Target API 36.** New apps and updates must target Android 16 (API 36) from 31 August 2026. The game targets 35, so it cannot be uploaded until it is raised. Raising it also turns on predictive back animations and the large-screen orientation rule (G6).
- **App bundle and signing.** Play takes an AAB signed with an upload key. CI builds a sideload APK today.
- **Data safety form.** No accounts and no analytics: "no data collected". Two-player sends data over local Wi-Fi to the other phone, and through public relay brokers when relayed. That has to be declared truthfully, and the privacy policy must say the same.
- **Content rating (IARC).** Cartoon destruction of property and animals being knocked about. Expect a low age rating, but answer the questionnaire carefully about the animals.
- **Target audience.** If under-13s are included, Families policy rules apply. A game with no ads, no purchases and no accounts fits easily.
- **Listing (pages not read).** A 512×512 icon, a 1024×500 feature graphic, at least 2 phone screenshots (portrait or landscape), and a short and a full description. Titles must not claim "best" or use emoji. The capture tool can make the screenshots at `--dpr 2`.

## What this audit could not check

- Anything that needs a real phone: frame rate, heat, memory kills, audio focus, how touches feel, cold start time, and battery.
- The store listing rules, because those pages were not read.
- Whether the WebView's localStorage actually lands in an Auto Backup set. The include rules must be tested on a phone with `bmgr`.
