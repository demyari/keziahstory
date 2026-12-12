# Tyre Roll: Awhitu — release roadmap (handoff)

Branch: `claude/relaxed-dirac-6k4d9l`. Six phases, done in order, one commit set per phase. `CLAUDE.md` still
governs how work is checked (OBSERVED / NOT VERIFIED, failing test first, separate review).

## Immutable design rules

These do not change between phases. A phase that would break one stops and asks the user.

1. **Heavy-tyre physics.** Heavy and large tyres carry real momentum: they smash through wire fences, wooden posts
   and light props with little speed lost, and out-roll small bike tyres downhill.
2. **No gameplay progression gates.** All 4 areas, every launch spot, all 18 tyre families, all 47 tyre sizes, all
   11 rims (bare `none` included), stances, PSI and weights are unlocked and free from first boot. No Ranks, no Rank
   Road, no blocking missions.
3. **Cosmetics-only currency.** Lug-Nuts (`js/game/wallet.js`) are earned from runs, medals, the daily and 1v1, and
   spent only on visual cosmetics (`js/data/cosmetics.js`).
4. **UI and the Workshop Shed.** The run HUD has a `Home` button (house icon, not `Menu`). The Workshop Main Menu
   uses the `assets/ui/*.webp` art. The Tyre Shed brings back the 5-bench Workshop: `Tyre` (categories, cards,
   sizes), `Rim` (bare tyre included), `Air` (PSI), `Lead` (weights), and a 9-slot swatch `Shop` with 3D try-on
   and the 7-stat telemetry sheet from `015ab6c:tyreroll/js/ui/menu.js`, inside a proper 3D woolshed interior.
   The Map screen never uses 2-letter `.is-compact` pin initials.
5. **3D visuals and performance.** Tree trunks and boughs reach deep inside rounded crowns (no canopy floating on
   air). Square `BoxGeometry` props get bevelled or extruded silhouettes. Steady 60 fps is the target on the
   user's Nothing Phone (3a); only the user can measure that on the phone.

## Phases

- [x] Phase 1: Heavy-Tyre Momentum, Fence Substep Break, Soil Drag & Tyre Sizes
- [x] Phase 2: Remove Rank/Mission Gates — Unlock All Gameplay + Cosmetics-Only Economy
- [x] Phase 3: Tactile Workshop Main Menu, Home Button & Full 5-Bench Tyre Shed Restoration
- [x] Phase 4: Illustrated Map & Spot Selector Overhaul (Zero 2-Letter Pins + Live Spot Preview)
- [x] Phase 5: Connected Tree Canopies/Boughs & Bevelled 3D Prop Silhouettes
- [x] Phase 6: Full Regression Suite, Prop Placement Audit & Android APK Sync
- [x] Phase 7: Floating Glass Dock (Home, the pad, the run end, Worlds & Spots)
- [x] Phase 8: Floating Glass Tyre Shed, then release 1.38 (build 44)
- [x] Phase 9: playtest fixes (PUSH, five Shed benches, curved lead, one tread per tyre, real rims), release 1.39 (build 45)

Phases 7 and 8 are complete in **1.38 (build 44)**.
Phase 9 is complete in **1.39 (build 45)**.

### Phase 1 result (measured in Node on Awhitu, Props seed 42; 1.36 = commit 42ec692)

- **Fences.** 7-wire span at 15 m/s, same wheel sizes both builds: tractor 366 kg lost 6.34 → 0.04 m/s
  (wires took 2,321 → 14 N·s), earthmover 987 kg 6.26 → 0.01 m/s (6,180 → 14 N·s), dump truck 1,289 kg
  6.28 → 0.01 m/s (8,092 → 14 N·s); road bike unchanged (9.1 m/s, 10 N·s). A 16 kg car tyre now also breaks
  the wires on force: 6.28 → 0.86 m/s at 15 m/s (at 6–9 m/s light tyres still pay 25–60 %, props.test.mjs).
  Earthmover into a line post at 15 m/s: never snapped in 200 ms (24,065 N·s) → snaps in 2 substeps (18 N·s).
- **Give-way and sizes.** Earthmover at 9 m/s into a 150 N·s give-way shed paid 2,772 → 241 N·s (speed lost
  2.96 → 0.44 m/s). Shed sizes: Mudder 4.4 → 17.4 kg, Aircraft 7.0 → 127.7 kg, Semi-Slick 8.7 → 31.6 kg,
  Ute Radial 12.6 → 16.4 kg, Forklift 20.0 → 66.1 kg, Tractor 251 → 366 kg, Earthmover 699 → 987 kg,
  Dump Truck 795 → 1,289 kg. All 5 `.glb` Shed wheels still resolve.
- **Hill runs.** Full power from `trig`, aim 0: tractor 722 → 1,181 m, earthmover 464 → 1,220 m, dump truck
  520 → 1,277 m (bike 87 m, Ute Radial 772 m). Over five aims the median is tractor 517 → 1,060 m, earthmover
  485 → 1,174 m, road bike 458 → 406 m (one bike throw falls over at 17 m/s: 87 m), car tyre 464 → 452 m.

Changed: `world/props/fences.js` (no early return, `WIRE.MAX_PASS_J` 400 N·s, posts snap inside the substep at
`POST_SNAP_H` 260/750 N·m·s or 1.15 × Ms), `physics/tyreBody.js` + `tuning.js` (give capped by `c.breakJ`;
`TURF_RR`: turf compaction × sqrt(0.35 / R), cap 0.035), `flora.js` / `wrecks.js` / `stuff.js` (`breakJ`),
`data/tyres.js` (crr: tractorRear .014, earthmover .015, dumpTruck .014, atv .018), `game/runEnd.js` (slow
2.2 m/s over 80 kg, 3.0 over 25 kg, mass passed from `main.js` and `tools/lib/throws.mjs`),
`game/progression.js` (`SHED_TYRES` `sizeIndex`), `game/selection.js` (`picks.sizes`, `shedSizeIndex`).
Tests: `tests/heavy-momentum.test.mjs` (all 7 fail on 1.36). Edited: `props.test.mjs` (the 160 kg truck tyre
no longer has to lose 40 % at a fence), `progression.test.mjs` (`cleanPicks` now has `sizes`).

Review fixes: a post's breaking blow is summed over one tyre's contact on the tyre's own clock (it was per frame,
so a 50 ms frame snapped posts a 16 ms frame did not; test added, fails before); stuff `breakJ` follows `_give`'s
order (smash, then topple). Left as asked: the 0.035 turf cap also applies to small wheels (road bike included).

Not checked in Phase 1: the game in a browser (no screenshot was taken), and feel or frame rate on the phone.
Heavier Shed tyres may look bigger in the Shed and on the pad; check that in Phase 3.

### Phase 3 result (2026-12-11)

- **Main Menu.** A Title Board on `panel_frame.webp` (9-slice `98 121 98 121`): the TYRE ROLL wordmark, the tilted
  hazard Awhitu plate, PLAY on `btn_primary` (80 px) with the tyre and spot it will throw, and the TYRE SHED, MAPS &
  SPOTS, DAILY CHALLENGE, 1v1 MULTIPLAYER and SETTINGS cards. Every `data-menu` hook is kept. Two columns at 915x412,
  one board at 390x844.
- **Home.** The pad's Menu button is now Home, with a house icon (`aria-label` "Home — Main menu").
- **Shed.** Five benches (`game/shedBench.js` is the model, `ui/shedPanel.js` the view), the 7-bar spec sheet and a
  sticky Back to Hill. Air is a slider 33..160 psi that snaps to the usual within ±4; Lead is 4 kinds × 3 amounts;
  Shop is 9 slots with try-on and Buy. `picks.psi` and `picks.weightKind`/`weightAmount` replace `pressure` and
  `balance`: old saves are migrated, and old balance stops round to the nearest new amount (stop 2 0.12 → 0.05,
  stop 3 0.3 → 0.2, stop 4 0.35 → 0.5), so a returning player's lead is a little different.
- **Woolshed.** `Workbench` gains floorboards, a gable wall with a sunlit window, a half-wall, rafters, a pegboard
  of spanners, two spare tyres and a red compressor with its hose: about 13.8k triangles. `view()` takes the fov the
  rig really uses (`viewFov`): before that, on a tall screen the wheel sat behind the spec sheet.
- **Sizes.** `TYRES` holds 18 families with 53 sizes between them, not the 47 the brief gave. The tests count them
  from `TYRES`, and every size is reachable from a chip.
- **Heavier tyres (from Phase 1).** In the Shed the wheel takes its size from the spec: Ute Radial R 0.32 m,
  earthmover R 0.94 m, both inside the preview window at 390x844, 360x800, 412x915 and 915x412. The pad was looked at
  with the Ute Radial only.

Review fixes (a separate reviewer, given the code): a drag of the Air slider rebuilt the wheel about 42 times,
because the rebuild key held the name with its psi in it; now `benchKey()` has only what the mesh is drawn from, and
a whole sweep rebuilds it 0 times. The Shop page is redrawn only while it is open. A wooden cart wheel was called
"No rim". The snap to the usual pressure left out 0.96 and 1.04. Buy and Back to Hill were 56–60 px, now 64. A
pressure set while the Shed shut mid-drag was not saved; closing the Shed now saves the picks (checked in the
browser: set, closed, reloaded, kept).

Checked: `npm test` 1086 of 1089 pass. The 3 that fail (two in `feel.test.mjs`, one in `propsync.test.mjs`) fail the
same way on 4e56311, before this phase. `tools/ui-smoke.cjs` at 915x412 and 390x844: 0 errors, 0 failed checks;
the pictures were looked at. Not checked: feel, touch and frame rate on the Nothing Phone (3a); dragging the Air
slider and opening the Shed are the things to try there.

### Phase 4 result (2026-12-11)

- **No pins.** The floating map labels and their 2-letter `.is-compact` initials are gone (`placePins`, `.sh-pin*`), and
  the 3D `SpotPins` signposts are never shown (`__tyre.pins` stays, for checks). Every spot is called by its whole name.
- **Maps & Spots** is `game/mapPicker.js` (the model, pure) and `ui/mapPanel.js` (the view), laid out like the Shed: the
  live 3D spot in the open window (left half on its side, top 38 % upright) with the tyre badge and the Spot Detail Card
  (best, the next medal and what it needs, three medal chips with their letters, the Jumps note), and the
  `panel_frame.webp` panel: Back, Maps & Spots, Jumps (locked on at Big Air), Daily and 1v1 (Take turns for a host
  setting up two players), the four `AREA_ART` postcards with medals won per area, every spot card (pips, Night, Ski
  jump, its medal) and a sticky `btn_primary.webp` LET'S ROLL! (64 px). A first tap previews a spot (its sky, ramps and
  hoops); a second tap, or LET'S ROLL!, goes. Back, Daily and 1v1 put the pad's own spot back.
- **The camera** stands back, 14 m to one side and up from the pad (from straight behind, the launch ramp hid the
  hill), turned so the run sits in the window. Over every spot of all four areas it is 3 m or more above the ground,
  and the pad and the run-out project into the window at 2.2 and 0.46 aspect (`tests/mapPicker.test.mjs`).
- **Jumps** switched on in the map is kept (it is the same `picks.ramps` as the pad's Jumps), so it stays on after Back.

Review fixes (a separate reviewer, given the code): map taps and Back threw while another hill loaded (seen in the
browser: four TypeErrors; now refused with a thud and "Loading the hill…", and ui-smoke checks it); after two players
threw side by side the preview kept both launch ramps (the ramps are now rebuilt on opening); the locked Jumps switch
was silent; a per-frame `find`; the spot's card was not scrolled into view on opening; safe-area margins on a short
landscape screen; a gold coin on a postcard with no medals.

Checked: `npm test` 1095 of 1098 pass; the 3 that fail (two in `feel.test.mjs`, one in `propsync.test.mjs`) fail the
same on ec006bc. The new `tests/mapPicker.test.mjs` (9) pass; its "no pins left" test fails on the Phase 3 shell.
`tools/ui-smoke.cjs` at 915x412 and 390x844: 0 errors, 0 failed checks; the pictures were looked at. `tools/capture.cjs`
was updated but not run. Not checked: feel, touch and frame rate on the Nothing Phone (3a): tap through spots quickly
(each builds that spot's ramps and grass) and look for a stutter; open Possum Run and see the night come in.

### Phase 5 result (2026-12-11)

Budgets, measured with the new `tools/measure-props.mjs` (counted as `props.test.mjs` counts them: the whole map with
no farm fill; the fill and the draw calls at the worst eye; `TRI_BUDGET` 440,000, `FILL_TRI_BUDGET` 25,000,
`CALL_BUDGET` 450). Before = d74594f (end of Phase 4), after = this commit:

| Area | Triangles before | after | Fill before | after | Draw calls before | after |
|---|---|---|---|---|---|---|
| Awhitu | 428,842 | 435,655 | 21,488 | 20,588 | 432 | 432 |
| Kumano | 1,679,328 | 1,663,933 | 21,616 | 21,133 | 745 | 745 |
| Ghandruk | 1,077,670 | 988,491 | 19,008 | 18,741 | 340 | 340 |
| Kenepuru | 419,651 | 439,751 | 20,093 | 19,352 | 229 | 229 |

(Kumano and Ghandruk were over 440,000 before this phase and still are, a little less: the test enforces the budget on
Awhitu only.) No new draw calls anywhere. Kenepuru has 249 triangles to spare: almost all of its rise (+30.6k before
other savings) is the new trunk on its 2,779 trees.

- **Trees (flora.js).** The drawn trunk (`trunkGeo`: 6-sided and flared at the root, rings at 0, 0.35 and 1; the top
  ring, up inside the crown, has 3 points; 21 triangles, was 13) goes up into the crown: `TRUNK_TOP` per species (the
  collider still stops at `trunkFrac`, unchanged). Boughs run from the trunk into every side lump: pōhutukawa,
  macrocarpa, kōwhai (a fork and an upper-centre lump), apple, momiji, kaki, rhododendron, alder (into both side
  lumps), beech, tōtara; black pine (leader into the top pad, a limb into the [0.36, 0.62, 0.12] pad, the low limb ends
  inside its pad); cabbage tree (5-sided arms to each tuft and a collar under the leaves); mānuka and kānuka (three
  stems from the foot: the trunk and two more); ponga and nīkau (the crown starts below the trunk top). Pine and
  deodar: every tier closed underneath, tiers overlapping, a slender spire as the top tier. Where a trunk's top is out
  in the open (dead tree, black pine, bamboo, ponga, sugi) a 4-triangle cap of bark closes it. Limbs are now wound
  outward (they always were wound inward and, the bark being one-sided, showed their far inside walls). A burnt tree's
  crown now shrinks sideways only: shrunk down, it left the trunk standing out of it. Canopy triangles per tree, e.g.
  pōhutukawa 138 → 118, macrocarpa 132 → 112, beech 132 → 120, black pine 84 → 114, kōwhai 78 → 98, cabbage 54 → 70,
  alder 120 → 112, pine 46 → 46 (big crowns use a 60-face ball, was 80; small trees' boughs are 3-sided).
- **Scenery trees (scenery3d.js).** The pōhutukawa has four crooked 5-sided boughs (two pieces each) into the -X, +Z,
  -Z and top puffs (142 → 222 triangles, 1 m tall). The cabbage tree's forks and the ponga's trunk already reached
  their bursts; all three now record their wood and leaves (`sceneryParts`) for the test.
- **Shapes (stuff.js `SHAPES`).** New: `rbox`/`rboxs` (chamfered box, 44), `rbar` (octagonal bar, 28), `rtop` (20),
  `sleeve` (8), `vanBody` (44), `caravanBody` (52), `boatHull` (pointed bow, V keel, 52), `trough` (an open tub: tapered
  sides, rim, well and floor, 28), `archBox` (52), `cyl5`. `carBody`/`carCabin` keep one bevel segment (44/28), which
  also changes the car wrecks. `stuffGeo` leaves out faces inside another solid box part, and the base of the kinds
  that always stand on a level bench (`LEVELLED`: parked vehicles and sheds that are never dealt out loose).
- **Props.** Caravan (its rounded nose to the towbar), ice-cream van, vintage tractor, tanker cab, kei truck,
  snowmobile, dinghy; wheelie bin, BBQ, kennel, chicken coop, beehive, garden shed, wheelbarrow and bathtub (tubs),
  piano, portaloo, chilly bin, hay and wool bales, container, fridge, TV, couch, mattress, futon pile, petrol pump,
  vending machine, konbini, toll booth, vinyl house (one arched tunnel). Letterbox: arched, on a newspaper tube, with a
  flag. Quad: bevelled chassis and fenders, a tank and saddle stepping up to the bars, a headlamp. Plane: tapered
  fuselage, cowling and spinner, a bubble canopy and hopper sat in the fuselage, a swept fin. Turbine nacelle and
  balloon basket bevelled. Moored boat, feed barge, tinny, launch (a stripe along the sheer) and yacht: pointed hulls.
- **To stay in budget**, some things are cheaper than the first draft: the pine's tiers have a point fewer each (the
  closed undersides then cost what the open ones did); the trunk's top ring has 3 points; wool bale and fridge are
  upright octagonal bars; the TV's rabbit ears are thin boxes, not 7-sided rods; bathtub feet and sandcastle turrets
  are 5-sided.

Review fixes (a separate reviewer, given the code): the letterbox's newspaper tube was scaled on the wrong axes (a
slab through the post's shelf); limbs were wound inside out (test added, fails on the old winding); trunk tops open to
the sky on the dead tree, black pine, bamboo, ponga and sugi, and burnt trees' trunks standing out of their crowns
(test added, fails listing them); the plane's canopy floated over the fuselage; the ice-cream van's windscreen
corners stood above its roof; the mattress stripe was buried, the caravan stripe stuck out past the bevels, the
konbini's bands were square on a chamfered body; the BBQ grill was shut inside its hood; the caravan was back to
front; the quad's saddle faced the wrong way and overlapped the rack; the launch's waterline stripe stuck out under
the hull; TV screen, portaloo door and kennel door overhung their bodies; the bases of things standing on a slope had
been left out; mānuka and kānuka were down to two stems; the alder's low lump had no fork; and the test was too
lenient (leaf shapes now conservative, wood must reach 0.85 of a lump's radius, props must be outward).

Tests: new `tests/flora-visuals.test.mjs` (11): every tree's wood is joined to the trunk, at least 0.08 of it is inside
the leaves, every lump has wood well inside it; every tree is wound outward; no trunk top is open to the sky; the
trunk's rings; pine/deodar tiers; ponga/nīkau overlap; the scenery boughs reach every puff; every new shape is finite,
outward and inside its unit box; the tub has end walls (fails on the first draft's U-shaped trough); the upgraded props
use bevelled parts and are outward; `stuffGeo` hides only what is inside, and the base only of the levelled kinds,
none of which is ever dealt out loose.

Checked: see the commit's message for the test counts. Pictures looked at: every tree species and the three scenery
trees beside the old build, the vehicles, props and big props in a model gallery, and in the game the letterbox, quad,
plane, turbine and the three boats (0 console errors); `tools/capture.cjs closeups` 0 errors, 0 warnings (before the
review fixes). Not checked: frame rate on the Nothing Phone (3a). Walk Kenepuru's bush (the most trees) and Kumano's
town (the most props), and look for any drop below 60 fps or a hitch when the farm fill packs in.

### Phase 6 result (2026-12-11): release 1.37, build 43

- **The last 3 failing tests.** `physics/tyreBody.js` `_groundParams`: turf is `TURF_RR.ids.includes(g.id) && this.R
  > TURF_RR.refR`, so the sqrt(0.35 / R) scale and the 0.035 cap apply only to wheels over 0.35 m (truck, tractor,
  earthmover, dump truck), as `tuning.js` says. The car (R 0.316) and road bike (R 0.339) plough pasture and long
  grass as they did before Phase 1: `feel.test.mjs` 5 of 5, and `heavy-momentum.test.mjs` still 8 of 8. This undoes
  Phase 1's "left as asked: the cap also applies to small wheels". `propsync.test.mjs`: the camp roll at aim -0.2 now
  rolls past the tents (the earthmover keeps its speed through the fences), so it is thrown at -0.1, which flattens
  four tents with both hills the same; every assertion in the test is unchanged.
- **Version** 1.37 / build 43 in `js/version.js` and `tyreroll-android/build.gradle.kts` (`version.test.mjs` passes).
- **Packaging.** `./gradlew --no-daemon :tyreroll-android:copyGame` ran here: BUILD SUCCESSFUL. The bundle holds
  `index.html`, `privacy.html`, `manifest.webmanifest`, `css/`, `js/`, `vendor/`, `icons/`, `assets/`, with
  `shedBench.js`, `shedPanel.js`, `mapPicker.js`, `mapPanel.js`, all 37 `assets/ui/*.webp` and all 10
  `assets/models/*.glb`; `diff -r` against the source differs only by the excluded `.gitkeep` files; no `tests/`,
  `tools/` or `docs/`. The 160 modules reachable from `index.html` all resolve inside `js/` or `vendor/`. The `web`
  job copies the same list. `main.js`: no `/boost/i`, every `localStorage` read guarded, no debug flag on.
  `cosmetics.test.mjs` still says "boost" 9 times: that is the test that checks the boosts are gone, left alone.

Review (a separate reviewer, given the code): no bug found. Raised: turf drag now steps at R = 0.35 m (the old
rule was continuous there), so two near-identical wheels on either side, e.g. a van tyre at 0.349 m and 0.364 m, or a
road bike (ploughs) and a mountain bike at 0.355 m (capped), roll differently on grass; the size of the step was not
measured. Left as the brief asked; check it on the phone (item 5 below). The propsync aim at -0.2 already failed
before this change (Phase 1 moved it), and the test's assertions are all unchanged.

Checked (OBSERVED, in this container):

- `npm test`: **1109 pass, 0 fail** (104 test files; the brief said 114).
- `node --test tests/placement.test.mjs tests/version.test.mjs`: 11 of 11. `tools/check-prop-placement.mjs`: all four
  areas ok (nothing tipped, buried or floating).
- `tools/measure-props.mjs` (unchanged from Phase 5; `TRI_BUDGET` 440,000, `FILL_TRI_BUDGET` 25,000, `CALL_BUDGET`
  450, enforced on Awhitu):

  | Area | Triangles | Fill | Draw calls |
  |---|---|---|---|
  | Awhitu | 435,655 | 20,588 | 432 |
  | Kumano | 1,663,933 | 21,133 | 745 |
  | Ghandruk | 988,491 | 18,741 | 340 |
  | Kenepuru | 439,751 | 19,352 | 229 |

- `tools/ui-smoke.cjs` at 915x412 and at 390x844: 100 checks ok each, 0 failed, 0 console or page errors; the menu,
  Shed, Maps & Spots, pad and result pictures were looked at. `tools/capture.cjs screens`: 8 pictures, 0 errors,
  0 warnings, roll again back on the pad in 108 ms (software rendering: not a phone's frame time).

Not checked: anything on the phone. The APK is built and signed by CI on this push, not here.

**On the Nothing Phone (3a)** (install `TyreRoll.apk` from the `tyreroll-latest` release; About in Settings should
say "version 1.37 (build 43)"):

1. It installs over 1.36 without uninstalling, opens offline (flight mode) to the Main Menu, and keeps settings and
   Lug-Nuts.
2. Frame rate: hold a steady 60 fps on Awhitu's pad and through a full run; walk Kenepuru's bush and Kumano's town;
   watch for a hitch when the farm fill packs in.
3. Tyre Shed: all five benches; drag the Air slider (no stutter); try a Shop look on and buy it.
4. Maps & Spots: tap through spots quickly, open Possum Run (night comes in), Back puts the pad's day back.
5. Feel: an earthmover from Trig Hill carries on through the fences and over the paddocks; a car tyre and a road
   bike on long grass slow as they did in 1.35 (not further than in 1.36); a mountain bike (capped) and a
   road bike (not capped) on the same grass: say if the difference feels wrong.
6. Home button, Settings (shake, flashes, vibration, music, effects), and sound comes back after the phone sleeps.
7. Buttons clear of the notch and of the back-gesture edges, upright and on its side.

### Phases 7 and 8 result (2026-12-11): release 1.38, build 44

- **Phase 7, the Floating Glass Dock** (commits 37b53da, e0491c2): Home, the pad, the run-end card and Worlds & Spots
  in dark frosted-glass capsules (`.sh-glass`) with one amber-to-orange call to action.
- **Phase 8, the Floating Glass Shed.** The old half-screen timber panel, the 7-row spec sheet, the PSI slider and the
  tyre codes on buttons are gone.
  - The wheel stands in the middle of the woolshed (`Workbench.view`: x0 = 0, lifted a little above centre).
  - Top left: a glass pill with Back, the name, three bars (Speed, Bounce, Smash; no numbers) and the size as a tier
    (S / M / L / XL); a tap steps to the next size. Top right: the Lug-Nut pill, which opens Paint.
  - Bottom dock: Tyre / Rim / Feel / Paint, the size pills and Done →.
    - Tyre: all 19 tyres in one strip.
    - Rim: the rims.
    - Feel: Air Soft / Stock / Hard (locked, tagged Solid or No rim, when there is no air) and Balance
      True / Lumpy / Wild.
    - Paint: the slots, in the size pills' place, and round swatches; a glass Buy bar sits above the dock for a look
      tried on.
  - The tyre codes are in the size pills' `aria-label` and `title` only.
  - `shedBench.js` adds `SHED_TABS`, `sizeTierLabel`, `AIR_STOPS`, `BALANCE_STOPS`, `allTyres`, `meters`,
    `offReason`, `done`, and the `airStop` / `balanceStop` picks; `psi`, `usual`, `weight` and `amount` still work.
- **Version** 1.38 / build 44 in `js/version.js` and `tyreroll-android/build.gradle.kts`.

Review (a separate reviewer, given the code). Fixed, each with a test seen to fail first:
- the tyre that is on was not brought into the strip's view when the Shed opened, because it was drawn while hidden;
- in two-player, Back did what Done does (Back is hidden there now);
- the Buy bar's place went stale when the dock changed height (a `ResizeObserver` follows it now);
- the Lug-Nut pill could run into the title on a 360 px phone (10,000 and over shows as 12k);
- a locked Air stop did not say why to a screen reader.

Also fixed: upright, Balance ran off the Feel strip (Air and Balance are on two lines there now, and the size is the
tier up top). Left as it is: while a look is tried on, the Buy bar covers the bottom of a big wheel on a wide screen,
and of any wheel at 360x560.

Checked (OBSERVED, in this container; headless Chromium renders in software, so it is not a phone):

- `npm test`: **1122 pass, 0 fail**.
- `tools/ui-smoke.cjs` at 915x412 and at 390x844: 119 checks ok each, 0 failed, 0 console or page errors. The Shed is
  21.4 % under glass on its side and 21.8 % upright (the limit is 22 %); a tyre from the strip, a size pill, Hard and
  Wild thrown; Done → back to the pad.
- `tools/capture.cjs cards`: 56 pictures at seven sizes from 360x560 to 1280x720, 0 errors, 0 warnings (the Home
  dock is now measured once its slide-in ends).
- Every Shed button is 48 x 48 or more, and Done and Buy are 56 or more.

**On the Nothing Phone (3a)** (About should say "version 1.38 (build 44)"):

1. The Shed: the wheel in the middle, clear of the glass, upright and on its side; a drag on the open woolshed still
   spins it.
2. Scroll the tyre strip with a thumb; tap S / M / L / XL and the tier up top; Hard and Wild, then throw.
3. Paint: try a look on, see the Buy bar, and check that the look is not on the throw until it is bought.
4. All the buttons are easy to hit, and none sits under the notch or the back-gesture edges.

### Phase 9 result (2026-12-12): release 1.39, build 45 (six playtest findings)

1. **Size pills on the Tyre bench only.** The S / M / L / XL pills show on Tyre and nowhere else; the tier button
   (`aria-label` "Tyre size M ...") still steps through the sizes.
2. **PUSH** (`js/ui/pushButton.js`): an amber glass pill on the pad, 96 x 56 px or more. A tap (under 180 ms) throws at
   power 0.88 (aimed at a spot: the spot's power). A hold charges from 0.25 to 1 over 0.85 s; the fill grows with
   `scaleX` and the camera winds up. Letting go throws, and a full charge is a snap. A cancelled press or a menu
   opening throws nothing. It shows on the pad (at boot, after the Shed, Worlds, Settings, ROLL AGAIN, and on my go
   in 1v1) and nowhere else. Using it dismisses the first-run finger prompt. The flick still works. `HUD_CEILING` is 7.
3. **Five Shed benches**: Tyre, Rim, Air (Soft / Stock / Hard), Weights (None / Balanced / Lopsided / Wobbly, then
   Light / Heavy / Max, off with None), Paint. The lead on the wheel is now curved, chamfered arcs with tapered ends
   that follow the rim barrel (or the inside of the crown on a bare tyre), in one indexed geometry and one draw call,
   dark satin lead-zinc (0x596068). Lopsided is one 70 degree arc; Wobbly two 55 degree arcs on opposite sides and
   faces; Balanced four 45 degree arcs on alternating faces.
4. **One tread per tyre across its sizes.** ATV is a quad/UTV mudder (22x8-10, 25x10-12, 28x12-14); the car's
   third size is 235/50R18; the tractor front is ribbed at every size; the drag slick is a slick at every size; the
   earthmover is loader sizes 20.5R25 / 23.5R25 / 29.5R25 (29.5R25 is still 624 kg, so heavy momentum is unchanged).
5. **No Tread pattern slot.** Eight look slots; the whitewall look is `wall.whitewall` only; old `pattern.*` ids are
   ignored.
6. **Real rims per vehicle.** Bike: spoked and aero alloy. Motorbike: wire and cast. Car: steel, alloy, chrome. ATV:
   steel, alloy. Wheelbarrow and forklift: steel. Truck: steel and alloy. Tractor and earthmover: tractor steel and
   heavy OTR. Aircraft: aircraft alloy. No wooden wheel: an old save with one gets the tyre's usual rim. New rims are
   free.

Screens are designed and checked at the user's phone (1080 x 2392 real pixels, about 412 x 915 CSS px) and 390 x 844,
not at 360 px (the user's call, 2026-12-12).

Review (a separate reviewer, given the code). Fixed, each with a check seen to fail first:
- size picks saved before 1.39 pointed at a different tyre once the size lists changed (an old 29.5R25 pick became
  the 410 kg tyre); they are moved by tyre code, else to the nearest weight, and the picks file now carries `v: 2`;
- after a long press (no click follows on Android) the next keyboard or TalkBack press of PUSH was swallowed;
- PUSH stopped its pointer events, so a first press could not wake the sound; it now also gets the press tick;
- PUSH showed, and filled, while a throw was already in (my 1v1 throw sent, a spot throw lining up); it hides then;
- opening Settings over a held PUSH left the camera winding up behind the card; it now lets go;
- Tread looks bought before 1.39 are paid back once at their price (`OLD_PATTERN_PRICES`).
Left as asked: the heavy OTR rim is offered on every ag tyre; the tap/hold edge at 180 ms (a 181 ms press throws at
about 0.27) is for the user to try on the phone.

### 1.40 (build 46, 2026-12-12): speed and score while rolling

Players asked to see their speed and score again. While the tyre rolls, the speed (km/h) shows to the left of the
distance and the score to the right; the distance never moves and the score grows to the right (landscape: pills
hanging off the distance pill; portrait: a three-cell row below the gear). The watcher in two-player sees the other
player's speed and score the same way. Review: the first portrait layout let the distance slide as the numbers grew
(seen in a browser check: 21 px), fixed. The HUD score is the live score; the result card's total comes from the
finished run and can differ (not measured).

### Phase 10 result (2026-12-12): release 1.41, build 47 (asked for as 1.40 / build 46)

Asked for as 1.40 (build 46), but 1.40 / build 46 was already published from this branch (the speed and score HUD), so
this release is numbered 1.41 / build 47 so that two different builds do not share one version.
- **No magpies.** The magpie, its swoop (which took 75 points) and every event, sound case, toast and scoring entry for
  it are gone; the 22 that stood beside Awhitu's lines are not placed. Japan's and Nepal's crows are now a `crow` kind
  of their own that only flies off out of the way (150 points to hit, never takes any). A test builds all four places
  and finds no magpie and nothing that swoops. Awhitu's top-down count (things to hit per 100 m square of land): 22
  empty squares where there were 21; the new one is x 376..476, z -724..-624, where a magpie was the only thing.
- **Toasts are one short line.** `TOAST_MAX = 28` characters (an emoji is one); `Shell.toast` cuts anything longer
  with an ellipsis (`clampToast`), and the pill does not wrap. Every toast the game writes was rewritten to fit
  (e.g. "Out of range · closest aim", "🧑‍🌾 Driver ejected!", "Match ended"); a test reads every `.toast(` call in
  main.js, mayhem.js and stuffAreas.js and measures each one.
- **Loading pill.** The brown loading box is a dark glass capsule with the owner's spinning tyre picture
  (`assets/ui/loading_tyre.webp`) and one line: "Loading Awhitu…", "Placing props…", "Adding foliage…",
  "Lighting hill…". It shrinks to a small pill at the top once the hill is drawn; the tyre stands still under
  reduced motion.
- `tests/propsync.test.mjs`: with the magpies gone, the switchback roll at aim 0.64 no longer felled its tree after
  the rolls before it; picked again at 0.76 (fells two). The checks are the same.

Review (a separate reviewer, given the code). Fixed, each with a check seen to fail first:
- A two-player match that ended on a version mismatch said only "Match ended": it now says "Update the other phone"
  or "Update this phone" (`matchEndToast`); any other end still says "Match ended".
- The world changed (no magpies, crows their own kind) but the two-player PROTOCOL had not: now 23, so a 1.40 and a
  1.41 phone are told to update instead of playing on different hills.
- A cut toast could end in a lone joiner or variation selector before the "…" (half of 🧑‍🌾); it no longer can, and
  `toast(0)` shows 0. (Characters are counted in code points, so a joined emoji counts as more than one.)
- A boot failure's several-line message sat in the round pill: the pill becomes a rounded card kept 24 px off the
  screen edges, and the tyre stops (seen in a browser check at 412 x 915).
Left as asked: the score to beat is shown short ("Beat 12.3k!", `shortScore`), so it is not exact; "Can't host" no
longer shows the error (it goes to the console); the empty square above is reported, not filled; 'warble' is unused.

### 1.42 (build 48, 2026-12-12): steer and BRAKE while rolling

While my own tyre rolls (never on the other player's go, nor once my run is over), a faint frosted steer button sits at
each side (60 x 60, 42 % at rest, clear while held) and a solid glass BRAKE pill at the bottom in the middle (64 high: rule 20's size for a primary action, where the brief said 56);
two thumbs can hold a side and BRAKE at once. Keyboard: arrows or A / D to steer, down or S to brake; a controller: left
stick or d-pad, left trigger or d-pad down. In two-player the watcher sees the steering in the tyre's path (no controls).
- Physics (`TyreBody._controls`, only while a hand is on it: with none, not one thing in the step changes, and a test
  shows it is never called): steer turns the whole tyre gently (0.42 rad/s at most, less when fast or leaning, a
  quarter of that in the air, none afloat) with a slight lean into the turn. Brake slows the rolling along the ground
  and the spin with it: 2.8 m/s^2 and a little of the slope's pull at speed, firmer below 3.8 m/s until it beats the
  slope, so held at the end it stops even a dump truck on a 6 degree hill (under 3 s from 3 m/s, in a test). Afloat:
  2.2 m/s^2 of extra drag.
- A run braked to a stop (BRAKE held, under 0.55 m/s) ends at once and quietly, not "out of puff".
- Changed from the brief: the brake still holds a tyre that has come to a stop (`state 'stopped'`); letting go there let a
  dump truck roll off down the slope again. Nothing is stopped from bubbling (the touch layer is not a parent of the
  buttons, and the page must still see the press to wake the sound, rule 17); preventDefault only.
- Not verified: the feel on the phone (how much steer, how hard the brake), and whether the steer buttons at 42 % are
  easy enough to see over bright grass.
Review (a separate reviewer, given the code). Fixed, each with a check seen to fail first:
- In the Pause card the arrow keys did nothing (the steer keys took them, as a paused run is still a run): the run's
  keys are now only its own while it rolls unpaused with no card over it (`runKey`).
- The brake was stronger than any grip: held, a tyre stood still on a 70 degree face, or against a wall. It is now no
  more than mu times the load on it (a deck or roof: mu 0.6), so it slides down a face too steep to stand on.
- A held brake hid "out of puff", so a crawl the brake could not stop (on a deck: the braked stop needed the ground)
  could run to the two-minute cap. Both fixed (`body.grounded`).
- Silent (rule 15): a squeal of rubber as BRAKE goes on, a soft swish as a steer starts, a ding at a braked stop.
- Smoothing as `1 - exp(-dt / tau)` (rule 9); `__tyre.endReason` says how a run ended, and the smoke check now
  requires 'braked'.
Left: the watcher is not told a run was braked to a stop (as with any other stop, it sees the tyre stop); the cost of
three blurred buttons over the scene on the phone is for the user to watch for (frame drops while rolling).
