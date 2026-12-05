> Research report written by a research agent on 2026-12-05 for the v1.16 plan. Kept as delivered.
> Each claim is marked by the report itself as read from the source or taken from a search snippet;
> nothing here was tested on a phone. Paths under `/tmp/...` were temporary and no longer exist.

# Audio reliability, audio design and game feel for the tyre game: research report

## How far to trust this

- **Blocked hosts.** `developer.mozilla.org`, `developer.chrome.com`, `web.dev`, `groups.google.com` and `webaudio.github.io` did not resolve in this session. They need allowing in the session's network settings to be read directly.
- **Workaround.** I read the same content from GitHub source mirrors (MDN `mdn/content`, the Chrome blog repo, the Web Audio spec `index.bs`, the Chromium mirror) and from `developer.android.com`.
- **"Read" means** fetched through a summarising fetch tool, so quotes are as extracted and not byte-checked by me. Everything else is marked "snippet" (search result only) or "unverified".
- **Code.** I also read three project files, read-only, to tailor the ranking: `/home/user/keziahstory/tyreroll/js/audio/sfx.js`, `/home/user/keziahstory/tyreroll/js/main.js` and `/home/user/keziahstory/tyreroll-android/src/main/java/nz/storystars/tyreroll/MainActivity.kt`. Nothing was changed or run, so the code-based causes below are hypotheses from reading, not reproduced on a device.

## (a) Ranked likely causes of "sounds sometimes don't play", with fixes

**The classic autoplay lock is probably not the cause inside the APK.**
- `MainActivity.kt` already sets `mediaPlaybackRequiresUserGesture = false` (Android default is `true`; read).
- Chromium's `aw_settings.cc` maps that to `AutoplayPolicy::kNoUserGestureRequired`, and `AudioContext::AreAutoplayRequirementsFulfilled()` returns `true` for that policy (both read).
- Even at the default, WebView's `kUserGestureRequired` only gates Web Audio in cross-origin frames ("This policy only requires a gesture for cross-origin frames", read).
- Chrome proper is stricter: it requires document user activation, and a context created before a gesture starts `suspended` (Chrome blog mirror, read). That matters only if the game is ever run in a browser.

**1. The context leaves `running` and nothing resumes it until the next touch.**
- `sfx.js` drops every one-shot when `ctx.state !== 'running'` (`_live` / `_shot`).
- `resume()` is only called from `pointerdown`. There is no `statechange` listener, and `visibilitychange` / `tyreResume` call `mpResume()`, which does not touch audio.
- A run is 20–60 s with no touches, and the watching player never touches at all.
- States to handle: `suspended` and `interrupted` ("interrupted by an occurrence outside the control of the web app… the browser decides when to pause and unpause"; MDN, read). The intent-to-ship says `interrupted` shipped in M136 including WebView (snippet).
- In Chromium source (read), an interruption that ends auto-returns to `running` only if the context was running before. `resume()` during an interruption rejects its promise, and the code calls `this.ctx.resume()` with no `.catch`.
- Fix:
  - One `ensureRunning()` called from `ctx.onstatechange`, `visibilitychange` → visible, `pageshow` / `focus`, `window.tyreResume` (Activity `onResume`), incoming net events, and `pointerdown` + `pointerup` + `touchend` + `keydown`.
  - A throttled watchdog in the frame loop (about once a second when the document is visible).
  - Always `.catch()` the promise.
  - A debug overlay or counter showing `ctx.state`, `sampleRate`, `baseLatency`, `outputLatency`, dropped shots and swallowed exceptions, so affected players can report it.
- I could not find documentation of exactly which Android events (call, another app's audio, notification, `WebView.onPause()`) move a WebView context out of `running`. This is the best-supported hypothesis, not a confirmed mechanism.

**2. Sounds play but are inaudible on a phone speaker, and the compressor makes it worse.**
- Much of the synthesis sits below about 200 Hz:
  - rolling rumble: brown noise low-passed at 60–400 Hz, plus a 40–140 Hz tread oscillator;
  - `thud`: 90–130 Hz falling to 38 Hz;
  - `boom`: 70 Hz falling to 24 Hz at peak 0.9;
  - `bong` at 62–78 Hz and `tank` at 96 Hz.
- Android's own docs say phone speaker "acoustics are generally poor" (read). The precise cutoff is unverified (an informal Audiokinetic post is snippet only).
- That inaudible bass still drives the master compressor (threshold −14 dB, ratio 8, release 0.2 s), which then pulls down the audible content. This is my inference from the code.
- Fix: high-pass the master at about 120–150 Hz before the compressor, and redesign each sound so its identity lives in roughly 200 Hz–6 kHz (harmonic layers or a waveshaper on bass tones).

**3. Non-finite parameters throw and are swallowed.**
- Every method wraps its body in `try { } catch (_) {}`.
- A `NaN` intensity from physics passes through `clamp` as `NaN`, an AudioParam setter throws, and the sound vanishes silently. The clamp behaviour is from the code; that AudioParam setters throw on non-finite values is my recollection of the API.
- Fix: `Number.isFinite` guards and a counted, logged catch.

**4. The rate limiter and name-level de-duplication drop sounds.**
- `_rate(name, minGap)` discards repeats (0.4 s for `baa`), so simultaneous hits of the same type give one sound.
- Fix: a voice manager with per-sound polyphony (2–3), priorities and stealing instead of dropping.

**5. Synthesis work on the main thread at the moment of impact.**
- `twang` allocates a 1.4 s buffer and runs a Karplus-Strong loop per trigger. `crack` and `glass` create 15–30 nodes each. Events are scheduled only 5 ms ahead, so late frames clip or delay attacks.
- Fix: pre-render all one-shots into AudioBuffers at load with `OfflineAudioContext`. Adenot recommends this "freezing", and rendering at the context rate avoids per-voice resampling (read). Playback is then one buffer source plus one gain.

**6. Render-thread overload on low-end phones.**
- Chain reactions create dozens of oscillator, filter and gain voices at once, and `latencyHint: 'interactive'` asks for the smallest buffer ("lowest audio output latency possible without glitching", spec, read).
- Fix: cap at about 12–16 voices, and try `latencyHint: 'balanced'` or a numeric 0.04–0.06 s. Android output latency already ranged from 12.5 ms to 150 ms in Adenot's (old) notes, so impacts will not feel later.

**7. Device state.**
- Possible culprits: media volume at zero, output routed to a connected Bluetooth device, or the persisted mute flag (`tyreroll.muted` in localStorage).
- Android docs (read): with nothing playing, volume keys adjust music volume, but ringer volume before Android 9.
- Fix: call `setVolumeControlStream(AudioManager.STREAM_MUSIC)` in `onResume`, show the mute state on the HUD, and add a "test sound" button. Optionally expose media volume through the bridge.

**8. Audio focus.**
- On Android 12+ the system fades out apps that hold focus when another app requests it, and mutes them for incoming calls (read).
- Whether WebView requests focus for Web Audio is unverified. The old Chromium issue 429192 is snippet only. Current `audio_context.cc` registers the context as a media player with a volume multiplier (read), which suggests ducking can be applied.
- Fix is covered by cause 1.

**9. Constructor failure is permanent.**
- If `new AudioContext()` throws once, `ok = false` for the whole session.
- Fix: retry lazily on the next gesture.

**Two-player watcher hears almost nothing (from reading `main.js` `watchUpdate`).**
- The only audio driven for the ghost is `sfx.rolling(ghost.speed, 'pasture', air, R)`. There is no wind, no bounce thud, no award sounds and no surface type.
- Other one-shots come only from the local puppet's prop events.
- The rolling loop is mostly sub-200 Hz (cause 2), and the watcher never touches the screen (cause 1).
- Fix:
  - send or derive the audio events (landing intensity from airborne transitions, surface id, wind, awards);
  - make rolling audible on speakers;
  - resume the context on net events.

## (b) Recommended audio architecture

**Keep procedural and real-time** (continuous, parameter-driven, cheap):
- Rolling: 2–3 looped noise layers through band-pass filters, speed driving cutoff and gain, per-surface crossfade, and for gravel a granular layer of short filtered noise ticks at a rate proportional to speed.
- Wind: band-passed noise with frequency and gain driven by speed.
- Tread amplitude modulation.

**Design procedurally, pre-render at load:**
- Thuds, wood cracks, wire twang, boing, pops, glass, and the metal sounds. The existing `tin` / `bong` / `drum` are already modal synthesis (sums of decaying partials).
- Size: about 40 sounds × 2 variants × 0.6 s mono at 48 kHz float32 ≈ 9 MB RAM and 0 bytes of APK. The memory formula is frames × channels × 4 bytes (Adenot, read).

**Sample from files** (where synthesis reads as fake):
- Sheep, cow, dog and bird voices; an explosion layer; a crowd cheer; a countryside ambience bed; music.
- Format: Opus in Ogg or WebM, supported in Chrome since 33; MDN recommends at least 96 kbps for stereo (read). I did not verify `decodeAudioData` with Opus on a WebView device, so test it. Safari's Ogg Opus limits only matter for a web or iOS build.
- Size estimates (mine):

| Asset | Assumption | APK size |
|---|---|---|
| One-shots | 25 × about 1 s, 64 kbps mono | about 200 kB |
| Ambience loops | 2 × 20 s, 96 kbps | about 480 kB |
| Music stems | 4 × 16 s, 96 kbps | about 770 kB |
| Stingers | 5 × 2 s | about 120 kB |
| Total | | about 1.6–2.5 MB |

- Decoded RAM is the real cost: 4 stereo 16 s stems is about 25 MB, so keep loops short or mono.

**Mix chain:**
- Voices → buses (impacts, loops, ambience, music, UI) → master high-pass at about 120–150 Hz → compressor → destination.
- The compressor is "not too expensive" and adds a 6 ms look-ahead (Adenot, read).
- Duck music and ambience 6–9 dB on explosions and award stingers using `setTargetAtTime`.

**Voices and variation:**
- About 16 one-shot voices in total, 2–3 per sound, priority order explosion/award > impact > detail, stealing the oldest of the lowest priority.
- Variation by round-robin, pitch ±1–2 semitones and gain ±2 dB. These are common-practice values, not sourced.

**Spatial:**
- Use `StereoPannerNode` or `PannerNode` with `equalpower` ("rather cheap"). HRTF is "very expensive", with up to four convolvers for a moving stereo source (Adenot, read).
- The default distance model is `inverse` (MDN, read).
- Put the listener on the camera, and cull distant voices before starting them.
- Doppler was removed from the spec and browsers (snippet). If wanted for the plane or bees, do it by hand with `playbackRate`.

**Loudness:** about −16 to −18 LUFS integrated with −1 dBTP for mobile (Audiokinetic and Bridgett, snippet only).

**Music:**
- Vertical layering: 3–4 synced stems started at the same `ctx.currentTime`, with gains driven by speed and combo, plus stingers on big events. MDN's games-audio article describes splitting music into component loops and says Web Audio is "extremely good at keeping these parts in sync" (read).
- A generative sequencer over pre-rendered notes costs no size and has no licence risk.

**Native alternative:**
- SoundPool (read): pre-decodes to 16-bit PCM, 1 MB per sound (about 5.6 s at 44.1 kHz stereo), `maxStreams` with priority stealing, playback rate 0.5–2.0. It has no filters, buses or scheduling.
- Oboe (README, read): a C++ library that picks AAudio or OpenSL ES, tunes latency and works around device bugs. You would have to write your own mixer.
- Verdict: stay on Web Audio and fix lifecycle, pre-rendering and the speaker band. Revisit native only if on-device diagnostics show contexts that never run. I found no measured figure for bridge latency.

**AudioWorklet:** shipped in Chrome 66 and reported as supported on WebView (snippet). It is not needed for this design.

**Free samples and music:**
- Kenney: CC0, commercial use allowed (snippet of kenney.nl/support).
- Freesound: licence is per sound. CC0 has no conditions, CC-BY needs credit, CC-BY-NC is not usable in a sold game, and legacy Sampling+ is best avoided (forum snippets; the official FAQ was not read).
- Sonniss GDC bundles: royalty-free, commercial use, no attribution, no redistribution as-is, AI training prohibited (secondary snippets; the licence text was not read).
- OpenGameArt: per item (CC0, CC-BY, OGA-BY). Incompetech: CC-BY 4.0, credit required (snippets).

## (c) Game-feel additions, in priority order

Values without a source are my starting points to tune.

1. **Trauma-based camera shake** (Eiserloh, GDC 2016).
   - Model, from the Bevy example that states it follows the talk (read): trauma between 0 and 1 added per event, linear decay, shake = trauma² (the example uses exponent 2 and decay 0.5/s), offset = max × shake × smooth noise, applied to the render camera only. I did not read the talk itself.
   - My suggestion: decay 1.0–1.5/s, maximum 1.5–2° yaw and pitch and 2–3° roll, and map the existing `addShake(0.2…2.2)` values to trauma 0.1–1.

2. **Hit-stop.**
   - Secondary guides (snippets): light hits 2–4 frames (33–67 ms), medium 5–8 (83–133 ms), heavy 12–20 (200–333 ms), and more than 20 "feels like a bug". Street Fighter V uses 8, 12 and 15 frames. A Godot example uses 80 ms at time scale 0.05.
   - For this game: 40–60 ms on fast fence smashes, 80–120 ms on drums and sheds, time scale 0.05 rather than 0, a cooldown of at least 0.5 s, and audio and particles left running.
   - Nijman's talk includes "hit pause" (recreation checklist, snippet).

3. **Speed feel.**
   - Widen FOV with speed (55° up to about 65–70°, eased), pull the camera back, add a small trauma floor at top speed, and show speed lines above about 70% of top speed.
   - Racing developers cite FOV and shake as the main levers (snippets). No sourced degree values.

4. **Combo and score counting.**
   - Combo window about 2–2.5 s, multiplier with a timer ring, and a pitch ladder (+1 semitone per step).
   - Pop-ups scale-punch 1 → 1.4 → 1 in 150 ms; the total counts up over 0.4–0.8 s with rate-limited ticks. Unsourced common practice.

5. **Permanence and impact particles.**
   - Leave debris, skid and scorch marks and scattered hay for the whole run (pooled, about 300 instances).
   - Dust puff per landing scaled by impact; a 30–60 particle straw burst from bales.
   - Nijman lists "permanence" (handout and checklist snippets).

6. **Slow-motion on big air or explosions.**
   - Time scale 0.3–0.5 for 0.5–1 s, with audio pitched down and low-passed, at most once every few seconds.
   - Nijman's list ends with slow motion (snippet).

7. **Camera anticipation and follow-through.**
   - Pull in 5–10% while aiming, FOV punch of +5° on release, a spring dip on landing, and velocity look-ahead.
   - Nijman: "camera lerp", and a Nuclear Throne camera kick of 6 px plus 4 shake per pistol shot (snippet).

8. **Near-miss reward.**
   - Passing within about 1–1.5 tyre radii of an animal, drum or shed at speed gives a "Close shave" bonus, a whoosh and a light tick. Unsourced.

9. **Squash and stretch.**
   - On impact, squash to 0.75–0.85 along the contact normal and stretch 1.1–1.15 across it, springing back in 120–200 ms. Unsourced values.

10. **Best-moment replay.**
    - Keep a ring buffer of transforms at 30 Hz (about 70 kB per run) and replay 3–4 s around the top-scoring moment at 0.4× speed from a side camera. My suggestion.

- Jonasson and Purho's "Juice It or Lose It" and Swink's "Game Feel" are confirmed only at title and definition level (snippets); I could not read their technique lists.

## (d) Haptics recommendation

**`navigator.vibrate` in WebView (Chromium source, read):**
- Needs sticky user activation and a visible page.
- At most 99 pattern entries and 10 s per vibration.
- The Android backend vibrates only if the app holds `android.permission.VIBRATE` and the ringer mode is not silent. Otherwise it logs "Failed to use vibrate API, requires VIBRATE permission."
- It calls the legacy `Vibrator.vibrate(ms)` with no amplitude control. Android's guidance says to avoid legacy one-shots because they feel buzzy, and "given the choice of buzzy haptics or no haptics… choose no haptics" (read).

**Recommendation: a native bridge next to the existing `TyreNet` one.** Declare the VIBRATE permission, then:
- **API 30+:** `VibrationEffect.startComposition()` primitives (THUD, CLICK, TICK, LOW_TICK, QUICK_RISE, QUICK_FALL), guarded by `areAllPrimitivesSupported`. A composition has no automatic fallback, and one unsupported primitive silences the whole effect (read).
- **API 29+:** predefined effects (`EFFECT_CLICK`, `EFFECT_HEAVY_CLICK`, `EFFECT_TICK`), which have a platform fallback (read).
- **Below that:** nothing.
- `web.isHapticFeedbackEnabled = false` is set on the WebView, so do not rely on `performHapticFeedback` on that view.

**Design numbers (Android docs, read):**
- Scales of 0.5, 0.7 and 1.0 for low, medium and high; use ratios of at least 1.4 so differences are felt.
- Gaps of at least 50 ms between primitives; 5–10 ms is imperceptible.
- A good click is 10–20 ms, and actuators ring a further 20–50 ms.
- Check `hasAmplitudeControl()`.
- Frequent events should be "very subtle"; "less is more".
- Keep haptics in sync with sound and visuals.

**Suggested mapping (mine):**

| Event | Effect |
|---|---|
| Landing | THUD scaled by impact, with a minimum-impact threshold and at least 80–100 ms between events |
| Wire | TICK |
| Wood | CLICK at 0.7 |
| Drum | CLICK at 1.0 |
| Explosion | THUD at 1.0 |
| Flick release | CLICK scaled by power |
| Personal best | QUICK_RISE then CLICK |

- No continuous rolling rumble; cap at about 4–5 events a second.
- Provide a settings toggle, and honour the system `HAPTIC_FEEDBACK_ENABLED` setting.

## Comfort and accessibility

- Xbox Accessibility Guideline 117 (snippet): avoid, or allow disabling, camera shake, bobbing and motion blur, and offer adjustable FOV. Halo Infinite offers 0–100% sliders for screen shake and speed lines.
- Game Accessibility Guidelines say much the same (snippet).
- Settings to offer:
  - screen shake slider 0–100%;
  - speed/FOV effects on or off;
  - slow-mo and hit-stop on or off;
  - speed lines on or off;
  - reduced flashes;
  - vibration on or off;
  - separate Music, SFX and Ambience volumes;
  - a visible mute control.

## (e) Sources

**Read:**
- https://developer.android.com/reference/android/webkit/WebSettings
- https://developer.android.com/reference/android/webkit/WebView (first part only)
- https://developer.android.com/reference/android/media/SoundPool
- https://developer.android.com/ndk/guides/audio/audio-latency
- https://developer.android.com/media/optimize/audio-focus
- https://developer.android.com/media/platform/output
- https://developer.android.com/develop/ui/views/haptics/haptics-principles
- https://developer.android.com/develop/ui/views/haptics/haptics-apis
- https://developer.android.com/develop/ui/views/haptics/custom-haptic-effects
- https://raw.githubusercontent.com/chromium/chromium/main/android_webview/browser/aw_settings.cc
- https://raw.githubusercontent.com/chromium/chromium/main/third_party/blink/renderer/modules/webaudio/audio_context.cc
- https://raw.githubusercontent.com/chromium/chromium/main/third_party/blink/renderer/modules/vibration/vibration_controller.cc
- https://raw.githubusercontent.com/chromium/chromium/main/services/device/vibration/android/java/src/org/chromium/device/vibration/VibrationManagerAndroid.java
- https://raw.githubusercontent.com/chromium/chromium/main/android_webview/docs/web-platform-compatibility.md
- https://raw.githubusercontent.com/GoogleChrome/developer.chrome.com/main/site/en/blog/autoplay/index.md
- https://raw.githubusercontent.com/WebAudio/web-audio-api/main/index.bs (first 100k characters only)
- https://raw.githubusercontent.com/padenot/web-audio-perf/gh-pages/index.html
- https://raw.githubusercontent.com/google/oboe/main/README.md
- https://raw.githubusercontent.com/bevyengine/bevy/main/examples/camera/2d_screen_shake.rs
- MDN sources under https://raw.githubusercontent.com/mdn/content/main/files/en-us/ :
  - `web/api/baseaudiocontext/state/index.md`
  - `web/api/web_audio_api/best_practices/index.md`
  - `web/api/navigator/vibrate/index.md`
  - `web/api/pannernode/index.md`
  - `web/api/audiocontext/outputlatency/index.md`
  - `web/media/guides/formats/audio_codecs/index.md`
  - `games/techniques/audio_for_web_games/index.md`

**Search snippet only:**
- Interrupted state: https://groups.google.com/a/chromium.org/g/blink-dev/c/iNj-OIZ1T3Q and https://mid.mail-archive.com/blink-dev@chromium.org/msg13221.html
- WebView audio focus: https://groups.google.com/a/chromium.org/g/chromium-bugs/c/KwRhlCcCS4s
- Doppler removal: https://groups.google.com/a/chromium.org/g/blink-dev/c/-1SI1GoHYO8 and https://bugzil.la/1148354
- AudioWorklet: https://caniuse.com/mdn-api_audioworklet and https://groups.google.com/a/chromium.org/g/blink-dev/c/dEsseBBMbs4/m/rvdT2wK4BQAJ
- Profiling and `latencyHint`: https://web.dev/articles/profiling-web-audio-apps-in-chrome
- Licences: https://kenney.nl/support ; https://freesound.org/forum/legal-help-and-attribution-questions/5025/22389 ; https://gamefromscratch.com/sonniss-27-5gb-sound-effect-giveaway-at-gdc-2024/ ; https://opengameart.org/content/faq
- Loudness: https://audiokinetic.com/en/blog/loudness-and-frequency-response-on-popular-smart-phones ; https://audiomediainternational.com/mobile-loudness-an-adaptive-approach/
- Bluetooth latency: https://www.soundguys.com/android-bluetooth-latency-22732/ ; https://www.rtings.com/headphones/learn/sbc-aptx-which-bluetooth-codec-is-the-best
- Screenshake talk: https://gamedeveloper.com/design/vlambeer-co-founder-shares-advice-on-building-better-action-games ; https://dkliao.itch.io/the-art-of-screenshake-recreation/devlog/451576/quick-breakdown-of-all-the-effects
- Eiserloh: https://gdcvault.com/play/1023146/Math-for-Game-Programmers-Juicing
- Juice It or Lose It: https://gdcvault.com/play/1016487/Juice-It-or-Lose
- Hit-stop: https://uhiyama-lab.com/en/notes/godot/hit-feedback-hitstop/ ; https://ssbwiki.com/Hitlag
- Accessibility: https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/117 ; https://gameaccessibilityguidelines.com/
- Game Feel: https://www.gamedeveloper.com/design/principles-of-virtual-sensation
- Sense of speed: https://www.operationsports.com/why-is-speed-so-hard-to-capture-in-racing-games/

## (f) What I could not verify

- Which Android events put a WebView AudioContext into `suspended` or `interrupted`, and whether `WebView.onPause()` stops Web Audio. I found no documentation, only the Chromium machinery.
- Whether WebView requests audio focus for Web Audio today.
- Whether the "initial autoplay restriction" in `audio_context.cc` (session restore) can apply in WebView.
- `decodeAudioData` with Opus, and AudioWorklet, on real WebView builds.
- The buffer sizes each `latencyHint` gives on Android.
- Bluetooth figures: the tests found (snippets) put ordinary codecs at about 150–480 ms; whether `outputLatency` reflects that is not documented.
- The phone-speaker low cutoff, LUFS targets, and the licence texts for Sonniss and Freesound.
- The original content and numbers of Nijman's, Jonasson and Purho's, Eiserloh's and Swink's work; all are secondary or snippet only.
- From memory, not fetched:
  - touch `pointerdown` not being an activation-triggering event in the HTML spec (activation arrives on `pointerup` / `touchend`);
  - the "Tale of Two Clocks" look-ahead scheduling pattern;
  - Android silent mode not muting the media stream.
- The Android haptics pages label `VibrationEffect.Builder` as "Android 16 (26Q4)". Check the API level before using it.
- JavaScript-bridge call latency: no figure found.

