// Fuji, 1.29: the open hill between the flats and the forest, filled with the fields that are really there under the
// mountain (CLAUDE.md 22b: no stretch of plain grass with nothing in it). Five kinds, dealt in turn over a grid:
//   shibazakura  the pink moss-phlox fields (the Fuji Shibazakura Festival): rows of pink, magenta, white and lilac
//                down the slope, a wooden viewing tower to topple, sprinklers that throw the tyre up, food stalls
//   solar        a solar farm on the hillside: rows of panels to smash, inverters that blow
//   vinyl        rows of vinyl greenhouses (strawberries) to tear through, the fertiliser silo that goes up
//   sunflower    a sunflower field (Yamanakako's flower park): stalks to flatten, sprinklers, a fuel drum
//   lavender     lavender rows (Kawaguchiko): purple stripes, bushes, sprinklers, the drier's propane
// The coloured rows are drawn over the ground (static); everything else is stuff (stuffAreas.js).
//
//   fujiFields(P, K, B) -> [{ type, x, z, yaw, hw, hd }]
const TAU = Math.PI * 2;
const KINDS = ['shibazakura', 'solar', 'vinyl', 'sunflower', 'shibazakura', 'lavender', 'solar', 'vinyl'];
const ROWS = {
  shibazakura: [0xe85a9a, 0xf2a8c8, 0xc8288a, 0xf4f0f2, 0xb88ad8],
  sunflower: [0xe8b81a, 0x5a8a2a],
  lavender: [0x8a6ac8, 0x6a5aa8],
};
// (half a field, across the slope and down it: the big size where it fits, smaller between the walls and the kickers)
const SIZES = [[28, 18], [20, 13], [14, 10]];

export function fujiFields(P, K, B) {
  const { T, rng, put, animalHerd, groundId, slope, occ } = K;
  const gb = B.sb.gb, out = [];
  let HW = 28, HD = 18;
  // a field's frame: local +z points down the hill (yaw from the fall line at its middle)
  const frame = (x, z) => {
    const e = 6, gx = T.heightAt(x + e, z) - T.heightAt(x - e, z), gz = T.heightAt(x, z + e) - T.heightAt(x, z - e), l = Math.hypot(gx, gz) || 1;
    // (down the hill is -gradient; THREE yaw: local +Z = (sin, cos))
    return Math.atan2(-gx / l, -gz / l);
  };
  const L = (f, lx, lz) => K.local(f.x, f.z, f.yaw, lx, lz);
  const fits = (f) => {
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const q = L(f, i * HW / 2, j * HD / 2), g = groundId(q.x, q.z);
      if (g !== 'pasture' && g !== 'longGrass') return false;
      if (T.heightAt(q.x, q.z) < 3 || slope(q.x, q.z) > 0.45) return false;
      if (!P._placeOk(q.x, q.z, 2) || P._nearFenceLine(q.x, q.z, 2) || K.nearPlanned(q.x, q.z, 2) || !occ.free(q.x, q.z, 2.5)) return false;
    }
    return true;
  };
  // rows of colour laid on the ground, down the slope (each 1.5 m wide, 2.2 m apart, cut every 4 m to follow the hill)
  const drape = (f, colors) => {
    let c = 0;
    for (let lx = -HW + 1; lx <= HW - 1; lx += 2.2, c++) {
      const col = colors[c % colors.length];
      for (let lz = -HD; lz < HD; lz += 4) {
        const a = L(f, lx - 0.75, lz), b = L(f, lx + 0.75, lz), cc = L(f, lx + 0.75, lz + 4), d = L(f, lx - 0.75, lz + 4);
        const y = (q) => [q.x, T.heightAt(q.x, q.z) + 0.1, q.z];
        const A = y(a), Bq = y(b), C = y(cc), D = y(d);
        const n = (Bq[2] - A[2]) * (C[0] - A[0]) - (Bq[0] - A[0]) * (C[2] - A[2]);
        if (n >= 0) gb.quad(A, Bq, C, D, col); else gb.quad(A, D, C, Bq, col);
      }
    }
  };
  const at = (f, type, lx, lz, yawAdd = 0, o = {}) => { const q = L(f, lx, lz); return put(type, q.x, q.z, f.yaw + yawAdd, { r: 0.6, maxSlope: 0.6, ...o }); };
  const people = (f, n, name) => animalHerd('person', f.x, f.z, Math.min(HW, HD), n, { look: 'villager', name });
  let k = 0;
  for (let gz = -320; gz <= 190; gz += 96) for (let gx = -900; gx <= 900; gx += 100) {
    const x = gx + rng.range(-20, 20), z = gz + rng.range(-18, 18);
    const f = { x, z, yaw: frame(x, z) };
    let ok = false;
    for (const [w, d] of SIZES) { HW = w; HD = d; if (fits(f)) { ok = true; break; } }
    if (!ok) continue;
    const type = KINDS[k++ % KINDS.length];
    Object.assign(f, { type, hw: HW, hd: HD });
    out.push(f);
    if (type === 'shibazakura') {
      drape(f, ROWS.shibazakura);
      at(f, 'viewTower', HW - 4, -HD + 4, 0, { r: 2.4, force: true });
      for (const lx of [-14, 0, 14]) at(f, 'sprinkler', lx + rng.range(-2, 2), rng.range(-6, 6), 0, { r: 1.6, maxSlope: 0.8 });
      at(f, 'yatai', -HW + 3, -HD - 3, Math.PI / 2, { r: 1.4 }); at(f, 'yatai', -HW + 3, -HD - 7, Math.PI / 2, { r: 1.4 });
      at(f, 'kerosene', -HW + 6, -HD - 5, 0, { r: 0.4 }); at(f, 'lpgCage', -HW + 7, -HD - 2, 0, { r: 0.7 });
      people(f, 8, 'Flower viewer');
    } else if (type === 'solar') {
      for (let lz = -HD + 3; lz <= HD - 3; lz += 5) for (let lx = -HW + 4; lx <= HW - 4; lx += 6.4) at(f, 'solarPanel', lx, lz, 0, { r: 1.4, maxSlope: 0.8 });
      at(f, 'solarInverter', 0, -HD - 3, 0, { r: 1.0 }); at(f, 'solarInverter', -HW + 2, 0, 0, { r: 1.0 }); at(f, 'solarInverter', HW - 2, 0, 0, { r: 1.0 });
      for (const lx of [-HW - 3, HW + 3]) at(f, 'sprinkler', lx, rng.range(-8, 8), 0, { r: 1.6, maxSlope: 0.8 });
    } else if (type === 'vinyl') {
      for (let lx = -HW + 3.5; lx <= HW - 3.5; lx += 7) for (const lz of [-9, 9]) at(f, 'vinylHouse', lx, lz, 0, { r: 2.4, maxSlope: 0.8 });
      at(f, 'fertiliserSilo', HW + 4, -HD + 4, 0, { r: 1.6 }); at(f, 'keiTruck', HW + 4, -HD + 10, Math.PI / 2, { r: 1.4 });
      at(f, 'kerosene', -HW - 2, 0, 0, { r: 0.4 }); at(f, 'sprinkler', 0, 0, 0, { r: 1.6, maxSlope: 0.8 });
      people(f, 3, 'Strawberry picker');
    } else if (type === 'sunflower') {
      drape(f, ROWS.sunflower);
      for (let lx = -HW + 2; lx <= HW - 2; lx += 4.4) for (let lz = -HD + 2; lz <= HD - 2; lz += 4.5) if (rng.chance(0.6)) at(f, 'sunflower', lx + rng.range(-0.6, 0.6), lz + rng.range(-1, 1), rng.range(0, TAU), { r: 0.7, maxSlope: 0.8 });
      for (const lx of [-12, 12]) at(f, 'sprinkler', lx, rng.range(-6, 6), 0, { r: 1.6, maxSlope: 0.8 });
      at(f, 'redDrum', HW + 2, 0, 0, { r: 0.5 }); at(f, 'fertiliserSilo', -HW - 4, HD - 4, 0, { r: 1.6 });
      people(f, 4, 'Visitor');
    } else {
      drape(f, ROWS.lavender);
      for (let lx = -HW + 1; lx <= HW - 1; lx += 4.4) for (let lz = -HD + 2; lz <= HD - 2; lz += 5) if (rng.chance(0.45)) at(f, 'lavender', lx, lz, 0, { r: 0.6, maxSlope: 0.8 });
      for (const lx of [-14, 14]) at(f, 'sprinkler', lx, rng.range(-6, 6), 0, { r: 1.6, maxSlope: 0.8 });
      at(f, 'lpgCage', HW + 2, -4, 0, { r: 0.7 }); at(f, 'lpgCage', HW + 2, -2, 0, { r: 0.7 }); at(f, 'yatai', HW + 4, 6, -Math.PI / 2, { r: 1.4 });
      people(f, 5, 'Visitor');
    }
    // (nothing else is laid on a field after it: trees, rocks and the rest keep off)
    for (const lx of [-HW * 0.66, 0, HW * 0.66]) for (const lz of [-HD * 0.5, HD * 0.5]) { const q = L(f, lx, lz); occ.add(q.x, q.z, 11); }
  }
  return out;
}
