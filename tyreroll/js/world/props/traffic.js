// Traffic: the things that drive and sail about by themselves. Cars up and down Awhitu Road, the farmer on the quad
// and the farm ute on the woolshed track, boats out on the Tasman and the harbour.
//
//   traffic = new TrafficSystem(props); traffic.build()      (after the roads are known; adds its colliders last)
//   traffic.setSeed(seed)        where along their routes they are when a roll starts (both phones get the same seed)
//   traffic.update(dt, tyre)     traffic.reset()
//   traffic.t                    the traffic clock (s since the hill was last reset): where everything is follows from it
//   traffic.setClock(t)          two-player, watching: the thrower's clock; this phone's eases toward it
//   traffic.force(c, 'wreck', nx, nz) -> true | false | null   two-player, watching: the other phone says it blew up
//
// A gentle bump: the driver leans on the horn and the vehicle shoves the tyre out of its way ('traffic' honk, with the
// kick for the tyre). A hard hit (TRAFFIC_HARD m/s or more, counted as in trafficContact): it blows up (a 'stuff' boom, with fire),
// tumbles, and the driver is thrown high into the air ('traffic' wreck and fly), lands, and gets up again. Watching the other player
// (props.puppet), this phone never decides by itself that something blew up: it is told (force()).
//
// Every vehicle's place is a function of the traffic clock and the roll's seed, so two phones agree without sending
// positions; only the clock rides along with the thrower's updates.
import { EDGE_WALL } from './edgeWall.js';
import { nearCarGeo, nearUteGeo, farGeo, carMaterials, crumple, modelUte, NEAR_M, FAR_M } from './carModels.js';
import { THREE, GeoBuilder, materials, mat, clamp, Rng, featurePoints } from './util.js';

/** How hard a hit (m/s, see trafficContact) blows a vehicle up instead of getting a honk. */
export const TRAFFIC_HARD = 7;
const DOWN_S = 1.8, GETUP_S = 0.6, LIE_LIFT = 0.15;   // a thrown driver: seconds on the ground, seconds getting up, and how high the figure's side is lying
const HONK_COOL = 1.6;
const MOVING_IN = 2;         // m/s: a tyre going into a vehicle at least this fast did the hitting (and scores the honk)
const TURN = 3;              // s: turning round at the end of a road or a stretch of farm track
const SNAP = 1;              // s: a watcher's traffic clock further out than this jumps to the thrower's (16 m at car speed)
const EDGE = EDGE_WALL.gate - 0.25;   // m: past this a vehicle has gone into a gateway in the edge wall, out of sight (edgeWall.js)
const SOFT = { mu: 0.5, restitution: 0.25, stiffness: 6.0e4, damping: 3.0e3 };
const G = 9.81;
const RIDE = 0.03;           // m: wheels sit this far above the ground's own height (the drawn hill is a coarser cut of it)
const BUMPER = 0.22;         // m: how far a bumper's underside stands above the wheels' feet (none dips into the road)
const _off = new THREE.Vector3();
// where the driver sits (forward, up, right of the vehicle's origin): head under the roof, on the right (NZ)
const CAR_SEAT = [0.0, -0.05, 0.4], UTE_SEAT = [0.75, 0.32, 0.42];
const TAU = Math.PI * 2;

// size of the solid box (half extents), how fast it goes, what it is called and what blowing it up scores
export const VEHICLE = {
  car: { hx: 2.1, hy: 0.75, hz: 0.9, y: 0.75, speed: 16, name: 'Car', boom: 8,
    award: { key: 'carBoom', pts: 900, hit: 'BLEW UP A CAR!!', line: 'Cars blown up', group: 'farm', destructive: true, cost: 28000 } },
  ute: { hx: 2.6, hy: 0.85, hz: 0.95, y: 0.85, speed: 11, name: 'Farm ute', boom: 9,
    award: { key: 'farmUteBoom', pts: 1000, hit: 'BLEW UP THE FARM UTE!!', line: 'Farm utes blown up', group: 'farm', destructive: true, cost: 45000 } },
  quad: { hx: 1.05, hy: 0.6, hz: 0.6, y: 0.6, speed: 8.5, name: 'Quad bike', boom: 7,
    award: { key: 'quadBoom', pts: 800, hit: 'QUAD BIKE KABOOM!', line: 'Quad bikes blown up', group: 'farm', destructive: true, cost: 14000 } },
  tinny: { hx: 2.1, hy: 0.5, hz: 0.85, y: 0.2, speed: 6, name: 'Tinny', boom: 7, boat: true,
    award: { key: 'tinnyBoom', pts: 1100, hit: 'Sank the tinny!!', line: 'Boats sunk', group: 'farm', destructive: true, cost: 9000 } },
  launch: { hx: 4.2, hy: 1.1, hz: 1.5, y: 0.6, speed: 5, name: 'Fishing boat', boom: 10, boat: true,
    award: { key: 'launchBoom', pts: 1400, hit: 'SANK THE FISHING BOAT!!', line: 'Boats sunk', group: 'farm', destructive: true, cost: 120000 } },
  yacht: { hx: 4.4, hy: 1.0, hz: 1.4, y: 0.5, speed: 3.6, name: 'Yacht', boom: 9, boat: true,
    award: { key: 'yachtBoom', pts: 1500, hit: 'SANK A YACHT!!', line: 'Boats sunk', group: 'farm', destructive: true, cost: 250000 } },
  // (1.28, Fuji: three cars of shinkansen on the embankment. Unstoppable: a tyre that meets it is flung, the train runs on)
  train: { hx: 37.5, hy: 1.9, hz: 1.7, y: 1.8, speed: 36, name: 'Bullet train', boom: 0, rail: true, unstoppable: true,
    award: { key: 'trainHit', pts: 1500, hit: 'HIT BY THE BULLET TRAIN!!', line: 'Bullet train hits', group: 'farm' } },
};
const DRIVER_FLY = { key: 'driverFly', pts: 500, hit: 'The driver went flying! They are fine', line: 'Drivers sent flying', group: 'farm' };
const HONK = { key: 'honked', pts: 60, hit: 'Honked at and shoved', line: 'Honked at', group: 'farm' };
const CAR_PAINT = [0xc8281e, 0x2a5ab8, 0xf2f2ee, 0x2a2a2e, 0x9aa0a6, 0x2e7a3a, 0xf2c21a];

// ------------------------------------------------------------------------------------------------ the models (face +X)
const DARK = 0x1c1c1e, GLASS = 0x26323c, CHROME = 0xb8bcc0, HEAD = 0xf4f0d8, TAIL = 0xb81818, PLATE = 0xf2f2ea;
/** A side profile [[x, y], ...] (in the XY plane, anticlockwise) extruded `w` across, centred on z. */
function prism(g, profile, w, color, z = 0) {
  const sh = new THREE.Shape(profile.map(([x, y]) => new THREE.Vector2(x, y)));
  // (Clean-Slate M3: bevelled edges, so a car or ute reads as pressed metal, not a box)
  const bv = Math.min(0.06, w * 0.04);
  const e = new THREE.ExtrudeGeometry(sh, { depth: w - 2 * bv, bevelEnabled: true, bevelThickness: bv, bevelSize: bv * 0.8, bevelSegments: 2, curveSegments: 1 });
  g.add(e, mat(0, 0, z - w / 2 + bv), color);
  e.dispose();
}
/** A thin pane lying along the line (x0, y0) -> (x1, y1) of a profile, standing `off` proud of it on the outside. */
function pane(g, x0, y0, x1, y1, w, color, off = 0.012) {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = dy / l, ny = -dx / l;     // (outward for an anticlockwise profile)
  g.add(new THREE.BoxGeometry(l * 0.9, 0.02, w), mat((x0 + x1) / 2 + nx * off, (y0 + y1) / 2 + ny * off, 0, 0, 0, Math.atan2(dy, dx)), color);
}
/** A wheel: tyre, hubcap and the hub. */
function wheel(g, x, z, r, w) {
  g.add(new THREE.CylinderGeometry(r, r, w, 14), mat(x, r, z, Math.PI / 2, 0, 0), DARK);
  const side = z > 0 ? 1 : -1;
  g.add(new THREE.CylinderGeometry(r * 0.6, r * 0.6, 0.02, 10), mat(x, r, z + side * (w / 2 + 0.005), Math.PI / 2, 0, 0), CHROME);
  g.add(new THREE.CylinderGeometry(r * 0.18, r * 0.18, 0.03, 6), mat(x, r, z + side * (w / 2 + 0.02), Math.PI / 2, 0, 0), 0x6a6e72);
}
/** Front and back of a road vehicle: lamps, number plates, bumpers. f/b: x of the front and back faces. */
function ends(g, f, b, y, hw, lampY = y + 0.1) {
  for (const z of [hw - 0.22, -(hw - 0.22)]) {
    g.add(new THREE.BoxGeometry(0.06, 0.14, 0.32), mat(f + 0.02, lampY, z), HEAD);
    g.add(new THREE.BoxGeometry(0.06, 0.16, 0.28), mat(b - 0.02, lampY + 0.04, z), TAIL);
  }
  g.add(new THREE.BoxGeometry(0.12, 0.18, hw * 2 + 0.04), mat(f + 0.03, y - 0.14, 0), DARK);          // bumpers
  g.add(new THREE.BoxGeometry(0.12, 0.18, hw * 2 + 0.04), mat(b - 0.03, y - 0.14, 0), DARK);
  g.add(new THREE.BoxGeometry(0.03, 0.12, 0.42), mat(f + 0.1, y - 0.12, 0), PLATE);                  // plates
  g.add(new THREE.BoxGeometry(0.03, 0.12, 0.42), mat(b - 0.1, y - 0.02, 0), PLATE);
  g.add(new THREE.BoxGeometry(0.04, 0.16, 0.7), mat(f + 0.01, y + 0.06, 0), 0x2a2a2e);               // grille
}
function carGeo(paint) {
  const g = new GeoBuilder();
  // a hatchback seen side on: bumper to bumper, bonnet, windscreen, roof, back window, tailgate
  const body = [[-2.08, 0.3], [2.08, 0.3], [2.1, 0.72], [1.95, 0.86], [1.15, 0.94], [0.5, 1.44], [-0.95, 1.47], [-1.85, 1.08], [-2.1, 0.92]];
  prism(g, body, 1.72, paint);
  // side glass, set in from the outline so it shows only on the sides; then the windscreen and back window
  prism(g, [[-1.68, 1.02], [1.0, 1.0], [0.52, 1.37], [-0.92, 1.4]], 1.76, GLASS);
  g.add(new THREE.BoxGeometry(0.08, 0.42, 1.78), mat(-0.22, 1.2, 0), paint);                         // the pillar between the doors
  pane(g, 1.15, 0.94, 0.5, 1.44, 1.5, GLASS);
  pane(g, -0.95, 1.47, -1.85, 1.08, 1.44, GLASS);
  ends(g, 2.08, -2.08, 0.62, 0.86);
  g.add(new THREE.BoxGeometry(3.1, 0.12, 1.8), mat(0, 0.36, 0), DARK);                                // sills
  for (const z of [0.93, -0.93]) g.add(new THREE.BoxGeometry(0.16, 0.1, 0.12), mat(0.95, 1.08, z), paint);   // mirrors
  for (const z of [0.86, -0.86]) g.add(new THREE.BoxGeometry(0.22, 0.03, 0.03), mat(-0.6, 0.98, z * 1.02), CHROME);   // door handles
  for (const x of [1.32, -1.32]) for (const z of [0.78, -0.78]) wheel(g, x, z, 0.34, 0.24);
  return g.build();
}
function uteGeo(paint) {
  const m = modelUte(paint, false);          // (the glTF ute when it has loaded: carModels.js)
  if (m) return m;
  const g = new GeoBuilder();
  // the cab (facing +X), the tray behind it
  prism(g, [[-0.1, 0.42], [2.5, 0.42], [2.52, 0.95], [2.35, 1.08], [1.75, 1.14], [1.25, 1.86], [0.05, 1.88], [-0.1, 1.8]], 1.86, paint);
  prism(g, [[0.02, 1.2], [1.68, 1.2], [1.22, 1.8], [0.1, 1.82]], 1.9, GLASS);
  pane(g, 1.75, 1.14, 1.25, 1.86, 1.66, GLASS);
  g.add(new THREE.BoxGeometry(0.03, 0.46, 1.5), mat(-0.115, 1.5, 0), GLASS);                         // back window
  // the tray: deck, sides and the headboard
  g.add(new THREE.BoxGeometry(2.5, 0.16, 1.9), mat(-1.4, 0.98, 0), 0x6a6a6e);
  for (const z of [0.92, -0.92]) g.add(new THREE.BoxGeometry(2.5, 0.42, 0.06), mat(-1.4, 1.27, z), 0x8a8a8e);
  g.add(new THREE.BoxGeometry(0.06, 0.42, 1.9), mat(-2.62, 1.27, 0), 0x8a8a8e);
  g.add(new THREE.BoxGeometry(0.08, 0.9, 1.9), mat(-0.18, 1.5, 0), 0x2a2a2e);                        // headboard
  g.add(new THREE.BoxGeometry(2.6, 0.36, 1.7), mat(-1.4, 0.72, 0), 0x2a2a2e);                        // chassis
  g.add(new THREE.BoxGeometry(0.9, 0.6, 0.6), mat(-1.6, 1.36, 0.3), 0xc8a060);                       // a bale on the tray
  g.add(new THREE.BoxGeometry(0.62, 0.3, 0.24), mat(-0.8, 1.21, -0.45), 0x1c1a19);                   // and the dog
  g.add(new THREE.BoxGeometry(0.22, 0.22, 0.2), mat(-0.44, 1.35, -0.45), 0x1c1a19);
  ends(g, 2.52, -2.66, 0.8, 0.9);
  g.add(new THREE.BoxGeometry(0.1, 0.55, 1.9), mat(2.62, 0.9, 0), 0x2a2a2e);                         // bull bar
  for (const z of [1.0, -1.0]) g.add(new THREE.BoxGeometry(0.16, 0.12, 0.12), mat(1.6, 1.3, z), 0x2a2a2e);   // mirrors
  for (const x of [1.7, -1.6]) for (const z of [0.86, -0.86]) wheel(g, x, z, 0.42, 0.3);
  return g.build();
}
/** The shinkansen: three cars, 75 m nose to nose (a long pointed nose at either end, so it can run either way). */
function trainGeo() {
  const g = new GeoBuilder();
  const WHITE = 0xf2f3f0, BLUE = 0x1e4fa8, W = 3.3, L = 37.5;
  // side profile: under-floor to roof, the noses tapering down to a point low at each end
  const body = [[-L, 0.75], [L, 0.75], [L, 1.05], [L - 2.5, 1.55], [L - 5.5, 2.45], [L - 8.5, 3.25], [L - 11, 3.6], [-(L - 11), 3.6], [-(L - 8.5), 3.25], [-(L - 5.5), 2.45], [-(L - 2.5), 1.55], [-L, 1.05]];
  prism(g, body, W, WHITE);
  // the blue stripe under the windows and the dark window band (a little proud of the sides), along the straight part
  for (const z of [1, -1]) {
    g.add(new THREE.BoxGeometry(2 * (L - 9), 0.26, 0.04), mat(0, 1.45, z * (W / 2 + 0.01)), BLUE);
    g.add(new THREE.BoxGeometry(2 * (L - 11.5), 0.5, 0.04), mat(0, 2.6, z * (W / 2 + 0.01)), GLASS);
  }
  // the cab windows on the noses, the gaps between the cars, the skirt and bogies, the headlamps
  for (const sx of [1, -1]) {
    pane(g, sx * (L - 8.5), 3.25, sx * (L - 5.5), 2.45, 1.9, GLASS, 0.02);
    g.add(new THREE.BoxGeometry(0.06, 0.18, 0.5), mat(sx * (L - 1.2), 1.22, 0.7), HEAD);
    g.add(new THREE.BoxGeometry(0.06, 0.18, 0.5), mat(sx * (L - 1.2), 1.22, -0.7), HEAD);
    g.add(new THREE.BoxGeometry(0.35, 2.9, W + 0.06), mat(sx * 12.5, 2.15, 0), 0x3a3c40);
  }
  g.add(new THREE.BoxGeometry(2 * L - 4, 0.7, W - 0.5), mat(0, 0.45, 0), 0x2a2c30);
  for (const x of [-31, -19, -6, 6, 19, 31]) g.add(new THREE.BoxGeometry(2.6, 0.5, W - 0.3), mat(x, 0.35, 0), DARK);
  return g.build();
}
function quadGeo(paint) {
  const g = new GeoBuilder();
  g.add(new THREE.BoxGeometry(1.7, 0.42, 0.9), mat(0, 0.72, 0), paint);
  g.add(new THREE.BoxGeometry(0.5, 0.22, 1.0), mat(0.75, 0.86, 0), paint);
  g.add(new THREE.BoxGeometry(0.5, 0.22, 1.0), mat(-0.75, 0.86, 0), paint);
  g.add(new THREE.BoxGeometry(0.06, 0.06, 0.8), mat(0.55, 1.18, 0), 0x2a2a2e);                // handlebars
  g.add(new THREE.BoxGeometry(0.5, 0.36, 0.7), mat(-0.82, 1.12, 0), 0x2a2a2e);                // a crate on the back
  for (const x of [0.62, -0.62]) for (const z of [0.52, -0.52]) wheel(g, x, z, 0.32, 0.26);
  return g.build();
}
function tinnyGeo() {
  const g = new GeoBuilder();
  g.add(new THREE.BoxGeometry(4.0, 0.55, 1.6), mat(0, 0.25, 0), 0xb8c0c8);
  g.add(new THREE.ConeGeometry(0.8, 0.9, 4, 1), mat(2.3, 0.28, 0, 0, Math.PI / 4, -Math.PI / 2, 1, 1, 0.75), 0xb8c0c8);
  g.add(new THREE.BoxGeometry(3.6, 0.1, 1.4), mat(0, 0.48, 0), 0x8a929a);
  g.add(new THREE.BoxGeometry(0.4, 0.7, 0.3), mat(-2.1, 0.5, 0), 0x2a2a2e);                   // the outboard
  return g.build();
}
function launchGeo() {
  const g = new GeoBuilder();
  g.add(new THREE.BoxGeometry(7.4, 1.2, 2.8), mat(0, 0.4, 0), 0xf4f4f0);
  g.add(new THREE.ConeGeometry(1.4, 1.6, 4, 1), mat(4.4, 0.42, 0, 0, Math.PI / 4, -Math.PI / 2, 1, 1, 0.85), 0xf4f4f0);
  g.add(new THREE.BoxGeometry(7.4, 0.2, 2.84), mat(0, -0.1, 0), 0x2a4a8a);                     // the waterline stripe
  g.add(new THREE.BoxGeometry(2.6, 1.4, 2.2), mat(0.8, 1.6, 0), 0xf4f4f0);                    // wheelhouse
  g.add(new THREE.BoxGeometry(2.62, 0.5, 2.24), mat(0.8, 1.8, 0), 0x26323c);
  g.add(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 5), mat(0.4, 3.3, 0), 0xd8d8d0);          // aerial
  g.add(new THREE.BoxGeometry(0.8, 0.4, 0.8), mat(-2.6, 1.2, 0.6), 0xf2c21a);                 // fish bins
  return g.build();
}
function yachtGeo() {
  const g = new GeoBuilder();
  g.add(new THREE.BoxGeometry(7.6, 0.9, 2.6), mat(0, 0.3, 0), 0xf4f4f0);
  g.add(new THREE.ConeGeometry(1.3, 1.8, 4, 1), mat(4.6, 0.32, 0, 0, Math.PI / 4, -Math.PI / 2, 1, 1, 0.7), 0xf4f4f0);
  g.add(new THREE.BoxGeometry(3.0, 0.6, 1.8), mat(-0.6, 1.05, 0), 0xe4e0d4);
  g.add(new THREE.CylinderGeometry(0.08, 0.1, 11, 6), mat(0.8, 6.0, 0), 0xd8d8d0);           // mast
  const sail = new THREE.BufferGeometry();
  sail.setAttribute('position', new THREE.Float32BufferAttribute([0.9, 1.4, 0, 0.9, 11, 0, -3.4, 1.4, 0, 0.9, 1.4, 0, -3.4, 1.4, 0, 0.9, 11, 0], 3));
  g.add(sail, null, 0xfaf8f0);
  const jib = new THREE.BufferGeometry();
  jib.setAttribute('position', new THREE.Float32BufferAttribute([0.85, 1.4, 0, 4.4, 1.0, 0, 0.85, 9.5, 0, 0.85, 1.4, 0, 0.85, 9.5, 0, 4.4, 1.0, 0], 3));
  g.add(jib, null, 0xe84a3a);
  return g.build();
}
/** The driver: blue singlet, black shorts, gumboots. Feet at y = 0, facing +X. seated: legs forward. */
function driverGeo(seated, hat) {
  const g = new GeoBuilder();
  const skin = 0xe2ad88;
  if (seated) {
    for (const z of [0.1, -0.1]) { g.add(new THREE.BoxGeometry(0.5, 0.14, 0.14), mat(0.2, 0.42, z), skin); g.add(new THREE.BoxGeometry(0.14, 0.42, 0.15), mat(0.45, 0.2, z), 0x141414); }
  } else {
    for (const z of [0.1, -0.1]) { g.add(new THREE.BoxGeometry(0.15, 0.4, 0.15), mat(0, 0.62, z), skin); g.add(new THREE.BoxGeometry(0.17, 0.42, 0.17), mat(0, 0.21, z), 0x141414); }
  }
  g.add(new THREE.BoxGeometry(0.28, 0.2, 0.4), mat(0, seated ? 0.5 : 0.88, 0), 0x1c1c1c);     // shorts
  g.add(new THREE.BoxGeometry(0.26, 0.56, 0.42), mat(0, seated ? 0.88 : 1.26, 0), 0x2a5ab8);  // singlet
  for (const z of [0.27, -0.27]) g.add(new THREE.BoxGeometry(0.1, 0.52, 0.1), mat(seated ? 0.12 : 0, seated ? 0.9 : 1.24, z, 0, 0, seated ? -0.7 : 0), skin);
  g.add(new THREE.IcosahedronGeometry(0.14, 0), mat(0, seated ? 1.32 : 1.7, 0), skin);
  if (hat) { g.add(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 8), mat(0, seated ? 1.44 : 1.82, 0), hat); g.add(new THREE.CylinderGeometry(0.14, 0.15, 0.12, 8), mat(0, seated ? 1.5 : 1.88, 0), hat); }
  return g.build();
}

// ------------------------------------------------------------------------------------------------ routes
/** A route: points with the distance along it; loop = it goes round (boats), otherwise there and back. */
function makeRoute(pts, loop) {
  const r = { pts: pts.map((p) => ({ x: p.x, z: p.z, s: 0 })), loop, len: 0 };
  const n = r.pts.length;
  for (let i = 1; i < n; i++) r.pts[i].s = r.pts[i - 1].s + Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].z - r.pts[i - 1].z);
  r.len = r.pts[n - 1].s + (loop ? Math.hypot(r.pts[0].x - r.pts[n - 1].x, r.pts[0].z - r.pts[n - 1].z) : 0);
  return r;
}
/** Where s along the route is: writes out.x, out.z, out.dx, out.dz. */
function routeAt(r, s, out) {
  const P = r.pts, n = P.length;
  let lo = 0, hi = n - 1;
  if (s >= P[n - 1].s) { lo = n - 1; } else { while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m].s <= s) lo = m; else hi = m; } }
  const a = P[lo], b = lo + 1 < n ? P[lo + 1] : r.loop ? P[0] : P[lo], sb = lo + 1 < n ? b.s : r.len;
  const seg = sb - a.s, u = seg > 1e-6 ? clamp((s - a.s) / seg, 0, 1) : 0;
  let dx = b.x - a.x, dz = b.z - a.z;
  if (!(seg > 1e-6)) { const p = P[Math.max(0, lo - 1)]; dx = a.x - p.x; dz = a.z - p.z; }
  const l = Math.hypot(dx, dz) || 1;
  out.x = a.x + (b.x - a.x) * u; out.z = a.z + (b.z - a.z) * u; out.dx = dx / l; out.dz = dz / l;
  return out;
}
/** An oval loop on open water, or null where it would run aground. */
function seaLoop(T, cx, cz, rx, rz, rot) {
  const pts = [], cs = Math.cos(rot), sn = Math.sin(rot);
  for (let k = 0; k < 40; k++) {
    const a = k / 40 * TAU, ex = Math.cos(a) * rx, ez = Math.sin(a) * rz;
    const x = cx + ex * cs - ez * sn, z = cz + ex * sn + ez * cs;
    if (Math.abs(x) > 1018 || Math.abs(z) > 1018 || T.heightAt(x, z) > -1.2) return null;
    pts.push({ x, z });
  }
  return pts;
}

/** Distance from (x, z) to the segment a-b. */
function segDist(x, z, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz || 1, t = clamp(((x - ax) * vx + (z - az) * vz) / L2, 0, 1);
  return Math.hypot(x - ax - vx * t, z - az - vz * t);
}

const _at = { x: 0, z: 0, dx: 0, dz: 1 };
const _pa = { x: 0, z: 0, dx: 0, dz: 1 }, _pb = { x: 0, z: 0, dx: 0, dz: 1 };
/** routeAt, with the heading taken across 8 m either side so that it turns smoothly through the corners of the route. */
function routeSmooth(r, s, out) {
  routeAt(r, s, out);
  const L = r.len, a = r.loop ? (s - 8 + L) % L : Math.max(0, s - 8), b = r.loop ? (s + 8) % L : Math.min(L, s + 8);
  routeAt(r, a, _pa); routeAt(r, b, _pb);
  const dx = _pb.x - _pa.x, dz = _pb.z - _pa.z, l = Math.hypot(dx, dz);
  if (l > 1) { out.dx = dx / l; out.dz = dz / l; }
  return out;
}

function trafficContact(info) {
  const v = this._veh;
  if (!v) return;
  // How hard the tyre hit it: the tyre's own speed into it (relSpeed is negative going away, and a vehicle running
  // into a tyre in its road does not count: its box jumps forward each frame, which the contact cannot tell from a
  // hit), less however fast the vehicle is drawing away from the tyre along the same line.
  // A tyre that is itself rolling in (MOVING_IN or more) meets an oncoming vehicle at the two speeds added together.
  const n = info.normal;
  const ok = n && Number.isFinite(n.x) && Number.isFinite(n.z);
  // (a normal pointing up, the vehicle over the tyre: it came down on or drove over the tyre, which is never the tyre
  // going into it, however hard the tyre bounces back up under it; at a low frame rate a car's box jumps on to a tyre
  // lying in its road)
  const under = ok && Number.isFinite(n.y) && n.y > 0.5;
  const own = !under && Number.isFinite(info.relSpeed) && info.relSpeed > 0 ? info.relSpeed : 0;
  let rs = own;
  if (ok) { const along = v.vx * n.x + v.vz * n.z; rs = along > 0 ? Math.max(0, own - along) : own >= MOVING_IN ? own - along : own; }
  if (rs > v.hitSpeed) v.hitSpeed = rs;
  if (own > v.tyreIn) v.tyreIn = own;
  v.hit = true;
  if (ok) { v.hnx = n.x; v.hnz = n.z; }
}

// (physics/tyreBody.js: a fast tyre has pushed on it as much as a vehicle gives, TUNING.give: it is wrecked as by a hard
// hit, next frame, and lets the tyre through now)
function trafficOnGive(c) {
  const v = c._veh, P = v && v.sys && v.sys.props;
  if (!v || v.state !== 'drive' || !P || P.puppet || v.S.unstoppable) return false;
  v.hit = true; if (v.hitSpeed < TRAFFIC_HARD) v.hitSpeed = TRAFFIC_HARD;
  c.broken = true;
  return true;
}

export class TrafficSystem {
  constructor(props) {
    this.props = props;
    this.terrain = props.terrain;
    this.list = [];
    this.routes = [];
    this.group = new THREE.Group();
    this.group.name = 'traffic';
    // (the close model's materials, held by a mesh that is never drawn, so that whatever is done to every material in
    // the props once (the hill's baked shade: main.js bakeWorld) reaches them too, before any car comes near)
    const holder = new THREE.Mesh(new THREE.BufferGeometry(), carMaterials());
    holder.visible = false; holder.name = 'closeCarMaterials'; holder.userData.shadow = false;
    this.group.add(holder);
    this.t = 0;
    this._err = 0;
    this.seed = 0;
    this.offs = [];
  }

  // ------------------------------------------------------------------ setting up
  build() {
    const P = this.props, T = this.terrain, M = materials();
    P._rebuildDynamic();                   // (so that the things that mostly sit still, the milk tanker among them, are found)
    this.burnt = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, color: 0x343230 });
    const geoCache = {};
    const geo = (key, fn) => geoCache[key] || (geoCache[key] = fn());
    const add = (kind, route, opts) => {
      const S = VEHICLE[kind];
      const paint = opts.paint ?? 0xf2f2ee;
      const v = {
        kind, S, route, paint, lane: opts.lane || 0, speed: opts.speed || S.speed, state: 'drive', idx: this.list.length,
        x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, dx: 1, dz: 0, vx: 0, vz: 0, hit: false, hitSpeed: 0, tyreIn: 0, hnx: 0, hnz: 0, cool: 0, honks: 0,
        wx: 0, wy: 0, wz: 0, wt: 0, ns: false, bob: opts.bob || 0, sys: this,
        driver: null, dState: 'in', dx0: 0, dy: 0, dz0: 0, dvx: 0, dvy: 0, dvz: 0, dspin: 0, dt: 0,
      };
      v.mesh = new THREE.Mesh(geo(kind + paint, () => ({ car: carGeo, ute: uteGeo, quad: quadGeo, tinny: tinnyGeo, launch: launchGeo, yacht: yachtGeo, train: trainGeo })[kind](paint)), M.lambert);
      v.mesh.name = 'traffic:' + kind;
      // cars and utes: a close model and a far one beside this middle one (carModels.js); the eye picks (_lod)
      if (kind === 'car' || kind === 'ute') {
        v.geos = [geo('near' + kind + paint, () => (kind === 'car' ? nearCarGeo : nearUteGeo)(paint)), v.mesh.geometry, geo('far' + kind + paint, () => farGeo(kind, paint))];
        v.lod = 1; v.crushed = null;
      }
      v.mesh.rotation.order = 'YXZ';
      this.group.add(v.mesh);
      if (opts.driver) {
        const hat = opts.driver === 'quad' ? 0x3a2a1c : null;
        v.sitGeo = geo('driver' + opts.driver, () => driverGeo(true, hat));
        v.standGeo = geo('driverStand' + opts.driver, () => driverGeo(false, hat));      // (on their feet again after a wreck)
        v.driver = new THREE.Mesh(v.sitGeo, M.lambert);
        v.driver.rotation.order = 'YXZ';
        v.dOff = opts.dOff || [0, 0, 0];
        v.inCab = opts.driver === 'car';        // (shut in a cab behind dark glass: drawn only once thrown out)
        this.group.add(v.driver);
      }
      v.collider = P.addCollider({
        type: 'box', cx: 0, cy: 0, cz: 0, hx: S.hx, hy: S.hy, hz: S.hz, yaw: 0, mass: Infinity,
        material: { ...SOFT }, stiffness: SOFT.stiffness, damping: SOFT.damping,
        kind: 'traffic', name: S.name, award: false, onContact: trafficContact, onGive: trafficOnGive, _veh: v, giveFrac: opts.giveFrac,
      }, true);
      this.list.push(v);
      return v;
    };
    // the roads: cars on the sealed road (driving on the left), the farmer on the farm track
    for (const road of P.roads || []) {
      // (a road whose cars start part way along it: from the point nearest carsFrom on)
      let pts = road.pts;
      if (road.carsFrom) {
        let k0 = 0, best = Infinity;
        pts.forEach((p, i) => { const d = Math.hypot(p.x - road.carsFrom.x, p.z - road.carsFrom.z); if (d < best) { best = d; k0 = i; } });
        pts = pts.slice(k0);
      }
      if (pts.length < 2) continue;
      const r = makeRoute(pts, false);
      if (r.len < 200) continue;
      if (road.sealed) {
        this.routes.push(r);
        const lane = road.lane ?? Math.min(road.hw - 1.4, 1.9);
        if (road.hide) r.hide = road.hide;
        this._swerves(r, lane);
        this._noMeet(r);
        for (let k = 0; k < (road.cars ?? 4); k++) add(k % 4 === 2 ? 'ute' : 'car', r, { lane, paint: CAR_PAINT[(k * 3 + 1) % CAR_PAINT.length], speed: VEHICLE.car.speed, driver: 'car', dOff: k % 4 === 2 ? UTE_SEAT : CAR_SEAT, giveFrac: road.giveFrac });
      } else if (road.cars !== 0) {
        // the farm track has gates across it: the farmer works the two longest stretches between them
        const parts = this._between(r, pts).sort((a, b) => b.len - a.len);
        if (parts[0]) { this.routes.push(parts[0]); add('quad', parts[0], { lane: 0, paint: 0xc8281e, driver: 'quad', dOff: [-0.15, 0.62, 0] }); }
        if (parts[1]) { this.routes.push(parts[1]); add('ute', parts[1], { lane: 0, paint: 0xf2f2ee, speed: 9, driver: 'car', dOff: UTE_SEAT }); }
      }
    }
    // the bullet train: two along the railway embankment (one each way: each keeps to the left of the way it goes). The line
    // runs on past the edge wall, so it turns round out of sight
    for (const f of T.features || []) {
      if (f.type !== 'railway') continue;
      const pts = featurePoints(f);
      if (!pts || pts.length < 2) continue;
      const r = makeRoute(pts, false);
      r.railY = Number.isFinite(f.y) ? f.y : T.heightAt(pts[0].x, pts[0].z);
      this.routes.push(r);
      for (let k = 0; k < 2; k++) add('train', r, { lane: 2.2 });
    }
    // boats: two out on the Tasman beyond the beach, two on the harbour
    const loops = [['launch', -960, 150, 40, 260, 0.05], ['tinny', -945, 650, 25, 140, -0.08], ['yacht', -300, -910, 200, 45, 0.05], ['yacht', 450, -945, 160, 35, -0.04], ['tinny', 100, -880, 90, 40, 0], ['launch', 820, -930, 120, 50, 0.3]];
    for (const [kind, cx, cz, rx, rz, rot] of loops) {
      const pts = seaLoop(T, cx, cz, rx, rz, rot);
      if (!pts) continue;
      const r = makeRoute(pts, true);
      this.routes.push(r);
      add(kind, r, { bob: 1 });
    }
    this.setSeed(0x5eed);
  }

  /** The stretches of a route between the gates across it (each its own route, 120 m or longer). */
  _between(r, pts) {
    const P = this.props, cuts = [], out = [];
    for (let s = 0; s <= r.len; s += 2) {
      routeAt(r, s, _at);
      const k = P.queryColliders(_at.x, _at.z, 3, out);
      for (let j = 0; j < k; j++) {
        const c = out[j];
        if (c.type !== 'box' || !/gate/i.test(c.kind || '')) continue;
        const cs = Math.cos(c.yaw || 0), sn = Math.sin(c.yaw || 0), rx = _at.x - c.cx, rz = _at.z - c.cz;
        if (Math.abs(rx * cs - rz * sn) < c.hx + 1 && Math.abs(rx * sn + rz * cs) < c.hz + 1.5) { cuts.push(s); break; }
      }
    }
    const parts = [], edges = [0];
    for (const s of cuts) if (s - edges[edges.length - 1] > 4) edges.push(s);
    edges.push(r.len);
    for (let i = 0; i + 1 < edges.length; i++) {
      const a = edges[i] + (i ? 12 : 0), b = edges[i + 1] - (i + 2 < edges.length ? 12 : 0);      // (stop short of the gate)
      if (b - a < 120) continue;
      const seg = [];
      for (let s = a; s < b; s += 4) { routeAt(r, s, _at); seg.push({ x: _at.x, z: _at.z }); }
      routeAt(r, b, _at); seg.push({ x: _at.x, z: _at.z });
      parts.push(makeRoute(seg, false));
    }
    return parts;
  }

  /**
   * Where something big stands in a lane (the jack-knifed milk tanker), the traffic going that way pulls out into the
   * other lane to get round it, over 30 m either side. r.side[0] (going along) and r.side[1] (coming back): the lane
   * to keep to every 2 m, 1 = its own, -1 = the other one.
   */
  _swerves(r, lane) {
    const P = this.props, n = Math.ceil(r.len / 2) + 1, out = [];
    r.side = [new Float32Array(n).fill(1), new Float32Array(n).fill(1)];
    for (let d = 0; d < 2; d++) {
      const blocked = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        routeAt(r, Math.min(r.len, i * 2), _at);
        const dx = d ? -_at.dx : _at.dx, dz = d ? -_at.dz : _at.dz, x = _at.x + dz * lane, z = _at.z - dx * lane;
        if (r.hide && r.hide.some((q) => segDist(x, z, q.x0, q.z0, q.x1, q.z1) < q.hw)) continue;     // (out of sight: nothing to go round)
        const k = P.queryColliders(x, z, 3, out);
        for (let j = 0; j < k; j++) {
          const c = out[j];
          if (c.type !== 'box' || c.kind === 'traffic' || c.broken || Math.max(c.hx, c.hz) < 1.2 || /gate/i.test(c.kind || '')) continue;
          if (c.cy - c.hy > this.terrain.heightAt(x, z) + 2.5) continue;      // (overhead: a tunnel's roof, a sign over the road)
          // the car's middle, in the box's own frame
          const cs = Math.cos(c.yaw || 0), sn = Math.sin(c.yaw || 0), rx = x - c.cx, rz = z - c.cz;
          if (Math.abs(rx * cs - rz * sn) < c.hx + 1.2 && Math.abs(rx * sn + rz * cs) < c.hz + 1.2) { blocked[i] = 1; break; }
        }
      }
      const side = r.side[d];
      for (let i = 0; i < n; i++) if (blocked[i]) for (let j = Math.max(0, i - 15); j <= Math.min(n - 1, i + 15); j++) {
        const f = Math.max(0, Math.abs(j - i) - 6) / 9;          // (in the other lane for 12 m round it, easing back over 18 m)
        side[j] = Math.min(side[j], -1 + 2 * f * f * (3 - 2 * f));
      }
    }
  }

  /**
   * Where traffic going opposite ways must not meet on a two-lane road: round anything one lane pulls out to pass
   * (r.side) and near the ends, where they turn round across the road. r.noMeet: 1 every 2 m where they must not.
   */
  _noMeet(r) {
    const n = Math.ceil(r.len / 2) + 1, a = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (i * 2 < 40 || i * 2 > r.len - 40) a[i] = 1;
      if (r.side && (r.side[0][i] < 0.999 || r.side[1][i] < 0.999)) for (let j = Math.max(0, i - 13); j <= Math.min(n - 1, i + 13); j++) a[j] = 1;
    }
    r.noMeet = a;
  }

  /**
   * Where each vehicle is along its route when the clock reads 0 (from the roll's seed). Vehicles sharing a road go
   * the same speed, so the gap between two going the same way never closes, and two going opposite ways always pass
   * at the same two places (a sum of the gap between them): the gaps are drawn again until those places are clear.
   */
  setSeed(seed) {
    this.seed = seed >>> 0;
    const rng = new Rng((this.seed * 2654435761) ^ 0x7a11);
    for (let k = 0; k < this.list.length; k++) {
      const v = this.list[k], r = v.route;
      const C = r.loop ? r.len : r.len * 2 + 2 * v.speed * TURN;
      v.s0 = rng.next() * C;
      // (the second train on the line runs half a round behind the first: always the other way, never inside it)
      if (r.railY !== undefined && k > 0 && this.list[k - 1].route === r) { v.s0 = (this.list[k - 1].s0 + C / 2) % C; continue; }
      if (r.loop || !r.noMeet) continue;
      for (let tries = 0; tries < 400 && !this._clear(v, k); tries++) v.s0 = rng.next() * C;
    }
  }

  /** Whether vehicle k (on a there-and-back road) keeps clear of those before it on the same road. */
  _clear(v, k) {
    const r = v.route, L = r.len, P = v.speed * TURN, C = 2 * L + 2 * P, H = C / 2, nm = r.noMeet;
    for (let j = 0; j < k; j++) {
      const w = this.list[j];
      if (w.route !== r || w.speed !== v.speed) continue;
      const d = ((v.s0 - w.s0) % C + C) % C;
      if (Math.min(d, C - d) < P + 40) return false;                 // (catching it up at a turn, or too close behind)
      // they pass where 2u = 2L + P + d (u: how far round its cycle v is)
      const u0 = (((2 * L + P + d) / 2) % H + H) % H;
      for (const u of [u0, u0 + H]) {
        let s;
        if (u < L) s = u; else if (u >= L + P && u < 2 * L + P) s = 2 * L + P - u; else return false;
        if (nm[Math.min(nm.length - 1, Math.round(s / 2))]) return false;
      }
    }
    return true;
  }

  /** Two-player, watching: the thrower's traffic clock. */
  setClock(t) {
    if (!Number.isFinite(t) || t < 0 || t > 36000) return false;
    this._err = t - this.t;
    if (Math.abs(this._err) > SNAP) { this.t = t; this._err = 0; }
    return true;
  }

  // ------------------------------------------------------------------ per frame
  update(dt, tyre) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);
    // (watching: run a little fast or slow, up to half as much again, until this clock agrees with the thrower's)
    const corr = clamp(this._err, -dt * 0.5, dt * 0.5);
    this.t += dt + corr; this._err -= corr;
    const P = this.props;
    for (const v of this.list) {
      if (v.state === 'drive') {
        this._place(v, this.t);
        if (v.cool > 0) v.cool -= dt;
        if (v.collider.ghost && v.cool <= 0) v.collider.ghost = false;
        if (v.hit) {
          if (v.hitSpeed >= TRAFFIC_HARD && !P.puppet && !v.S.unstoppable) this._wreck(v, v.hnx, v.hnz);
          else if (v.cool <= 0) this._honk(v, tyre);
        }
      } else this._tumble(v, dt);
      v.hit = false; v.hitSpeed = 0; v.tyreIn = 0;
      if (v.driver && v.dState !== 'in') this._fly(v, dt);
      this._write(v);
    }
  }

  _place(v, t) {
    const r = v.route, S = v.S;
    let s, back = false, turn = -1;
    if (r.loop) s = ((v.s0 + v.speed * t) % r.len + r.len) % r.len;
    else {
      // there and back, with a turn at each end: TURN seconds standing at the end, swinging round across the road
      const L = r.len, P = v.speed * TURN, C = 2 * L + 2 * P;
      const u = ((v.s0 + v.speed * t) % C + C) % C;
      if (u < L) s = u;
      else if (u < L + P) { s = L; turn = (u - L) / P; }
      else if (u < 2 * L + P) { s = 2 * L + P - u; back = true; }
      else { s = 0; turn = (u - 2 * L - P) / P; back = true; }
    }
    routeSmooth(r, s, _at);
    let dx = _at.dx, dz = _at.dz;
    if (back) { dx = -dx; dz = -dz; }
    // keep left: the left of the way it is going is (dz, -dx); round anything standing in the lane
    let lane = v.lane;
    if (turn >= 0) {
      // (swinging round: from its own lane to the other, the way it faces going round through a half turn)
      const f = turn * turn * (3 - 2 * turn), a = Math.PI * f, ca = Math.cos(a), sa = Math.sin(a);
      lane *= 1 - 2 * f;
      const ex = dx, ez = dz;
      dx = ex * ca - ez * sa; dz = ex * sa + ez * ca;
      v.x = _at.x + ez * lane; v.z = _at.z - ex * lane;
      v.vx = 0; v.vz = 0;
    } else {
      if (r.side && lane) { const a = r.side[back ? 1 : 0], f = s / 2, i = Math.min(a.length - 2, Math.floor(f)), u = f - i; lane *= a[i] + (a[i + 1] - a[i]) * u; }
      v.x = _at.x + dz * lane; v.z = _at.z - dx * lane;
      v.vx = dx * v.speed; v.vz = dz * v.speed;
    }
    v.dx = dx; v.dz = dz;
    v.yaw = Math.atan2(-dz, dx);
    const T = this.terrain;
    if (S.boat) { v.y = (this.props.waterLevel || 0) + 0.12 * Math.sin(this.t * 1.3 + v.idx * 2.1); v.pitch = 0; v.roll = 0; }
    else if (S.rail) { v.y = r.railY; v.pitch = 0; v.roll = 0; }                 // (on the level track, on past the map's edge too)
    else {
      // standing on its wheels along the road: the road under the front and back axles tips it nose up or down (its
      // pitch); it is never leant over sideways (roll 0: 1.34, a car on a cambered or cross-sloped road stays upright),
      // and it sits high enough that no wheel is in the road and neither bumper digs into it over a crest or a dip
      const a = S.hx * 0.66, b = S.hz * 0.9, lx = dz * b, lz = -dx * b, fx = dx * a, fz = dz * a;
      const hFL = T.heightAt(v.x + fx + lx, v.z + fz + lz), hFR = T.heightAt(v.x + fx - lx, v.z + fz - lz);
      const hBL = T.heightAt(v.x - fx + lx, v.z - fz + lz), hBR = T.heightAt(v.x - fx - lx, v.z - fz - lz);
      v.pitch = Math.atan2((hFL + hFR - hBL - hBR) / 2, 2 * a);
      v.roll = 0;
      const sp = Math.sin(v.pitch), na = S.hx * sp, nx = dx * S.hx, nz = dz * S.hx;
      const hN = Math.max(T.heightAt(v.x + nx + lx, v.z + nz + lz), T.heightAt(v.x + nx - lx, v.z + nz - lz));
      const hT = Math.max(T.heightAt(v.x - nx + lx, v.z - nz + lz), T.heightAt(v.x - nx - lx, v.z - nz - lz));
      v.y = Math.max(Math.max(hFL, hFR) - a * sp, Math.max(hBL, hBR) + a * sp, hN - na - BUMPER, hT + na - BUMPER) + RIDE;
    }
    // past the edge of the map (where the sealed road runs on out of the district) it is out of sight and out of reach
    // (the train: once all of it is past the wall)
    v.away = Math.max(Math.abs(v.x), Math.abs(v.z)) - (S.rail ? S.hx : 0) > EDGE;
    // (gone into a tunnel where it turns round, out of sight: the road's hide boxes)
    if (r.hide) for (let k = 0; k < r.hide.length && !v.away; k++) { const q = r.hide[k]; if (segDist(v.x, v.z, q.x0, q.z0, q.x1, q.z1) < q.hw) v.away = true; }
    const c = v.collider;
    // (tipped with the body it stands for: its middle is S.y up the body's own up axis, not straight up)
    const tp = v.pitch || 0, tr = v.roll || 0, cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cr = Math.cos(tr), sr = Math.sin(tr), cp = Math.cos(tp), sp = Math.sin(tp);
    c.cx = v.x + S.y * (-cy * sp + sy * sr * cp); c.cz = v.z + S.y * (sy * sp + cy * sr * cp);
    c.cy = v.away ? -1e4 : v.y + S.y * cr * cp;
    c.yaw = v.yaw; c.pitch = tp; c.roll = tr;
  }

  /** A gentle bump: a blast on the horn, and the tyre is shoved out of the way. */
  _honk(v, tyre) {
    const P = this.props, train = !!v.S.unstoppable;
    // (the train: not again until all of it has gone by, so one hit pays once)
    v.cool = train ? (2 * v.S.hx + 20) / Math.max(1, v.speed) : HONK_COOL; v.honks++;
    if (train) v.collider.ghost = true;
    // (the normal points from the tyre into the vehicle: the tyre goes the other way, carried along with the traffic)
    let nx = -v.hnx, nz = -v.hnz;
    if (!(Math.hypot(nx, nz) > 0.3) && tyre && Number.isFinite(tyre.x)) { nx = tyre.x - v.x; nz = tyre.z - v.z; }
    const l = Math.hypot(nx, nz) || 1;
    nx /= l; nz /= l;
    const tvx = tyre && Number.isFinite(tyre.vx) ? tyre.vx : 0, tvz = tyre && Number.isFinite(tyre.vz) ? tyre.vz : 0;
    let kx, kz;
    if (train) {
      // the train takes the tyre with it and throws it off the side it is on: what it needs added to be going the train's
      // way at the train's speed (so the nose does not catch it again and pin it) and 22 m/s out from the line
      let side = tyre && Number.isFinite(tyre.x) ? (tyre.x - v.x) * -v.dz + (tyre.z - v.z) * v.dx : 0;
      side = side > 0 ? 1 : side < 0 ? -1 : v.lane > 0 ? -1 : 1;           // (dead centre: out the way its lane is from the line)
      kx = v.vx + side * -v.dz * 22 - tvx; kz = v.vz + side * v.dx * 22 - tvz;
    } else {
      // what the tyre needs added to be going away from the vehicle at `want`, plus some of the vehicle's own way
      const want = 6 + v.speed * 0.35, along = tvx * nx + tvz * nz, push = Math.max(0, want - along);
      kx = nx * push + v.vx * 0.3; kz = nz * push + v.vz * 0.3;
    }
    P._event('traffic', { what: 'honk', collider: v.collider, kind: 'traffic', id: 'honk' + v.collider.id + '_' + v.honks, name: v.S.name,
      x: v.x, y: v.y + 1, z: v.z, kx, ky: train ? 12 : 3.2, kz, boat: !!v.S.boat, train: train || undefined,
      // (the train scores however it happened, the tyre into it or it into the tyre)
      award: v.honks > 2 ? undefined : train ? v.S.award : v.tyreIn >= MOVING_IN ? HONK : undefined });
  }

  /** Hit hard: it blows up, goes tumbling, and the driver is thrown clear. (nx, nz): the way the hit pushed it. */
  _wreck(v, nx, nz) {
    const P = this.props, S = v.S;
    const l = Math.hypot(nx, nz);
    if (l > 0.3) { nx /= l; nz /= l; } else { nx = -v.dz; nz = v.dx; }
    v.state = 'wreck'; v.wt = 0; v.ns = !!P._told;
    v.collider.broken = true;
    v.tvx = v.vx * 0.4 + nx * 5; v.tvz = v.vz * 0.4 + nz * 5; v.tvy = S.boat ? 4 : 8.5;
    v.wx = nz * 3.2; v.wz = -nx * 3.2; v.wy = 1.4;
    v.mesh.material = this.burnt;
    if (v.geos) {
      // crushed in where it was hit (the side toward the tyre: against the push), in the car's own frame
      const c = Math.cos(v.yaw), s = Math.sin(v.yaw), lx = -(c * nx - s * nz), lz = -(s * nx + c * nz);
      const k = 1 / Math.max(Math.abs(lx) / 2.1, Math.abs(lz) / 0.95, 1e-3);
      v.crushed = crumple(v.geos[0], lx * k, 0.75, lz * k, 1.5, 0.5, v.idx + 1);
      v.mesh.geometry = v.crushed;
    }
    const y = v.y + S.y;
    P.fx('boom', v.x, y, v.z, 40, 0xffa020, 6);
    P.fx('sparks', v.x, y, v.z, 24, 0xffffff, 1.4);
    if (P.debris) {
      // panels, bits of engine, and the windows in pieces
      P.debris.spawn(14, v.x, y, v.z, v.tvx * 0.4, 6, v.tvz * 0.4, 9, S.boat ? [0xf4f4f0, 0x2a4a8a, 0x8a929a] : [v.paint || 0xc8281e, 0x2a2a2e, 0x9aa0a6, 0x1c1c1e], 0.3, 4, ['sheet', 'sheet', 'chunk']);
      P.debris.spawn(10, v.x, y + 0.5, v.z, v.tvx * 0.4, 5, v.tvz * 0.4, 8, [0xbfe3ea, 0xd8eef2], 0.14, 4, 'shard');
    }
    if (P.fire && !S.boat && !P._told) P.fire._near(v.x, v.z, S.boom, (it) => { if (Math.hypot(it.x - v.x, it.z - v.z) < S.boom) P.fire.ignite(it, false, v); });
    // the bang: a boom like any other (it shoves and lights the tyre if it is close); the wreck scores and is told
    P._event('stuff', { what: 'boom', kind: 'traffic', id: 'tr' + v.collider.id, name: S.name, snd: 'boom', x: v.x, y, z: v.z, boom: S.boom, vy: 7, fire: !S.boat, ns: v.ns || undefined });
    P._event('traffic', { what: 'wreck', collider: v.collider, nx, nz, kind: 'traffic', id: 'wreck' + v.collider.id, name: S.name, x: v.x, y, z: v.z, boat: !!S.boat,
      ns: v.ns || undefined, award: v.ns ? undefined : S.award });
    if (v.driver) {
      v.dState = 'fly'; v.dt = 0; v.driver.visible = true;
      v.dx0 = v.x + v.dOff[0] * v.dx; v.dz0 = v.z + v.dOff[0] * v.dz; v.dy = v.y + v.dOff[1];
      v.dvx = nx * 4 + v.vx * 0.3; v.dvz = nz * 4 + v.vz * 0.3; v.dvy = 17; v.dspin = 6;
      P._event('traffic', { what: 'fly', collider: v.collider, kind: 'traffic', id: 'fly' + v.collider.id, name: 'Driver', x: v.dx0, y: v.dy, z: v.dz0,
        ns: v.ns || undefined, award: v.ns ? undefined : DRIVER_FLY });
    }
  }

  _tumble(v, dt) {
    const T = this.terrain, S = v.S;
    v.wt += dt;
    if (v.state === 'wreck') {
      v.tvy -= G * dt;
      v.x += v.tvx * dt; v.y += v.tvy * dt; v.z += v.tvz * dt;
      v.mesh.rotation.x += v.wx * dt; v.mesh.rotation.z += v.wz * dt; v.mesh.rotation.y += v.wy * dt;
      const gy = S.boat ? (this.props.waterLevel || 0) - 0.2 : T.heightAt(v.x, v.z);
      if (v.y <= gy && v.tvy < 0) {
        v.y = gy;
        if (S.boat) { v.state = 'sink'; v.wt = 0; }
        else {
          // one bounce, then it lies there on its roof, smoking
          if (v.wt < 2.5 && v.tvy < -4) { v.tvy *= -0.3; v.tvx *= 0.5; v.tvz *= 0.5; v.wx *= 0.5; v.wz *= 0.5; }
          else { v.state = 'dead'; v.wt = 0; v.mesh.rotation.x = Math.PI; v.mesh.rotation.z = 0; v.y = gy + S.y + S.hy; }      // (upside down: its origin, at the wheels, is now on top)
        }
      }
    } else if (v.state === 'sink') {
      v.y -= 0.7 * dt;
      if (v.wt > 6) v.mesh.visible = false;
    }
    const P = this.props;
    if (v.state !== 'sink' && v.wt < 10 && (v._fxT = (v._fxT || 0) + dt) > 0.12) { v._fxT = 0; P.fx('smoke', v.x, v.state === 'dead' ? v.y + 0.3 : v.y + 1.2, v.z, 1, 0, 1.6); }      // (dead: v.y is its upturned wheels)
    // (and a car burns for a while where it came to rest)
    if (!S.boat && v.state === 'dead' && v.wt < 7 && v._fxT === 0) P.fx('flame', v.x, v.y + 0.1, v.z, 3, 0, 1.6);
  }

  _fly(v, dt) {
    if (v.dState === 'up') return;
    if (v.dState === 'fly') {
      v.dt += dt;
      v.dvy -= G * dt;
      v.dx0 += v.dvx * dt; v.dy += v.dvy * dt; v.dz0 += v.dvz * dt;
      v.driver.rotation.x += v.dspin * dt; v.driver.rotation.z += v.dspin * 0.6 * dt;
      const gy = Math.max(this.terrain.heightAt(v.dx0, v.dz0), this.props.waterLevel || 0);
      if (v.dy <= gy && v.dvy < 0) {
        // (lying on its side: the figure's x reach becomes its height above the ground)
        const bb = v.driver.geometry.boundingBox || (v.driver.geometry.computeBoundingBox(), v.driver.geometry.boundingBox);
        v.dy = gy + Math.max(0, -bb.min.x); v.dState = 'down'; v.dt = 0;
        v.driver.rotation.set(0, v.driver.rotation.y, Math.PI / 2);
        this.props.fx('dust', v.dx0, gy + 0.2, v.dz0, 10, 0xb8ab90, 1);
      }
    } else if (v.dState === 'down') {
      // thrown, not hurt: a moment flat on the ground, then up on their feet (the standing figure, pivoting up off its side)
      v.dt += dt;
      // (in the sea they float where they fell: nobody stands up on the water)
      if (v.dt >= DOWN_S && this.terrain.heightAt(v.dx0, v.dz0) >= (this.props.waterLevel || 0) - 0.3) {
        v.dState = 'getup'; v.dt = 0;
        v.driver.geometry = v.standGeo;
        v.dy = Math.max(this.terrain.heightAt(v.dx0, v.dz0), this.props.waterLevel || 0) + LIE_LIFT;
      }
    } else if (v.dState === 'getup') {
      v.dt += dt;
      const gy = Math.max(this.terrain.heightAt(v.dx0, v.dz0), this.props.waterLevel || 0);
      const u = Math.min(1, v.dt / GETUP_S), k = u * u * (3 - 2 * u);
      v.driver.rotation.set(0, v.driver.rotation.y, (Math.PI / 2) * (1 - k));
      v.dy = gy + LIE_LIFT * (1 - k);
      if (u >= 1) { v.dState = 'up'; v.driver.rotation.set(0, v.driver.rotation.y, 0); v.dy = gy; }
    }
  }

  /** Near, middle or far model, by the distance from the eye (props.eye: the camera). A wreck keeps its crushed one. */
  _lod(v) {
    const e = this.props.eye;
    if (!v.geos || v.crushed || !e) return;
    const d = Math.hypot(v.x - e.x, v.y - e.y, v.z - e.z);
    // (a few metres either way before it changes back, so it does not flicker at the line)
    const lod = d < NEAR_M - (v.lod === 0 ? -4 : 0) ? 0 : d < FAR_M + (v.lod === 2 ? -10 : 0) ? 1 : 2;
    if (lod === v.lod) return;
    v.lod = lod;
    v.mesh.geometry = v.geos[lod];
    if (v.state === 'drive') v.mesh.material = lod === 0 ? carMaterials() : materials().lambert;
  }

  _write(v) {
    const m = v.mesh;
    m.position.set(v.x, v.y, v.z);
    this._lod(v);
    // (the driver shows through the close model's glass; behind the others' dark glass only once thrown out)
    if (v.state === 'drive') { m.visible = !v.away; if (v.driver) v.driver.visible = !v.away && !(v.inCab && v.dState === 'in' && v.lod !== 0); }
    // (order YXZ: turned to its heading, then leaned over (about its own length) and tipped nose up (about its width))
    if (v.state === 'drive') m.rotation.set(v.roll || 0, v.yaw, v.pitch || 0);
    const d = v.driver;
    if (!d) return;
    if (v.dState === 'in') {
      if (v.state === 'drive') {
        // (the seat is in the vehicle's own frame, so the driver tips and leans with it)
        const o = v.dOff;
        _off.set(o[0], o[1], o[2]).applyQuaternion(m.quaternion);
        d.position.set(v.x + _off.x, v.y + _off.y, v.z + _off.z);
        d.quaternion.copy(m.quaternion);
      }
    } else d.position.set(v.dx0, v.dy, v.dz0);
  }

  /**
   * Two-player, watching: the other phone says this vehicle blew up, pushed the way (nx, nz). Returns true if it did
   * now, false if it already had, null if c is not one of these.
   */
  force(c, what, nx = 0, nz = 0) {
    const v = c && c._veh;
    if (!v || what !== 'wreck' || this.list[v.idx] !== v) return null;
    if (v.state !== 'drive') return false;
    this._wreck(v, nx, nz);
    return true;
  }

  /** Two-player: the turn has passed to this phone. A wreck still burning was the other player's. */
  disown() { for (const v of this.list) { if (v.state !== 'drive') v.ns = true; v.honks = 0; } }

  reset() {
    const M = materials();
    this.t = 0; this._err = 0;
    for (const v of this.list) {
      v.state = 'drive'; v.wt = 0; v.ns = false; v.cool = 0; v.honks = 0;  v.collider.ghost = false; v.hit = false; v.hitSpeed = 0;
      v.collider.broken = false;
      v.mesh.material = M.lambert; v.mesh.visible = true; v.mesh.rotation.set(0, 0, 0);
      if (v.geos) { if (v.crushed) { v.crushed.dispose(); v.crushed = null; } v.lod = 1; v.mesh.geometry = v.geos[1]; }
      if (v.driver) { v.dState = 'in'; v.driver.rotation.set(0, 0, 0); v.driver.geometry = v.sitGeo; }
      this._place(v, 0);
      this._write(v);
    }
  }
}
