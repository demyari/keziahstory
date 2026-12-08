// Everything added to the hill after it was first laid out. layout.js calls this last, with its own random stream, so
// that nothing put down before moves when something is added here.
//
// What goes where:
//   hāngī pits and more long-drops beside the popular lines     a wedding below Harbour View     a cricket match below the trig
//   the shearing gang beside the woolshed     on Awhitu Road: a milk tanker, the petrol station, three Big Things
//   bulls in the lower paddocks     magpies beside most lines     wind turbines across three lines     the top-dresser
//   a hot-air balloon at the show     flying foxes off the steep faces     somebody in half the portaloos
//   warning signs on the electric fences     and the possums of the night stage
import { distToSeg } from './util.js';
import { RAMP_DATA } from '../rampData.js';

const TAU = Math.PI * 2;
const PASTEL = [0xf2a0a8, 0xa8c8f2, 0xf2e0a0, 0xb8e8b8, 0xe0b8f0, 0xf2c8a0, 0xa0e0e0, 0xf0f0f0];
// (the ramps of this area's stages, when Ramps is on: nothing new stands where one goes. Only this area's: every area
// has its own ground with its own coordinates, so a Japanese ramp must not keep the wedding off an Awhitu paddock)
let RAMPS = [];
function onRamp(x, z, pad = 1) {
  for (const d of RAMPS) {
    const l = Math.hypot(d.dx, d.dz) || 1, dx = d.dx / l, dz = d.dz / l, rx = x - d.x, rz = z - d.z;
    const al = rx * dx + rz * dz, ac = Math.abs(rx * dz - rz * dx);
    if (al > -pad && al < d.L + pad && ac < d.W / 2 + pad) return true;
  }
  return false;
}

const A = (key, pts, hit, line) => ({ key, pts, hit, line, group: 'animal' });

export function layoutMore(L) {
  const { P, T, S, rng, occ, can, put, near, scatter, stack, frame, lineAt, slopeAt, yawAlong, yawAcross, VENUES } = L;
  RAMPS = P.sites.flatMap((s) => RAMP_DATA[s.id] || []);
  const AN = P.animals, X = P.extras;
  const fallOf = (id) => { const i = P.sites.findIndex((s) => s.id === id); return i < 0 ? null : P.fallLines[i]; };
  const line = (id, s) => { const fl = fallOf(id); const a = fl && fl.length > 2 ? lineAt(fl, s) : null; return a && !a.end ? a : null; };
  const sideOf = (a, off) => [a.x - a.dz * off, a.z + a.dx * off];
  const look = (dx, dz) => Math.atan2(-dz, dx);                 // the yaw of an animal (or a person) facing along (dx, dz)
  const person = (x, z, yaw, o, r = 26) => (P._animalOk(x, z, true) && !onRamp(x, z, 1.2) ? AN.add('person', x, z, yaw, { x, z, r }, null, o) : null);
  const placed = {};

  // ------------------------------------------------------------------ hāngī pits, and long-drops that fire you out
  for (const [id, s, off] of [['woolshedRidge', 420, 4], ['damPaddock', 430, -4], ['trig', 560, 4], ['lighthouse', 330, 3]]) {
    const a = line(id, s);
    if (a) near('hangi', ...sideOf(a, off), { steep: 0.3 }, 4);
  }
  { const F = frame(VENUES.camp); near('hangi', ...F.at(-30, 14), {}, 4); }
  { const F = frame(VENUES.beach); near('hangi', ...F.at(-24, -12), { steep: 0.5 }, 5); }
  for (const [id, s, off] of [['gully', 410, 5], ['trig', 410, -5], ['teHihi', 330, 5], ['harbourView', 420, -5]]) {
    const a = line(id, s);
    if (a) near('longDrop', ...sideOf(a, off), { yaw: yawAlong(a.dx, a.dz), steep: 0.3 }, 4);
  }

  // ------------------------------------------------------------------ a wedding, below Harbour View
  {
    let a = null;
    for (const s of [500, 520, 480, 540, 460, 560]) { const q = line('harbourView', s); if (q && !onRamp(q.x, q.z, 22)) { a = q; break; } }
    a = a || line('harbourView', 500) || line('woolshedRidge', 480);
    if (a) {
      const F = frame({ x: a.x, z: a.z, fx: a.dx, fz: a.dz }), at = F.at;
      const face = look(F.fx, F.fz), back = look(-F.fx, -F.fz);
      // the guests in their rows, the arch, the happy couple
      for (let r = 0; r < 3; r++) for (const b of [-2.3, -1.4, 1.4, 2.3]) {        // (four a row: the whole map's triangle budget, tests/props)
        const [x, z] = at(-6 + r * 1.5, b);
        put('weddingChair', x, z, { yaw: F.along, pad: 0.3, steep: 0.5 });
        if (rng.chance(0.55)) person(x + F.fx * 0.5, z + F.fz * 0.5, face, { tint: rng.pick(PASTEL), name: 'Wedding guest', award: A('guest', 120, 'Bowled a wedding guest', 'Wedding guests bowled') });
      }
      near('balloonArch', ...at(3, 0), { yaw: F.along, pad: 0.6, steep: 0.5 }, 1);
      person(...at(1.4, -0.5), face, { look: 'bride', name: 'The bride', award: A('bride', 300, 'Bowled the bride!!', 'Brides bowled') });
      person(...at(1.4, 0.5), face, { look: 'suit', name: 'The groom', award: A('groom', 250, 'Bowled the groom!', 'Grooms bowled') });
      person(...at(2.4, 0), back, { look: 'suit', name: 'The celebrant', award: A('celebrant', 200, 'Any objections? Bowled the celebrant', 'Celebrants bowled') });
      // the marquee, with the tables laid and the cake waiting
      const mq = near('marquee', ...at(16, 0), { yaw: F.along, pad: 1.2, steep: 0.3 }, 2);
      const m = mq ? frame({ x: mq.x0, z: mq.z0, fx: F.fx, fz: F.fz }).at : (p, q) => at(16 + p, q);
      near('weddingCake', ...m(3.5, 0), { pad: 0.5, steep: 0.5 }, 1);
      for (const [p, q] of [[-3, -2.2], [-3, 2.2], [0.5, -2.4], [0.5, 2.4]]) {
        const t = near('banquetTable', ...m(p, q), { yaw: F.along, pad: 0.6, steep: 0.5 }, 0.8);
        if (t) for (const s of [-1, 1]) put('weddingChair', t.x0 - F.fz * 0.85 * s, t.z0 + F.fx * 0.85 * s, { yaw: F.across + (s > 0 ? Math.PI : 0), pad: 0.25, steep: 0.5 });
      }
      // the string quartet, off to one side
      for (let k = 0; k < 4; k++) {
        const [x, z] = at(-1 + (k % 2) * 1.5, 6.5 + Math.floor(k / 2) * 1.5);
        put('weddingChair', x, z, { yaw: F.across + Math.PI, pad: 0.3, steep: 0.5 });
        near('cello', x - F.fz * -0.7, z + F.fx * -0.7, { pad: 0.25, steep: 0.5 }, 0.5);
        near('musicStand', x - F.fz * -1.3, z + F.fx * -1.3, { pad: 0.2, steep: 0.5 }, 0.5);
        person(x - F.fz * 0.1, z + F.fx * 0.1, look(F.fz, -F.fx), { look: 'suit', name: 'Cellist', award: A('musician', 150, 'Bowled the cellist', 'Musicians bowled') }, 12);
      }
      for (let k = 0; k < 5; k++) person(...at(rng.range(6, 24), rng.range(6, 11) * (k % 2 ? 1 : -1)), rng.range(0, TAU), { tint: rng.pick(PASTEL), name: 'Wedding guest', award: A('guest', 120, 'Bowled a wedding guest', 'Wedding guests bowled') });
      placed.wedding = { x: a.x, z: a.z };
    }
  }
  // (whatever happens, the catalogue is all on the hill somewhere)
  const ensure = (type, x, z, o = {}) => { if (!S.list.some((q) => q.type === type)) near(type, x, z, { steep: 0.6, ...o }, 12) || S.add(type, x, z, o.yaw || 0, o); };
  {
    const a = line('harbourView', 520) || { x: 234, z: 195 };
    for (const t of ['marquee', 'weddingCake', 'banquetTable', 'weddingChair', 'cello', 'musicStand']) ensure(t, a.x, a.z);
  }

  // ------------------------------------------------------------------ the cricket, below the trig
  {
    // (on the trig's line, at the first place down it that is clear of the ramps)
    let a = null;
    for (const s of [500, 520, 480, 540, 460, 560, 440, 580, 420, 600]) { const q = line('trig', s); if (q && !onRamp(q.x, q.z, 17) && slopeAt(T, q.x, q.z, 8) < 0.1) { a = q; break; } }
    a = a || line('trig', 500) || line('damPaddock', 500);
    if (a) {
      const F = frame({ x: a.x, z: a.z, fx: a.dx, fz: a.dz }), at = F.at;
      const face = look(F.fx, F.fz), back = look(-F.fx, -F.fz);
      const flat = slopeAt(T, a.x, a.z, 8) < 0.07;
      if (flat) S.add('cricketPitch', a.x, a.z, F.along);
      occ.add(a.x, a.z, 1.4);
      for (const end of [-10.06, 10.06]) {
        const set = [];
        for (const b of [-0.115, 0, 0.115]) { const [x, z] = at(end, b); set.push(S.add('stump', x, z, F.across, { set })); }
      }
      const whites = { tint: 0xffffff };
      person(...at(9.2, 0.6), back, { ...whites, name: 'Batsman', award: A('batsman', 200, 'Bowled the batsman. With a tyre', 'Batsmen bowled') });
      person(...at(-9.2, -0.7), face, { ...whites, name: 'Batsman', award: A('batsman', 200, 'Run out! Bowled the batsman', 'Batsmen bowled') });
      person(...at(-13.5, 0.9), face, { ...whites, name: 'Bowler', award: A('fielder', 120, 'Took out the bowler', 'Fielders bowled') });
      person(...at(12.6, 0), back, { ...whites, name: 'Wicketkeeper', award: A('fielder', 120, 'Took out the keeper', 'Fielders bowled') });
      person(...at(-11.4, 0), face, { look: 'umpire', name: 'Umpire', award: A('umpire', 250, 'Bowled the umpire. Not out?', 'Umpires bowled') });
      person(...at(8.8, 16), look(F.fz, -F.fx), { look: 'umpire', name: 'Umpire', award: A('umpire', 250, 'Bowled the square-leg umpire', 'Umpires bowled') });
      for (let k = 0; k < 6; k++) { const an = k / 6 * TAU + 0.4, r = rng.range(20, 30); person(...at(Math.cos(an) * r, Math.sin(an) * r), rng.range(0, TAU), { ...whites, name: 'Fielder', award: A('fielder', 120, 'Took out a fielder', 'Fielders bowled') }); }
      near('sightScreen', ...at(-40, 0), { yaw: F.across, steep: 0.3 }, 3);
      near('sightScreen', ...at(40, 0), { yaw: F.across, steep: 0.3 }, 3);
      near('scoreboard', ...at(4, -32), { yaw: F.along, pad: 1.5, steep: 0.3 }, 4);
      near('pitchRoller', ...at(-3, -9), { yaw: F.across, steep: 0.3 }, 3);
      // the spectators' picnic
      near('picnicTable', ...at(-8, -33), { steep: 0.3 }, 3); near('chillyBin', ...at(-6, -31), { steep: 0.3 }, 2);
      for (let k = 0; k < 4; k++) near('campChair', ...at(-14 + k * 1.4, -30), { steep: 0.3 }, 1);
      placed.cricket = { x: a.x, z: a.z };
    }
    const c = a || { x: -79, z: 175 };
    for (const t of ['cricketPitch', 'stump', 'sightScreen', 'scoreboard', 'pitchRoller']) ensure(t, c.x, c.z);
  }

  // ------------------------------------------------------------------ the shearing gang, beside the woolshed
  {
    const W = P.woolshed || { x: 250, z: 450, yaw: 0, w: 24, d: 14 };
    const ax = Math.cos(W.yaw), az = -Math.sin(W.yaw), bx = Math.sin(W.yaw), bz = Math.cos(W.yaw);
    const w = (lx, lz) => [W.x + ax * lx + bx * lz, W.z + az * lx + bz * lz];
    // (out the end of the shed that has the room: the building's own ground is a circle 17 m across)
    const room = (sgn) => { let n = 0; for (let lx = 8; lx <= 24; lx += 3) for (let lz = -9; lz <= 9; lz += 3) { const [x, z] = w(sgn * (W.w / 2 + lx), lz); if (can(x, z, 1, { steep: 0.4 })) n++; } return n; };
    const sgn = room(1) >= room(-1) ? 1 : -1;
    const g = (lx, lz) => w(sgn * (W.w / 2 + lx), lz);
    const yawW = yawAlong(bx, bz);
    for (const lz of [-6, 0, 6]) {
      const st = near('shearingStand', ...g(8.5, lz), { yaw: yawW, steep: 0.4 }, 2);
      if (st) {
        person(st.x0 + ax * sgn * 1.1, st.z0 + az * sgn * 1.1, rng.range(0, TAU), { look: 'shearer', name: 'Shearer', award: A('shearer', 150, 'Bowled a shearer. Smoko', 'Shearers bowled') }, 10);
        near('fleece', st.x0 + bx * 1.2, st.z0 + bz * 1.2, { steep: 0.5, pad: 0.3 }, 1);
      }
    }
    near('woolTable', ...g(13, -8), { yaw: yawW, steep: 0.4 }, 2);
    near('woolPress', ...g(13, 8), { yaw: yawW, steep: 0.4 }, 2);
    stack('woolBale', ...g(17, 8.5), 2, { yaw: yawW, steep: 0.4 });
    near('woolBale', ...g(18.3, 7.4), { yaw: yawW + 0.3, steep: 0.4 }, 1.5);
    near('woolBale', ...g(16, 9.8), { yaw: yawW - 0.2, steep: 0.4 }, 1.5);
    scatter('fleece', ...g(15, 0), 6, 8, 16, { steep: 0.5, pad: 0.35 });
    stack('fleece', ...g(13, -5.5), 3, { steep: 0.5, pad: 0.4 });
    person(...g(13.5, -6.5), rng.range(0, TAU), { tint: 0xa8c8f2, name: 'Rousie', award: A('shearer', 150, 'Bowled the rousie', 'Shearers bowled') }, 10);
    const [sx, sz] = g(27, 0);
    for (let k = 0, n = 0; k < 40 && n < 9; k++) { const x = sx + rng.range(-9, 9), z = sz + rng.range(-9, 9); if (P._animalOk(x, z) && !P._nearFenceLine(x, z, 1)) { AN.add('shorn', x, z, rng.range(0, TAU), { x: sx, z: sz, r: 14 }, null); n++; } }
    for (const t of ['fleece', 'woolBale', 'woolPress', 'shearingStand', 'woolTable']) ensure(t, sx, sz);
  }

  // ------------------------------------------------------------------ Awhitu Road: the tanker, the servo, the Big Things
  const road = P.roads.find((r) => r.sealed && /awhitu/i.test(r.name)) || P.roads.find((r) => r.sealed);
  const onRoad = (x, z) => {
    let best = null;
    if (road) for (let i = 0; i < road.pts.length - 1; i++) {
      const p = road.pts[i], q = road.pts[i + 1], dx = q.x - p.x, dz = q.z - p.z, l2 = dx * dx + dz * dz || 1;
      const u = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / l2)), cx = p.x + dx * u, cz = p.z + dz * u, d = Math.hypot(x - cx, z - cz);
      if (!best || d < best.d) { const l = Math.sqrt(l2); best = { x: cx, z: cz, dx: dx / l, dz: dz / l, d }; }
    }
    return best;
  };
  const crossings = [];
  if (road) P.fallLines.forEach((fl, i) => {
    for (const p of fl) { const r = onRoad(p.x, p.z); if (r && r.d < road.hw) { crossings.push({ ...r, site: P.sites[i].id, from: { x: p.x, z: p.z }, s: p.s }); break; } }
  });
  if (road) {
    const C = crossings.find((c) => c.site === 'homestead') || crossings[0] || onRoad(300, -240);
    // which side the tyres come from (n points back up their line)
    let nx = -C.dz, nz = C.dx;
    const fl = fallOf(C.site || 'homestead');
    if (fl) { const b = fl.find((p) => p.s >= Math.max(0, (C.s || 0) - 25)) || fl[0]; if ((b.x - C.x) * nx + (b.z - C.z) * nz < 0) { nx = -nx; nz = -nz; } }
    const rp = (al, ac) => { const r = onRoad(C.x + C.dx * al, C.z + C.dz * al); return [r.x + nx * ac, r.z + nz * ac, r]; };
    // the milk tanker, parked up a little way along from where the tyres come across
    {
      const [x, z, r] = rp(15, -1.2);
      const yaw = yawAlong(r.dx, r.dz), group = [];
      const tr = S.add('tankerTrailer', x, z, yaw, { group });
      const cab = S.add('tankerCab', x + r.dx * 6.6, z + r.dz * 6.6, yaw, { group });
      group.push(tr, cab);
      occ.add(x + r.dx * 2, z + r.dz * 2, 7);
      placed.tanker = { x, z };
    }
    // the petrol station, on the far side of the road
    {
      let spot = null;
      for (const al of [-30, -42, -54, 44, 56, -66, 68, -78, 80, -90]) {
        const [x, z, r] = rp(al, -(road.hw + 10));
        if (can(x, z, 11, { steep: 0.16 }) && P._nearFall(x, z, 80) > 20) { spot = { x, z, r, al }; break; }
      }
      if (!spot) { const [x, z, r] = rp(-34, -(road.hw + 10)); spot = { x, z, r, al: -34 }; }
      const dx = spot.r.dx, dz = spot.r.dz, mx = -nx, mz = -nz;        // along the road, and away from it
      const sp = (al, ac) => [spot.x + dx * al + mx * ac, spot.z + dz * al + mz * ac];
      occ.add(spot.x, spot.z, 11);
      const group = [];
      const canopy = S.add('servoCanopy', spot.x, spot.z, yawAlong(mx, mz), { group });
      group.push(canopy);
      for (const [al, ac] of [[-3.4, -0.9], [-3.4, 0.9], [3.4, -0.9], [3.4, 0.9]]) { const [x, z] = sp(al, ac); group.push(S.add('petrolPump', x, z, yawAlong(dx, dz), { group })); }
      S.add('fuelTank', spot.x, spot.z, 0);
      { const [x, z] = sp(0, 9.5); S.add('servoShop', x, z, yawAlong(-mx, -mz)); occ.add(x, z, 4.5); }
      { const [x, z] = sp(-9.5, -7); S.add('priceSign', x, z, yawAlong(dx, dz)); }
      for (let k = 0; k < 4; k++) { const [x, z] = sp(6.2 + (k % 2) * 0.5, 7.6 + Math.floor(k / 2) * 0.5); S.add('gasBottle', x, z, 0); }
      { const [x, z] = sp(-5.5, 6.2); S.add('wheelieBin', x, z, 0.3); }
      { const [x, z] = sp(8, 2); S.add('redDrum', x, z, 0); S.add('redDrum', x + 0.8, z + 0.3, 0); }
      // the roadside fence is opened along the forecourt (the posts either side are left, as gateposts)
      P.fences.open((q) => {
        const rx = (q.a.x + q.b.x) / 2 - spot.x, rz = (q.a.z + q.b.z) / 2 - spot.z, al = rx * dx + rz * dz, ac = rx * mx + rz * mz;
        return Math.abs(al) < 9.5 && ac > -13 && ac < 3;
      });
      placed.servo = { x: spot.x, z: spot.z };
    }
    // the Big Things: one where each line comes to the road, on the side the tyres come from
    const BIG = ['bigBottle', 'bigCarrot', 'bigGumboot'];
    let nBig = 0;
    const big = (x, z) => { const it = near(BIG[nBig % 3], x, z, { pad: 2.2, steep: 0.3 }, 5); if (it) nBig++; return it; };
    { const [x, z] = rp(-13, road.hw + 5.5); big(x, z); }
    for (const c of crossings) {
      if (c === C || nBig >= 5) continue;
      let ux = -c.dz, uz = c.dx; if ((c.from.x - c.x) * ux + (c.from.z - c.z) * uz < 0) { ux = -ux; uz = -uz; }
      big(c.x + c.dx * 9 + ux * (road.hw + 5.5), c.z + c.dz * 9 + uz * (road.hw + 5.5));
    }
    for (const al of [70, -120, 150, -200, 260]) { if (nBig >= 3) break; const [x, z] = rp(al, road.hw + 5.5); big(x, z); }
    for (const t of BIG) { const [x, z] = rp(40 + BIG.indexOf(t) * 30, road.hw + 6); ensure(t, x, z, { pad: 2.2 }); }
  }
  for (const t of ['tankerCab', 'tankerTrailer', 'petrolPump', 'servoCanopy', 'servoShop', 'priceSign', 'fuelTank', 'hangi']) ensure(t, 300, -250);

  // ------------------------------------------------------------------ bulls (and the sign nobody reads)
  for (const [id, s, off] of [['gully', 440, 16], ['teHihi', 430, -16], ['switchback', 540, 14], ['trig', 640, -15], ['homestead', 210, 15], ['damPaddock', 560, 16], ['lighthouse', 420, 14]]) {
    const a = line(id, s);
    if (!a) continue;
    const [x, z] = sideOf(a, off);
    if (!P._animalOk(x, z) || P._nearFenceLine(x, z, 3) || onRamp(x, z, 2.5)) continue;
    AN.add('bull', x, z, look(-a.dx, -a.dz), { x, z, r: 38 }, null);
    const b = line(id, s - 45);
    if (b) near('bullSign', ...sideOf(b, off * 0.4), { yaw: yawAlong(-b.dx, -b.dz), steep: 0.6 }, 3);
  }
  ensure('bullSign', -265, 250);

  // ------------------------------------------------------------------ magpies
  P.sites.forEach((site, i) => {
    if (site.night) return;
    const fl = P.fallLines[i];
    for (const s of site.theme ? [160] : [140, 320]) {
      const a = fl && fl.length > 2 ? lineAt(fl, s) : null;
      if (!a || a.end) continue;
      const [x, z] = sideOf(a, rng.range(16, 30) * (rng.chance(0.5) ? 1 : -1));
      if (P._animalOk(x, z)) AN.add('magpie', x, z, rng.range(0, TAU), { x, z, r: 24 }, null);
    }
  });

  // ------------------------------------------------------------------ wind turbines: across the line, blades down to the grass
  for (const [id, s, offs] of [['bigAir', 300, [0, 19, -19]], ['teHihi', 300, [0]], ['switchback', 500, [0, 20]], ['hamiltonsGap', 330, [3]]]) {
    const a = line(id, s);
    if (!a) continue;
    for (const off of offs) {
      let done = false;
      for (const along of [0, 12, -12, 24, -24]) {
        const b = line(id, s + along) || a;
        const [x, z] = sideOf(b, off);
        if (!can(x, z, 1.6, { steep: 0.35 }) || P._nearFall(x, z, 90) < 16 || onRamp(x, z, 4)) continue;
        X.addTurbine(x, z, yawAlong(-b.dx, -b.dz));
        occ.add(x, z, 1.6);
        done = true;
        break;
      }
      if (!done && !X.turbines.length) { const [x, z] = sideOf(a, off); X.addTurbine(x, z, yawAlong(-a.dx, -a.dz)); }
    }
  }

  // ------------------------------------------------------------------ the top-dresser: low along the faces, round, and back over the top
  {
    const pts = [];
    const low = (id, s, up = 9) => { const a = line(id, s); if (a) pts.push({ x: a.x, z: a.z, y: T.heightAt(a.x, a.z) + up }); };
    const at = (x, z, up) => pts.push({ x, z, y: T.heightAt(x, z) + up });
    low('gully', 105); low('trig', 100); low('damPaddock', 100); low('harbourView', 100);
    at(250, 530, 12); at(370, 565, 16); at(480, 640, 24); at(500, 745, 26);
    low('bigAir', 125, 17);
    at(190, 830, 30); at(0, 800, 28); at(-200, 770, 28); at(-330, 690, 26); at(-300, 590, 18);
    if (pts.length >= 8) X.addPlane(pts);
  }

  // ------------------------------------------------------------------ the hot-air balloon, at the show
  {
    const F = frame(VENUES.show);
    let spot = null;
    for (const a of [-140, -128, -88, -76, -150, -64, -52, 60, 72]) {
      for (const b of [8, -8, 12, -12, 17, -17]) { const [x, z] = F.at(a, b); if (can(x, z, 6.5, { steep: 0.25 })) { spot = [x, z]; break; } }
      if (spot) break;
    }
    if (!spot) spot = F.at(-134, 22);
    X.addBalloon(spot[0], spot[1]);
    occ.add(spot[0], spot[1], 6.5);
    placed.balloon = { x: spot[0], z: spot[1] };
  }

  // ------------------------------------------------------------------ flying foxes: off the steep faces, over whatever is below
  {
    const trees = P.trees.trees;
    const clearRun = (x0, z0, x1, z1) => {
      const g0 = T.heightAt(x0, z0), g1 = T.heightAt(x1, z1), Lr = Math.hypot(x1 - x0, z1 - z0);
      const drop = (g0 + 3.5) - (g1 + 3.0);
      if (drop < Lr * 0.1 || drop > Lr * 0.5) return 0;
      for (let u = 0.06; u < 0.97; u += 0.03) {
        const x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u, y = g0 + 3.5 - drop * u - 4 * Lr * 0.02 * u * (1 - u);
        const cl = y - T.heightAt(x, z);
        if (cl < 2.9 || cl > 32 || P._inBuilding(x, z, 2) || P._inWater(x, z, 0)) return 0;
      }
      for (const t of trees) {
        if (t.S && t.S.bush) continue;
        if (distToSeg(t.x, t.z, x0, z0, x1, z1) < 3 + (t.r || 1)) return 0;
      }
      return drop;
    };
    let made = 0;
    for (const id of ['gully', 'lighthouse', 'teHihi', 'switchback', 'hamiltonsGap', 'wreckers', 'bigAir', 'trig']) {
      if (made >= 2) break;
      const fl = fallOf(id);
      if (!fl) continue;
      let best = null;
      for (let s = 95; s <= 330; s += 15) {
        const a = lineAt(fl, s);
        if (!a || a.end || !can(a.x, a.z, 2.4, { steep: 0.75 })) continue;
        for (const turn of [0, 0.25, -0.25, 0.5, -0.5]) for (const len of [150, 125, 100]) {
          const c = Math.cos(turn), sn = Math.sin(turn), dx = a.dx * c - a.dz * sn, dz = a.dx * sn + a.dz * c;
          const x1 = a.x + dx * len, z1 = a.z + dz * len;
          if (!P._placeOk(x1, z1, 2) || P._nearFall(x1, z1, 80) < 14 || P._nearFenceLine(x1, z1, 2.5)) continue;
          const drop = clearRun(a.x, a.z, x1, z1);
          if (drop > 0 && (!best || drop > best.drop)) best = { a, x1, z1, dx, dz, drop };
        }
      }
      if (!best) continue;
      const zip = X.addZip(best.a.x, best.a.z, best.x1, best.z1);
      zip.dx = best.dx; zip.dz = best.dz;
      S.add('zipStart', best.a.x, best.a.z, yawAlong(best.dx, best.dz), { zip });
      occ.add(best.a.x, best.a.z, 2.6); occ.add(best.x1, best.z1, 2);
      made++;
    }
    if (!S.list.some((q) => q.type === 'zipStart')) {
      // (there is always one: straight down the trig's own line)
      const a = line('trig', 110) || { x: 1, z: 520, dx: 0, dz: -1 };
      const zip = X.addZip(a.x, a.z, a.x + a.dx * 110, a.z + a.dz * 110);
      zip.dx = a.dx; zip.dz = a.dz;
      S.add('zipStart', a.x, a.z, yawAlong(a.dx, a.dz), { zip });
    }
  }

  // ------------------------------------------------------------------ somebody in every second portaloo
  {
    let k = 0;
    for (const o of S.list) {
      if (o.type !== 'portaloo' || o.never || (k++ % 2)) continue;
      o.inside = AN.add('person', o.x0, o.z0, rng.range(0, TAU), { x: o.x0, z: o.z0, r: 70 }, null,
        { look: 'looGuy', hidden: true, name: 'Bloke from the portaloo', award: A('looBloke', 150, 'Bowled the bloke from the portaloo', 'Portaloo blokes bowled') });
    }
  }

  // ------------------------------------------------------------------ warning signs on the hot wires
  {
    let k = 0, n = 0;
    for (const sp of P.fences.spans) {
      if (sp.type !== 'wire' || sp.open || !sp.line || !sp.line.hot || (k++ % 6) || n >= 140) continue;
      const mx = (sp.a.x + sp.b.x) / 2, mz = (sp.a.z + sp.b.z) / 2;
      S.add('shockSign', mx, mz, yawAlong(sp.b.x - sp.a.x, sp.b.z - sp.a.z));
      n++;
    }
    if (!n) S.add('shockSign', 0, 0, 0);
  }

  // ------------------------------------------------------------------ the night stage: possums, all the way down
  P.sites.forEach((site, i) => {
    if (!site.night) return;
    const fl = P.fallLines[i];
    if (!fl || fl.length < 3) return;
    const end = fl[fl.length - 1].s;
    for (let s = 28; s < Math.min(end, 560); s += rng.range(9, 15)) {
      const a = lineAt(fl, s);
      if (!a || a.end) break;
      const [x, z] = sideOf(a, rng.range(1.5, 13) * (rng.chance(0.5) ? 1 : -1));
      if (P._animalOk(x, z)) AN.add('possum', x, z, rng.range(0, TAU), { x, z, r: 9 }, null, { night: true });
    }
    // a few things to light the way: fire pits beside the line, hay to set alight
    for (const s of [70, 150, 240, 330]) {
      const a = lineAt(fl, s);
      if (!a || a.end) continue;
      near('firePit', ...sideOf(a, 7 * (s % 140 ? 1 : -1)), { steep: 0.5 }, 3);
      near('hayBale', ...sideOf(a, -4 * (s % 140 ? 1 : -1)), { steep: 0.5 }, 3);
      near('scarecrow', ...sideOf(a, 2.5), { steep: 0.6 }, 3);
    }
  });
  // ------------------------------------------------------------------ the homestead's own mess, where throws go now (1.22)
  // (since tyres turn down the hill they take the line down past the house rather than out across the paddock: bins, the
  // washing line, a trampoline and the gnomes are put out along it. Last, so nothing laid out before moves.)
  // (a row across the line each time, 18 m wide: a tyre runs a few metres to one side of the line or the other)
  for (const [s, things] of [[110, ['gnome', 'wheelieBin', 'gnome', 'wheelieBin', 'gnome', 'wheelieBin', 'gnome']],
    [160, ['wheelieBin', 'gnome', 'washingLine', 'gnome', 'wheelieBin', 'gnome', 'wheelieBin']],
    [220, ['gnome', 'trampoline', 'gnome', 'wheelieBin', 'gnome', 'wheelieBin', 'gnome']],
    [280, ['wheelieBin', 'gnome', 'wheelieBin', 'washingLine', 'gnome', 'wheelieBin', 'gnome']]]) {
    const a = line('homestead', s);
    if (!a) continue;
    things.forEach((kind, k) => near(kind, ...sideOf(a, (k - 3) * 3 + rng.range(-0.5, 0.5)), { steep: 0.6 }, 2));
  }
  P.placed = placed;
}
