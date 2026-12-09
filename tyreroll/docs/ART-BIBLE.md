# Tyre Roll: the look (art bible)

One palette and one light story for the whole game (CLAUDE.md rule 22). Every change to light, colour, a model or an
effect is checked against this page. If this page is wrong, change the page first, then the game.

## The light story

**The sun is behind and to one side of the player.** Every spot throws roughly toward −Z, so the usual view looks
downhill toward −Z. The sun sits behind that view and off to one side, 25° to 38° above the horizon. Then:

- slopes facing the sun are lit and slopes facing away are in shade, so the shape of the hill reads from the spot;
- shadows fall sideways and away, where the camera can see them, instead of toward the camera;
- the tyre and the things it hits are lit on the side the camera sees.

**Warm sun, cool sky.** The sun is a warm white to gold. Shade is lit by the sky (`render/light.js` `skyProbe`): blue
from above, lighter toward the sun, the ground's own colour from below. The sky light is about a third of the sun's
strength, so a shaded side is clearly darker than a lit one but never black.

**Haze gives distance.** Far land fades into the horizon colour. The air is thickest in the valleys and at the sea.

**The grade** (`render/light.js` `GRADE`, applied after tone mapping in every lit material):

- greens pulled toward olive, with a little less saturation overall: no neon grass;
- shadows a touch cool, highlights a touch warm (the same story as the light);
- greys stay grey.

Tone mapping is `NeutralToneMapping`: it keeps colours as they were chosen and only rolls off the brightest.

## Each area

| Area | Time and air | Sun (toward it: x, y, z) | Sun colour, strength | Sky light (hemiSky, ground, strength) |
|---|---|---|---|---|
| Awhitu | late afternoon, sea air; the sun over the Tasman | from the west, behind: (−0.78, 0.52, 0.34), 31° | gold white `#ffe4bc`, 3.0 | `#c9ddf5`, `#5e6a3a`, 0.8 |
| Kumano | a humid morning, soft haze in the valley | from the east, behind: (0.72, 0.42, 0.55), 25° | warm `#ffdcae`, 2.7 | `#d2e0ee`, `#6a5a3a`, 0.85 |
| Ghandruk | thin, clear mountain air, strong sun, deep blue sky | from the west, behind: (−0.6, 0.62, 0.5), 38° | white `#fff2de`, 3.1 | `#c2d6f2`, `#5e5a40`, 0.75 |
| Kenepuru | clean coastal light, the sun in the north | from the east, behind: (0.65, 0.55, 0.52), 34° | `#fff0d6`, 2.9 | `#c8dcf0`, `#6a6236`, 0.8 |
| Night (Possum Run) | moonlight | the sun's place is the moon's | blue `#8ea6d8`, 0.2 | `#25304a`, `#07090c`, 0.3 |

## The palette

The ground colours are slots (`world/terrain/surface.js` `PALETTE`), and each area may change them in `look.palette`
(`world/areas.js`). Rules for any new colour:

- **Greens** are olive to yellow-green, never pure green: hue 75° to 110°, saturation at most about 55%.
- **Man-made things** (sheds, cars, signs, buckets) carry the strong colours, so they stand out from the land and read
  as things to hit. Keep them to the game's set: barn red `#a8322a`, tractor orange `#e07a1a`, ute white `#e8e6e0`,
  road-sign yellow `#f2c21a`, water-tank green `#3e5e3a`, corrugated iron `#8a949c`.
- **Rock and sand** are the area's own: black sand at Awhitu, grey granite in Japan, grey-brown schist in Nepal.
- Nothing is pure black or pure white: the darkest paint is about `#1c1c1c`, the whitest about `#f0eee8`.

## Shadows

Every shadow is a real one, of the thing's own shape; no dark blobs under things, except the tyre's soft contact patch.

- **Baked, over the whole map** (`js/render/bakedShadow.js`): when a hill is built, the phone works out the hills' own
  shadows (traced toward the sun over the height grid, soft at the edge in proportion to distance) and the shadows of
  everything that stands still (trees, buildings, fences, walls, rocks, troughs, ramps) on the ground, in 64 tiles of
  256 m, at half a metre per texel. The ground, the grass and the tyre tracks take both; trees, buildings and the rest
  of the props take the hills' shadows (a shed in the shade of a hill is in the shade).
- **Live, near the tyre**: the tyre and everything that moves keep a real-time shadow. At the top graphics level the
  live box (46 m) also draws the standing things, crisp, and replaces the baked ones inside it, so something smashed
  loses its shadow at once.
- **Baked again** where something broke: after the run (or now and then during it, at the lower levels), and when the
  hill is reset or the ramps move.
- **Contact patches under what moves**: animals and road traffic get a soft dark patch on the ground
  (`js/render/contactShade.js`), bigger and fainter as they leave the ground, wherever the live box is not drawing
  their real shadow.
- `?bake=0` shows the old shadows (live box and blobs) on the same build.

## Haze

Height fog (`js/render/fog.js`) instead of a flat fog wall: the haze is thicker low down and thinner high up, and takes
the sun's colour when looking toward it. Valleys hold haze, ridges stand out against it in layers, and the far hills
read as far. A level look at the middle of the hill's heights fogs as the old fog did; everything is fully fogged a
little past each area's fog distance, before the painted skyline. Night keeps its short plain fog. `?fog=0` shows the
old fog.

## Effects

- Fire and explosions are the brightest, warmest things on screen: white-yellow core, orange, dark red, then grey
  smoke. They light what is near them (flash lights, section 10 of `research/graphics-fidelity.md`).
- No more than three flashes a second; every flash and shake follows the player's settings.
- Particles (`js/render/particles.js`) are camera-facing quads in one draw per pool, each with a style (`FX`): a picture
  from a small atlas drawn at start (soft dot, billow, spark, chip), how it grows, fades and spins, whether it glows
  (adds light) or covers (smoke, dust), and whether it stretches along its path (sparks, spray). Fire runs white-hot,
  its own colour, deep red, then soot. Covering kinds are dimmed at night; glowing ones are not.
- An explosion goes in stages (`Mayhem.blast`): a core flash, a fireball rolling up, sparks and chips, a ring of dust
  along the ground, a dark smoke column with embers, and a few fires left burning for some seconds. A wrecked car burns
  where it lands.
- Explosions, fireworks and those fires light the ground and buildings around them through four shared light
  slots (`js/render/flashLights.js`), not PointLights, so nothing recompiles mid-run. With screen flashes off they are
  none (the flash's white core goes too), and like screen flashes they come no more than three a second. A fire
  left burning is one steady glow that follows it and swells and sinks slowly, never a light that is struck again
  every few frames (that would strobe). `?flash=0` leaves them out.

## Models up close

- Buildings are built, not boxed: corrugated iron is ridged (every strip a fold that catches the sun), roofs have an
  underside, a ridge cap, gutters and downpipes; weatherboard walls are lapped boards with corner boards; windows have
  frames, bars and sills, and the glass is dark by day and glints. Each area keeps its own way of building: NZ farm
  iron and weatherboard (red roofs on houses, grey on sheds), Japanese tile, copper, shoji and engawa, Nepali coursed
  stone with blue window frames and slate, Sounds baches with skillion roofs and decks.
- At night about half the windows are lit, warm (the same orange as the lamps), chosen by where the window is, so the
  same windows light every night. A fallen building's windows go dark.
- Cars near the eye have a close model (bonnet, glass you can see the driver through, lamps, wheels with rims); the
  paint and glass reflect the sky and nothing else, so a close car is the same colour as a middle one. A wrecked car
  is dented where it was hit.
- Debris has the shape of what broke: glass gives shards, wood planks, iron sheets, the rest chunks.
- Marks on the ground (scorch, blood, paint) lie on the hill and have ragged edges.

## Checking a change

Take the same views before and after (`node tools/capture.cjs looks --out .capture/before` and `--out
.capture/after`), and look at the pairs side by side. `?light=0` shows the old lighting (hemisphere light, no grade)
on the same build.
