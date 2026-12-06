# Tyre Roll: Awhitu

Pick a tyre, pick a rim (or none), pick a spot on a big Awhitu Peninsula hill, flick it, and watch it go:
from the hilltop through binocular-style zoom, a chase cam, or a drone. Score for distance, big air,
hang time, bounces, top speed, and what you hit on the way (fence wires twanged or snapped, posts,
sheep, cattle, letterboxes, the woolshed, the dam, the harbour).

Runs fully offline: plain ES modules + vendored Three.js r187, no build step. The only network use is the optional
two-player link.

## Play

- Android: install `TyreRoll.apk` from the **"Tyre Roll: Awhitu (latest build)"** pre-release on the Releases page.
- Browser: `cd tyreroll && npm start`, then open http://localhost:8090 (on a phone, use your computer's LAN IP).

Controls: you hold the tyre in front of you. Pick a grip (Bowl it, Lob, Frisbee, Tumble, Wobbler; heavy wheels can only
be shoved), fine-tune tilt and turn with the little pad, set loft and spin with the sliders, drag the sky sideways to
aim, then fling upward from the tyre: a faster fling is a harder throw. What you can do depends on the wheel: a 1 kg
bike wheel can be flung at about 13 m/s, a bare car tyre lobbed at about 7 m/s, a 250 kg tractor wheel only stood up
and shoved at 1.6 m/s. "Button" mode gives a power slider and a Send it! button instead.

While you line it up, a **band of yellow light on the ground** shows where this tyre, held this way, is likely to go, with
a marker standing over the place it should stop. It is found by rolling a copy of the tyre down the bare hill, so it
knows about the slope, the grip, the loft and the spin, and nothing about fences, junk, animals or ski jumps: what it
meets on the way is yours to find out. Turn the tyre and the band swings round with it. The camera stands high enough
behind you to see the band run down the hill.

Every throw starts on top of a **launch ramp**: a platform a few metres above the hill with a steep run down to the
ground. It swivels with your aim (and the camera with it), so it points where the tyre will first go, and it tips
forward a little, so even a 2.4 tonne dump-truck tyre that nobody could push gets going by itself. A lob or a frisbee
can clear the ramp and land on the hill beyond it; a shove rides it all the way down.

## The garage

Four tabs: **Tyre**, **Rim**, **Air**, **Weights**. Each tab shows what is picked under its name, nothing scrolls
sideways, and changing something leaves the page where it was.

- **Tyres**: bike, motorbike, car, drag slicks, van, truck, tractor (up to a 710/70R42), loader and dump-truck
  earthmover tyres, aircraft tyres (light plane to airliner main gear), plus a wheelbarrow, a quad and a solid forklift tyre.
  Each has the tread and wheel of the real thing: haul-truck and loader tyres have huge rock blocks with narrow
  cross grooves on a bolted multi-piece rim, aircraft tyres have plain grooves on a white two-piece wheel, the
  ribbed tractor front has three ribs, the quad a V of chunky lugs, the mower small turf blocks.
- **Rim**: none, or the rims that fit. A tyre with no rim holds no air: it is a floppy hoop of rubber.
- **Pressure**: a slider from a third of the usual pressure up to 1.6 times it. Pumped up, the tyre is stiffer:
  it bounces higher and rolls further. Let down, it squashes more, grips more and loses more at every landing, so it
  holds a line and is easier to put through a hoop.
- **Wheel weights**: lead on the rim, from a bit (5 % of the wheel's mass) to ridiculous (50 %). *Balanced* is a
  heavier flywheel that is harder to stop. *Lopsided* is one lump: the wheel gallops, worse the faster it goes.
  *Wobbly* is two lumps on opposite sides and opposite faces: it shimmies.

## The shop

A finished run pays **credits**: one for every 300 points (20 at most), two more for a personal best, and two more
for beating the other player. The garage's **Shop** tab spends them on looks for your tyre. They change only how it
looks, never how it rolls or scores.

There are 123 things to buy in eight groups: the rubber's colour, the sidewall (coloured letters, whitewalls,
skinwalls), the words moulded on the sidewall, rim paint, the colour of the fire when your tyre catches alight, its
smoke, a trail behind a fast tyre, and a burst of colour on a big landing. Tap one to try it on: the wheel in the
garage shows it. **Buy** keeps it and puts it on, and anything you own goes back on with one tap.

They are meant to be saved up for:

| Tier | Credits | About how many good throws |
| --- | --- | --- |
| Common | 200 | 10 to 20 |
| Uncommon | 500 | 25 to 50 |
| Rare | 1,000 | 50 to 100 |
| Epic | 2,000 | 100 to 200 |
| Legendary | 4,000 | 200 to 400 |

The boosts sold up to 1.16 are gone. Any you still held were paid back in credits, at what they cost, the first time
1.17 opened. In a two-player game the other phone sees your tyre's look, fire, smoke, trail and landing bursts. Both
players need the same version of the game.

## Two players

Tap **Two players** on the title screen. One player hosts: the screen shows an address (normally their public internet
address, like `203.0.113.7`). The other taps Join and types it in. It works over the internet from anywhere, with no
accounts and nothing to set up on either router.

How it connects, since a home router will not let a stranger's phone connect in:

1. Both phones connect *out* to a free public message service (MQTT brokers run by HiveMQ, EMQX and Mosquitto; it
   uses whichever answer) and meet in a room named after a hash of the address.
2. Through that room they swap what WebRTC needs and try to open a **direct, phone-to-phone** channel. Most home
   Wi-Fi allows this.
3. If a direct channel cannot be made (some mobile networks never allow it), the game keeps passing its messages
   through the message service instead. The status pill says "direct link" or "relayed".

Everything that goes through the message service is encrypted with a key made from the address. If the phone cannot
find its public address, the host is shown a six-digit game code instead, which works the same way.

On the same Wi-Fi (or a phone hotspot) the host's screen also shows a home-network address (`192.168…`); joining with
that connects the two phones directly with no internet at all (Android app only).

The host picks the launch spot, then both pick a tyre. The host's launch-spot screen has a **Take turns** switch:

- **On (the default): one at a time.** One player throws from the launch ramp while the other watches that tyre all
  the way down: the same camera choices and read-outs, with the ramp turning as the thrower aims. When it stops, the
  turn passes ("Your turn · 3219 to beat") and the first player watches in the same way. The hill is shared: the
  fences the first tyre broke are broken for the second. The host throws first in the first round, and the order
  swaps on every rematch.
- **Off: both together.** Each player sets up and flings; the tyre is held until both have thrown, then both are
  released side by side, each from their own launch ramp. The other tyre is drawn with a blue marker, the tyres do not
  collide, and your fences and sheep only react to your own tyre.

Either way each phone simulates its own tyre and sends it to the other about twelve times a second. When both tyres
have stopped, both scores are shown and the host chooses a rematch, new tyres or a new spot.

**Chat.** While a two-player game is on there is a round 💬 button on every screen. It opens a small box (quick
replies and a text field) and pressing it again puts the box away. A message that arrives while the box is closed
shows beside the button for a few seconds, and the button counts the unread ones. Chat travels the same way as the
rest of the game, so it is encrypted on the message service too.

It also works between two desktop browsers. `tools/dev-broker.mjs` is a small stand-in message service for testing
(open the game with `?brokers=ws://localhost:8091`), or for running your own relay.

## Hoops

Every launch spot has four big scoring hoops, with light beams so they can be found from the hilltop. They are not
solid: a tyre goes straight through and only the score changes (200 to 700 points; the Sky hoop needs a bounce).
They stand where tyres thrown from that spot's launch ramp really go: `tools/plan-targets.mjs` simulates about a
hundred throws per spot and puts each hoop at the busiest point of a distance ring.

## Things to hit

The hill is covered in things that each do something of their own when a tyre arrives (110 kinds, about 2,100 of them):

- **Somewhere new every roll**: about 260 loose things (explosive drums, gas bottles, boxes of fireworks, burning drums,
  oil drums, trampolines, pumpkins, watermelons, hay bales, gnomes, wheelie bins, road cones, scarecrows, couches, beach
  balls, mattresses) are dealt out again each time you set up a roll: nearly half of them fanned out down the hill you
  are throwing from, the rest down the other spots' hills and anywhere else that is dry and open, drums and pumpkins
  often in little groups. The set pieces stay where they are. Two players are sent the same deal.
- **Knocked flying**: gnomes, wheelie bins, camp chairs, chilly bins, road cones, skittles, beach balls, kayaks, surfboards,
  trolleys, toilets and couches all have real masses, so a bike wheel bounces off a fridge and a truck tyre sends it across
  the yard. Stacks (tyres, cans, pallets, shipping containers, wrecked cars) come down when the bottom goes.
- **Smashed**: glasshouse, TVs, pumpkins and watermelons, the long-drop, the lifeguard tower, garden sheds, the piano.
- **Squashed or bounced on**: tents, sandcastles, cow pats and manure heaps; trampolines, the bouncy castle and mattresses
  throw the tyre back into the air.
- **Blown up**: red fuel drums, gas bottles (which take off first), fireworks crates, the barbecue. A blast kicks the tyre,
  sets light to what is near it and sets off the next drum.
- **Fire**: fire pits, campfires, bonfires and burning drums set the tyre alight. A burning tyre trails flame, scores as
  it goes, and lights whatever it touches that can burn (hay, tents, gorse, dry trees, the wool bales), which then
  spreads on its own. Water, a paddling pool, the sheep dip or the dunk tank puts it out.
- **Trees and bushes**: about 750 trees of 13 kinds and 300 bushes. Every hit bends one away from the tyre and brings
  leaves down (apples and pine cones too, and now and then a possum); a mānuka or a cabbage tree goes down to a car
  tyre, a poplar to a truck tyre, a macrocarpa to nothing short of a haul-truck wheel.
- **Animals**: sheep, cattle, chickens, pigs, goats, alpacas, ducks, pūkeko, seagulls and farm dogs (which chase the
  tyre). A nudge bowls one over; a hard hit and it bursts.
- **Caves**: seven tomo (sinkholes) on the hillsides. Roll into one and the tyre comes out of a cave mouth further down
  the hill, with bats.
- Speed cameras on Awhitu Road, blowholes on the shell bank, rugby posts to put it between, a slip-and-slide, mud wallows.

And the set pieces:

- **Burning stock and burning grass**: a burning tyre leaves a line of grass fire behind it (scored per 40 m), and a
  sheep, goat, alpaca or possum it touches catches, runs off alight and lights what it passes: hay, gorse, other sheep.
  Stock that wanders into the burning grass catches too.
- **Hāngī pits** throw the tyre up in a cloud of steam; the **long-drop** fires it out through the roof; half the
  **portaloos** have somebody in them, who leaves in a hurry.
- **A wedding** below Harbour View (marquee, cake, tables, guests, a string quartet) and **a cricket match** below the
  trig: every stump scores, all three at one end is a HOWZAT bonus, and the umpires are fair game.
- **The shearing gang** at the woolshed: shearers at their stands, fleeces, wool bales, a press, shorn sheep.
- **Bulls** in the lower paddocks. One that sees the tyre charges it and tosses it back up the hill.
- **Magpies** swoop the tyre and take 75 points each time (four times a run at most).
- **On Awhitu Road**: a milk tanker that jack-knifes when hit, a petrol station (pumps, canopy, shop, and an
  underground tank that goes off a moment after the first pump, in the biggest explosion on the map), and three
  roadside Big Things (a fizzy-drink bottle, a carrot and a gumboot) that topple and flatten what they land on.
- **Wind turbines** across three lines: the tower is solid, and a blade that catches the tyre bats it away.
- **A top-dressing plane** flying a low loop over the faces. Hit it (off a ramp, mostly) and it comes down.
- **A hot-air balloon** tethered at the show: hit the envelope and it pops, hit the basket and it drifts off.
- **Electric fences**: some fence lines carry a hot wire (yellow tags mark them). It zaps the tyre and makes it jump.
- **Flying foxes** off the steep faces: roll onto the platform and the tyre is carried down the wire.
- **The damage bill**: the result card adds up what the run cost somebody, names the dearest thing you broke, and
  keeps your most expensive run.

Six launch spots are built around all this: **Hamiltons Gap** (down the western escarpment onto a busy beach),
**Camp Chaos** (the campground under the lighthouse), **A&P Show Day** (skittles, stalls, a bouncy castle and prize
pumpkins), **Homestead Run** (the farmhouse garden), **The Wreckers** (a scrapyard, with fuel drums) and **Possum Run**,
which is played at night: the tyre is handed to you already alight and is the only light on the hill, the grass burns
behind it, and the possums that are only out after dark stop and stare at it.

Fences follow the paddock boundaries as before, but no longer run straight down faces steeper than about 30°: a
fence stops at the top of a bluff with a strainer post and starts again at the bottom, and cross fences end on the
fence they meet. The big paddocks are cut up the way a grazed farm is, with one or two fences across the long way
(38 of them), and there are about 1,800 trees and bushes: shelter belts, runs of trees down the fence lines, stands in
the paddock corners, willows and flax along the stream, mānuka and cabbage trees on the rough coast outside the fences.

## Big Air

The last launch spot is nothing but a ski jump: a taller start tower on the steepest clear face of the eastern
escarpment, one giant jump straight down the line, and five hoops hung in the sky along the flight (one just past the
lip, one either side, and two further out that only the longer flights reach). Tyres leave the lip at 60 to 70 km/h and
fly for about three and a half seconds. Which hoops you can reach depends on the tyre, its pressure and the aim.

## Ramps

The launch-spot screen has a **Ramps** switch. Switched on, the spot you pick gets a giant ski jump a short way down
its line (dead ahead of the launch ramp) and up to eight kickers further down the hill; switched off, it is the plain hill
with only the launch ramp. In a two-player
game the host's switch applies to both players.

Ramps are part of the ground the tyre rolls on (curved deck, banked sides), not obstacles, so the tyre physics treats
them like any other slope. They stand where tyres really go: `tools/plan-ramps.mjs` puts the ski jump on the busiest
clear line near the top, then re-simulates the throws with each ramp built before placing the next, and keeps each
lip low enough that tyres arriving at the usual speed make it over. Flying off the ski jump scores 250, a kicker 100.

## What's in it

| Part | Where | Notes |
|---|---|---|
| Tyres and rims | `js/data/tyres.js` | 16 tyre types (kids' bike → 40.00R57 haul truck, solid forklift), 2–4 real sizes each, 9 rims. Real masses, pressures, size parsing; stiffness split into air and structure per construction. |
| Tyre physics | `js/physics/` | Full 3D rigid body at 1 kHz. Contact follows the terrain's height gradient (energy-consistent over kinks, steps and bumps), Hunt–Crossley damping, bounce from the air share of the tyre's stiffness, rim strikes, stick–slip friction, Bekker pressure–sinkage in soft ground, vegetation drag by tyre width, a ringing carcass mode on bare tyres, air drag by real broadside area, buoyancy. Constants live in `tuning.js`. |
| Turf | `js/physics/tuning.js` (`MAT`, `VEG`), `terrain.js` (`BUMP_FELT`) | Pasture is not bare ground. The tyre rides in a springy, lossy mat of grass (which keeps it in touch with the ground over small bumps and soaks up their kicks), feels only the part of each small bump that survives being run over, and pays for the grass it flattens. Without this a wheel skips down the hill touching the ground a tenth of the time, and can neither steer nor slow. `tests/feel.test.mjs` guards it. |
| Throwing | `js/physics/throw.js` | What one adult can do with a wheel of that mass and size: speed, loft, release height, spin and tilt limits, all continuous in mass. |
| Research | `docs/research/` | `dynamics.md` (rolling, impact, friction, soft ground, aerodynamics, throwing, with a gap analysis of the code) and `tyre-mechanics.md` (stiffness, damping, drop-test restitution, bare-tyre carcass, ring modes). |
| Terrain | `js/world/terrain*.js`, `grounds.js` | 2 km² hill on a 2 m grid plus procedural micro-relief (tussocks, rabbit holes, hoof pocks, terracettes on steep faces, washboard gravel). An exact-detail patch (0.5 m cells near the tyre) keeps the drawn ground on the physics ground. One ground shader draws pasture, long grass, mud, gravel ruts, chip-seal, black sand, papa rock, shell bank and water. 14 launch sites. |
| Grass and tracks | `js/render/grass.js`, `tracks.js` | Instanced vegetation and clutter around the tyre, styled per ground type, swaying in the wind and flattened where the tyre has been; a ribbon of tyre tracks, ruts and skid marks. |
| Wheel | `js/render/wheelMesh.js`, `wheel/` | Tread patterns, sidewall lettering, nine rim styles, hollow bare tyres. A vertex shader flattens the tyre against the ground with sidewall bulge and ovalises bare tyres. |
| Props | `js/world/props*` | NZ post-and-batten No. 8 wire fences (tensioned-string wires that bulge, twang, snap; posts that lean or snap), gates, cattle stop, bales, troughs, woolshed, ute, quad, letterboxes, power poles, trig, lighthouse. |
| Things to hit | `js/world/props/stuff.js`, `stuffData.js`, `layout.js`, `layout2.js` | 110 kinds of object described as data (shape, mass, what happens: knock, smash, squash, bounce, bend, spin, topple, jack-knife, explode, burn, or a zone the tyre rolls through) and where they all stand. Drawn in 384 m blocks that are switched off out of sight. |
| Trees, animals, fire | `js/world/props/flora.js`, `animals.js`, `fire.js`, `debris.js` | Seventeen kinds of tree and bush, each its own shape (whorled pines, pōhutukawa in flower on spreading limbs, forked cabbage trees, weeping willows...), shaded dark underneath and light on top, drawn in four blocks of the map; they sway, shed, bend, burn and fall. Fifteen kinds of animal (and people); fire that spreads between anything flammable, stock included; flying bits. |
| Loose stuff, shade | `js/world/props/roam.js`, `shade.js` | The pool of things that is dealt out again for every roll from a seed (`props.shuffle(seed, siteId)`), and the soft patch of shade under every tree and bush. |
| Moving set pieces | `js/world/props/extras.js` | Wind turbines, the top-dressing plane, the hot-air balloon and the flying-fox wires. |
| Mayhem | `js/game/mayhem.js` | The game's side of it: the burning tyre and the grass fire behind it, explosions and bounces acting on the tyre, caves, the flying-fox ride, the night stage's light, blood and scorch marks on the ground, smoke, the sounds. |
| UI, scoring, audio | `js/ui/`, `js/game/`, `js/audio/` | Garage with live 3D preview, site picker, throw controls, HUD, result card with carry distance, landing style and best scores. All sounds synthesised with WebAudio (no files). |
| Glue | `js/main.js`, `js/render/` | Game loop, sky, particles, cameras, the shadow box that follows the tyre, the detail levels. |
| Two players | `js/net/`, `js/ui/lobby.js`, `tyreroll-android/…/NetBridge.kt` | The internet link (`internet.js`: room hand-shake over MQTT, encryption, WebRTC direct channel with relay fall-back; `mqtt.js`: a minimal client), the same-Wi-Fi TCP link, the session hand-shakes, and the lobby screens. |
| Aim path | `js/game/predict.js` | The band on the ground while aiming: a copy of the tyre rolled down the bare hill, a few milliseconds of it per frame. |
| Hoops | `js/game/targets.js`, `targetData.js` | Non-solid scoring hoops per launch spot. |
| Ramps | `js/world/ramps.js`, `rampData.js` | The ski jump and kickers: surface maths (added to the terrain's height and normal), their 3D model, and where they stand for each spot. |

Budget on a phone: about 400-490k triangles (the shadow pass included) and 150-200 draw calls in view. The whole map holds ~380k triangles of props; the junk is drawn in 384 m blocks and culled by distance, small things sooner than big ones, and the trees in four blocks. One 2048 px shadow map covers the 46 m round the tyre, and everything in it throws a shadow; past that, trees stand on painted shade. If the frame rate stays under about 25 a second the game drops to tyre-only shadows, then to a coarser picture, by itself, and remembers (`?gfx=0..2` pins a level). `?lowres` lowers resolution, far-terrain detail and grass density as well.

## Tuning and checking

- `tools/validate.mjs --throws`: simulated throws and rolls compared with closed-form physics (projectile flight, angular
  momentum, rolling acceleration, spin-to-speed on landing, lean-turn rate, critical upright speed, sliding distance,
  carry of lobs on the real hill).
- `tools/simulate.mjs [tyreIds]`: runs every tyre from every launch site headlessly and prints distance, top speed, air and hits.
- `tools/clipcheck.mjs`: how far the rigid tyre shape dips below the ground, split into tyre squash, ground sink and unexplained.
- `tools/wheel-viewer.html?tyre=dumpTruck&size=2`: one wheel up close, three-quarter and tread-on (serve the folder with `npm start`).
- Physics constants: `js/physics/tuning.js`. Fence strength: `WIRE.LS` in `js/world/props/fences.js`.

## Tests

`npm test`: physics, terrain, props, things to hit (junk, fire, trees, animals, caves, the set pieces, the night stage, the damage bill), the aim path and the per-roll deal of loose stuff, scoring, wheel, vegetation, hoops, ramps, the shop and its looks, taking turns, chat and the two-player link and session.

![Garage](docs/screenshots/game-garage.png)
![Throw](docs/screenshots/game-throw.png)
![Close-up](docs/screenshots/game-bare-tyre-closeup.png)
![Two players](docs/screenshots/game-2p-aim.png)
![Ski jump](docs/screenshots/game-ski-jump.png)
![Kicker](docs/screenshots/game-kicker.png)
