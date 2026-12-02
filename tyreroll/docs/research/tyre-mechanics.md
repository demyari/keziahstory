# Tyre structural and rubber mechanics for Tyre Roll: Awhitu

Research note for the physics pass. Scope: the tyre as a deformable structure (stiffness, damping, bounce,
bare-carcass behaviour, ring modes, contact patch, hysteresis rolling loss, rims, buoyancy, mass/inertia) and an
audit of `js/data/tyres.js` (`buildWheelSpec`) and the contact code in `js/physics/tyreBody.js`.
Rigid-body rolling/impact dynamics, friction, terramechanics and aerodynamics are covered by the companion note;
where the two overlap this note says so.

**Evidence tags used throughout**

| Tag | Meaning |
|---|---|
| **[S]** | Sourced this session: number or statement taken from a search extract of the cited paper/page. Direct page fetches were blocked by the session's network policy, so full texts were *not* opened; figures are as quoted in the extracts. |
| **[R]** | Recalled from the standard literature (Pacejka, Gent & Walter, Wong, Zegelaar, Rhyne, Lines & Murphy, Cossalter). Not re-verified this session; treat as ±15 % and check before quoting externally. |
| **[D]** | Derived in this note from first principles with stated assumptions. |
| **[E]** | Engineering estimate (no data found). |
| **[M]** | Measured by running the game's real code in Node (scripts listed in section 13). |

---

## 0. Top findings

1. **Inflated wheels bounce far too little.** Measured coefficient of restitution (CoR) of whole inflated wheels on a
   rigid surface is 0.85–0.94 (MTB wheel 0.92 at nominal pressure, range 0.85–0.94 across tyres; car and semi-truck
   wheels 0.9 ± 0.1 in 22 barrier impacts; tyre damping only 2–5 % of critical) **[S]**. The game specifies 0.55–0.65 and
   delivers 0.61–0.69 on rock **[M]**, so rebound heights are about half of reality (0.37–0.47 of drop height against
   0.72–0.88).
2. **CoR follows the pneumatic share of the stiffness.** Air is a nearly lossless spring and rubber is not, so
   `e = exp(-(pi/2) * (0.35*(1-phi) + 0.05*phi))` with `phi = k_air/k_total` **[D]**. It reproduces every data point found
   (0.80 rising to above 0.86 between 100 and 300 kPa; fat tyre at low pressure 0.85; MTB 0.92) and gives about 0.58
   for anything with no air (solid tyre, carcass material).
3. **A bare tyre is a ring, not a soft ball.** Structurally it is a sandwich ring: inextensible belt hoop outside,
   bead hoops inside, sidewalls acting as a shear web. That gives an ovalisation (n = 2) mode with
   `K2 ~ 0.34*(G/rho)*m/Rm^2` and `f2 ~ 4.2/Rm` Hz (car 16 Hz, truck 10 Hz, tractor rear 6 Hz, haul truck 3.4 Hz) **[D]**.
   On impact a third to a half of the energy goes into ovalisation, so the centre of mass rebounds "dead"
   (e about 0.5) and the carcass then visibly rings. The game has none of this: `spec.floppy` is computed and never
   read; a bare tyre is the same rigid body with a softer spring **[M]**.
4. **Which bare tyres roll.** Every automotive, truck, ag and OTR tyre is a stiff hoop (self-weight sag 0.2–2 % of
   radius) and rolls well. Wire-bead kids' and BMX tyres roll as floppy hoops (this is the traditional
   stick-and-tyre game **[S]**). MTB casings stand but sag about 8 %. Folding-bead road tyres cannot stand at all
   (predicted sag about 45 % of radius) **[D]**. In the game a 260 g bare road tyre currently rolls 6 s down a slope
   perfectly upright with zero deformation **[M]**.
5. **"Clips into the ground" has three separable causes [M].** (a) Hard ground is modelled as a soft spring in
   series: "rock" supplies 13 % (car), 33 % (truck), 38 % (haul truck) and 60 % (solid forklift) of the total
   compliance. (b) The soft-ground layer is load-independent: a 1.15 kg road-bike wheel comes to rest 30 mm deep in
   long grass, 60 mm in sand and 67 mm in mud, the same order as a 94 kg truck wheel. (c) Real tyre deflection is never
   drawn: 20–35 % of section height on a 1 m drop, 50–80 % on a 5 m drop.
6. **Stiffness formula: right for cars, wrong at the ends of the range.** `2.4*p*sqrt(W*D) + carcass` matches Rhyne's
   passenger-tyre regression within 2 %. It is about 40 % too stiff for round-section tyres (bike, motorcycle), about
   20 % for heavy truck, and 50–80 % for earthmover (haul truck 5.0 MN/m against about 2.8–3.0 MN/m implied by the
   published static loaded radius **[S]**).
7. **Bare-tyre rolling resistance is 3–8 times too high.** The code treats a bare tyre like a flat tyre under a
   car (Crr 0.04–0.115). A bare tyre carries only its own weight, so its flexing loss is tiny:
   `Crr ~ 1.25*m*g/(K2*R) + 0.002`, i.e. 0.006–0.03 **[D]**. Separately, a global spin damper and the hard-ground
   `rollRes` make the effective coefficient on sealed road 0.026–0.036 for wheels whose spec says 0.0045–0.010 **[M]**.
8. **Mounted tyres need no carcass degree of freedom.** Their belt modes (car 70–125 Hz **[S][R]**) are 3–5 times faster
   than a bounce contact (25–35 ms), so the carcass responds quasi-statically; `body.oval` should stay 0 and the
   renderer needs only flattening and sidewall bulge from `contact.deflection`. A free wheel bottoms onto its rim
   only from large drops (road bike about 2–3 m, car about 5 m, truck above 15 m).
9. **Ground restitution should be energy-weighted, not multiplied.** Tyre and ground are springs in series; each
   loses its own fraction of the energy it stores. A hard 8-bar truck tyre on pasture puts nearly all the energy
   into the turf and thuds; a 0.35-bar quad tyre keeps the energy in its own air spring and bounces. The current
   `eT * groundRestFactor` cannot express this.
10. **Masses, rim masses, inertias and buoyancy volumes hold up** (within about ±15 %). Exceptions: haul-truck tyre
    3900 kg against 3615–3742 kg listed **[S]** and its rim 1120 kg against 886–983 kg **[S]**; no inner tube mass on bike
    wheels; `RHO_TYRE = 1250` is low for truck tyres (about 1450) and high for bike tyres (about 1150).

Priority list of fixes: section 11. Parameter tables: sections 1.5 and 3.5. Pseudo-code: section 12.

---

## 1. Vertical (radial) stiffness of inflated tyres

### 1.1 Mechanism

An inflated tyre carries load two ways: pneumatically (pressure times contact area, mediated by belt tension and
sidewall geometry) and structurally (bending and shear of the carcass, present even at zero pressure). For
passenger radials at placard pressure the structural part is about 10–15 % of the total; for low-pressure ag and
quad tyres it is 30–50 % **[R]**. Rhyne showed with a ring model that the result depends on sidewall structural shear
stiffness and collapses onto pressure times the square root of (footprint width times outside diameter) plus a
constant **[S]**.

### 1.2 Formulas (SI: Pa, m, N/m)

```
k_z = k_air + k_struct
k_air = C * p * sqrt(W_eff * D)          D = outside diameter
```

| Construction | C | W_eff | k_struct | Basis |
|---|---|---|---|---|
| Belted radial, flat tread (car, van) | 2.75 | (1.03 - 0.004*AR) * W | min(450*m_t/sh, 0.20*k_air) | Rhyne 2005: `Kz[kgf/mm] = 0.00028*P[kPa]*sqrt((-0.004*AR+1.03)*SN*(SN*AR/50+DR)) + 3.45` **[R]**, form `0.00028*P*sqrt(W*OD)+3.45` confirmed **[S]**. 3.45 kgf/mm = 33.8 kN/m; `450*m_t/sh` gives 34 kN/m for a 205/55R16. |
| Heavy radial (truck, earthmover) | 0.85 x 2.75 | same | min(450*m_t/sh, 0.15*k_air) | Scaled to Wong's measured range for truck tyres, 764–1024 kN/m, radial lower than bias **[S]**, and to the 40.00R57 static loaded radius **[S]**. **[D]** |
| Round section (bicycle, motorcycle, scooter) | 1.7 | W | 300*m_t/sh | Elliptical patch on a torus, `A = 2*pi*delta*sqrt(R*r)`, times 0.55 because the real patch is shorter than the geometric chord **[D]**. Checks: bicycle tyres measured 31–147 N/mm, about 100 N/mm typical **[S]**; motorcycle front about 130, rear 140–200 kN/m **[R]**. |
| Bias, small and low pressure (wheelbarrow, quad, mower) | 2.0 | W | 300*m_t/sh | **[E]** |
| Agricultural drive and front | `k_air = 5.27*p*W*d_rim` | | `(172 - 1.77*d_rim[in]) kN/m`, floor 60 kN/m | Lines & Murphy 1991 regression `k[kN/m] = 172 - 1.77*d + 5.6*age + 0.34*W*d*p` (inches, bar, years) **[R]**; coefficients not re-verified. Cross-check: tractor tyres 300–500 kN/m **[S]**. |
| Solid resilient | `k = 1.2e7 * W` (keep) | | | Conventional solid tyre about 0.05 in per 1000 lb = 3.5 MN/m **[S]**; resilient types are softer. |

### 1.3 Dependences

- **Pressure:** linear with an offset, so +10 % pressure gives about +8.5 % stiffness for a car tyre (not the 12–14 %
  in the code comment). Stiffness is linear in pressure in every ag-tyre study found **[S]**.
- **Width and diameter:** through `sqrt(W*D)`. At equal pressure a wider bicycle tyre is vertically stiffer **[S]**.
- **Load / deflection (non-linearity):** mildly progressive. Pacejka's form is
  `Fz = (q1*rho/R0 + q2*(rho/R0)^2) * Fz0`; for car tyres the quadratic term adds 10–20 % at rated deflection **[R]**.
  Bicycle tyres stiffen about 20 % with load **[S]**. A usable form: `F = k*delta*(1 + beta*delta/sh)`, beta 0.3–0.5.
  A free wheel works at 2–4 % of its rated load, in the toe of the curve, so the constant `k` above is if anything
  slightly high for the resting state and right for landings.
- **Rolling and speed:** the rolling dynamic stiffness is lower than the static value; up to 26 % lower for tractor
  tyres **[S]**; about 5–15 % for car tyres **[R]**. Non-rolling dynamic stiffness is slightly higher than static
  (bicycle, 1 Hz **[S]**; MTB impact stiffness "appreciably higher" than quasi-static **[S]**). These roughly cancel for
  a wheel that is both rolling and landing: ignore.
- **Bottoming:** the tyre's own travel ends at about 0.75–0.85 of section height (rim flange on folded sidewall).

### 1.4 Audit of current values

The dump of every tyre, rim and size is in section 1.5 (column "k now"). Summary:

| Class | Current | Literature / recommended | Verdict |
|---|---|---|---|
| Car 205/55R16, 230 kPa | 237 kN/m | Rhyne 238 kN/m | Correct |
| Van 215/75R16C | 495 | 481 | Correct |
| Road bike 28-622, 550 kPa | 186 | 100–150 **[S]**, rec. 131 | 40 % stiff |
| MTB 29x2.4, 165 kPa | 92 | rec. 64 | 40 % stiff |
| Motorcycle 120/70R17 | 188 | about 130 **[R]** | 45 % stiff |
| Truck 11R22.5, 760 kPa | 1110 | 764–1024 **[S]**, rec. 908 | 20 % stiff |
| Tractor 18.4R38, 110 kPa | 417 | 300–500 **[S]**, rec. 366 | Acceptable |
| Loader 29.5R25 | 1780 | rec. 1200 | 50 % stiff |
| Haul truck 40.00R57 | 5040 | 2800–3000 (rated load / (R - SLR 1.585–1.604 m) **[S]**) | 70–80 % stiff |
| Solid 6.50-10 | 1980 | 2000–3500 **[S]** | Acceptable |

The error at the large end comes from the carcass term `500*m/sh`, which grows to 36 % of the total for the haul
truck tyre and 43 % for the tractor rear.

### 1.5 Recommended parameters, mounted and inflated (preferred rim)

"contact ms" is the half-period of the bounce spring, the duration of a landing. "sag" is the static deflection
under the wheel's own weight. Patch length uses `2 * 0.7 * sqrt(2*R*delta)`. "bottom-out drop" is the free-fall
height that uses 0.75 of the section height on rigid ground (linear spring, so an upper bound).

| Tyre | Size | p kPa | Wheel kg | k now kN/m | **k rec** kN/m | Air share phi | e now | **e rec** | zeta rec | c rec N s/m | Bounce Hz | Contact ms | Sag mm | Patch mm at 1 g / 20 g | Bottom-out drop m |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| kidsBike | 12 x 2.125" | 240 | 0.838 | 80.4 | **56.6** | 96% | 0.6 | **0.88** | 0.041 | 17.7 | 41.4 | 12 | 0.15 | 9 / 42 | 5.7 |
| kidsBike | 16 x 2.125" | 240 | 1.17 | 93.5 | **65.7** | 95% | 0.6 | **0.88** | 0.041 | 22.5 | 37.7 | 13 | 0.17 | 12 / 53 | 4.7 |
| kidsBike | 20 x 1.95" | 280 | 1.35 | 113 | **79.3** | 95% | 0.6 | **0.88** | 0.041 | 26.6 | 38.5 | 13 | 0.17 | 13 / 57 | 3.8 |
| roadBike | 700 x 25c | 620 | 1.06 | 197 | **139** | 98% | 0.62 | **0.9** | 0.034 | 25.7 | 57.7 | 9 | 0.075 | 10 / 44 | 2.1 |
| roadBike | 700 x 28c | 550 | 1.15 | 186 | **131** | 98% | 0.62 | **0.9** | 0.034 | 26.1 | 53.8 | 9 | 0.086 | 11 / 48 | 2.3 |
| roadBike | 700 x 32c | 450 | 1.29 | 165 | **116** | 97% | 0.62 | **0.9** | 0.034 | 25.9 | 47.9 | 10 | 0.11 | 12 / 54 | 2.4 |
| mtb | 29 x 2.25" | 180 | 1.84 | 95.1 | **66.6** | 94% | 0.55 | **0.9** | 0.034 | 23.4 | 30.3 | 16 | 0.27 | 20 / 88 | 3.0 |
| mtb | 29 x 2.4" | 165 | 2.08 | 92.2 | **64.4** | 92% | 0.55 | **0.9** | 0.034 | 24.6 | 28.0 | 18 | 0.32 | 21 / 96 | 3.0 |
| mtb | 27.5 x 2.6" | 150 | 2.08 | 85.5 | **59.7** | 92% | 0.55 | **0.9** | 0.034 | 23.6 | 27.0 | 19 | 0.34 | 22 / 97 | 3.2 |
| bmx | 20 x 1.75" | 480 | 1.16 | 181 | **128** | 98% | 0.64 | **0.9** | 0.034 | 25.7 | 52.8 | 9 | 0.089 | 9 / 42 | 6.3 |
| bmx | 20 x 2.2" | 450 | 1.37 | 187 | **132** | 97% | 0.64 | **0.9** | 0.034 | 28.5 | 49.2 | 10 | 0.10 | 10 / 45 | 7.5 |
| wheelbarrow | 3.50-8 | 200 | 3.26 | 97.3 | **79.0** | 93% | 0.5 | **0.8** | 0.071 | 71.9 | 24.8 | 20 | 0.41 | 17 / 78 | 5.5 |
| wheelbarrow | 4.00-8 | 200 | 3.90 | 107 | **87.2** | 93% | 0.5 | **0.8** | 0.071 | 82.6 | 23.8 | 21 | 0.44 | 19 / 84 | 6.6 |
| atv | Mower front 15x6.00-6 | 100 | 4.43 | 65.7 | **52.9** | 91% | 0.45 | **0.75** | 0.091 | 88.3 | 17.4 | 29 | 0.82 | 25 / 111 | 4.5 |
| atv | Mower rear 18x8.50-8 | 100 | 8.17 | 88.0 | **70.4** | 89% | 0.45 | **0.75** | 0.091 | 138 | 14.8 | 34 | 1.1 | 32 / 143 | 4.0 |
| atv | Quad front 25x8-12 | 35 | 14.0 | 51.4 | **37.9** | 66% | 0.45 | **0.75** | 0.091 | 133 | 8.27 | 60 | 3.6 | 67 / 301 | 2.1 |
| atv | Quad rear 25x10-12 | 35 | 17.4 | 59.8 | **43.7** | 64% | 0.45 | **0.75** | 0.091 | 159 | 7.99 | 63 | 3.9 | 70 / 311 | 2.0 |
| motoRoad | Scooter 120/70-12 | 200 | 6.39 | 133 | **92.4** | 88% | 0.6 | **0.87** | 0.044 | 68.0 | 19.1 | 26 | 0.68 | 25 / 112 | 2.9 |
| motoRoad | Front 120/70R17 | 250 | 9.11 | 188 | **130** | 87% | 0.6 | **0.87** | 0.044 | 96.6 | 19.0 | 26 | 0.69 | 28 / 127 | 2.9 |
| motoRoad | Rear 180/55R17 | 290 | 13.3 | 267 | **186** | 89% | 0.6 | **0.87** | 0.044 | 139 | 18.8 | 27 | 0.70 | 29 / 132 | 3.9 |
| motoDirt | Front 80/100-21 | 100 | 8.84 | 80.9 | **54.7** | 73% | 0.55 | **0.8** | 0.071 | 98.5 | 12.5 | 40 | 1.6 | 46 / 208 | 1.1 |
| motoDirt | Rear 110/100-18 | 100 | 10.5 | 90.5 | **61.4** | 76% | 0.55 | **0.8** | 0.071 | 114 | 12.2 | 41 | 1.7 | 47 / 211 | 2.0 |
| car | 175/65R14 | 220 | 12.6 | 198 | **196** | 86% | 0.65 | **0.86** | 0.048 | 150 | 19.9 | 25 | 0.63 | 27 / 120 | 5.8 |
| car | 205/55R16 | 230 | 16.4 | 237 | **239** | 86% | 0.65 | **0.86** | 0.048 | 190 | 19.2 | 26 | 0.67 | 29 / 129 | 5.3 |
| car | 265/70R17 mud-terrain | 240 | 34.3 | 329 | **316** | 83% | 0.65 | **0.86** | 0.048 | 316 | 15.3 | 33 | 1.1 | 41 / 183 | 9.1 |
| van | 195/75R16C | 450 | 22.5 | 440 | **427** | 91% | 0.62 | **0.87** | 0.044 | 275 | 21.9 | 23 | 0.52 | 27 / 119 | 12 |
| van | 215/75R16C | 475 | 25.6 | 495 | **481** | 92% | 0.62 | **0.87** | 0.044 | 311 | 21.8 | 23 | 0.52 | 27 / 122 | 14 |
| truck | 11R22.5 | 760 | 93.6 | 1.11e+3 | **908** | 88% | 0.6 | **0.87** | 0.044 | 816 | 15.7 | 32 | 1.0 | 46 / 204 | 16 |
| truck | 295/80R22.5 | 830 | 102 | 1.25e+3 | **1.03e+3** | 88% | 0.6 | **0.87** | 0.044 | 911 | 16.0 | 31 | 0.97 | 45 / 200 | 16 |
| truck | 385/65R22.5 trailer | 900 | 120 | 1.53e+3 | **1.32e+3** | 90% | 0.6 | **0.87** | 0.044 | 1.11e+3 | 16.7 | 30 | 0.89 | 43 / 194 | 20 |
| tractorRear | 18.4R38 | 110 | 251 | 417 | **366** | 71% | 0.45 | **0.75** | 0.091 | 1.75e+3 | 6.08 | 82 | 6.7 | 152 / 679 | 6.5 |
| tractorRear | 520/85R42 | 110 | 366 | 526 | **419** | 77% | 0.45 | **0.75** | 0.091 | 2.26e+3 | 5.39 | 93 | 8.6 | 181 / 809 | 6.4 |
| tractorRear | 650/65R38 | 100 | 409 | 562 | **435** | 76% | 0.45 | **0.75** | 0.091 | 2.43e+3 | 5.19 | 96 | 9.2 | 181 / 809 | 5.4 |
| tractorFront | 7.50-16 ribbed | 250 | 34.7 | 280 | **246** | 42% | 0.48 | **0.75** | 0.091 | 532 | 13.4 | 37 | 1.4 | 46 / 207 | 7.4 |
| tractorFront | 11.2R24 | 160 | 82.3 | 305 | **276** | 53% | 0.48 | **0.75** | 0.091 | 869 | 9.21 | 54 | 2.9 | 80 / 358 | 6.2 |
| tractorFront | 380/70R24 | 120 | 120 | 321 | **276** | 53% | 0.48 | **0.75** | 0.091 | 1.05e+3 | 7.64 | 65 | 4.3 | 98 / 437 | 4.7 |
| earthmover | 23.5R25 loader | 450 | 699 | 1.48e+3 | **996** | 87% | 0.42 | **0.8** | 0.071 | 3.74e+3 | 6.01 | 83 | 6.9 | 148 / 663 | 10 |
| earthmover | 29.5R25 loader | 450 | 987 | 1.78e+3 | **1.20e+3** | 87% | 0.42 | **0.8** | 0.071 | 4.87e+3 | 5.55 | 90 | 8.1 | 172 / 771 | 13 |
| earthmover | 40.00R57 haul truck | 700 | 5.02e+3 | 5.04e+3 | **2.80e+3** | 87% | 0.42 | **0.8** | 0.071 | 1.68e+4 | 3.76 | 133 | 18 | 350 / 1566 | 18 |
| forklift | 18x7-8 | 0 | 20.0 | 2.13e+3 | **2.13e+3** | - | 0.45 | **0.58** | 0.171 | 2.23e+3 | 52.0 | 10 | 0.092 | 9 / 41 | - |
| forklift | 6.50-10 | 0 | 39.8 | 1.98e+3 | **1.98e+3** | - | 0.45 | **0.58** | 0.171 | 3.03e+3 | 35.5 | 14 | 0.20 | 15 / 67 | - |
| forklift | 28x9-15 | 0 | 66.1 | 2.74e+3 | **2.74e+3** | - | 0.45 | **0.58** | 0.171 | 4.60e+3 | 32.4 | 15 | 0.24 | 18 / 81 | - |

### 1.6 What the game should do

- Replace the single formula with the per-construction formulas of 1.2 (pseudo-code in 12.1).
- Add a `construction` field per tyre type: `'radial' | 'radialHD' | 'round' | 'bias' | 'ag' | 'solid'`.
- Keep the spring linear up to the bump stop; non-linearity is second order for a free wheel.
- Priority is low for cars and vans, medium for bike, motorcycle and earthmover.

---

## 2. Damping, energy loss and restitution

### 2.1 What the data say

| Measurement | Result | Tag |
|---|---|---|
| MTB wheels on a drop sled, tyre treated as a bouncing ball (Sadauckas, Schoeneck & Nagurka, Veh. Syst. Dyn. 63(10), 2025) | CoR 0.919 for a 29 x 2.3 in tyre at nominal pressure; 0.85 for a 26 x 4.0 in fat tyre at low pressure; 0.94 for a 27.5 x 2.8 in trail tyre; damping ratio 2–5 % of critical; about 27 % fewer bounces at 15 psi than at nominal | **[S]** |
| Bicycle-trailer tyres (Veh. Syst. Dyn. 2026) | CoR rises from about 0.80 to above 0.86 between 100 and about 300 kPa; drops sharply in the cold | **[S]** |
| Passenger, light-truck and semi-truck tyre-and-rim assemblies fired at a rigid flat barrier (SAE 2023-01-0625) | CoR 0.9 ± 0.1 for 22 impacts; 15 assemblies tested to failure | **[S]** |
| Gas-filled sports ball | CoR saturates at 0.86 ± 0.01 however high the pressure | **[S]** |
| Used 165/70R13 tyres compressed radially, quasi-static | "good linear elastic", essentially no energy absorption | **[S]** |
| Tractor tyres | k 300–500 kN/m, c 1.5–3.5 kN s/m; damping falls with pressure, rises with load; non-rolling damping 50–70 % above rolling in one study | **[S]** |
| 16.00R20 off-road tyre | non-rolling 2.66, rolling 3.25 N s/mm (rolling higher in this case) | **[S]** |
| Informal estimate for a 240 kPa pneumatic wheel | about 0.70 | **[S]** |

The commonly repeated statement that tyre damping collapses once the tyre rolls **[R]** is not consistent across the
sources found (Lines & Murphy report it rising or falling with speed depending on circumstances **[S]**). It does not
matter here: drop-test CoR is by definition non-rolling and already high. Do not make damping speed-dependent.

### 2.2 Model

Rubber loss is hysteretic (roughly rate-independent), so use a loss factor `eta` rather than a fixed viscous
coefficient. Energy lost over the half cycle of a bounce is `pi*eta` of the stored energy, hence

```
e = exp(-(pi/2) * eta_eff)                      (equivalently zeta = eta_eff/2)
eta_eff = eta_s*(1 - phi) + eta_a*phi           phi = k_air / (k_air + k_struct)
eta_s = 0.35   (carcass + tread working as structure: large-strain loss tangent 0.15-0.3 plus ply friction)  [E]
eta_a = 0.05   (carcass flexing that accompanies the pneumatic spring)                                         [D, fitted]
```

Checks **[D]**: MTB (phi 0.93) gives 0.89 against 0.92 measured; fat tyre (phi 0.80) 0.84 against 0.85; trailer tyre
0.82 at 100 kPa against 0.80 and 0.88 at 300 kPa against "above 0.86"; car (phi 0.86) 0.87 against 0.9 ± 0.1.
Subtract 0.03–0.05 for tall lugs or knobs (the lugs bend) and for thick earthmover treads.

**Impact-speed dependence.** The barrier data show no strong trend up to failure **[S]**. Use a mild decline for
realism at big hits: `e(v) = e0 * (1 - 0.01*max(0, v_n - 4))`, floored at `0.8*e0` **[E]**, and let the rim strike
(section 8) take over beyond that.

**Pressure dependence** comes for free from `phi`. Halving a car tyre's pressure moves phi from 0.86 to about 0.76
and e from 0.87 to 0.82.

### 2.3 Recommended CoR on rigid ground

| Class | Mounted, inflated | Current spec | Bare (COM rebound, emergent from section 4 model) | Current |
|---|---|---|---|---|
| Road bike | 0.90 | 0.62 | does not stand; flops (e below 0.2) | 0.35 |
| MTB | 0.90 **[S 0.92]** | 0.55 | 0.3–0.4, floppy | 0.35 |
| BMX | 0.90 | 0.64 | 0.4 | 0.35 |
| Kids' bike | 0.88 | 0.60 | 0.4 | 0.35 |
| Wheelbarrow | 0.80 | 0.50 | 0.5 | 0.35 |
| Quad / mower | 0.75 | 0.45 | 0.5 | 0.35 |
| Motorcycle road | 0.87 | 0.60 | 0.5 | 0.35 |
| Dirt bike | 0.80 | 0.55 | 0.5 | 0.35 |
| Car | 0.86 **[S 0.9 ± 0.1]** | 0.65 | 0.5 | 0.35 |
| Van / light truck | 0.87 | 0.62 | 0.5 | 0.35 |
| Heavy truck | 0.87 **[S 0.9 ± 0.1]** | 0.60 | 0.5 | 0.35 |
| Tractor rear / front | 0.75 | 0.45 / 0.48 | 0.5 | 0.35 |
| Earthmover | 0.80 | 0.42 | 0.5 | 0.35 |
| Solid forklift | 0.58 | 0.45 | same (no air either way) | 0.45 |

The bare-tyre figure is a derived number. The supporting evidence is indirect: elastic thin rings rebound at
0.75–0.8 in analysis and simulation (7/16 of the energy stays behind as bending waves and vibration) and about 0.5
in experiment with aluminium rings **[S]**; rubber adds material loss on top.

### 2.4 Combining tyre and ground

Treat tyre and ground as springs in series. Each stores energy in proportion to its compliance and returns
`e_i^2` of it:

```
e_total^2 = (k_g * e_t^2 + k_t * e_g^2) / (k_t + k_g)
```

`e_g` is the ground's own restitution for a rigid indenter (rock and seal about 0.9, compacted gravel 0.5, firm
pasture 0.35, long grass 0.25, sand 0.1, mud 0.05 **[E]**; companion note owns these). Consequences: on rigid ground
`e_total = e_t`; a stiff tyre on soft ground inherits the ground's deadness; a soft tyre on the same ground keeps most
of its bounce. The contact pressure of a pneumatic tyre is close to its inflation pressure plus 20–70 kPa of
carcass pressure **[R]**, so an 8-bar truck tyre exceeds the bearing strength of pasture (a few hundred kPa) and
punches a divot, while a 0.35-bar quad tyre does not.

### 2.5 What the game should do

- Set `spec.restitution` from the formula in 2.2 (or the table in 2.3); compute damping from it as now.
- Replace `eT * groundRestFactor(g.restitution)` with the series formula in 2.4.
- Optional: Hunt-Crossley damping `F = k*delta*(1 + 1.5*(1-e)/v_in * ddelta/dt)` removes the force step at touchdown
  that currently makes the simulated e (0.41) exceed the nominal value (0.35) for heavily damped contacts **[M]**.

---

## 3. The bare, unmounted tyre

### 3.1 Structure

With no rim and no air the carcass is an open channel-section ring. For steel-belted radials:

- the **belt** is a hoop that is almost inextensible around the circumference but has little bending stiffness
  on its own (EI about 2–4 N m^2 for a passenger tyre **[R]**);
- each **bead bundle** is a steel hoop, also inextensible;
- the **sidewalls** connect them. Radial cords carry no in-plane shear, so the sidewall is a rubber shear web.

Ovalising the ring forces the belt hoop and the bead hoops to shear relative to each other, and that sidewall shear,
not belt bending, is what makes a bare tyre feel stiff tread-to-tread **[D]**. Belt bending alone would give a
passenger tyre 23 mm of self-weight sag and a 4 Hz wobble, which is not what one observes.

### 3.2 Ovalisation stiffness, frequency and sag [D]

For the inextensional n = 2 shape `w = a*cos(2*theta)` (a = inward radial displacement at the contact; the top moves
in by a, the sides out by a, the centre of mass drops by a):

```
shear strain in the sidewall web    gamma = 1.5*(a/Rm)*sin(2*theta)
modal stiffness                     K2 = 2.25*pi*G*A_s/Rm  +  9*pi*EI_belt/R^3
with sidewalls ~30 % of tyre mass   K2 ~ 0.34*(G/rho)*m/Rm^2         (Rm = mean of bead and outer radius)
modal mass                          M2 = m*(1 + 1/n^2)/2 = 0.625*m
frequency                           f2 = (1/2pi)*sqrt(K2/M2) ~ 0.117*sqrt(G/rho)/Rm ~ 4.2/Rm   [Hz, Rm in m]
static stiffness seen at the tread  k_static ~ 0.55*K2   (all harmonics n >= 2 summed)
self-weight ovalisation             a = m*g/K2 ;  COM sag = m*g/(0.55*K2)
equivalent ring bending stiffness   EI_eff = K2*R^3/(9*pi)
```

`G` about 1.5 MPa, `rho` about 1150 kg/m^3 (rubber shear-wave speed 36 m/s). Bias-ply sidewalls have cords at an
angle and are stiffer in shear: multiply K2 by about 1.5 **[E]**. Uncertainty on K2 is about ±50 %.

Sanity checks: a person (80 kg) standing on an upright bare car tyre gives a diametral squash of about 45 mm; the
bare-tyre stiffness the code uses today (`500*m/sh`: car 38, truck 123 kN/m) is within a factor of about 1.5 of
`0.55*K2` (31, 87 kN/m). The magnitudes in the code are plausible; the dynamics are what is missing.

### 3.3 Bicycle tyres

A bicycle casing has no belt and negligible shear web, so the hoop stiffness is only the bead wires in bending plus a
little from the casing: `K2 = 9*pi*EI_beads/Rb^3 + casing`.

| Bead / casing | EI of the bead pair | Result |
|---|---|---|
| Wire bead (kids', BMX, cheap MTB) | about 0.2 N m^2 **[E]** | 16 in: K2 2.2 kN/m, sag 1 %; 20 in: 1.0–1.1 kN/m, sag 2 %. Rolls as a hoop (the stick-and-tyre game **[S]**). |
| Folding bead, thick casing (MTB 29 x 2.4, about 950 g) | about 0.02 N m^2 | K2 about 0.3 kN/m, sag about 8 % of radius, f2 about 3.7 Hz. Stands, visibly oval, rolls badly. |
| Folding bead, thin casing (road 700 x 25–32) | about 0.004 N m^2 | K2 about 15 N/m, predicted sag about 45 % of radius: it cannot stand. It collapses into a figure-eight or a heap. |

Out-of-plane stiffness is lower still, so any side load twists a bike-tyre hoop into a figure-eight.

### 3.4 Landing behaviour

A bare tyre landing on its tread flattens locally (higher harmonics) and ovalises globally (n = 2). With a single
mode and a hard contact, momentum balance gives `e = m/(m + M2) = 0.615` before any material loss, with
`M2/(m+M2) = 38 %` of the energy going immediately into carcass waves and a further 24 % left ringing in the n = 2
mode after lift-off **[D]**. The prototype of the recommended model (section 4.3) gives, with material damping
**[M, prototype]**:

| Bare tyre | Drop 1 m: e | peak oval a/R | COM dip / R | ring left at lift-off | contact time | Drop 5 m: peak oval, dip |
|---|---|---|---|---|---|---|
| Car 205/55R16 | 0.54 | 12 % | 17 % | 4.9 % | about 55 ms | 26 %, 38 % |
| Truck 11R22.5 | 0.53 | 11 % | 17 % | 4.6 % | about 90 ms | 25 %, 36 % |
| Tractor 18.4R38 | 0.52 | 12 % | 18 % | 4.4 % | about 155 ms | 25 %, 37 % |

So a bare car tyre dropped 1 m squashes about 4 cm in radius, rebounds to roughly a quarter of the drop height and
wobbles at 16 Hz for a few cycles; a bare tractor tyre does the same in slow motion at 6 Hz. Beyond an oval
amplitude of about 0.3 R the sidewalls buckle and the beads close up; the stiffness then rises steeply and the tyre
folds flat at about 0.45 R.

### 3.5 Recommended parameters, bare tyres

"rolls?" is decided by the self-weight ovalisation: below 3 % of radius it is a normal hoop, 3–20 % a floppy hoop,
above 20 % it collapses.

| Tyre | Size | m kg | k bare now kN/m | **K2 rec** kN/m | M2 kg | **f2** Hz | zeta2 | Self-weight oval a, mm (a/R) | Rolls? | Crr now | **Crr bare rec** | e now | e COM (emergent) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| kidsBike | 12 x 2.125" | 0.400 | 3.69 | **6.28** | 0.250 | **25.2** | 0.2 | 0.62 (0.4%) | yes | 0.046 | **0.0070** | 0.35 (0.41 meas.) | 0.3-0.5 |
| kidsBike | 16 x 2.125" | 0.550 | 5.08 | **2.21** | 0.344 | **12.8** | 0.2 | 2.4 (1.2%) | yes | 0.046 | **0.017** | 0.35 (0.41 meas.) | 0.3-0.5 |
| kidsBike | 20 x 1.95" | 0.620 | 6.53 | **1.11** | 0.388 | **8.52** | 0.2 | 5.5 (2.2%) | yes | 0.046 | **0.029** | 0.35 (0.41 meas.) | 0.3-0.5 |
| roadBike | 700 x 25c | 0.220 | 4.63 | **0.0139** | 0.138 | **1.60** | 0.2 | 160 (46.4%) | no - collapses | 0.024 | **0.080** | 0.35 (0.41 meas.) | below 0.2, flops |
| roadBike | 700 x 28c | 0.260 | 4.89 | **0.0156** | 0.163 | **1.56** | 0.2 | 160 (48.3%) | no - collapses | 0.024 | **0.080** | 0.35 (0.41 meas.) | below 0.2, flops |
| roadBike | 700 x 32c | 0.330 | 5.43 | **0.0186** | 0.206 | **1.51** | 0.2 | 170 (50.9%) | no - collapses | 0.024 | **0.080** | 0.35 (0.41 meas.) | below 0.2, flops |
| mtb | 29 x 2.25" | 0.750 | 6.93 | **0.255** | 0.469 | **3.71** | 0.2 | 29 (7.9%) | floppy hoop | 0.046 | **0.080** | 0.35 (0.41 meas.) | 0.3-0.5 |
| mtb | 29 x 2.4" | 0.950 | 8.20 | **0.315** | 0.594 | **3.66** | 0.2 | 30 (8.0%) | floppy hoop | 0.046 | **0.080** | 0.35 (0.41 meas.) | 0.3-0.5 |
| mtb | 27.5 x 2.6" | 0.950 | 7.58 | **0.350** | 0.594 | **3.86** | 0.2 | 27 (7.5%) | floppy hoop | 0.046 | **0.080** | 0.35 (0.41 meas.) | 0.3-0.5 |
| bmx | 20 x 1.75" | 0.450 | 5.04 | **0.995** | 0.281 | **9.47** | 0.2 | 4.4 (1.8%) | yes | 0.034 | **0.024** | 0.35 (0.41 meas.) | 0.3-0.5 |
| bmx | 20 x 2.2" | 0.600 | 5.74 | **1.09** | 0.375 | **8.57** | 0.2 | 5.4 (2.1%) | yes | 0.034 | **0.029** | 0.35 (0.41 meas.) | 0.3-0.5 |
| wheelbarrow | 3.50-8 | 1.60 | 9.00 | **49.5** | 1.00 | **35.4** | 0.12 | 0.32 (0.2%) | yes | 0.070 | **0.0060** | 0.35 (0.41 meas.) | ~0.5 |
| wheelbarrow | 4.00-8 | 2.00 | 9.84 | **56.9** | 1.25 | **33.9** | 0.12 | 0.35 (0.2%) | yes | 0.070 | **0.0060** | 0.35 (0.41 meas.) | ~0.5 |
| atv | Mower front 15x6.00-6 | 1.80 | 7.87 | **66.8** | 1.13 | **38.8** | 0.12 | 0.26 (0.1%) | yes | 0.10 | **0.0060** | 0.35 (0.41 meas.) | ~0.5 |
| atv | Mower rear 18x8.50-8 | 3.20 | 12.6 | **77.5** | 2.00 | **31.3** | 0.12 | 0.40 (0.2%) | yes | 0.10 | **0.0060** | 0.35 (0.41 meas.) | ~0.5 |
| atv | Quad front 25x8-12 | 7.00 | 21.2 | **83.7** | 4.38 | **22.0** | 0.12 | 0.82 (0.3%) | yes | 0.10 | **0.0060** | 0.35 (0.41 meas.) | ~0.5 |
| atv | Quad rear 25x10-12 | 8.60 | 26.0 | **103** | 5.38 | **22.0** | 0.12 | 0.82 (0.3%) | yes | 0.10 | **0.0060** | 0.35 (0.41 meas.) | ~0.5 |
| motoRoad | Scooter 120/70-12 | 3.20 | 19.0 | **37.3** | 2.00 | **21.7** | 0.12 | 0.84 (0.4%) | yes | 0.046 | **0.0065** | 0.35 (0.41 meas.) | ~0.5 |
| motoRoad | Front 120/70R17 | 4.60 | 27.4 | **30.4** | 2.88 | **16.4** | 0.12 | 1.5 (0.5%) | yes | 0.046 | **0.0082** | 0.35 (0.41 meas.) | ~0.5 |
| motoRoad | Rear 180/55R17 | 6.50 | 32.8 | **40.6** | 4.06 | **15.9** | 0.12 | 1.6 (0.5%) | yes | 0.046 | **0.0082** | 0.35 (0.41 meas.) | ~0.5 |
| motoDirt | Front 80/100-21 | 3.90 | 24.4 | **27.4** | 2.44 | **16.9** | 0.12 | 1.4 (0.4%) | yes | 0.070 | **0.0070** | 0.35 (0.41 meas.) | ~0.5 |
| motoDirt | Rear 110/100-18 | 5.50 | 25.0 | **45.2** | 3.44 | **18.2** | 0.12 | 1.2 (0.4%) | yes | 0.070 | **0.0064** | 0.35 (0.41 meas.) | ~0.5 |
| car | 175/65R14 | 6.70 | 29.5 | **53.6** | 4.19 | **18.0** | 0.12 | 1.2 (0.4%) | yes | 0.040 | **0.0073** | 0.35 (0.41 meas.) | ~0.5 |
| car | 205/55R16 | 8.60 | 38.1 | **56.2** | 5.38 | **16.3** | 0.12 | 1.5 (0.5%) | yes | 0.040 | **0.0079** | 0.35 (0.41 meas.) | ~0.5 |
| car | 265/70R17 mud-terrain | 23.5 | 63.3 | **109** | 14.7 | **13.7** | 0.12 | 2.1 (0.5%) | yes | 0.052 | **0.0086** | 0.35 (0.41 meas.) | ~0.5 |
| van | 195/75R16C | 12.0 | 41.0 | **69.2** | 7.50 | **15.3** | 0.12 | 1.7 (0.5%) | yes | 0.037 | **0.0081** | 0.35 (0.41 meas.) | ~0.5 |
| van | 215/75R16C | 14.0 | 43.4 | **76.5** | 8.75 | **14.9** | 0.12 | 1.8 (0.5%) | yes | 0.037 | **0.0082** | 0.35 (0.41 meas.) | ~0.5 |
| truck | 11R22.5 | 59.0 | 123 | **158** | 36.9 | **10.4** | 0.12 | 3.7 (0.7%) | yes | 0.029 | **0.011** | 0.35 (0.41 meas.) | ~0.5 |
| truck | 295/80R22.5 | 66.0 | 140 | **178** | 41.3 | **10.5** | 0.12 | 3.6 (0.7%) | yes | 0.029 | **0.011** | 0.35 (0.41 meas.) | ~0.5 |
| truck | 385/65R22.5 trailer | 72.0 | 144 | **188** | 45.0 | **10.3** | 0.12 | 3.8 (0.7%) | yes | 0.029 | **0.011** | 0.35 (0.41 meas.) | ~0.5 |
| tractorRear | 18.4R38 | 140 | 178 | **134** | 87.5 | **6.22** | 0.12 | 10 (1.2%) | yes | 0.12 | **0.017** | 0.35 (0.41 meas.) | ~0.5 |
| tractorRear | 520/85R42 | 230 | 260 | **178** | 144 | **5.60** | 0.12 | 13 (1.3%) | yes | 0.12 | **0.018** | 0.35 (0.41 meas.) | ~0.5 |
| tractorRear | 650/65R38 | 255 | 302 | **233** | 159 | **6.09** | 0.12 | 11 (1.2%) | yes | 0.12 | **0.017** | 0.35 (0.41 meas.) | ~0.5 |
| tractorFront | 7.50-16 ribbed | 18.0 | 47.2 | **133** | 11.3 | **17.3** | 0.12 | 1.3 (0.3%) | yes | 0.10 | **0.0062** | 0.35 (0.41 meas.) | ~0.5 |
| tractorFront | 11.2R24 | 45.0 | 88.9 | **106** | 28.1 | **9.79** | 0.12 | 4.1 (0.7%) | yes | 0.10 | **0.011** | 0.35 (0.41 meas.) | ~0.5 |
| tractorFront | 380/70R24 | 70.0 | 132 | **161** | 43.8 | **9.65** | 0.12 | 4.3 (0.7%) | yes | 0.10 | **0.011** | 0.35 (0.41 meas.) | ~0.5 |
| earthmover | 23.5R25 loader | 410 | 414 | **565** | 256 | **7.47** | 0.12 | 7.1 (0.9%) | yes | 0.085 | **0.013** | 0.35 (0.41 meas.) | ~0.5 |
| earthmover | 29.5R25 loader | 624 | 502 | **696** | 390 | **6.72** | 0.12 | 8.8 (0.9%) | yes | 0.085 | **0.014** | 0.35 (0.41 meas.) | ~0.5 |
| earthmover | 40.00R57 haul truck | 3.90e+3 | 1.85e+3 | **1.09e+3** | 2.44e+3 | **3.37** | 0.12 | 35 (2.0%) | yes | 0.085 | **0.027** | 0.35 (0.41 meas.) | ~0.5 |

### 3.6 What the game should do

- Give every non-solid bare tyre the carcass mode of section 4.3. Stiff radials then bounce dead and ring; that is
  the missing "rubber physics without the rim".
- Add `bead: 'wire' | 'folding'` to the bicycle tyres (kids' and BMX wire; road folding; MTB folding with thick
  casing) and derive K2 as in 3.3.
- **Floppy hoops** (MTB, and wire-bead tyres after a hard hit): let the oval amplitude grow large (clamp 0.45 R),
  use high damping (zeta2 about 0.2), and raise rolling resistance as in section 7.
- **Collapsing tyres** (folding road tyres, or any bike tyre whose oval amplitude exceeds about 0.35 R, or that takes
  a side impact): switch to a `'flopped'` state. Treat it as a limp band: restitution about 0.1, friction as sliding
  rubber, no rolling. The joke is that the player gets about two seconds of flailing figure-eight and a short slide.
  The garage should say so ("folding bead: will not roll without a rim").
- Remove the rim bump stop for bare tyres (there is no rim); use the progressive oval stiffening instead.

---

## 4. Ring-on-elastic-foundation, rigid-ring and the lumped carcass mode

### 4.1 Mounted, inflated tyres

In the ring-on-elastic-foundation model (Gong; Zegelaar) the belt is a ring of bending stiffness EI and mass per
length rho*A, tensioned by inflation, on radial and tangential sidewall springs; SWIFT (Pacejka, Zegelaar, Schmeitz)
keeps only the rigid-ring modes and is used up to 60–100 Hz **[S]**.

| Mode (passenger tyre, hub fixed) | Frequency | Damping | Tag |
|---|---|---|---|
| Belt rotation about the axle (in-plane torsion) | 30–45 Hz | 5–10 % | 33 Hz reported under brake-torque excitation **[S]**; range **[R]** |
| Rigid-belt vertical / fore-aft (n = 1) | 70–90 Hz | 4–8 % | 77 Hz **[S]**; range **[R]** |
| Camber and yaw of the belt (out of plane) | 40–55 Hz | 4–8 % | **[R]** |
| First flexible, ovalisation (n = 2) | 100–125 Hz | 3–5 % | (2,0) mode 122.4 Hz with 3.55 % damping, 235/40R18 **[S]**; free light-truck tyre (2,0) 82.8 Hz **[S]**; first flexible mode of free tyres about 100–120 Hz **[S]** |
| n = 3, 4 | 130–180 Hz | 3–5 % | **[R]** |
| Belt ring mass | about 7.2 kg for a rigid-ring parameter set | | **[S]** |

Other classes (no data found; scaled by sqrt(stiffness/mass)) **[E]**: heavy truck n = 1 about 40–60 Hz, flexible
modes from about 80 Hz; tractor rear 15–30 Hz; bicycle above 150 Hz; quad tyre at 35 kPa about 25–35 Hz.

Free-ring formula requested in the brief, for reference:
`f_n = (1/2pi)*sqrt(EI*n^2*(n^2-1)^2 / (rho*A*R^4*(n^2+1)))`. With inflation it is the membrane tension and the
foundation, not EI, that set the mounted frequencies above.

**Consequence.** A landing lasts 25–35 ms for a car or truck wheel and 9–20 ms for a bike wheel, i.e. the half period
of a 15–55 Hz oscillator. Belt modes are 3–5 times faster, so they follow quasi-statically and take only a few
per cent of the energy, which their 3–5 % damping removes. This is why whole-wheel CoR is as high as 0.9. **No carcass
state is needed for mounted, inflated wheels.** (Optional cosmetic: a quad or tractor tyre can show a small damped
jiggle at 20–30 Hz after landing; drive it from the contact force, do not couple it back.)

### 4.2 Bare tyres: effective EI and n = 2 frequency per class [D]

Using `EI_eff = K2*R^3/(9*pi)` so that the standard free-ring formula can be used directly:

| Class (example) | EI_eff N m^2 | K2 kN/m | f2 Hz | zeta2 |
|---|---|---|---|---|
| Road bike, folding | 0.02 | 0.015 | 1.6 (collapses) | 0.2 |
| MTB 29 x 2.4 | 0.6 | 0.3 | 3.7 | 0.2 |
| BMX / kids 20 in, wire | 0.6 | 1.0–1.1 | 8.5–9.5 | 0.2 |
| Kids 16 in, wire | 0.7 | 2.2 | 13 | 0.2 |
| Wheelbarrow 4.00-8 (bias) | 17 | 57 | 34 | 0.12–0.18 |
| Quad 25x8-12 (bias) | 95 | 84 | 22 | 0.12–0.18 |
| Motorcycle 120/70R17 | 29 | 30 | 16 | 0.12–0.18 |
| Car 205/55R16 | 63 | 56 | 16 | 0.12–0.18 |
| 4x4 265/70R17 | 250 | 109 | 14 | 0.12–0.18 |
| Truck 11R22.5 | 810 | 158 | 10 | 0.12–0.18 |
| Tractor rear 18.4R38 | 3 200 | 134 | 6.2 | 0.12–0.18 |
| Loader 29.5R25 | 20 000 | 696 | 6.7 | 0.12–0.18 |
| Haul truck 40.00R57 | 220 000 | 1 090 | 3.4 | 0.12–0.18 |

`zeta2 = eta/2` with a sidewall loss factor of 0.25–0.35 at large strain **[E]**. Earthmover sidewalls are thicker and
use harder compounds; their f2 could be 1.5 times higher.

No measurement of the free, unpressurised, unmounted n = 2 frequency was found; all modal tests located were on
inflated tyres. These numbers are the weakest in the note and the easiest to check with a phone camera at 240 fps.

### 4.3 Recommended lumped carcass mode (bare tyres only)

State: two modal coordinates `p, q` (metres, with rates) and a frame angle `chi` in the body's in-plane frame.
`p` is the inward radial displacement along the direction `chi` (the squash axis); `q` is the same shape rotated 45
degrees.

```
M2 = 0.625*m        K2 from section 3        C2 = 2*zeta2*sqrt(K2*M2)
mu = m*M2/(m+M2)    kc = 1.25*K2             cc = 2*zc*sqrt(kc*mu),  zc ~ 0.6
```

- `kc` is a massless series spring that stands for all higher harmonics (local flattening); it replaces
  `radialStiffness` for a bare tyre. Its damper `cc` stands for the fast, lossy carcass waves.
- **Contact:** the tyre's radius in the contact direction is `R - p`. Tread penetration becomes
  `pen = pen_rigid - p`; the normal force's in-plane component drives `p`:
  `M2*p'' = F_radial - K2s(p)*p - C2*p'`, and `q` rings freely: `M2*q'' = -K2*q - C2*q'`.
- **Pinning:** while the tread is loaded, `chi` tracks the contact direction (the pattern stays put relative to the
  ground and the rubber flows through it, as in a rolling loaded tyre). At touchdown, re-express `(p, q)` and their
  rates in the new frame: rotate the pair by `2*(chi_new - chi_old)`.
- **Flight:** the pattern precesses at 0.6 of the spin rate in space (Bryan's factor `(n^2-1)/(n^2+1)` for n = 2),
  i.e. `chi' = -0.4*omega_axle` in body coordinates; `p, q` ring down unforced.
- **Folding:** `K2s(p) = K2*(1 + 8*(x-0.6)^2/(1-x))` for `x = |p|/(0.45*R) > 0.6`.
- **Outputs for the renderer:** `A = hypot(p, q)`, squash-axis angle `psi = chi + 0.5*atan2(q, p)`;
  `body.oval = A/R`, `body.ovalAxis` = the body in-plane direction at `psi`, in world coordinates. The renderer
  scales the carcass by `(1 - oval)` along the axis and `(1 + oval)` across it.

**Why not body-fixed components.** The obvious alternative, modal coordinates fixed in the rotating body, is
unstable above a critical speed of about `pi*f2*R`, roughly 16 m/s for every size because f2 scales as 1/R. A
prototype of that version ran away at 25 m/s into 2 m hops with the tyre airborne 95 % of the time **[M, prototype]**.
It is the classic supercritical-rotor instability with rotating-frame damping. Real bare tyres probably do gallop
somewhat near that speed, but nothing found quantifies it, and an unbounded instability is not acceptable in a
game. The pinned formulation cannot do this: in steady rolling `p` is just the static sag.

Prototype behaviour of the pinned model at 1 kHz, semi-implicit Euler: e = 0.52–0.54 over 0.5–5 m drops for car,
truck and tractor tyres, total energy never increases, three successive bounces stay well-behaved with and
without spin **[M, prototype]**. Tune `e` with `zc` (0.2 gives 0.67, 0.6 gives 0.58 at zeta2 = 0.12) and the length
of the visible wobble with `zeta2`.

### 4.4 What the game should do

- Mounted and inflated, or solid: `oval = 0` always. Flatten and bulge from `contact.deflection` only.
- Mounted on the wooden (non-airtight) wheel: beads are held, so no ring mode; structural stiffness only, e about
  0.5, deflection limited by the rim as now.
- Bare: implement 4.3. Amplitudes to expect on screen: 0.5–2 % at rest for big tyres, 10–15 % on a 1 m drop,
  25 % on a 5 m drop, ringing for 0.1–0.5 s.

---

## 5. Contact patch, enveloping and deflection for the renderer

### 5.1 Patch size

- Area: `A ~ F/(p + p_c)`, with carcass pressure `p_c` about 20–70 kPa for car tyres, larger for stiff low-pressure
  tyres **[R]**. Mean contact pressure is therefore close to inflation pressure.
- Length: SWIFT uses `a = R0*(q_ra2*rho/R0 + q_ra1*sqrt(rho/R0))` for the half length and
  `b = w*(q_rb2*rho/R0 + q_rb1*(rho/R0)^(1/3))` for the half width, fitted per tyre (Besselink, Schmeitz & Pacejka
  2010) **[S: form]**. Typical passenger values give a contact length about 0.65–0.7 of the geometric chord **[R]**.
  For the game: `a = 0.7*sqrt(2*R*delta)`, `b = min(0.42*W, 0.7*sqrt(2*r_c*delta))` with `r_c` the crown radius.
- At rest a free wheel's patch is small (car 29 mm long, truck 46 mm, tractor rear 150–180 mm, haul truck 350 mm;
  section 1.5). In a 20 g landing it is 120–200 mm for car and truck wheels.

### 5.2 Enveloping

A tyre does not follow bumps shorter than its contact length. SWIFT's tandem-cam model rolls two rigid ellipses,
slightly larger than the tyre outline, a fixed distance apart; the effective road height is the height of the
midpoint between them. The tandem base is about 0.8–0.9 of the contact length **[S: 0.9 reported for a large off-road
tyre; R: 0.8 for passenger tyres]**; five cams across the width are used for passenger tyres **[S]**.

The physics grid is 2 m, so there are no short bumps to filter; what matters is not cutting corners at creases
and crests. Sufficient for the game:

```
for each tread circle: sample the terrain at the contact and at +-a_max ahead and behind (a_max = 0.5*sqrt(R*sh))
effective penetration = max_i( h_i - (centre_height - sqrt(R^2 - x_i^2)) )     // rigid-wheel envelope
```

This only matters for R above about 0.5 m (truck, tractor, earthmover), where the present single sample under the
lowest point can miss a crease by `R*(1/cos(dtheta/2) - 1)` (14 mm for a 20 degree crease at R = 0.9 m).

### 5.3 Deflection numbers the renderer should expect

| Situation | Mounted, inflated | Bare |
|---|---|---|
| Resting under own weight | bike and car: under 1 mm (invisible); truck 1 mm; tractor 4–9 mm; loader 7–8 mm; haul truck 18 mm | COM sag = m*g/(0.55*K2): car 2.7 mm, truck 7 mm, tractor rear 19 mm, haul truck 63 mm |
| Landing, normal speed v | `delta = v*sqrt(m/k)`: car wheel 37 mm from 1 m (32 % of section), 82 mm from 5 m (73 %) | COM dip 17–19 % of R from 1 m, 36–40 % from 5 m |
| Limit | 0.75–0.85 of section height, then rim strike | about 0.45 R oval, then folded flat |

### 5.4 Sidewall bulge

Model the sidewall as an arc of fixed length `L` between bead and belt edge, chord `c0 ~ 0.75*sh`, initial sagitta
`s0 ~ 0.1*sh`. When the belt edge moves in by the local deflection `d`:

```
L = c0 + 8*s0^2/(3*c0)
s(d) = sqrt(3*(c0 - d)*(L - c0 + d)/8)         bulge per side = s(d) - s0
```

For a 205/55R16 this gives +8 mm per side at 10 mm deflection and +12 mm at 20 mm, consistent with the visibly
bulged sidewall of a loaded radial **[D]**. Apply it over the contact arc and fade it over about 1.5 patch
half-lengths beyond each end. In the vertex shader the local deflection at circumferential angle theta from the
contact is `d(theta) = max(0, delta - R*(1 - cos(theta)))`.

### 5.5 What the game should do

- Publish `contact.deflection = F_n/k_t` (tyre share only, capped at the bump stop) and `contact.sink` (ground
  share) every step, with `contact.deflection + contact.sink` equal to the geometric penetration.
- Renderer: flatten against the plane through `(px,py,pz)` with normal `(nx,ny,nz)`, where that point is on the
  *deformed* ground surface (terrain height minus `contact.sink`); draw the rut with `Tracks`. Do not exaggerate
  the squash: the real numbers above are already visible for landings and invisible at rest, which is correct.
- Never let ground compliance show as unexplained overlap: either it is `sink` (and drawn as a dent) or it is zero.

---

## 6. Lateral and torsional carcass compliance

For a free-rolling wheel with no vehicle attached, almost everything a vehicle-dynamics tyre model cares about is
either produced by the rigid-body contact geometry or is negligible.

| Property | Typical value | Matters for a free wheel? |
|---|---|---|
| Camber thrust | motorcycle tyres about 0.8–1.0 x N x tan(camber); car tyres far less **[R]** | Already emergent: a leaning rolling disc with friction turns into the lean. Keep the crown and shoulder radii right (`shoulderRadius`); that is the camber model. |
| Relaxation length | 0.2–0.7 m for car tyres, about half to one contact length at light load **[R]** | Ignore. At self-weight loads it is centimetres. The friction regularisation speed plays the same role. |
| Overturning / righting moment from tread width | N x up to W/2 | Yes, and present: the three tread contact points. A flat-tread car tyre rights itself or rides on its shoulder; a round bike or motorcycle tyre does not. |
| Turn-slip (spin) moment about the normal | about mu x N x (a + b)/3 **[R]** | Present as the pivot-scrub torque (`mu*N*W*0.12`). Correct order of magnitude for self-weight patches. |
| Lateral carcass stiffness | 0.5–0.6 of vertical for car tyres **[R]** | Ignore for mounted wheels. |
| Tangential (fore-aft) carcass stiffness | similar to or above vertical **[R]** | Optional (priority 2): gives spin-to-speed exchange on landing, as a ball does. With pure regularised Coulomb friction a tyre landing with backspin never "kicks back". A tangential spring `k_x ~ k_z` with tangential restitution 0.2–0.4 **[E]** would add it. |
| Gyroscopic ratio `I_axial/I_diametral` | 1.75–1.95 | Yes; already modelled. |
| Bare-tyre lateral floppiness | sidewalls free: very low | Yes for bike tyres: side impact means figure-eight collapse (section 3.6). Stiff radials: ignore. |

What the game should do: nothing new for mounted wheels. Do not add relaxation length, aligning torque or
camber-stiffness terms.

---

## 7. Rolling resistance from hysteresis

### 7.1 Inflated tyres on a hard, smooth surface

| Class | Crr (rated load and pressure) | Current spec | Tag |
|---|---|---|---|
| Road bike | 0.003–0.005 on a drum; 0.004–0.006 on real seal | 0.0045 | **[R]**; drum tests rank tyres correctly but omit suspension losses **[S]** |
| MTB (knobbly, low pressure) | 0.008–0.015 | 0.012 | **[R]** |
| BMX | 0.006–0.008 | 0.008 | **[E]** |
| Kids' bike | 0.010–0.015 | 0.012 | **[E]** |
| Wheelbarrow | 0.02–0.03 | 0.02 | **[E]** |
| Quad / mower | 0.03–0.05 | 0.03 | **[E]** |
| Motorcycle road / knobbly | 0.015–0.02 / 0.02–0.03 | 0.012 / 0.02 | **[R]** |
| Car / mud-terrain | 0.007–0.012 / 0.012–0.015 | 0.010 / 0.014 | **[R]** |
| Van C-type | 0.007–0.010 | 0.009 | **[R]** |
| Heavy truck | 0.004–0.008 | 0.0065 | **[R]** |
| Agricultural on a hard surface | 0.015–0.025 | 0.035 / 0.03 | **[R]** (slightly high in the spec) |
| Earthmover radial on a hard surface | 0.015–0.025 | 0.025 | **[R]** |
| Solid resilient | 0.015–0.03 | 0.02 | **[E]** |

Dependences (SAE J1269 / J2452 form `RR = P^alpha * Z^beta * (a + b*V + c*V^2)`) **[R]**: alpha about -0.4 for car
tyres and -0.2 for truck tyres (one study: 1 % change in rolling resistance per 5 % change in pressure **[S]**);
beta about 0.85–1.0, so the *coefficient* rises as load falls. A free wheel runs at 2–4 % of rated load; expect its
coefficient to be 1.3–1.7 times the rated value. Speed dependence is negligible below 30 m/s. Diameter:
roughly `Crr ~ D^-0.5` to `D^-1` on hard ground. On rough surfaces higher pressure increases losses (impedance)
**[S]**; that belongs to the ground model.

### 7.2 Bare tyres [D]

A bare tyre is not a flat tyre under a vehicle. It carries only its own weight, so the cyclic strain is tiny. For
the n = 2 pattern each element sees two strain cycles per revolution:

```
loss per revolution  = 4*pi*eta*(m*g)^2/K2
Crr (n = 2 only)     = 2*eta*(a_static/R),   a_static = m*g/K2
Crr_bare             ~ 1.25*m*g/(K2*R) + 0.002       (eta 0.25, x2.5 for higher harmonics, + tread scrub)
```

Results (section 3.5): car 0.008, truck 0.011, tractor rear 0.017, loader 0.014, haul truck 0.027, kids' and BMX
0.02–0.03, MTB and worse 0.08 (cap). The code uses `3*Crr + 0.01`: car 0.040, truck 0.030, tractor rear 0.115,
earthmover 0.085. Measured on a 10 degree sealed slope, a bare tractor tyre reaches 4.3 m/s after 6 s where the
rimmed wheel reaches 7.6 m/s and loss-free rolling would give 8.7 m/s **[M]**. Real bare tyres roll very freely
on hard ground; this is the property every tyre-rolling video shows.

A mounted but deflated tyre (not currently selectable) is different: it carries the rim's weight on a collapsed
section, Crr 0.05–0.15 **[E]**.

### 7.3 Effective rolling loss in the current build [M]

Coast-down at about 8 m/s on flat ground, aerodynamic drag removed, expressed as a coefficient:

| Wheel | Spec Crr | Rock | Sealed road | Gravel | Pasture |
|---|---|---|---|---|---|
| Road bike on rim | 0.0045 | 0.030 | 0.027 | 0.040 | 0.065 |
| MTB on rim | 0.012 | 0.038 | 0.035 | 0.047 | 0.071 |
| Car on alloy | 0.010 | 0.036 | 0.032 | 0.046 | 0.072 |
| Truck on steel | 0.0065 | 0.029 | 0.026 | 0.037 | 0.058 |
| Tractor rear on rim | 0.035 | 0.054 | 0.052 | 0.060 | 0.076 |
| Car, bare | 0.040 | 0.069 | 0.066 | 0.080 | 0.106 |
| Tractor rear, bare | 0.115 | 0.138 | 0.136 | 0.144 | 0.160 |

Two additions swamp the tyre's own coefficient on hard ground: `ground.rollRes` (0.012–0.015 on seal and rock,
where a hard surface should add about 0.001–0.003) and the spin damper `0.02*Ia*omega`, which is equivalent to a
coefficient of `0.02*(Ia/(m*R^2))*v/g`, about 0.010 at 8 m/s and 0.03 at 25 m/s. Nothing physical corresponds to the
latter for a free wheel.

### 7.4 What the game should do

- Bare tyres: `Crr_bare` from 7.2.
- Mounted: keep the table values; optionally multiply by 1.3 for the light-load effect.
- Remove the `0.02*Ia` spin damper or cut it by a factor of 20 (aerodynamic spin drag only). Coordinate with the
  companion note on `rollRes` for hard surfaces.

---

## 8. Rim effects

### 8.1 Rim mass check

| Rim | tyres.js | Real | Verdict |
|---|---|---|---|
| Pressed steel 16 x 6.5 (ref) / 14 in for 175/65R14 | 9.5 / 7.1 kg | 8–10 / 6.5–7.5 kg **[R]** | OK |
| Cast alloy 16 x 7 / 17 in for 265/70R17 | 8.5 / 10.8 kg | 8–10 / 11–13 kg **[R]** | OK |
| Truck steel 22.5 x 8.25 / wide base for 385/65 | 34.6–36.5 / 47.6 kg | 32–38 / 45–49 kg **[R]** | OK |
| Tractor W15L x 38 / DW16 x 42 | 111 / 136 kg | 90–120 / 130–150 kg **[R]** | OK |
| Earthmover 25 in for 23.5R25 / 29.5R25 | 289 / 363 kg | about 230–260 / 310–360 kg **[R]** | 23.5R25 rim about 15 % heavy |
| Haul truck 57-29.00/6.0 | 1 120 kg | 886 kg (5-piece), 983 kg (7-piece) **[S]** | 15–25 % heavy |
| Bike 700c wheel without tyre | 0.84–0.96 kg | 0.8–1.0 kg **[R]** | OK; inner tube (100 g road, 200 g MTB) missing |
| Quad 12 in steel | 7.0–8.8 kg | about 4.5–6 kg **[E]** | heavy; use duty 0.7 |
| Motorcycle cast 17 in front / rear | 4.5 / 6.8 kg | 3.8–4.5 / 5.5–6.5 kg **[R]** | OK |
| Motocross 21 in wire wheel | 4.9 kg | 3.5–4.5 kg **[R]** | slightly heavy |

### 8.2 How a rim changes impact behaviour

- **Mass split.** The rim is a rigid mass inside the tyre spring; the belt (about 55–65 % of tyre mass) rides on
  the sidewalls. The belt-on-sidewall mode is at 70–100 Hz (section 4.1), fast compared with the landing, so
  the wheel behaves as one mass on one spring. No two-mass model is needed for the bounce.
- **Rim strike.** When tyre deflection reaches about 0.75 of section height (0.85 for bicycle tyres), the rim flange
  lands on the folded sidewalls: stiffness rises about tenfold, the event is lossy, and it rings the rim. From
  section 1.5 a free wheel reaches this from about 2–3 m (road bike, motocross front), 3–8 m (other bike and
  motorcycle wheels, quad), 5–9 m (car), 12–20 m (van, truck, earthmover). Rare, therefore cheap and worth making
  audible.
- **Pinch flat.** A tubed bicycle tyre pinched between rim and a hard edge gets a "snakebite" puncture. On flat
  hard ground it is unlikely; on a rock edge or kerb it is likely **[E]**.
- **Burst and de-bead.** In the barrier tests 15 assemblies were taken to failure, so failure is reachable at
  road-crash speeds **[S]**; the regulatory bead-unseat test loads the sidewall laterally **[S]**. Low-pressure quad
  tyres de-bead most easily (which is why bead-locks exist) **[R]**.
- **Spoked bicycle wheel.** Lateral stiffness of a bike wheel is only about 40–100 N/mm at the rim and it buckles
  into a "taco" under a side load of the order of 1–3 kN **[E]**.

### 8.3 What the game should do

- Keep the bump stop for mounted tyres; raise it to `10*k_t` on the excess with a damping ratio of about 0.3, and
  emit `'rimStrike' { impulse, speed }` for audio (clang) and scoring.
- Optional fun, in order of value: (1) pinch flat for bicycle wheels on rim strike against rock or a prop edge
  (probability about 0.5; afterwards treat as mounted-flat: structural stiffness only, e about 0.5, Crr 0.08, lower
  bump stop); (2) taco for bicycle wheels when a sidewall-ring contact or prop hit exceeds about 2 kN lateral;
  (3) burst for car and truck wheels when the bump-stop force exceeds about 4 times the force at first rim contact.
- Correct the three heavy rims in 8.1 and add tube mass to bike wheels.

---

## 9. Water

| Case | Physics | tyres.js | Verdict |
|---|---|---|---|
| Mounted, sealed | Displaces the tyre envelope plus rim metal (water fills the open rim dish). Car wheel: 35 L against 16.4 kg, floats about half submerged. Truck, tractor, loader and haul-truck wheels all float (effective density 370–750 kg/m^3). | `sealed = envelope + rim metal`; effective densities 290–750 kg/m^3 **[M]** | Correct. Real exception: water-ballasted tractor rears (75 % fill) are roughly neutral. |
| Bare, no trapped air | Tyre material is denser than water: compound 1100–1200 kg/m^3; steel about 17 % of a car tyre and 27 % of a truck tyre by recovered mass **[S]**, giving about 1300–1350 (car) and 1450–1500 (truck) kg/m^3 **[D]**; bicycle tyres about 1150. | `RHO_TYRE = 1250` for all | Sinks, as it should. Use 1300 (car, van, motorcycle), 1450 (truck, earthmover), 1350 (ag), 1150 (bike). Effect: a bare truck tyre's weight in water is 18 kg, not 11 kg. |
| Bare, trapped air | The channel section opens toward the axle. Lying flat, the upper sidewall is a dome that traps air; upright, the top arc traps a pocket. Whole tyres are notorious for floating for this reason. | `trappedAir = 0.55 * cavity`, leaking with a 90 s time constant whenever wet | Volume plausible for lying flat (upright should be about 0.25). Real pockets are stable until the tyre is tilted or rolled; a leak that runs only while the tyre is tilting or tumbling would be more faithful. Fine as gameplay. |
| Solid forklift | Solid rubber 1150–1250 kg/m^3 plus steel band | 1180; with rim 1350–1800 **[M]** | Correct: sinks. |

What the game should do: per-class tyre density; trapped-air fraction 0.55 lying, 0.25 upright; otherwise leave.

---

## 10. Mass and inertia verification

**Tyre masses.** Checked against the listings quoted in the file header and what was found this session:

| Item | tyres.js | Found | Verdict |
|---|---|---|---|
| 40.00R57 tyre | 3 900 kg | 3 613–3 742 kg (Goodyear RL-4B, RM-4B+; Bridgestone VZTS 3 656; chart 3 723) **[S]** | 5 % heavy; use 3 700 |
| 40.00R57 geometry | R 1.78 m | static loaded radius 1.585–1.604 m **[S]** implies unloaded radius about 1.78–1.80 | OK |
| All other tyre masses | | consistent with the retail figures cited in the file header **[R]** | OK |

**Axial inertia.** `tyreInertia` puts 60 % of the mass in a ring near the outer radius, 30 % in the sidewalls and
10 % in the beads, giving a radius of gyration of 0.89 R for the tyre alone (205/55R16: 0.687 kg m^2).
Measured tyres are usually quoted nearer 0.80–0.87 R because the bead, apex and lower sidewall are heavy **[R]**;
SAE 900760 (Metz et al., 44 mounted and unmounted tyres on a torsional pendulum) gives linear correlations of
inertia with mass and diameter, one for mounted and one for unmounted tyres **[S: abstract only; coefficients not
obtained]**. The tyre-alone inertia is therefore probably 5–10 % high. Complete wheels: car 0.90–1.0 kg m^2
(typical measured 0.8–1.1 **[R]**), bike 0.07–0.09 (hoop estimate 0.08–0.11 **[S]**), truck 14.7 (typical 11–13
**[R]**, so about 15–25 % high). Diametral inertia is 0.55–0.57 of axial, as expected for a ring of this width.

What the game should do: change the split to tread 0.55, sidewall 0.27, bead 0.18 (radius of gyration about
0.85 R); fix the haul-truck masses; verify against SAE 900760 if it can be obtained. Low priority: the effect on
rolling acceleration `g*sin(theta)/(1 + I/(m*R^2))` is under 3 %.

---

## 11. Gap analysis of the current implementation

Measured drop tests of the current code, upright wheel onto flat ground, 1 kHz **[M]** (e = rebound speed / impact
speed; "pen" is peak geometric penetration as a fraction of section height):

| Wheel | Rock, 1 m: e, rebound h/h0, pen | Rock, 5 m: pen | Pasture, 1 m: e, h/h0, pen |
|---|---|---|---|
| Road bike on rim | 0.63, 0.39, 36 % | 79 % | 0.41, 0.15, 115 % |
| Road bike, bare | 0.44, 0.18, 81 % | 136 % | 0.29, 0.06, 120 % |
| MTB on rim | 0.56, 0.31, 28 % | 64 % | 0.37, 0.11, 58 % |
| Car on alloy | 0.67, 0.44, 29 % | 63 % | 0.42, 0.15, 50 % |
| Car, bare | 0.42, 0.15, 40 % | 84 % | 0.28, 0.05, 48 % |
| Truck on steel | 0.63, 0.39, 17 % | 36 % | 0.39, 0.12, 36 % |
| Truck, bare | 0.42, 0.15, 28 % | 60 % | 0.27, 0.03, 35 % |
| Tractor rear on rim | 0.49, 0.22, 22 % | 47 % | 0.30, 0.04, 30 % |
| Loader 29.5R25 on rim | 0.47, 0.19, 14 % | 31 % | 0.26, 0.01, 28 % |
| Solid forklift on rim | 0.51, 0.26, 14 % | 31 % | 0.32, 0.07, 42 % |

Literature target for the mounted rows on rigid ground: e 0.85–0.92, rebound 0.72–0.85.

Resting penetration of an upright wheel **[M]** (mm; within 1.5 s, before it topples):

| Wheel | Rock | Pasture | Long grass | Sand | Mud |
|---|---|---|---|---|---|
| Road bike on rim (1.15 kg) | 0.1 | 11 | 30 | 60 | 67 |
| Car on alloy (16 kg) | 0.7 | 8 | 20 | 40 | 60 |
| Truck on steel (94 kg) | 0.9 | 14 | 36 | 71 | 101 |
| Haul truck on rim (5 t) | 10.5 | 26 | 41 | 78 | 114 |

### P0

| # | Current behaviour | Literature / derived | Fix | Automated test |
|---|---|---|---|---|
| P0-1 | Inflated-wheel restitution 0.42–0.65 in the spec; 0.61–0.69 measured on rock; rebound 0.37–0.47 of drop height | 0.85–0.94 measured for whole wheels; damping 2–5 % of critical **[S]** | `restitution` from section 2.2 / 2.3 (pseudo-code 12.1) | Drop the car wheel (alloy, 205/55R16) 1 m onto a rigid plane: rebound height 0.72 ± 0.06 of drop. MTB wheel: 0.81 ± 0.05. Tractor rear: 0.56 ± 0.08. Halve the car tyre's pressure: e falls by 0.03–0.07 and stiffness to 0.55 ± 0.05. |
| P0-2 | Bare tyre is the same rigid body with `k = 500*m/sh`, e = 0.35 and a bump stop at 0.85 of section height (bare bike tyre penetrates 136 % of its section on a 5 m drop). `spec.floppy` is never read. No ovalisation. Bare bike tyres roll like rigid hoops. | Sandwich-ring carcass mode, sections 3 and 4 | Carcass mode (12.2); K2, bead type and rollability (12.1); remove rim bump stop for bare tyres; `'flopped'` state for collapsing bike tyres; publish `body.oval`, `body.ovalAxis` | Bare car tyre dropped 1 m on rigid ground: rebound 0.27 ± 0.08 of drop; `oval` peaks at 0.08–0.18 during contact, is 0.03–0.08 at lift-off, below 0.01 within 0.5 s; dominant frequency of `oval` in flight 16 ± 4 Hz. Energy (including modal energy) never increases over three bounces. Bare tyre rolling at 30 m/s on flat rigid ground: airborne fraction under 1 %, `oval` under 3 times static. Bare folding road tyre launched at 5 m/s on flat pasture: state `'flopped'` within 2 s, distance under 15 m. Bare 16 in kids' tyre on a 10 degree slope: rolls more than 30 m. |
| P0-3 | Clipping. (a) Hard ground in series: rock contributes 13–60 % of compliance; a solid tyre dropped 5 m sinks 46–50 mm, most of it "into rock". (b) Soft layer independent of load: table above. (c) Deflection not exposed, so the mesh passes through the surface by 20–80 % of section height on landings. | Rock and seal are rigid at these loads. Sinkage scales with contact pressure over bearing strength. Tyre deflection is real and must be drawn. | (a) For grounds with `sinkage == 0` use the tyre stiffness alone (`kS = kt`). (b) Scale the soft layer: `sink_eff = sinkage * clamp(p_contact/p_ref, 0.05, 1.5)` with `p_contact = max(p_infl, m*g/(W*2a)) + 30 kPa` and `p_ref` about 250 kPa (companion note to settle). (c) Fill `body.contact` as in 12.3. | At rest on rock: penetration within 10 % of `m*g/k_t`. At rest on mud: road-bike wheel under 8 mm, truck wheel over 40 mm. Every step: `abs(contact.deflection + contact.sink - penetration) < 1 mm`. Car wheel dropped 5 m on rock: `contact.sink == 0` and `contact.deflection <= 0.8*sh`. |

### P1

| # | Current behaviour | Literature / derived | Fix | Automated test |
|---|---|---|---|---|
| P1-1 | `e = eT * clamp(0.35 + 1.3*g.restitution, 0.2, 1)` | Series energy weighting (2.4) | `e^2 = (kg*et^2 + kt*eg^2)/(kt+kg)` with per-ground `e_g` | Quad wheel (35 kPa) and truck wheel (760 kPa) dropped 1 m on pasture: quad rebound ratio at least 1.5 times the truck's. |
| P1-2 | Bare Crr = `3*Crr + 0.01` (0.03–0.115) | 0.006–0.03 (7.2) | `Crr_bare = min(0.08, 1.25*m*g/(K2*R) + 0.002)` | Coast-down on rigid ground at 8 m/s: bare car tyre effective coefficient 0.008 ± 0.004; bare tractor rear 0.017 ± 0.006. |
| P1-3 | Effective hard-ground rolling loss 0.026–0.036 for wheels spec'd 0.0045–0.010 (spin damper + `rollRes`) | Tyre coefficient plus 0.001–0.003 | Remove or cut `ks = 0.02*Ia` by 20; hard-surface `rollRes` to companion note | Coast-down on sealed road at 8 and 20 m/s: effective coefficient within 30 % of `spec.rollingResistance + ground.rollRes` at both speeds. |
| P1-4 | Stiffness: bike, motorcycle 40–45 % stiff; truck 20 %; earthmover 50–80 % | Section 1 | Per-construction formulas (12.1) | Spec test: 28-622 at 550 kPa 110–150 kN/m; 205/55R16 at 230 kPa 225–250; 11R22.5 at 760 kPa 800–1000; 18.4R38 at 110 kPa 320–420; 40.00R57 at 700 kPa 2.5–3.2 MN/m. |
| P1-5 | Rim strike: stop of `5*kt`, no event, no loss; also applied to bare tyres | Section 8 | `10*kt`, lossy, `'rimStrike'` event; mounted only | Car wheel on rigid ground: no `'rimStrike'` from 2 m, one from 9 m; road-bike wheel: one from 4 m. |
| P1-6 | Restitution identical at all impact speeds; simulated value exceeds nominal for heavily damped contacts | Mild decline with speed (2.2) | Speed factor; optional Hunt-Crossley | Car wheel: e at 12 m/s impact is 0.03–0.10 below e at 3 m/s. |

### P2

| # | Item | Fix |
|---|---|---|
| P2-1 | Haul-truck tyre 3 900 kg and rim 1 120 kg; 23.5R25 rim; quad rims; no inner tube on bike wheels | 3 700 kg; rim about 950 kg; duty factors; add 0.10 kg (road) to 0.20 kg (MTB) at the rim radius when airtight |
| P2-2 | `RHO_TYRE = 1250` for every tyre | Per class (section 9) |
| P2-3 | Tyre-alone radius of gyration 0.89 R | Mass split 0.55 / 0.27 / 0.18 |
| P2-4 | Trapped air leaks whenever wet; same fraction upright and flat | Leak only while tilting or tumbling; 0.25 upright |
| P2-5 | Single terrain sample per substep | Three-sample rigid-wheel envelope for R above 0.5 m (5.2) |
| P2-6 | No tangential carcass spring | Optional spin-to-speed exchange (section 6) |
| P2-7 | Agricultural Crr 0.03–0.035 on hard ground | 0.02 |
| P2-8 | Pinch flat, taco, burst, de-bead | Optional events (8.3) |
| P2-9 | Code comment "12-14 % stiffer per +10 % pressure" | About 8.5 % |

---

## 12. Pseudo-code

### 12.1 `buildWheelSpec` (replaces the stiffness / restitution / rolling-resistance block)

```js
// per tyre type: construction: 'radial'|'radialHD'|'round'|'bias'|'ag'|'solid', lugPenalty (0..0.05), bead (bike only)
const p = airtight ? size.pressureKPa * 1000 : 0;
const D = 2 * R, AR = 100 * sh / W, IN = 0.0254;
let kAir = 0, kStruct;
switch (t.construction) {
  case 'radial':   kAir = 2.75 * p * Math.sqrt(Math.max(0.6, 1.03 - 0.004 * AR) * W * D);
                   kStruct = Math.min(450 * tyreMass / sh, 0.20 * kAir || Infinity); break;
  case 'radialHD': kAir = 0.85 * 2.75 * p * Math.sqrt(Math.max(0.6, 1.03 - 0.004 * AR) * W * D);
                   kStruct = Math.min(450 * tyreMass / sh, 0.15 * kAir || Infinity); break;
  case 'round':    kAir = 1.7 * p * Math.sqrt(W * D);  kStruct = 300 * tyreMass / sh; break;
  case 'bias':     kAir = 2.0 * p * Math.sqrt(W * D);  kStruct = 300 * tyreMass / sh; break;
  case 'ag':       kAir = 5.27 * p * W * (2 * ri);     kStruct = Math.max(60e3, (172 - 1.77 * 2 * ri / IN) * 1e3); break;
}
const etaS = 0.35, etaA = 0.05;
const eFromPhi = phi => Math.exp(-(Math.PI / 2) * (etaS * (1 - phi) + etaA * phi));

let radialStiffness, restitution, carcass = null, rollingResistance;
if (solid) {
  radialStiffness = 1.2e7 * W;  restitution = 0.58;  rollingResistance = crrBase;
} else if (airtight) {
  radialStiffness = kAir + kStruct;
  restitution = eFromPhi(kAir / radialStiffness) - (t.lugPenalty || 0);
  rollingResistance = crrBase;
} else if (hasRim) {                       // wooden wheel: beads held, no air
  radialStiffness = 1.5 * kStruct;  restitution = 0.5;  rollingResistance = 0.08;
} else {                                   // bare: ring model
  const Rm = (R + ri) / 2, G_RHO = 1.5e6 / 1150;
  let K2, zeta2 = 0.15;
  if (t.family === 'bike') {
    const EIb = t.bead === 'wire' ? 0.2 : t.casing === 'thick' ? 0.02 : 0.004;      // N m^2, both beads
    K2 = 9 * Math.PI * EIb / ri ** 3 + 0.6 * tyreMass / (Rm * Rm) * (t.casing === 'thin' ? 8 : 60);
    zeta2 = 0.2;
  } else {
    K2 = (t.construction === 'bias' ? 1.5 : 1) * 0.3375 * G_RHO * tyreMass / (Rm * Rm);
  }
  const sag = tyreMass * 9.81 / K2;
  carcass = { K2, M2: 0.625 * tyreMass, zeta2, kc: 1.25 * K2, zc: 0.6, foldAt: 0.45 * R,
              rollable: sag / R < 0.03 ? 'hoop' : sag / R < 0.20 ? 'floppy' : 'collapses' };
  radialStiffness = carcass.kc;            // series contact spring; static stiffness at the tread = 0.55*K2
  restitution = 0.58;                      // material value for sidewall-ring and prop contacts; tread bounce emerges from the mode
  rollingResistance = Math.min(0.08, 1.25 * tyreMass * 9.81 / (K2 * R) + 0.002);
}
// spec gains: carcass (null unless bare), kAir, kStruct, bumpStop: hasRim && !solid ? (family==='bike' ? 0.85 : 0.75) * sh : Infinity
```

### 12.2 Carcass mode in `TyreBody._substep` (bare tyres; no allocation)

```js
// state: this.cp, this.cq, this.cvp, this.cvq (m, m/s), this.chi (rad, body in-plane angle), this.cLoaded (bool)
// e = in-plane unit vector from centre toward the contact (already computed as ex,ey,ez); bx,bz = body in-plane axes
const C = this.spec.carcass;
if (C) {
  const phiC = Math.atan2(e.dot(bodyZ), e.dot(bodyX));          // contact direction in body coordinates
  const upright = clamp((elRaw - 0.15) / 0.35, 0, 1);            // mode only acts through the tread
  // --- tread contact: radius is reduced by cp along the contact direction
  //     pen_i = pen_rigid_i - upright * this.cp        (use inside the existing 3-point tread loop)
  //     F_i from kS = series(C.kc, ground) and cS = 2*C.zc*sqrt(kS*mu),  mu = m*M2/(m+M2);  penRate also gets + cvp
  // after the loop: Fr = sum_i F_i * (-ne)             // in-plane (radial) component of the tread normal force
  if (Fr > 0 && !this.cLoaded) {                                  // touchdown: re-express the mode in the contact frame
    const d = 2 * (phiC - this.chi), c = Math.cos(d), s = Math.sin(d);
    const p = this.cp, q = this.cq, vp = this.cvp, vq = this.cvq;
    this.cp = p * c + q * s;   this.cq = -p * s + q * c;
    this.cvp = vp * c + vq * s; this.cvq = -vp * s + vq * c;
  }
  this.cLoaded = Fr > 0;
  if (this.cLoaded) this.chi = phiC; else this.chi -= 0.4 * wu * H;   // wu = spin about the axle
  const x = Math.abs(this.cp) / C.foldAt;
  const Ks = C.K2 * (1 + (x > 0.6 ? 8 * (x - 0.6) ** 2 / Math.max(0.02, 1 - x) : 0));
  const C2 = 2 * C.zeta2 * Math.sqrt(C.K2 * C.M2);
  this.cvp += ((upright * Fr - Ks * this.cp - C2 * this.cvp) / C.M2) * H;      // semi-implicit Euler, same as the body
  this.cvq += ((-C.K2 * this.cq - C2 * this.cvq) / C.M2) * H;
  this.cp += this.cvp * H;  this.cq += this.cvq * H;
  // outputs (once per frame is enough)
  const A = Math.hypot(this.cp, this.cq), psi = this.chi + 0.5 * Math.atan2(this.cq, this.cp);
  this.oval = A / this.R;                                         // >= 0: squashed along ovalAxis, wider across it
  // this.ovalAxis = cos(psi)*bodyX + sin(psi)*bodyZ  (world)
  if (C.rollable !== 'hoop' && this.oval > 0.35) this._flop();    // bike tyres: collapse into the 'flopped' state
}
// energy(): add 0.5*M2*(cvp^2 + cvq^2) + 0.5*K2*(cp^2 + cq^2)
// stability: kc <= 0.15*mu/H^2 (true for every tyre in the catalogue at 1 kHz); f2 <= 40 Hz
```

Tyres with `rollable === 'collapses'` start in `'flopped'`: skip the rolling model, apply sliding friction, zero
restitution above 0.1, and let the renderer draw a limp figure-eight.

### 12.3 Contact outputs and ground handling

```js
// _groundParams(g)
const hard = !(g.sinkage > 0);
const kg = hard ? Infinity : Math.max(1e3, g.stiffness * this.contactScale);
this.kS = hard ? this.kt : (this.kt * kg) / (this.kt + kg);
const et = this.eT * (1 - 0.01 * Math.max(0, vImpact - 4));           // optional speed factor, floor 0.8*eT
const eg = g.restitutionRigid ?? 0.35;                                 // ground's own value (companion note)
const e = hard ? et : Math.sqrt((kg * et * et + this.kt * eg * eg) / (this.kt + kg));
this.cS = 2 * dampingRatio(e) * Math.sqrt(this.kS * this.m);

// per substep, main tread contact (largest F): split the geometric penetration
const dTyre = Math.min(F_spring / this.kt, this.spec.bumpStop);        // spring part of the normal force only
const c = this.contact;                                                // preallocated
c.active = F > 0; c.force = F;
c.deflection = dTyre + (this.spec.carcass ? this.cp : 0);              // bare: include the oval squash at the contact
c.sink = Math.max(0, pen - dTyre);                                     // everything else is the ground yielding
c.nx = nx; c.ny = ny; c.nz = nz;
c.px = contactX; c.py = groundHeight - c.sink * ny; c.pz = contactZ;   // point on the DEFORMED ground surface

// rim strike (mounted, non-solid)
if (dT > bumpStop) { F += 10 * this.kt * (dT - bumpStop) + 0.6 * Math.sqrt(10 * this.kt * this.m) * Math.max(0, penRate);
                     if (!this._rimHit) { this._rimHit = true; this._emit('rimStrike', { speed: penRate, force: F }); } }
else this._rimHit = false;
```

---

## 13. Method, scripts and limits

**Node experiments** (scratch only, under
`/tmp/claude-0/-home-user-keziahstory/0431afc1-d795-5d27-bf4d-df6a6832795b/scratchpad/research_tyre/`):
`dump.mjs` (spec dump for every tyre, rim and size), `drop.mjs` (drop tests 0.5 / 1 / 2 / 5 m, mounted and bare,
rock / sealed road / pasture), `rest.mjs` (resting penetration per ground), `coast.mjs` (effective rolling loss),
`slope.mjs` (mounted against bare on a 10 degree slope), `rec.mjs` (recommended parameter tables in this note),
`ring2dof.mjs`, `ring_roll.mjs`, `ring_final.mjs` (carcass-mode prototypes, including the body-fixed version that
goes unstable). All were run against the real `tyres.js`, `tyreBody.js` and `grounds.js` at commit `f01bae1`.

**Limits.**

- Page fetching was blocked in this session (every host failed DNS under the network policy), so no full text was
  opened. Sourced numbers are from search extracts and should be read as "as reported by the abstract or snippet".
  Rhyne's and Lines & Murphy's coefficients, Zegelaar's modal table, the SAE 900760 inertia correlations and the
  truck-tyre factbook values are from memory or partial extracts and are flagged **[R]**.
- No measurement was found for: CoR of a bare tyre, radial stiffness of a bare tyre, or the free n = 2 frequency
  of an unmounted, unpressurised tyre. Sections 3 and 4.2–4.3 are derived. They are internally consistent and
  consistent with the stiffness the code already uses, but the quickest validation is a phone on slow motion and a
  scrap tyre: drop it 1 m, count frames per wobble, measure the rebound.
- The barrier CoR of 0.9 ± 0.1 was measured at crash speeds with horizontal impacts; the MTB figure with a drop
  sled. Neither is a free wheel dropped on its own, where rim and spoke losses could cost a few hundredths.

## 14. Sources

Restitution, damping
- Sadauckas, Schoeneck, Nagurka, "Radial stiffness and damping of mountain bike tires subject to impact determined using the coefficient of restitution", Vehicle System Dynamics 63(10), 2025: https://doi.org/10.1080/00423114.2024.2398001
- "Effect of road friction and temperature on radial damping and stiffness of bicycle trailer tyres", Vehicle System Dynamics, 2026: https://www.tandfonline.com/doi/full/10.1080/00423114.2026.2754153
- "Impact Testing of Passenger Vehicle and Semi-Truck Pneumatic Tires and Rims", SAE 2023-01-0625: https://saemobilus.sae.org/content/2023-01-0625 (also https://www.researchgate.net/publication/369942406_Impact_Testing_of_Passenger_Vehicle_and_Semi-Truck_Pneumatic_Tires_and_Rims)
- Tyre drop-rig energy loss, Tire Science and Technology 35(2): https://tst.kglmeridian.com/view/journals/tist/35/2/article-p141.xml
- Gas-filled ball CoR against pressure: https://www.isjos.org/pdfs/ISJOS_v7_p2.pdf ; https://arxiv.org/pdf/2202.03034
- Forum estimate for a pneumatic wheel: https://www.physicsforums.com/threads/coefficient-of-restitution-for-pneumatic-wheels.462313/post-3078662
- Smiley & Horne, NASA TR R-64 (vertical hysteresis, drop tests): https://ntrs.nasa.gov/api/citations/19930084870/downloads/19930084870.pdf ; NASA TP 2810: https://ntrs.nasa.gov/api/citations/19880011773/downloads/19880011773.pdf

Stiffness
- Rhyne, "Development of a Vertical Stiffness Relationship for Belted Radial Tires", Tire Sci. Technol. 33(3), 2005: https://tst.kglmeridian.com/view/journals/tist/33/3/article-p136.xml ; https://www.researchgate.net/publication/245552402_Development_of_a_Vertical_Stiffness_Relationship_for_Belted_Radial_Tires
- Koutny, "Geometry and Mechanics of Pneumatic Tires" (reproduces Rhyne's regression in SI): http://wanderlodgegurus.com/database/Theory/TireGeometry.pdf
- Wong, "Theory of Ground Vehicles", tyre vertical stiffness tables (truck 764–1024 kN/m; tractor rolling against static): http://wanderlodgegurus.com/database/Theory/Theory%20of%20Pneumatic%20Tires%20part%205.pdf
- KTH, "Measuring vertical tyre stiffness of bicycle tyres": https://kth.diva-portal.org/smash/get/diva2:1818249/FULLTEXT02.pdf
- Silca, "Tire Stiffness (Wider is Stiffer/Harsher?)": https://silca.cc/blogs/silca/part-2-tire-stiffness-wider-is-stiffer-harsher
- Lines & Murphy, "The stiffness of agricultural tractor tyres", J. Terramechanics 28(1), 1991: https://www.sciencedirect.com/science/article/abs/pii/002248989190006R ; thesis: https://dspace.lib.cranfield.ac.uk/items/e80daae4-4f84-4ef4-89be-9f235d8be3ec
- Tractor tyre stiffness and damping by cleat test (review values 300–500 kN/m, 1.5–3.5 kN s/m): https://ijabe.org/index.php/ijabe/article/view/5799
- LSU dissertation, non-rolling ag tyre stiffness and damping: https://repository.lsu.edu/cgi/viewcontent.cgi?article=6854&context=gradschool_disstheses
- Stallmann, "Parameterization and Modelling of Large Off-Road Tyres for Ride Analyses": https://repository.up.ac.za/bitstream/2263/41811/1/Stallmann_Parameterization_2014.pdf
- Solid tyre deflection rate (patent US 7174936): https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/7174936
- Used 165/70R13 tyres in quasi-static compression, Chem. Eng. Trans. 46, 2015: https://www.aidic.it/cet/15/46/111.pdf

Ring models, modes, enveloping
- Zegelaar & Pacejka, "Dynamic Tyre Responses to Brake Torque Variations": https://www.semanticscholar.org/paper/Dynamic-Tyre-Responses-to-Brake-Torque-Variations-Zegelaar-Pacejka/9a8e5a5c363d40f30207edc12906d136686b7c45
- "Structure and Parameterization of MF-Swift": https://www.researchgate.net/publication/245551913_Structure_and_Parameterization_of_MF-Swift_a_Magic_Formula-based_Rigid_Ring_Tire_Model
- Besselink, Schmeitz, Pacejka, "An improved Magic Formula/Swift tyre model that can handle inflation pressure changes": https://pure.tue.nl/ws/files/3139488/677330157969510.pdf
- Schmeitz, MF-Tyre/MF-Swift (enveloping, tandem cam): https://pure.tue.nl/ws/files/1689943/589682523112328.pdf ; https://publications.tno.nl/publication/34606988/ORSVMS/schmeitz-2013-mftyre-presentatie.pdf
- "Experimental modal analysis of an automobile tire under static load": https://pure.tue.nl/ws/files/4362347/656612.pdf
- Light-truck tyre operating deflection shapes (free (2,0) mode 82.8 Hz): https://saemobilus.sae.org/downloads/articles/10-10-02-0010/Full%20Text%20PDF
- Flexible ring on elastic foundation for heavy radial tyres: https://www.mdpi.com/2076-3417/8/11/2064
- Elastic ring impact and rebound: https://www.sciencedirect.com/science/article/abs/pii/S0020740314001180 ; https://www.sciencedirect.com/science/article/abs/pii/S0734743X17306310 ; https://jvs.sjtu.edu.cn/EN/Y2018/V37/I11/12 ; two-degree-of-freedom CoR: https://www.sciencedirect.com/science/article/abs/pii/S0734743X15001955
- Gent & Walter (eds.), "The Pneumatic Tire", NHTSA DOT HS 810 561 (not reachable this session): https://www.nhtsa.gov/sites/nhtsa.gov/files/pneumatictire_hs-810-561.pdf

Mass, inertia, rims, rolling resistance, other
- Metz et al., "Moments of Inertia of Mounted and Unmounted Passenger Car and Motorcycle Tires", SAE 900760: https://saemobilus.sae.org/papers/moments-inertia-mounted-unmounted-passenger-car-motorcycle-tires-900760
- OTR rim and tyre weight charts: https://www.excelequip.com/pdf/OTR-Rim-and-Wheel-Weight-Chart.pdf ; https://www.excelequip.com/pdf/OTR-Tire-and-Rim-Weight-Chart.pdf
- 40.00R57 listings (mass, static loaded radius): https://otrtires.com/product/40-00r57-goodyear-rl-4b-e4-3sl/ ; https://otrtires.com/product/40-00r57-goodyear-rm-4b-e4-2sl/ ; https://otrtires.com/product/40-00r57-bridgestone-vzts-e1a/
- Bicycle wheel inertia discussion: https://www.physicsforums.com/threads/moment-of-inertia-of-bike-wheel.586625
- Rolling resistance: https://en.wikipedia.org/wiki/Rolling_resistance ; drum against road for bicycle tyres: https://www.cyclingweekly.com/news/are-bicycle-tyre-tests-lying-to-you-rethinking-rolling-resistance-and-drum-resting ; pressure sensitivity: https://www.researchgate.net/publication/341399275_Assessing_the_Impact_of_the_Change_in_the_Tire_Pressure_on_the_Rolling_Resistance_and_Fuel_Consumption
- Tyre composition: https://www.jatma.or.jp/english/tyre_industry/rawmaterials.html
- FMVSS 139 test procedure (bead unseat, strength): https://nhtsa.gov/sites/nhtsa.gov/files/tp-139-03.pdf
- Hoop rolling with bicycle tyres: https://en.wikipedia.org/wiki/Hoop_rolling
- Detached wheels ("up to 50 m", unverified secondary figure): https://www.ioshmagazine.com/putting-brakes-commercial-vehicle-wheel-loss
