# Tyre Roll: Awhitu — rigid-body and contact dynamics: literature model, audit, fixes

Scope: rolling, stability, impact, friction, rolling resistance, aerodynamics, terrain contact, throwing.
Tyre structural mechanics (stiffness, damping, carcass modes) is covered by a separate document; it is touched here
only where the contact law needs it.

**Code revisions audited** (the physics was being edited by other agents while this was written, so every
measurement names its revision):

| Tag | Commit | What it is |
|---|---|---|
| **A** | `f01bae1` | the first build the player gave feedback on (single terrain sample, 3 tread points) |
| **B** | `388d97a` | pass-2 work in progress (per-point terrain samples, pressure-based sink, `tuning.js`) |
| **C** | `f384c04` | newest commit when the audit ended (more crown angles, plane-fit for the lying tyre) |
| **P** | B + scratch patch | prototype of the contact fix recommended in section 7 (not in the repository) |

**Evidence flags** used throughout:
`[V]` confirmed in a search result this session · `[M]` quoted from memory of the named primary source, not re-read
(page fetching was blocked by the session's network allow-list, so no full text could be opened) ·
`[D]` derived in this document · `[E]` measured against the real code in this audit.
Treat every `[M]` number as "check the book before publishing it", not as verified.

Experiment scripts: `/tmp/claude-0/-home-user-keziahstory/0431afc1-d795-5d27-bf4d-df6a6832795b/scratchpad/research_dynamics/`
(temporary directory; `lib.mjs` plus `e1`…`e7`, each runs with `SNAP=snap|snap2|snap3|snap2p node <script>`).
The recipes are restated in section 10 so the tests can be rebuilt without them.

---

## 0. Top findings

1. **The equations of motion are right; the contact geometry and ground model are what is wrong.** Rolling
   acceleration, gyroscopic turn rate, critical speed, spin-to-speed on landing and sliding distance all match
   closed-form theory within 3–6 % `[E]` (section 1, and `tools/validate.mjs`).
2. **The contact potential is discontinuous at terrain facet edges, so kinks kick the wheel.** On a 20° concave
   kink a 1.1 kg bike wheel rolling at 3 m/s is thrown 2.2 m high in A, 0.6–1.3 m in B, 0.02–0.13 m in C; rigid
   impact theory says 0.02 m. At 10 m/s a car wheel hops 0.54 m (A), 0.47 m (B), 0.42 m (C) against 0.27 m theory.
   The prototype P gives 0.25–0.31 m `[E]`.
3. **Ground-type boundaries inject energy.** A wheel sitting in a "sink layer" meets stiff ground at full depth when
   the ground type changes: truck wheel lifted 0.43 m (A, B), bike wheel 3.9 m (A) and 17 m (B) in one event `[E]`.
4. **Lying/wobbling tyres are kicked by plane switching**, worst in C: on the real hill the bike wheel took 65
   spurious energy gains while lying or wobbling, the largest 1.7 kJ (155 m of lift for a 1.1 kg wheel) `[E]`.
5. **Static sink is not physical.** A free 1.1 kg bike wheel rests 40 mm deep in long grass and 73 mm in mud in A
   (the same as an 18 kg car wheel), 30 mm and 67–80 mm in B/C. Bekker pressure–sinkage with the wheel's own
   weight gives 1–3 mm `[D]`. This is the standing "clipping".
6. **Landing penetration is mostly legitimate tyre squash and must be drawn as squash.** A car wheel dropped 1 m
   compresses 33 mm, from 3 m 55 mm, and bottoms on the rim near a 4.4 m drop `[E][D]`. `tools/clipcheck.mjs`
   still reports up to 115–190 mm of penetration that is not passed to the renderer on landings (B).
7. **No static friction.** Regularised Coulomb creeps at `v_reg·tanθ/μ`: a tyre lying on a 25° paddock slides at
   85 mm/s for ever and `stopped` never fires above about 15° `[E]`.
8. **Vegetation drag scales with mass, which is backwards.** Every wheel, bike to tractor, is held to 17–22 km/h
   on a 20° long-grass slope in A/B and 5–13 km/h in C `[E]`. The force should scale with tyre width and v².
9. **Bouncing down a hill is driven by roughness, not by the slope.** On a smooth incline hops must die by e² per
   hop (the code does this). Sustained hops need bumps or benches: steady hop speed `v_n ≈ e·v·sinβ/(1−e)`, so hop
   height grows with v² `[D]`. Restitution in the code is speed-independent and too low on firm ground.
10. **Air drag and throwing are close enough.** `Cd = 0.9` on `2RW` is about 50 % above the literature value for an
    isolated wheel (0.5–0.65 `[M]`), but the hill, not drag, limits speed. The pass-2 throw curve agrees within
    10 % with a 300 J energy model up to 18 kg `[D]`; `shoveMaxSpeed: 7` m/s is too high for an un-liftable wheel.

P0 list (detail in section 9): (1) continuous contact potential over kinks, (2) no energy jump at ground-type
boundaries, (3) lying/wobbling ring contact without plane switching, (4) physical sink and squash reporting.

---

## 1. Rolling axisymmetric body: equations and stability

Notation: mass m, outer radius R, axial inertia `C = κa·m·R²`, diametral `A = κd·m·R²`, speed v, spin `ω = v/R`,
lean φ from vertical, yaw rate Ω. Thin disk: κa = 1/2, κd = 1/4. Thin hoop: κa = 1, κd = 1/2. Real wheels in the
catalogue: κa 0.53–0.67, κd 0.30–0.34 (bare tyre 0.80 / 0.45) `[E]`.

**Rolling down a slope θ, no slip** (standard):
`a = (g·sinθ − Crr·g·cosθ) / (1 + κa)`.
Rolling resistance modelled as a torque `Crr·N·R` about the axle gives exactly this, so the code's treatment is
correct `[D]`. Needs friction `μ ≥ tanθ·κa/(1+κa)`: 0.21 at 30° for κa = 0.55, so a wheel never slips while
rolling on anything in the ground table.

**Upright stability** (linearised rolling disk; Routh, O'Reilly). Lean and yaw couple as
`A·Ω̇ = C·ω·φ̇` and `(A + mR²)·φ̈ = m·g·R·φ − (C + mR²)·ω·Ω`. Eliminating Ω:

- stable if `v² > v_c² = g·R·κd / (κa·(κa + 1))` `[D]`
- disk: `v_c² = gR/3`; hoop: `v_c² = gR/4` (hoop value confirmed `[V]`; disk value `[M]`)
- above v_c the lean oscillates at `ω_w² = [κa(κa+1)/κd · ω² − g/R] / (κd + 1)`, about 1.5× the spin rate at speed
- below v_c the lean grows as `exp(t·√((g/R − κa(κa+1)ω²/κd)/(κd+1)))`; at rest the time constant is
  `√((κd+1)R/g)` = 0.21 s for a car wheel.

**Lean-induced turn (steady precession)**, small lean: `Ω = g·tanφ / (v·(1 + κa))`, path radius
`ρ = (1 + κa)·v² / (g·tanφ)` `[D]`. A point mass (bicycle with rider) has `ρ = v²/(g·tanφ)`; the wheel turns
(1+κa) times wider because spin and rolling momentum both resist.

**Wobble and settle ("Euler's disk")**: once the wheel is far over, it rolls on its edge with the contact point
circling at `Ω_p² = g / (κd·R·sinα)` where α is the angle between the wheel plane and the ground (thin disk:
`4g/(Rα)`, Moffatt 2000 `[M]`). The rate diverges as α → 0 and the motion ends abruptly; rolling friction, not air,
is the main dissipation in later studies `[V]`. For a tyre of width W the edge is the shoulder at radius ≈ a and
the motion stops when the sidewall slaps flat, typically after 1–3 s.

**Numbers to test against** (frictionless theory, thin-wheel formulas with the catalogue inertias):

| Quantity | 205/55R16 on steel (18.0 kg, R 0.316, κa 0.534, κd 0.297) | 700×28c bike wheel (1.1 kg, R 0.338, κa 0.601, κd 0.301) |
|---|---|---|
| a on 15° / 30° (Crr = 0) | 1.66 / 3.20 m/s² | 1.59 / 3.06 m/s² |
| v_c (thin-wheel) | 1.06 m/s | 1.02 m/s |
| lean wobble at 5 m/s | 3.6 Hz | 3.6 Hz |
| lean wobble at 10 m/s | 7.2 Hz | 7.3 Hz |
| turn at v = 8 m/s, lean 10° | ρ = 57 m (thin-wheel; a wide tyre differs, section 2) | ρ = 59 m, Ω = 0.135 rad/s |
| edge-rolling rate at α = 5° | 34.6 rad/s | 33.1 rad/s |

Measured `[E]` (B; A is the same within noise): bike wheel with 2° initial lean on rigid flat ground falls at
0.3–1.1 v_c (after 0.9 s, 1.1 s, 4.4 s, 7.6 s) and stays up at 1.5 v_c and above. `tools/validate.mjs` gets yaw
rate / theory = 0.96 for the bike wheel at 10° and 20° lean. Rolling acceleration is 2–5 % under theory.
Torque-free flight conserves L exactly (the update rotates the axle about L/A, which preserves L·u) `[D]`.

**What the game should do.** Keep the integrator and inertia model. Add the four formulas above as regression
tests (section 10, T1–T4). Do not script wobble or fall: they come out of the equations already.

Sources: O'Reilly, "The dynamics of rolling disks and sliding disks", Nonlinear Dynamics 10 (1996) `[M]`;
McDonald & McDonald, "The rolling motion of a disk on a horizontal plane", https://arxiv.org/abs/physics/0008227
(title and small-oscillation results `[V]`); Batista's stability note, https://arxiv.org/pdf/physics/0507124 `[V]`;
Moffatt, Nature 404, 833 (2000), https://www.nature.com/articles/35009017/ `[V]` for the paper, `[M]` for the
formula; Routh, *Advanced Dynamics of a System of Rigid Bodies* `[M]`.

---

## 2. Finite tread width

A real tyre touches over a crown, not a knife edge. Three cases, by transverse crown radius ρc `[D]`:

| Profile | Contact shift at lean φ | Gravity torque about the contact | Consequence |
|---|---|---|---|
| Round (bike, motorbike): ρc ≈ W/2 | `ρc·sinφ` toward the lean | `m·g·(R − ρc)·sinφ` | same as a thin wheel with R → R − ρc in v_c: 4 % for a bike tyre, about 11 % lower v_c for a 120 mm motorbike tyre |
| Flat crown, half-width b, then shoulder radius rs (car, truck) | jumps to the shoulder, ±b | restoring `m·g·(b·cosφ − R·sinφ)` until `tanφ = b/R` | statically stable for |φ| < atan(b/R): 12° for the car wheel, 10° for the truck wheel as modelled |
| Crowned with ρc > R (some wide tyres) | `ρc·sinφ` | restoring | stable at any speed, like a roly-poly toy |

Consequences that match what loose car wheels are seen to do:

- **Wide tyres self-right.** Inside the stable band gravity stands the wheel back up, so the gyroscopic turn is
  *away* from the lean. `validate.mjs` measures −0.55× the thin-wheel yaw rate for the car wheel at 10° `[E]`;
  that is correct for a rigid flat-crowned cylinder, not a bug.
- **They rock.** Released vertical on a side slope steeper than `sinβ = (√(a²+b²) − a)/(2b)` (3.5° for the car
  wheel) a frictionless rigid cylinder has enough energy to rock over its downhill shoulder and fall `[D]`. The
  code does this at 5° `[E]`. A real tyre loses energy each time the tread slaps flat; add a small rocking loss
  (below) or the wheel topples too readily when parked across a slope.
- **Camber thrust** (lateral force of a leaned, rolling pneumatic tyre toward the lean; for small angles
  `F_y = C_γ·γ` `[V]`; about `N·tanγ` for motorcycle tyres and a small fraction of that for car tyres `[M]`,
  Pacejka ch. 11) is a contact-patch effect. For a free wheel the rigid no-slip contact already supplies whatever
  lateral force the motion needs, so no separate camber-thrust term is required.
- **Drilling (pivot) torque** when the wheel yaws on its patch: `M_z ≈ (2/3)·μ·N·r_p` for full spin on a circular
  patch of radius r_p (uniform pressure) `[D]`; it fades as 1/v once rolling, because each tread element is in the
  patch only for a time `L/v` (brush model, Pacejka ch. 3 `[M]`). For a free car wheel r_p is about 3 cm, giving
  roughly 2 N·m; the code's `μ·N·W·0.12 / (1 + v/0.5)` gives 2.4 N·m `[D]`. Adequate.

**What the game should do.** Keep the rounded-cylinder shape. Evaluate the shoulders against the real terrain
(section 7). Add a rocking loss: when the load moves from one shoulder to the other, remove a fraction of the
roll rate about the travel axis; Housner's rocking-block ratio for a rigid block is
`r = (1 − 1.5·sin²α)²` per slap with `α = atan(b/a)` `[M]`, about 0.83 in energy for the car wheel; use 0.5–0.7
for a pneumatic tyre. Test T5.

Sources: Pacejka, *Tyre and Vehicle Dynamics* (brush model, camber, turn slip) `[M]`;
https://en.wikipedia.org/wiki/Camber_thrust `[V]`; Housner, "The behavior of inverted pendulum structures during
earthquakes", BSSA 53 (1963) `[M]`.

---

## 3. Impact and bounce

### 3.1 Normal contact law

**Linear spring–damper (what the code uses):** `F = k·δ + c·δ̇`, `c = 2ζ√(k·m)`.

- With tension allowed: `e = exp(−πζ/√(1−ζ²))`, independent of speed.
- With the force clamped at zero (as coded) contact ends early and e is higher. Schwager & Pöschel give, for
  β = c/2m, ω0² = k/m, ω = √(ω0² − β²): `e = exp[−(β/ω)(π − atan(2βω/(ω²−β²)))]` for β < ω0/√2 `[M]`
  (paper identified `[V]`). Target 0.65 → 0.67; 0.44 → 0.50; 0.26 → 0.37.
- The force is discontinuous at touch-down (`c·v` at δ = 0): a 4.4 m/s landing of the car wheel starts at 4 kN,
  23 g, in one substep `[E]`. Harmless for the trajectory, harsh for audio and for the squash animation.
- Peak squash `δ_max ≈ v_n·√(m/k)`: 8.7 mm per m/s for the car wheel, 2.4 for the bike wheel, 9.1 for the truck
  wheel. Contact time ≈ π/ω0: 27 ms, 7.8 ms, 28 ms `[E]`.

**Hunt–Crossley (recommended):** `F = k·δⁿ·(1 + χ'·δ̇)`, zero at touch-down and at separation, no tension, energy
loss rising with speed. Damping factor for a target e at impact speed v0:
Hunt–Crossley `χ' = 3(1−e)/(2·v0)` (good for e > 0.7); Lankarani–Nikravesh `3(1−e²)/(4·v0)`;
Flores et al. `8(1−e)/(5·e·v0)` (valid for all e) `[M]` (the papers and their ranking — Flores closest to the
target e across the range, the other two 25–45 % off at low e — are `[V]`). Use n = 1 for a tyre (measured
load–deflection is close to linear).

Pseudo-code:

```
on first substep of a contact episode:  v0 = max(penRate, 0.5)        // m/s; floor keeps damping finite at rest
chi = 8 * (1 - e) / (5 * e * v0)                                       // Flores
F   = k * pen * (1 + chi * penRate);  if (F < 0) F = 0
resting contact (|penRate| < 0.2 for 50 ms): switch to c = 2*0.3*sqrt(k*m) scaled by min(1, pen/pen_static)
```

**Restitution should depend on what stores the energy.** Tyre spring k_t and ground spring k_g are in series, so
they share the stored energy as 1/k. With tyre restitution e_t and ground restitution e_g `[D]`:

`e² = (e_t²/k_t + e_g²/k_g) / (1/k_t + 1/k_g)`

For the car wheel (k_t 237 kN/m, e_t 0.65) on firm pasture (k_g ≈ 0.8 MN/m in B, e_g 0.25) this gives 0.58, not
the 0.44 the code produces by multiplying factors `[E]`. Physical reason: on firm ground the air spring, which
loses little, does the storing.

**Soft ground is plastic.** Soil yields when contact pressure exceeds its bearing strength, and the work is not
returned. Rockfall codes capture this with a normal restitution that falls with impact speed,
`R_n(v) = R_n0 / (1 + (v_n/9.14 m/s)²)` (Pfeiffer & Bowen, CRSP) `[M]`, and tabulated values: rock 0.35, soil
0.30, talus 0.32 (RocFall defaults `[V]`), "top-soil with vegetation" 0.30 normal / 0.80 tangential `[V]`, asphalt
0.40 / 0.90 `[V]`. Those are for rigid rocks, where all the deformation is in the ground; a tyre is far softer
than firm soil, so use them only as the ground-side e_g. Measured in B `[E]`: mud gives no rebound at all below a
3 m drop for the car wheel (0.13 at 3 m), which is believable.

**Measured restitution, revision B** (drop upright on flat ground; e = v_out/v_in) `[E]`:

| Wheel | Ground | target e | 0.05 m | 0.25 m | 1 m | 3 m | max squash at 1 m / 3 m |
|---|---|---|---|---|---|---|---|
| car/steel | rigid | 0.65 | 0.65 | 0.66 | 0.68 | 0.66 | 33 / 55 mm of 113 |
| car/steel | pasture | 0.44 | 0.12 | 0.35 | 0.44 | 0.44 | 35 / 55 mm |
| car/steel | mud | 0.26 | 0 | 0 | 0 | 0.13 | 75 / 91 mm |
| bike | rigid | 0.62 | 0.63 | 0.66 | 0.68 | 0.64 | 9 / 15 mm of 27 |
| bike | pasture | 0.42 | 0.13 | 0.33 | 0.40 | 0.45 | 19 / 26 mm |
| truck | rigid | 0.60 | 0.59 | 0.62 | 0.63 | 0.62 | 34 / 57 mm of 236 |
| truck | pasture | 0.41 | 0 | 0.28 | 0.38 | 0.41 | 46 / 73 mm |

In A the pasture squash was 60 / 91 mm for the car wheel because the ground spring was soft (most of it was the
paddock yielding elastically, which firm turf does not do).

### 3.2 Time step

Semi-implicit Euler on `ẍ = −ω0²x − 2ζω0ẋ` with the damper evaluated explicitly is stable when
`(ω0h)² + 4ζ(ω0h) < 4` `[D]`: ω0h < 1.76 at ζ = 0.13 (e = 0.65), < 1.14 at ζ = 0.6. For restitution accurate to a
few per cent keep ω0h ≤ 0.3 (ten substeps per half-period). At h = 1 ms that is `k ≤ 9×10⁴·m_eff` N/m.
Off-centre contacts see `m_eff = 1/(1/m + r⊥²/I)`, about m/3 for a sidewall ring contact `[D]`.

| Wheel | f_n = ω0/2π | ω0h | with rim-strike stiffness (×6) |
|---|---|---|---|
| bike 28-622 | 64 Hz | 0.40 | 0.99 |
| mountain bike | 34 Hz | 0.21 | 0.52 |
| car on steel | 18 Hz | 0.12 | 0.28 |
| truck | 18 Hz | 0.11 | 0.27 |
| tractor / haul | 6 / 5 Hz | 0.04 / 0.03 | 0.09 / 0.08 |

`[E]`. Everything is stable at 1 kHz; the bike wheel is the only one near the accuracy limit and its measured e is
still within 0.06 of target. The existing clamp (ω0h ≤ 0.5) never engages for the catalogue.

### 3.3 Oblique impact with spin

Rigid wheel, normal speed v_n, tangential speed v_t, contact slip `u0 = v_t − ωR`, normal restitution e_n,
tangential restitution e_t (0 = rolls out of the bounce; balls that grip show +0.1 to +0.3, baseball on bat
0.14 ± 0.02, Cross `[V]`; a ball that slides throughout has negative e_t `[V]`).

- Impulse needed to grip: `J_grip = m·u0·(1 + e_t)·κa/(1 + κa)`; available: `J_max = μ·(1 + e_n)·m·v_n` `[D]`.
- **Grip** (`J_grip ≤ J_max`): `v_t' = v_t − (1+e_t)·κa·u0/(1+κa)`, `ω'R = ωR + (1+e_t)·u0/(1+κa)`.
  With e_t = 0: `v_t' = (v_t + κa·ωR)/(1 + κa)`. Topspin adds speed, backspin removes it, no spin costs
  κa/(1+κa) = 35 % of the speed.
- **Slide throughout** (`|u0|/v_n > μ(1+e_n)(1+κa)/κa`): `v_t' = v_t − μ(1+e_n)·v_n·sign(u0)`,
  `ω'R = ωR + μ(1+e_n)·v_n·sign(u0)/κa`. For a sphere (κ = 2/5) the threshold is the familiar 7μ(1+e)/2.
  Cross: balls arriving below about 20° to the surface slide throughout `[V]`.

Measured `[E]` (B): landing at v_t = 10, v_n = 3 m/s, no spin. Rigid ground (μ 0.9): v_t' = 6.29 (theory 6.52,
grip). Pasture (μ 0.55): 7.55 (theory 7.72, slide). The regularised friction reproduces both regimes; no
tangential spring is needed for a tyre.

### 3.4 Benches, bumps and hop sequences

- **Why a launch angle is predictable.** A rigid wheel's centre follows the terrain dilated by R. On a convex
  feature whose centre-path radius is ρ_c the wheel leaves when `v² > g·ρ_c·cosθ`; at a sharp lip ρ_c = R, i.e.
  above 1.8 m/s for a car wheel. It leaves tangent to the surface it was on, so the launch direction is the bench
  surface direction at the lip `[D]`.
- **Flight off a bench.** Launch at φ0 above horizontal onto a face falling at θ: distance along the face
  `L = 2v²·cosφ0·sin(φ0+θ)/(g·cos²θ)`, height above the face `h = (v·sin(φ0+θ))²/(2g·cosθ)`, landing normal speed
  `v·sin(φ0+θ)` `[D]`. Level bench, 30° face, 15 m/s: L = 31 m, h = 3.3 m, landing at 7.5 m/s normal.
- **Concave kink of angle Δ** (bottom of a bench, sheep-track riser): normal speed `v·sinΔ` is reversed with e_n.
  Hop height above the new facet `h = (e_n·v·sinΔ)²/(2g·cosΔ)`: 0.27 m at 10 m/s, 1.07 m at 20 m/s for Δ = 20°,
  e_n = 0.65 `[D]`.
- **Smooth incline.** Relative to the slope the normal speed just reverses and shrinks by e each hop, while
  gravity only adds tangential speed. Hop heights fall by e² per hop and total hopping time is finite
  (`2v_n0/(g·cosθ·(1−e))`) `[D]`. Measured `[E]`: 1.78, 0.78, 0.35, 0.15, 0.06 m on a rigid 30° plane
  (ratio 0.44 = 0.66²). So a smooth slope cannot make a tyre bounce higher.
- **Rough slope** (bumps of local angle β at each landing): `v_n,next = e·(v_n + v·sinβ)`, steady hop speed
  `v_n* = e·v·sinβ/(1−e)`, hop height `v_n*²/(2g·cosθ)` ∝ v² `[D]`. Per hop the slope gives
  `Δv_t ≈ +2·e·v_n,in·tanθ` and the bump takes `≈ (1+e)·β·v_n,in`, so the wheel keeps accelerating while
  `2e·tanθ > (1+e)·β`: on a 30° face with e = 0.5 that holds for bumps up to about 22° `[D]`.
  So a real tyre does bounce higher and faster down a rough 30° face, until air drag or a soft landing stops it.
  Example: e = 0.65, v = 20 m/s, β = 10° gives 6.5 m/s hops, 2.4 m high, 1.5 s and 30 m long.
- Rockfall practice agrees in kind: free fall above about 76°, bouncing between about 45° and 76°, rolling below
  about 45° for rigid rocks (Ritchie 1963 `[V]`), and 75–86 % of the fall energy lost at the first impact `[V]`.
  A pumped tyre restores far more than a rock (e_n 0.6–0.85 against 0.3–0.4), so it bounces on gentler ground.

**Field data for runaway wheels** (what could be found): a separated truck wheel "is hardly slowed down" and
closing speeds with oncoming traffic "can easily exceed 100 mph" (MEA Forensic `[V]`); wheels routinely clear
median barriers and enter windscreens (multiple police reports `[V]`); Ontario recorded about seven separations a
month (Woodrooffe `[V]`). Cooper's Hill cheese (3–4 kg, 180 m, gradient between 1:3 and 1:2) is reported at
"up to 70 mph", a press figure with no measurement behind it `[V]`. A Japanese TV programme rolled six tyres down
a ski jump and clocked speed and distance; the numbers could not be recovered `[V]`. No measured bounce heights
were found; treat hop heights as theory only.

**What the game should do.**
1. Replace the linear damper by the Flores/Hunt–Crossley form (P2: cosmetic for the trajectory, real for audio
   and squash).
2. Combine restitution by the series energy rule; make the ground side fall with impact speed and cap the ground
   force at a bearing pressure (section 5) so soft ground absorbs rather than returns.
3. Leave oblique impact alone.
4. Fix the terrain contact (section 7); then hop heights follow the formulas above and can be tested (T7–T9).

Sources: Hunt & Crossley, J. Appl. Mech. 42 (1975) `[V]`; Lankarani & Nikravesh (1990) `[V]`; Flores et al.,
Multibody Syst. Dyn. 25 (2011) `[V]`; comparison https://arxiv.org/pdf/2001.01344 `[V]`; Gilardi & Sharf,
Mech. Mach. Theory 37 (2002) `[M]`; Schwager & Pöschel, https://arxiv.org/abs/cond-mat/0701278 `[V]`; Cross,
Physics Today 61(9) 84, https://physicstoday.aip.org/article/61/9/84/413456 `[V]`; Cross & Nathan,
https://arxiv.org/pdf/physics/0605040 `[V]`; Brach, *Mechanical Impact Dynamics* `[M]`; Stronge, *Impact
Mechanics* `[M]`; RocFall table,
https://www.rocscience.com/help/rocfall/documentation/slope/materials/reference-tables/rocscience-coefficient-of-restitution-table-in-rocfall
`[V]`; https://nhess.copernicus.org/articles/18/3045/2018/ `[V]`;
https://www.meaforensic.com/wheel-separation-accidents/ `[V]`;
https://hvttforum.org/wp-content/uploads/2019/11/Heavy-Vehicle-Wheel-Separations-Exploring-The-Causes-Woodrooffe.pdf `[V]`.

---

## 4. Friction at 1 kHz

| Model | What it gives | Cost | Verdict here |
|---|---|---|---|
| Regularised Coulomb `F = μN·min(1, v/v_reg)` (coded, v_reg 0.1 m/s) | sliding and rolling correct; no true sticking | trivial | fine while moving; creeps at rest |
| Stick–slip with an anchor spring (Dahl / elasto-plastic) | true static friction, zero creep | one stored vector per contact | **use this** |
| LuGre (Canudas de Wit et al. 1995 `[V]`) | stiction, Stribeck, pre-sliding hysteresis | stiff ODE; known drift under varying load below break-away `[V]` | not needed |
| Brush tyre model (Pacejka) | force vs slip ratio and slip angle, relaxation | per-patch integration | not needed for a free wheel: slip is tiny except in impacts |

The regularised law is a linear slip law `F/N = μ·v_slip/v_reg`. Rolling down 30° needs a slip of only
`v_reg·tanθ·κa/((1+κa)·μ)` = 0.04 m/s `[D]`, which is invisible. At rest it is not: a body on a slope θ slides at
`v_reg·tanθ/μ`.

Measured `[E]` (A, B and C identical): tyre lying flat on pasture (μ 0.55, should hold up to 28.8°):

| Slope | creep speed | theory `v_reg·tanθ/μ` | `stopped` event |
|---|---|---|---|
| 5° | 15.9 mm/s | 15.9 | fires while still moving |
| 15° | 48.7 mm/s (truck 51) | 48.7 | fires for the car wheel, never for the truck wheel |
| 25° | 84.8 mm/s | 84.8 | never fires |

**Stick–slip recipe** (per contact; s is the stored tangential stretch):

```
s += vt * h                                   // vt = tangential velocity of the contact point
Ft = -kt_tan * s - ct_tan * vt
Fmax = (sticking ? mu_s : mu_k) * N
if (|Ft| > Fmax) { Ft *= Fmax / |Ft|;  s = -(Ft + ct_tan * vt) / kt_tan;  sticking = false }   // slip: anchor drags
else sticking = true
on contact loss: s = 0
```

`kt_tan ≈ 0.5…1.0 × radial stiffness` (carcass shear) but no more than `0.25·m_eff/h²` with `m_eff = 0.4m`;
`ct_tan = 2·0.7·√(kt_tan·m_eff)`; `mu_s = 1.1·mu_k` on hard ground, equal on grass, mud and sand. Keep the present
regularised law above |vt| ≈ 0.5 m/s if blending is easier.

**Friction coefficients (rubber tyre).** Reliable table values could not be re-verified online; use as ranges.

| Surface | sliding μ | note |
|---|---|---|
| dry asphalt / chip seal | 0.7–0.9 | measured drag factors 0.61–0.76 on dry pavement in one reconstruction report `[V]` |
| wet asphalt | 0.5–0.7 | `[M]` |
| compacted gravel | 0.55–0.65; loose 0.35–0.5 | `[M]` |
| dry grass | 0.35–0.55; one measured grass median 0.68 `[V]` | `[M]` for the range |
| wet grass | 0.2–0.35 | `[M]` |
| mud | 0.2–0.4 | `[M]` |
| dry sand | 0.4–0.6 | `[M]` |

The `grounds.js` values sit inside these ranges. A tyre on its sidewall has smooth rubber on the ground: same μ
as the tread on hard surfaces, 10–20 % lower on grass (no tread bite) `[D]`. A rimmed wheel lying flat also
bears on the rim edge; steel on asphalt slides at about 0.4–0.5 `[M]`. Stopping distance `v²/(2μg)` is
reproduced within 3 % `[E]`.

**What the game should do.** Add the anchor-spring stick state to the tread points and sidewall rings; keep μ as
is; base `stopped` on "sticking for 1 s" instead of a speed threshold. Tests T10–T11.

Sources: Canudas de Wit, Olsson, Åström, Lischinsky, IEEE TAC 40(3) (1995) `[V]`; LuGre drift
https://arxiv.org/pdf/2308.01123 `[V]`; Rill et al., https://link.springer.com/article/10.1007/s11044-023-09909-5
`[V]`; SAE 950139 "Deceleration Factors on Off-Road Surfaces" (title only `[V]`); Baker, *Traffic Accident
Investigation Manual* `[M]`.

---

## 5. Rolling resistance and soft ground

**Hard and firm surfaces** (coefficient = resistance / load):

| Surface | car tyre | truck tyre | flag |
|---|---|---|---|
| concrete / asphalt | 0.013 (0.010–0.015) | 0.006–0.010 | `[V]` (hpwizard, Engineering Toolbox, x-engineer) |
| rolled gravel | 0.02 | | `[V]` |
| unpaved road | 0.05 | | `[V]` |
| field | 0.10–0.35 | | `[V]` |
| sand | 0.1–0.3 | | `[V]` |
| road bike tyre on asphalt | 0.003–0.006 | | `[M]` |

Speed dependence on hard road is negligible for the game: radial car tyre `f_r = 0.0136 + 0.40×10⁻⁷·V²`
(V km/h), truck `0.006 + 0.23×10⁻⁶·V²` (Wong `[M]`) — 3 % at 100 km/h.

**Terramechanics in three formulas** (Bekker; Wong ch. 2 `[M]`).
Pressure under a plate of width b at sinkage z: `p = (k_c/b + k_φ)·zⁿ`.
Rigid wheel of load W, width b, diameter D:

- sinkage `z = [3W / ((3−n)·(k_c + b·k_φ)·√D)]^(2/(2n+1))`
- compaction resistance `R_c = (k_c + b·k_φ)·z^(n+1)/(n+1)`, soft-ground coefficient `Crr_soil = R_c/W`
- rule of thumb `Crr_soil ≈ 0.8·√(z/D)` (within 25 % of the rows below) `[D]`

A pumped tyre behaves as a rigid wheel when its contact pressure (inflation + carcass, about 20–30 kPa more
`[V]`) exceeds what the soil carries at that sinkage; otherwise it flattens and sinks only
`z = [(p_i + p_c)/(k_c/b + k_φ)]^(1/n)`. **A free wheel carries only its own weight**, so its ground pressure is
far below its inflation pressure and inflation pressure is the wrong driver for static sink.

Soil constants (n, k_c in kN/m^(n+1), k_φ in kN/m^(n+2)); Wong Table 2.3 values quoted from memory `[M]`:
sandy loam (LLL) 0.7 / 5.27 / 1515; dry sand (LLL) 1.1 / 0.99 / 1528; clayey soil (Thailand) 0.5 / 13.19 / 692.
"Pugged mud" 0.5 / 3 / 100 is my own estimate from "a boot at 35 kPa sinks about 7 cm" `[D]`.

Computed for the free wheel under its own weight, and under a 5 g landing load `[D]`:

| Wheel | sandy loam z / Crr | dry sand z / Crr | pugged mud z / Crr | mud at 5 g |
|---|---|---|---|---|
| bike 28-622, 1.1 kg | 1.3 mm / 0.034 | 8 mm / 0.084 | 2.7 mm / 0.051 | 14 mm |
| car 205/55R16, 18 kg | 2.9 mm / 0.052 | 14 mm / 0.113 | 11 mm / 0.107 | 57 mm |
| truck 295/80R22.5, 102 kg | 7.5 mm / 0.065 | 29 mm / 0.125 | 36 mm / 0.149 | 182 mm |
| tractor 520/85R42, 366 kg | 10.5 mm / 0.056 | 37 mm / 0.103 | 56 mm / 0.136 | 280 mm |
| haul 40.00R57, 5022 kg | 42 mm / 0.083 | 104 mm / 0.128 | 300 mm / 0.232 | 1.5 m (cap it) |

Two things follow. The firm-paddock numbers (0.03–0.08) agree with `grounds.js` `rollRes: 0.05`. And the folk
picture "a bike tyre knifes into mud, a tractor tyre floats" is about a *loaded* bike; a free bike wheel floats
on everything and only knifes in on landing, when the impact load is tens of g.

The static relation overestimates sinkage for millisecond impacts (soil inertia and rate strengthening); cap
dynamic sink at about 0.6 × section height and treat it as an upper bound.

**Ploughing at speed** (displaced soil must be accelerated): `F ≈ ½·ρ_soil·b·z·v²` with ρ ≈ 1600 kg/m³ `[D]`,
order of magnitude only. Car wheel, z = 3 cm, 10 m/s: 480 N, 2.7 g. This is why wheels stop dead in mud and
sand, and it scales with width × sinkage, not with mass.

**Long grass and scrub** `[D]` (own model; no source found). The tyre flattens a strip of width W. Force =
(energy per unit area to flatten) × W:

`F_veg = W·(e_b + ½·C·μ_A·v²)`

with μ_A the fresh mass per unit area moved, e_b the bending/breaking work per area, C ≈ 1.
Long grass: μ_A ≈ 1.5 kg/m², e_b ≈ 10 J/m². Gorse scrub: μ_A ≈ 6 kg/m², e_b ≈ 300 J/m².
At 10 m/s in long grass: bike 2.4 N (0.22 g), car 17 N (0.10 g), truck 25 N (0.025 g). Compare the coded
`drag·m·v`: truck 357 N (0.36 g), fourteen times more, and the bike wheel the same deceleration as the truck.

**What the game should do.**
1. Replace `ground.sinkage` (a fixed depth) by Bekker constants per ground and compute z from the current normal
   force (low-passed over ~20 ms) with the formula above; `Crr_total = Crr_tyre + R_c/N`.
   Suggested constants: pasture = sandy loam; sand = dry sand; mud = pugged mud; gravel and sealed road rigid.
2. Add the ploughing term on mud, sand and water margins.
3. Replace `ground.drag` (1/s) by `vegMass` (kg/m²) and `vegWork` (J/m²) and apply `F_veg`.
4. Long grass is not soil: zero sink; the renderer draws the grass over the tyre.
Tests T12–T14.

Sources: Wong, *Theory of Ground Vehicles* ch. 2–3 `[M]`; Bekker, *Introduction to Terrain-Vehicle Systems*
`[M]`; https://hpwizard.com/tire-friction-coefficient.html `[V]`;
https://engineeringtoolbox.com/rolling-friction-resistance-d_1303.html `[V]`;
https://x-engineer.org/?p=4832 `[V]`; contact pressure ≈ inflation + carcass pressure,
https://swov.nl/en/publicatie/relationship-between-tire-inflation-pressure-and-mean-tire-contact-pressure-paper
`[V]`; pugging risk below about 700 kPa soil strength, cow hoof 160–190 kPa,
https://publish.csiro.au/CP/AR00063 `[V]`.

---

## 6. Aerodynamics

- **Isolated wheel on the ground, edge-on:** Fackrell & Harvey (1975): rotating C_D ≈ 0.58, C_L ≈ 0.44;
  stationary C_D ≈ 0.77, C_L ≈ 0.76, on frontal area W×D `[M]`. A later study confirms the ratios (drag 25 %
  and lift 42 % lower when rotating) `[V]`.
- **In free flight, edge-on:** a short cylinder across the flow, C_D ≈ 0.6–0.7 (Hoerner `[M]`).
- **Broadside** (flying flat-on): disc C_D ≈ 1.1–1.2 on πR² times the solid fraction (Hoerner `[M]`). Revision B
  already applies a solidity factor for spoked and bare wheels.
- **Bike wheel:** wheels are about 10 % of a cyclist's drag `[V]`; a spoked front wheel's drag area is about
  0.014–0.018 m² at racing speed `[M]`. The code's 0.9 × 2RW = 0.017 m² is right for this wheel.
- **Magnus:** a wheel flying with rolling spin has topspin, so the force is downward. Spin ratio ωR/v = 1 gives
  C_L of order 0.2–0.5 for a low-aspect-ratio wheel `[D]` (order of magnitude; no wheel-specific source found).
  Car wheel at 20 m/s: about 10 N against 177 N of weight (5 %). Bike wheel: about 1 N against 11 N (10 %).
  Truck wheel: 2 %.
- **Crosswind at 10 m/s on the wheel face:** car wheel 21 N (0.12 g sideways); spoked bike wheel about 5 N on
  1.1 kg (0.45 g) `[D]`. Bike wheels are wind toys; heavy wheels ignore wind.

**Terminal speed on a smooth slope**: `m·g·(sinθ − Crr·cosθ) = ½·ρ·C_D·A·v²`.

| Wheel, pasture | sim 20° `[E]` | theory C_D 0.9 | theory C_D 0.6 | sim 30° `[E]` | theory 0.9 | theory 0.6 |
|---|---|---|---|---|---|---|
| bike 28-622 | 61 km/h | 62 | 76 | 77 | 78 | 95 |
| car on steel | 89–90 | 95 | 117 | 114 | 119 | 146 |
| truck | 137 | 151 | 185 | 174 | 188 | 230 |

The simulation reaches 92–97 % of its own theory after 90 s (it is still accelerating, and spin damping takes a
little). The faces on the game hill are at most about 50 m high, so the energy bound `v = √(2gΔh/(1+κa))` ≈
25 m/s (90 km/h) applies long before drag does; the batch simulator's 57–73 km/h (car) and 76–98 km/h (truck) are
consistent with that, and with highway-speed runaway wheels.

**What the game should do.** Lower `dragCd` to 0.65 edge-on (P2; affects only long runs). Add Magnus only for
wheels under 3 kg, `F = ½ρ·A·C_L·v²` along `v × ω` with C_L = 0.3·min(1, ωR/v) (P2). A steady wind with gusts is
a cheap gameplay feature that matters only for bike wheels. Test T15.

Sources: Fackrell & Harvey, "The aerodynamics of an isolated road wheel", AIAA 2nd Symp. Aerodynamics of Sports
and Competition Automobiles (1975) `[M]`; https://saemobilus.sae.org/content/2004-01-0445 `[V]`; Hoerner,
*Fluid-Dynamic Drag* `[M]`; https://link.springer.com/article/10.1007/s12283-021-00341-6 `[V]`; Greenwell et al.,
Aeronautical Journal (1995), https://www.doi.org/10.1017/S0001924000028281 `[V]`.

---

## 7. Terrain contact geometry and clipping

### 7.1 What penetration is physically expected

- Static: `δ = m·g/k`: 0.06 mm (bike), 0.75 mm (car on steel), 0.8 mm (truck), 2.2 mm (bare car tyre),
  7–10 mm (tractor, haul) `[E]`.
- Landing: `δ ≈ v_n·√(m/k)`; contact length `L = 2√(2Rδ)`. Car wheel at 5 m/s: 44 mm squash, 0.33 m patch.
  Rim strike at 0.72 × section height = 81 mm, i.e. v_n ≈ 9.3 m/s, a 4.4 m drop `[D]`.
- Everything else is the ground yielding (section 5) and must look like a rut, not like overlap.

So the rigid tyre shape *will* be up to several centimetres below the surface for 10–30 ms on each landing. That
is correct physics. It reads as clipping only if the mesh is not flattened by exactly that amount. Rule: the
renderer is given `deflection` (tyre) and `sink` (ground), their sum equals the geometric penetration of the
rigid shape at the main contact, and the tread is drawn on the plane `ground − sink`.

### 7.2 Contact models in vehicle simulation

| Model | Idea | Kinks and steps | Cost |
|---|---|---|---|
| Single point under the hub (raycast wheel) | one height, one normal | discontinuous; standard in arcade games | 1 sample |
| Rigid tread band / dilated profile | centre follows `max_x[h(x) + √(R² − (x−x0)²)]` | exact for a rigid wheel | several samples |
| Radial springs / adaptive footprint (Captain, Boghani & Wormley 1979) `[V]` | ring of radial springs, each against its own ground height | smooth, envelopes bumps | 10–30 samples |
| Elastic foundation / volumetric contact (Johnson §4.3; Gonthier) `[M]` | pressure ∝ local depth, integrated | smooth; gives F ∝ δ^1.5 | 10–30 samples |
| Tandem-cam enveloping + effective road plane (Schmeitz; MF-SWIFT) `[V]` | two cams ahead/behind produce a filtered height and slope, then a single-point law | smooth, correct "basic curve" on steps | 2 cams × several samples |
| Sphere/shape cast (Bullet, PhysX vehicles) | sweep the wheel shape | no tunnelling, kinks handled by the solver | engine-dependent |

A tyre filters bumps shorter than its contact patch `[V]`. A *free* wheel's static patch is only 13 mm (bike) to
44 mm (car) long `[D]`, so it behaves as a rigid disc on the dilated profile, and enveloping matters only during
the few milliseconds of a hard landing.

### 7.3 The defect

The requirement that makes a penalty contact safe: **the penetration used in `F = k·pen` must be a continuous
function of the wheel pose.** Then the spring energy ½k·pen² is continuous and the contact cannot create energy.

Revision A samples one facet under the hub and treats it as an infinite plane. When the probe crosses onto a
facet tilted by Δ the penetration jumps by `R(1 − cosΔ)` (19 mm for the car wheel at 20°, 31 mm for the truck
wheel) and the spring releases `½k·R²(1−cosΔ)²` that nothing put in: 43 J for the car wheel (0.24 m of lift),
39 J for the bike wheel (3.6 m of lift) `[D]`. B and C sample under each tread point but still (i) anchor the
sample angles to last substep's contact normal, which flips at the kink, and (ii) scale each vertical gap by that
facet's own n_y, which jumps by `rs·Δ(cos)` — several millimetres for truck and tractor shoulder radii `[D]`.

Measured `[E]` — wheel rolling at v across one 20° concave kink, rigid ground, no rolling resistance or drag.
Hop height above the new facet; theory is `(e·v·sinΔ)²/(2g·cosΔ)`:

| Case | theory | A | B | C | P |
|---|---|---|---|---|---|
| bike, 3 m/s, flat → 20° up | 22 mm | 2218 | 593 | 19 | 8 |
| bike, 3 m/s, 25° down → 5° down | 22 mm | 2102 | 1298 | 126 | 67 |
| bike, 10 m/s, flat → 20° up | 0.25 m | 2.97 | 2.25 | 1.03 | 0.26 |
| car, 3 m/s, flat → 20° up | 24 mm | 195 | 151 | 92 | 13 |
| car, 10 m/s, flat → 20° up | 0.27 m | 0.54 | 0.47 | 0.42 | 0.27 |
| car, 10 m/s, 25° → 5° down | 0.27 m | 0.56 | 0.50 | 0.40 | 0.25 |
| truck, 3 m/s, flat → 20° up | 20 mm | 309 | 255 | 78 | 5 |
| truck, 10 m/s, flat → 20° up | 0.22 m | 0.64 | 0.61 | 0.52 | 0.25 |

Energy above the pre-kink value (must be ≤ 0): bike at 3 m/s gained 23 J = 283 % of its kinetic energy in A,
4–10 J in B, 0.5 J in C, 0 in P; truck at 3 m/s gained 272 J (A), 130 J (B), 45 J (C), 0 (P).
Convex kinks never inject energy in any revision.

On the real hill (all eight launch sites, props off) energy was compared only between instants with contact
force ≤ 1.2 mg, so stored spring energy cannot be mistaken for a gain `[E]`:

| Revision | bike wheel | car wheel | truck wheel |
|---|---|---|---|
| A | 5 ground-change events (worst 3.9 m of lift), 9 while lying/wobbling (worst 4.1 m) | 2 ground-change (0.15 m) | 4 ground-change (0.43 m) |
| B | 6 ground-change (worst 17.3 m), 9 lying/wobbling (0.47 m), 1 upright (0.17 m) | none | 4 ground-change (0.42 m), 2 lying (0.08 m) |
| C | 3 ground-change (0.17 m), **65 lying/wobbling (worst 155 m, 2.2 kJ in total)** | 24 lying/wobbling (0.43 m) | 426 lying/wobbling (0.07 m) |

"m of lift" is the energy gained in one event divided by m·g. Kinks along the fall line of this terrain are
mostly under 3° with a tail to 16–35° at terrace risers, so upright kink events are rare at speed but dominate
the slow end of a run. The C figures for lying/wobbling wheels are a regression: the cause was not isolated, but
the new four-sample plane fit and ring hand-over are the only contact changes between B and C.

### 7.4 Recommended contact (prototype P)

Two changes, tried as a 30-line scratch patch on B; all 11 physics tests and all `validate.mjs` checks still pass:

1. **Gravity-anchored deepest-point search.** Sample the crown circle at fixed angles measured from
   "straight down within the wheel plane" (not from the last contact normal), find the deepest sample, refine
   with a parabola through its neighbours, and put the tread points there.
2. **Continuous penetration.** `pen = rs − gap·n̄_y`, where `gap = q_y − h(q_x, q_z)` is the vertical gap under
   the core point q (continuous because the terrain height is), and n̄ is a low-passed ground normal (also used
   as the force direction), not the facet normal.

```
// once per substep, tyre not lying flat
d0 = normalise(-yhat + (yhat·u) u)            // down, within the wheel plane
g0 = u × d0
nbar += (n_sample - nbar) * min(1, max(|v| h / 0.25, h / 0.03));  nbar = normalise(nbar)
for j in -16..16:                              // 5° steps; 9 coarse + 2 refine also works
    q = c + a (cos(5°j) d0 + sin(5°j) g0)
    P[j] = rs - nbar.y * (q.y - terrain.h(q.x, q.z))
j* = argmax P;  phi* = 5°·j* + 2.5°·(P[j*-1] - P[j*+1]) / (P[j*-1] - 2P[j*] + P[j*+1])
e* = cos(phi*) d0 + sin(phi*) g0               // replaces "e" for the three tread points
for s in {-b, 0, +b}:                          // shoulder, crown, shoulder
    q = c + s u + a e*;  pen = rs - nbar.y * (q.y - terrain.h(q.x, q.z));  force along nbar at q - (rs - pen) nbar
```

Still to add beyond the prototype:

- **Two contacts** in a concave corner: split the scan at the shallowest sample between two local maxima and
  apply a spring at each (the prototype uses only the deepest, which is enough for kinks up to about 30°).
- **Sidewall rings**: the same idea, eight ring samples each with its own vertical gap, no fitted plane (P0-3).
- **Shoulders across a side slope**: scan once on the crown, then give each shoulder its own gap (as B does).
- **Cost**: 33 + 3 terrain samples per substep in the prototype; 11 + 3 with a coarse scan. `terrain.sample` is a
  few array reads; the performance test still passes.

### 7.5 Ground-type boundaries

Each ground has its own sink depth and stiffness, selected from one sample. Rolling from long grass (resting
37 mm deep) onto sealed road the truck wheel meets a 1.2 MN/m spring at 37 mm: 42 g and 820 J in one substep
`[E]` (B, `t = 56.226 s` from the trig site). Fixes, in order of preference:

1. Make the surface offset a state: `z_s` (current rut depth under the wheel) relaxes toward the target for the
   ground under the contact at no more than about 1 m/s, and penetration is measured from `h − z_s`.
2. Blend ground parameters across the footprint (weights from the three tread samples) rather than switching.
3. With section 5 in place the static sink is millimetres and the jump mostly disappears on its own.

### 7.6 Measured rest penetration `[E]`

Upright, at rest, mm (percentage of section height in brackets):

| Wheel | rev | sealed | gravel | pasture | long grass | sand | mud |
|---|---|---|---|---|---|---|---|
| bike 28-622 | A | 0.1 | 5.1 | 15.2 (57 %) | 40.3 (151 %) | 70.6 | 73.4 (276 %) |
| bike 28-622 | C | 0.1 | 3.8 | 11.4 | 30.2 (114 %) | 55.6 | 80.4 (302 %) |
| car on steel | A | 0.9 | 5.8 | 16.5 | 42.0 | 75.1 | 83.3 |
| car on steel | C | 0.8 | 2.7 | 7.8 | 20.1 | 38.1 | 54.5 |
| bare car tyre | A | 2.3 | 6.5 | 16.9 | 42.1 | 73.2 | 78.3 |
| bare car tyre | C | 2.2 | 2.4 | 2.8 | 4.7 | 8.7 | 12.7 |
| truck | A | 1.4 | 6.8 | 19.4 | 46.1 | 90.3 | 129.2 |
| truck | C | 0.9 | 4.9 | 14.3 | 37.0 | 69.2 | 99.2 |
| haul truck | A | 18.9 | 42.0 | 106.6 | 154.6 | 266.7 | 398.8 |
| haul truck | C | 10.9 | 15.1 | 25.7 | 41.4 | 75.9 | 106.4 |

In A the depth is `sinkage + 0.61·mg/k`, independent of the wheel. In B/C it follows inflation pressure, so the
lightest wheel with the hardest tyre (the bike) sinks deepest, and a tyre lying on its sidewall hardly sinks at
all (1–8 mm in mud in A, 0.2–4 mm in C) because the rings skip the sink layer. Compare the Bekker column in
section 5: bike 1–3 mm everywhere, haul truck 42 mm on loam and 300 mm in mud.

**What the game should do.** Implement 7.4 and 7.5; drive sink from load (section 5); report `deflection + sink`
equal to the rigid-shape penetration and make `tools/clipcheck.mjs` fail when `pen − rep` exceeds 5 mm.
Tests T7–T9, T16–T18.

Sources: Captain, Boghani & Wormley, "Analytical tire models for dynamic vehicle simulation", Vehicle System
Dynamics 8 (1979) (the four models are confirmed via the 1978 TARADCOM report,
https://apps.dtic.mil/sti/pdfs/ADA056543.pdf `[V]`); Schmeitz, "A semi-empirical three-dimensional model of the
pneumatic tyre rolling over arbitrarily uneven road surfaces", TU Delft (2004) `[M]`; tandem-cam summary,
https://www.engineeringletters.com/issues_v24/issue_3/EL_24_3_08.pdf `[V]`; MF-Tyre/MF-Swift,
https://publications.tno.nl/publication/34606988/ORSVMS/schmeitz-2013-mftyre-presentatie.pdf `[V]`; Johnson,
*Contact Mechanics* §4.3 `[M]`; Gonthier et al., volumetric contact, Multibody Syst. Dyn. (2005) `[M]`.

---

## 8. Throwing

**Release speeds, elite single efforts** (energy = ½mv²):

| Implement | mass | release speed | energy | flag |
|---|---|---|---|---|
| javelin | 0.8 kg | ≈ 30 m/s | 360 J | `[M]` |
| discus | 2 kg | ≈ 25 m/s | 625 J | `[M]` |
| shot put | 7.26 kg | 13.0–13.5 m/s elite; 9.2–10.6 m/s college | 610–660 J; 310–410 J | `[V]` |
| hammer (several turns) | 7.26 kg | ≈ 29 m/s | 3050 J | `[M]` |
| keg toss over a bar | 15 kg over 7.76 m; 25 kg over 6.0 m | ≈ 10.7; 8.9 m/s (from the height) | 860; 990 J | heights `[V]`, speeds `[D]` |
| 56 lb weight over bar, one hand | 25.4 kg over 6.17 m | ≈ 9.4 m/s | 1120 J | height `[V]`, speed `[D]` |
| 28 lb weight for distance (spin) | 12.7 kg, 29.76 m | ≥ 17.1 m/s | 1860 J | distance `[V]`, speed `[D]` |
| 56 lb weight for distance (spin) | 25.4 kg, 15.6 m | ≥ 12.4 m/s | 1950 J | distance `[V]`, speed `[D]` |

Throw speed falls as mass rises (Cross 2004, balls from 0.057 to 3.4 kg `[V]`). Elite strength athletes deliver
0.6–1.1 kJ in one heave and about 2 kJ with a spin. An ordinary adult reaches roughly 60–65 % of elite speed,
i.e. about 40 % of the energy: 250–400 J `[D]`. No measured data for untrained adults throwing 5–25 kg objects
were found.

**Model for an average adult** `[D]`: constant work on object plus effective arm mass,
`v(m) = √(2W/(m + m_a))`:

| Style | W | m_a | release height (wheel centre) | best loft | notes |
|---|---|---|---|---|---|
| two-handed underarm bowl / swing | 300 J | 3 kg | R + 0.1…0.3 m | 0–25° | rolls out of the hands; spin ≈ v/R |
| chest or overhead lob | 220 J | 3 kg | 1.3 m chest, 2.0 m overhead | 30–40° | range-optimal angle is below 45° because speed drops with loft (shot put ≈ 37–40° `[M]`) |
| discus-style spin throw | 380 J | 2 kg | 1.0–1.3 m | 25–35° | only for m ≤ 12 kg and D ≤ 0.75 m; flat spin |
| running bowl | add up to 4 m/s of run-up for m ≤ 25 kg | | | | |

| m (kg) | 1.1 | 2.1 | 5 | 8.6 | 12 | 18 | 25 | 40 |
|---|---|---|---|---|---|---|---|---|
| underarm model (m/s) | 12.1 | 10.8 | 8.7 | 7.2 | 6.3 | 5.3 | 4.6 | 3.7 |
| pass-2 `THROW` curve | 12.8 | 11.5 | 9.1 | 7.3 | 6.3 | 5.0 | 4.1 | 3.0 |

The two agree within 10 % to 18 kg; the coded curve is the more conservative above that, which suits awkward
wheels. Liftability: most adults can lob up to about 20–25 kg; 25–40 kg can be swung and released low; above
that only a shove.

**Spin** `[D]`: bowled, ω ≈ v/R comes free. Wrist and forearm can add or remove about 3–5 m/s of rim speed,
`Δω ≈ ±4/R` (±13 rad/s for a car tyre). Flat discus/frisbee throw: rim speed at most about the release speed,
ω ≤ v/R; elite discus spin is about 7 rev/s (44 rad/s) `[M]`. The coded cap of 60 rad/s is right for small wheels
only; scale it as `min(60, 1.3·v/R)`.

**Shoving a wheel too heavy to lift** `[D]`: one braced two-handed heave is 300–600 N over about 1 m
(acceptable initial push forces for male workers are of that order, Snook & Ciriello tables; exact values not
retrieved `[V]` for the source, `[M]` for the range), so 400–600 J into `m(1+κa)`:

| Wheel | m | speed from 500 J |
|---|---|---|
| truck 295/80R22.5 on steel | 102 kg | 2.5 m/s |
| tractor 520/85R42 | 366 kg | 1.3 m/s |
| loader 29.5R25 | ≈ 1 t | 0.8 m/s |
| haul truck 40.00R57 | 5 t | 0.35 m/s |

Walking it up to speed for a few seconds at 300–500 W raises a 100 kg wheel to about 3–4 m/s, the pace limit of
pushing while jogging. `THROW.shoveMaxSpeed: 7` should be about 4.

**What the game should do.** Keep the pass-2 curve; cap shove speed at 4 m/s; scale max spin with v/R; lower loft
and release height with mass as in the table. Test T19.

Sources: Cross, "Physics of overarm throwing", Am. J. Phys. 72 (2004) (mass range `[V]` via
https://jssm.org/jssm-03-211.xml-Fulltext); shot put release speeds
https://ojs.ub.uni-konstanz.de/cpa/article/view/4865/4505 `[V]`; https://en.wikipedia.org/wiki/Keg-tossing `[V]`;
https://en.wikipedia.org/wiki/Weight_over_bar `[V]`; https://en.wikipedia.org/wiki/Weight_throw `[V]`; Snook &
Ciriello, Ergonomics 34 (1991), review https://stacks.cdc.gov/view/cdc/36973 `[V]`; Linthorne, "Optimum release
angle in the shot put", J. Sports Sci. 19 (2001) `[M]`.

---

## 9. Gap analysis of the current implementation

Applies to C unless a revision is named. "Fix" refers to the sections above; "Test" to section 10.

### P0 — wrong enough to see or to break a run

**P0-1. Contact potential jumps at terrain facet edges** (`tyreBody.js`, tread-point loop in `_substep`).
*Code:* sample angles are anchored to `e` built from last substep's contact normal; each point's penetration is
`rs − lny·(qy − hb)` with the local facet's `lny`. *Literature:* penalty contact needs a continuous penetration;
enveloping models (radial spring, tandem cam) exist for exactly this. *Evidence:* table in 7.3 — hops 2–4× theory
at 10 m/s in C, 40–100× in A at 3 m/s. *Fix:* 7.4 (gravity-anchored deepest-point scan, vertical gap × filtered
normal, two contact clusters). *Tests:* T7, T8, T9.

**P0-2. Energy jump at ground-type boundaries** (`_groundParams`, selected from one sample per substep).
*Code:* sink depth, stiffness and damping switch instantly with the ground under the probe. *Evidence:* truck
wheel 0.42 m of lift and 42 g leaving long grass for the sealed road (B); bike wheel 3.9 m (A), 17 m (B); C has
3 events up to 0.17 m. *Fix:* 7.5 (rut depth as a rate-limited state, parameters blended over the footprint).
*Test:* T16.

**P0-3. Lying and wobbling tyres gain energy** (sidewall rings against the main plane; plane fit added in C).
*Evidence:* real hill, C: bike wheel 65 events, worst 1.7 kJ; car wheel 24 events, worst 0.43 m of lift; truck
wheel 426 small events. A: bike wheel 9 events, worst 4.1 m. *Fix:* ring contact from per-sample vertical gaps
(8 samples per ring, force along the filtered normal), no plane switching or fitting; hand-over weights between
shoulder points and rings must multiply stiffness only, never shift the reference plane. *Test:* T17.

**P0-4. Sink is not load-based, and squash is under-reported.**
*Code:* A: `sink = ground.sinkage` for every wheel, with the soft layer scaled to carry 0.39 mg, so every wheel
goes to the bottom of it. B/C: `sink = ground.sinkage·clamp((p_contact/1 MPa)^0.5, 0.08, 1.5)` with p_contact from
*inflation* pressure. *Literature:* Bekker sinkage depends on load, width and diameter; a free wheel's load is its
own weight. *Evidence:* table 7.6; `clipcheck.mjs` (B) shows 28–47 % of landing samples with unreported
penetration, up to 115–190 mm. *Fix:* section 5 items 1 and 4; `contact.deflection + contact.sink` must equal the
rigid-shape penetration at the main contact, with `deflection = min(F/k_t, bump stop)` and the remainder as
sink. *Tests:* T12, T18.

### P1 — physically wrong, visible on some runs

**P1-1. No static friction.** `Ft = μN·min(1, vt/vReg)` at every contact. Creep 16–85 mm/s on 5–25° slopes;
`stopped` unreliable above 15° (section 4). *Fix:* anchor-spring stick–slip. *Tests:* T10, T11.

**P1-2. Vegetation drag proportional to mass.** `Fx −= drag·share·m·v`. All wheels capped at about 18–22 km/h on
20° long grass (A, B); 5–13 km/h in C. *Fix:* `F_veg = W·(e_b + ½μ_A·v²)`. *Test:* T14.

**P1-3. Soft-ground rolling resistance ignores load and sinkage.** `rrTotal = crr + ground.rollRes·√(0.35/R)`.
*Fix:* `Crr = Crr_tyre + R_c(N)/N` from Bekker, plus ploughing `½ρ·b·z·v²`. *Test:* T13.

**P1-4. Restitution combination and speed dependence.** `e = e_tyre·clamp(0.35 + 1.3·e_ground, 0.2, 1)`,
constant with speed. Car wheel on firm pasture 0.44 against 0.58 from the series energy rule; soft ground
should lose more at higher speed. *Fix:* 3.1. *Test:* T6.

**P1-5. Wide tyres rock without loss.** A car wheel stood across a 5° slope topples in about 1 s (correct for a
rigid frictionless-rocking cylinder, not for a tyre). *Fix:* rocking loss, section 2. *Test:* T5.

**P1-6. Shove speed cap.** `THROW.shoveMaxSpeed = 7` m/s; evidence supports about 4 m/s. `applyLaunch`'s 700 J
gives an 18 kg car wheel 7.1 m/s at full power against about 5 m/s for an ordinary adult. *Test:* T19.

### P2 — refinements

- **P2-1** Linear damper: force step of `c·v` at touch-down (23 g for a 1 m drop of the car wheel) and e 0.02–0.11
  above target because of the no-tension clamp. Use the Flores form.
- **P2-2** `dragCd = 0.9` edge-on; literature 0.5–0.65. No Magnus, no wind.
- **P2-3** Rim-strike stiffness ×6 puts the bike wheel at ω0h ≈ 1.0: stable, but restitution is inaccurate while
  bottomed. Use ×3, or sub-step the contact when bottomed.
- **P2-4** `collide.js`, `collideBox`: separating-axis test uses three face axes plus the centre-to-closest-point
  axis only, so the normal can switch between a face and the corner axis from one substep to the next (force
  direction jumps) and near-edge contacts can be reported with the wrong depth; the contact point is a single
  support point blended toward the face centre (`l > 0.3 ? l : 0.3`), so a tyre lying against a wall gets a
  spurious torque. Use the closest point pair between the core cylinder and the box (clamp to the box, then
  `closestOnCore`, two iterations) as the other three primitives already do.
- **P2-5** Prop friction uses the same regularised law (a tyre leaning on a post creeps down it).
- **P2-6** Air spin damping `(0.02·C + 0.002·A)·ω` is one scalar on all three axes, so tumbling decays at about
  twice the rate of axle spin relative to its inertia. Harmless.
- **P2-7** Tangential restitution is zero (Cross measures +0.1 to +0.3 for balls). Not worth a tangential spring
  unless the stick–slip anchor is added, in which case it comes free.

### Already right (do not change)

Inertia model and quaternion update; rolling resistance as an axle torque; rounded-cylinder shape; friction
regimes in oblique impact; critical speed and turn rate for narrow wheels; self-righting of wide wheels;
geometric decay of hops on a smooth incline; time-step margins.

---

## 10. Automated tests with numeric targets

All on synthetic terrains with exact per-facet normals unless stated. "Rigid" ground = μ 0.9, no rolling
resistance, no sink. Tolerances are what the prototype or theory supports.

| # | Test | Target |
|---|---|---|
| T1 | From rest down a rigid 15° plane, 3 s | a = (g·sinθ − Crr·g·cosθ)/(1+κa) within 5 % |
| T2 | Bike wheel, 2° lean, speeds 0.6·v_c and 1.5·v_c, Crr = drag = 0 | falls (lean > 60°) within 3 s; stays under 8° for 10 s |
| T3 | Bike wheel, 8 m/s, lean 10° | yaw rate = g·tanφ/(v(1+κa)) within 8 % |
| T4 | Tumbling free flight, 2 s, drag off | direction of L drifts < 0.1°, energy change < 0.1 % beyond spin damping |
| T5 | Car wheel stood upright across a 5° and an 8° pasture side slope, at rest | still upright (lean < 15°) after 5 s on both; falls on 14° |
| T6 | Drop 1 m upright: car wheel on rigid, pasture, mud | e = 0.65 ± 0.04; series-rule value ± 0.05 (0.58 with present ground numbers); ≤ 0.1 |
| T7 | Roll across a 20° concave kink at 3, 10, 20 m/s (bike, car, truck; "flat → up" and "25° → 5° down") | hop ≤ 1.3 × (e·v·sinΔ)²/(2g·cosΔ) + 60 mm |
| T8 | Same runs | energy never exceeds its pre-kink value by more than 0.5 J or 0.5 % of kinetic energy |
| T9 | Level bench then 30° face, 15 m/s | lands 31 m ± 10 % down the face, apex 3.3 m ± 10 % above it |
| T10 | Tyre lying flat on 25° pasture, at rest, 10 s | moves < 5 mm, `stopped` fires within 1.5 s |
| T11 | Same on 33° (tanθ > μ) | accelerates at g(sinθ − μcosθ) within 10 % |
| T12 | Rest penetration, upright, every wheel × ground | ≤ max(1.5·mg/k_t, Bekker z(mg) + 2 mm); bike wheel < 4 mm except sand (< 10 mm) |
| T13 | Steady rolling at 5 m/s, flat: deceleration/g minus tyre Crr | pasture: car 0.05 ± 0.02; mud: bike 0.05, car 0.11, truck 0.15 (± 30 %) |
| T14 | Terminal speed on 20° long grass | truck ≥ 2.5 × bike wheel; truck ≥ 60 km/h |
| T15 | Terminal speed on 30° pasture, 90 s | within 8 % of √(2mg(sinθ − Crr·cosθ)/(ρ·C_D·2RW)) |
| T16 | Roll at 3 and 10 m/s across every pair of ground types on flat ground | peak contact force < 3 mg; energy rise < 0.5 J or 0.5 % |
| T17 | Real hill, all launch sites, props off, bike/car/truck; compare E = KE + mgy between instants with contact force ≤ 1.2 mg | no rise above 1 J + 0.1 % of kinetic energy |
| T18 | `tools/clipcheck.mjs`, including landings | `pen − (deflection + sink)` p99 < 5 mm, max < 15 mm |
| T19 | `throwLimits` for 1.1, 8.6, 18, 102, 366 kg wheels | 12 ± 1.5, 7.2 ± 1, 5.2 ± 0.8 m/s thrown; ≤ 2.6, ≤ 1.4 m/s shoved (single heave) |

Present status `[E]`: T1–T4 pass in A–C. T7 fails in A, B, C (table 7.3), passes in P. T8 fails in A, B, C at
3 m/s, passes in P. T10 fails in all. T12 fails in all. T14 fails in all. T16 fails in A and B, marginal in C.
T17 fails in A, B and badly in C. T5, T6 (pasture), T13, T18 and T19 are new targets, not yet measured against a
fix.

---

## 11. What could not be verified

- Page fetching was blocked for every host tried (arxiv.org, wikipedia.org, rocscience.com, meaforensic.com), so
  no primary text was opened; all `[V]` items rest on search-result summaries and all `[M]` items on memory.
  Highest-value items to check against the books: Wong Table 2.3 soil constants; Fackrell & Harvey coefficients;
  the Flores, Hunt–Crossley and Lankarani–Nikravesh damping factors; the Schwager–Pöschel clamped-contact
  formula; Pfeiffer & Bowen's 9.14 m/s velocity scaling; Housner's rocking ratio.
- No measured data were found for: bounce heights of runaway wheels; speeds in the Japanese ski-jump tyre
  programme; untrained adults throwing 5–25 kg objects; rubber-on-wet-grass friction; drag of long grass or scrub
  on a rolling wheel. The corresponding numbers here are derived estimates and are marked `[D]`.
- "Pugged mud" Bekker constants and the vegetation constants are my own order-of-magnitude estimates.
- The cause of the lying/wobbling energy gains in C was not isolated.
- Prototype P was tested on straight-line kinks, the unit tests, `validate.mjs` and the real hill only; it does
  not include the two-contact, ring or ground-boundary parts of the fix, and on the real hill it still shows the
  lying/wobbling and ground-change events of B.
