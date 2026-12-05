> Research report written by a research agent on 2026-12-05 for the v1.16 plan. Kept as delivered.
> Each claim is marked by the report itself as read from the source or taken from a search snippet;
> nothing here was tested on a phone. Paths under `/tmp/...` were temporary and no longer exist.

# Mobile game UX research: landscape WebView physics game

## Before you read
- **Network change made.** The session's network rules blocked most primary sources, so I proposed a one-off allowlist addition and the user approved it. Five hosts were added to the `keziahstory` environment: gameaccessibilityguidelines.com, learn.microsoft.com, www.nngroup.com, developer.apple.com, www.gamedeveloper.com.
- **How pages were read.** WebFetch could not resolve most hosts even when allowed, so I downloaded pages with curl into the scratchpad and extracted the text. Sources marked "read" were read that way; "snippet" means search-result summary only.
- **Not reachable at all:** m3.material.io, support.google.com, source.android.com, uxmatters.com, gdcvault.com, docs.github.com. Material numbers come from Android docs and the material-components-android repo instead.
- **No project files were touched.** Helper scripts and downloads are in `/tmp/claude-0/-home-user-keziahstory/0431afc1-d795-5d27-bf4d-df6a6832795b/scratchpad/`.
- Conversions marked "my conversion" use 160 dp per inch. I assume 1 CSS px equals 1 dp in a WebView with a device-width viewport.

Source keys like [A3] refer to the list at the end.

## 1. Controls

1. **Minimum target size.** Android asks for at least 48 x 48 dp ("larger is even better"), and the core quality checklist repeats 48 dp [A1][A2]. That is about 7.6 mm (my conversion). Apple asks for 44 x 44 pt for frequently used game controls and 28 x 28 pt for minor ones such as menus [H1]. WCAG 2.2 AA is only a floor: 24 x 24 CSS px, or spacing such that 24 px circles centred on each target do not intersect [W1].
2. **Game controls should be bigger than app controls.**
   - Xbox Accessibility Guidelines: 15 x 15 mm minimum default on phones (59 px at 100 DPI, about 94 dp by my conversion), 24 mm on tablets [X1].
   - NN/g: 1 cm x 1 cm minimum (about 63 dp), citing Parhi, Karlson and Bederson; fingertips are 1.6 to 2 cm wide and the thumb's impact area averages 2.5 cm [N1].
   - Game Accessibility Guidelines: 0.96 cm on phones, 2.4 cm ideal, both "a minimum rather than a fixed size", larger again if buttons are close together. The page cites "established research" without a reference [G1].
   - Working numbers: 48 dp for menu rows, about 64 dp for aim-screen buttons, about 96 dp for in-run tap-to-fire boosts.
3. **Spacing.** Surround each target with inactive space [X1]. NN/g calls about 2 mm "the often-recommended minimum" and says spacing cannot rescue targets that are too small [N1].
4. **Activate on release, cancel by sliding off.** Activation on the up event with a way to cancel, plus undo for mistakes [X1]. This applies to boost purchases and throw-style buttons.
5. **Do not make a gesture the only way.** Avoid, or give alternatives to, prolonged holds, drags and swipes, rapid taps, multi-finger gestures and simultaneous presses [X1][G2]. The game needs a "Throw" button beside flick-to-throw, and nudge buttons beside drag-to-aim.
6. **Sensitivity setting.** Allow swipe sensitivity adjustment [X1]. For analogue controls, players should be able to raise or lower it by at least 50% of default [X1]. Game Accessibility Guidelines list this as Basic and say it applies to touch [G3].
7. **Layout presets and a left-handed option.** Offer preset layouts and ideally size and position adjustment [X1]; "allow interfaces to be rearranged / resized" is Intermediate [G2]. A mirrored preset is the cheapest left-handed mode.
8. **Placement.** Put frequent buttons near the thumbs and secondary controls such as menus at the top. Hide controls when the action is not available. Show a press state visible around the finger, with sound and haptics. Use symbols that depict the action [H1].
9. **System-gesture edges.** Back is an inward swipe from either the left or right edge; home is a swipe from the bottom [A3].
   - "Avoid adding tap gestures or drag targets under system insets" [A4].
   - Pad swipeable areas with system gesture insets [A5].
   - Use gesture exclusion rects only when necessary, such as during gameplay; the home gesture cannot be excluded; immersive mode is the route for swipes near it [A3].
   - In landscape the sideways aim-drag and any slider near the left or right edge are exactly where the back gesture lives.
10. **Display cut-outs.** In landscape the cut-out sits on a vertical edge. With targetSdk 35 on Android 15, content always draws into the cut-out for non-floating windows, so the page must pad with cut-out insets [A5][A6].
11. **Safe-area insets in WebView.** WebView forwards cut-out and system-bar insets as CSS `safe-area-inset-*` values. Support arrived in WebView M136 for fullscreen WebViews and M144 for all WebViews [A7].
    - Do not also pad natively, or you get double padding; zero the handled insets before they reach the WebView [A7].
    - Chrome documents `viewport-fit=cover` as the opt-in [C1]. Whether WebView needs it is not stated, so include it.
    - On older WebViews `env()` returns 0, so pass insets through the bridge as CSS variables as a fallback (my recommendation).
12. **Accidental input.** Game Accessibility Guidelines suggest a 0.5 s cool-down between inputs (Advanced) and stationary targets [G2]. Set `touch-action: none` on the canvas so the browser does not interpret drags [M1].
13. **One-handed versus two-handed.** I found no traceable data for landscape thumb-reach zones. Hoober's often-quoted 49% one-handed figure is from observing phones held mostly in portrait (snippet) [R1]. Apple's convention is movement on the left, camera on the right, with large input areas [H1]. Treat "thumb zone" heat maps as folklore.

## 2. Onboarding

1. **Teach through play.** Apple: onboarding should be "fast, fun, and optional"; a written tutorial is a reference, not a prerequisite [H2][H3].
2. **Upfront tutorials underperform.** NN/g: they "interrupt users, don't necessarily improve task performance, and are quickly forgotten", and users often skip them. Card-carousel tutorials are not recommended; interactive walkthroughs are acceptable for novel interactions [N2][N3].
3. **Evidence.** Andersen et al. (CHI 2012, over 45,000 players) found tutorials raised play time by up to 29% in the most complex game and made no significant difference in two simpler ones (snippet) [R2]. Reading for this game: the flick is discoverable, the tuning options are not.
4. **George Fan's ten tips** (Plants vs. Zombies, GDC 2012, as reported by Game Developer) [D1]:
   - Blend the tutorial into the game.
   - Have the player do, not read.
   - Spread the teaching out; money was held back until after level 10.
   - Get the player to do each thing once.
   - At most eight words on screen at once.
   - Use passive messages that do not pause play.
   - Use adaptive messages, shown only to players doing the wrong thing.
   - Do not create noise.
   - Teach with visuals.
   - Lean on what people already know.
5. **One tip at a time, at the moment of use.** Short-term memory fades in about 20 seconds, and chains of tips get dismissed [N4].
6. **Quick start.** "Allow the game to be started without the need to navigate through multiple levels of menus" is a Basic guideline [G4]. Apple: "provide great default settings" and "postpone nonessential setup" [H2][H3].
7. **Progressive disclosure.** Show only the few most important options first and the rest on request [N5]. A suggested schedule (my proposal, not sourced):
   - Run 1: aim and throw only, on a preset tyre.
   - Runs 2 to 3: loft.
   - After 3 runs: tyre choice.
   - After 5 runs: spin, pressure, weights, tilt pad.
   - First boost given free, with a single prompt when it becomes usable.
8. **Never force a repeat.** Let players skip, do not show it again, and make it findable in settings or help [H3]. Adams adds: do not punish inexperience and do not patronise [D2].
9. **Accessibility baseline.** Interactive tutorials are Basic; contextual in-game help, control reminders, a practice mode without failure, and "no essential information by text alone" are Intermediate [G2][G5].
10. **"Learn in the first 30 seconds"** has no traceable source that I could find. The nearest primary statement is Apple's "let people play as soon as installation completes" [H2].

## 3. Menus and HUD

1. **Contrast.** Text at least 4.5:1; large text at least 3:1; interface components and graphics at least 3:1 [W2][W3]. Android defines large as 18sp and up, or 14sp bold and up [A1]. Over a moving 3D scene, use a plain backing panel or strong outlines and shadows [G6].
2. **Text size.** The Xbox guideline for mobile is a minimum default of 18 px at 100 DPI, scaling linearly, resizable to 200% [X2]. That is about 4.6 mm, or roughly 29 CSS px body height (my conversion). Apple's iOS default is 17 pt with an 11 pt minimum [H2].
3. **Colour.** Never rely on colour alone. Red/green difficulty affects "around 8-10% of males"; back colour with icon, shape or text and check with a simulator [G7]. The Okabe-Ito palette is #E69F00, #56B4E9, #009E73, #F0E442, #0072B2, #D55E00, #CC79A7, #000000 (snippet) [R3].
4. **HUD placement.** Persistent stats at the edges are fine. Temporary essential prompts, such as the boost-fire window, should sit near where the player is looking, not in a far corner [G8].
5. **Diegetic versus overlay.** The taxonomy is diegetic, non-diegetic, spatial and meta (Fagerholt and Lorentzon 2009). The Game Developer analysis concludes that a fully diegetic interface is rarely practical and a compromise is needed [D3]. For this game: in-world distance markers plus a minimal overlay.
6. **Animation timing.** [N6]
   - 100 ms for simple feedback.
   - 200 to 300 ms for large screen changes such as modals.
   - 100 to 400 ms is the usual range; 500 ms "starts to feel like a real drag".
   - Ease-out for things entering, ease-in for things leaving; linear looks unnatural.
7. **Material motion tokens.** Short 50 to 200 ms, medium 250 to 400, long 450 to 600, extra-long 700 to 1000. Standard easing is cubic-bezier(0.2, 0, 0, 1); emphasised decelerate (enter) is (0.05, 0.7, 0.1, 1); emphasised accelerate (exit) is (0.3, 0, 0.8, 0.15) [T1].
8. **Response limits.** 0.1 s feels instantaneous, 1 s keeps flow, 10 s is the limit of attention [N7]. Press states should appear inside 100 ms.
9. **Motion.** Avoid camera shake, bob and motion blur, or provide an off switch; Halo Infinite uses 0 to 100% sliders [X3]. Apple: "make motion optional" [H4]. Honour the `prefers-reduced-motion` media query [M2].
10. **Result screen.** Evaluative feedback such as star ratings raises perceived competence and intrinsic motivation [D4]. Show the personal-best delta and the next threshold, with one large "Again" button. Near-misses were more arousing than clear losses in a 60-player Candy Crush study (snippet) [R4]; treat that as a caution as much as a tool.
11. **Score breakdown.** I found no primary source on presentation. Apply the rules above: each line animates for under 500 ms, a tap skips, few words per line.
12. **Back affordance.** Android's quality checklist says apps should support standard back navigation and not use custom on-screen back prompts [A2]. A game in immersive mode still needs a visible way out, so wire system back to the same action.

## 4. Progression and retention

Evidence-based, at least partly:
1. **Measure, do not just tick boxes.** Prefer measurement achievements (stars, medals, thresholds) to completion achievements. Aim for moderate difficulty with extra objectives for experts. Reward boring tasks; give feedback for interesting ones (Blair, drawing on feedback and motivation literature) [D4].
2. **Ghost of your best run.** In exergame studies, racing replays of your own past performance improved performance, intrinsic motivation and flow against a non-competitive version; a "future ghost" was set at best plus 5% (Michael and Lutteroth, CHI; snippet) [R5]. I found no study on casual mobile games.
3. **Progress that starts part-filled.** Nunes and Drèze 2006: a 10-stamp card with 2 stamps pre-filled was redeemed by 34% against 19% for an empty 8-stamp card. The figures are from a secondary write-up (snippet) [R6].
4. **Badges.** Hamari 2017 found positive effects on activity in a before/after field experiment (N=1410 against 1579), but in a trading marketplace, not a game; the wider literature is mixed (snippet) [R7].
5. **Public leaderboards can backfire.** One natural experiment saw a 23% performance drop after a leaderboard was introduced; other studies show low performers discouraged. No study isolates friends-only boards (snippet) [R8]. Prefer per-stage personal-best history and a head-to-head record with your friend.

Designer practice, not quantified:
6. **Daily challenge.** "The only two principles are that there is a shared seed, and that it changes every day" (Caveblazers developer). Spelunky allows one attempt with a leaderboard. OlliOlli allows unlimited practice, then one recorded attempt [D5][D6]. No retention figures found. A shared seed needs deterministic physics across devices (my note).
7. **Folklore.** Streak rewards, day-1 retention benchmarks, and "three stars" as a universal rule had no traceable evidence in what I read.

Sharing mechanics:
8. **Share sheet.** `navigator.share` is not supported in Android WebView per MDN compat data [M3]. Use a bridge to `ACTION_SEND` with `Intent.createChooser`; Android says not to build your own share list [A8]. Files must go through `FileProvider`, because exposing a `file://` URI throws [A9].
9. **Replay clips.** MDN compat data lists `MediaRecorder` and `canvas.captureStream` as supported in WebView (mirroring Chrome 47 and 51) [M3]. A Chrome-on-Android bug reports encoding failures at 1280x720 (snippet) [R9]. Test on a device and check `MediaRecorder.isTypeSupported`. A screenshot plus share, or a stored-inputs replay, is the safer first step.

## 5. Settings

1. **Remember everything.** "Ensure that all settings are saved/remembered" is Basic [G2].
2. **Audio.** Separate volume controls or mutes for effects and music are Basic [G2].
3. **Haptics.** Always provide an off switch even where the system has one, and ideally a strength slider [G9]. Apple: "make haptics optional" and avoid overuse [H4]. Android: "given the choice of buzzy haptics or no haptics, choose no haptics" [A10].
4. **Motion.** Camera shake and motion blur off or on sliders; field of view adjustable [X3].
5. **Control sensitivity** and **left-handed or mirrored layout** (see Controls 6 and 7).
6. **Graphics quality and frame-rate cap.** Android: it is "crucial to offer users the option to choose their preferred refresh rate"; battery mode should consider 30 or 60 Hz [A11][A12]. Ship good defaults so nobody has to open settings first [H2].
7. **Text size and contrast.** Text scalable to 200% [X2]; a high-contrast option is Intermediate [G2].
8. **Language.** I found no primary guidance on a language picker; "use simple clear language" is Basic [G2].
9. **Where to persist.**
   - Web storage is "best-effort" by default and can be evicted under storage pressure; `navigator.storage.persist()` exists [M4].
   - A WebView 79 update in December 2019 made apps appear to lose localStorage (snippet) [R10].
   - Keep the source of truth in native storage through the bridge and mirror it to localStorage.
   - Android Auto Backup covers SharedPreferences and files under `getFilesDir()` or `getDir()`, up to 25 MB, and excludes cache directories [A13].
   - A copyable export code is a cheap manual backup (my suggestion).

## 6. Multiplayer UX

1. **Invite link.** Custom-scheme deep links work on all Android versions but can show a chooser dialog. Verified App Links open the app directly on Android 6 and later with Google services, and need a domain you control [A14]. Send the link through the share sheet [A8].
2. **Short room code.** Jackbox's flow (type the code shown on the host's screen, code always visible) was designed for "as little friction as possible" (snippet) [R11]. I found no source for an ideal code length. Four or five characters without look-alikes (0/O, 1/I) is a practice suggestion.
3. **QR code.** I found no UX study. Android's own limited-distribution flow uses "QR codes or links" as its handshake [A15], which is at least a precedent.
4. **Connection status.** Rocket League shows indicators only when there is a problem: Disconnected, High Latency, Latency Variation, Packet Loss, Server Health. Its network graph treats latency above 100 as high (snippet) [R12]. Pair each icon with text, not colour alone [G7].
5. **Connecting feedback.** Apply the 0.1 / 1 / 10 second limits: show step text immediately, a cancel button, and a real progress or step indicator if it can exceed 10 s [N7][N8].
6. **Reconnect.** I found no primary source. Android's checklist requires restoring the exact state after returning from Recents or sleep [A2], which covers the commonest cause, a phone locking mid-lobby. Auto-retry with a visible attempt count is a practice suggestion.
7. **Rematch.** No primary source. Keep both players in the lobby with one "Again" each.
8. **Quick chat.** "Use symbol-based chat" and "provide visual means of communicating in multiplayer" are listed guidelines [G2][G10]. Hearthstone uses situation-specific emotes with a shared cool-down and a squelch option [D7]. Keep typing optional: since WebView M139 the keyboard resizes the visual viewport, which fires resize events the canvas must tolerate [A7].
9. **Spectating.** I found no primary guidance. Suggestion only: same camera, HUD and audio as the thrower, a banner naming whose turn it is, emote reactions, and a countdown to the watcher's turn.
10. **Hosting by address.** Android 16 is introducing a local-network permission. Traffic to LAN addresses will need it once enforced, and WebView traffic inherits the host app's permission state [A16]. This matters if friends ever join by LAN IP.

## 7. Android and WebView platform

1. **Target API.** Since 31 August 2026, new apps and updates on Play must target API 36 [A17]. Side-loaded apps are not bound by that, but Android 14 and later refuse to install anything targeting below API 23 [A18].
2. **Edge-to-edge is mandatory.** Enforced on Android 15 when targeting 35. The opt-out attribute is disabled when targeting 36 on Android 16 [A5][A16].
3. **Immersive mode.** Hide system bars with `WindowInsetsControllerCompat` and set `BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE` [A19].
4. **Orientation and game category.** Targeting 36, orientation locks are ignored on displays 600 dp and wider unless the app declares `android:appCategory="game"` [A16].
5. **Refresh rate.**
   - Android 15 gives games a default 60 Hz; higher rates must be requested and the system may refuse [A11].
   - Docs describe `setFrameRate()`, `preferredRefreshRate` and `preferredDisplayModeId` [A20]. Which of these affects a WebView is not documented.
   - `requestAnimationFrame` "will generally match the display refresh rate"; always advance by the timestamp or the game runs faster on fast screens [M5].
   - Whether WebView delivers 90 or 120 Hz callbacks on a given phone is unverified. Measure on device.
   - To cap, skip frames using a timestamp accumulator and offer 30 / 60 / native (practice).
6. **Keep the screen on.** Set `FLAG_KEEP_SCREEN_ON` in the activity; it needs no permission and is released automatically in the background. Clear it when not needed [A21].
7. **Predictive back.** Targeting 36 on Android 16, `onBackPressed` is not called and `KEYCODE_BACK` is not dispatched. Use `OnBackPressedCallback`, enabled only while the game has somewhere to go back to. A temporary opt-out is `android:enableOnBackInvokedCallback="false"` [A16][A22].
8. **Loading local content.** Use `WebViewAssetLoader` with `https://appassets.androidplatform.net/...`. `file://` is an opaque origin that cannot use `fetch`, and Google recommends against the file-access overrides [A23]. An https origin also satisfies APIs that need a secure context.
9. **JavaScript bridge.** `addWebMessageListener` with allowed-origin rules is the recommended bridge. Call WebView methods on the UI thread [A24][A25].
10. **Hardware acceleration** is on by default for target API 14 and up [A26]. Do not disable it on the activity.
11. **Renderer loss.** Override `onRenderProcessGone`, return true, destroy and recreate the WebView [A27]. Handle `webglcontextlost` in the page [M6].
12. **Touch latency.**
    - `touch-action: none` on the canvas; `manipulation` elsewhere removes the double-tap delay [M1].
    - Touch listeners on window, document and body are passive by default; set `passive: false` only where you must call `preventDefault` [M7].
    - Chrome delivers `pointermove` once per frame; `getCoalescedEvents()` returns the full path, which helps flick-velocity estimates [C2].
13. **DOM over WebGL.** Animate only `transform` and `opacity`; `left`, `margin` and `font-size` trigger layout. The budget is 16.7 ms per frame at 60 fps [M8]. I found no measured cost for `backdrop-filter`; avoiding it over a live canvas is reasoning, not a sourced figure.
14. **Fonts.** Bundle them and use `font-display: swap` or `optional` to avoid invisible text [M9].
15. **Haptics bridge.** `View.performHapticFeedback` with standard constants needs no permission. `VibrationEffect` needs the `VIBRATE` permission [A28]. `navigator.vibrate` exists in WebView but requires a user gesture [M3][M10].
16. **Startup.** Android 12 and later show a system splash from the app icon; keep any icon animation under 1000 ms [A29]. First WebView use blocks the main thread; `startUpWebView` in androidx.webkit moves that work off it [A30].
17. **Side-loading friction.** Play Protect may offer to scan never-before-seen apps at install and can warn or block (snippet) [R13].
18. **Developer verification (new in 2026).** [A15][A31]
    - Applies to certified devices on Android 8 and later.
    - Protections started 30 September 2026 in Brazil, Indonesia, Singapore and Thailand; global rollout is planned for 2027.
    - Users can still install unregistered apps through a one-time "advanced flow" with a 24-hour wait, then an "Install anyway" warning each time.
    - ADB installs are exempt.
    - A free limited-distribution account lets hobbyists share with up to 50 authorised devices without government ID.
    - The pages disagree on one point: the limited-distribution page says unregistered packages "will no longer be installable" in those regions, while the FAQ says direct side-loading is not affected until the global rollout.
19. **Update check.** Play's in-app update API is a Play feature [A32]. For a side-loaded build, fetch the GitHub `releases/latest` JSON, compare with the installed version, and show a non-blocking notice linking to the APK. Unauthenticated calls are limited to 60 per hour per IP (snippet) [R14], so check at most once per launch and fail silently.

## 8. Performance UX

1. **Loading screens.** Show something immediately; use a determinate indicator when you can; show tips if the wait is long [H4]. No indicator under 1 s, a spinner for 2 to 10 s, percent-done for 10 s or more [N8]. Three.js `LoadingManager.onProgress` gives real progress [T2].
2. **Shader pre-warm.** `renderer.compileAsync(scene, camera)` returns a promise that resolves when the scene "can be rendered without unnecessary stalling due to shader compilation". It uses `KHR_parallel_shader_compile` and was added in r158 [T2][T3]. Run it for every material a run can show, including boost effects, during loading or the aim screen.
3. **Avoid synchronous GPU calls per frame.** `getError`, `getParameter` and CPU `readPixels` stall the thread [M6].
4. **Thermal.** Android's thermal headroom runs from 0.0 to 1.0 (heavy throttling). Poll no more than once every 10 seconds, or register a status listener, and respond by lowering frame rate or fidelity [A33].
5. **Thermal from JavaScript.** Not directly reachable. The Compute Pressure API defines a "thermals" source, but MDN compat data shows it unsupported in Chrome for Android, which WebView mirrors [M3][M11]. Expose `PowerManager` thermal status through the bridge.
6. **Fallback without a bridge.** Watch a moving average of frame time and step quality down when it stays over budget (practice).
7. **Battery and pacing.** Requesting a refresh rate the game cannot hold "may consume unnecessary power" and add heat [A11]. Apple considers a consistent 30 to 60 fps smooth [H4].
8. **Fixed-timestep physics.** Decouple simulation from render rate so a run is identical at 60, 90 and 120 Hz. Ghosts and shared-seed dailies depend on this (practice, supported by the timestamp warning in [M5]).

## Ten changes most likely to improve the feel for a new player

1. **A "just throw" first launch.** Preset spot and tyre, straight to the aim screen, first flick inside the first minute, no menus first.
2. **Hide tuning behind progress.** Pressure, weights, rim, spin, tilt pad and throw styles appear after a few runs or under an "Advanced" toggle, each with a default.
3. **Replace label hints with one contextual prompt at a time.** Eight words or fewer, an animated hand, shown only when the player hesitates or gets it wrong.
4. **Rebuild the touch layout.** At least 48 dp everywhere and 64 to 96 dp for primary actions, inside safe-area and gesture insets, sliders and the aim-drag start zone away from the left and right edges, plus a mirrored left-handed preset.
5. **Add a button alternative for every gesture.** A "Throw" button and aim nudges; activate on release.
6. **Make the result screen a launchpad.** Personal-best delta, medal earned and distance to the next one, a short skippable breakdown, and a large "Again" under the right thumb.
7. **Per-stage bests, three medal thresholds and a ghost of your best run.** Use medals to gate the 15 stages.
8. **A real settings screen.** Music and effects volume, haptics, camera shake and reduced motion, sensitivity, layout, quality and frame-rate cap, all persisted natively.
9. **Painless two-player joining.** Share-sheet invite link plus short code plus QR, an always-visible connection chip, automatic reconnect, one-tap rematch, and emotes alongside text chat.
10. **Remove hitches and platform rough edges.** Real load progress, `compileAsync` before the first throw, immersive edge-to-edge with safe areas, system back wired in, screen kept on during runs, and an update notice on the main menu.

## What I could not verify

- **High refresh rate in WebView.** No primary source says whether WebView `requestAnimationFrame` runs at 90 or 120 Hz, or which Android frame-rate API affects it. One Flutter issue blames OEM game boosters for 60 Hz caps; it is an unconfirmed reporter claim [R15].
- **`navigator.vibrate` and the `VIBRATE` permission** in WebView: not confirmed either way.
- **WebView localStorage inside Auto Backup.** Inferred from the `getDir()` rule, not stated. Also not read this session: that WebView DOM storage must be enabled explicitly, and that updates need the same signing key.
- **`MediaRecorder` canvas capture reliability** in WebView: compat data says supported; real-device behaviour is untested.
- **`desynchronized` canvas hint** for WebGL on Android: the Chrome post covers 2D and stylus use only [C3].
- **Thumb-reach zones in landscape:** no traceable data.
- **"100 ms game feel threshold"** attributed to Swink: no primary confirmation. The traceable figure is NN/g's 0.1 s limit.
- **Colour-blindness "8% of men, 0.5% of women":** no primary source found. The Game Accessibility Guidelines say "around 8-10% of males".
- **Snippet-only numbers:** endowed-progress 34% and 19%, the near-miss results, ghost-replay effect sizes, leaderboard effects, the GitHub rate limit, Play Protect dialog behaviour.
- **Android vitals startup thresholds** (commonly quoted as 5 s cold, 2 s warm, 1.5 s hot): I could not find them on the page I read.
- **GDC talks** were not watched. George Fan's tips come from Game Developer's write-up; "Juice it or lose it" and "The Art of Screenshake" were snippet-only and are not cited above.
- **No primary guidance found** for reconnect flows, rematch flows, spectating, room-code length, score-breakdown presentation, a language picker, or APK size targets.
- **Developer verification** is changing month to month; its own pages disagree about side-loading in the first four regions.
- **Material Design 3 site** was unreachable; the 48 dp and motion values are from Android docs and the Material Android repo.

## Sources

Read:
- [A1] https://developer.android.com/guide/topics/ui/accessibility/apps
- [A2] https://developer.android.com/docs/quality-guidelines/core-app-quality
- [A3] https://developer.android.com/develop/ui/views/touch-and-input/gestures/gesturenav
- [A4] https://developer.android.com/design/ui/mobile/guides/layout-and-content/edge-to-edge
- [A5] https://developer.android.com/develop/ui/views/layout/edge-to-edge
- [A6] https://developer.android.com/develop/ui/views/layout/display-cutout
- [A7] https://developer.android.com/develop/ui/views/layout/webapps/understand-window-insets
- [A8] https://developer.android.com/training/sharing/send
- [A9] https://developer.android.com/google/play/requirements/target-sdk (also the `FileProvider` note)
- [A10] https://developer.android.com/develop/ui/views/haptics/haptics-principles
- [A11] https://developer.android.com/games/optimize/display-refresh-rate-change
- [A12] https://developer.android.com/games/optimize/adpf/gamemode/gamemode-api
- [A13] https://developer.android.com/identity/data/autobackup
- [A14] https://developer.android.com/training/app-links
- [A15] https://developer.android.com/developer-verification/guides/limited-distribution
- [A16] https://developer.android.com/about/versions/16/behavior-changes-16
- [A17] https://developer.android.com/google/play/requirements/target-sdk
- [A18] https://developer.android.com/about/versions/14/behavior-changes-all
- [A19] https://developer.android.com/develop/ui/views/layout/immersive
- [A20] https://developer.android.com/media/optimize/performance/frame-rate
- [A21] https://developer.android.com/develop/background-work/background-tasks/awake/screen-on
- [A22] https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture
- [A23] https://developer.android.com/develop/ui/views/layout/webapps/load-local-content
- [A24] https://developer.android.com/develop/ui/views/layout/webapps/native-api-access-jsbridge
- [A25] https://developer.android.com/develop/ui/views/layout/webapps/webview
- [A26] https://developer.android.com/develop/ui/views/graphics/hardware-accel
- [A27] https://developer.android.com/develop/ui/views/layout/webapps/handle-termination
- [A28] https://developer.android.com/develop/ui/views/haptics/haptics-apis
- [A29] https://developer.android.com/develop/ui/views/launch/splash-screen
- [A30] https://developer.android.com/develop/ui/views/layout/webapps/optimize-webview-startup
- [A31] https://developer.android.com/developer-verification/guides/faq
- [A32] https://developer.android.com/guide/playcore/in-app-updates
- [A33] https://developer.android.com/games/optimize/adpf/thermal
- [C1] https://developer.chrome.com/docs/css-ui/edge-to-edge
- [C2] https://developer.chrome.com/blog/aligning-input-events
- [C3] https://developer.chrome.com/blog/desynchronized
- [D1] https://www.gamedeveloper.com/design/gdc-2012-10-tutorial-tips-from-i-plants-vs-zombies-i-creator-george-fan
- [D2] https://www.gamedeveloper.com/design/the-designer-s-notebook-eight-ways-to-make-a-bad-tutorial
- [D3] https://www.gamedeveloper.com/design/game-ui-discoveries-what-players-want
- [D4] https://www.gamedeveloper.com/design/the-cake-is-not-a-lie-how-to-design-effective-achievements
- [D5] https://www.gamedeveloper.com/design/the-24-hour-ticket-examining-daily-runs-
- [D6] https://www.gamedeveloper.com/design/the-understated-genius-of-the-i-spelunky-i-daily-challenge
- [D7] https://www.gamedeveloper.com/design/focused-communication-and-communities-in-games
- [G1] https://gameaccessibilityguidelines.com/ensure-interactive-elements-virtual-controls-are-large-and-well-spaced-particularly-on-small-or-touch-screens/
- [G2] https://gameaccessibilityguidelines.com/full-list/
- [G3] https://gameaccessibilityguidelines.com/include-an-option-to-adjust-the-sensitivity-of-controls/
- [G4] https://gameaccessibilityguidelines.com/allow-the-game-to-be-started-without-the-need-to-navigate-through-multiple-levels-of-menus/
- [G5] https://gameaccessibilityguidelines.com/include-interactive-tutorials/ and https://gameaccessibilityguidelines.com/include-contextual-in-game-helpguidancetips/
- [G6] https://gameaccessibilityguidelines.com/provide-high-contrast-between-text-ui-and-background/
- [G7] https://gameaccessibilityguidelines.com/ensure-no-essential-information-is-conveyed-by-a-fixed-colour-alone/
- [G8] https://gameaccessibilityguidelines.com/avoid-placing-essential-temporary-information-outside-the-players-eye-line/
- [G9] https://gameaccessibilityguidelines.com/include-toggle-slider-for-any-haptics/
- [G10] https://gameaccessibilityguidelines.com/use-symbol-based-chat-smileys-etc/
- [H1] https://developer.apple.com/design/human-interface-guidelines/game-controls
- [H2] https://developer.apple.com/design/human-interface-guidelines/designing-for-games
- [H3] https://developer.apple.com/design/human-interface-guidelines/onboarding
- [H4] https://developer.apple.com/design/human-interface-guidelines/playing-haptics, /motion and /loading (all Apple pages read through the site's JSON data endpoint)
- [M1] https://developer.mozilla.org/en-US/docs/Web/CSS/touch-action
- [M2] https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion
- [M3] https://github.com/mdn/browser-compat-data (api/Navigator.json, MediaRecorder.json, HTMLCanvasElement.json, PressureObserver.json, PointerEvent.json)
- [M4] https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
- [M5] https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame
- [M6] https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices
- [M7] https://developer.mozilla.org/en-US/docs/Web/API/EventTarget/addEventListener
- [M8] https://developer.mozilla.org/en-US/docs/Web/Performance/Guides/Animation_performance_and_frame_rate
- [M9] https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/font-display
- [M10] https://developer.mozilla.org/en-US/docs/Web/API/Navigator/vibrate
- [M11] https://developer.mozilla.org/en-US/docs/Web/API/Compute_Pressure_API
- [N1] https://www.nngroup.com/articles/touch-target-size/
- [N2] https://www.nngroup.com/articles/onboarding-tutorials/
- [N3] https://www.nngroup.com/articles/mobile-app-onboarding/
- [N4] https://www.nngroup.com/articles/mobile-instructional-overlay/
- [N5] https://www.nngroup.com/articles/progressive-disclosure/
- [N6] https://www.nngroup.com/articles/animation-duration/
- [N7] https://www.nngroup.com/articles/response-times-3-important-limits/
- [N8] https://www.nngroup.com/articles/progress-indicators/
- [T1] https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md
- [T2] https://github.com/mrdoob/three.js (src/renderers/WebGLRenderer.js and src/loaders/LoadingManager.js doc comments)
- [T3] https://github.com/mrdoob/three.js/pull/19752
- [W1] https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
- [W2] https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html
- [W3] https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html
- [X1] https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/107
- [X2] https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/101
- [X3] https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/117

Search snippet only:
- [R1] https://uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php
- [R2] https://grail.cs.washington.edu/projects/game-abtesting/chi2012/
- [R3] https://siegal.bio.nyu.edu/color-palette/
- [R4] https://link.springer.com/article/10.1007/s10899-016-9633-7
- [R5] https://researchportal.bath.ac.uk/en/publications/race-yourselves-a-longitudinal-exploration-of-self-competition-be/
- [R6] https://www.coglode.com/nuggets/endowed-progress-effect
- [R7] https://research.utu.fi/converis/portal/detail/Publication/27336812?lang=en_GB
- [R8] https://knowledge.wharton.upenn.edu/podcast/knowledge-at-wharton-podcast/ranking-employees-why-comparing-workers-to-their-peers-can-often-backfire/ (the 23% figure came from the search summary of several papers; I could not tie it to one URL)
- [R9] https://paul.kinlan.me/chrome-bug-897727mediarecorder-using-canvas-capturestreamfails-for-large-canvas-elements-on-android/
- [R10] https://9to5google.com/2019/12/14/android-apps-data-loss/
- [R11] https://builtin.com/articles/jackbox-games-design-party-pack
- [R12] https://www.epicgames.com/help/rocket-league-c-37599050/technical-support-c-42869540/a18083748
- [R13] https://9to5google.com/2023/10/18/google-play-protect-scan/
- [R14] https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
- [R15] https://github.com/flutter/flutter/issues/192600 (read, but the claim is the reporter's and unconfirmed)
