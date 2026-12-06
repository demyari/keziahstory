# Tyre Roll v1.16: research and plan

Written 5 December 2026, against v1.15 (commit `4a3ac32`). **Building has started**: section 0 says what is built,
how it was checked, and what only your phone can tell us. **The first v1.16 build (1.16, build 17) went out on
6 December 2026 at your say-so**: it holds step 1 of section 7 and the parts of step 2 listed in section 0. The
diagnostics panel's first row says which build is installed. **1.16b (build 18) went out later the same day at your
say-so** ("Just publish and review after"): it adds the music and the two-player recording described below. A second
independent review of the last two-player fixes was still running when it was published; anything it finds goes in
the next build.

## 0. What is built so far

Words used below: **OBSERVED** = I ran it and saw the result. **NOT VERIFIED** = it could not be checked from here,
with the reason. Nothing here has been seen on a real phone.

| Area | Built | OBSERVED | NOT VERIFIED (what to try on the phone) |
|---|---|---|---|
| Rules and skills | `CLAUDE.md` (22 rules) at the top of the repository; 23 third-party skills under `.claude/skills/`, each read line by line and given a note saying where it does not fit this game; this project's own `tyreroll-verify` skill; `.claude/THIRD_PARTY_SKILLS.md` lists sources, licences and what was rejected and why. | The skills load in a session and were used for the work below. | Whether they make the game better. Nobody has measured that for any such file (section 3). |
| Checking tools | `tools/capture.cjs` (screenshots of every screen, a repeatable run, a phone-size sweep that flags small buttons), `tools/audio-check.cjs` (measures each sound), `tools/net-check.mjs` (simulated links), `tools/mp-check.cjs` (two real pages playing each other over a bad link), `tools/rtc-check.cjs` (a real WebRTC link between two pages). | All run here. The repeatable run gives the same positions and score every time. | Frame rate and feel: headless Chromium draws in software. |
| Sound (5.2 steps 1 to 3) | The sound engine is restarted on every kind of touch, when the app comes back, when a network message arrives, and by a once-a-second watchdog. A sound asked for while the engine is stopped waits up to 0.3 s instead of being thrown away. Lost sounds are counted. A fault where the very first sound after start-up was always dropped is fixed. Bass below 130 Hz is cut before the compressor; low tones get harmonics a phone speaker can play. Volume keys control media volume. | 13 tests, each seen failing first. Measured by rendering each sound: the part above 200 Hz is louder by 4 to 12 dB for the rolling, thud, thump, explosion, cave and plane sounds; nothing clips. | Whether you can hear the difference on the phone's speaker, and whether sound now survives a notification, a call or switching apps. Try: start a run, pull down the notification shade, come back: the rolling sound should return within a second. |
| Sound (5.2 steps 4 and 5) | Every one-shot sound is now a recipe that is rendered once into memory (30 at start-up, the rest the first time each is used) and played from there through 16 voices; a sound not yet in memory is played the old way, so none is skipped. The same sound asked for several times at once plays up to three times, slightly apart and slightly different (five sheep used to make one bleat). When every voice is busy the oldest, least important sound is cut; an explosion or a score sound is never cut for a rustle. Sounds come from where they happened: quieter with distance, left or right of the camera; the ear stays within 8 m of the tyre so the hilltop camera does not make it silent. The diagnostics panel shows what is in memory and anything lost. | 13 new tests (the two fault fixes seen failing first) and 30 deliberate faults in the new code, each caught. In real Chromium: all 67 sounds render (5.8 MB at start-up in about 0.1 s here, 12.9 MB if every sound gets used), each starts and ends at rest, and each is within 3 dB of the old way of playing it; asking for a twang cost the main thread 0.4 ms (worst 2 ms) and now costs under 0.1 ms. In the real game with the camera 478 m from the tyre the ear was 8 m from it; 0 errors, 0 sounds lost. | What it sounds like, and whether left and right are right on your phone's speakers or headphones. How long rendering takes on the phone (the panel says: **Sounds kept in memory**). Try: hit a fence to one side of the screen with headphones on; roll into a mob of sheep. |
| Two-player: watching (5.1 A) | Every update carries the sender's clock, velocity and spin. The watcher draws a curve through them a little in the past, with a buffer sized by how uneven the link has been, and never jumps or runs backwards. The wheel turns from the sent spin rate. An update goes out at the moment of the throw and at every bounce. 30 updates a second on a direct link, 15 through the relay. | Table below. | Two phones on a real network. Try: a turns game on mobile data; the watched tyre should move evenly and its wheel should spin the right way at speed. |
| Two-player: hearing and seeing (5.1 C, first part) | Bounces, splashes, rim strikes and score awards are sent on the must-arrive path with the sender's clock and played when the watcher's picture reaches that moment: thud and dust at the landing, the score line, the award sound. The rolling sound uses the real surface; wind in the air. | In two pages over a bad link: every event the thrower sent was played by the watcher (22 of 22 on every link, none refused or too late), 29 sounds in a 12 s run where v1.15 played only the rolling loop. | What it sounds like. |
| Two-player: the same hill on both phones (5.1 C, second part) | Taking turns, the thrower's phone now tells the watcher's what its tyre touched (so wires twang and drums rock there too) and what broke: wires, posts, gates, trees, crates, explosions, squashed tents, toppled and jack-knifed things, animals. While watching, a phone no longer decides any breakage by itself. Animals near the tyre are led to where the thrower's phone has them. The second turn of a round therefore starts on the same wreckage on both phones. Their hits are still not scored for the watcher. | 17 tests and 37 deliberate faults in the new code, each caught. Two real pages over simulated links (good; 80 ms + 60 ms with 5% lost; 200 ms + 120 ms with 10% lost): the two hills ended with exactly the same things broken (up to 85 wires and 7 posts), also after a second turn thrown by the other page over the wreckage; nothing the thrower sent was refused; smoothness figures unchanged. Watcher's screen looked at: the thrower's score lines appear as things break. | Two phones on a real network. Try: a turns game; after the first throw both phones should show the same fences down. Since the review (below) fire, the plane and the balloon are told too. Not synced: how far loose things were knocked, how burning animals run about. In the both-at-once mode the hills are still separate. Try also: set something alight on your turn; it should burn on the other phone, and the other player should score nothing for it on theirs. The diagnostics panel has a row **Their hits on the hill felt / things broken / refused**: refused should be 0; and **Their events turned away / lost**: lost should be 0. |
| Two-player: direct link (5.1 B) | Set-up messages are repeated until answered and go through every broker; a failed or dropped link is tried again (four tries, counted from the last time it worked); positions travel on a second channel that never waits for a lost packet. | See "Direct link" below. | Whether two phones on two mobile networks can reach each other directly at all. Often they cannot without a relay server (5.1 E, needs your decision). |
| Diagnostics (5.8) | A panel on the title screen (also `?diag`): frames a second and the worst frame, game and drawing time, draw calls, detail level, graphics chip, sound engine state and lost sounds, link type, how far behind the watched picture is, direct-link state and the reason if it failed. A **Test sound** button, **Copy** (so you can paste it to me), and a one-line readout while playing. | See "Diagnostics" below. | This is the tool for everything else in this column: open it on the phone and tell me what it says. |
| 3D library (5.4 G1) | three.js upgraded from r170 to r187 (17 releases). Every one of the game's 43 shader changes now goes through a helper that reports, on screen and in the diagnostics panel, if the text it changes is no longer there; a test fails if any shader is patched without it. | Same fixed run, same seed, before and after: 0 errors, 0 warnings, every shader change applied; pictures differ by 0.0 to 0.2% of pixels except where grass and clouds move (the same as two runs of r170). 8 screens and 135 model close-ups looked at in pairs: same look. Real WebGL draw calls per frame counted underneath three.js: 277 on both. Losing and restoring the graphics context (what Android can do to a backgrounded app): the game draws again. | Speed on a phone. r187 changed how shadows are filtered (fewer samples a pixel); whether that is measurably faster on your phone needs the diagnostics panel's "Sending the picture to the chip" figure before and after. |
| Camera (5.3 item 1) | The camera follows the same way at any frame rate, and no longer flutters when frames are uneven (it used to trail a rolling tyre by a different distance at 30 and at 60 frames a second). A teleport out of a cave is a clean cut, and so is every start of the chase camera (after review, below). Shake is rebuilt: hits add up and fade over about half a second, light hits barely move the picture and heavy ones punch, it sways smoothly instead of jittering, it only turns the camera, and it is the same size on screen when the hilltop camera is zoomed in (the old shake could not be seen there). **Shake: full / half / off** button on the title screen, remembered; a phone set to reduce motion starts with it off. | 23 camera tests and 9 settings tests (14 and 5 before the review), the first 14 each seen failing against the old camera where it applied (old: 13 cm difference in trail between 30 and 150 frames a second, 9 mm flutter; new: under 1 mm). At 60 frames a second the new camera is within 0.1 m (chase) of where the old one was. In the real game: the button cycles and is stored, survives a reload, starts at off with reduced motion; full shake turned the view 1.1 degrees in the chase camera and left the tyre's position and rotation untouched; the view returned to rest; 0 errors. Title screen looked at. | How the shake feels: strength, length and speed are first guesses (`SHAKE` in `cameraRig.js`). Try a big explosion and a fence line in each camera; say if it is too much, too little or too slow. |
| Touch targets | Every button under 48 px raised to 48 (small buttons, back arrow, tabs, chips, toggles, sliders, chat). | The size sweep (below). | That they are comfortable to hit. |

**The watched tyre, old against new, in two real pages.** Two pages of the game play a turns game; the link between
them delays every position update, delays some much more, and loses some. Measured from the watcher's page against
the thrower's real tyre, over a 12 s run. "Old" is v1.15 with one test-only change (a switch to skip drawing, so
that both pages run at 60 frames a second here).

| Link (delay + extra, loss) | Build | Behind (ms) | Off path: typical / worst (m) | Lurch: worst, and 99 frames in 100 under (m) | Stalls | Frames drawn going backwards | Sounds the watcher played |
|---|---|---|---|---|---|---|---|
| Good (same Wi-Fi like): 15 ms + up to 20, 1% lost | new | 172 | 0.000 / 0.01 | 0.14 (0.05) | 0 | 0 | 29 |
|  | v1.15 | 190 | 0.005 / 0.13 | 1.07 (0.24) | 0 | 3 | rolling loop only (no counter in v1.15) |
| Fair: 60 ms + up to 50, 3% lost | new | 356 | 0.000 / 0.01 | 0.10 (0.04) | 0 | 0 | 29 |
|  | v1.15 | 254 | 0.005 / 0.76 | 2.09 (1.09) | 0 | 15 | rolling loop only (no counter in v1.15) |
| Poor: 80 ms + up to 60, 5% lost | new | 380 | 0.000 / 0.01 | 0.08 (0.04) | 0 | 0 | 29 |
|  | v1.15 | 281 | 0.005 / 1.97 | 2.07 (0.95) | 0 | 13 | rolling loop only (no counter in v1.15) |
| Relay-like: 150 ms + up to 200, 5% lost | new | 796 | 0.000 / 0.03 | 0.16 (0.05) | 0 | 0 | 29 |
|  | v1.15 | 445 | 0.007 / 8.95 | 8.67 (1.86) | 7 | 91 | rolling loop only (no counter in v1.15) |

(Run again after the review fixes below; the figures move a little from run to run and the picture is the same.)
Of the thrower's 22 or 23 events in each run none was dropped; the one to two not yet played when the 12 s ended
were still waiting for the delayed picture to reach them.

Both pages ran at 60 frames a second in every run, with no page errors. One moment in each run where the game
itself moves the tyre (into a cave and out of another) is left out of the lurch figure.

How to read it: *off path* is how far the drawn tyre is from where the real one went; *lurch* is the worst
single-frame jump along the path beyond the tyre's own movement; *backwards* is how many frames the tyre was drawn
going back along its own path. The price of the smoothness is delay: on a bad link the new picture is further
behind, on purpose, because for watching someone else's throw an even picture matters and a later one does not.
The same comparison in pure simulation (`tools/net-check.mjs`) also shows the wheel: v1.15 drew its turn wrong by
100 to 173 degrees a frame at 80 km/h (it appears to stand still or go backwards); the new code is within 3.

**Direct link.** `tools/rtc-check.cjs` joins two pages the way two phones join over the internet: through a
message broker (a local stand-in that loses 30% of what it is given), then a real WebRTC link between the pages.
OBSERVED in the last run: joined in 0.3 s; direct link up on both sides in 1.6 s; 187 position updates arrived on
the channel that never waits and none on the must-arrive channel; 6 of 6 events played. The direct link was then
cut five times, alternately from each side: each time the game noticed in under a second, carried on through the
relay, and was back on the direct link on both sides in 1.5 to 4.5 s; the three chat lines each side sent during
every cut all arrived, once each, in order. Both pages are on one machine, so this proves the set-up logic and the
channels, not that two phones behind two mobile networks can reach each other.

**A correction to section 4.1.** I wrote that straight lines between updates cut the tops off bounces (N2). When
measured, that error was about 1 cm. What made v1.15 look bad was timing: stamping updates with their arrival
time (N1), so the tyre lurched metres and stepped backwards, and the wheel (N3).

**Independent review, and what it changed.** Rule 5 says finished work is checked by a separate reviewer that is
given the code and not my conclusions. I did that with the first two-player commit. The reviewer wrote its own
proof scripts and found real faults that my own tests had passed over. All of these are now fixed, each with a
test that was seen to fail first:

| What the reviewer found | Fixed how | OBSERVED after the fix |
|---|---|---|
| Messages that must arrive (throw, done, chat, events) could be lost or overtake each other when the game switched between the direct link and the relay. | Each one is numbered and acknowledged, on both paths, and re-sent every half second until acknowledged; the receiver puts them back in order and ignores repeats. | Real WebRTC check: during each of 5 forced cuts both sides sent 3 chat lines; all arrived once each, in order. |
| The sender stamped updates with a clock that loses time whenever a frame takes longer than 50 ms. On a phone that hitches, the watcher's picture then waited for seconds. | The stamp is real time; a second number says how much game time passed, and the watcher draws by that. | Two pages with the thrower frozen for 300 ms every other second: frames spent waiting fell from 656 of 900 to 88 of 900 (the 88 are the freezes themselves), 7 mm off the real path. |
| After a dropped direct link the game still believed it was on it; failures were counted twice; a stale retry timer could fire. | Mode is set back to relay when the link drops; failures counted once from the last success; timers cleared. | Same check: 5 cuts, each back on the direct link in 1.5 to 4.5 s, on both sides. |
| Several of my tests could not fail (one compared a formula with itself). | Rewritten to compare the real code with the real physics, and checked by breaking the code on purpose 14 different ways: every break is caught by a test. | 460 moments of a real run compared: worst 9 mm and 2.1 degrees. |
| Only the first message said which version of the game it came from; a v1.15 phone joining a v1.16 phone would leave the watcher staring at an empty ramp. | Every message carries the version; one that does not is not acted on; a mismatch ends the game at once and says which phone needs the update. | Tests. Not tried with a real v1.15 phone. |
| A hostile or broken sender could flood the event list, stamp updates years ahead, or claim impossible speeds. | Each is bounded and counted. | Tests. |
| Diagnostics counters ran over all games. | Start again each round; updates thrown away as unusable and messages from another version are now shown and flagged. | Tests. |
| Two chat buttons were still under 48 px. | 48 px. | The size check and the pictures at 915x412 and 640x360. |
| The watcher's camera swept across the hill for half a second when the tyre came out of a cave; a hoop was marked and a boost shown before the watcher's delayed picture got there; the throw was heard before it was seen. | The camera jumps with the tyre (and is now moved after the tyre each frame, not before it); hoops, boosts and the throw sound wait for the picture. | Camera after a forced 85 m jump: looking 89 m away before, 0.7 m after. A boost: the news came 145 ms ahead of the picture and was acted on 8 ms after its moment. |

One fault I introduced while fixing these and caught only because I ran the real two-page check, not just the
tests: the version tag was first named `v`, the same name a tyre update uses for its velocity, so every update
was refused. The unit tests passed. It is now `pv`, with a test that sends a full update through and compares
every field. This is why rule 1 exists.

**A second review, of the fixes themselves.** The fixes above were new code, so they went to a second
independent reviewer. It found one real bug and several smaller things; all are fixed, test first:

| What the second reviewer found | Fixed how |
|---|---|
| Real hoop names contain a hyphen (`trig-t1`) and my new check only allowed letters and digits, so every hoop was still marked the moment the news arrived, not when the picture got there. My tests had used made-up names. | The check allows the real names; a test now sends every hoop of every spot (61) from one player to the other and into the queue. |
| If a must-arrive message went unacknowledged for 20 s it was quietly forgotten, and everything after it was then held back for ever on the other phone. | The game ends with "the other player is not answering" instead. Message numbers far ahead of the expected one are refused. |
| One of my link tests would have passed even if re-sends only went down the dead link. | Rewritten so the link is never reported dead: the re-send has to find the relay by itself. |
| Six guards in the playout code had no test (game time from the network that is text, backwards or racing; the bounce branch on a slow sender; a clock that jumps ahead). | Tests added. The playout code is now broken on purpose 21 ways and every break is caught by a named test. |
| Updates were stamped with the time the frame's code happened to start, which wobbles by a few ms against the time the game is stepped by. In simulation that made a steady 30 m/s tyre be drawn at 26 to 34 m/s. | Stamped with the frame's own timestamp. In two pages the 99th-percentile lurch went from about 5 cm to about 3 cm. On a phone: NOT VERIFIED. |
| The camera-jump flag could be left set and spent on the next round; the camera that watches their tyre after yours has stopped did not jump with a cave and trailed a frame. | The flag lasts one frame; that camera now follows in the right order and jumps. |
| Three far-future updates in a row took over the clock even if they disagreed wildly with each other. | They must agree within half a second. |

Left as they are, knowingly: the envelopes of the transport itself (acknowledgements, link set-up) carry no
version number, only the game messages inside them do (safe while `hello` travels in an unchanged format); and a
direct link that is dead but which the browser still reports as open swallows position updates until the browser
notices (must-arrive messages are rescued by the relay, positions are not).

**Reviews of the sound voices, the shared hill and the camera.** Each of those three pieces of work went to its own
independent reviewer, given the code and not my conclusions. Everything they found that was a real fault is fixed,
with a test seen failing first unless the table says otherwise.

*Sound (voices and the memory bank).*

| What the reviewer found | Fixed how |
|---|---|
| When Android closes the sound engine and the game makes a new one, start times were still on the old engine's clock: every sound was put off by the length of the session so far, the first sound after the remake was lost, and the silent unlock was not repeated. | Times are taken from the new engine; the unlock is repeated. |
| A sound played the old way (first use, or a phone that cannot render ahead) held one of the 16 voices and could not be cut, so a pile of long sounds could shut out a score sound or an explosion. | Sounds played the old way have their own count of 16; a big moment is always let through. |
| A score ding played the old way ignored its level's pitch. A voice taken from a sound that had not started yet kept that sound's left-right setting. Noise could run off the end of its 2 s recording. Renderings thrown away after a failure were still counted as in memory. | Each fixed. |
| My tests could not tell whether a sound from memory actually reached the loudspeaker: the pretend sound engine they ran on did not model connections or scheduled changes. | It now does. 19 new tests; 57 deliberate faults in the sound code, all 57 caught. |

Kept as they are, knowingly: several low sounds at the same moment come out 2 to 4 dB louder from memory than they
did the old way (each is shaped on its own before the shared compressor; the measured peak is 1.4 dB under full
scale); sounds whose recipe ignores how hard the hit was are now scaled down for soft hits; a far-away low sound
played the old way is about 3 dB louder than the same sound from memory (only on first use); the third copy of a
sound asked for three times at once can start up to 0.15 s late. NOT VERIFIED: what any of this sounds like on a
phone.

*The same hill on both phones.*

| What the reviewer found | Fixed how |
|---|---|
| The plane and the balloon were outside the scheme: each phone decided by itself whether the plane was hit, the plane flew on each phone's own clock, and the comparison of the two hills did not look at either. | The thrower's phone says where the plane is on its loop five times a second and says when it comes down (where, which way) and when the balloon pops or breaks loose. A watching phone decides none of it. Both are compared. |
| Fire was decided on each phone separately, so one phone could have a shed alight and the other not. | What catches fire is told: fire items, animals alight, animals roasted. A watching phone lights nothing by itself. Burnt things, charred things and roasted animals are compared. |
| When the list of waiting events was full, a new event that had to happen (a wire breaking) could be turned away to keep a thud. | Events that only decorate make way first; one that must happen is never turned away for one of those, and the list grows to eight times its size before anything that must happen is lost. Losses are counted and flagged in the diagnostics panel. |
| Which way a truck and trailer jack-knifed was a coin toss on each phone, and the coin was `Math.random` (rule 8). | The way is sent, and the toss uses the hill's seeded generator. |
| The second thrower scored for whatever the first thrower's fire went on to burn. | Fire lit by being told, and everything it spreads to, scores nothing; when the second thrower lets go, everything still burning is marked the same. |
| A touch so light that it rounded to nothing was still sent. Refused and lost events did not show in diagnostics. | Left out; shown. |
| A broken or hostile phone could claim touches anywhere on the map, or lead animals about anywhere. | A touch must be on the hill and within 20 m of where the watched tyre is drawn (tightened again by the second review, below); animals are led only within 120 m of it. Anything else is counted as refused and shows nothing. |
| An event from the previous round could arrive after the new round had started and be acted on. Touches were replayed even when no run was being watched. | Every event carries its round; one from another round is counted and ignored. Touches, animal places and the plane's place are acted on only while a run is being watched. |
| A direction pointing exactly along one axis was treated as "no direction given". | Fixed for posts, trees and toppled things. |

One finding was not real: "nothing limits how hard a replayed touch can push a loose thing". I wrote the test
first and it passed on the old code: loose things already have a top speed. The test stays; nothing was changed.

Not fixed, knowingly: burning animals run about
differently on each phone (what they set alight is told, so the damage still matches). Scorch marks and sparks are
drawn with unseeded randomness and so differ between the phones (looks only). The glue in `main.js` (holding the
second thrower's phone in "told" mode until they let go; sending the plane's place) has no unit test: it is covered
only by the two-page check.

OBSERVED: 19 tests for these findings (371 in the whole suite, all passing) and 64 deliberate faults in the new
code, all caught. Three were not caught at first; while adding tests for them I found that one of my own checks (a
burning tyre against an animal on a watching phone) could not fail, because the shove in it was too light to count
as a hit. It now has a contrast case that shows the same shove does set the animal alight on a phone playing alone.
Two real pages, with a new `--mayhem` option in `tools/mp-check.cjs` (on the thrower's page a gorse bush is set
alight, the plane is brought down and the balloon popped, through the game's own code): over a poor link (80 ms +
60 ms, 5% lost), with a second turn thrown by the other page, both hills ended the same: 4 wires then 6, 3 things
burnt (the fire spread to two more, on both pages), the plane and the balloon. Nothing refused, nothing lost, no
page errors. Just before the plane came down the two pages had it 8 m apart on its loop (the watcher's picture
runs about 0.4 s behind, on purpose). Over a bad link (200 ms + 120 ms, 10% lost) with a second turn: the same
hills, 84 of 84 events played. Smoothness is unchanged: worst lurch 0.08 to 0.18 m, no stalls, no frames drawn
going backwards. NOT VERIFIED: two phones on a real network, and what the watcher makes of a fire they did not start.

*A second review, of those fixes.* The fixes above (and the camera and settings fixes below) went to another
independent reviewer, again given the code and not my conclusions. It found nothing wrong in the camera, the
settings, the session code, the cleaning of network input or playing alone. In the shared hill it found four faults,
each of which it proved with a script, and I found a fifth of the same kind while testing the fixes:

| What the reviewer found | Fixed how |
|---|---|
| An explosion a phone was told about still lit whatever was near it on that phone, by itself. Things sit a little differently on the two phones, so the blast could reach different things (1 of the 31 explosive things on this hill showed it). | A told explosion lights nothing by itself; what caught is told, like every other fire. |
| The second thrower still scored for some of the first thrower's doing: a chain of explosions still on their fuses, things thrown by a blast, the fire started by the plane's wreck. | A thing blown up, pushed over or brought down by being told is marked "not yours", and so is whatever it throws, sets off, knocks off a stack or sets alight. When the second thrower lets go, everything still on a fuse, in the air, toppling or falling is marked the same. A thing your own tyre then hits is yours again. |
| (Mine, found while testing that.) A giant thing still toppling at the turn change flattened things and animals for the second thrower's score. | What it lands on scores nothing either. |
| A message could "fetch" an animal or a loose thing from 1.2 km away to beside the tyre, and by claiming to be late it could stretch the 20 m limit on touches to 260 m. | A thing more than 40 m from where the message puts it is refused. A late touch is checked against where the watched tyre was actually drawn at that time (the phone keeps the last few seconds of its path), not against a distance that grows with the lateness claimed. Nothing is felt more than 2 s late. |
| Two things on the hill were still decided by `Math.random` (rule 8): how long a fuse burns, and where things knocked off a stack go. | Both use the hill's seeded generator. |

OBSERVED: 13 more tests (32 for the two reviews of the shared hill, 384 in the whole suite, all passing) and 41
deliberate faults in the new code. Ten were seen to get past my tests at first. All ten were gaps in my tests, not
faults in the game, but closing them is how the toppling fault above was found. All 41 are caught now. Two real pages again
after the fixes: over a poor link (80 ms + 60 ms, 5% lost) with the fire, the plane, the balloon and a second turn,
both hills ended the same after each turn (4 wires then 6, 2 things burnt, the plane and the balloon), 9 touches
replayed, none refused, none lost, no page errors, worst lurch 0.08 m. Over a bad link (200 ms + 120 ms, 10% lost)
with a second turn: the same hills, 8 touches replayed, none refused, none lost, 85 of 86 events played when the
figures were read (none dropped), worst lurch 0.07 m, no stalls.

What that leaves, knowingly: a touch that arrives more than 2 s late is no longer felt on the watching phone (what
broke still arrives, so the hills still match; a wire would break without its twang). The code in `main.js` that
keeps the watched tyre's path and holds the second thrower's phone in "told" mode has no unit test; the two-page run
is its only check. NOT VERIFIED: any of this between two phones on a real network.

*A third review, of the second set of fixes (for 1.16b).* The "not yours" marking above was new code again, so it
went to a third independent reviewer. It proved four faults with scripts; all are fixed, each with a test that was
seen to fail first (the reviewer's own scenes, this time put through the game's real scoring, which is where my
earlier tests were blind: they checked that an event carried no award, not that it scored nothing):

| What the third reviewer found | Fixed how |
|---|---|
| The first thrower's toppling thing still scored for the second thrower when it landed on an animal: a sheep, cow or pig burst (150 to 250 points), and a bull or a person it only shoved scored as a hit. | An event marked "not yours" scores nothing however it would have been scored, and the burst and the shove carry that mark. The second thrower's own tyre hitting the same animal still scores. |
| Somebody running out of a portaloo the other player's blast or toppling thing knocked over paid 350; the last stump of a set knocked out by their toppling thing paid the 500 for the set. | Both carry the mark and pay nothing; they are still seen and heard. |
| The mark could withhold the second thrower's own score: a cow pat or puddle that was under the other player's fallen thing stayed "not yours" when their own tyre went through it; a blast overwrote whose a drum already on a fuse was (both ways); a thing nudged by the other player's blast and long at rest stayed "not yours" when the second thrower's own toppling thing landed on it. | The player's own tyre on a thing makes it theirs; a thing on a fuse keeps the owner of the blast that lit it; what a falling thing lands on takes the falling thing's owner, both ways. |
| A late touch was refused when the watched tyre had stood still between two drawn frames (the path check skipped a path of no length), and a touch a few milliseconds late could be refused in the frame the tyre came out of a cave. | Standing still counts as being there; a touch late by less than the allowed slack is also checked against where the tyre is drawn now. A touch half a second late and 80 m from anywhere the tyre was is still refused. |
| Where a burning tyre lights the grass, and for how long, came from `Math.random` (rule 8); animals that walk into it catch. | From a generator seeded by the hill. |

OBSERVED: 14 new tests (`tests/propsync-review3.test.mjs`), 12 of them seen failing before the fixes (the other two
close gaps in my tests: nothing was wrong in the game). 18 deliberate reversals of the fixes, one at a time: 17
caught at once, and one (the player's own tyre taking over an animal shoved in the same frame) got past, so a test
was added and it is caught now. Found on the way and fixed the same way (test first): a bull or a person that a
falling thing knocked while the tyre was burning anywhere on the hill caught fire as if the tyre had touched it;
now only the tyre's own touch does that. 447 tests pass. NOT VERIFIED: two phones on a real network; the two-page run has not been repeated
since these fixes (they change scoring and which late touches are accepted, not what breaks).

*The camera and the shake setting.*

| What the reviewer found | Fixed how |
|---|---|
| Changing to the chase camera, the throw, and the watcher's camera moving to the other tyre were half a cut: the position jumped (the chase camera is held within a few metres of the tyre) while the aim and the zoom went on easing for a second. | Starting to chase is one clean cut. The hilltop and drone cameras still glide. |
| The shake the game's events ask for could hardly be seen: the new shake squares its input, and the events were still giving the old small numbers (a fence post turned the view a twentieth of a degree). | Events now add shake itself; the numbers already in the game mean what they did (0.2 small, 0.5 medium, 1.2 and over full). |
| One frame with a tyre position that was not a number would have stayed in the smoothing for good. | That frame is skipped. |
| Shake faded by the game's capped frame time, so on a phone running under 20 frames a second it lasted longer than it should. | It fades by real time. In the page, at the 1.5 frames a second this machine draws: a full shake was gone in 4 frames, where the old sum gives 17. This is one line in the frame loop and has no unit test. |
| Something going off on the hill behind a menu shook the menu, and a run's shake carried on over the title screen. | Neither happens now; the shake button's own preview still shows. |
| The settings store wrote every setting whenever one was changed, so a default the player never touched (shake off for a phone asking for reduced motion) was frozen in for good; a setting named like a built-in property was accepted; an empty `?shake=` switched shake off. | Only what the player chose is stored; names are checked properly; empty is ignored. |
| The camera made about 290 bytes of throw-away numbers a frame (rule 10 says none). | 64 to 160 bytes a frame, none of it vectors or matrices; a test fails if one vector a frame comes back. Not zero: the JavaScript engine boxes a few numbers passed between functions. |
| Screenshots taken by the checking tool could be mid-shake, so the same moment was not the same picture. The row of small buttons on the title screen could not wrap on a narrow phone. | The tool runs with shake off unless asked. The row wraps. Looked at: the title screen at five phone sizes (one row, nothing cut off) and at 360 px wide (two rows). |

23 camera tests and 9 settings tests now; 22 deliberate faults in the camera and settings code, all caught (five
were not at first: two tests were added and one check that could never matter was removed). An honest limit: the
garbage test is a coarse guard. It did not fail on the old camera at the threshold it uses; what it has been seen
to catch is a vector made every frame. In the real game after these fixes: the shake button cycles, is stored and
survives a reload; a phone asking for reduced motion starts at off; the same fixed throw ends at the same position
and score as before the changes; 0 errors.

**Found, not fixed yet** (they belong to later steps):

- Fixed since this list was first written (looked at in pictures at five phone sizes, 0 errors): on a 640x360
  phone the five throw-style buttons were 44 px wide with their labels touching (now 48 or more, labels clear);
  the second hint ran under the LOFT slider (the hints now sit side by side); the garage's stat boxes cut their
  values short, at 780x360 too ("205 mm" showed as "20..."): the unit is now set smaller than the number, and all
  232 values the garage can show were measured to fit at four sizes.
- Partly fixed: the garage's tabs cut their sub-labels short ("Cast all..."). A sub-label may now take two lines
  inside the same 48 px tab ("Cast / alloy", looked at in a picture at 640x360). Measured with all 37 names a tab
  can show: 10 long ones are still cut at the end of the second line at 640x360 ("Forged aircraft wheel"), 3 at
  780x360, 1 at 915x412. Short names for the tabs belong to the UI redesign (5.7).
- The chat button sits on top of the aim hint ("...: straight") at the top left of the aim screen.
- Watching from the hilltop, the ramp fills the bottom third of the screen and the tyre is small. Same.

### Music (for 1.16b)

*What you asked for:* music before the roll and during it, changing with what happens, in the style of a
1990s arcade racer, and funny. *What is built:* two original tunes and seven short phrases, written as notes and
played by instruments made in code (nothing downloaded, nothing recorded, no tune taken from any game).

- **Before the roll, "Smoko"**: a slow oom-pah in A with a tuba, an organ going "pah", somebody whistling, a horse
  clip-clopping past and a jaw harp. All three layers on the title screen; the whistler drops out in the menus;
  only the rhythm while you aim.
- **During the roll, "Down the Hill"**: 150 beats a minute in E, slap bass, drums, a cheap organ, a kazoo for a
  lead with a brass section answering, and a "mayhem" layer of cowbell, tambourine, orchestra hits and sheep. It
  starts on a crash with drums, bass and kit; the organ, the kazoo and the mayhem layer come in as the tyre
  speeds up and things happen, and go out again when it calms down. The tune speeds up by up to 5% with the tyre
  (7% on fire). In the air the bottom drops out of it, and a long flight gets a slide whistle and lands on an
  orchestra hit; under water it is muffled. An explosion or a big score gets an orchestra hit in the chord of the
  moment and the tune dips under it; an animal gets the flock.
- **The end**: the tune winds down like a record with the power pulled, then a fanfare (a best, or a two-player
  win), "shave and a haircut" (an ordinary run) or a sad trombone (nothing scored, or a loss). Then the waiting
  tune comes back.
- **Watching the other player** plays the roll tune to their tyre's speed and to what their tyre does.
- **Music: full / half / off** on the title screen, stored. Off means none is made.

OBSERVED (real Chromium, `tools/music-check.cjs`): all 16 pieces render with no error; each layer is exactly as
long as its tune (307,200 and 460,800 samples) and none clicks where it loops; ten instruments measured on one
note are within 1.3 cents of it, except the sheep (+16, it wobbles on purpose) and the jaw harp (+8); 14.9 MB of
memory; a made-up 47 s run through the game's own music code and sound engine gave the layer changes, filters,
stingers and ending expected, 0 errors, loudness -20.4 LUFS for the music alone, compressor working 3% of the
time (and that was the explosion). OBSERVED in the game itself (headless, 915x412 and 640x360): the waiting tune
on the title screen with three layers, two in the menus, one while aiming; the roll tune from the throw, layers
coming in; the ending and the waiting tune after it; the Music button (48 px high, fits at 640x360) cycling full,
half (measured 7 dB quieter), off (silent, stored), full again; the diagnostics rows; 0 page errors. OBSERVED
with two pages over a bad link: the watcher's music plays the roll tune with the same layers as the thrower's.
447 tests passed at that point (47 of them for the music).

**After an independent review** (a separate reviewer, given the code and not my conclusions) eight faults were found
and fixed, each with a test that failed first (`tests/music-review.test.mjs`, 20 tests):

1. Orchestra hits and the flock were pitched for the tune at its written speed: with the tune playing 7% fast they
   came out more than a semitone flat. They are now told the tune's speed. OBSERVED: 0.3 and 0 cents off a tune at
   x1.07 (as first written they would be 117 flat).
2. A layer that came in late started at full strength in the middle of a fade (a click). It now fades in from
   nothing. OBSERVED: its first 10 ms are 24.5 dB below the same layer already playing; it is 0.02 ms from its place.
3. A flight of 1 to 2.5 s got the slide whistle but its landing hit could be refused for being too soon after it.
   The landing now always gets through.
4. Throwing again while the last ending was still ringing left the ending playing over the new roll. It is hushed.
5. The tune's speed fluttered between two values when the tyre's speed sat on a boundary. It now needs a real change.
6. Layers placed left or right were about 3 dB quieter than written (the placing costs that). Made up; the overall
   level was then turned down a little to stay where it was: -20.4 LUFS, true peak -1.9 dB, compressor busy 4%.
7. The whistler's last note of bars 1 and 5 was a semitone from the tuba's. Moved to a note of the chord.
8. With the page hidden and sound suspended, music commands were being saved up and all played on return. They are
   not saved while the sound clock is standing still.

Also from the review: watching, the music now goes under water when *their* tyre does (their phone says so: one
more flag in each update); both at once, the phone whose tyre stops first keeps the roll tune going for the tyre it
is still watching and both get the ending together (OBSERVED with two pages). 36 deliberate breaks of these fixes
were each caught by a test.

A limit left as it is, on purpose: the music is made at 24,000 samples a second and stretched to the phone's rate
by the browser, which leaves a faint copy of its top octave above 12 kHz (8 to 19 dB down, measured). Making it at
the full rate would cost about 15 MB more memory for something a phone speaker does not reproduce. Say if you hear
a fizz on headphones.

NOT VERIFIED, and only you can tell: **whether it is a good tune, whether it is funny, and whether the mix is
right**. I cannot hear. I have sent four listening files (and four new ones after the fixes above). Also not verified: on a real phone, how long the music
takes to be made at start-up (here 1.7 to 2.6 s on an idle page; while the title screen is being drawn in
software it took 25 to 30 s, which says nothing about a phone) and whether making it causes a visible hitch (the
longest piece of work on the page's own thread was 9 to 13 ms here; the diagnostics panel shows it as "longest
hold-up"); whether 15 MB more memory matters on your phone; how it sounds on the phone's speaker.

### Taking turns: the watcher plays a recording (for 1.16b)

Asked for after 1.16: "since it's turn based, just buffer the data so it still plays everything it's supposed to
for the other player, it'll just be behind a little bit". That is what it does now. Until this, the watcher's
picture tried to stay as close to live as the link allowed: after a stall it ran half as fast again to catch up, more
than 2.5 s adrift it jumped (skipping that much of the roll), thuds more than 0.4 s late were dropped, and when the
other tyre stopped the turn changed at once, cutting off whatever the picture had not shown yet.

Taking turns, the watcher's picture is now a recording:

- The thrower's phone sends its positions a few to a message, on the path that re-sends until it arrives: 30 a
  second phone to phone, 15 a second through the relay, three to a message either way. What happened to the tyre in
  that time (thuds, knocks, breakages, score lines) rides in the same message. So a relayed game sends about 5
  messages a second however busy the hill is.
- The watcher plays them 0.25 to 1 s behind (Wi-Fi 0.25, direct 0.35, relayed 0.7 at least; more when the link is
  uneven). If the link stalls, the picture waits on the last position it has, the pill reads "Their turn · waiting
  for their phone…", and when the data comes it carries on from where it stopped. It does not skip and does not race:
  it makes time up at 6% while the tyre is moving and quickly once nothing is.
- Every sound, score line, knock and breakage is played when the recording reaches its moment. None is dropped for
  being late, because the recording is never ahead of them.
- The distance and score on the watcher's screen belong to the moment being shown (they used to run ahead).
- "Your turn" and the scores wait until the recording has shown the tyre stop. If the other phone goes away the
  wait ends after the time the recording needed plus 3 s (30 s at the very most).
- Both at once is unchanged: there the two tyres are side by side and live matters more.
- Both phones need 1.16b (the message format changed; an older phone is told to update, as before).

OBSERVED (19 tests, `tests/buffered-watch.test.mjs`): with a 3 s stall the recording waited once, then no frame
covered more than 1.09 frames of the roll, it stayed within 0.25 m of the true path, and every thud was played within
two frames of its moment; the live picture given the same stall jumped more than 2 s in one frame, and dropped thuds.
OBSERVED with two real pages (`tools/mp-check.cjs`, which gained `--stall MS`):

| Link | Behind (typical) | Waits | Events played | Turn came after their tyre stopped | Hills the same | Errors |
|---|---|---|---|---|---|---|
| direct, 80 + 60 ms | 0.43 s | 0 | 101 of 101 | 0.5 s | yes | 0 |
| direct, same, dead for 3 s mid-roll | 0.35 s before, 2.8 s just after, 1.1 s by the end | 1 (2.6 s) | 326 of 326 | 1.4 s | yes | 0 |
| relayed, 200 + 120 ms, dead for 2 s, fire + plane + balloon, then a second turn | 0.7 s, 1.6 s after | 1 (1.1 s) | 148 of 148 | 1.0 s | yes, after both turns | 0 |

In the stalled runs nothing was skipped (no jump, nothing late, nothing lost) and the pill said so while it waited
(looked at: the text fits at 640x360). 466 tests passed at that point.

**After an independent review** (a separate reviewer, given the code and not my conclusions; it wrote programs that
showed each fault) one serious fault, two medium and three small ones were found and fixed, each with a test that
failed first (`tests/buffered-review.test.mjs`, 36 tests at that point):

1. *Serious: the round changing hands.* In a round where the host throws second, the host has the scores the
   moment its own tyre stops, while the other phone is still watching its recording of that go. The host could press
   "Again!" (and even throw) in that time: on the other phone the scores flashed past, the start of the new go was
   thrown away with the old recording, and it then sat on the launch view for the whole of the next go while its hill
   drifted out of step. **Now** each phone says when the scores are on its screen. The host's choice waits for the
   other phone (the card stays up and says "Waiting for the other phone to catch up…"; 35 s at the most), and if a
   new round still reaches a phone that has not shown the scores, that phone keeps it, whole and in order, until it
   has. Every update also says which round it belongs to, so a tyre lying where it stopped last round is never drawn
   in this one.
2. *The thrower's phone standing still.* If the thrower looked at another app for 5 s mid-roll, the recording
   played those 5 s out as a tyre creeping along, and stayed 4.6 s behind for the rest of the go. **Now** the
   recording can tell time in which their phone did nothing from slow going (each update says how much game time
   passed): the picture holds still, as their screen did, the pill says it is waiting, and when their phone comes
   back the recording carries on its usual distance behind. OBSERVED (in tests, same stream both ways): 257 ms
   behind after a 5 s stop and after a 15 s one, against 252 ms on an ordinary roll and 4,584 ms before the fix;
   nothing jumped over (largest move in one frame 0.44 m against 0.38 m ordinarily); a phone that hitches for 0.3,
   0.5 or 1 s every 2 s for 30 s ends 250 ms behind.
3. *What a relayed game costs the public brokers.* Each thud and knock was its own re-sent message, and the relay
   was being sent 30 positions a second where both-at-once sends 15: two to four times the traffic of 1.16. **Now**
   events ride with the positions and the relay is back to 15 a second (see the first point above).
4. *A slow thrower.* Messages were closed by count, so a phone at 12 frames a second sent one every 250 ms and the
   watcher kept running out. **Now** a message is also closed by time: at 12 frames a second one goes at least every
   170 ms, and a recording of such a phone did not wait once in 14 s (it waited 16 frames' worth before).
5. *Small things.* A "stopped" without a time could hold the turn back for nothing; the last update of a go shared
   its timestamp with the one before and was thrown away as a copy; if the other player left while you were still
   watching their go you got a single-player card instead of the scores; the "waiting for their phone" notice wiped
   your own score off the pill; the animals' and the plane's places within one message were queued newest first.
6. *Tests that were missing.* Five behaviours nothing tested now have tests, and `tools/mp-check.cjs` now ends
   with a verdict and fails when the recording misbehaves (before, it only reported).

OBSERVED after the fixes, in the real game (two pages, `tools/mp-check.cjs`, every run ending "verdict ok" with no
page errors):

| Link | Messages that must arrive | Recording behind | Events played | Round changing hands | Hills the same |
|---|---|---|---|---|---|
| direct, 80 + 60 ms | 10.2 a second | 0.43 s | 232 of 232 | turn 0.5 s after the stop | yes |
| direct, dead for 3 s, three rounds | (same) | 2.9 s when the host pressed "Again!" | 41 of 41 in round 3 | host's "Again!" waited 3.0 s; the other phone showed the scores before the new go | yes, after rounds 1, 2 and 3 |
| relayed, 200 + 120 ms, dead for 2 s, fire + plane + balloon, three rounds | 5.8 a second | (as before) | 128 of 128 | host waited 3.2 s; round 3 got 102 of 102 updates | yes (wires, burnt, charred, extras) |

The waiting card was looked at (the note and a single "Leave game" button; fits at 640x360). The other player leaving
mid-recording was run as its own check: the host went on watching for 2.8 s, then got the versus card with both
scores, its ordinary buttons and "Game ended: the other player left" on top (looked at; the notice was hidden behind
the card until it was given a higher layer), and "Again!" started a single-player go. That check used a link that
delivers in order what was sent before the goodbye; whether a real connection does is NOT VERIFIED.

Breaking the fixes on purpose, one at a time (53 ways), 51 were noticed by a test; the two that were not (a new
round arriving without the host's choice before it; the recording running right up to the newest news when their
phone comes back) each got a test that does notice. 522 tests pass.

**After a second independent review** (of those fixes; again given the code, not my conclusions, and again it wrote
programs that showed each fault). Nothing wrong in ordinary play; faults when a phone or the link misbehaves, each
now fixed with a test that failed first (`tests/buffered-review.test.mjs`, 52 tests; 538 in all):

1. *The watching phone's screen not drawing at the start of a go* (another app in front, the link still up): when it
   came back the recording began at the newest moment, not the first, and if the news that the tyre had stopped was
   already in, "Your turn" came at once with none of the go seen. In its test, a first frame 10 s late lost 9.7 s of
   the go. **Now** a recording begins at the beginning of what it holds, and the turn waits for a go of which nothing
   has been drawn yet.
2. *The link going quiet while the thrower's phone also stood still:* when everything arrived at once, the updates
   after their stop looked "stamped seconds ahead" to an old safety check and were refused; the third one emptied the
   recording. The tyre jumped 43 to 164 m in its tests and no counter noticed. **Now** that check is for the live
   picture only (both at once); in a recording, in-order delivery means "ahead" is simply the next update.
3. *The scores flashing past.* When the host had pressed "Again!" already, the other phone's score card was replaced
   the moment it said it had shown it. **Now** a phone says so only after the card has been up for 2.5 s of frames it
   actually drew, and the host's choice waits for that.
4. *Time when a screen was not drawing was counted as time passed* by the gate that holds "Your turn" (found by me
   while building the check for point 1): after 30 s it gave up and skipped the rest of the go. **Now** its patience
   is counted in frames drawn.
5. *Numbers and names from the other phone taken on trust:* a score of "infinity", a "start" for the wrong round or
   in the middle of one, names thousands of letters long. **Now** each is checked or cut (rule 18).
6. *The two-page check could not have failed on a skipped recording* (its counter never moved for one). **Now** the
   recording counts any of the thrower's time it passes over, and the check fails on it.

OBSERVED after these, in the real game (two pages, 0 page errors): three rounds over a link dead for 3 s: verdict ok,
the other phone's score cards up 2.9 s and 2.8 s, round 3 got 189 of 188 updates sent (one from the throw itself),
0 ms passed over. The same three rounds relayed (200 + 120 ms, dead for 2 s, fire + plane + balloon): verdict ok,
5.6 must-arrive messages a second, cards up 2.8 s, hills the same on both phones after rounds 1, 2 and 3, 0 ms
passed over. And a run made for point 1: in round 2 the other phone stopped drawing for 45 s while the host's
tyre rolled; the host got the scores, pressed "Again!", was told it was waiting, went after 35.8 s and threw its whole
round 3 go. When the other phone came back it watched the 2.5 s it had missed of round 2, showed the scores for
2.6 s, then watched 4.1 s of the host's 4 s go before "Your turn"; 0 ms passed over, the gate never gave up.
NOT VERIFIED: what Android really does to a page behind another app (if it stops timers as well as drawing, the link
drops after 20 s of silence and the game ends with a message, as before).

Breaking these fixes on purpose, 38 ways: 27 were noticed at first; the tests were tightened (and two lines that
nothing needed were removed) until every one was.

Left as it is, on purpose: the camera and the HUD switch to "their tyre is away" when the news of the throw arrives,
which is a third of a second to a second before the recording shows it leave the hand. Nothing is lost; it was like
that before the recording too.

NOT VERIFIED: two phones on a real network. What to try: a turns game on a poor connection. The watcher should see
the whole roll with its sounds, now and then a pause with "waiting for their phone…", and "Your turn" a moment after
the tyre is seen to stop. In diagnostics, **Their picture is a recording, behind by** says how late it is, and
**Times the recording waited for the link / updates it could not keep** should end with 0. Also not verified: whether
the public relay brokers are happy with the re-sent bundles (5 a second, each acknowledged).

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
  assets and real terrain; audio and game feel; mobile UI/UX and Android. All six finished; their reports are kept
  as delivered in `docs/research/`, each with its own list of what it could not verify. A seventh pass read the
  candidate skill files line by line before any were installed (`docs/research/skills-vetting.md`).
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

**Done.** These are in `CLAUDE.md` at the top of the repository (reworded, with a table of which skill to load for
which kind of work), so every session works to them. The skills themselves are in `.claude/skills/`: eleven on
three.js (CloudAI-X/threejs-skills, MIT), eleven on game craft (gamedev-skills/awesome-gamedev-agent-skills,
Apache-2.0: game feel, cameras, physics tuning, performance, UI, audio, procedural generation, shaders, saves,
prototyping, scene set-up), one on three.js performance (OpusGameLabs/game-creator, MIT), and this project's own
`tyreroll-verify`. Each third-party file starts with a note saying where it does not fit this game (most examples
are for Godot or Unity; several load three.js from a CDN, which this game must never do). Rejected, with reasons in
`.claude/THIRD_PARTY_SKILLS.md`: skills that tell the agent to install tools, to run outside the sandbox, or that
assume a build step this game does not have.

## 4. Where the game is today

### 4.1 Two-player [code]

| # | What the code does | What you see |
|---|---|---|
| N1 | The watcher stamps each update with its own arrival time (`ghostPush`, `main.js`). There is no send time in the message and no clock comparison. | Any variation in delivery becomes a speed-up or a pause of the tyre. |
| N2 | 8 to 12 position updates a second, joined by straight lines, drawn 150 to 600 ms behind. | Bounces have their tops cut off; the path is a string of straight pieces. *(Measured since: about 1 cm. Not the real problem; see section 0.)* |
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
  *Correction after the upgrade:* those draw-call figures left out the shadow pass. r170 did not count it;
  r187 does, and counting the real WebGL calls underneath shows 277 a frame on the aim screen where r170 reported
  196 (81 of them are objects drawn again into the shadow map). The load is higher than this audit said.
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

**A. Make the watched tyre smooth (S to M). Fixes N1 to N5, N8.** *Built, except binary packing and a send timer
separate from the frame loop (the messages are still JSON, sent from the frame loop at a fixed spacing).*
- Stamp every update with the sender's simulation time; estimate the clock difference between the phones over the
  link; keep an adaptive buffer (roughly two send intervals plus measured jitter) instead of the fixed 150 to 600 ms.
- Send velocity and spin rate with each update; draw with a curve through position *and* velocity (Hermite), and
  turn the wheel locally from the spin rate so it never aliases. Fiedler's articles name Hermite interpolation as
  the cure for low send rates.
- Two channels: an unordered, no-retransmit one for positions and a reliable one for events. Binary packing
  (about 40 bytes instead of about 150 of JSON). Send on a fixed timer at 20 to 30 a second on a direct link.
- Give the camera the sent velocity, not a derived one.

**B. Make the direct link actually form (S). Fixes N6.** *Built; the reason is shown in the diagnostics panel.*
- Acknowledge and retry the set-up messages; try again when it fails or drops; show the reason on screen.

**C. Send what happened, not just where the tyre is (M). Fixes N9, N10.** *Built (section 0): bounces, splashes, rim
strikes, awards, surface and wind; and, taking turns, what the tyre touched and what broke, so the two hills end
the same. Not built: where loose things ended up, fire spread, and any syncing in the both-at-once mode.*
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
  A to C help the relayed case a lot even without this.
- What the netcode research found (providers' own pages, read 5 December 2026): **Cloudflare Realtime TURN** is
  free for the first 1,000 GB a month, then $0.05 a GB; it needs a small free "Worker" to hand out short-lived
  passwords. **Metered Open Relay**: their own pages disagree (20 GB a month free on one page, 500 MB on another).
  **A relay of our own on Cloudflare Durable Objects**: free up to about 2 million messages a day, but it is still
  an ordered connection, so one lost packet still holds up the rest. The public brokers used now say in their own
  words that they are "not intended for private or production data". My recommendation is Cloudflare TURN. A game
  sends roughly 6 kB a second, so 1,000 GB is far more than this game will ever use.

**How it will be checked**: a two-tab test that injects delay, jitter, loss and reordering and measures how far the
drawn tyre is from the true one, before and after; a recording of what the watcher sees and hears.

### 5.2 Sound

| Step | What | Size |
|---|---|---|
| 1 (built) | One `ensureRunning()` called on state change, on returning to the app, on network events and on every kind of touch; a once-a-second watchdog; always catch the promise. Count and log dropped sounds instead of hiding them. Fixes A1, A4. | S |
| 2 (built) | A test-sound button and a small audio line in the diagnostics panel (state, sample rate, latency, sounds dropped), so that if it still fails on your phone we can see why. Volume keys set to control media volume. | S |
| 3 (first pass built) | Rebalance for a phone speaker: cut the master below about 120 to 150 Hz before the compressor, and move each sound's character into 200 Hz to 6 kHz. Fixes A3. | S to M |
| 4 (built) | Render every one-shot once at load into a buffer (measured: 5.8 MB at start-up, 12.9 MB if every sound is used; nothing added to the download); a voice manager with two or three voices per sound, priorities and stealing. Fixes A5, A6. | M |
| 5 (built) | Position: sounds placed in the world, quieter with distance, panned left and right (the cheap panner, not the expensive head-model one). | S |
| 6 | Recorded samples only where synthesis sounds fake: animal voices, an explosion layer, a cheer, a countryside background (birds, wind, distant surf). CC0 sources. About 1.6 to 2.5 MB. | M |
| 7 (built, for 1.16b) | Music: a waiting tune before the roll and a roll tune of six layers that come in with speed and events, plus stingers for big moments; the tune dips under explosions. You asked for it by name, so it is on by default; the title screen has Music: full / half / off. See section 0. | M |
| 8 | Vibration through a small native bridge (the web vibration call needs a permission the app does not hold and only gives a crude buzz). Thud on landing scaled by impact, tick on wire, click on wood, heavy click on a drum. Setting to turn it off. | S to M |

### 5.3 Game feel

In priority order; values are starting points to tune, from the audio and game-feel thread. Each has a setting.

1. **Camera shake from "trauma"** (built, section 0): each event adds to a 0-to-1 trauma value that decays; shake is trauma squared,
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
| G1 | **Done (see section 0).** Upgrade three.js r170 to r187. | Shadow filtering drops from 17 hand-unpacked samples a pixel to 5 native ones; built-in two-cascade sun shadows; cloud sky. | M. Seventeen releases of changes; my custom shader patches (ground, trees, shade, fence wire) must be re-checked one by one. |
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

*(My audit, plus the UI/UX research in `docs/research/ui-ux.md`, which read Android's own guidance, the Game
Accessibility Guidelines, Xbox's accessibility guidelines and Nielsen Norman Group. Its ten changes "most likely to
improve the feel for a new player" agree with the list below and add two things: a button alternative for every
gesture (a Throw button and aim nudges, for people who cannot flick), and keeping sliders and the aim-drag start
zone out of the left and right edge strips where Android's back gesture lives.)*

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
8. **Housekeeping**: 48 dp targets (done) and safe-area insets everywhere, a credits screen (needed for the data and
   asset licences), and an in-app notice when a newer build is on the release page.

### 5.8 Platform, performance and tooling

- **Diagnostics panel** (built; on the title screen): frame time, draw calls, triangles, detail level, audio state,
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
| 0. Foundations | Rules file; diagnostics panel; text state and URL shortcuts; baseline screenshots; three.js r187. | Everything else is measured with these. **Done.** |
| 1. Fix what is broken | Two-player A, B, C; sound steps 1 to 5. | These are the faults you named. **Built: A, B, C and sound steps 1 to 5** (section 0). None of it has been on a phone yet. |
| 2. Feel and first impressions | Game feel 1 to 7; vibration; first-run flow; settings; result screen; garage and stage cards. | Biggest change to how it plays for the least risk. **Built (not yet on a phone):** settings and vibration; game feel 2 to 7; first run teaches by doing; garage in two levels (Tyre, Tune, Boosts); launch spots as cards with medals measured through the game; result card with count-up, bursts for records and rare feats, the three best moments first, full breakdown one tap away, share a picture. **Not built:** replay of the best moment; camera look-ahead while aiming. |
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
6. **Music**: wanted at all? *Answered on 6 December: yes ("before rolling music and then during the roll music and have it change based on things happening", arcade-racer style, "kinda funny"). Built for 1.16b.*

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
- Two phones on a real network: every two-player number in section 0 comes from two pages on one machine.
- Whether a direct link between two phones on mobile data forms more often now. The set-up no longer fails on a
  lost message, but phone networks that block direct links still block them.
- From the UI/UX research: whether a WebView draws at 90 or 120 frames a second on phones that can; whether the
  web vibration call works inside the app.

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
