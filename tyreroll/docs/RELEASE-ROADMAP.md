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
- [ ] Phase 6: Full Regression Suite, Prop Placement Audit & Android APK Sync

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
| Awhitu | 428,842 | 434,489 | 21,488 | 19,938 | 432 | 432 |
| Kumano | 1,679,328 | 1,579,732 | 21,616 | 20,457 | 745 | 745 |
| Ghandruk | 1,077,670 | 975,198 | 19,008 | 18,012 | 340 | 340 |
| Kenepuru | 419,651 | 439,345 | 20,093 | 18,852 | 229 | 229 |

(Kumano and Ghandruk were over 440,000 before this phase and still are: the test enforces the budget on Awhitu only.)
No new draw calls anywhere.

- **Trees (flora.js).** The drawn trunk (`trunkGeo`: 6 sides, flared at the root, rings at 0, 0.35 and 1; 24 triangles,
  was 13) now goes up into the crown: `TRUNK_TOP` per species (the collider still stops at `trunkFrac`, unchanged).
  Boughs run from the trunk into every side lump: pōhutukawa, macrocarpa, kōwhai (a fork and an upper-centre lump),
  apple, momiji, kaki, rhododendron, alder, beech, tōtara; black pine (leader into the top pad, a limb into the
  [0.36, 0.62, 0.12] pad, the low limb ends inside its pad); cabbage tree (5-sided arms to each tuft and a collar under
  the leaves); mānuka and kānuka (a second stem from the foot into the side clump); ponga and nīkau (the crown starts
  below the trunk top). Pine and deodar: every tier closed underneath, tiers overlapping, a slender spire as the top
  tier. Crowns sit lower or are less flat underneath. Big crowns use a 60-face ball (was an 80-face one) so that the
  bridges cost nothing: canopy triangles per tree went e.g. pōhutukawa 138 → 118, macrocarpa 132 → 112, beech 132 →
  120, black pine 84 → 110, kōwhai 78 → 98, cabbage 54 → 70, pine 46 → 46. Small trees' boughs are 3-sided.
- **Scenery trees (scenery3d.js).** The pōhutukawa has four crooked 5-sided boughs (two pieces each) into the -X, +Z,
  -Z and top puffs (142 → 222 triangles, 1 m tall). The cabbage tree's forks and the ponga's trunk were checked and
  already reach their bursts; all three now record their wood and leaves (`sceneryParts`) for the test.
- **Shapes (stuff.js `SHAPES`).** New: `rbox`/`rboxs` (chamfered box, 44), `rbar` (octagonal bar, 28), `rtop` (20),
  `sleeve` (8), `vanBody` (44), `caravanBody` (52), `boatHull` (pointed bow, V keel, 52), `trough` (an open tub: tapered
  sides, rim, well and floor, 28), `archBox` (52), `cyl5`. `carBody`/`carCabin` keep one bevel segment (44/28).
  `stuffGeo` drops faces nobody can see: ones inside another solid box part, and the base of a thing that never moves.
- **Props.** Caravan, ice-cream van, vintage tractor, tanker cab, kei truck, snowmobile, dinghy; wheelie bin, BBQ (arched
  hood), kennel, chicken coop, beehive, garden shed, wheelbarrow and bathtub (tubs), piano, portaloo, chilly bin, hay
  and wool bales, container, fridge, TV, couch, mattress, futon pile, petrol pump, vending machine, konbini, toll booth,
  vinyl house (one arched tunnel). Letterbox: arched, with a newspaper tube and a flag. Quad: bevelled chassis and
  fenders, a tapered tank and saddle, a headlamp. Plane: tapered fuselage, cowling and spinner, bubble canopy, swept
  fin. Turbine nacelle and balloon basket bevelled. Moored boat, feed barge, tinny, launch and yacht: pointed hulls.
- **To stay in budget**, some things were made cheaper than the first draft: the pine's tiers have one point fewer
  each (the closed undersides then cost what the open ones did); mānuka and kānuka have two stems from the foot, not
  three (the trunk is one of them); wool bale and fridge are upright octagonal bars; the TV's rabbit ears are thin
  boxes, not 7-sided rods; bathtub feet and sandcastle turrets are 5-sided. Before these, Kenepuru measured 452,373.

Tests: new `tests/flora-visuals.test.mjs` (8): every tree's wood is joined to the trunk, at least 0.08 of it is inside
the leaves, and every lump of leaves has wood in it (fails with `TRUNK_TOP` emptied: "pine: foliage 4 (whorl) has no
wood in it"); the scenery boughs reach every puff (fails with the pōhutukawa boughs cut short); the trunk's rings and
flare; pine/deodar tiers; ponga/nīkau overlap; every new shape is finite, outward and inside its unit box; the tub has
end walls (fails on the first-draft U-shaped trough, which had none: a bathtub with open ends, seen in a picture);
the upgraded props use bevelled parts; `stuffGeo` hides only what is inside.

Checked: the eight test files named for this phase, 77 of 77 pass. `npm test`: 1102 of 1105 pass; the same 3 fail as
before this phase (two in `feel.test.mjs`, one in `propsync.test.mjs`). Pictures looked at: every tree species and
the three scenery trees side by side with the old build, the vehicles, props and big props in a model gallery, and
in the game the letterbox, quad, plane, turbine and the three boats (0 console errors); `tools/capture.cjs closeups`
0 errors, 0 warnings. Not checked: frame rate on the Nothing Phone (3a). Walk Kenepuru's bush (the most trees) and
Kumano's town (the most props), and look for any drop below 60 fps or a hitch when the farm fill packs in.
