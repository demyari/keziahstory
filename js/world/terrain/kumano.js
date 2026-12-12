// Japan: the north side of Mount Fuji, from the ash slopes down to Lake Kawaguchi (1.28; it replaced the Kumano rice
// bowl, all but the Toll Road, which is kept exactly as it was). Pure data (no THREE), deterministic.
//
// Layout (x east, z; downhill toward -Z):
//   the cone ...... the north-west of the map is the mountain's own flank: snow at the very top, then a huge open
//                   slope of black volcanic ash (the "sunabashiri", the sand run climbers run down), steep and fast
//   Osawa gully ... a deep ravine cut down the middle-west of the flank, opening into a fan of rubble lower down
//   the Toll Road . the expressway (1.26) comes over the top through a tunnel at x ~ 200, a toll plaza, the cliff
//                   (HIGHWAY below). Its ground is the old Kumano ground, copied height for height and blended in.
//   lava forest ... a band across the middle: old lava flows under pines, tongues of it standing a few metres proud
//                   with a steep front (a jump), the ground lumpy between them
//   hairpins ...... a mountain road that zig-zags down the east side, from the top edge to the village
//   tea fields .... rolling hills below the forest, tea bushes in rows round them
//   the village ... houses along the valley road; a knoll to the west with a shrine at its foot and a five-storey
//                   pagoda on top (Chureito), stairs and torii up to it
//   the railway ... the bullet train line across the bottom on an embankment 5 m high: a ramp for whatever comes down
//   the lake ...... Lake Kawaguchi along the bottom edge, a dark sand shore, a few wet paddies on the flats above it
import { resampleSpline, stampPolyline, stampDisc, polyToPoints, round1 } from './geom.js';
import { smoothstep, lerp, clamp, mulberry32, hashSeed } from './noise.js';
import { startArea, finishArea, flattenPad, flattenRect, site, edgeRim, F, G, N, CELL, X0, heightAtGrid, road } from './areaKit.js';
import { monotoneTable } from './build.js';

// Where the spots are (fixed, so other modules can know them without building the hill).
export const SITES = [
  { id: 'fjTea', name: 'Tea Fields', difficulty: 1, theme: 'tea', x: 330, z: 140, aim: { x: 250, z: -560 },
    description: 'Over the rolling tea, through the village and off the railway embankment.' },
  { id: 'fjAsh', name: 'Ash Run', difficulty: 2, theme: 'ash', x: -555, z: 880, aim: { x: -555, z: 200 },
    description: 'The open black flank of the mountain. Bounce down the ash, through the snow fences and the drums. Just speed.' },
  { id: 'fjSnow', name: 'Snowline', difficulty: 3, theme: 'snow', x: -690, z: 760, aim: { x: -600, z: 200 },
    description: 'Off the last of the snow, down the ash and into the lava forest at full tilt.' },
  { id: 'fjGully', name: 'Osawa Gully', difficulty: 4, theme: 'gully', x: -265, z: 760, aim: { x: -150, z: 120 },
    description: 'Drop into the great ravine down the side of Fuji. The walls keep her in. Mostly.' },
  // (1.26, the user's idea: start in a highway tunnel, through the traffic, smash the toll booth, off the cliff, down the hill)
  { id: 'kmHighway', name: 'Toll Road', difficulty: 2, theme: 'highway', highway: true, x: 200, z: 860, heading: 0,
    launch: { H: 2.5, L: 12, W: 4 }, roof: 8.5,         // (roof: HIGHWAY.tubeH, the tunnel's height over the road: the aim camera keeps under it)
    spotter: { x: 200, z: 615, up: 11 },                // (the hilltop view: on a pole at the cliff edge, looking up the road into the tunnel)
    description: 'In the expressway tunnel. Out into the traffic, straight through the toll booth, and over the edge.' },
  { id: 'fjLava', name: 'Lava Fields', difficulty: 3, theme: 'lava', x: 40, z: 470, aim: { x: 60, z: -300 },
    description: 'Through the old lava flows under the pines. Every tongue of rock is a jump.' },
  { id: 'fjHairpins', name: 'Hairpins', difficulty: 3, theme: 'road', road: true, x: 0, z: 0,
    description: 'Start on the mountain road. See how many hairpins she takes before the forest does.' },
  { id: 'fjPagoda', name: 'Chureito Pagoda', difficulty: 2, theme: 'pagoda', x: -560, z: -265, aim: { x: -520, z: -760 },
    description: 'From the pagoda on the knoll, Fuji at your back: down past the shrine and into the village.' },
];

// The expressway (1.26): x of the straight down from the top edge; z of the tunnel mouth, the toll plaza and where the
// road starts to bend east; the road's half width and where the cars drive either side of the middle (the Toll Road
// tyre starts on the middle line, between them); the second tunnel's mouth (x). The road falls 16 % through the tunnel (a
// game's road: steep enough for a tyre to get going), easing to 7 % through the plaza.
export const HIGHWAY = { x: 200, top: 1022, portalZ: 780, plazaZ: 664, bendZ: 640, hw: 7.5, lane: 3.6, portal2X: 412, tubeHW: 8.5, tubeH: 8.5 };

// The Toll Road's ground: the old Kumano hill there, kept as it was (the rectangle, blended into the new hill over BLEND m)
export const TOLL_KEEP = { x0: 90, x1: 560, z0: 520, blend: 90 };

// the old Kumano north hill (1.26), along s = z + bowl(x): [s, height]; only used inside TOLL_KEEP
const OLD_PROFILE = [
  [-1100, 3], [-470, 3], [-420, 6], [-360, 14], [-280, 30], [-160, 58], [-20, 92], [120, 128], [260, 163],
  [400, 198], [520, 228], [620, 252], [720, 268], [800, 272], [900, 262], [1100, 248], [1500, 240],
];
// the new hill's fall from top to bottom, down the middle: [z, height]. Stepped, like Awhitu's: steep faces between
// benches. Shore and paddy flats; the village bench; the tea face; the tea bench; the forest face; the lava bench; the
// big face under the Toll Road's cliff; the upper slopes (matching the old ground at the Toll Road's edge).
const PROFILE = [
  [-1100, -9], [-800, -6], [-740, -1.6], [-705, 1.8], [-640, 4], [-520, 6.5], [-440, 9], [-330, 13],
  [-280, 22], [-215, 41],                   // the tea face
  [-160, 46], [-30, 60],                    // the tea bench
  [30, 76], [110, 103],                     // the forest face
  [170, 112], [330, 130],                   // the lava bench
  [420, 166], [520, 200],                   // the big face
  [600, 218], [700, 238], [860, 262], [1100, 286],
];
// the lake shore: how far up the hill it reaches at x
const shoreZ = (x) => -722 + 26 * Math.sin(x / 230 + 0.4) + 12 * Math.sin(x / 97);
// the railway: its line across the bottom and the height of the track
export const RAIL = { z: (x) => -548 + 22 * Math.sin(x / 410 + 0.3), y: 11.5, hw: 4.5, side: 1.6 };
// the station on the embankment: its platform stands `up` over the track along the uphill side from x0 to x1, w wide
// (props/railway.js draws the track, the masts and wires, the platform's canopy and the station house behind it)
export const STATION = { x0: 110, x1: 300, w: 9, up: 0.9, name: 'Fujiyoshida station' };
// level ground for the set pieces (props/kits.js layoutKumano fills them): [type, name, x, z, half width, half depth, yaw]
const PADS = [
  ['festival', 'Summer festival', -90, -462, 42, 24, 0],
  ['onsen', 'Onsen ryokan', 525, -205, 24, 17, 0.3],
  ['gasStation', 'Petrol station', 690, -350, 16, 11, 0],
  ['brewery', 'Sake brewery', -420, -472, 26, 15, 0],
  ['funPark', 'Fuji fun park', 430, -462, 50, 26, 0],
  ['teaFactory', 'Tea factory', -60, -95, 18, 12, 0.2],
  ['skiLodge', 'Ski lodge', -800, 640, 14, 10, 0.5],
];
// the gully down the flank: control points (top to bottom); it carries on as a dry stream bed to the village
const GULLY = [{ x: -300, z: 1060 }, { x: -285, z: 900 }, { x: -262, z: 740 }, { x: -225, z: 590 }, { x: -190, z: 440 }, { x: -150, z: 300 },
  { x: -130, z: 170 }, { x: -150, z: 40 }, { x: -200, z: -100 }, { x: -230, z: -260 }, { x: -260, z: -380 }];
// valleys down the fall line (the ridges between them are what is left): control points, depth, half width
const VALLEYS = [
  { pts: [{ x: -860, z: 560 }, { x: -820, z: 380 }, { x: -760, z: 200 }, { x: -800, z: 20 }, { x: -860, z: -160 }, { x: -840, z: -380 }], D: 16, W: 75 },
  { pts: [{ x: 40, z: 470 }, { x: 10, z: 330 }, { x: 60, z: 180 }, { x: 30, z: 40 }, { x: 70, z: -120 }, { x: 40, z: -300 }, { x: 60, z: -400 }], D: 14, W: 62 },
  { pts: [{ x: 560, z: 470 }, { x: 500, z: 330 }, { x: 470, z: 170 }, { x: 520, z: 10 }, { x: 470, z: -160 }, { x: 430, z: -400 }], D: 18, W: 70 },
];
// hills that stand up out of the slope: [x, z, radius, height]
const HILLS = [[260, -110, 95, 24], [560, -70, 80, 18], [-420, -140, 90, 22], [760, -260, 110, 30], [-120, 230, 70, 10]];
// tongues of old lava on the lava bench: [x, z top, z front, half width, thickness]
const LAVA = [[-700, 330, 175, 48, 5], [-330, 340, 150, 40, 4.5], [-20, 330, 165, 44, 5], [180, 330, 150, 40, 5.5], [360, 320, 160, 36, 4], [640, 330, 170, 46, 5]];
// the cinder cone on the lava bench, its crater breached on the downhill side (a tyre drops in, goes round, and out)
export const CINDER = { x: -520, z: 470, r: 130, up: 46, crater: 44, deep: 24, breach: Math.PI };
// the knoll with the pagoda (and the shrine at its foot)
const KNOLL = { x: -560, z: -270, r: 85, up: 34 };

// Fuji itself beyond the map: the same concave cone as the flank on the map, on up to a summit with a crater
// north-west of the map (the land ring to the horizon is drawn from this, world/areas.js look.outer)
export const SUMMIT = { x: -1500, z: 1900 };
export function fujiOuter(x, z) {
  const ds = Math.hypot(x - SUMMIT.x, z - SUMMIT.z);
  const base = z < 1100 ? 286 - Math.max(0, 1100 - z) * 0.2 : 286 + (z - 1100) * 0.12;
  const crater = 60 * (1 - smoothstep(0, 140, ds));
  return base + Math.max(0, 1900 - Math.max(ds, 110)) ** 1.6 * 0.0042 - 20 - crater;
}

// the far land's colour (world/areas.js look.ring.color): on the mountain, black ash and then snow up top; null elsewhere
export function fujiFarColor(x, z, y, n2) {
  const ds = Math.hypot(x - SUMMIT.x, z - SUMMIT.z), on = 1 - smoothstep(1500, 2100, ds);
  if (on <= 0.5) return null;
  const snowAt = 560 + 90 * n2.noise(x / 300, z / 300);
  return y > snowAt ? 0xe6eaee : y > 300 + 60 * n2.noise(x / 200 + 3, z / 200) ? 0x302b2a : 0x34452a;
}

export function buildKumano(seed) {
  const A = startArea(seed);
  const { h, flags, grid, n2, features } = A;
  const prof = monotoneTable(PROFILE, -1100, 1100, 1);
  const P = (z) => { const q = clamp(z + 1100, 0, 2199.001), k = q | 0; return prof[k] + (prof[k + 1] - prof[k]) * (q - k); };
  const oldProf = monotoneTable(OLD_PROFILE, -1100, 1500, 1);
  const OP = (s) => { const q = clamp(s + 1100, 0, 2599.001), k = q | 0; return oldProf[k] + (oldProf[k + 1] - oldProf[k]) * (q - k); };
  // the old Kumano hill at (x, z), as it was in 1.26 (only its northern part matters: the Toll Road is up there)
  const oldHill = (x, z) => {
    const ax = Math.abs(x);
    const inBowl = 1 - smoothstep(170, 250, ax + 30 * n2.noise(x / 120, z / 120 + 2));
    const flank = smoothstep(-470, -400, z) * (1 - smoothstep(-160, -60, z)) * (1 - smoothstep(820, 900, ax));
    const calm = 1 - 0.8 * Math.max(inBowl, flank);
    const warp = 24 * calm * n2.fbm(x / 260, z / 260, 2);
    const s = z + (-150 * Math.exp(-((x / 330) ** 2))) + warp;
    const spur = 70 * smoothstep(360, 640, ax) * smoothstep(-470, 60, z) * (1 - 0.35 * smoothstep(700, 1000, ax));
    let north = OP(s) + spur;
    north += calm * (4 + 10 * smoothstep(40, 200, north)) * n2.fbm(x / 140 + 3.1, z / 140, 3);
    return north;
  };
  const T = TOLL_KEEP;
  const keep = (x, z) => {
    const dx = Math.max(T.x0 - x, 0, x - T.x1), dz = Math.max(T.z0 - z, 0);
    return 1 - smoothstep(0, T.blend, Math.hypot(dx, dz));
  };
  // ---------- 1. the hill ----------
  const cone = new Float32Array(N * N), lavaM = new Float32Array(N * N), teaM = new Float32Array(N * N);
  for (let j = 0; j < N; j++) {
    const z = X0 + j * CELL;
    for (let i = 0; i < N; i++) {
      const x = X0 + i * CELL, k = j * N + i;
      // the steps wander across the hill (a face is never a straight line), and the shore with them near the bottom
      const sh = (shoreZ(x) + 722) * (1 - smoothstep(-560, -440, z));
      const wob = 34 * n2.fbm(x / 300 + 9, 1.3, 2) * smoothstep(-460, -330, z);
      let hh = P(z - sh + wob);
      // the mountain's own flank in the north-west: concave like a real volcano (steepest high up), rising to the snow.
      // Its contours are arcs round a summit off the map, and the ash is ribbed by the rain straight down it.
      const ds = Math.hypot(x + 1500, z - 1900), cn = smoothstep(200, -700, x) * smoothstep(220, 820, z);
      cone[k] = cn;
      const rib = 3.2 * Math.abs(Math.sin(Math.atan2(x + 1500, z - 1900) * 60 + 2 * n2.noise(x / 90, z / 90)));
      hh += cn * (Math.max(0, 1900 - ds) ** 1.6 * 0.0042 - 20 + rib);
      // the eastern ridge the hairpins come down
      hh += 34 * smoothstep(600, 880, x) * smoothstep(-380, 150, z) * (1 - 0.4 * smoothstep(760, 1020, z));
      // rolling ground everywhere but the lake and the flats (less on the ash: it is a smooth run)
      const calm = smoothstep(-480, -330, z) * (1 - 0.7 * cn);
      hh += calm * (9 * n2.fbm(x / 210, z / 210 + 4, 3) + 2.2 * n2.fbm(x / 55 + 2, z / 55, 2));
      // tea fields: the tea bench and face, rolled into low round humps
      const tea = smoothstep(-300, -230, z) * (1 - smoothstep(110, 170, z));
      teaM[k] = tea;
      hh += tea * 3.5 * n2.fbm(x / 110 + 7, z / 110, 2);
      // the lava bench: lumpy, a metre or so, between the tongues
      const band = smoothstep(120, 180, z) * (1 - smoothstep(330, 400, z));
      const lump = 1 - Math.abs(n2.noise(x / 22 + 3, z / 22 - 1));
      hh += band * (1 - cn * 0.7) * 1.6 * lump * lump;
      // hills, the knoll
      for (let q = 0; q < HILLS.length; q++) { const [hx, hz, hr, hu] = HILLS[q], d2 = ((x - hx) ** 2 + (z - hz) ** 2) / (hr * hr); if (d2 < 6) hh += hu * Math.exp(-d2 * 1.4); }
      const dk = Math.hypot(x - KNOLL.x, z - KNOLL.z);
      hh += KNOLL.up * Math.exp(-((dk / KNOLL.r) ** 2) * 1.6);
      // the cinder cone: a steep cone with a crater, the crater's rim broken on the downhill side
      const C = CINDER, dc = Math.hypot(x - C.x, z - C.z);
      if (dc < C.r * 1.3) {
        const base = dc < C.crater ? C.up - C.deep * (1 - (dc / C.crater) ** 2) : C.up * (1 - smoothstep(C.crater, C.r * 1.25, dc)) ** 1.3;
        const path = (C.up - C.deep) * (1 - smoothstep(C.crater, C.r * 1.25, dc));          // (the breach: crater floor out to the slope)
        const wedge = smoothstep(0.88, 0.97, Math.cos(Math.atan2(x - C.x, z - C.z) - C.breach));
        hh += lerp(base, Math.min(base, path), wedge);
      }
      // the Toll Road's ground, kept
      const kp = keep(x, z);
      if (kp > 0) hh = lerp(hh, oldHill(x, z), kp);
      h[k] = hh;
    }
  }
  // valleys: smooth V-shaped, deepest in the middle of their length, faded out at both ends (and kept off the Toll Road)
  for (const V of VALLEYS) {
    const pl = resampleSpline(V.pts, 4), L = pl.length;
    stampPolyline(grid, pl, V.W, (idx, d, t) => {
      const x = X0 + (idx % N) * CELL, z = X0 + Math.floor(idx / N) * CELL;
      const u = t / L, D = V.D * smoothstep(0, 0.18, u) * (1 - smoothstep(0.82, 1, u)) * (1 - keep(x, z));
      const q = d / V.W, cut = D * (1 - q * q) ** 2;
      if (cut > 0.01) h[idx] -= cut;
    });
    features.push({ type: 'valley', points: polyToPoints(pl, 4), width: V.W * 2 });
  }
  // tongues of lava: a domed top a few metres proud of the slope, a rounded steep front (where a tyre takes off)
  for (const [lx, zt, zf, hw, th] of LAVA) {
    for (let j = 0; j < N; j++) {
      const z = X0 + j * CELL;
      if (z > zt + 30 || z < zf - hw) continue;
      for (let i = 0; i < N; i++) {
        const x = X0 + i * CELL, k = j * N + i;
        if (keep(x, z) > 0.01) continue;
        const cx = lx + 16 * Math.sin(z / 41 + lx) + 7 * n2.noise(lx / 50, z / 35);
        const W = hw * (0.75 + 0.35 * smoothstep(zt, zf + hw, z)) * (1 + 0.15 * n2.noise(z / 30, lx));   // (spreads toward its front)
        // how far outside the tongue's outline: its sides, and a round front
        const ax = Math.abs(x - cx), cap = zf + W;
        const out = z < cap ? Math.hypot(ax, cap - z) - W : ax - W;
        if (out > 3) continue;
        const top = 1 - smoothstep(zt - 40, zt + 30, z);                     // (the top of the tongue melts into the slope)
        const dome = 0.8 + 0.2 * (1 - Math.min(1, ax / W) ** 2);
        const edge = smoothstep(2, -3, out);                                  // (a 5 m edge: steep, a jump off the front)
        const up = th * dome * edge * top;
        if (up > 0.05) { h[k] += up; lavaM[k] = Math.max(lavaM[k], edge * top); }
      }
    }
  }
  // the gully: a deep ravine down the flank, steep walls, a rounded floor; deepest high up, then a dry stream bed
  const gully = resampleSpline(GULLY, 4);
  const GL = gully.length;
  stampPolyline(grid, gully, 70, (idx, d, t) => {
    const u = t / GL;
    const depth = (22 * (1 - smoothstep(0.35, 0.6, u)) + 6) * smoothstep(0, 0.05, u) * (1 - smoothstep(0.92, 1, u)), W = 36 + 20 * smoothstep(0, 0.5, u) - 14 * smoothstep(0.55, 0.8, u);
    const cut = depth * (1 - smoothstep(W * 0.3, W, d) ** 1.5);
    if (cut > 0.01) h[idx] -= cut;
    if (d < W * 0.45 && u > 0.12 && u < 0.6) flags[idx] |= F.ROCK;              // (rubble down the floor)
  });
  features.push({ type: 'gully', name: 'Osawa Gully', points: polyToPoints(gully, 3), width: 60 });
  // across the gully: concrete check dams (sabo dams, as down the real Osawa), and lower down a footbridge over the stream bed
  const across = (u, half) => {
    const q = Math.max(1, Math.min(gully.n - 2, Math.round(u * (gully.n - 1)))), dx = gully.x[q + 1] - gully.x[q - 1], dz = gully.z[q + 1] - gully.z[q - 1], L = Math.hypot(dx, dz) || 1;
    const nx = -dz / L, nz = dx / L, x = gully.x[q], z = gully.z[q];
    return [{ x: round1(x - nx * half), z: round1(z - nz * half) }, { x: round1(x + nx * half), z: round1(z + nz * half) }];
  };
  for (const u of [0.33, 0.44, 0.55]) features.push({ type: 'saboDam', name: 'Sabo dam', pts: across(u, 30 + 22 * u) });
  { const [b0, b1] = across(0.74, 27); features.push({ type: 'bridge', name: 'Osawa footbridge', x0: b0.x, z0: b0.z, x1: b1.x, z1: b1.z }); }
  // the crater of the cinder cone: a camp on its floor
  features.push({ type: 'craterCamp', name: 'Crater camp', x: CINDER.x, z: CINDER.z, r: round1(CINDER.crater * 0.62) });
  // the knoll's top: a level pad for the pagoda
  const pagodaY = flattenPad(h, grid, { x: KNOLL.x, z: KNOLL.z + 28 }, 10, 12);
  features.push({ type: 'pagodaSite', name: 'Chureito Pagoda', x: KNOLL.x, z: KNOLL.z + 28, y: round1(pagodaY), yaw: 0.3 });
  // hills round the edge (the lake runs out to the bottom edge)
  edgeRim(A, { keep: (x, z) => smoothstep(-620, -520, z) });
  // ---------- 2. the railway: a level embankment across the bottom, steep sides ----------
  const railCtrl = [];
  for (let x = -1100; x <= 1100; x += 100) railCtrl.push({ x, z: RAIL.z(x) });
  const rail = resampleSpline(railCtrl, 4);
  stampPolyline(grid, rail, RAIL.hw + 16, (idx, d) => {
    const top = RAIL.y, cur = h[idx];
    if (d < RAIL.hw) { h[idx] = top; flags[idx] |= F.GRAVEL; return; }
    const side = top - (d - RAIL.hw) * RAIL.side;                       // (1:0.6 sides: steep, a ramp)
    if (cur < side) h[idx] = side; else if (cur > top) h[idx] = lerp(top, cur, smoothstep(RAIL.hw, RAIL.hw + 12, d));
  });
  // the station: the embankment widened on the uphill side into a platform a little over the rails, its far side as steep
  // as the embankment's (a tyre coming down the hill takes off from it, onto the platform or over it)
  { const S = STATION, top = RAIL.y + S.up;
    stampPolyline(grid, rail, RAIL.hw + S.w + 16, (idx, d) => {
      const x = X0 + (idx % N) * CELL, z = X0 + Math.floor(idx / N) * CELL;
      if (x < S.x0 - 12 || x > S.x1 + 12 || z < RAIL.z(x) || d < RAIL.hw) return;
      const k = smoothstep(S.x0 - 12, S.x0, x) * (1 - smoothstep(S.x1, S.x1 + 12, x));      // (it ramps down at the two ends)
      const edge = RAIL.hw + S.w * k;
      if (d < edge) { h[idx] = lerp(RAIL.y, top, smoothstep(RAIL.hw, RAIL.hw + 1.2, d) * k); flags[idx] |= F.SEALED; return; }
      const side = RAIL.y + S.up * k - (d - edge) * RAIL.side;
      if (h[idx] < side) h[idx] = side;
    });
    features.push({ type: 'station', name: S.name, x0: S.x0, x1: S.x1, w: S.w, y: round1(top), hw: RAIL.hw }); }
  features.push({ type: 'railway', name: 'Shinkansen', points: polyToPoints(rail, 2), y: RAIL.y, hw: RAIL.hw });
  // ---------- 3. roads ----------
  const valley = [];
  for (let x = -1080; x <= 1080; x += 60) valley.push({ x, z: -372 + 16 * Math.sin(x / 190) });
  const valleyRoad = road(A, valley, true, resampleSpline);
  features.push({ type: 'road', name: 'Valley road', surface: 'sealed', points: polyToPoints(valleyRoad, 2), width: 6.4 });
  const lake = [];
  for (let x = -1080; x <= 1080; x += 60) lake.push({ x, z: shoreZ(x) + 42 });
  const lakeRoad = road(A, lake, true, resampleSpline);
  features.push({ type: 'road', name: 'Lakeside road', surface: 'sealed', points: polyToPoints(lakeRoad, 2), width: 6.4 });
  // the hairpins: from the top edge down the eastern ridge to the village
  const hp = [
    { x: 880, z: 1060 }, { x: 860, z: 940 }, { x: 760, z: 880 }, { x: 680, z: 820 }, { x: 740, z: 740 }, { x: 860, z: 700 },
    { x: 880, z: 610 }, { x: 760, z: 560 }, { x: 660, z: 500 }, { x: 700, z: 420 }, { x: 830, z: 370 }, { x: 860, z: 280 },
    { x: 740, z: 220 }, { x: 640, z: 160 }, { x: 680, z: 80 }, { x: 800, z: 20 }, { x: 820, z: -80 }, { x: 720, z: -160 },
    { x: 620, z: -240 }, { x: 600, z: -330 }, { x: 610, z: valley[28].z },
  ];
  const hpRoad = road(A, hp, true, resampleSpline);
  features.push({ type: 'road', name: 'Fuji hairpins', surface: 'sealed', points: polyToPoints(hpRoad, 2), width: 6.4 });
  // the stairs and the shrine path up the knoll, under the torii
  // (laid on the knoll, not cut into it, like the climbers' trail: a cut bench kinked the Pagoda run where it crossed)
  const stairs = resampleSpline([{ x: -600, z: valley[8].z + 6 }, { x: -592, z: -330 }, { x: -580, z: -305 }, { x: -566, z: -282 }], 4);
  stampPolyline(grid, stairs, 2.2, (idx) => { flags[idx] |= F.GRAVEL; });
  A.roads.gravel.push(stairs);
  features.push({ type: 'road', name: 'Shrine path', surface: 'gravel', points: polyToPoints(stairs, 2), width: 4.2, cars: 0 });
  // the expressway: built to its own grades (a road() follows the hill)
  // the climbers' trail up the ash (the Yoshida trail), zig-zagging between the gully and the cinder cone, a mountain hut
  // at its corners (each one a station: drinks, gas bottles, drums of fuel, a vending machine, climbers resting)
  const trailCtrl = [{ x: -372, z: 618 }];
  for (let k = 0, z = 640; z < 930; k++, z += 52) trailCtrl.push({ x: k % 2 ? -338 : -446, z });
  // (a footpath marked out on the ash, not a road cut into it: a bench carved across a 30-degree slope left a 2 m bank
  // that stopped a tyre dead and kinked every run that crossed it)
  const trail = resampleSpline(trailCtrl, 4);
  stampPolyline(grid, trail, 2.2, (idx) => { flags[idx] |= F.GRAVEL; });
  A.roads.gravel.push(trail);
  features.push({ type: 'road', name: 'Yoshida trail', surface: 'gravel', points: polyToPoints(trail, 2), width: 4, cars: 0 });               // (a footpath: no farmer drives it)
  const huts = [];
  for (let k = 1; k < trailCtrl.length - 1; k += 1) {
    if (k % 2 === 0) continue;
    const c = trailCtrl[k], side = c.x < -400 ? -1 : 1, hx = c.x + side * 15, hz = c.z;
    const y = flattenRect(h, grid, { x: hx, z: hz }, 6, 4.5, 0, 7);
    huts.push({ x: round1(hx), z: round1(hz), y: round1(y), yaw: side > 0 ? -Math.PI / 2 : Math.PI / 2, w: 9, d: 6, name: `${['6th', '7th', '8th', '9th'][huts.length] || 'Top'} station hut` });
  }
  features.push({ type: 'huts', name: 'Mountain huts', huts });
  const mown = buildHighway(A);           // (the slope below the cliff: mown grass, so a landing keeps its way)
  // (the railway's banks too: steep enough to read as bare rock otherwise, and a railway bank is kept mown)
  stampPolyline(grid, rail, RAIL.hw + STATION.w + 16, (idx) => { mown[idx] = 1; });
  // ---------- 4. places ----------
  const torii = [];
  for (let k = 0; k < 4; k++) {
    const q = Math.min(stairs.n - 2, Math.round((k + 1) / 5 * (stairs.n - 1)));
    const yaw = Math.atan2(-(stairs.x[q + 1] - stairs.x[q]), -(stairs.z[q + 1] - stairs.z[q]));
    torii.push({ x: round1(stairs.x[q]), z: round1(stairs.z[q]), yaw: Math.round(yaw * 1000) / 1000 });
  }
  features.push({ type: 'toriiRow', name: 'Torii path', gates: torii });
  // the shrine beside the foot of the stairs, looking up its torii path to the pagoda
  const shrine = { x: -630, z: -352 };
  const shrineY = flattenPad(h, grid, shrine, 12, 10);
  stampDisc(grid, shrine.x, shrine.z, 11, (idx) => { flags[idx] |= F.SHELL; });
  const shYaw = Math.round(Math.atan2(torii[0].x - shrine.x, torii[0].z - shrine.z) * 1000) / 1000;
  features.push({ type: 'shrineSite', name: 'Arakura Shrine', x: shrine.x, z: shrine.z, y: round1(shrineY), yaw: shYaw });
  // the village along the valley road
  const houses = [];
  const rnd = mulberry32(hashSeed(seed, 31));
  for (let q = 4; q < valleyRoad.n - 4; q += 3) {
    const x = valleyRoad.x[q], z = valleyRoad.z[q];
    if (x < -470 || x > 560) continue;
    if (rnd() < 0.4) continue;
    const dx = valleyRoad.x[q + 1] - valleyRoad.x[q - 1], dz = valleyRoad.z[q + 1] - valleyRoad.z[q - 1], L = Math.hypot(dx, dz);
    const side = rnd() < 0.55 ? 1 : -1, off = 15 + rnd() * 6;
    const hx = x - (dz / L) * off * side, hz = z + (dx / L) * off * side;
    if (houses.some((o) => Math.hypot(o.x - hx, o.z - hz) < 22)) continue;
    const yaw = Math.atan2(dx, dz) + Math.PI / 2 + (side < 0 ? Math.PI : 0);
    const w = 9 + rnd() * 4, d = 7 + rnd() * 3;
    const y = flattenRect(h, grid, { x: hx, z: hz }, w / 2 + 2, d / 2 + 2, yaw, 6);
    houses.push({ x: round1(hx), z: round1(hz), y: round1(y), yaw: Math.round(yaw * 1000) / 1000, w: round1(w), d: round1(d), kind: rnd() < 0.25 ? 'thatch' : 'tile' });
  }
  features.push({ type: 'village', name: 'Fujiyoshida', houses });
  // the set pieces' level ground (sealed: a yard, a forecourt, a festival ground)
  for (const [type, name, x, z, hw, hd, yaw] of PADS) {
    const y = flattenRect(h, grid, { x, z }, hw, hd, yaw, 10);
    if (type !== 'skiLodge') stampDisc(grid, x, z, Math.hypot(hw, hd), (idx) => {
      const i = idx % N, j = (idx / N) | 0, dx = X0 + i * CELL - x, dz = X0 + j * CELL - z, c = Math.cos(yaw), sn = Math.sin(yaw);
      if (Math.abs(dx * c - dz * sn) <= hw - 1 && Math.abs(dx * sn + dz * c) <= hd - 1) flags[idx] |= type === 'festival' || type === 'teaFactory' ? F.GRAVEL : F.SEALED;
    });
    features.push({ type, name, x, z, y: round1(y), hw, hd, yaw });
  }
  // the fireworks launch site on the lake shore (the summer festival's display goes up over the water)
  { const fx = 330, fz = round1(shoreZ(330) + 14); features.push({ type: 'fireworksSite', name: 'Fireworks launch site', x: fx, z: fz, hw: 34, hd: 6, yaw: 0 }); }
  // wet paddies on the flats between the railway and the lake road
  const wet = (x, z, hh) => {
    if (hh < 3.2 || hh > 10 || z > RAIL.z(x) - 22 || z < shoreZ(x) + 60 || Math.abs(x) > 900) return false;
    const fx = Math.floor((x + 1100) / 34), fz = Math.floor((z + 1100) / 22);
    const u = (x + 1100) / 34 - fx, v = (z + 1100) / 22 - fz;
    if (u < 0.08 || u > 0.92 || v < 0.1 || v > 0.9) return false;
    return ((((fx * 73856093) ^ (fz * 19349663) ^ 0x5bd1e995) >>> 0) % 1000) < 480;
  };
  for (let j = 2; j < N - 2; j++) {
    const z = X0 + j * CELL;
    for (let i = 2; i < N - 2; i++) {
      const k = j * N + i, x = X0 + i * CELL;
      if (!wet(x, z, h[k])) continue;
      const d = Math.max(Math.abs(h[k + 1] - h[k]), Math.abs(h[k - 1] - h[k]), Math.abs(h[k + N] - h[k]), Math.abs(h[k - N] - h[k]));
      if (d < 0.25) flags[k] |= F.PADDY;
    }
  }
  // bamboo by the village, pine forest over the lava
  for (const b of [{ x: -260, z: -300, r: 55 }, { x: 420, z: -300, r: 50 }]) {
    stampDisc(grid, b.x, b.z, b.r + 12, (idx, d) => { if (d < b.r + 10 * n2.noise(idx * 0.0009, d / 14)) flags[idx] |= F.SCRUB; });
    features.push({ type: 'bamboo', name: 'Bamboo grove', x: b.x, z: b.z, r: b.r });
  }
  features.push({ type: 'lake', name: 'Lake Kawaguchi', z: -722 });
  // ---------- 5. launch spots ----------
  const sites = [];
  for (const d of SITES) {
    if (d.highway) { sites.push(site(h, d)); continue; }
    if (d.road) {
      // the point on the hairpins, well up, with the longest clear view along it, already going down
      let best = -Infinity, pick = null;
      for (let q = 30; q < hpRoad.n - 12; q++) {
        const y = heightAtGrid(h, hpRoad.x[q], hpRoad.z[q]);
        if (y < 170 || y > 250) continue;
        const qx = hpRoad.x[q - 3], qz = hpRoad.z[q - 3];
        if (heightAtGrid(h, qx, qz) < y + 0.5) continue;                     // (heading down the road)
        const sc = y * 0.01 + Math.hypot(hpRoad.x[q + 8] - hpRoad.x[q], hpRoad.z[q + 8] - hpRoad.z[q]) * 0.02;
        if (sc > best) { best = sc; pick = q; }
      }
      const q = pick || 60;
      const hd = Math.atan2(-(hpRoad.x[q + 3] - hpRoad.x[q]), -(hpRoad.z[q + 3] - hpRoad.z[q]));
      sites.push(site(h, { ...d, x: hpRoad.x[q], z: hpRoad.z[q], heading: hd }));
      continue;
    }
    flattenPad(h, grid, { x: d.x, z: d.z }, 6, 9);
    sites.push(site(h, d));
  }
  // ---------- 5b. jumps built into the hill: a kicker on every open slope (world/ramps.js areaRampDefs) ----------
  placeKickers(A, sites, cone, lavaM, seed);
  // ---------- 6. ground ----------
  const out = finishArea(A, {
    sites, roads: A.roads, waters: [], paddies: true, paddocks: [],
    classify(idx, x, z, hh, sl) {
      if (mown[idx]) return G.pasture;
      const c = cone[idx];
      if (c > 0.3 && hh > 300 + 14 * n2.noise(x / 40, z / 40)) return G.shell;    // the snow
      if (c > 0.25 && hh > 205 + 30 * n2.noise(x / 90, z / 90)) return G.ash;        // the ash: loose scoria, fast
      if (sl > 0.9) return G.rock;
      if (lavaM[idx] > 0.5) return G.rock;                                           // the lava tongues
      if (hh < 2.6 && z < shoreZ(x) + 30) return G.sand;                             // the shore
      if (teaM[idx] > 0.6 && hh > 14) return G.pasture;                              // tea
      if (hh < 16) return G.pasture;                                                 // the flats, the village
      return G.longGrass;                                                            // forest floor
    },
  });
  out.areaData = { cone, lava: lavaM, tea: teaM };
  return out;
}

/**
 * The expressway and its two tunnels, cut into the hill (h) after the other roads. The road's height is designed, not
 * taken from the hill: 16 % down from the top edge through the tunnel, easing to 7 % through the plaza, then
 * 2.5 % down round the bend into the second tunnel. In a tunnel the ground is cut to the road across the tube's width
 * and left as it was beside it (the tube is drawn over the cut, and a lid at the old ground's height over that:
 * props/highway.js); in the open the sides blend back to the hill as a road's do. Straight on from the bend the ground
 * falls away in a cliff. Pushes the road (sealed, for the cars) and a 'highway' feature with what props/highway.js
 * needs to draw it. Returns where the slope below the cliff is (1 per grid point), mown grass.
 */
function buildHighway(A) {
  const { h, grid, flags, features } = A;
  const W = HIGHWAY, X = W.x;
  const ctrl = [
    { x: X, z: W.top }, { x: X, z: 960 }, { x: X, z: 900 }, { x: X, z: 840 }, { x: X, z: W.portalZ }, { x: X, z: 720 }, { x: X, z: W.plazaZ },
    { x: X + 1, z: W.bendZ }, { x: X + 6, z: 622 }, { x: X + 20, z: 608 }, { x: X + 44, z: 600 }, { x: X + 80, z: 597 }, { x: X + 120, z: 597 },
    { x: X + 160, z: 597 }, { x: W.portal2X, z: 597 }, { x: W.portal2X + 30, z: 597 }, { x: W.portal2X + 70, z: 597 },
  ];
  const pl = resampleSpline(ctrl, 4);
  const n = pl.n;
  // the designed height at each sample: by z down the straight, then by distance along the road from the bend
  let sBend = 0;
  for (let k = 0; k < n; k++) if (pl.z[k] >= W.bendZ) sBend = pl.s[k];
  const yAt = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const z = pl.z[k];
    const u = Math.min(70, z - 690);            // (7 % through the plaza, steepening over 70 m to 16 %, then 16 % on up)
    yAt[k] = pl.s[k] > sBend ? 235 - 0.025 * (pl.s[k] - sBend)
      : z < 690 ? 238.5 - 0.07 * (690 - Math.max(W.bendZ, z))
      : 238.5 + 0.07 * u + (0.09 / 140) * u * u + 0.16 * Math.max(0, z - 760);
  }
  const step = pl.length / (n - 1);
  const yOf = (t) => { const q = clamp(t / step, 0, n - 1.001), k = q | 0; return lerp(yAt[k], yAt[k + 1], q - k); };
  const inTube = (x, z, t) => (t <= sBend && z > W.portalZ) || (t > sBend && x > W.portal2X);
  // the old ground along it, for the lids over the tunnels (before anything is cut)
  const pts = [];
  for (let k = 0; k < n; k += 2) {
    const x = pl.x[k], z = pl.z[k], k1 = Math.min(n - 1, k + 1), dx = pl.x[k1] - pl.x[Math.max(0, k - 1)], dz = pl.z[k1] - pl.z[Math.max(0, k - 1)], L = Math.hypot(dx, dz) || 1;
    const nx = -dz / L, nz = dx / L, e = W.tubeHW + 3;
    pts.push({ x: round1(x), z: round1(z), y: round1(yAt[k]), t: inTube(x, z, pl.s[k]) ? 1 : 0, s: round1(pl.s[k]),
      top: [round1(heightAtGrid(h, x + nx * e, z + nz * e)), round1(heightAtGrid(h, x, z)), round1(heightAtGrid(h, x - nx * e, z - nz * e))] });
  }
  const end2 = W.portal2X + 28;                  // (past this the second tunnel is only a hole the cars go into: no cut)
  const HW = W.hw, SH = 10;
  stampPolyline(grid, pl, W.tubeHW + SH, (idx, d, t) => {
    const x = X0 + (idx % N) * CELL, z = X0 + Math.floor(idx / N) * CELL, y = yOf(t);
    if (inTube(x, z, t)) {
      if (t > sBend && x > end2) return;
      if (d < W.tubeHW) { h[idx] = y; flags[idx] |= F.SEALED; }         // (the walkways too: no grass in a tunnel)
      return;
    }
    if (d < HW + 0.5) { h[idx] = y + 0.06 * (1 - Math.min(1, (d / HW) ** 2)); if (d < HW) flags[idx] |= F.SEALED; }
    else h[idx] = lerp(y, h[idx], smoothstep(HW + 0.5, HW + SH, d));
  });
  pl.heights = yAt;
  A.roads.sealed.push(pl);
  // the cliff: on the outside of the bend, past a strip for the guard rail, the ground drops away 14 m to a slope
  // (22 %, a little gentler than the hill below, so that it runs into the hill without leaving a hollow where it meets
  // it) that carries a tyre on down; never above the hill, and the cut fades out at its far edge and at its two ends
  const RAIL = HW + 2.2, CR = RAIL + 90, mown = new Uint8Array(N * N);
  const c0 = sBend - 8, c1 = sBend + 70;
  const k0 = pl.s.findIndex((s) => s >= c0), k1 = pl.s.findIndex((s) => s >= c1);
  // (measured from the whole road, so that only the outside of the bend itself is cut, not the road on past it)
  stampPolyline(grid, pl, CR, (idx, d, t, side) => {
    if (side !== 1 || t < c0 || t > c1 || d < RAIL + 0.6) return;
    const y = yOf(t) - 14 - 0.22 * (d - RAIL - 0.6);
    const w = smoothstep(c0, c0 + 6, t) * (1 - smoothstep(c1 - 24, c1, t)) * (1 - smoothstep(CR - 24, CR, d));
    if (y < h[idx] && w > 0.3) mown[idx] = 1;
    h[idx] = Math.min(h[idx], lerp(h[idx], y, w));
  });
  // the guard rail along the cliff edge, every 4 m (props/highway.js puts the rail sections and the chevrons there)
  const rail = [];
  for (let k = k0; k <= k1; k += 1) {
    const k2 = Math.min(n - 1, k + 1), dx = pl.x[k2] - pl.x[k - 1], dz = pl.z[k2] - pl.z[k - 1], L = Math.hypot(dx, dz) || 1;
    // (the right of the way the road goes: (dz, -dx) / L)
    rail.push({ x: round1(pl.x[k] + (dz / L) * (HW + 1.4)), z: round1(pl.z[k] - (dx / L) * (HW + 1.4)), y: round1(yOf(pl.s[k])), yaw: Math.round(Math.atan2(-dz, dx) * 1000) / 1000 });
  }
  features.push({ type: 'road', name: 'Kumano Expressway', surface: 'sealed', points: polyToPoints(pl, 2), width: HW * 2,
    lane: W.lane, cars: 8, giveFrac: 0.04,
    // (the cars go out of sight just inside the second tunnel, where they turn: traffic.js)
    // and they start just inside the first tunnel (hidden there), so the tyre has the tunnel to itself: the run-up
    hide: [{ x0: W.portal2X + 6, z0: 597, x1: W.portal2X + 90, z1: 597, hw: 12 }, { x0: X, z0: W.portalZ + 5, x1: X, z1: W.top + 20, hw: 12 }],
    carsFrom: { x: X, z: W.portalZ + 24 } });
  const at = (z) => { let k = 0; while (k < n - 1 && pl.z[k] > z) k++; return k; };
  const kp = at(W.plazaZ);
  features.push({ type: 'highway', name: 'Kumano Expressway', hw: HW, lane: W.lane, tubeHW: W.tubeHW, tubeH: W.tubeH, pts, rail,
    portal: { x: X, z: W.portalZ, y: round1(yOf(pl.s[at(W.portalZ)])) }, portal2: { x: W.portal2X, z: 597, y: round1(yOf(pl.s[pl.x.findIndex((x) => x >= W.portal2X)])) },
    plaza: { x: X, z: W.plazaZ, y: round1(yAt[kp]) }, end2 });
  return mown;
}

/**
 * Kickers all over the open hill (the user, 2026-12-10: things to hit that speed the tyre up, everywhere, not only on the
 * runs): one about every 85 m where the ground falls steadily, pointing straight down it, on grass, tea, ash or snow
 * (snow gets a ski jump), never on a road, a path, the water, the paddies, the bamboo, a lava tongue, a spot's launch,
 * or the ground of a building or set piece. Each is a 'kicker' feature: world/ramps.js builds it into the surface.
 */
function placeKickers(A, sites, cone, lavaM, seed) {
  const { h, flags, features } = A;
  const rnd = mulberry32(hashSeed(seed, 77));
  const hAt = (x, z) => heightAtGrid(h, x, z);
  const flagAt = (x, z) => { const i = Math.round((x - X0) / CELL), j = Math.round((z - X0) / CELL); return i < 0 || j < 0 || i >= N || j >= N ? 0xff : flags[j * N + i]; };
  const idxAt = (x, z) => { const i = Math.round((x - X0) / CELL), j = Math.round((z - X0) / CELL); return clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1); };
  // what stands where: discs [x, z, r] nothing may overlap
  const keepOut = [];
  for (const s of sites) keepOut.push([s.position.x, s.position.z, 45]);
  for (const f of features) {
    if (f.type === 'village') for (const q of f.houses) keepOut.push([q.x, q.z, 16]);
    else if (f.type === 'huts') for (const q of f.huts) keepOut.push([q.x, q.z, 16]);
    else if (f.type === 'shrineSite' || f.type === 'pagodaSite') keepOut.push([f.x, f.z, 30]);
    else if (f.type === 'toriiRow') for (const q of f.gates) keepOut.push([q.x, q.z, 10]);
    else if (f.type === 'bamboo') keepOut.push([f.x, f.z, f.r + 12]);
    else if (f.type === 'craterCamp') keepOut.push([f.x, f.z, f.r * 1.8]);
    else if (f.type === 'saboDam') for (const q of f.pts) keepOut.push([q.x, q.z, 18]);
    else if (f.type === 'bridge') keepOut.push([(f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2, 30]);
    else if (f.hw && f.hd && Number.isFinite(f.x)) keepOut.push([f.x, f.z, Math.hypot(f.hw, f.hd) + 12]);
    else if (f.type === 'highway') for (const q of f.pts) keepOut.push([q.x, q.z, 20]);
  }
  const SP = 105, out = [];
  for (let gz = -960; gz <= 960; gz += SP) for (let gx = -960; gx <= 960; gx += SP) {
    for (let tries = 0; tries < 4; tries++) {
      const x = gx + (rnd() - 0.5) * SP * 0.6, z = gz + (rnd() - 0.5) * SP * 0.6;
      if (Math.abs(x) > 925 || Math.abs(z) > 925) continue;
      const gxs = (hAt(x + 6, z) - hAt(x - 6, z)) / 12, gzs = (hAt(x, z + 6) - hAt(x, z - 6)) / 12, sl = Math.hypot(gxs, gzs);
      if (sl < 0.06 || sl > 0.7) continue;                          // (flat ground: the speed pads are there instead)
      const dx = -gxs / sl, dz = -gzs / sl, hy = hAt(x, z);
      if (hy < 3) continue;
      const k0 = idxAt(x, z), snow = cone[k0] > 0.3 && hy > 300;
      // (a kicker whose lip ends up level with the hill, where the ground rises under it, is no jump: ramps.js's deck)
      const m0 = (hAt(x + dx * 6, z + dz * 6) - hAt(x - dx * 6, z - dz * 6)) / 12;
      // (a ski jump is as long as gives a lip about 3.2 m over the snow: 14 m on the steep cone stood 6 m, a wall to a
      // tyre crossing the slope; review 1.29)
      const lip = snow ? 0.32 : 0.36 + rnd() * 0.14;
      const L = snow ? clamp(6.4 / Math.max(0.2, lip - m0), 7, 14) : 6 + rnd() * 2.5, W = snow ? 8 : 6.5 + rnd() * 1.5;
      // the whole ramp and its run-out on open ground, little side slope across its entry
      let bad = false, lo = Infinity, hi = -Infinity;
      for (let a = -4; a <= L + 10 && !bad; a += 2) for (let u = -W / 2 - 3; u <= W / 2 + 3; u += 2) {
        const px = x + dx * a - dz * u, pz = z + dz * a + dx * u, f = flagAt(px, pz);
        if (f & (F.SEALED | F.GRAVEL | F.POND | F.PADDY | F.SCRUB) || hAt(px, pz) < 1.5 || lavaM[idxAt(px, pz)] > 0.3) { bad = true; break; }
        // (off the railway embankment and its banks: a tyre the train throws must land on plain ground)
        if (Math.abs(pz - RAIL.z(px)) < RAIL.hw + 16) { bad = true; break; }
        if (a === 0 && Math.abs(u) <= W / 2) { const g = hAt(px, pz); lo = Math.min(lo, g); hi = Math.max(hi, g); }
      }
      if (bad || hi - lo > W * 0.2) continue;
      // (and none so tall it is a wall to a tyre crossing the slope: review 1.29 found lips of 6 m)
      const tall = hy + m0 * L + (lip - m0) * L / 2 - hAt(x + dx * L, z + dz * L);
      if (tall < (snow ? 1.4 : 1.0) || tall > (snow ? 3.8 : 3.0)) continue;
      const mx = x + dx * L / 2, mz = z + dz * L / 2;
      if (keepOut.some(([kx, kz, r]) => Math.hypot(kx - mx, kz - mz) < r + L / 2)) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 72)) continue;
      out.push({ type: 'kicker', kind: snow ? 'ski' : 'kicker', name: snow ? 'Ski jump' : 'Kicker', x: round1(x), z: round1(z),
        dx: Math.round(dx * 1000) / 1000, dz: Math.round(dz * 1000) / 1000, L: round1(L), W: round1(W), lip: Math.round(lip * 100) / 100 });
      break;
    }
  }
  features.push(...out);
}
