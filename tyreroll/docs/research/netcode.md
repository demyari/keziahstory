> Research report written by a research agent on 2026-12-05 for the v1.16 plan. Kept as delivered.
> Each claim is marked by the report itself as read from the source or taken from a search snippet;
> nothing here was tested on a phone. Paths under `/tmp/...` were temporary and no longer exist.

# Netcode research report: smooth remote tyre, event replication, transport (checked 2026-12-05)

## 0. Things you should know first

- **Environment change.** The session's network allowlist only had Wikimedia hosts, so no source could be fetched. I proposed, and the user approved, adding 16 documentation hosts to the `keziahstory` environment: gafferongames.com, developer.valvesoftware.com, www.gabrielgambetta.com, developer.mozilla.org, developers.cloudflare.com, www.metered.ca, developer.chrome.com, www.w3.org, www.rfc-editor.org, v8.dev, tc39.es, developer.android.com, www.hivemq.com, www.emqx.com, rapier.rs, docs.oracle.com. They are stored on the environment and can be removed if not wanted.
- **Scratchpad collision.** The scratchpad is shared with another running agent. I briefly created `bin/get.sh` and `bin/h2t.py` there, names that agent also uses; its versions are in place now. I then worked only in `/tmp/claude-0/-home-user-keziahstory/0431afc1-d795-5d27-bf4d-df6a6832795b/scratchpad/netres_q7/`. If a sibling agent reported a failed fetch around 09:46, this is why.
- **No project files were changed.** I read the multiplayer code to ground the diagnosis; that turned up three causes the task description did not mention.

## (a) Why the current design stutters

Ranked by likely impact. "Code" means I read it in `/home/user/keziahstory/tyreroll/js/main.js` or `/home/user/keziahstory/tyreroll/js/net/internet.js`.

1. **Samples are timestamped on arrival, not by the sender (code, `ghostPush`, main.js:1022-1025).** Messages carry no time or sequence, and the receiver stamps `performance.now()`. Every millisecond of network jitter therefore becomes position error.
   - Two samples 80 ms apart in sim time that arrive 5 ms apart are played back in 5 ms, then the tyre stalls.
   - At 20 m/s, ±50 ms of jitter is ±1 m of error (my arithmetic).
   - Fiedler describes this hitching: "Packets are jittered. Some frames you receive two snapshot packets. Other frames you receive none."

2. **The playback delay moves with every packet (code, `ghostUpdate`, main.js:1043).** The render time is `now - clamp(1.9 × EMA(gap), 150, 600)`. One late packet changes the EMA, so the playback clock jumps backwards or forwards. A playout clock must advance smoothly and be corrected by gentle speed changes.

3. **The buffer is too small for the send rate.** Sends are every 0.08 s direct (12.5 Hz) and 0.12 s relayed (8.3 Hz), per `mpStream`, main.js:1073. That gives a delay of about 152 ms and 228 ms.
   - Fiedler's rule is 3× the send interval plus jitter: 350 ms at 10 Hz, 150 ms at 30 Hz, 85 ms at 60 Hz.
   - By that rule the game needs roughly 260 ms and 380 ms, so one late packet empties the buffer.
   - On underrun the code clamps `f` to 1: the tyre freezes, then jumps.

4. **The WebRTC channel is reliable and ordered (code, internet.js:393: `createDataChannel('game', { ordered: true })`).** With no `maxRetransmits` it is fully reliable (MDN: `ordered` defaults to true, `maxRetransmits` to null). The direct path therefore has the same head-of-line blocking as TCP: one lost packet holds back everything behind it, then delivers a burst.

5. **The relay path is TCP end to end (MQTT over WebSocket).** Fiedler: on loss TCP waits "at least round trip latency… commonly 2*RTT", and newer data queues behind the lost packet. Third-party tests of public brokers reported 200-400 ms and more of one-way delay (search snippet only, vantage-dependent). Bursts combined with cause 1 give the worst case.

6. **Wheel spin aliases (my analysis).** Slerp takes the shortest arc, which is only right if the wheel turns less than 180° between samples, i.e. v < π·R/Δt. For R = 0.35 m that is about 49 km/h direct and 33 km/h relayed. Above that the ghost wheel appears to spin backwards or flicker.

7. **Linear position interpolation at 8-12 Hz.** Fiedler calls the result "subtle position jitter… your brain detecting 1st order discontinuity". Bounces are also cut off: at 10 m/s vertical speed the turn-around can be up to 0.4 m off the ground (my arithmetic).

8. **Sends are driven by accumulated frame `dt`.** Sample spacing wobbles with frame rate, which is invisible to the receiver because there are no timestamps.

9. **Why sounds and knocked objects are inconsistent (code, `watchUpdate`, main.js:985-990).** The watcher drags a local "puppet" body along the interpolated path, with velocity obtained by differencing jittery positions, and lets its own props react. Only hoop hits and boosts are sent as events. Impacts, explosions and prop knocks are never transmitted, so the watcher sees whatever its own approximate re-collision produces. The puppet is only created in turn-taking mode.

## (b) Recommended target design

Because the watcher never interacts with the other tyre, latency is almost free; buy smoothness with buffer.

**Timeline**
- Stamp every state sample with the sender's 60 Hz physics tick. Fiedler: the sequence number "can work double duty as the frame number".
- Sample inside the fixed-step loop, every Nth tick, not from the frame `dt` accumulator.
- Receiver: insert by tick, drop duplicates, keep about 1 s.

**Playout clock (no wall-clock sync needed)**
- For each packet compute `offset = localRecvMs − tick × 16.667`.
- `base` = the minimum offset over the last ~10 s; `jitter = offset − base`.
- Smooth jitter with the RTP estimator: `J += (|D| − J)/16` (RFC 3550).
- Target delay = 2 × send interval + 2 × jitter + one frame. This is the same shape as Mirror's dynamic adjustment, which uses (interval + jitter standard deviation)/interval + 1 intervals.
- Run playback at ×1.02 when too far behind and ×0.96 when the buffer is running dry, with thresholds of ±1 send interval. These are Mirror's defaults.
- Hard re-sync only if the drift exceeds the buffer delay.
- If `offset` jumps by more than 500 ms (the sender was paused), re-baseline.

**Numbers per transport**

| | Direct or TURN (UDP-like) | MQTT relay (TCP) |
|---|---|---|
| Send rate | 30 Hz (every 2nd tick) | 15 Hz (every 4th tick) |
| Initial delay | 150 ms | 400 ms |
| Delay clamp | 100-300 ms | 250-1000 ms |
| Extrapolation when dry | up to 100 ms, then hold | up to 100 ms, then hold |

Fiedler on extrapolation: it "doesn't work very well for rigid bodies"; 50-250 ms is acceptable only for mostly linear motion.

**Interpolation**
- Position: cubic Hermite using the sent velocity (Fiedler: at 10 Hz this removed the artifacts). At 30 Hz and above linear is acceptable.
- Clamp the result to terrain height + radius, since the watcher has the same terrain.
- Send an extra sample on impact ticks with an `impact` flag, and do not spline across it; otherwise Hermite overshoots through a bounce.
- While an `airborne` flag is set, use the exact ballistic arc.
- Orientation: send angular velocity. Rotate `q0` by `ω0·t`, then slerp only the small remaining correction towards `q1`. This removes the aliasing at any speed.

**State message: binary, about 36 bytes** (versus roughly 105 bytes of JSON before the relay's envelope and AES-GCM; my estimate)

| Field | Encoding | Bytes |
|---|---|---|
| type | u8 | 1 |
| flags (airborne, impact, onFire, atRest, aiming) | u8 | 1 |
| tick | u16, wrap-aware | 2 |
| position | 3 × float32 | 12 |
| linear velocity | 3 × int16 at 1/256 m/s | 6 |
| orientation | smallest-three, 2 + 3×10 bits | 4 |
| angular velocity | 3 × int16 at 1/128 rad/s | 6 |
| distance, score | u16, u16 | 4 |

Fiedler's reference precisions for visual-only state: 9 bits per quaternion component, about 2 mm for position, 1/32 m/s for velocity. Delta compression is not worth it for one object.

**Channels**
- `state`: `{ ordered: false, maxRetransmits: 0, negotiated: true, id: 1 }`, `binaryType = 'arraybuffer'`. RFC 8831: zero retransmissions plus unordered delivery "provides a UDP-like service", and it lists real-time game state as the use case.
- `events`: `{ ordered: true, negotiated: true, id: 2 }`, reliable. Keep messages small, because both channels share one SCTP association.
- Check `bufferedAmount` before sending state and skip the sample if it is backing up.

**Events**
- Send `{ kind, tick, propId, contact point, impulse or strength }` reliably for impacts, explosions, prop knocks, hoop hits and boosts.
- The watcher queues each event and fires it when its playback time reaches `event.tick`. The buffer delay means events normally arrive early, so sound and visuals line up with the interpolated tyre.
- If an event is late, still apply state changes (prop knocked, object destroyed) but skip sounds older than about 250 ms.
- Props: the phone whose tyre hit the prop is the authority. Cheapest version: the watcher applies the same impulse to its local prop, and gets a reliable "settled pose" when it comes to rest, blended over about 0.3 s.
- In simultaneous mode use Fiedler's authority rule: the last player to interact owns the object, with a per-object authority sequence number.
- Stop driving props from the puppet once events exist.

**Clock sync**
- Only needed for the simultaneous "GO" and for latency display.
- Ping/pong with four timestamps: offset = ((T2−T1)+(T3−T4))/2, delay = (T4−T1)−(T3−T2) (RFC 5905).
- Take 5-8 samples, keep the one with the lowest delay, repeat every few seconds.
- Use `performance.now()`: it is monotonic, with 100 µs resolution.

**Hidden page**
- When hidden, `requestAnimationFrame` is not called at all, and timers run at most once a second. Having WebRTC in use only avoids the once-a-minute tier.
- Android `WebView.onPause()` does not pause JavaScript; `pauseTimers()` pauses timers for all WebViews.
- So: on `visibilitychange` to hidden, send a reliable "paused" event and have the watcher show "paused" instead of extrapolating. Keep a 1 Hz keep-alive on `setInterval`.

## (c) Options, cheapest to most ambitious

| # | Option | Effort | Expected benefit | Risks |
|---|---|---|---|---|
| 1 | Sender tick in every state message; stable playout clock; larger buffer; hold or catch up instead of jumping | Hours | Largest single win, on both transports | Low |
| 2 | Separate unordered, no-retransmit channel for state | Hours | Removes loss stalls on direct links | Low; needs sequence handling (comes with 1) |
| 3 | Sample in the fixed step at 20-30 Hz; send velocity and angular velocity; Hermite, spin-aware rotation, terrain clamp | Half a day | Smooth arcs, correct wheel spin, smaller buffer | Overshoot at bounces unless impact samples are flagged |
| 4 | Binary encoding | Half to one day | 3-4× smaller, less garbage and CPU, makes 30 Hz cheap | Versioning between app builds |
| 5 | Reliable timestamped events for impacts, explosions and prop knocks | About a day | Directly fixes "doesn't hear or see" | Props need stable ids from the seed; final poses approximate |
| 6 | Adaptive jitter buffer with speed nudging, ping-based clock sync, on-screen net stats | About a day | Robust on poor networks; makes tuning measurable | Tuning |
| 7 | TURN fallback, so a failed hole punch still gets UDP-like delivery; MQTT kept for signalling only | 1-2 days | Large for players now on the relay | Needs an account and a small endpoint to mint credentials; TURN over TCP still blocks |
| 7b | Own WebSocket relay on Cloudflare Durable Objects | 1-2 days | Dedicated and nearby, but still TCP | Daily free-plan caps |
| 8 | Deterministic replay with state corrections | 3-10 days | Perfect smoothness; impacts, sounds and knocks come for free; almost no bandwidth, so even MQTT looks fine | Hidden nondeterminism (below); CPU for two sims in simultaneous mode |
| 9 | Full lockstep, a WebTransport server, or shared-prop authority | Weeks | Little beyond 8 | Not recommended |

Do 1-5 first. They address every reported complaint without new infrastructure.

**Free relay facts for options 7 and 7b (providers' own pages, read 2026-12-05 unless marked)**
- **Cloudflare Realtime TURN:** $0.05 per GB of egress, first 1,000 GB each month free, shared with their SFU. STUN is free. Credentials are minted server-side from a secret key and last at most 48 hours, so a small endpoint is needed (a free Worker would do). Their TURN overview page words it differently ("free of charge when used together with the Realtime SFU. Otherwise $0.05/GB"); the pricing and FAQ pages state the 1,000 GB.
- **Metered / Open Relay:** their own pages disagree. The Open Relay page says "20 GB of free TURN Usage every month"; the pricing pages say the free trial is 500 MB a month, hard-capped. Treat the limit as unresolved until checked in a dashboard.
- **ExpressTURN:** 1 TB a month free, from a search snippet only.
- **Self-hosted coturn on Oracle Always Free:** two AMD micro VMs (1/8 OCPU, 1 GB) plus Arm capacity "equivalent to 2 OCPUs and 12 GB"; idle instances may be reclaimed.
- **Durable Objects free plan:** 100,000 requests a day, with incoming WebSocket messages billed at 20:1 (so about 2 million messages a day), and 13,000 GB-s a day of duration (about 28 hours of an active object, my arithmetic).
- **WebTransport:** supported in Android WebView and Chrome Android from 97, iOS Safari from 26.4 (MDN compat data 8.1.12, dated 2026-12-03). It needs an HTTP/3 server, and I found no free serverless host for one.
- **Public brokers:** HiveMQ says its public broker is "not intended for private or production data"; EMQX warns "All messages are visible to other users."

**Option 8 in detail: deterministic replay**

Why it fits: the input is one throw plus rare boosts, the sim already steps at a fixed 1/60, and a puppet body already exists.

Design:
- Send throw parameters and boost ticks reliably. The watcher re-simulates 300-500 ms behind.
- The sender also streams state at 5-10 Hz. If the watcher's state at that tick differs beyond a threshold, snap the physics state and hide the pop with a decaying visual offset. Fiedler: "snap the physics state hard"; smoothing factor 0.95 per frame for errors under 25 cm, 0.85 above 1 m.
- At handshake, exchange a hash of a short headless test sim plus sample `Math.sin/cos/pow/atan2` outputs. If they differ, fall back to snapshot mode.

What breaks determinism in JavaScript:
- **Transcendental functions.** ECMAScript leaves sin, cos, tan, atan2, exp, log, pow, hypot and others "implementation-approximated". V8's implementation has changed over time: its current source routes them to LLVM-libc (read at HEAD), having earlier used an fdlibm port and then glibc-derived sin/cos (snippets). A 2026 bug report found `Math.sqrt` matching but `Math.sin/cos` differing between V8 11.3 and 14.9 (snippet).
- **Two Android WebViews** are therefore only safe if they are on the same WebView version. That is usual with auto-update but not guaranteed.
- **What is safe.** `+ − × ÷` and `Math.sqrt` are not in the spec's approximated list, and `Math.fround` and Float32Array storage are exactly specified. A sim using only those, plus its own sin/cos/atan2 built from arithmetic, is deterministic on any conforming engine. Rapier's documentation makes the same point.
- **Also audit:** `Math.random`, anything time-based, variable `dt` (the puppet currently steps with frame `dt`), quality settings that change the prop set, terrain generation that uses transcendentals, Three.js helpers (slerp and axis-angle call `Math.sin/acos`), and object ordering carried over from earlier rounds.
- Fiedler's caution: "Floating point determinism across platforms is hard", which is why corrections are kept.

## (d) Sources

**Read (2026-12-05)**
- https://gafferongames.com/post/snapshot_interpolation/
- https://gafferongames.com/post/snapshot_compression/
- https://gafferongames.com/post/state_synchronization/
- https://gafferongames.com/post/deterministic_lockstep/
- https://gafferongames.com/post/floating_point_determinism/
- https://gafferongames.com/post/udp_vs_tcp/
- https://gafferongames.com/post/why_cant_i_send_udp_packets_from_a_browser/
- https://gafferongames.com/post/reliable_ordered_messages/
- https://gafferongames.com/post/networked_physics_in_virtual_reality/
- https://www.gabrielgambetta.com/entity-interpolation.html
- https://github.com/MirrorNetworking/Mirror — `SnapshotInterpolationSettings.cs` and `SnapshotInterpolation.cs` at commit ff17fbd
- https://github.com/v8/v8 — `src/base/ieee754.cc` at commit 2dd5fc5
- https://tc39.es/ecma262/multipage/numbers-and-dates.html
- https://rapier.rs/docs/user_guides/javascript/determinism/
- https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/createDataChannel
- https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Using_data_channels
- https://developer.mozilla.org/en-US/docs/Web/API/WebTransport_API
- https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API
- https://developer.mozilla.org/en-US/docs/Web/API/Window/setTimeout
- https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame
- https://developer.mozilla.org/en-US/docs/Web/API/Performance/now
- npm package `@mdn/browser-compat-data` 8.1.12
- https://www.rfc-editor.org/rfc/rfc8831.html
- https://www.rfc-editor.org/rfc/rfc5905.html
- https://www.rfc-editor.org/rfc/rfc3550.html
- https://www.metered.ca/docs/realtime-messaging/sdk-javascript/guides/data-channel-low-latency
- https://www.metered.ca/tools/openrelay/
- https://www.metered.ca/stun-turn
- https://www.metered.ca/pricing
- https://developers.cloudflare.com/realtime/turn/
- https://developers.cloudflare.com/realtime/turn/faq/
- https://developers.cloudflare.com/realtime/sfu/pricing/
- https://developers.cloudflare.com/realtime/turn/generate-credentials/
- https://developers.cloudflare.com/durable-objects/platform/pricing/
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/workers/platform/limits/
- https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm
- https://www.hivemq.com/mqtt/public-mqtt-broker/
- https://www.emqx.com/en/mqtt/public-mqtt5-broker
- https://developer.chrome.com/blog/timer-throttling-in-chrome-88
- https://developer.chrome.com/blog/background_tabs
- https://developer.android.com/reference/android/webkit/WebView

**From search snippet only**
- https://developer.valvesoftware.com/wiki/Source_Multiplayer_Networking — 20 snapshots a second, 100 ms interpolation so one lost snapshot still leaves two. The site is behind a bot wall.
- https://gdcvault.com/play/1024001 (Overwatch) and https://www.gdcvault.com/play/1024972/ (Rocket League, 120 Hz fixed physics) — no netcode specifics retrieved.
- https://www.emqx.com/en/blog/popular-online-public-mqtt-brokers — broker delay figures.
- https://codeberg.org/perplexdotgg/bounce/issues/8 — JS physics diverging between V8 versions through `Math.sin/cos`.
- https://bugzilla.mozilla.org/show_bug.cgi?id=1823880 and an openSUSE packaging patch — V8's move to glibc trig.
- https://www.expressturn.com/ — free tier.
- A workerd WebTransport tracking issue (mirrored at vat.pages.dev/cloudflare/workerd/issues/6451) — Workers cannot accept WebTransport.
- https://issues.apache.org/jira/browse/CB-11291 and Chromium blink-dev threads — background timers in WebView apps capped at once a second.
- https://mirror-networking.gitbook.io/docs/manual/components/network-transform/snapshot-interpolation — the docs recommend a multiplier of 3; the source default I read is 2.
- https://web.dev/articles/webrtc-datachannels

## (e) Not verified

- The Valve article itself, and whether its extrapolation cap is 0.25 s.
- Any numbers from the Overwatch and Rocket League talks.
- Whether Cloudflare TURN needs a payment method on file to use the free 1,000 GB.
- Which Metered free limit applies (20 GB or 500 MB).
- ExpressTURN's terms, and Oracle's free egress allowance.
- Rate limits and current latency of the specific public brokers the game uses; this needs measuring from real phones.
- Exactly how Android System WebView treats timers and visibility when the host activity is backgrounded. This depends on the wrapper app's `onPause` and `pauseTimers` calls and should be tested on a device.
- Whether 32-bit and 64-bit WebView builds of the same version give identical transcendental results, and which Chrome versions changed the trig implementation.
- That `**` is as loosely specified as `Math.pow` (I read only the `Math` section).
- Per-packet overhead and the retransmission timeout of Chromium's SCTP; my bandwidth estimate (about 3-4 kB/s each way at 30 Hz) is approximate.
- That NTP's filter picks the lowest-delay sample: I read the offset and delay formulas, not that section.
- TURN over TCP or TLS reintroducing blocking is standard reasoning, not quoted from a source.
- Other free WebSocket hosts (Supabase, Ably, Deno Deploy and similar) were not checked.
- The spin-aliasing thresholds, JSON size and bounce-error figures are my own calculations from the code and assume a tyre radius of about 0.35 m.
- I did not read the game's LAN transport (`js/net/transport.js`) in detail.
