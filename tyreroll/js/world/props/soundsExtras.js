// Kenepuru, 1.31: the station filled edge to edge (CLAUDE.md 22b, 22c, 22d). Laid out after the farm (props.js lays the
// paddocks, fences, woolshed, baches and stock as for Awhitu), each set piece a thing really there in the Sounds:
//   the skid site     in the clear-fell: the hauler's tower, log stacks, the loader, the burn-off heaps, chainsaw fuel,
//                     the crew in hi-vis
//   the woolshed      the shearing gang's bales, the press, fleeces, the overhead diesel tank, the dogs' kennels,
//                     baleage along the paddock's edge
//   the topdressing   the loader's fertiliser bin and a heap of super on the ridge, avgas drums
//   the bay           a kids' rugby game on the flattest grass, the camping ground (campervans, tents, the long drop,
//                     kayaks, a barbie), cray pots and fish bins by the jetty, kelp on the shingle, outboard tanks
//   the ridge         the Queen Charlotte Track's trampers and mountain bikers, the DOC trap line and its signs
//   the road          fun letterboxes along Kenepuru Road
// and last every 100 m square of land gets things that speed a tyre up, things that blow up and ten things in all,
// each chosen by its ground.
//
//   soundsExtras(P, feats) -> counts of what was placed (P.soundsExtras)
import { kitTools } from './kits.js';
import { featurePoints, pointInPoly, GeoBuilder, THREE } from './util.js';
import { EDGE_WALL } from './edgeWall.js';

const TAU = Math.PI * 2;
const INNER = EDGE_WALL.r - EDGE_WALL.half - 1, R_MAX = 3.5;
// the radius each kind needs clear round it (the rest 0.6)
const R = { campervan: 3.2, chipCaravan: 2.8, boatTrailer: 2.4, grader: 2.8, cellTower: 1.6, stockRamp: 2.4, ropeSwing: 1.6, furSeal: 0.9, haulerTower: 3.0, fertiliserBin: 2.2, burnPile: 2.6, superHeap: 2.8, skidTrack: 3.0, bushStream: 2.6, kelpPile: 2.6,
  fallenLog: 2.4, baleage: 1.0, logPile: 1.9, farmFuelTank: 1.6, digger: 3.4, rugbyPosts: 3.0, tent: 1.3, longDrop: 1.0, woolBale: 0.8, kennel: 0.8 };

const PEOPLE = {
  forester: { look: 'forester', name: 'Forestry worker', award: { key: 'forester', pts: 160, hit: 'Bowled the faller!', line: 'Forestry crew bowled', group: 'animal' } },
  shearer: { look: 'shearer', name: 'Shearer', award: { key: 'shearer', pts: 160, hit: 'Bowled a shearer! Smoko', line: 'Shearers bowled', group: 'animal' } },
  farmer: { look: 'swanndri', name: 'Farmer', award: { key: 'farmerNz', pts: 150, hit: 'Bowled the cocky!', line: 'Farmers bowled', group: 'animal' } },
  tramper: { look: 'tramper', name: 'Tramper', award: { key: 'tramper', pts: 140, hit: 'Bowled a tramper! Kia ora', line: 'Trampers bowled', group: 'animal' } },
  biker: { look: 'biker', name: 'Mountain biker', award: { key: 'biker', pts: 170, hit: 'Took out a mountain biker!', line: 'Mountain bikers bowled', group: 'animal' } },
  kid: { look: 'rugbyKid', name: 'Junior rugby player', award: { key: 'rugbyKid', pts: 120, hit: 'Tackled! Penalty to the tyre', line: 'Rugby kids tackled', group: 'animal' } },
  camper: { look: 'beachSun', name: 'Camper', award: { key: 'camper', pts: 110, hit: 'Bowled a camper!', line: 'Campers bowled', group: 'animal' } },
};

let _stripMat = null;
const stripMat = () => _stripMat || (_stripMat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));

export function soundsExtras(P, feats) {
  const K = kitTools(P);
  const { T, rng, occ, local, animalHerd, groundId, slope } = K;
  // (nothing behind the edge wall, where no tyre can reach)
  const put = (type, x, z, yaw, o = {}) => (Math.max(Math.abs(x), Math.abs(z)) > INNER - (o.r || 0.8) ? null : K.put(type, x, z, yaw, { r: R[type] || 0.6, ...o }));
  const f = (t) => feats.find((q) => q.type === t);
  const out = { skid: 0, shed: 0, topdress: 0, rugby: null, camp: 0, ridge: 0, letterboxes: 0, fill: 0 };

  // ---------- what is there already, so nothing is set down on it: the stuff, the trees, the kickers' run-ups
  for (const o of P.stuff.list) occ.add(o.x0, o.z0, 1.0);
  for (const t of P.trees.trees) occ.add(t.x, t.z, Math.min(2.5, t.r || 1));
  for (const k of feats) if (k.type === 'kicker') for (let s = -2; s <= k.L + 9; s += 3) occ.add(k.x + k.dx * s, k.z + k.dz * s, k.W / 2 + 4.5);
  // (and the lanes the log trucks and campervans drive in: 1.5 m either side of the middle, 1.25 m half-width)
  for (const rd of P.roads) if (rd.traffic) for (let i = 1; i < rd.pts.length; i++) {
    const a = rd.pts[i - 1], b = rd.pts[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
    for (let k = 0; k <= n; k++) occ.add(a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n, 2.9);
  }

  // a clear flat patch: the flattest of a grid of candidates inside test(x, z), w x d (local), every corner on good ground
  const flattest = (x0, x1, z0, z1, step, w, d, test) => {
    let best = null;
    for (let z = z0; z <= z1; z += step) for (let x = x0; x <= x1; x += step) {
      let ok = true, lo = Infinity, hi = -Infinity;
      for (let i = -2; i <= 2 && ok; i++) for (let j = -2; j <= 2 && ok; j++) {
        const px = x + i * w / 4, pz = z + j * d / 4, y = T.heightAt(px, pz);
        if (!test(px, pz) || y < 2 || !P._placeOk(px, pz, 2) || P._nearFenceLine(px, pz, 2) || !occ.free(px, pz, 2)) ok = false;
        lo = Math.min(lo, y); hi = Math.max(hi, y);
      }
      if (ok && (!best || hi - lo < best.d)) best = { x, z, d: hi - lo };
    }
    return best;
  };

  // ---------- the skid site in the clear-fell
  const cf = f('clearfell');
  if (cf) {
    const poly = cf.polygon;
    const s = flattest(-900, -520, -380, 220, 20, 36, 30, (x, z) => pointInPoly(x, z, poly));     // (not hard against the edge wall)
    if (s) {
      const A = (lx, lz) => local(s.x, s.z, 0, lx, lz);
      const at = (type, lx, lz, yaw, o) => { const q = A(lx, lz); if (put(type, q.x, q.z, yaw, o)) out.skid++; };
      at('haulerTower', 0, 8, Math.PI / 2, { maxSlope: 0.5 });
      for (let k = 0; k < 4; k++) at('logPile', -12 + k * 4.2, -6, 0, { maxSlope: 0.6 });
      at('digger', 10, -4, rng.range(0, TAU), { maxSlope: 0.6 });
      for (let k = 0; k < 3; k++) at('chainsawFuel', 14 + k * 0.8, 6, rng.range(0, TAU), { maxSlope: 0.8 });
      at('burnPile', -14, 12, 0, { maxSlope: 0.8 });
      at('burnPile', 16, 14, 0, { maxSlope: 0.8 });
      at('redDrum', 4, -12, 0, {});
      at('redDrum', 5, -12.8, 0, {});
      animalHerd('person', s.x, s.z, 14, 5, PEOPLE.forester);
    }
    // stumps and skid tracks all over the clear-fell
    for (let t = 0; t < 900; t++) {
      const x = rng.range(-1000, -500), z = rng.range(-420, 260);
      if (!pointInPoly(x, z, poly)) continue;
      if (rng.chance(0.3)) { if (put('skidTrack', x, z, rng.range(0, TAU), { maxSlope: 0.9 })) out.skid++; }
      else if (put('pineStump', x, z, 0, { maxSlope: 1.0, r: 0.5 })) out.skid++;
    }
  }

  // ---------- the woolshed: the gang's bales, the press, the dogs, the diesel tank
  const ws = f('woolshedSite');
  if (ws) {
    const around = (types, R0, gap = 1.2) => {
      const a0 = rng.range(0, TAU);
      let n = 0;
      // (round the shed's footprint, ring after ring outwards until everything has a place)
      for (let s = 0; s < 120 && n < types.length; s++) {
        const a = a0 + s * TAU / 30 + Math.floor(s / 30) * 0.1, Rr = R0 + Math.floor(s / 30) * gap * 2 + (s % 2) * gap;
        if (put(types[n], ws.x + Math.cos(a) * Rr, ws.z + Math.sin(a) * Rr, (ws.yaw || 0) + rng.range(-0.2, 0.2), { maxSlope: 0.8 })) { n++; out.shed++; }
      }
    };
    const R0 = Math.hypot(ws.w / 2, ws.d / 2) + 5;       // (clear of the shed's footprint, which reaches 3 m past its corners)
    around(['woolBale', 'woolBale', 'woolBale', 'woolBale', 'woolBale', 'woolPress', 'fleece', 'fleece', 'farmFuelTank', 'kennel', 'kennel', 'kennel', 'kennel', 'hayBale', 'oilDrum'], R0);
    animalHerd('person', ws.x, ws.z, R0 + 4, 4, PEOPLE.shearer);
    animalHerd('person', ws.x, ws.z, R0 + 8, 2, PEOPLE.farmer);
    animalHerd('dog', ws.x, ws.z, R0 + 6, 5, { name: 'Heading dog' });
  }

  // ---------- the topdressing strip on the tops: white tyres down its edges, the loader's bin, the super and the avgas at
  // the east end where the Fletcher loads, the windsock halfway along (the strip itself is the plane's: props.js)
  const strip = f('farmStrip');
  if (strip) {
    for (let x = strip.x0; x <= strip.x1 + 0.01; x += 30) for (const side of [-1, 1]) {
      if (put('stripTyre', x, strip.z + side * (strip.hw + 1.2), 0, { force: true, r: 0.4 })) out.topdress++;
    }
    const ex = strip.x1 - 8, nz = strip.z + strip.hw + 19;     // (above the strip's cut bank)
    for (const [type, dx, dz] of [['fertiliserBin', 0, 0], ['superHeap', -11, 4], ['superHeap', 11, 5], ['digger', -4, 12], ['avgasDrum', -20, -1], ['avgasDrum', -21.2, -1], ['avgasDrum', -20.6, 0.2], ['farmFuelTank', 22, 2]]) {
      if (put(type, ex + dx, nz + dz, 0, { maxSlope: 0.6 })) out.topdress++;
    }
    if (put('windsock', (strip.x0 + strip.x1) / 2, strip.z + strip.hw + 8, 0, { maxSlope: 0.6 })) out.topdress++;
    animalHerd('person', ex, nz + 6, 6, 2, PEOPLE.farmer);
    out.strip = { x: ex, z: nz };
    // the strip drawn: mown shorter and paler than the paddock, the plane's wheel tracks worn down it
    // (2 m pieces, 12 cm up, drawn pulled towards the camera: no flicker where the ground's own triangles cross it)
    const gb = new GeoBuilder(), H = (x, z) => T.heightAt(x, z) + 0.12;
    const up = (a, b, c, d, col) => { const n = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); if (n >= 0) gb.quad(a, b, c, d, col); else gb.quad(a, d, c, b, col); };
    const band = (z0, z1, col, dy) => {
      const nz = Math.max(1, Math.round((z1 - z0) / 2));
      for (let x = strip.x0; x < strip.x1; x += 2) for (let k = 0; k < nz; k++) {
        const x1 = Math.min(strip.x1, x + 2), za = z0 + (z1 - z0) * k / nz, zb = z0 + (z1 - z0) * (k + 1) / nz;
        up([x, H(x, za) + dy, za], [x1, H(x1, za) + dy, za], [x1, H(x1, zb) + dy, zb], [x, H(x, zb) + dy, zb], col);
      }
    };
    band(strip.z - strip.hw, strip.z + strip.hw, 0xa8b064, 0);
    for (const e of [-1.7, 1.7]) band(strip.z + e - 0.35, strip.z + e + 0.35, 0x8a8648, 0.08);
    const mesh = new THREE.Mesh(gb.build(), stripMat());
    mesh.name = 'farmStrip'; mesh.receiveShadow = true;
    P.kitMeshes = [mesh];          // (the Sounds lay out nothing else of their own: a fresh list each time the place is laid out)
  }

  // ---------- the bay: a kids' rugby game on the flattest grass, the camping ground, the jetty's gear, kelp
  {
    const s = flattest(-760, 760, -560, -150, 16, 70, 44, (x, z) => (groundId(x, z) === 'pasture' || groundId(x, z) === 'longGrass') && !(P.trackOut && P.trackOut(x, z, 3)));
    if (s) {
      const A = (lx, lz) => local(s.x, s.z, 0, lx, lz);
      // (the field is 70 m along x and 44 across: the posts at the two ends, their crossbars across the field)
      for (const lx of [-34, 34]) { const q = A(lx, 0); if (put('rugbyPosts', q.x, q.z, Math.PI / 2, { maxSlope: 0.4 })) out.posts = (out.posts || 0) + 1; }
      const n = animalHerd('person', s.x, s.z, 22, 14, PEOPLE.kid);
      animalHerd('person', A(0, -27).x, A(0, -27).z, 5, 6, { look: 'person', name: 'Rugby parent', award: { key: 'parent', pts: 90, hit: 'Bowled a sideline parent', line: 'Parents bowled', group: 'animal' } });
      for (let k = 0; k < 3; k++) { const q = A(-6 + k * 2, -29); put('chillyBin', q.x, q.z, 0, {}); }
      out.rugby = { x: s.x, z: s.z, kids: n };
      // the pitch is kept clear: nothing of the farm or the camp on it, and nothing laid out on it afterwards
      const fx = s.x, fz = s.z, mine = new Set(['rugbyPosts', 'chillyBin']);
      P.stuff.never((o) => !mine.has(o.type) && Math.abs(o.x0 - fx) < 38 && Math.abs(o.z0 - fz) < 25);
      P.trees.never((t) => Math.abs(t.x - fx) < 38 + (t.r || 0) && Math.abs(t.z - fz) < 25 + (t.r || 0));
      for (let lx = -38; lx <= 38; lx += 4) for (let lz = -24; lz <= 24; lz += 4) occ.add(fx + lx, fz + lz, 3);
      if (P._keepOff) P._keepOff.push({ x: fx, z: fz, hx: 38, hz: 25 });
    }
    const bay = (f('baches') || {}).houses || [];
    if (bay.length) {
      const cx = bay.reduce((t, h) => t + h.x, 0) / bay.length, cz = bay.reduce((t, h) => t + h.z, 0) / bay.length;
      const camp = ['campervan', 'campervan', 'campervan', 'campervan', 'tent', 'tent', 'tent', 'tent', 'tent', 'tent', 'longDrop', 'kayak', 'kayak', 'kayak', 'bbq', 'gasBottle', 'gasBottle', 'picnicTable', 'outboardTank', 'outboardTank', 'chipCaravan'];
      for (let t = 0, n = 0; t < 600 && n < camp.length; t++) {
        const a = rng.range(0, TAU), d = rng.range(15, 130);
        if (put(camp[n], cx + Math.cos(a) * d, cz + Math.sin(a) * d, rng.range(0, TAU), { maxSlope: 0.4 })) { n++; out.camp++; }
      }
      animalHerd('person', cx, cz, 90, 10, PEOPLE.camper);
      // round every bach: its rain tank and its gas bottle
      for (const h of bay) {
        for (const type of ['rainTank', 'gasBottle', 'bachBbq']) {
          for (let t = 0; t < 12; t++) {
            const a = rng.range(0, TAU), d = Math.hypot(h.w, h.d) / 2 + 2 + rng.range(0, 2);
            if (put(type, h.x + Math.cos(a) * d, h.z + Math.sin(a) * d, rng.range(0, TAU), { maxSlope: 0.6 })) { out.camp++; break; }
          }
        }
      }
    }
    const jt = f('jetty');
    if (jt) for (const type of ['crayPot', 'crayPot', 'crayPot', 'fishBin', 'fishBin', 'outboardTank', 'outboardTank']) {
      for (let t = 0; t < 20; t++) { const a = rng.range(0, TAU), d = rng.range(5, 14); if (put(type, jt.x + Math.cos(a) * d, jt.z + Math.sin(a) * d, rng.range(0, TAU), { maxSlope: 0.6 })) { out.camp++; break; } }
    }
    // the boat ramp by the boatshed: tinnies on their trailers waiting to go in
    const bs = f('boatshed');
    if (bs) for (let t = 0, n = 0; t < 120 && n < 3; t++) {
      const a = rng.range(0, TAU), d = rng.range(9, 26), x = bs.x + Math.cos(a) * d, z = bs.z + Math.sin(a) * d;
      if (T.heightAt(x, z) < 0.8) continue;
      if (put('boatTrailer', x, z, (bs.yaw || 0) + Math.PI / 2 + rng.range(-0.3, 0.3), { maxSlope: 0.5 })) { n++; out.camp++; }
    }
    // the rope swing off the pōhutukawa at the west end of the beach
    const pohu = feats.find((q) => q.type === 'treeLine' && /hutukawa/.test(q.name || ''));
    if (pohu && pohu.points && pohu.points.length) {
      for (const p of [...pohu.points].sort((a, b) => a.x - b.x).slice(0, 4)) {
        if (put('ropeSwing', p.x, p.z - 6, Math.PI / 2, { maxSlope: 0.6, r: 1.6 })) { out.camp++; break; }
      }
    }
    // fur seals asleep on the rocks of the points
    for (let t = 0, n = 0; t < 1500 && n < 14; t++) {
      const x = rng.range(-960, 960), z = rng.range(-980, -300), y = T.heightAt(x, z);
      if (y < 0.3 || y > 5 || groundId(x, z) !== 'rock') continue;
      if (put('furSeal', x, z, rng.range(0, TAU), { maxSlope: 1.2 })) { n++; out.camp++; }
    }
    // kelp along the shingle
    for (let t = 0, n = 0; t < 800 && n < 30; t++) {
      const x = rng.range(-960, 960), z = rng.range(-960, -300), y = T.heightAt(x, z);
      if (y < 0.4 || y > 2.5 || groundId(x, z) !== 'sand') continue;
      if (put('kelpPile', x, z, rng.range(0, TAU), { maxSlope: 0.6 })) { n++; out.camp++; }
    }
  }

  // ---------- the cell tower on the west peak; the council grader and its cones on Kenepuru Road's verge
  {
    let best = null;
    for (let x = -800; x <= -480; x += 8) for (let z = 560; z <= 820; z += 8) { const y = T.heightAt(x, z); if (!best || y > best.y) best = { x, z, y }; }
    if (best) for (let t = 0; t < 30; t++) if (put('cellTower', best.x + rng.range(-12, 12), best.z + rng.range(-12, 12), rng.range(0, TAU), { maxSlope: 0.5, r: 1.6 })) { out.ridge++; break; }
    const rd = P.roads.find((q) => q.traffic);
    if (rd) {
      const pts = rd.pts;
      for (let frac = 0.3; frac < 0.9; frac += 0.04) {
        const k = Math.floor(pts.length * frac), a = pts[k], b = pts[Math.min(pts.length - 1, k + 1)], L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const dx = (b.x - a.x) / L, dz = (b.z - a.z) / L, nx = -dz, nz = dx;
        let done = false;
        for (const side of [1, -1]) {
          if (!put('grader', a.x + nx * side * 8, a.z + nz * side * 8, Math.atan2(-dz, dx), { maxSlope: 0.6, r: 2.6 })) continue;
          for (let q = -3; q <= 3; q++) if (put('roadCone', a.x + nx * side * 4.4 + dx * q * 4, a.z + nz * side * 4.4 + dz * q * 4, 0, { maxSlope: 0.8, r: 0.3 })) out.ridge++;
          out.ridge++; done = true; break;
        }
        if (done) break;
      }
    }
  }

  // ---------- the ridge: the Queen Charlotte Track's trampers and bikers, the trap line along it
  for (let x = -940, last = -Infinity; x <= 940; x += 10) {
    // (the track keeps to the crest: the highest point of the row between z 560 and 760)
    let bz = 0, by = -Infinity;
    for (let z = 520; z <= 800; z += 10) { const y = T.heightAt(x, z); if (y > by) { by = y; bz = z; } }
    if (x - last < 45) continue;
    if (put(rng.chance(0.75) ? 'docTrap' : 'docSign', x + rng.range(-3, 3), bz + rng.range(-6, 6), rng.range(0, TAU), { maxSlope: 0.9 })) { last = x; out.ridge++; }
    if (rng.chance(0.12)) animalHerd('person', x, bz, 8, 2, PEOPLE.tramper);
    else if (rng.chance(0.1)) animalHerd('person', x, bz, 8, 1, PEOPLE.biker);
  }
  // and down both gullies' bush edges
  for (const g of feats.filter((q) => q.type === 'gully')) {
    for (const p of featurePoints(g) || []) for (const side of [-1, 1]) {
      const x = p.x + side * (g.scrubWidth || 120) / 2, z = p.z;
      if (put('docTrap', x, z, rng.range(0, TAU), { maxSlope: 1.0, r: 0.5 })) out.ridge++;
    }
  }

  // ---------- Kenepuru Road: fun letterboxes, one every 90-150 m at its edge
  const road = feats.find((q) => q.type === 'road' && /Kenepuru/.test(q.name || ''));
  const rp = road ? featurePoints(road) || [] : [];
  for (let k = 1, s = 0, next = 60; k < rp.length; k++) {
    const a = rp[k - 1], b = rp[k], L = Math.hypot(b.x - a.x, b.z - a.z);
    s += L;
    if (s < next || L < 1e-6) continue;
    next = s + rng.range(90, 150);
    const nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L, side = rng.chance(0.5) ? 1 : -1, off = (road.width || 4.6) / 2 + 2.2;     // (just clear of the log trucks' sides)
    if (put('funLetterbox', b.x + nx * off * side, b.z + nz * off * side, Math.atan2(nx * side, nz * side), { maxSlope: 1.0, r: 0.5 })) out.letterboxes++;
  }

  // ---------- last: every 100 m square of land gets two speed things, two bangs and ten in all, by its ground
  out.fill = fillSquares(P, feats, K, put);
  return out;
}

function fillSquares(P, feats, K, put) {
  const { T, rng, groundId } = K;
  const key = (x, z) => Math.floor((x + 1000) / 100) * 100 + Math.floor((z + 1000) / 100);
  const speedy = new Map(), bangs = new Map(), any = new Map();
  const bump = (m, x, z) => m.set(key(x, z), (m.get(key(x, z)) || 0) + 1);
  for (const q of feats) if (q.type === 'kicker') bump(speedy, q.x, q.z);
  for (const o of P.stuff.list) {
    const Z = o.T.zone;
    bump(any, o.x0, o.z0);
    if ((Z && (Z.vy || Z.push || Z.slow > 1)) || o.T.bounce) bump(speedy, o.x0, o.z0);
    if (o.T.boom || o.T.rocket) bump(bangs, o.x0, o.z0);
  }
  const SPEED_BY = { pasture: ['baleage', 'stockRamp'], longGrass: ['baleage', 'fallenLog', 'stockRamp'], scrub: ['fallenLog', 'bushStream', 'skidTrack'], mud: ['skidTrack'],
    sand: ['kelpPile'], rock: ['fallenLog', 'kelpPile'], shell: ['kelpPile'] };
  const BANG_BY = { pasture: ['redDrum', 'gasBottle', 'chainsawFuel'], longGrass: ['chainsawFuel', 'redDrum'], scrub: ['chainsawFuel', 'burnPile'], mud: ['burnPile', 'chainsawFuel'],
    sand: ['outboardTank', 'gasBottle'], rock: ['outboardTank', 'chainsawFuel'], shell: ['outboardTank'] };
  const UNIQUE = { pasture: ['hayBale', 'oldTyre', 'fleece', 'docTrap'], longGrass: ['docTrap', 'pineStump', 'oldTyre'], scrub: ['docTrap', 'docSign', 'pineStump', 'logPile'],
    mud: ['logPile', 'pineStump'], sand: ['crayPot', 'fishBin', 'kayak'], rock: ['crayPot', 'docTrap'], shell: ['crayPot', 'fishBin'] };
  const EVERY_BY = {};
  for (const g of Object.keys(SPEED_BY)) EVERY_BY[g] = [...SPEED_BY[g], ...BANG_BY[g], ...UNIQUE[g]];
  let n = 0;
  for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) {
    const x0 = -1000 + i * 100, z0 = -1000 + j * 100, k = i * 100 + j;
    for (const [m, BY, want] of [[speedy, SPEED_BY, 2], [bangs, BANG_BY, 2], [any, EVERY_BY, 12]]) {
      for (let t = 0; t < 160 && (m.get(k) || 0) < want; t++) {
        const x = x0 + 4 + rng.next() * 92, z = z0 + 4 + rng.next() * 92;
        if (Math.max(Math.abs(x), Math.abs(z)) > INNER - R_MAX) continue;
        if (T.heightAt(x, z) < 0.6) continue;
        const menu = BY[groundId(x, z)];
        if (!menu || !menu.length) continue;
        const type = rng.pick(menu);
        if (put(type, x, z, rng.range(0, TAU), { maxSlope: 1.0 })) { n++; m.set(k, (m.get(k) || 0) + 1); if (m !== any) any.set(k, (any.get(k) || 0) + 1); }
      }
    }
  }
  return n;
}
