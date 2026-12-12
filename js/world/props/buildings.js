// The buildings of the other places (world/areas.js): drawn into the same merged mesh as Awhitu's woolshed and
// farmhouse (scenery.js StaticBuilder), each with a box collider round it. Each falls down when hit hard enough
// (wrecks.js): the bridges, the jetty and the prayer flags do not.
//
//   const B = new Buildings(sb)      sb: the props' StaticBuilder
//   B.tileHouse / thatchHouse / shrine / pagoda / torii / footbridge          (Kumano)
//   B.stoneHouse / lodge / tinShed / stupa / gompa / chorten / maniWall / suspensionBridge / flagLine   (Ghandruk)
//   B.bach / boatshed / jetty / mooredBoat / musselLine                     (Kenepuru)
// Each takes the ground position, a yaw (THREE yaw: the frame's local +X runs along it) and its size.
import { MATERIALS, wrapWrecks, shadeHex } from './scenery.js';
import { drawModel, modelBox } from './modelGeo.js';
import { modelParts } from '../../render/modelKit.js';
import { footprint, stilts, plinth, steps, place, FOOT } from './footing.js';
import { SHAPES } from './stuff.js';

const { TIMBER, CONCRETE, IRON, ROCK } = MATERIALS;
const VERMILION = 0xc8401e;
const POSTS = 0x5e4a36;                                    // (timber posts and braces under a raised floor)
const PRAYER = [0x2a62c8, 0xf4f4f0, 0xd8281e, 0x2a9a4a, 0xf2c21a];          // the five colours, in their order
// roof coverings: the width of a row up the slope, how far each row stands proud, how much the sun glints off it, how much
// darker the second face of each row is
const ROOF = {
  tile: { pitch: 0.3, depth: 0.07, shine: 0.15, k: 0.82 },
  iron: { pitch: 0.28, depth: 0.045, shine: 0.45, k: 0.9 },
  copper: { pitch: 0.26, depth: 0.04, shine: 0.35, k: 0.86 },
  slate: { pitch: 0.4, depth: 0.03, shine: 0.1, k: 0.88 },
  gold: { pitch: 0.3, depth: 0.05, shine: 0.8, k: 0.85 },
  thatch: { pitch: 0.55, depth: 0.12, shine: 0, k: 0.78 },
};

/** A shoji screen: paper on a timber lattice, in the window() of scenery.js. */
const SHOJI = (frame) => ({ frame, glass: 0xe6dcc0, bars: 'grid', sill: false, shine: 0, fw: 0.07 });

export class Buildings {
  constructor(sb) {
    this.sb = sb;
    this.props = sb.props;
    this.T = sb.props.terrain;
    wrapWrecks(this, ['tileHouse', 'thatchHouse', 'shrine', 'pagoda', 'torii', 'stoneHouse', 'tinShed', 'stupa', 'gompa', 'bach', 'boatshed']);
  }

  /**
   * Set a building down on the hill (props/footing.js): a level bench graded under it (and under its deck, o.deck: the
   * local z it runs out to), its floor `lift` over the highest ground anywhere under the footprint, and under that a
   * timber floor on posts (o.cls 'timber': cross-braced where tall) or a plumb masonry plinth to below the lowest
   * ground (o.cls 'stone'). Never tipped. Returns its frame and how deep it reaches below the floor (for its collider).
   */
  _pad(x, z, yaw, hx, hz, col, lift = 0.3, o = {}) {
    const sb = this.sb, T = this.T, cls = o.cls || 'timber', deckZ = o.deck || 0;
    // (the bench: the building and its deck; the deck runs out along local +z)
    const pz = deckZ ? (deckZ - hz) / 2 : 0, phz = deckZ ? (deckZ + hz) / 2 : hz;
    const pc = sb.toWorld(sb.frame(x, 0, z, yaw), 0, 0, pz);
    if (T.gradePad) T.gradePad(pc.x, pc.z, hx, phz, yaw, { kind: o.kind || cls });
    const g = footprint(T, pc.x, pc.z, yaw, hx, phz);
    const F = sb.frame(x, g.hi + lift, z, yaw);
    let posts = null, bottom;
    if (cls === 'stone') bottom = plinth(sb, F, hx, hz, g.lo - FOOT.plinth, col).bottom;
    else {
      // the floor's bearers and joists, then the posts under them
      sb.box(F, 0, -0.14, 0, hx * 2, 0.28, hz * 2, shadeHex(col, 0.9));
      posts = stilts(sb, F, hx - 0.12, hz - 0.12, POSTS, { top: -0.28 });
      if (deckZ) posts.push(...stilts(sb, sb.sub(F, 0, 0, (hz + deckZ) / 2), hx - 0.12, (deckZ - hz) / 2 - 0.1, POSTS, { top: -0.17 }));
      bottom = Math.min(...posts.map((q) => q.bottom));
    }
    place(this.props, { kind: o.kind || 'building', cls, x, z, yaw, hx, hz: phz, cx: pc.x, cz: pc.z, floor: F.y, posts, bottom });
    return { F, deep: F.y - Math.min(bottom, g.lo) };
  }

  /**
   * Hip roof over a hx by hz box from eave height e to ridge r, overhang o, ridge half-length rl. Laid in ridged rows (ROOF
   * below: tiles, iron, slate, thatch), its overhang closed underneath, a cap along the ridge.
   */
  _hip(F, hx, hz, e, r, o, rl, c1, c2, kind = 'tile') {
    const sb = this.sb, R = ROOF[kind];
    sb.box(F, 0, e - 0.03, 0, 2 * (hx + o), 0.04, 2 * (hz + o), shadeHex(c2, 0.7));
    sb.corrPlane(F, [-hx - o, e, hz + o], [hx + o, e, hz + o], [rl, r, 0], [-rl, r, 0], c1, shadeHex(c1, R.k), R.pitch, R.depth, R.shine);
    sb.corrPlane(F, [hx + o, e, -hz - o], [-hx - o, e, -hz - o], [-rl, r, 0], [rl, r, 0], c1, shadeHex(c1, R.k), R.pitch, R.depth, R.shine);
    sb.corrPlane(F, [hx + o, e, hz + o], [hx + o, e, -hz - o], [rl, r, 0], [rl, r, 0], c2, shadeHex(c2, R.k), R.pitch, R.depth, R.shine);
    sb.corrPlane(F, [-hx - o, e, -hz - o], [-hx - o, e, hz + o], [-rl, r, 0], [-rl, r, 0], c2, shadeHex(c2, R.k), R.pitch, R.depth, R.shine);
    if (rl > 0.2) sb.box(F, 0, r + 0.03, 0, 2 * rl + 0.2, 0.12, 0.36, shadeHex(c1, 0.75));
  }

  /** Gable roof along x: eaves at e, ridge at r; the gable ends filled with wall. */
  _gable(F, hx, hz, e, r, o, c1, c2, wall, kind = 'tile') {
    const sb = this.sb, R = ROOF[kind];
    sb.box(F, 0, e - 0.03, 0, 2 * (hx + o), 0.04, 2 * (hz + o), shadeHex(c2, 0.7));
    sb.corrPlane(F, [-hx - o, e, hz + o], [hx + o, e, hz + o], [hx + o, r, 0], [-hx - o, r, 0], c1, shadeHex(c1, R.k), R.pitch, R.depth, R.shine);
    sb.corrPlane(F, [hx + o, e, -hz - o], [-hx - o, e, -hz - o], [-hx - o, r, 0], [hx + o, r, 0], c2, shadeHex(c2, R.k), R.pitch, R.depth, R.shine);
    sb.box(F, 0, r + 0.03, 0, 2 * (hx + o), 0.12, 0.34, shadeHex(c1, 0.75));
    // (barge boards up the gable ends, either side)
    for (const s of [-1, 1]) for (const lz of [-1, 1]) {
      const run = Math.hypot(hz + o, r - e), ang = Math.atan2(r - e, hz + o);
      sb.box(F, s * (hx + o + 0.015), (e + r) / 2 - 0.05, lz * (hz + o) / 2, 0.03, 0.14, run - 0.1, shadeHex(c1, 0.85), lz * ang, 0, 0);
    }
    sb.triL(F, [hx, e, hz], [hx, e, -hz], [hx, r, 0], wall);
    sb.triL(F, [-hx, e, -hz], [-hx, e, hz], [-hx, r, 0], wall);
  }

  /** Dry stone on a wall frame: courses of stones of different lengths and greys, the mortar showing between them. */
  _stones(W, x0, x1, y0, y1, course = 0.42) {
    const sb = this.sb, n = Math.max(1, Math.round((y1 - y0) / course)), h = (y1 - y0) / n;
    const greys = [0x9a968c, 0xa8a296, 0x8e8a80, 0xb0aa9c, 0x938d82, 0xa09a8e];
    let seed = (Math.abs(sb.toWorld(W, 0, 0, 0).x * 7.31 + sb.toWorld(W, 0, 0, 0).z * 3.17) * 1000) | 0;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let i = 0; i < n; i++) {
      const a = y0 + i * h + 0.025, b = y0 + (i + 1) * h - 0.025;
      let x = x0 + (i % 2 ? -0.3 : 0) + 0.02;
      while (x < x1 - 0.05) {
        const L = 0.45 + rnd() * 0.6, xa = Math.max(x0 + 0.02, x), xb = Math.min(x1 - 0.02, x + L - 0.05);
        if (xb > xa + 0.08) sb.quadL(W, [xa, a, 0.015 + rnd() * 0.02], [xb, a, 0.015], [xb, b, 0.015], [xa, b, 0.015], greys[(rnd() * greys.length) | 0]);
        x += L;
      }
    }
  }

  // ------------------------------------------------------------------ Kumano
  tileHouse(x, z, yaw, w = 10, d = 8) {
    const sb = this.sb, hx = w / 2, hz = d / 2;
    const { F, deep } = this._pad(x, z, yaw, hx + 0.6, hz + 0.6, 0x8a867e, 0.3, { kind: 'tileHouse' });
    const plaster = 0xece6d6, post = 0x4a3426;
    sb.box(F, 0, 1.45, 0, w, 2.9, d, plaster);
    for (const lx of [-hx, -hx / 3, hx / 3, hx]) { sb.box(F, lx, 1.45, hz + 0.02, 0.18, 2.9, 0.06, post); sb.box(F, lx, 1.45, -hz - 0.02, 0.18, 2.9, 0.06, post); }
    sb.box(F, 0, 0.12, hz + 0.02, w, 0.24, 0.06, post);
    // shoji: paper on a lattice, glowing from inside at night
    const [front, back] = sb.wallsOf(F, hx, hz).map((q) => q.W);
    for (const lx of [-hx / 1.5, 0, hx / 1.5]) sb.window(front, lx, 1.5, hx / 2.2, 1.6, SHOJI(post));
    for (const lx of [-hx / 2, hx / 2]) sb.window(back, lx, 1.7, 1.2, 0.8, SHOJI(post));
    for (let k = 0; k < 9; k++) sb.box(F, -w * 0.45 + w * 0.9 * (k + 0.5) / 9, 0.4, hz + 0.9, w * 0.9 / 9 - 0.03, 0.1, 1.4, k % 2 ? 0x7a5a3e : 0x725438);   // the engawa
    for (const lx of [-w * 0.44, 0, w * 0.44]) sb.box(F, lx, 0.18, hz + 1.5, 0.12, 0.36, 0.12, post);
    this._hip(F, hx, hz, 2.9, 4.9, 0.9, hx * 0.45, 0x3e4650, 0x343c46, 'tile');
    sb.box(F, 0, 4.95, 0, w * 0.5, 0.25, 0.45, 0x2a3038);
    sb.collider('house', 'Tiled farmhouse', F, 0, (5 - deep) / 2, 0, hx + 0.6, (5 + deep) / 2, hz + 0.6, TIMBER);
    this.props.footprints.push({ x, z, r: Math.hypot(hx, hz) + 1.5 });
  }

  thatchHouse(x, z, yaw, w = 11, d = 8) {
    const sb = this.sb, hx = w / 2, hz = d / 2;
    const { F, deep } = this._pad(x, z, yaw, hx + 0.8, hz + 0.8, 0x7a7266, 0.3, { kind: 'thatchHouse' });
    const wall = 0x8a6a48, post = 0x3e2a1e;
    sb.box(F, 0, 1.3, 0, w, 2.6, d, wall);
    for (const lx of [-hx, 0, hx]) sb.box(F, lx, 1.3, hz + 0.02, 0.2, 2.6, 0.06, post);
    const front = sb.wallsOf(F, hx, hz)[0].W;
    sb.window(front, hx / 2, 1.2, 1.6, 2.0, SHOJI(post));
    sb.window(front, -hx / 2, 1.5, 1.0, 0.8, SHOJI(post));
    // a deep, steep thatch hip, nearly to the ground, its ridge capped
    this._hip(F, hx, hz, 2.2, 7.4, 1.2, hx * 0.35, 0x8a7448, 0x7a6640, 'thatch');
    sb.box(F, 0, 7.45, 0, w * 0.4, 0.4, 0.8, 0x3e3a30);
    sb.collider('house', 'Thatched farmhouse', F, 0, (7.4 - deep) / 2, 0, hx + 1.0, (7.4 + deep) / 2, hz + 1.0, TIMBER);
    this.props.footprints.push({ x, z, r: Math.hypot(hx, hz) + 2 });
  }

  shrine(x, z, yaw) {
    // a small honden on posts: vermilion frame, white walls, copper-green roof with crossed chigi at the ends
    const sb = this.sb, hx = 3.2, hz = 2.6;
    const { F, deep } = this._pad(x, z, yaw, hx + 1.4, hz + 1.4, 0x9a968e, 0.5, { cls: 'stone', kind: 'shrine' });
    for (const lx of [-hx, hx]) for (const lz of [-hz, hz]) sb.cyl(F, lx, 1.6, lz, 0.16, 3.2, 6, VERMILION);
    sb.box(F, 0, 0.9, 0, hx * 2, 0.2, hz * 2, 0x6a4a32);
    sb.box(F, 0, 2.1, 0, hx * 2 - 0.4, 2.2, hz * 2 - 0.4, 0xf2eee4);
    sb.box(F, 0, 3.25, 0, hx * 2 + 0.4, 0.2, hz * 2 + 0.4, VERMILION);
    this._gable(F, hx, hz, 3.3, 5.6, 1.2, 0x4a7a6a, 0x3e6a5a, 0xf2eee4, 'copper');
    for (const lx of [-hx - 1.0, hx + 1.0]) { sb.box(F, lx, 6.0, 0, 0.12, 1.4, 0.12, 0x3a3a30, 0.5, 0, 0); sb.box(F, lx, 6.0, 0, 0.12, 1.4, 0.12, 0x3a3a30, -0.5, 0, 0); }
    sb.box(F, 0, 0.6, hz + 1.6, 2.6, 0.5, 1.6, 0x8a867e);                    // the steps up
    sb.box(F, 0, 1.15, hz + 0.6, 1.4, 0.7, 0.7, 0x5a3a26);                    // the offering box
    sb.collider('shrine', 'Shrine', F, 0, (5.8 - deep) / 2, 0, hx + 1.2, (5.8 + deep) / 2, hz + 1.2, TIMBER);
    this.props.footprints.push({ x, z, r: 6 });
  }

  pagoda(x, z, yaw, tiers = 5) {
    const sb = this.sb, base = 4.2;
    const { F, deep } = this._pad(x, z, yaw, base + 1.2, base + 1.2, 0x9a968e, 0.8, { cls: 'stone', kind: 'pagoda' });
    let y = 0;
    for (let k = 0; k < tiers; k++) {
      const s = base * (1 - k * 0.11), h = k === 0 ? 3.6 : 2.6;
      sb.box(F, 0, y + h / 2, 0, s * 2 - 1.2, h, s * 2 - 1.2, k % 2 ? 0xf2eee4 : VERMILION);
      sb.box(F, 0, y + h * 0.55, s - 0.58, s * 0.6, h * 0.5, 0.05, 0x3a2a1e);
      y += h;
      // the roof of this tier: wide, shallow, dark, its corners lifted
      const r = s + 1.6;
      this._hip(F, s - 0.6, s - 0.6, y, y + 1.2, 1.9, 0.3, 0x2e343a, 0x262c32, 'tile');
      for (const [a, b] of [[r, r], [r, -r], [-r, r], [-r, -r]]) sb.box(F, a * 0.98, y + 0.25, b * 0.98, 0.35, 0.2, 0.35, 0x2e343a);
      y += 0.9;
    }
    sb.cyl(F, 0, y + 3.2, 0, 0.16, 6.4, 6, 0xc8a040);                                  // the sōrin
    for (let k = 0; k < 7; k++) sb.cyl(F, 0, y + 1.2 + k * 0.6, 0, 0.42 - k * 0.03, 0.1, 8, 0xb89030);
    sb.collider('pagoda', 'Five-storey pagoda', F, 0, (y - deep) / 2, 0, base, (y + deep) / 2, base, TIMBER);
    this.props.addCollider({ type: 'cylinder', x, z, y0: F.y + y - 0.2, y1: F.y + y + 6.4, r: 0.4, mass: Infinity, material: { ...IRON }, stiffness: IRON.stiffness, damping: IRON.damping, kind: 'pagoda', name: 'Pagoda spire', broken: false });
    this.props.footprints.push({ x, z, r: base + 3 });
  }

  torii(x, z, yaw, span = 5.4, h = 5.2) {
    // the posts stand either side of the path (the frame's local z), the beams across it
    // (on the highest ground under its two posts, so neither is buried; the lower one stands on a longer black foot)
    const sb = this.sb, F0 = sb.frame(x, 0, z, yaw), feet = [-span / 2, span / 2].map((lz) => { const p = sb.toWorld(F0, 0, 0, lz); return { lz, x: p.x, z: p.z, g: this.T.heightAt(p.x, p.z) }; });
    const gy = Math.max(feet[0].g, feet[1].g);
    const F = sb.frame(x, gy, z, yaw);
    for (const f of feet) { const b = f.g - FOOT.sink - gy; sb.cyl(F, 0, (0.4 + b) / 2, f.lz, 0.32, 0.4 - b, 8, 0x2a2a2a); }
    place(this.props, { kind: 'torii', cls: 'marker', x, z, yaw, hx: 0.3, hz: span / 2, floor: gy, posts: feet.map((f) => ({ x: f.x, z: f.z, top: gy, bottom: f.g - FOOT.sink, ground: f.g })) });
    // assets/models/torii_gate.glb when it has loaded: its posts (across the model's X) onto the colliders' posts (the
    // frame's z, ±span / 2), its top level with the built-in kasagi's, as deep as it is scaled wide
    const posts = toriiPosts();
    if (posts) {
      const top = modelBox('torii_gate').max[1];
      drawModel(sb.gb, 'torii_gate', F.m, { min: [-0.3, 0, -span / 2], max: [0.3, h + 0.46, span / 2] },
        { turn: 1, ref: { min: [-posts, 0, -0.3], max: [posts, top, 0.3] }, copy: { x: 'z' } });
    }
    for (const lz of [-span / 2, span / 2]) {
      if (!posts) sb.cyl(F, 0, h / 2, lz, 0.24, h, 8, VERMILION);
      const p = sb.toWorld(F, 0, 0, lz);
      this.props.addCollider({ type: 'cylinder', x: p.x, z: p.z, y0: Math.min(...feet.map((f) => f.g)) - 0.3, y1: gy + h, r: 0.26, mass: Infinity, material: { ...TIMBER }, stiffness: TIMBER.stiffness, damping: TIMBER.damping, kind: 'torii', name: 'Torii gate', broken: false });
    }
    if (posts) return;
    sb.box(F, 0, h - 0.75, 0, 0.3, 0.35, span + 1.0, VERMILION);                          // nuki
    sb.box(F, 0, h + 0.05, 0, 0.42, 0.45, span + 2.2, VERMILION);                         // kasagi
    sb.box(F, 0, h + 0.36, 0, 0.5, 0.2, span + 2.6, 0x1e1e1e);
    sb.box(F, 0, h - 0.35, 0, 0.12, 0.7, 0.5, 0x1e1e1e);                                  // the plaque
  }

  footbridge(x0, z0, x1, z1, col = VERMILION) {
    // a timber footbridge with a gentle arch from bank to bank: deck colliders the tyre can roll over
    const sb = this.sb, L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(4, Math.round(L / 5));
    const y0 = this.T.heightAt(x0, z0) + 0.15, y1 = this.T.heightAt(x1, z1) + 0.15, yaw = Math.atan2(-(z1 - z0), x1 - x0);
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, tm = (t0 + t1) / 2;
      const arch = (t) => y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * Math.min(3.5, L * 0.08);
      const xm = x0 + (x1 - x0) * tm, zm = z0 + (z1 - z0) * tm, ym = arch(tm), pitch = Math.atan2(arch(t1) - arch(t0), L / n);
      const F = sb.frame(xm, ym, zm, yaw);
      sb.box(F, 0, 0, 0, L / n + 0.05, 0.2, 2.4, 0x7a5a3e, 0, 0, pitch);
      for (const lz of [-1.2, 1.2]) { sb.box(F, 0, 0.9, lz, L / n + 0.05, 0.1, 0.1, col, 0, 0, pitch); sb.box(F, -L / n / 2, 0.45, lz, 0.14, 0.9, 0.14, col); }
      // (the plank's collider slopes with it: flat boxes made a staircase with a wall at the bank, review 12)
      this.props.addCollider({ type: 'box', cx: xm, cy: ym - 0.1, cz: zm, hx: L / n / 2 / Math.cos(pitch) + 0.02, hy: 0.12, hz: 1.2, yaw, pitch, mass: Infinity, material: { ...TIMBER }, stiffness: TIMBER.stiffness, damping: TIMBER.damping, kind: 'bridge', name: 'Footbridge', broken: false });
    }
    for (const [x, z] of [[x0, z0], [x1, z1]]) this.props.footprints.push({ x, z, r: 3 });
  }

  // ------------------------------------------------------------------ Ghandruk
  stoneHouse(x, z, yaw, w = 8, d = 6, two = false) {
    // dry stone walls, timber window frames painted blue, a grey slate roof; lodges have two storeys and a terrace
    const sb = this.sb, hx = w / 2, hz = d / 2, H = two ? 5.6 : 3.0;
    const { F, deep } = this._pad(x, z, yaw, hx + 0.4, hz + 0.4, 0x7e7a72, 0.3, { cls: 'stone', kind: 'stoneHouse' });
    sb.box(F, 0, H / 2, 0, w, H, d, 0x6e6a62);                                    // (the mortar, between the stones)
    const walls = sb.wallsOf(F, hx, hz);
    for (const { W, half } of walls) this._stones(W, -half, half, 0, H);
    const blue = two ? 0x2a7a8a : 0x2a4a8a, [front, back, east, west] = walls.map((q) => q.W);
    for (let k = 0; k < (two ? 2 : 1); k++) {
      for (const lx of [-hx / 2, hx / 2]) sb.window(front, lx, 1.5 + k * 2.7, 1.0, 0.9, { frame: blue, bars: 'cross', fw: 0.12 });
      sb.window(back, 0, 1.5 + k * 2.7, 0.9, 0.8, { frame: blue, bars: 'cross', fw: 0.12 });
      sb.window(k ? west : east, 0, 1.5 + k * 2.7, 0.8, 0.8, { frame: blue, bars: 'cross', fw: 0.12 });
    }
    sb.door(front, 0, 0.02, 0.9, 1.85, 0x5a3a26, blue, { glass: false, stepCol: 0x7e7a72 });
    this._gable(F, hx, hz, H, H + 1.6, 0.5, 0x5a5e62, 0x4e5256, 0x9a968c, 'slate');
    if (two) {
      sb.box(F, 0, 0.15, hz + 1.8, w, 0.3, 3.0, 0x8a867e);
      // the upstairs balcony along the front: boards, a rail, posts
      sb.box(F, 0, 2.75, hz + 0.6, w, 0.12, 1.2, 0x6a4a32);
      sb.box(F, 0, 3.6, hz + 1.17, w, 0.08, 0.08, 0x6a4a32);
      for (let k = 0; k <= 6; k++) sb.box(F, -hx + w * k / 6, 3.2, hz + 1.17, 0.08, 0.8, 0.08, 0x6a4a32);
    }
    sb.collider('house', two ? 'Trekking lodge' : 'Stone house', F, 0, (H + 1.6 - deep) / 2, 0, hx + 0.5, (H + 1.6 + deep) / 2, hz + 0.5, ROCK);
    this.props.footprints.push({ x, z, r: Math.hypot(hx, hz) + 1 });
  }

  tinShed(x, z, yaw, w = 5, d = 4) {
    const sb = this.sb, hx = w / 2, hz = d / 2;
    const { F, deep } = this._pad(x, z, yaw, hx, hz, 0x7e7a72, 0.3, { kind: 'tinShed' });
    sb.corrWall(F, -hx, hx, 0, 2.3, hz, 1, 0xa8a49a, 0x96928a);
    sb.corrWall(F, -hx, hx, 0, 2.3, -hz, -1, 0xa8a49a, 0x96928a);
    sb.corrWallZ(F, -hz, hz, 0, 2.3, hx, 1, 0xa8a49a, 0x96928a);
    sb.corrWallZ(F, -hz, hz, 0, 2.3, -hx, -1, 0xa8a49a, 0x96928a);
    sb.box(F, 0, 2.45, 0.0, w + 0.6, 0.04, d + 0.6, 0x5a5e66);
    sb.corrPlane(F, [-hx - 0.3, 2.5, hz + 0.3], [hx + 0.3, 2.5, hz + 0.3], [hx + 0.3, 2.9, -hz - 0.3], [-hx - 0.3, 2.9, -hz - 0.3], 0x2a6ac8, 0x2560b4, 0.28, 0.04, 0.45);
    sb.door(sb.wallsOf(F, hx, hz)[0].W, -hx / 2, 0.02, 0.9, 1.9, 0x6a6e72, 0x5a5e62, { glass: false, step: false });
    sb.collider('shed', 'Tin shed', F, 0, (2.9 - deep) / 2, 0, hx + 0.3, (2.9 + deep) / 2, hz + 0.3, IRON);
    this.props.footprints.push({ x, z, r: Math.hypot(hx, hz) + 0.5 });
  }

  stupa(x, z, yaw, s = 1) {
    // a white dome on a stepped base, a square harmika with the painted eyes, a gold spire of rings
    // (a level bench graded under its 9 m base, the base on the highest ground of it and its masonry down below the lowest)
    const sb = this.sb, T = this.T;
    if (T.gradePad) T.gradePad(x, z, 4.5 * s, 4.5 * s, yaw, { kind: 'stupa' });
    const g = footprint(T, x, z, yaw, 4.5 * s, 4.5 * s), gy = g.hi, F = sb.frame(x, gy, z, yaw);
    plinth(sb, F, 4.5 * s, 4.5 * s, g.lo - FOOT.plinth, 0xd8d4ca);
    place(this.props, { kind: s < 1 ? 'chorten' : 'stupa', cls: 'stone', x, z, yaw, hx: 4.5 * s, hz: 4.5 * s, floor: gy, bottom: g.lo - FOOT.plinth });
    sb.box(F, 0, 0.5 * s, 0, 9 * s, 1.0 * s, 9 * s, 0xe8e4da);
    sb.box(F, 0, 1.3 * s, 0, 7 * s, 0.6 * s, 7 * s, 0xf2eee6);
    sb.cyl(F, 0, 2.9 * s, 0, 3.1 * s, 2.6 * s, 12, 0xf6f4ee);
    sb.cyl(F, 0, 4.4 * s, 0, 2.3 * s, 0.6 * s, 12, 0xf6f4ee);
    sb.box(F, 0, 5.2 * s, 0, 1.6 * s, 1.0 * s, 1.6 * s, 0xd8b040);
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) sb.box(F, Math.cos(r) * 0.81 * s, 5.2 * s, Math.sin(r) * 0.81 * s, 0.6 * s, 0.25 * s, 0.6 * s, 0x2a3a8a, 0, r, 0);
    for (let k = 0; k < 9; k++) sb.cyl(F, 0, 5.9 * s + k * 0.36 * s, 0, (0.75 - k * 0.07) * s, 0.22 * s, 8, 0xd8a830);
    sb.cyl(F, 0, 9.4 * s, 0, 0.12 * s, 0.6 * s, 6, 0xd8a830);
    this.props.addCollider({ type: 'cylinder', x, z, y0: gy - 0.5, y1: gy + 5.6 * s, r: 3.6 * s, mass: Infinity, material: { ...CONCRETE }, stiffness: CONCRETE.stiffness, damping: CONCRETE.damping, kind: 'stupa', name: 'Stupa', broken: false });
    // (the stepped base is 9 m square: its own box, so a tyre does not roll through its corners: review 12)
    this.props.addCollider({ type: 'box', cx: x, cy: gy + 0.25 * s, cz: z, hx: 4.5 * s, hy: 0.75 * s, hz: 4.5 * s, yaw, mass: Infinity, material: { ...CONCRETE }, stiffness: CONCRETE.stiffness, damping: CONCRETE.damping, kind: 'stupa', name: 'Stupa', broken: false });
    this.props.footprints.push({ x, z, r: 6 * s });
    return F;
  }

  chorten(x, z, yaw) { return this.stupa(x, z, yaw, 0.35); }

  gompa(x, z, yaw, w = 14, d = 10) {
    const sb = this.sb, hx = w / 2, hz = d / 2;
    const { F, deep } = this._pad(x, z, yaw, hx + 0.6, hz + 0.6, 0x8a867e, 0.3, { cls: 'stone', kind: 'gompa' });
    sb.box(F, 0, 2.6, 0, w, 5.2, d, 0xf0ece2);
    sb.box(F, 0, 5.0, 0, w + 0.1, 0.8, d + 0.1, 0x8a1e1e);                              // the red band under the eaves
    // the windows in their black surrounds, wider at the foot; the red door under a gold lintel
    const [front, back] = sb.wallsOf(F, hx, hz).map((q) => q.W);
    for (const W of [front, back]) for (const lx of [-hx / 2, 0, hx / 2]) {
      if (W === front && lx === 0) continue;
      sb.box(W, lx, 2.95, 0.02, 1.8, 1.8, 0.03, 0x161616);
      sb.window(W, lx, 3.0, 1.1, 1.2, { frame: 0x8a1e1e, glass: 0x2e2620, bars: 'grid', sill: false, z: 0.06 });
    }
    sb.door(front, 0, 0.02, 2.0, 2.6, 0xb02a1e, 0xd8b040, { glass: false, stepCol: 0x8a867e });
    sb.box(front, 0, 2.85, 0.15, 2.8, 0.25, 0.3, 0xd8b040);
    this._hip(F, hx, hz, 5.4, 7.2, 0.8, hx * 0.5, 0xc8a040, 0xb89030, 'gold');
    sb.cyl(F, 0, 7.8, 0, 0.3, 1.2, 8, 0xd8b040);
    sb.collider('gompa', 'Gompa', F, 0, (7.2 - deep) / 2, 0, hx + 0.8, (7.2 + deep) / 2, hz + 0.8, ROCK);
    this.props.footprints.push({ x, z, r: Math.hypot(hx, hz) + 1.5 });
  }

  maniWall(points) {
    // a low wall of carved stones; each length of it falls on its own (wrecks.js). (1.36) Never tipped and never
    // floating: each length is laid in level courses of at most 2 m, stepping down the hill, each on the highest ground
    // under it with a plumb stone plinth to FOOT.plinth below the lowest (props/footing.js). The ground is not graded:
    // a bench cut for one course would move the ground under the one beside it.
    const sb = this.sb, T = this.T, HZ = 0.7, TOP = 1.33;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z);
      if (L < 0.5) continue;
      const mine = sb.wrecks.begin(sb.gb);
      const yaw = Math.atan2(-(b.z - a.z), b.x - a.x), n = Math.max(1, Math.ceil(L / 2)), l = L / n;
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, xm = a.x + (b.x - a.x) * t, zm = a.z + (b.z - a.z) * t;
        const g = footprint(T, xm, zm, yaw, l / 2 + 0.05, HZ), F = sb.frame(xm, g.hi, zm, yaw), bottom = g.lo - FOOT.plinth;
        plinth(sb, F, l / 2 + 0.05, 0.62, bottom, 0x7a766c);
        sb.box(F, 0, 0.6, 0, l + 0.1, 1.2, 1.2, 0x8a867c);
        sb.box(F, 0, 1.26, 0, l + 0.2, 0.14, 1.4, 0x6a665e);
        for (let m = 0; m < Math.floor(l / 0.9); m++) sb.box(F, -l / 2 + 0.45 + m * 0.9, 0.7, 0.61, 0.7, 0.5, 0.02, (k + m) % 3 ? 0x5a5e66 : 0x3a4a6a);
        // (the collider takes in the plinth down to the lowest ground, so nothing rolls under a course)
        const lo = g.lo - g.hi - 0.1;
        sb.collider('wall', 'Mani wall', F, 0, (TOP + lo) / 2, 0, l / 2 + 0.05, (TOP - lo) / 2, 0.62, ROCK);
        place(this.props, { kind: 'maniWall', cls: 'stone', x: xm, z: zm, yaw, hx: l / 2 + 0.05, hz: HZ, floor: g.hi, bottom });
      }
      if (mine) sb.wrecks.end(sb.gb);
    }
  }

  suspensionBridge(x0, z0, y0, x1, z1, y1) {
    // a steel deck slung from two cables between towers, with prayer flags along it
    const sb = this.sb, L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(6, Math.round(L / 4)), yaw = Math.atan2(-(z1 - z0), x1 - x0);
    // (each end sits on its bank, so a tyre rolls straight on: review 12)
    y0 = Math.min(y0, this.T.heightAt(x0, z0) + 0.1); y1 = Math.min(y1, this.T.heightAt(x1, z1) + 0.1);
    const sag = Math.min(6, L * 0.05), at = (t) => y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * sag;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, tm = (t0 + t1) / 2;
      const xm = x0 + (x1 - x0) * tm, zm = z0 + (z1 - z0) * tm, ym = at(tm), pitch = Math.atan2(at(t1) - at(t0), L / n);
      const F = sb.frame(xm, ym, zm, yaw);
      sb.box(F, 0, 0, 0, L / n + 0.05, 0.1, 1.6, 0x6a6e72, 0, 0, pitch);
      for (const lz of [-0.85, 0.85]) {
        sb.box(F, 0, 1.1, lz, L / n + 0.05, 0.04, 0.04, 0x8a8e92, 0, 0, pitch);
        sb.box(F, -L / n / 2, 0.55, lz, 0.04, 1.1, 0.04, 0x8a8e92);
        sb.box(F, 0, 1.3, lz, 0.5, 0.35, 0.02, PRAYER[(i * 2 + (lz > 0 ? 1 : 0)) % 5]);
      }
      this.props.addCollider({ type: 'box', cx: xm, cy: ym - 0.05, cz: zm, hx: L / n / 2 / Math.cos(pitch) + 0.02, hy: 0.08, hz: 0.8, yaw, pitch, mass: Infinity, material: { ...IRON }, stiffness: IRON.stiffness, damping: IRON.damping, kind: 'bridge', name: 'Suspension bridge', broken: false });
    }
    // (1.36) each tower stands on a plumb concrete footing, its top level with the deck's end (never above it: where the
    // bank rises across the deck it is buried there) and its foot FOOT.plinth below the lowest bank under it; the legs
    // run down into it
    const FHX = 0.45, FHZ = 1.45;
    for (const [x, z, y] of [[x0, z0, y0], [x1, z1, y1]]) {
      const g = footprint(this.T, x, z, yaw, FHX, FHZ), top = y, bottom = Math.min(g.lo, y) - FOOT.plinth;
      const F = sb.frame(x, top, z, yaw);
      plinth(sb, F, FHX, FHZ, bottom, 0x8a867e);
      // (the legs: from the footing's foot, local bottom - top, up to the tower's head at world y + 3.2)
      const legLo = bottom - top, legHi = 3.2 + y - top;
      for (const lz of [-1.1, 1.1]) sb.box(F, 0, (legLo + legHi) / 2, lz, 0.35, legHi - legLo, 0.35, 0x5a5e62);
      const legs = [-1.1, 1.1].map((lz) => { const p = sb.toWorld(F, 0, 0, lz); return { x: p.x, z: p.z, top: y + 3.2, bottom }; });
      place(this.props, { kind: 'bridgeTower', cls: 'footing', x, z, yaw, hx: FHX, hz: FHZ, floor: top, posts: legs, bottom });
      sb.box(F, 0, 3.2 + y - top, 0, 0.35, 0.3, 2.6, 0x5a5e62);
      this.props.footprints.push({ x, z, r: 3 });
    }
  }

  /** A string of prayer flags from a to b on two poles (no collider: the tyre goes through them). */
  flagLine(fixed, a, b, mat, THREE) {
    const ya = this.T.heightAt(a.x, a.z), yb = this.T.heightAt(b.x, b.z), L = Math.hypot(b.x - a.x, b.z - a.z);
    const h = 4.5, n = Math.max(4, Math.round(L / 0.7));
    fixed.add(new THREE.CylinderGeometry(0.05, 0.06, h + 0.5, 5), mat(a.x, ya + (h + 0.5) / 2, a.z), 0x6a5a48);
    fixed.add(new THREE.CylinderGeometry(0.05, 0.06, h + 0.5, 5), mat(b.x, yb + (h + 0.5) / 2, b.z), 0x6a5a48);
    const yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      const y = ya + h + (yb - ya) * t - Math.sin(t * Math.PI) * Math.min(1.6, L * 0.04) - 0.22;
      fixed.add(new THREE.BoxGeometry(0.42, 0.42, 0.02), mat(x, y, z, 0, yaw, 0.12 * Math.sin(k * 2.1)), PRAYER[k % 5]);     // (a box: seen from both sides)
    }
  }

  // ------------------------------------------------------------------ Kenepuru
  bach(x, z, yaw, w = 8, d = 6, col = 0xf2eee4) {
    // a fibrolite-and-weatherboard holiday cottage, its deck facing the water
    const sb = this.sb, hx = w / 2, hz = d / 2;
    const { F, deep } = this._pad(x, z, yaw, hx, hz, 0x6a5d50, 0.6, { kind: 'bach', deck: hz + 3.1 });
    const walls = sb.wallsOf(F, hx, hz), trim = 0xf6f4ee;
    for (const { W, half } of walls) sb.lap(W, -half, half, 0, 2.5, col, shadeHex(col, 0.95), 0.2);
    for (const [a, b] of [[hx, hz], [-hx, hz], [hx, -hz], [-hx, -hz]]) sb.box(F, a, 1.25, b, 0.12, 2.5, 0.12, trim);
    // a skillion roof of iron falling to the deck, a gutter and a downpipe at its low edge
    sb.box(F, 0, 2.45, 0.1, w + 0.8, 0.04, d + 1.0, 0xd8d2c4);
    sb.corrPlane(F, [-hx - 0.4, 2.5, hz + 0.6], [hx + 0.4, 2.5, hz + 0.6], [hx + 0.4, 3.4, -hz - 0.4], [-hx - 0.4, 3.4, -hz - 0.4], 0x4a6a8a, 0x44627e, 0.28, 0.04, 0.4);
    sb.eaves(F, [[-hx - 0.4, 2.5, hz + 0.6], [hx + 0.4, 2.5, hz + 0.6], [hx + 0.4, 3.4, -hz - 0.4], [-hx - 0.4, 3.4, -hz - 0.4]], -0.05, { skip: [1, 2, 3], pipes: [1] });
    // the big ranch slider on to the deck, the front door, windows round the back
    const [front, back, east, west] = walls.map((q) => q.W);
    sb.window(front, -1, 1.25, 2.6, 2.0, { bars: 'v', sill: false });
    sb.door(front, 2, 0.02, 0.9, 2.0, 0xd8402a, trim, { step: false });
    sb.window(back, -1.5, 1.6, 1.2, 0.9); sb.window(back, 1.8, 1.7, 0.6, 0.6, { bars: 'none' });
    sb.window(east, 0, 1.5, 1.0, 1.0); sb.window(west, 0, 1.5, 1.0, 1.0);
    // the deck: boards, and a rail round its open sides
    for (let k = 0; k < 10; k++) sb.box(F, -hx + w * (k + 0.5) / 10, -0.1, hz + 1.6, w / 10 - 0.03, 0.14, 3.0, k % 2 ? 0x9a7a5a : 0x927454);
    for (const lx of [-hx, -hx / 2, hx / 2, hx]) sb.box(F, lx, 0.35, hz + 3.05, 0.1, 0.9, 0.1, 0x8a6a4a);
    for (const [a, b] of [[-hx, -0.6], [0.6, hx]]) sb.box(F, (a + b) / 2, 0.78, hz + 3.05, b - a, 0.07, 0.07, 0x8a6a4a);
    // (steps down off the deck through the gap in the rail, to wherever the ground is)
    steps(sb, F, 0, hz + 3.1, 0, 1, 1.1, 0x927454, -0.03);
    sb.collider('house', 'Bach', F, 0, (3.4 - deep) / 2, 0, hx + 0.4, (3.4 + deep) / 2, hz + 0.4, TIMBER);
    this.props.footprints.push({ x, z, r: Math.hypot(hx, hz) + 1.5 });
  }

  boatshed(x, z, yaw) {
    const sb = this.sb, hx = 3.5, hz = 4.5;
    const { F, deep } = this._pad(x, z, yaw, hx, hz, 0x5a4e42, 0.3, { kind: 'boatshed' });
    sb.corrWallZ(F, -hz, hz, 0, 3.4, hx, 1, 0xb84a2a, 0xa8402a);
    sb.corrWallZ(F, -hz, hz, 0, 3.4, -hx, -1, 0xb84a2a, 0xa8402a);
    sb.corrWall(F, -hx, hx, 0, 3.4, -hz, -1, 0xb84a2a, 0xa8402a);
    // two big white doors to the water, braced; a window up in the gable
    const front = sb.sub(F, 0, 0, hz + 0.02, 0);
    for (const s of [-1, 1]) {
      const cx = s * (hx - 0.3) / 2;
      sb.box(front, cx, 1.6, 0.025, hx - 0.35, 3.0, 0.05, 0xf2eee4);
      for (const y of [0.5, 2.7]) sb.box(front, cx, y, 0.06, hx - 0.45, 0.14, 0.03, 0xe0dcd2);
      sb.box(front, cx, 1.6, 0.07, Math.hypot(hx - 0.5, 2.2), 0.12, 0.03, 0xe0dcd2, 0, 0, s * Math.atan2(2.2, hx - 0.5));
    }
    sb.box(front, 0, 3.25, 0.03, hx * 2 - 0.4, 0.2, 0.06, 0x8a8e92);
    this._gable(F, hz, hx, 3.4, 5.0, 0.4, 0x8a8e92, 0x7a7e82, 0xb84a2a, 'iron');
    sb.collider('shed', 'Boatshed', F, 0, (5 - deep) / 2, 0, hx + 0.3, (5 + deep) / 2, hz + 0.3, IRON);
    this.props.footprints.push({ x, z, r: 6 });
  }

  jetty(x, z, yaw, len = 50) {
    // timber piles and a deck from the shore out over the water (yaw: the direction it runs out, atan2(dx, dz))
    const sb = this.sb, dx = Math.sin(yaw), dz = Math.cos(yaw), y = Math.max(1.6, this.T.heightAt(x, z) + 0.3);
    const fyaw = Math.atan2(-dz, dx);
    for (let s = 0; s < len; s += 5) {
      const xm = x + dx * (s + 2.5), zm = z + dz * (s + 2.5);
      const F = sb.frame(xm, y, zm, fyaw);
      sb.box(F, 0, 0, 0, 5.05, 0.25, 2.6, 0x9a7a5a);
      for (const lz of [-1.2, 1.2]) sb.cyl(F, 2.5, -2.5, lz, 0.14, 5.4, 6, 0x5a4a3a);
      this.props.addCollider({ type: 'box', cx: xm, cy: y - 0.1, cz: zm, hx: 2.55, hy: 0.15, hz: 1.3, yaw: fyaw, mass: Infinity, material: { ...TIMBER }, stiffness: TIMBER.stiffness, damping: TIMBER.damping, kind: 'jetty', name: 'Jetty', broken: false });
    }
    this.props.footprints.push({ x, z, r: 3 });
    return { y, x1: x + dx * len, z1: z + dz * len };
  }

  /** A boat at anchor (no collider: the tyre floats past it). */
  mooredBoat(fixed, x, z, yaw, mat, THREE, col) {
    // (Phase 5) one hull with a pointed bow and a V keel, as long as the box and cone it was (bow to +z, turned by yaw)
    const hull = SHAPES.boatHull();
    fixed.add(hull, mat(x + Math.sin(yaw) * 1.0, 0.25, z + Math.cos(yaw) * 1.0, 0, yaw, 0, 2.2, 0.8, 8.6), col);
    hull.dispose();
    fixed.add(new THREE.BoxGeometry(1.6, 1.3, 2.0), mat(x - Math.sin(yaw) * 0.6, 1.2, z - Math.cos(yaw) * 0.6, 0, yaw, 0), 0xf2f2ee);
    fixed.add(new THREE.CylinderGeometry(0.05, 0.05, 6, 5), mat(x + Math.sin(yaw) * 0.8, 3.6, z + Math.cos(yaw) * 0.8), 0xd8d8d0);
  }
}

export { PRAYER };

// the torii model's posts: how far either side of its middle they stand (the mean |x| of the vermilion's lowest ring:
// a post is a cylinder, so its corners are only at its ends, and the beams are all above 3 m)
let _posts = { parts: null, x: 0 };
function toriiPosts() {
  const parts = modelParts('torii_gate');
  if (!parts) return 0;
  if (_posts.parts === parts) return _posts.x;
  let sum = 0, n = 0;
  for (const p of parts) {
    if (p.name !== 'torii_vermilion') continue;
    for (let i = 0; i < p.pos.length; i += 3) if (p.pos[i + 1] < 1.0) { sum += Math.abs(p.pos[i]); n++; }
  }
  _posts = { parts, x: n ? sum / n : 0 };
  return _posts.x;
}
