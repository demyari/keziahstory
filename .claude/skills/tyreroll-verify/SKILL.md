---
name: tyreroll-verify
description: >
  This project's own way to check a change to Tyre Roll by running the real game in headless
  Chromium: screenshots of every screen, a repeatable scripted run with the game's state as data,
  a phone-size sweep that flags small or clipped buttons, model close-ups, and a two-tab
  two-player check. Use after any change a player could see or hear, before saying something
  works, when asked to run or screenshot the game, and before and after a three.js upgrade.
---

# Checking Tyre Roll by running it

Unit tests (`cd tyreroll && npm test`) prove the simulation logic. They do not prove that the
game starts, that a shader still compiles, that text fits its box, or that a watcher sees
anything. This skill is how those are checked. Follow `CLAUDE.md` rules 1 to 5.

## The tool

```bash
cd tyreroll
node tools/capture.cjs screens            # every screen, start to result
node tools/capture.cjs run                # fixed throw, fixed spot, fixed seed; shots at set sim times
node tools/capture.cjs sizes              # each screen at five phone sizes
node tools/capture.cjs closeups           # one close picture of every kind of model
node tools/capture.cjs look=0,200,640,0,150,560   # one picture from a camera position
```

Options: `--out DIR`, `--size WxH`, `--gfx 0|1|2`, `--site ID --tyre ID --seed N`, `--dpr 2`
(use 2 for a picture a person will look at). The tool starts its own local server; nothing
else needs to be running. Pictures and `report.json` go to `tyreroll/.capture/<scenario>/`
(not committed). It exits 1 if the page threw or logged an error.

Chromium and Playwright are already installed. **Never run `playwright install`**, never
install another Playwright, and never run a browser outside the sandbox.

## What to do with the output

1. **Read the summary lines.** `errors: 0` is required. Read every warning: a shader that
   failed to compile, a missing file and a 44 px button all show up there.
2. **Open the pictures with the Read tool and look at them.** A run that produced pictures
   nobody looked at is not a check. Look for: a black or pink surface (broken material),
   missing shadows, UI over the notch area, clipped text, a tyre that is not on the ground.
3. **Compare state by value, pictures by eye.** `report.json` holds `__tyre.snapshot()` for
   every picture: game state, tyre position, speed and score, draw calls, triangles,
   geometry, texture and shader-program counts, CPU milliseconds for update and render, the
   AudioContext state, and the two-player state. With the same seed, the `run` scenario
   gives identical positions and scores every time; if they change, the simulation changed.
   Pictures are not byte-identical between runs (grass, clouds and water move with real
   time), so compare them by looking.
4. **Before and after.** For a visual change or an upgrade, capture to `--out
   .capture/before` first, make the change, capture to `.capture/after`, and look at the
   pairs side by side. Keep the pair that shows the change for the user.

## Game hooks the tool uses (and that a one-off script may use)

`window.__tyre` in the page:

- `snapshot()`: the state described above, as plain data.
- `startAim({ tyreId, sizeIndex, rimId, siteId, seed, ramps })`, `launch({ power, aimYaw,
  loft, tilt, yawOffset, spin })`, `finishRun()`.
- `hold(true)`: real time stops; the run then only advances through `fastForward(seconds)`,
  which steps the simulation at 1/60 s without drawing. This is what makes a run
  repeatable. `hold(false)` afterwards.
- `look(x, y, z, tx, ty, tz)` places the camera; `look()` releases it. `freeze(dist, height,
  angle)` holds the camera near the tyre.
- `setGfx(0|1|2)`, `state`, `body`, `terrain`, `props`, `mp`, `ghost`, `perf`.

URL shortcuts: `?go=aim&site=trig&tyre=car&seed=7` opens straight on the aim screen;
`?go=run` also throws. `?gfx=0..2` pins the graphics level. `?mp=tab` lets two tabs of one
browser play each other.

If a check needs something these hooks cannot reach, add a hook or URL parameter to the
game rather than clicking through menus by text.

## What a headless run can and cannot tell you

| Question | Headless run |
|---|---|
| Does it start, with no errors? | Yes |
| Does this screen look right at this size? | Yes |
| Did the simulation change? | Yes (state by value) |
| How many draw calls, triangles, shader programs? | Yes |
| Is the CPU side of a frame heavier than before? | Roughly: compare `updateMs` before and after on the same machine |
| What frame rate will a phone get? Does it get hot? | **No.** Chromium here draws in software. |
| Does it feel good? Is the sound right on the speaker? Do touches land? | **No.** |
| Does Android pause or resume it correctly? | **No.** |

For every "No" row that matters to the change, say so in the result, mark it NOT VERIFIED,
and give the user one specific thing to try on the phone and what they should see.

## Sound

A headless page has an AudioContext, so "the context is running" and "this event created
voices" can be checked through `snapshot().audio` and test hooks on the sound module.
Whether it is audible on a phone speaker cannot. To measure loudness or clipping, render
the sound with an `OfflineAudioContext` in the page and read the samples back; do not
install audio tools.

Music: `node tools/music-check.cjs --out DIR` renders every layer and stinger as the game
does, checks length, loop seam, level and tuning, plays a made-up run through the game's own
music code and sound engine, and writes listening files (WAV; MP3, a loudness reading and a
spectrum picture too where `ffmpeg` already exists on the machine). In the game,
`__tyre.music.report()` and `snapshot().music` say which tune and layers are playing;
`?music=0..1` and `__tyre.setMusic(v)` set the volume. Nobody here can hear it: send the
files to the user and say so.

## Two-player

A change to anything under `tyreroll/js/net/`, to `mpStream`, or to the ghost or watch code
is checked from the watcher's side: open two pages with `?mp=tab`, connect them, throw in
one, and take the pictures and `snapshot().mp` from the other. Add delay, loss and
reordering in the test link; a pass on a perfect link proves little. Real phone-to-phone
connections over mobile data cannot be reproduced here: mark that NOT VERIFIED.

Taking turns, the watcher's picture is a recording that plays everything, a little behind (see
`tyreroll/ARCHITECTURE.md`). `node tools/mp-check.cjs --stall 3000` makes the link go quiet for that long 3 s into
the roll: expect one wait (`playout.holds`), `snaps`, `late` and `lost` all 0, every event played
(`handover.events`: received = played, dropped 0), `handover.gate.gaveUp` 0, and `stall.during.text` saying the
recording is waiting. `--mode relay` and `--turn2 --mayhem` as before. The tool now ends with a `verdict` and exits 1
when any of those is not so, so read the verdict first. `--turn2 --again` plays two more rounds to check the round
changing hands: in round 2 the host throws second over a stalled link and presses the card's own "Again!" while the
other phone is still watching; expect `rounds.hostPressedAgain.wentAtOnce` false with the card saying it is waiting
(`--againshot FILE` takes the picture: look at it), the other phone's `otherChanges` showing `result ... 2` before
anything of round 3, and round 3 a whole ordinary round (`duringRound3.watch` "run", `hill3.same`).
`mustArrivePerSecond` is what a relayed game costs the public brokers: about 5 a second relayed, 10 phone to phone.

## Reporting

State results in three groups: OBSERVED (ran it, looked, here is the picture or number),
NOT VERIFIED (and why, and what the user can try), N/A. Never round "the test passed" up to
"it works on the phone".

Credits: the text-state hook and stepping time from the test script follow OpenAI's
develop-web-game skill; the result vocabulary follows Donchitos/Claude-Code-Game-Studios;
the "wait for a ready flag, step time from the capture script" advice follows htdt/godogen.
