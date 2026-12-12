// Fuji, 1.29: the user's rule (CLAUDE.md 22b): every part of the map has things unique to it, things that speed the
// tyre up and things that blow up. What terrain/kumano.js made room for, filled in: the railway's track, masts and
// station; the summer festival and its fireworks on the shore; the onsen; the petrol station and the konbini; the sake
// brewery; the fun park; the tea factory and the frost fans over the tea; the ski field up on the snow; and, all over,
// the kickers (built into the hill: world/ramps.js), speed pads on the flats, steam vents in the lava, propane at
// every house. Called from layoutKumano (kits.js): fujiBuildings first (their footprints keep the rest off them),
// fujiSetPieces after the walls and the runs' pieces.
import { layoutRailway } from './railway.js';
import { fujiFields } from './fujiFields.js';

const TAU = Math.PI * 2;
const yawAlong = (dx, dz) => Math.atan2(-dz, dx);

export function fujiBuildings(P, feats, K, B) {
  const f = (t) => feats.find((q) => q.type === t);
  const all = (t) => feats.filter((q) => q.type === t);
  const sb = B.sb, gb = sb.gb, T = K.T;
  // ---------- the jumps built into the hill: nothing is set down on them
  // (the whole box the ramps' keepOff clears: from just behind the foot to 10 m past the lip, the width and 5 m a side,
  // so nothing is laid there only to be put away again: review 1.29)
  // (reserved at the very start of layoutKumano, before anything at all is set down: kits.js)
  // ---------- the railway: the track, the wire, the platform edge (static), and where the masts go
  const rail = layoutRailway(P, f('railway'), f('station'), K, sb);
  // ---------- the buildings of the set pieces
  const pad = (t) => f(t);
  const L = (p, lx, lz) => K.local(p.x, p.z, p.yaw || 0, lx, lz);
  const ctx = { rail };
  const on = (p, lx, lz, w, d, yawAdd = 0, kind = 'tile') => {
    const q = L(p, lx, lz);
    (kind === 'thatch' ? B.thatchHouse : B.tileHouse).call(B, q.x, q.z, (p.yaw || 0) + yawAdd, w, d);
  };
  const st = rail.station;
  if (st && st.pts.length > 4) {
    // the station house below the platform, on the uphill side, facing the line
    const mid = st.pts[Math.floor(st.pts.length / 2)], u = st.up * (st.hw + st.w + 12);
    const hx = mid.x + mid.nx * u, hz = mid.z + mid.nz * u;
    B.tileHouse(hx, hz, yawAlong(mid.tx, mid.tz), 22, 9);
    ctx.stationHouse = { x: hx, z: hz };
  }
  const on2 = (t, fn) => { const p = pad(t); if (p) fn(p); };
  on2('onsen', (p) => { on(p, 0, -p.hd + 6, 22, 10); on(p, -p.hw + 6, 4, 9, 7, Math.PI / 2); });
  on2('brewery', (p) => { on(p, -12, -4, 14, 9); on(p, 10, -4, 12, 9); });
  on2('teaFactory', (p) => on(p, 0, -4, 18, 10));
  on2('skiLodge', (p) => on(p, 0, -2, 14, 9));
  on2('funPark', (p) => on(p, -p.hw + 8, -p.hd + 6, 12, 8));
  on2('festival', (p) => on(p, 0, p.hd - 3, 8, 5, Math.PI, 'thatch'));   // (the festival committee's hut)
  // ---------- the roller coaster at the fun park: a loop of track on posts, low through its station where the cars wait
  on2('funPark', (p) => {
    const cx = L(p, 20, 4).x, cz = L(p, 20, 4).z, yaw = p.yaw || 0, n = 72, path = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n * TAU, lx = 24 * Math.cos(t), lz = 14 * Math.sin(t);
      const x = cx + Math.cos(yaw) * lx + Math.sin(yaw) * lz, z = cz - Math.sin(yaw) * lx + Math.cos(yaw) * lz, g = T.heightAt(x, z);
      const lift = Math.max(0, Math.sin(t * 2 + 0.6)) * 12 + Math.max(0, Math.sin(t * 3 - 0.3)) * 4;
      const station = Math.cos(t - Math.PI * 1.5) > 0.85;     // (the stretch along the near side: down at the ground)
      path.push({ x, z, y: g + (station ? 0.15 : 0.6 + lift) });
    }
    for (let k = 0; k < n; k++) {
      const a = path[k], b = path[k + 1], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l * 0.6, nz = dx / l * 0.6;
      for (const s of [-1, 1]) {
        const ax = a.x + nx * s, az = a.z + nz * s, bx = b.x + nx * s, bz = b.z + nz * s;
        gb.quad([ax, a.y + 0.12, az], [bx, b.y + 0.12, bz], [bx, b.y, bz], [ax, a.y, az], 0xe8281e);
        gb.quad([bx, b.y + 0.12, bz], [ax, a.y + 0.12, az], [ax, a.y, az], [bx, b.y, bz], 0xe8281e);
      }
      if (k % 3 === 0 && a.y - T.heightAt(a.x, a.z) > 1) {
        const g = T.heightAt(a.x, a.z), w = 0.18;
        gb.quad([a.x - w, g, a.z], [a.x + w, g, a.z], [a.x + w, a.y, a.z], [a.x - w, a.y, a.z], 0xf2f2ee);
        gb.quad([a.x, g, a.z - w], [a.x, g, a.z + w], [a.x, a.y, a.z + w], [a.x, a.y, a.z - w], 0xf2f2ee);
      }
    }
    ctx.coaster = path.filter((q, k) => Math.cos(k / n * TAU - Math.PI * 1.5) > 0.9);
  });
  // ---------- the chairlift up the ski field: towers, the cable, the chairs on it
  on2('skiLodge', (p) => {
    const a = L(p, 0, 16), top = { x: a.x - 120, z: a.z + 260 }, n = 8, cable = [];
    for (let k = 0; k <= n; k++) {
      const x = a.x + (top.x - a.x) * k / n, z = a.z + (top.z - a.z) * k / n, g = T.heightAt(x, z), H = 9;
      const w = 0.25;
      gb.quad([x - w, g, z], [x + w, g, z], [x + w, g + H, z], [x - w, g + H, z], 0x5a5a60);
      gb.quad([x, g, z - w], [x, g, z + w], [x, g + H, z + w], [x, g + H, z - w], 0x5a5a60);
      gb.quad([x - 2.6, g + H, z - 0.15], [x + 2.6, g + H, z - 0.15], [x + 2.6, g + H + 0.3, z - 0.15], [x - 2.6, g + H + 0.3, z - 0.15], 0x5a5a60);
      cable.push({ x, z, y: g + H });
    }
    const dx = top.x - a.x, dz = top.z - a.z, l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
    for (const s of [-2.4, 2.4]) for (let k = 0; k < n; k++) {
      const c0 = cable[k], c1 = cable[k + 1];
      gb.quad([c0.x + nx * s, c0.y - 0.04, c0.z + nz * s], [c1.x + nx * s, c1.y - 0.04, c1.z + nz * s], [c1.x + nx * s, c1.y + 0.04, c1.z + nz * s], [c0.x + nx * s, c0.y + 0.04, c0.z + nz * s], 0x1a1a1e);
      for (let q = 1; q < 4; q++) {
        const t = q / 4, x = c0.x + (c1.x - c0.x) * t + nx * s, z = c0.z + (c1.z - c0.z) * t + nz * s, y = c0.y + (c1.y - c0.y) * t;
        gb.quad([x, y - 2.2, z], [x, y, z], [x + 0.05, y, z], [x + 0.05, y - 2.2, z], 0x3a3a40);
        gb.quad([x - nx * 0.6 - dx / l * 0.3, y - 2.4, z - nz * 0.6 - dz / l * 0.3], [x + nx * 0.6 - dx / l * 0.3, y - 2.4, z + nz * 0.6 - dz / l * 0.3],
          [x + nx * 0.6 + dx / l * 0.3, y - 2.4, z + nz * 0.6 + dz / l * 0.3], [x - nx * 0.6 + dx / l * 0.3, y - 2.4, z - nz * 0.6 + dz / l * 0.3], 0x2a62c8);
      }
    }
    ctx.lift = { a, top };
  });
  // ---------- the fields on the open hill: flowers, solar, greenhouses (fujiFields.js), before the rest fills in round them
  ctx.fields = fujiFields(P, K, B);
  return ctx;
}

export function fujiSetPieces(P, feats, K, B, ctx) {
  const { T, rng, put, animalHerd, groundId, slope } = K;
  const f = (t) => feats.find((q) => q.type === t);
  const L = (p, lx, lz) => K.local(p.x, p.z, p.yaw || 0, lx, lz);
  const at = (p, type, lx, lz, yawAdd = 0, o = {}) => { const q = L(p, lx, lz); return put(type, q.x, q.z, (p.yaw || 0) + yawAdd, { r: 0.5, maxSlope: 0.9, ...o }); };
  const people = (x, z, r, n, name, look = 'villager') => animalHerd('person', x, z, r, n, { look, name });
  // scatter: n of the types over a region where ok(x, z) says so
  const scatter = (types, n, x0, x1, z0, z1, okAt, o = {}) => {
    let made = 0;
    for (let t = 0; t < n * 40 && made < n; t++) {
      const x = rng.range(x0, x1), z = rng.range(z0, z1);
      if (okAt && !okAt(x, z)) continue;
      if (put(Array.isArray(types) ? rng.pick(types) : types, x, z, rng.range(0, TAU), { r: o.r ?? 0.6, maxSlope: o.maxSlope ?? 0.7 })) made++;
    }
    return made;
  };
  const RAILP = ctx.rail;

  // ---------- the railway: masts along both sides, signals at the station's ends, and the station's platform life
  for (const m of RAILP.masts) put('railMast', m.x, m.z, m.yaw, { r: 0.35, maxSlope: 2, force: true });
  const st = RAILP.station;
  if (st && st.pts.length > 4) {
    const P0 = st.pts, n = P0.length, mid = (st.hw + st.w / 2 + 1.4) * st.up;
    const along = (i, u) => ({ x: P0[i].x + P0[i].nx * u, z: P0[i].z + P0[i].nz * u, yaw: yawAlong(P0[i].tx, P0[i].tz) });
    for (let i = 6; i < n - 6; i += 6) { const q = along(i, mid); put('platformRoof', q.x, q.z, q.yaw, { r: 1, maxSlope: 2, force: true }); }
    for (let i = 4; i < n - 4; i += 3) {
      const back = along(i, (st.hw + st.w - 1.2) * st.up), front = along(i, (st.hw + 4.2) * st.up);
      const kind = ['ekiBench', 'vendingMachine', 'ekiBench', 'suitcase', 'ekibenCart', 'gachapon', 'ekiBench', 'kerosene'][i % 8];
      put(kind, back.x, back.z, back.yaw + (st.up > 0 ? Math.PI : 0), { r: 0.6, maxSlope: 2 });
      if (i % 2) put(rng.pick(['suitcase', 'suitcase', 'mamachari', 'manekiNeko']), front.x, front.z, rng.range(0, TAU), { r: 0.4, maxSlope: 2 });
      if (i % 4 === 1) people(front.x, front.z, 3, 2, 'Passenger');
    }
    for (const i of [2, n - 3]) { const q = along(i, mid); put('stationSign', q.x, q.z, q.yaw, { r: 0.6, maxSlope: 2, force: true }); }
    for (const i of [0, n - 1]) for (const s of [-1, 1]) { const q = along(i, s * (st.hw - 0.6)); put('railSignal', q.x, q.z, q.yaw, { r: 0.3, maxSlope: 2, force: true }); }
    if (ctx.stationHouse) {
      const h = ctx.stationHouse;
      for (let k = 0; k < 14; k++) put(rng.pick(['mamachari', 'mamachari', 'vendingMachine', 'keiTruck', 'kerosene', 'lpgCage']), h.x + rng.range(-16, 16), h.z + rng.range(-12, 12), rng.range(0, TAU), { r: 0.7 });
      people(h.x, h.z, 14, 5, 'Commuter');
      // the pachinko parlour across from the station: a row of machines out the front, lights going
      for (let t = 0, made = 0; t < 60 && made < 6; t++) if (put('pachinko', h.x + rng.range(-20, 20), h.z + rng.range(-16, 16), rng.range(0, TAU), { r: 0.45 })) made++;
    }
  }

  // ---------- the summer festival: the tower in the middle, the stalls round it, lanterns, drums, the mikoshi, dancers
  const fest = f('festival');
  if (fest) {
    at(fest, 'yagura', 0, 0, 0, { r: 2.6, force: true });
    at(fest, 'odaiko', 0, 5.5, 0, { r: 1.4 });
    for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + 0.4; at(fest, 'taiko', Math.cos(a) * 5, Math.sin(a) * 5, -a, { r: 0.7 }); }
    for (let k = 0; k < 12; k++) {                                    // (the stalls in a ring, facing in)
      const a = k / 12 * TAU, x = Math.cos(a) * 17, z = Math.sin(a) * 12;
      at(fest, 'yatai', x, z, Math.PI / 2 - a, { r: 1.5 });
      at(fest, k % 3 ? 'kerosene' : 'gasBottle', Math.cos(a) * 19.5, Math.sin(a) * 14.2, 0, { r: 0.4 });
    }
    for (let k = 0; k < 28; k++) { const a = k / 28 * TAU; at(fest, 'paperLantern', Math.cos(a) * 24, Math.sin(a) * 18, 0, { r: 0.3 }); }
    for (let k = 0; k < 4; k++) at(fest, 'kingyo', -10 + k * 6.5, -6.5, 0, { r: 1.3 });
    at(fest, 'sumoRing', 30, 0, 0, { r: 2.8 });
    for (let k = 0; k < 2; k++) { const q = L(fest, -30, -8 + k * 16); put('mikoshi', q.x, q.z, 0, { r: 1.2 }); people(q.x, q.z, 4, 8, 'Mikoshi bearer'); }
    for (let k = 0; k < 14; k++) at(fest, rng.pick(['daruma', 'daruma', 'manekiNeko', 'gachapon', 'kakiCrate', 'sakeBarrel']), rng.range(-36, 36), rng.range(-20, 20), rng.range(0, TAU), { r: 0.5 });
    for (let k = 0, made = 0; k < 20 && made < 3; k++) if (at(fest, 'manekiNeko', rng.range(-30, 30), rng.range(-18, 18), rng.range(0, TAU), { r: 0.4 })) made++;
    people(fest.x, fest.z, 12, 14, 'Bon dancer');
  }
  // the fireworks on the shore: racks of mortars close enough that one going sets off the next, the big shells behind
  const fw = f('fireworksSite');
  if (fw) {
    for (let row = 0; row < 3; row++) for (let k = 0; k < 12; k++) at(fw, 'hanabiRack', -30 + k * 5.2 + row * 1.6, -3 + row * 3, 0, { r: 0.5, maxSlope: 1, force: true });
    for (let k = 0; k < 8; k++) at(fw, 'hanabiShell', -24 + k * 7, 7, 0, { r: 0.5, maxSlope: 1, force: true });
    at(fw, 'redDrum', 34, 2, 0, { r: 0.4 }); at(fw, 'redDrum', 35, 3, 0, { r: 0.4 });
    people(fw.x, fw.z + 10, 6, 3, 'Fireworks crew');
  }

  // ---------- the onsen: steam vents across the yard and on down the slope below it, a koi pond, futons airing
  const onsen = f('onsen');
  if (onsen) {
    for (let k = 0; k < 6; k++) at(onsen, 'onsenVent', -14 + k * 5.6, 6 + (k % 2) * 3, 0, { r: 1.6 });
    at(onsen, 'koiPond', 18, 1, 0, { r: 3.2 });
    for (let k = 0; k < 3; k++) at(onsen, 'futonPile', -6 + k * 5, 14, 0, { r: 1.3 });
    at(onsen, 'lpgCage', 13, -p2(onsen), 0, { r: 0.7 }); at(onsen, 'lpgCage', 15, -p2(onsen), 0, { r: 0.7 }); at(onsen, 'kerosene', 17, -p2(onsen), 0, { r: 0.4 });
    for (let k = 0; k < 4; k++) at(onsen, 'bonsai', 6 + k * 2, 3, 0, { r: 0.4 });
    at(onsen, 'shishiOdoshi', 22, -3, 0, { r: 0.4 }); at(onsen, 'stoneLantern', 20, 6, 0, { r: 0.5 });
    // down the slope below it, the spring's vents run on: a line of them to launch whatever comes down the valley
    for (let k = 0; k < 10; k++) { const q = L(onsen, rng.range(-30, 30), rng.range(-60, -24)); put('onsenVent', q.x, q.z, 0, { r: 1.6, maxSlope: 0.6 }); }
    people(onsen.x, onsen.z, 10, 4, 'Bather');
  }
  function p2(p) { return p.hd - 3; }

  // ---------- the petrol station and the konbini next to it
  const gs = f('gasStation');
  if (gs) {
    const canopy = at(gs, 'servoCanopy', -4, 0, 0, { r: 4, force: true }), group = [];
    for (const [lx, lz] of [[-7.4, -0.9], [-7.4, 0.9], [-0.6, -0.9], [-0.6, 0.9]]) { const o = at(gs, 'gsPump', lx, lz, 0, { r: 0.6, force: true }); if (o) group.push(o); }
    at(gs, 'gsTank', -4, 0, 0, { r: 0.1, force: true });
    at(gs, 'priceSign', -14, 8, Math.PI / 2, { r: 0.5 });
    at(gs, 'konbini', 9, -4, Math.PI, { r: 4, force: true });
    for (let k = 0; k < 4; k++) at(gs, 'vendingMachine', 13 + k * 1.1, 5, Math.PI, { r: 0.6 });
    at(gs, 'keiTruck', -4, 7, Math.PI / 2, { r: 1.8 }); at(gs, 'kerosene', 4, 7, 0, { r: 0.4 }); at(gs, 'kerosene', 4.5, 7.6, 0, { r: 0.4 }); at(gs, 'kerosene', 5, 7, 0, { r: 0.4 });
    at(gs, 'mamachari', 14, 8, 0, { r: 0.6 }); at(gs, 'mamachari', 15, 8.4, 0, { r: 0.6 });
    void canopy; void group;
    people(gs.x, gs.z, 10, 3, 'Customer');
  }

  // ---------- the sake brewery: cedar vats in the yard, barrels stacked, the propane
  const br = f('brewery');
  if (br) {
    for (let k = 0; k < 6; k++) at(br, 'sakeVat', -18 + k * 4.6, 7, 0, { r: 1.3 });
    for (let k = 0; k < 10; k++) at(br, 'sakeBarrel', rng.range(-22, 22), rng.range(10, 13), 0, { r: 0.4 });
    at(br, 'keiTruck', 20, 8, 0.3, { r: 1.8 }); at(br, 'lpgCage', -24, -10, 0, { r: 0.7 }); at(br, 'kerosene', -22, -10, 0, { r: 0.4 });
    people(br.x, br.z + 8, 8, 3, 'Brewer');
  }

  // ---------- the fun park: the ferris wheel, the teacups, the bumper cars, the coaster's cars in its station
  const fp = f('funPark');
  if (fp) {
    at(fp, 'ferrisWheel', -26, 8, 0, { r: 3, force: true });
    at(fp, 'teacups', -8, -12, 0, { r: 3.2 });
    for (let k = 0; k < 8; k++) at(fp, 'bumperCar', -18 + (k % 4) * 3, 14 + Math.floor(k / 4) * 3.4, rng.range(0, TAU), { r: 1.0 });
    for (const q of ctx.coaster || []) put('coasterCar', q.x, q.z, rng.range(0, TAU), { r: 1.2, maxSlope: 1 });
    at(fp, 'bouncyCastle', -4, 4, 0, { r: 2.6 }); at(fp, 'trampoline', 2, -16, 0, { r: 1.6 }); at(fp, 'trampoline', 6, -16, 0, { r: 1.6 });
    for (let k = 0; k < 6; k++) at(fp, 'gachapon', -40 + k * 1.0, -18, 0, { r: 0.4 });
    for (let k = 0; k < 3; k++) at(fp, 'yatai', -40 + k * 4, 18, Math.PI, { r: 1.5 });
    at(fp, 'lpgCage', -46, 20, 0, { r: 0.7 });
    people(fp.x, fp.z, 30, 12, 'Day tripper');
  }

  // ---------- the tea factory, and frost fans on poles all over the tea (they keep the frost off the new leaves)
  const tf = f('teaFactory');
  if (tf) {
    for (let k = 0; k < 10; k++) at(tf, 'teaSacks', -12 + (k % 5) * 2.4, 7 + Math.floor(k / 5) * 1.6, 0, { r: 0.6 });
    at(tf, 'keiTruck', 12, 6, 0.4, { r: 1.8 }); at(tf, 'keiTruck', 15, 2, 0.2, { r: 1.8 }); at(tf, 'lpgCage', -16, -10, 0, { r: 0.7 });
    people(tf.x, tf.z + 6, 8, 3, 'Tea worker', 'farmerJp');
  }
  const A = T.areaData || {};
  scatter('frostFan', 70, -950, 950, -260, 160, (x, z) => groundId(x, z) === 'pasture' && T.heightAt(x, z) > 14, { r: 0.5, maxSlope: 0.6 });
  scatter('teaSacks', 25, -950, 950, -260, 160, (x, z) => groundId(x, z) === 'pasture' && T.heightAt(x, z) > 14, { r: 0.6 });
  void A;

  // ---------- the ski field: the lodge's yard, snowmobiles, snowmen, snow huts, snow cannons and ice down the snow
  const sk = f('skiLodge');
  if (sk) {
    for (let k = 0; k < 4; k++) at(sk, 'skiRack', -10 + k * 2.6, 8, 0, { r: 1.1, maxSlope: 1 });
    for (let k = 0; k < 4; k++) at(sk, 'snowmobile', 10 + k * 1.8, 6, 0.2, { r: 1.3, maxSlope: 1 });
    at(sk, 'lpgCage', -12, -8, 0, { r: 0.7, maxSlope: 1 }); at(sk, 'oilDrum', -10, -9, 0, { r: 0.4, maxSlope: 1 }); at(sk, 'oilDrum', -9, -9.5, 0, { r: 0.4, maxSlope: 1 });
    people(sk.x, sk.z + 8, 10, 5, 'Skier', 'trekker');
  }
  const snowy = (x, z) => groundId(x, z) === 'shell';
  const ashy = (x, z) => groundId(x, z) === 'ash';
  scatter('snowman', 26, -1000, 0, 500, 1000, snowy, { r: 0.6, maxSlope: 1.2 });
  scatter('kamakura', 10, -1000, 0, 500, 1000, snowy, { r: 1.5, maxSlope: 0.9 });
  scatter('snowCannon', 18, -1000, 0, 500, 1000, (x, z) => snowy(x, z) || ashy(x, z), { r: 1.2, maxSlope: 1.2 });
  scatter('icePatch', 30, -1000, 0, 450, 1000, (x, z) => snowy(x, z) || ashy(x, z), { r: 3, maxSlope: 1.2 });
  scatter('snowmobile', 8, -1000, 0, 500, 1000, (x, z) => snowy(x, z) || ashy(x, z), { r: 1.3, maxSlope: 0.9 });

  // ---------- the lava forest: steam from the old vents among the pines (they launch), fuel drums at the foresters' huts
  scatter('onsenVent', 34, -1000, 1000, 140, 460, (x, z) => groundId(x, z) === 'longGrass' || groundId(x, z) === 'rock', { r: 1.6, maxSlope: 0.7 });
  scatter(['redDrum', 'oilDrum', 'kerosene', 'lpgCage', 'gasBottle'], 50, -1000, 1000, 140, 460, (x, z) => groundId(x, z) === 'longGrass', { r: 0.5, maxSlope: 0.8 });

  // ---------- the flats (the valley, the paddies' edges): bamboo water flumes in lines, every one a speed pad
  const flat = (x, z) => { const g = groundId(x, z); return (g === 'pasture' || g === 'longGrass') && T.heightAt(x, z) < 16 && T.heightAt(x, z) > 3; };
  for (let lines = 0, t = 0; t < 600 && lines < 26; t++) {
    const x = rng.range(-950, 950), z = rng.range(-560, -300);
    if (!flat(x, z)) continue;
    // a line of five, 4.4 m apart, pointing down toward the lake (and the railway's embankment beyond)
    let made = 0;
    for (let k = 0; k < 5; k++) if (put('flume', x, z - k * 4.4, 0, { r: 1.2, maxSlope: 0.3 })) made++;
    if (made >= 3) lines++;
  }
  // ...and down the tea slopes, a flume line on every hump
  for (let lines = 0, t = 0; t < 800 && lines < 24; t++) {
    const x = rng.range(-950, 950), z = rng.range(-250, 150);
    if (groundId(x, z) !== 'pasture' || slope(x, z) < 0.08) continue;
    const gx = T.heightAt(x + 3, z) - T.heightAt(x - 3, z), gz = T.heightAt(x, z + 3) - T.heightAt(x, z - 3), l = Math.hypot(gx, gz) || 1, dx = -gx / l, dz = -gz / l;
    let made = 0;
    for (let k = 0; k < 6; k++) if (put('flume', x + dx * k * 4.4, z + dz * k * 4.4, yawAlong(dz, -dx), { r: 1.2, maxSlope: 0.7 })) made++;
    if (made >= 3) lines++;
  }
  // sumo rings and odaiko at the village's shrines and schools: the flats get launchers too
  scatter(['sumoRing', 'odaiko', 'futonPile', 'onsenVent'], 22, -950, 950, -560, -300, flat, { r: 2.6, maxSlope: 0.3 });

  // ---------- the village: propane at most houses, bikes, lucky cats and daruma by the doors, a pachinko parlour's machines
  const village = f('village');
  for (const h of village ? village.houses : []) {
    const y = h.yaw, hx = h.w / 2, hz = h.d / 2, Lh = (lx, lz) => K.local(h.x, h.z, y, lx, lz);
    if (rng.chance(0.7)) { const q = Lh(-hx - 1.2, -hz + 1); put('lpgCage', q.x, q.z, y, { r: 0.6 }); }
    if (rng.chance(0.5)) { const q = Lh(hx + 1.6, hz + 1.5); put('mamachari', q.x, q.z, y + Math.PI / 2, { r: 0.6 }); }
    if (rng.chance(0.4)) { const q = Lh(rng.range(-hx, hx), hz + 1.3); put(rng.pick(['manekiNeko', 'daruma', 'bonsai', 'kadomatsu', 'kerosene']), q.x, q.z, y, { r: 0.4 }); }
    if (rng.chance(0.15)) for (let k = 0; k < 4; k++) { const q = Lh(-hx + 1 + k * 1.0, hz + 2.2); put('pachinko', q.x, q.z, y, { r: 0.45 }); }
  }
  // ---------- the shrine: its bell, the wish plaques, the fortunes, kadomatsu by the torii
  const shrine = f('shrineSite');
  if (shrine) {
    at(shrine, 'templeBell', -9, 9, 0, { r: 1.8 });
    at(shrine, 'ema', 9, -6, 0, { r: 1.1 }); at(shrine, 'omikuji', 9, -9, 0, { r: 0.9 }); at(shrine, 'omikuji', -9, -7, 0, { r: 0.9 });
    at(shrine, 'kadomatsu', -3, 18.5, 0, { r: 0.4 }); at(shrine, 'kadomatsu', 3, 18.5, 0, { r: 0.4 });
  }
  // ---------- the lake shore: the swan boats pulled up
  for (let t = 0, n = 0; t < 1200 && n < 14; t++) {
    const x = rng.range(-950, 950), z = rng.range(-800, -660);
    if (groundId(x, z) === 'sand' && put('swanBoat', x, z, rng.range(0, TAU), { r: 1.6, maxSlope: 0.6 })) n++;
  }

  // ---------- last: every 100 m square of land gets at least two things that speed the tyre up and two that blow up
  // (CLAUDE.md 22b and 22c: checked per square, not only along the runs). Each by its ground: steam on the forest floor
  // and the lava, ice and snow cannons on the ash and the snow, flumes and sumo rings on the grass and tea, drums of
  // fuel, propane and kerosene wherever people would leave them.
  const speedy = new Map(), bangs = new Map(), any = new Map(), key = (x, z) => Math.floor((x + 1000) / 100) * 100 + Math.floor((z + 1000) / 100);
  const bump = (m, x, z) => m.set(key(x, z), (m.get(key(x, z)) || 0) + 1);
  for (const q of feats) if (q.type === 'kicker') bump(speedy, q.x, q.z);
  for (const o of P.stuff.list) {
    const Z = o.T.zone;
    bump(any, o.x0, o.z0);
    if ((Z && (Z.vy || Z.push || Z.slow > 1)) || o.T.bounce) bump(speedy, o.x0, o.z0);
    if (o.T.boom || o.T.rocket) bump(bangs, o.x0, o.z0);
  }
  const SPEED_BY = { ash: ['icePatch', 'snowCannon'], shell: ['icePatch', 'snowCannon'], longGrass: ['onsenVent', 'onsenVent', 'odaiko'], rock: ['onsenVent'],
    pasture: ['flume', 'sumoRing', 'onsenVent', 'odaiko', 'futonPile'], sand: ['flume', 'futonPile', 'trampoline'], paddy: ['flume'], gravelRoad: ['flume'], sealedRoad: [] };
  const BANG_BY = { ash: ['redDrum', 'lpgCage', 'gasBottle'], shell: ['redDrum', 'lpgCage', 'gasBottle'], longGrass: ['redDrum', 'kerosene', 'lpgCage'], rock: ['redDrum', 'gasBottle'],
    pasture: ['kerosene', 'lpgCage', 'redDrum', 'hanabiShell'], sand: ['redDrum', 'hanabiShell', 'kerosene'], paddy: ['kerosene'], gravelRoad: ['redDrum'], sealedRoad: [] };
  // (and at least ten things of any kind in every square: a jizo, a lantern, a drum, a vent...)
  const EVERY_BY = {};
  for (const g of Object.keys(SPEED_BY)) EVERY_BY[g] = [...SPEED_BY[g], ...BANG_BY[g], ...(g === 'sand' || g === 'paddy' || g.endsWith('Road') ? [] : ['jizo', 'stoneLantern', 'kakiCrate', 'sakeBarrel'])];
  for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) {
    const x0 = -1000 + i * 100, z0 = -1000 + j * 100, k = i * 100 + j;
    for (const [m, BY, want] of [[speedy, SPEED_BY, 2], [bangs, BANG_BY, 2], [any, EVERY_BY, 10]]) {
      for (let t = 0; t < 120 && (m.get(k) || 0) < want; t++) {
        const x = x0 + 4 + rng.next() * 92, z = z0 + 4 + rng.next() * 92;
        if (T.heightAt(x, z) < 0.6) continue;
        const menu = BY[groundId(x, z)];
        if (!menu || !menu.length) continue;
        const type = rng.pick(menu), big = STUFF_R[type] || 0.6;
        if (put(type, x, z, rng.range(0, TAU), { r: big, maxSlope: 1.0 })) { m.set(k, (m.get(k) || 0) + 1); if (m !== any) any.set(k, (any.get(k) || 0) + 1); }
      }
    }
  }
}
// (how much room each kind of filler needs)
const STUFF_R = { icePatch: 3.2, snowCannon: 1.2, onsenVent: 1.6, odaiko: 1.4, flume: 1.2, sumoRing: 2.8, futonPile: 1.3, trampoline: 1.6, lpgCage: 0.7 };
