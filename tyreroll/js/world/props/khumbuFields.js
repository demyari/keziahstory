// Nepal, 1.30: the open hill between the rice and the ice, filled with the farms that are really there on a Khumbu
// valley side (CLAUDE.md 22b: no stretch of plain grass with nothing in it). Dealt in turn over a grid:
//   potato     Khumbu's crop: brown furrows inside a dry stone wall, sacks dug and waiting, the irrigation channel
//   mustard    bright yellow rows, beehives along the edge (the honey), the hose sprinkler, a fuel drum
//   buckwheat  pink and white rows, the stooks drying, a sprinkler, the gas bottle of the farm kitchen
//   barley     gold rows, straw heaps to fly off, the threshing floor and its buffalo
//   marigold   orange rows for the Tihar garlands, baskets picked, the firecracker stall
//   rice       green and gold bands across the slope (the terraces), a channel along each, buffalo
//   greenhouse the lodges' polytunnels (Namche's greens), drums, a sprinkler
//   orchard    apple trees in rows, crates picked, pickers, a ladder of crates
//   yakPen     a round stone pen with the yaks in it, dung drying on the wall, saddles stacked, the herder's hut
//   school     the school house, its volleyball net, the Dashain swing, the children
//   helipad    a painted H on the hill, the rescue helicopter, beacons, avgas, the windsock
//   mill       the stone water mill over its race (the tyre rides the race), sacks of flour, the micro-hydro
// The coloured rows are drawn over the ground (static); everything else is stuff (stuffNepal.js).
//
//   khumbuFields(P, K, B, at) -> [{ type, x, z, yaw, hw, hd }]   (at(x, z): the rice mask)
import { EDGE_WALL } from './edgeWall.js';

const TAU = Math.PI * 2;
const KINDS = ['potato', 'mustard', 'yakPen', 'buckwheat', 'greenhouse', 'barley', 'marigold', 'orchard', 'potato', 'school', 'mustard', 'helipad',
  'buckwheat', 'mill', 'marigold', 'yakPen', 'barley', 'greenhouse'];
const ROWS = {
  potato: [0x6a5038, 0x4e3a28, 0x5a8a3a],
  mustard: [0xf2d21a, 0xe8c010, 0x6a9a2a],
  buckwheat: [0xf0c8d4, 0xf6eef0, 0xd89aac, 0x6a8a3a],
  barley: [0xd8b860, 0xc8a040, 0xe0c878],
  marigold: [0xf28a1a, 0xe86a10, 0x5a8a2a],
  rice: [0x7ab83a, 0x9ac84a, 0xd8c060],
};
const SIZES = [[26, 17], [19, 13], [13, 9]];
const EDGE_IN = EDGE_WALL.r - EDGE_WALL.half - 2;

export function khumbuFields(P, K, B, riceAt) {
  const { T, rng, put, animalHerd, groundId, slope, occ, tree } = K;
  const gb = B.sb.gb, out = [];
  let HW = 26, HD = 17;
  const frame = (x, z) => {
    const e = 6, gx = T.heightAt(x + e, z) - T.heightAt(x - e, z), gz = T.heightAt(x, z + e) - T.heightAt(x, z - e), l = Math.hypot(gx, gz) || 1;
    return Math.atan2(-gx / l, -gz / l);
  };
  const L = (f, lx, lz) => K.local(f.x, f.z, f.yaw, lx, lz);
  // the top of every run until it has dropped 40 m: no field there (its walls would cross the run where a tyre is still slow)
  const early = [];
  for (const fl of P.fallLines || []) {
    if (!fl || fl.length < 2) continue;
    const y0 = T.heightAt(fl[0].x, fl[0].z);
    for (const q of fl) { if (y0 - T.heightAt(q.x, q.z) >= 40) break; early.push(q); }
  }
  const fits = (f) => {
    // (all of it, its walls and what stands round it, inside the edge wall)
    for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) { const q = L(f, a * (HW + 5), b * (HD + 5)); if (Math.max(Math.abs(q.x), Math.abs(q.z)) > EDGE_IN) return false; }
    const c = Math.cos(f.yaw), sn = Math.sin(f.yaw);
    for (const q of early) {
      const dx = q.x - f.x, dz = q.z - f.z, lx = c * dx - sn * dz, lz = sn * dx + c * dz;
      if (Math.abs(lx) < HW + 8 && Math.abs(lz) < HD + 8) return false;
    }
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const q = L(f, i * HW / 2, j * HD / 2), g = groundId(q.x, q.z);
      if (g !== 'pasture' && g !== 'longGrass') return false;
      if (T.heightAt(q.x, q.z) < 3 || slope(q.x, q.z) > 0.5) return false;
      if (!P._placeOk(q.x, q.z, 2) || P._nearFenceLine(q.x, q.z, 2) || K.nearPlanned(q.x, q.z, 2) || !occ.free(q.x, q.z, 2.5)) return false;
    }
    return true;
  };
  const quad = (a, b, c, d, col, lift = 0.1) => {
    const y = (q) => [q.x, T.heightAt(q.x, q.z) + lift, q.z];
    const A = y(a), Bq = y(b), C = y(c), D = y(d);
    const n = (Bq[2] - A[2]) * (C[0] - A[0]) - (Bq[0] - A[0]) * (C[2] - A[2]);
    if (n >= 0) gb.quad(A, Bq, C, D, col); else gb.quad(A, D, C, Bq, col);
  };
  // rows of colour down the slope (1.5 m wide, 2.2 m apart, cut every 4 m to follow the hill)
  const drape = (f, colors) => {
    let c = 0;
    for (let lx = -HW + 1; lx <= HW - 1; lx += 2.2, c++) {
      const col = colors[c % colors.length];
      for (let lz = -HD; lz < HD; lz += 4) quad(L(f, lx - 0.75, lz), L(f, lx + 0.75, lz), L(f, lx + 0.75, lz + 4), L(f, lx - 0.75, lz + 4), col);
    }
  };
  // bands across the slope (the terraces: each band 3 m deep, a darker lip at its foot)
  const bands = (f, colors) => {
    let c = 0;
    for (let lz = -HD; lz < HD; lz += 3, c++) {
      const col = colors[c % colors.length];
      for (let lx = -HW; lx < HW; lx += 4) {
        quad(L(f, lx, lz), L(f, lx + 4, lz), L(f, lx + 4, lz + 2.5), L(f, lx, lz + 2.5), col);
        quad(L(f, lx, lz + 2.5), L(f, lx + 4, lz + 2.5), L(f, lx + 4, lz + 3), L(f, lx, lz + 3), 0x6a5a3a);
      }
    }
  };
  // a dry stone wall round the field, a gap in the middle of the top and bottom (the tyre's way in and out): two wall lines,
  // laid with the rest of the walls (kits.js buildWalls: each piece stood on the ground, the line counted as a wall)
  const wallRound = (f, kind = 'fieldWall', name = 'Potato field wall') => {
    const w = HW + 1.2, d = HD + 1.2, g = w * 0.18;
    for (const e of [-1, 1]) K.wall([L(f, e * g, -d), L(f, e * w, -d), L(f, e * w, d), L(f, e * g, d)], kind, name, true);
  };
  const at = (f, type, lx, lz, yawAdd = 0, o = {}) => { const q = L(f, lx, lz); return put(type, q.x, q.z, f.yaw + yawAdd, { r: 0.6, maxSlope: 0.7, ...o }); };
  const people = (f, n, name, look = 'villager') => animalHerd('person', f.x, f.z, Math.min(HW, HD), n, { look, name });
  const scatter = (f, type, n, r, o = {}) => { for (let k = 0, t = 0; k < n && t < n * 4; t++) if (at(f, type, rng.range(-HW + 2, HW - 2), rng.range(-HD + 2, HD - 2), rng.range(0, TAU), { r, ...o })) k++; };
  const BUFFALO = { look: 'buffalo', name: 'Water buffalo', award: { key: 'buffalo', pts: 260, hit: 'Bumped a buffalo!', line: 'Buffalo bumped', group: 'animal' },
    pop: { key: 'buffaloPop', pts: 600, hit: 'Buffalo exploded!!', line: 'Buffalo exploded', group: 'animal' }, roast: 'Buffalo momo!' };
  const YAK = { look: 'yak', name: 'Yak', award: { key: 'yak', pts: 280, hit: 'Bowled a yak!', line: 'Yaks bowled', group: 'animal' },
    pop: { key: 'yakPop', pts: 620, hit: 'Yak exploded!!', line: 'Yaks exploded', group: 'animal' }, roast: 'Yak steak!' };

  let k = 0, kr = 0;
  for (let gz = -540; gz <= 880; gz += 74) for (let gx = -940; gx <= 940; gx += 78) {
    const x = gx + rng.range(-18, 18), z = gz + rng.range(-16, 16);
    const f = { x, z, yaw: frame(x, z) };
    let ok = false;
    for (const [w, d] of SIZES) { HW = w; HD = d; if (fits(f)) { ok = true; break; } }
    if (!ok) continue;
    const hh = T.heightAt(x, z), rice = riceAt(x, z) > 0.5;
    // (the rice slope keeps to rice, buckwheat and marigolds; the high pastures to potatoes, yak pens and barley)
    let type;
    if (rice) type = ['rice', 'rice', 'marigold', 'buckwheat', 'mill', 'rice', 'mustard'][kr++ % 7];
    else { type = KINDS[k++ % KINDS.length]; if (hh > 380 && !['potato', 'yakPen', 'barley', 'helipad'].includes(type)) type = ['potato', 'yakPen', 'barley'][k % 3]; }
    Object.assign(f, { type, hw: HW, hd: HD });
    out.push(f);
    if (type === 'potato') {
      drape(f, ROWS.potato); wallRound(f);
      for (let j = 0; j < 4; j++) at(f, 'potatoSacks', -HW + 4 + j * 2.2, -HD - 3, 0, { r: 0.8 });
      at(f, 'kulo', 0, -HD + 1.5, Math.PI / 2, { r: 2.4, maxSlope: 0.8 }); at(f, 'kulo', HW * 0.5, rng.range(-4, 4), 0, { r: 2.4, maxSlope: 0.8 });
      at(f, 'doko', HW - 3, -HD - 3, 0, { r: 0.4 }); at(f, 'keroseneJerry', HW + 3, HD - 3, 0, { r: 0.3 });
      people(f, 2, 'Potato farmer');
    } else if (type === 'mustard') {
      drape(f, ROWS.mustard);
      for (let j = 0; j < 4; j++) at(f, 'beehive', -HW - 2.5, -HD + 4 + j * 2, 0, { r: 0.5 });
      for (const lx of [-HW / 2, HW / 2]) at(f, 'sprinkler', lx, rng.range(-5, 5), 0, { r: 1.6, maxSlope: 0.8 });
      at(f, 'redDrum', HW + 2, 0, 0, { r: 0.5 }); at(f, 'strawHeap', HW + 3, HD - 3, 0, { r: 1.5 });
      people(f, 2, 'Farmer');
    } else if (type === 'buckwheat') {
      drape(f, ROWS.buckwheat);
      for (let lx = -HW + 3; lx <= HW - 3; lx += 6) for (let lz = -HD + 3; lz <= HD - 3; lz += 6) if (rng.chance(0.5)) at(f, 'buckwheatStook', lx, lz, rng.range(0, TAU), { r: 0.6 });
      at(f, 'sprinkler', 0, 0, 0, { r: 1.6, maxSlope: 0.8 }); at(f, 'gasCylinder', -HW - 2, HD - 2, 0, { r: 0.3 });
      people(f, 2, 'Farmer');
    } else if (type === 'barley') {
      drape(f, ROWS.barley);
      for (const [lx, lz] of [[-HW / 2, -HD / 3], [HW / 2, HD / 3], [0, 0]]) at(f, 'strawHeap', lx, lz, rng.range(0, TAU), { r: 1.5 });
      at(f, 'milletStack', HW + 3, -HD + 3, 0, { r: 1.0 }); at(f, 'keroseneJerry', -HW - 2, -HD + 2, 0, { r: 0.3 }); at(f, 'riceSacks', -HW - 2, HD - 3, 0, { r: 0.7 });
      animalHerd('cow', f.x, f.z, Math.min(HW, HD), 2, BUFFALO, false);
    } else if (type === 'marigold') {
      drape(f, ROWS.marigold);
      for (let j = 0; j < 5; j++) at(f, 'marigoldBasket', -HW + 3 + j * (HW * 2 - 6) / 4, HD + 2.5, 0, { r: 0.5 });
      at(f, 'firecrackerStall', HW + 4, -HD + 4, -Math.PI / 2, { r: 1.3 }); at(f, 'sprinkler', 0, 0, 0, { r: 1.6, maxSlope: 0.8 });
      people(f, 4, 'Flower picker');
    } else if (type === 'rice') {
      bands(f, ROWS.rice);
      for (let lz = -HD + 3; lz < HD; lz += 9) at(f, 'kulo', rng.range(-HW / 2, HW / 2), lz, Math.PI / 2, { r: 2.4, maxSlope: 0.8 });
      at(f, 'riceSacks', HW + 2, 0, 0, { r: 0.7 }); at(f, 'scarecrow', rng.range(-HW / 2, HW / 2), rng.range(-HD / 2, HD / 2), 0, { r: 0.5 });
      at(f, 'strawHeap', -HW - 3, HD - 4, 0, { r: 1.5 });
      animalHerd('cow', f.x, f.z, Math.min(HW, HD), 2, BUFFALO, false);
    } else if (type === 'greenhouse') {
      for (let lx = -HW + 3; lx <= HW - 3; lx += 6) at(f, 'polytunnel', lx, 0, 0, { r: 2.6, maxSlope: 0.8 });
      at(f, 'waterDrum', HW + 2, -HD + 2, 0, { r: 0.4 }); at(f, 'waterDrum', HW + 2, -HD + 3.2, 0, { r: 0.4 }); at(f, 'gasCylinder', -HW - 2, 0, 0, { r: 0.3 });
      at(f, 'sprinkler', 0, -HD + 2, 0, { r: 1.6, maxSlope: 0.8 });
      people(f, 2, 'Gardener');
    } else if (type === 'orchard') {
      for (let lx = -HW + 3; lx <= HW - 3; lx += 6) for (let lz = -HD + 3; lz <= HD - 3; lz += 6) { const q = L(f, lx + rng.range(-0.5, 0.5), lz + rng.range(-0.5, 0.5)); tree('apple', q.x, q.z, 'orchard', 2.4, 0.8); }
      for (let j = 0; j < 6; j++) at(f, 'appleCrate', rng.range(-HW + 2, HW - 2), rng.range(-HD + 2, HD - 2), rng.range(0, TAU), { r: 0.45 });
      at(f, 'sprinkler', 0, -HD - 2, 0, { r: 1.6, maxSlope: 0.8 }); at(f, 'keroseneJerry', HW + 2, HD, 0, { r: 0.3 });
      people(f, 3, 'Apple picker');
    } else if (type === 'yakPen') {
      // (round: the walls in a ring, a gap on the downhill side; yaks inside; the hut beside it)
      const R = Math.min(HW, HD) - 2, ring = [];
      const nr = Math.ceil((TAU - 0.5) * R / 2.4);
      for (let q = 0; q <= nr; q++) { const a = 0.25 + q * (TAU - 0.5) / nr; ring.push(L(f, Math.sin(a) * R, Math.cos(a) * R)); }
      K.wall(ring, 'dryStoneWall', 'Yak pen wall', true);
      animalHerd('cow', f.x, f.z, R - 2, rng.int(4, 7), YAK, false);
      scatter(f, 'yakDung', 3, 1.0); at(f, 'yakSaddles', -R - 3, 0, 0, { r: 0.8 }); at(f, 'yakSaddles', -R - 3, 2, 0, { r: 0.8 });
      { const q = L(f, R + 6, -3); B.stoneHouse(q.x, q.z, f.yaw, 6, 5, false); }
      at(f, 'keroseneJerry', R + 2, 5, 0, { r: 0.3 }); at(f, 'darchog', 0, -R - 2, 0, { r: 0.3 });
      animalHerd('person', f.x, f.z, R, 1, { look: 'porter', name: 'Yak herder' });
    } else if (type === 'school') {
      { const q = L(f, 0, -HD + 5); B.stoneHouse(q.x, q.z, f.yaw, 16, 7, false); }
      at(f, 'volleyNet', 0, 4, 0, { r: 4.6, force: true });
      at(f, 'lingePing', HW - 5, HD - 5, 0, { r: 2.0, force: true });
      at(f, 'darchog', -HW + 2, -HD + 1, 0, { r: 0.3 }); at(f, 'waterDrum', HW - 2, -HD + 2, 0, { r: 0.4 }); at(f, 'gasCylinder', HW - 2, -HD + 3.2, 0, { r: 0.3 });
      animalHerd('person', f.x, f.z + 4, Math.min(HW, HD) - 3, 10, { look: 'villager', name: 'School kid', award: { key: 'schoolKid', pts: 90, hit: 'Bowled a school kid! They loved it', line: 'School kids bowled', group: 'animal' } });
    } else if (type === 'helipad') {
      // the pad: a white ring, the H; the beacons round it
      const R = 9;
      for (let a = 0; a < TAU; a += TAU / 24) quad(L(f, Math.sin(a) * R, Math.cos(a) * R), L(f, Math.sin(a + TAU / 24) * R, Math.cos(a + TAU / 24) * R),
        L(f, Math.sin(a + TAU / 24) * (R - 0.8), Math.cos(a + TAU / 24) * (R - 0.8)), L(f, Math.sin(a) * (R - 0.8), Math.cos(a) * (R - 0.8)), 0xf2f2ee, 0.12);
      for (const lx of [-2.5, 2.5]) quad(L(f, lx - 0.5, -3.5), L(f, lx + 0.5, -3.5), L(f, lx + 0.5, 3.5), L(f, lx - 0.5, 3.5), 0xf2f2ee, 0.13);
      quad(L(f, -2.5, -0.5), L(f, 2.5, -0.5), L(f, 2.5, 0.5), L(f, -2.5, 0.5), 0xf2f2ee, 0.13);
      for (let a = 0; a < TAU; a += TAU / 6) at(f, 'helipadBeacon', Math.sin(a) * (R + 1.2), Math.cos(a) * (R + 1.2), 0, { r: 0.3 });
      at(f, 'rescueHeli', 0, 0, Math.PI / 2, { r: 5, maxSlope: 0.8, force: true });
      for (let j = 0; j < 4; j++) at(f, 'avgasDrum', R + 4 + j * 0.8, -4, 0, { r: 0.35 });
      at(f, 'windsock', -R - 4, -R, 0, { r: 0.4 });
    } else {
      // the mill and its race straight down the hill, the flour sacks, the micro-hydro beside it
      at(f, 'waterMill', 0, 0, 0, { r: 3.0, force: true });
      at(f, 'waterMill', 0, 12, 0, { r: 3.0 });
      at(f, 'hydroTurbine', HW - 4, -HD + 4, 0, { r: 2.0 });
      for (let j = 0; j < 3; j++) at(f, 'riceSacks', -6 - j * 1.6, -4, 0, { r: 0.7 });
      at(f, 'potatoSacks', 6, -4, 0, { r: 0.8 }); at(f, 'doko', 7, -2, 0, { r: 0.4 });
      people(f, 2, 'Miller');
    }
    // (nothing else is laid on a field after it, and no wall is laid across it, but its own: kits.js wall(..., own))
    for (const lx of [-HW * 0.66, 0, HW * 0.66]) for (const lz of [-HD * 0.5, HD * 0.5]) { const q = L(f, lx, lz); occ.add(q.x, q.z, 11); }
    P.noWalls.push([f.x, f.z, Math.hypot(HW, HD) + 4]);
  }
  return out;
}
