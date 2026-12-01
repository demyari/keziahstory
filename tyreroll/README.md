# Tyre Roll: Awhitu

Pick a tyre, pick a rim (or none), pick a spot on a big Awhitu Peninsula hill, flick it, and watch it go:
from the hilltop through binocular-style zoom, a chase cam, or a drone. Score for distance, big air,
hang time, bounces, top speed, and what you hit on the way (fence wires twanged or snapped, posts,
sheep, cattle, letterboxes, the woolshed, the dam, the harbour).

Runs fully offline: plain ES modules + vendored Three.js r170, no build step.

## Play

- Android: install `TyreRoll.apk` from the **"Tyre Roll: Awhitu (latest build)"** pre-release on the Releases page.
- Browser: `cd tyreroll && npm start`, then open http://localhost:8090 (on a phone, use your computer's LAN IP).

Controls: drag sideways to aim, swipe **up** on the tyre to send it (faster swipe = more power, curved swipe = lean,
which makes it curve). "Slider mode" gives a power slider and a button instead.

## What's in it

| Part | Where | Notes |
|---|---|---|
| Tyres and rims | `js/data/tyres.js` | 16 tyre types (kids' bike → 40.00R57 haul truck, solid forklift), 2–4 real sizes each, 9 rims. Real masses, pressures, size parsing (ISO metric, ETRTO, flotation, inch). |
| Tyre physics | `js/physics/` | Full 3D rigid body at 1 kHz: axisymmetric inertia (so gyroscopic precession, wobble and Euler's-disk settling emerge), tyre carcass spring in series with ground compliance, regularised Coulomb friction, rolling resistance by tyre and ground, sinkage, air drag, buoyancy (unmounted tyres float, then slowly lose their trapped air). ~1 µs per substep. |
| Terrain | `js/world/terrain*.js`, `grounds.js` | 2 km² hill on a 2 m grid: summit ~193 m, benches, sheep-track terracing, a gorse gully, farm dam, gravel switchbacks, Awhitu Road, mudflats, mangroves, black-sand Tasman coast. 10 ground types with real rubber friction values. 8 launch sites. |
| Props | `js/world/props*` | NZ post-and-batten No. 8 wire fences (tensioned-string wires that bulge, twang, snap; posts that lean or snap), gates, cattle stop, macrocarpa/pine/pōhutukawa/cabbage trees, gorse, 120 sheep, 25 cattle, bales, troughs, woolshed, ute, quad, letterboxes, power poles, trig, lighthouse. |
| UI, scoring, audio | `js/ui/`, `js/game/`, `js/audio/` | Garage with live 3D preview, site picker, flick input, HUD, result card with best scores. All sounds synthesised with WebAudio (no files). |
| Glue | `js/main.js`, `js/render/` | Game loop, wheel mesh builder, sky, particles, cameras. |

Budget on a phone: ~216k triangles, ~50 draw calls, one small shadow map.

## Tuning

- `tools/simulate.mjs [tyreIds]`: runs every tyre from every launch site headlessly and prints distance, top speed, air and hits.
- Fence strength: `WIRE.LS` in `js/world/props/fences.js` (physically ~30 m; set to 8 so fast car tyres can burst through).
- Launch strength: `applyLaunch` in `js/physics/tyreBody.js`.

## Tests

`npm test` — physics (rolling acceleration vs theory, bounce heights, lean-and-curve, stability, buoyancy, collisions, speed),
terrain, props and scoring. 53 tests.

![Garage](docs/screenshots/game-garage.png)
![Aim](docs/screenshots/game-aim-landscape.png)
