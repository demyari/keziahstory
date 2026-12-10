// Nepal's Khumbu (terrain/ghandruk.js, 1.30): what stands on it. Everything a trek to Everest passes, each in its own
// place, and every 100 m square of land with things that speed the tyre up and things that blow up (CLAUDE.md 22b):
//   the ice ........ base camp's tents, its puja altar and oxygen, the rescue helicopter, ladders over the crevasses,
//                    seracs and blue ice down the glacier, cairns along the moraine
//   the airstrip ... the runway drawn (tarmac, its markings), the terminal, tower and hangar, the windsocks, avgas, the
//                    fuel bowser, baggage carts and rice sacks off the plane; the Twin Otter is traffic.js's
//   the monastery .. the gompa, its great drum, prayer wheels, butter lamps, long horns, the sand mandala, monks
//   the village .... lodges with mattress piles, gear racks, solar heaters and dishes, dung stacks, kerosene, trekkers
//   the rice ....... irrigation channels, straw heaps, rice sacks, scarecrows, buffalo; stone walls across the runs
//   the landslide .. scree chutes, loose boulders, gabions at its foot, the road crew's digger and dynamite, signs
//   the highway .... speed humps, milestones, chai stalls and petrol in bottles at the tea houses; trucks and buses
//   the river ...... hot springs and kayaks on the banks, the swing bridge; rafts are traffic.js's
//   the far side ... forest, cliff honey, mossy logs to jump
// layoutKhumbu(P, feats, K, B, tools): tools = { contourFences, runPieces, rowAcross } (kits.js).
import { featurePoints, mat, THREE } from './util.js';
import { N, CELL, X0 } from '../terrain/areaKit.js';
import { khumbuFields } from './khumbuFields.js';
import { khumbuExtras } from './khumbuExtras.js';
import { EDGE_WALL } from './edgeWall.js';

const TAU = Math.PI * 2;
const ASPHALT = 0x3e4044, PAINT = 0xe8e4d4, KERB = 0x8a8780;

/** Two triangles facing up (whichever way round the four points were given). */
function upQuad(gb, a, b, c, d, color) {
  const n = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  if (n >= 0) gb.quad(a, b, c, d, color); else gb.quad(a, d, c, b, color);
}

export function layoutKhumbu(P, feats, K0, B, tools) {
  // (nothing laid out behind the edge wall, where no tyre can reach)
  const K = { ...K0, put: (type, x, z, yaw, o) => (Math.max(Math.abs(x), Math.abs(z)) > INNER ? null : K0.put(type, x, z, yaw, o)) };
  const { T, rng, put, local, animalHerd, tree, groundId, slope } = K;
  const { contourFences, runPieces, rowAcross } = tools;
  const f = (t) => feats.find((q) => q.type === t);
  const all = (t) => feats.filter((q) => q.type === t);
  const gb = B.sb.gb;
  const PEOPLE = {
    villager: { look: 'villager', name: 'Villager' },
    trekker: { look: 'trekker', name: 'Trekker', award: { key: 'trekker', pts: 140, hit: 'Bowled a trekker! Namaste', line: 'Trekkers bowled', group: 'animal' } },
    porter: { look: 'porter', name: 'Porter', award: { key: 'porter', pts: 160, hit: 'Sorry, porter-ji!', line: 'Porters bumped', group: 'animal' } },
    climber: { look: 'trekker', name: 'Climber', award: { key: 'climber', pts: 180, hit: 'Bowled a climber! Summit fever', line: 'Climbers bowled', group: 'animal' } },
    monk: { look: 'monk', name: 'Monk', award: { key: 'monk', pts: 150, hit: 'Bumped a monk. He forgives you', line: 'Monks bumped', group: 'animal' } },
  };
  const BUFFALO = { look: 'buffalo', name: 'Water buffalo', award: { key: 'buffalo', pts: 260, hit: 'Bumped a buffalo!', line: 'Buffalo bumped', group: 'animal' },
    pop: { key: 'buffaloPop', pts: 600, hit: 'Buffalo exploded!!', line: 'Buffalo exploded', group: 'animal' }, roast: 'Buffalo momo!' };
  const YAK = { look: 'yak', name: 'Yak', award: { key: 'yak', pts: 280, hit: 'Bowled a yak!', line: 'Yaks bowled', group: 'animal' },
    pop: { key: 'yakPop', pts: 620, hit: 'Yak exploded!!', line: 'Yaks exploded', group: 'animal' }, roast: 'Yak steak!' };
  const MULE = { look: 'mule', name: 'Pack mule', award: { key: 'mule', pts: 200, hit: 'Bumped a mule!', line: 'Mules bumped', group: 'animal' },
    pop: { key: 'mulePop', pts: 380, hit: 'Mule sent flying!', line: 'Mules sent flying', group: 'animal' }, roast: 'Singed a mule!' };
  const CROW = { look: 'crow', name: 'House crow', award: { key: 'crow', pts: 150, hit: 'Got the crow!', line: 'Crows got', group: 'animal' }, roast: 'Toasted a crow!' };
  // round a building, outside its footprint (a disc of hypot(w, d) / 2 + 1): the kinds in turn at a ring of spots
  const around = (b, w, d, kinds, gapR = 0.6) => {
    const R0 = Math.hypot(w / 2, d / 2) + 1, a0 = rng.range(0, TAU), placed = [];
    let n = 0;
    for (let s = 0; s < 16 && n < kinds.length; s++) {
      const type = kinds[n], r = STUFF_R[type] || 0.6, a = a0 + s * TAU / 16 + (s % 2) * 0.1, R = R0 + r + gapR + (s % 3) * 0.8;
      const x = b.x + Math.cos(a) * R, z = b.z + Math.sin(a) * R;
      if (put(type, x, z, (b.yaw || 0) + rng.range(-0.2, 0.2), { r, maxSlope: 0.9 })) { n++; placed.push({ x, z }); }
    }
    return placed;
  };
  const at = (p, type, lx, lz, yawAdd = 0, o = {}) => { const q = local(p.x, p.z, p.yaw || 0, lx, lz); return put(type, q.x, q.z, (p.yaw || 0) + yawAdd, o); };

  // ---------- first, before anything is set down: the runway is the plane's, the jumps are the tyre's
  const strip = f('airstrip');
  if (strip) {
    const x0 = strip.x - strip.hw - 1, x1 = strip.x + strip.hw + 1, z0 = strip.end - 2, z1 = strip.top + 6;
    for (let z = z0; z <= z1; z += 4) for (let x = x0; x <= x1; x += 4) K.occ.add(x, z, 2.6);
    for (let z = z0; z <= z1; z += 8) P.noWalls.push([strip.x, z, strip.hw + 6]);
    // the plane's way on its wheels, from the apron onto the runway: its wings are 20 m across, so nothing within 10.5 m
    const fp = f('flightPath'), taxi = [];
    if (fp) for (const p of fp.points) { if (p.z < strip.end - 1 && taxi.length > 3) break; taxi.push(p); }
    const taxiD = (x, z) => {
      let d = Infinity;
      for (let k = 1; k < taxi.length; k++) {
        const a = taxi[k - 1], b = taxi[k], vx = b.x - a.x, vz = b.z - a.z, L2 = vx * vx + vz * vz || 1, t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / L2));
        d = Math.min(d, Math.hypot(x - a.x - vx * t, z - a.z - vz * t));
      }
      return d;
    };
    for (let k = 1; k < taxi.length; k++) if (taxi[k].z > strip.top - 70) K.occ.add(taxi[k].x, taxi[k].z, 10.5);
    // (whatever is dealt out each roll keeps off it too: P._placeOk asks this)
    // (and 12 m past its foot, where the plane has only just left the ground)
    P.trackOut = (x, z, pad = 0) => (Math.abs(x - strip.x) < strip.hw + 1 + pad && z > strip.end - 12 - pad && z < strip.top + 6 + pad)
      || (z > strip.top - 80 && taxiD(x, z) < 10.5 + pad);
    strip.taxiD = taxiD;
  }
  for (const k of all('kicker')) {
    for (let s = -2; s <= k.L + 9; s += 3) K.occ.add(k.x + k.dx * s, k.z + k.dz * s, k.W / 2 + 4.5);
    for (let s = 0; s <= k.L + 10; s += 4) P.noWalls.push([k.x + k.dx * s, k.z + k.dz * s, k.W / 2 + 5]);
  }

  // ---------- buildings
  const gompa = f('gompa'), stupa = f('stupa'), bridge = f('suspensionBridge'), village = f('village'), bazaar = f('bazaar');
  if (gompa) B.gompa(gompa.x, gompa.z, gompa.yaw || 0, gompa.w || 16, gompa.d || 12);
  if (stupa) B.stupa(stupa.x, stupa.z, 0, 1);
  const ch = f('chortens');
  for (const c of ch ? ch.list : []) B.chorten(c.x, c.z, 0);          // (its own footprint with it)
  if (bridge) B.suspensionBridge(bridge.x0, bridge.z0, bridge.y0, bridge.x1, bridge.z1, bridge.y1);
  const houses = village ? village.houses || [] : [];
  const teaHouses = bazaar ? bazaar.houses || [] : [];
  for (const h of [...houses, ...teaHouses]) {
    if (h.kind === 'tin') B.tinShed(h.x, h.z, h.yaw, h.w, h.d);
    else B.stoneHouse(h.x, h.z, h.yaw, h.w, h.d, h.kind === 'lodge');
  }
  // the airstrip's buildings: the terminal, the control tower (a stone house on a stone house), the tin hangar
  if (strip) {
    const tm = strip.terminal, tw = strip.tower, hg = strip.hangar;
    B.stoneHouse(tm.x, tm.z, tm.yaw, 18, 9, true);
    B.stoneHouse(tw.x, tw.z, tw.yaw, 6, 6, true);
    B.tinShed(hg.x, hg.z, hg.yaw, 16, 12);
    drawRunway(P, strip, gb);
  }
  for (const w of all('maniWall')) { const pts = featurePoints(w); if (pts && pts.length > 1) B.maniWall(pts); }
  const fl = f('prayerFlags');
  for (const l of fl ? fl.lines || [] : []) B.flagLine(P.extras.fixed, l.a, l.b, mat, THREE);
  // (no wall across a building's ground, the bridge's ends, base camp)
  for (const h of [...houses, ...teaHouses]) P.noWalls.push([h.x, h.z, Math.max(h.w, h.d) / 2 + 6]);
  if (gompa) P.noWalls.push([gompa.x, gompa.z, 30]);
  if (stupa) P.noWalls.push([stupa.x, stupa.z, 24]);
  const bc = f('baseCamp');
  if (bc) P.noWalls.push([bc.x, bc.z, bc.r + 20]);

  // ---------- the farms and fields over the open hill (khumbuFields.js), before the walls and the rest fill in round them
  { const tmask0 = (T.areaData || {}).tmask; P.khumbuFields = khumbuFields(P, K, B, (x, z) => { if (!tmask0) return 0; const i = Math.round((x - X0) / CELL), j = Math.round((z - X0) / CELL); return i < 0 || j < 0 || i >= N || j >= N ? 0 : tmask0[j * N + i]; }); }
  // ---------- the set pieces (khumbuExtras.js): cricket on the valley floor, the Saturday market, Mani Rimdu, avalanche cones, the trail's bins and signs
  P.khumbuExtras = khumbuExtras(P, [...feats], K, { PEOPLE, around, at });

  // ---------- walls across the runs: dry stone walls along the rice terraces' lips, field walls down their sides
  contourFences(P, K, { kinds: [{ wall: 'dryStoneWall', name: 'Dry stone wall' }], gap: [120, 150], half: 90, side: [35, 55], sideKind: { wall: 'fieldWall', name: 'Field wall' },
    stop: new Set(['water', 'scrub', 'sand', 'shell']) });
  // (where fields and lodges left a run 110 m without a wall across it, one where there is room; on the glacier, the
  // rock walls the expeditions build round their camps on the rubble-strewn ice)
  contourFences(P, K, { fill: 110, clear: 4, kinds: [{ wall: 'dryStoneWall', name: 'Dry stone wall' }], stop: new Set(['water', 'scrub', 'sand', 'shell']) });
  contourFences(P, K, { fill: 110, clear: 4, half: 60, kinds: [{ wall: 'dryStoneWall', name: 'Camp rock wall' }], stop: new Set(['water', 'scrub', 'sand']), only: new Set(['npGlacier', 'npMoraine']) });
  // ---------- on the runs, between the walls: a set piece every 45-70 m, only things a tyre goes through or knocks flying
  runPieces(P, K, [
    (x, z, ax, az, fx, fz) => { rowAcross(K, 'riceSacks', x, z, ax, az, 4, 2.4, { r: 0.6 }); rowAcross(K, 'doko', x + fx * 3, z + fz * 3, ax, az, 4, 2.2, { r: 0.4 }); },
    (x, z, ax, az, fx, fz) => { rowAcross(K, 'oxygenBottle', x, z, ax, az, 6, 1.4, { r: 0.2 }); rowAcross(K, 'trekkerPack', x + fx * 3, z + fz * 3, ax, az, 4, 2.4, { r: 0.3 }); },
    (x, z, ax, az, fx, fz) => { rowAcross(K, 'waterDrum', x, z, ax, az, 6, 2.0, { r: 0.3 }); rowAcross(K, 'keroseneJerry', x + fx * 3, z + fz * 3, ax, az, 4, 2.4, { r: 0.25 }); },
    (x, z, ax, az, fx, fz) => { rowAcross(K, 'gasCylinder', x, z, ax, az, 3, 3.0, { r: 0.2 }); rowAcross(K, 'pumpkin', x - fx * 3, z - fz * 3, ax, az, 6, 1.8); },
    (x, z, ax, az) => { put('strawHeap', x, z, 0, { r: 1.4 }); rowAcross(K, 'doko', x, z, ax, az, 2, 5.0, { r: 0.4 }); },
  ]);

  // ---------- base camp: the tents in rows on the ice, the puja altar in the middle, oxygen and fuel stacked, climbers
  if (bc) {
    put('pujaAltar', bc.x, bc.z, 0, { r: 1.6, maxSlope: 1 });
    for (let k = 0; k < 40; k++) {
      const a = rng.range(0, TAU), d = rng.range(6, bc.r);
      put('expeditionTent', bc.x + Math.cos(a) * d, bc.z + Math.sin(a) * d, rng.range(0, TAU), { r: 1.3, maxSlope: 0.8 });
    }
    for (let k = 0; k < 4; k++) {
      const a = k * TAU / 4 + 0.4, cx = bc.x + Math.cos(a) * 10, cz = bc.z + Math.sin(a) * 10;
      for (let j = 0; j < 5; j++) put('oxygenBottle', cx + (j - 2) * 0.5, cz, 0, { r: 0.18, maxSlope: 0.9 });
      put(k % 2 ? 'keroseneJerry' : 'gasCylinder', cx, cz + 1.6, 0, { r: 0.3, maxSlope: 0.9 });
    }
    for (let k = 0; k < 4; k++) { const a = k * TAU / 4; put('darchog', bc.x + Math.cos(a) * 4, bc.z + Math.sin(a) * 4, 0, { r: 0.3, maxSlope: 1 }); }
    animalHerd('person', bc.x, bc.z, bc.r, 8, PEOPLE.climber);
    animalHerd('cow', bc.x + bc.r, bc.z, 14, 5, YAK, true);
    // the rescue helicopter on its pad below the camp
    put('rescueHeli', bc.x + 12, bc.z - bc.r - 14, Math.PI / 2, { r: 5, maxSlope: 0.8 });
    for (let j = 0; j < 4; j++) put('avgasDrum', bc.x + 20 + j * 0.8, bc.z - bc.r - 20, 0, { r: 0.35, maxSlope: 0.8 });
  }
  // ---------- the glacier: ladders over the crevasses, seracs, blue ice (each by the ground: ice is 'shell' up there)
  const iceM = (T.areaData || {}).ice;
  const grid = (arr, x, z) => { if (!arr) return 0; const i = Math.round((x - X0) / CELL), j = Math.round((z - X0) / CELL); return i < 0 || j < 0 || i >= N || j >= N ? 0 : arr[j * N + i]; };
  const iceAt = (x, z) => grid(iceM, x, z);
  for (let t = 0, lad = 0, ser = 0, bl = 0; t < 4000 && (lad < 26 || ser < 70 || bl < 40); t++) {
    const x = rng.range(-1000, -560), z = rng.range(600, 980);
    if (iceAt(x, z) < 0.6) continue;
    const u = rng.next();
    if (u < 0.3 && lad < 26) { const gx = (T.heightAt(x + 3, z) - T.heightAt(x - 3, z)) / 6, gz = (T.heightAt(x, z + 3) - T.heightAt(x, z - 3)) / 6; if (put('crevasseLadder', x, z, Math.atan2(gx, gz), { r: 2.6, maxSlope: 0.9 })) lad++; }
    else if (u < 0.75 && ser < 70) { if (put('serac', x, z, rng.range(0, TAU), { r: 2.0, maxSlope: 1.0 })) ser++; }
    else if (bl < 40 && put('blueIce', x, z, rng.range(0, TAU), { r: 3.4, maxSlope: 0.9 })) bl++;
  }
  // the moraine: cairns along its crest (the tyre that stays up there knocks them down one after another)
  const mor = f('moraine');
  for (const p of mor ? featurePoints(mor) || [] : []) { put('stoneCairn', p.x + rng.range(-1.5, 1.5), p.z, 0, { r: 0.7, maxSlope: 1.2, force: false }); put('stoneCairn', p.x + rng.range(-2, 2), p.z - 20, 0, { r: 0.7, maxSlope: 1.2 }); }
  // the glacial lake's shore: cairns, a darchog, kayakers' boats
  const lake = feats.find((q) => q.type === 'pond');
  if (lake) for (let k = 0; k < 14; k++) {
    const a = k / 14 * TAU, r = lake.r + 7;
    put(k % 5 === 0 ? 'darchog' : k % 3 === 0 ? 'kayak' : 'stoneCairn', lake.x + Math.cos(a) * r, lake.z + Math.sin(a) * r, a, { r: 0.8, maxSlope: 1 });
  }

  // ---------- the airstrip
  if (strip) {
    const ap = strip.apron, tm = strip.terminal, hg = strip.hangar;
    // the runway's edge lights, both sides, every 24 m (they go pop)
    for (let z = strip.end + 4; z <= strip.top - 2; z += 24) for (const e of [-1, 1]) {
      const x = strip.x + e * (strip.hw + 2.2);
      if (strip.taxiD(x, z) > 11) put('helipadBeacon', x, z, 0, { r: 0.3, force: true });       // (not where the plane taxis across)
    }
    // the lights set into it: down the middle every 12 m, and a row across each end (the plane rolls over them; a tyre pops them)
    for (let z = strip.top - 6; z >= strip.end + 2; z -= 12) put('runwayLight', strip.x, z, 0, { r: 0.3, force: true });
    for (const z of [strip.end + 1, strip.top - 1]) for (let x = -strip.hw + 1.5; x <= strip.hw - 1.5; x += 3) if (Math.abs(x) > 1) put('runwayLight', strip.x + x, z, 0, { r: 0.3, force: true });
    // (and the touchdown zone's bars, either side of the middle, where the plane lands going up it)
    for (let z = strip.end + 30; z <= strip.end + 120; z += 30) for (const x of [-5, -3.5, 3.5, 5]) put('runwayLight', strip.x + x, z, 0, { r: 0.3, force: true });
    // windsocks at the top and by the drop at the foot
    put('windsock', strip.x + strip.hw + 6, strip.top - 10, 0, { r: 0.4, force: true });
    put('windsock', strip.x - strip.hw - 6, strip.end + 12, 0, { r: 0.4, force: true });
    // the fuel: drums in rows by the hangar, the bowser, the helicopter on the apron
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) put('avgasDrum', hg.x - 6 + c * 0.75, hg.z - 9 - r * 0.75, 0, { r: 0.32, maxSlope: 1 });
    put('fuelBowser', ap.x - 8, ap.z - 14, 0, { r: 3, maxSlope: 1 });
    put('rescueHeli', ap.x + 14, ap.z + 18, Math.PI / 2, { r: 5.4, maxSlope: 1 });          // (clear of the plane as it turns on the apron)
    // what came off the last plane: baggage carts, rice sacks, porters waiting for their loads, trekkers
    around(tm, 18, 9, ['baggageCart', 'baggageCart', 'riceSacks', 'baggageCart', 'riceSacks', 'baggageCart', 'gearRack', 'trekkerPack', 'trekkerPack'], 0.4);
    around(strip.tower, 6, 6, ['satDish', 'solarHeater', 'gasCylinder'], 0.3);
    around(hg, 16, 12, ['digger', 'oilDrum', 'oilDrum', 'redDrum', 'gasCylinder'], 0.5);
    for (let k = 0; k < 10; k++) put('riceSacks', ap.x - 14 + (k % 5) * 2.2, ap.z - 20 + Math.floor(k / 5) * 1.8, 0, { r: 0.7, maxSlope: 1 });
    animalHerd('person', tm.x + 10, tm.z + 10, 10, 6, PEOPLE.porter);
    animalHerd('person', tm.x + 12, tm.z - 4, 10, 6, PEOPLE.trekker);
    animalHerd('dog', ap.x, ap.z, 18, 2, { name: 'Airstrip dog' });
  }

  // ---------- the monastery: the great drum, a row of prayer wheels along its front, butter lamps, long horns, the mandala
  if (gompa) {
    const hz = (gompa.d || 12) / 2;
    at(gompa, 'ngaDrum', 0, hz + 6, 0, { r: 1.3, force: true });
    for (let k = 0; k < 14; k++) at(gompa, 'prayerWheel', -7 + k, hz + 2.2, 0, { r: 0.3, force: true });
    for (const [lx, lz] of [[-9, hz + 4], [9, hz + 4]]) at(gompa, 'butterLamps', lx, lz, 0, { r: 0.8 });
    for (const lx of [-5, 5]) at(gompa, 'dungchen', lx, hz + 9, Math.PI / 2, { r: 1.7 });
    for (const [lx, lz] of [[14, hz + 3], [-14, hz + 3], [0, hz + 12], [12, -hz - 4]]) if (at(gompa, 'sandMandala', lx, lz, 0, { r: 1.4 })) break;
    for (const lx of [-12, 12]) at(gompa, 'darchog', lx, hz + 1, 0, { r: 0.3 });
    animalHerd('person', gompa.x, gompa.z, 20, 8, PEOPLE.monk);
  }
  for (const c of ch ? ch.list : []) for (let k = 0; k < 2; k++) put(k ? 'butterLamps' : 'darchog', c.x + (k ? 3 : -3), c.z + 2, 0, { r: 0.6 });
  // the stupa: prayer wheels round its base, butter lamps, flag poles, trekkers taking photos
  if (stupa) {
    for (let k = 0; k < 18; k++) { const a = k / 18 * TAU; put('prayerWheel', stupa.x + Math.cos(a) * 6.8, stupa.z + Math.sin(a) * 6.8, 0, { r: 0.3, force: true }); }
    for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + 0.4; put(k % 2 ? 'butterLamps' : 'darchog', stupa.x + Math.cos(a) * 10, stupa.z + Math.sin(a) * 10, a, { r: 0.7 }); }
    animalHerd('person', stupa.x, stupa.z, 16, 4, PEOPLE.trekker);
  }

  // ---------- the village: each house what it would have outside
  for (const h of houses) {
    const y = h.yaw, hz = h.d / 2, L = (lx, lz) => local(h.x, h.z, y, lx, lz);
    const kinds = h.kind === 'lodge'
      ? ['lodgeMattresses', 'gearRack', 'solarHeater', 'satDish', 'trekkerPack', 'keroseneJerry', 'gasCylinder', 'waterDrum']
      : h.kind === 'tin' ? ['waterDrum', 'oilDrum', 'keroseneJerry', 'redDrum'] : ['yakDung', 'solarHeater', 'doko', 'waterDrum', 'gasCylinder', 'milletStack'];
    around(h, h.w, h.d, kinds);
    if (h.kind === 'lodge') animalHerd('person', h.x, h.z, h.w, rng.int(1, 3), PEOPLE.trekker);
    else if (rng.chance(0.5)) animalHerd('person', h.x, h.z, h.w, 1, PEOPLE.villager);
    if (rng.chance(0.3)) animalHerd('chicken', h.x, h.z, h.w, rng.int(3, 6));
    if (rng.chance(0.2)) animalHerd('dog', h.x, h.z, h.w, 1, { name: 'Village dog' });
    if (rng.chance(0.15)) animalHerd('cow', h.x, h.z, h.w + 8, 2, YAK);
    if (rng.chance(0.3)) { const p = L(0, hz + 5); put('darchog', p.x, p.z, 0, { r: 0.3 }); }
  }
  // the tea houses along the highway: a chai stall out front, petrol in bottles, a drum or two
  for (const h of teaHouses) {
    around(h, h.w, h.d, ['chaiStall', rng.chance(0.6) ? 'petrolBottles' : 'redDrum', rng.pick(['oldTyre', 'keroseneJerry', 'gasCylinder', 'waterDrum']), rng.chance(0.5) ? 'satDish' : 'solarHeater'], 0.3);
    if (rng.chance(0.5)) animalHerd('person', h.x, h.z, h.w, 1, PEOPLE.villager);
    if (rng.chance(0.3)) animalHerd('dog', h.x, h.z, h.w, 1, { name: 'Highway dog' });
  }

  // ---------- the highway: speed humps across it through the bazaar, a milestone every 250 m beside it
  const roads = P.roads || [];
  const highway = roads.find((r) => r.sealed);
  if (highway) {
    let run = 0, hump = 0;
    for (let k = 1; k < highway.pts.length; k++) {
      const a = highway.pts[k - 1], b = highway.pts[k], d = Math.hypot(b.x - a.x, b.z - a.z);
      run += d; hump += d;
      if (Math.abs(b.x) > 960) continue;
      const tx = (b.x - a.x) / (d || 1), tz = (b.z - a.z) / (d || 1);
      if (run > 250) {
        run = 0;
        put('milestone', b.x - tz * (highway.hw + 1.6), b.z + tx * (highway.hw + 1.6), Math.atan2(-tz, tx), { r: 0.4, force: true });
      }
      // (a hump wherever tea houses stand by the road, as there would be)
      if (hump > 90 && teaHouses.some((h) => Math.hypot(h.x - b.x, h.z - b.z) < 30)) {
        hump = 0;
        put('speedHump', b.x, b.z, Math.atan2(-tz, tx) + Math.PI / 2, { r: 1, force: true });
      }
    }
  }
  // the trails: porters and mule trains on them, trekkers resting beside them
  for (const r of roads) {
    if (r.sealed) continue;
    for (let k = 0; k < Math.min(14, r.pts.length / 16); k++) {
      const p = r.pts[rng.int(0, r.pts.length - 1)];
      const who = rng.pick(['porter', 'porter', 'trekker', 'mule']);
      if (who === 'mule') animalHerd('alpaca', p.x, p.z, 6, rng.int(3, 5), MULE);
      else animalHerd('person', p.x, p.z, 6, 1, PEOPLE[who]);
      if (rng.chance(0.5)) put(rng.pick(['trekkerPack', 'doko', 'riceSacks', 'keroseneJerry']), p.x + rng.range(-8, 8), p.z + rng.range(-8, 8), rng.range(0, TAU), { r: 0.5 });
      if (rng.chance(0.3)) put('darchog', p.x + rng.range(-7, 7), p.z + rng.range(-7, 7), 0, { r: 0.3 });
    }
  }

  // ---------- the landslide: scree chutes down its line, boulders, and at its foot the road crew's works
  const sl = f('landslide');
  if (sl) {
    const pts = featurePoints(sl) || [];
    for (const p of pts) {
      for (let k = 0; k < 3; k++) put('screeChute', p.x + rng.range(-sl.w * 0.5, sl.w * 0.5), p.z + rng.range(-15, 15), rng.range(-0.3, 0.3), { r: 3, maxSlope: 1.2 });
      for (let k = 0; k < 2; k++) put('looseBoulder', p.x + rng.range(-sl.w * 0.7, sl.w * 0.7), p.z + rng.range(-15, 15), 0, { r: 1.0, maxSlope: 1.2 });
      if (rng.chance(0.4)) put('dynamiteBox', p.x + rng.range(-sl.w * 0.6, sl.w * 0.6), p.z + rng.range(-15, 15), rng.range(0, TAU), { r: 0.6, maxSlope: 1.2 });
    }
    // the works at its toe: gabions in a row across it holding it back, the road crew's digger clearing it, a box of
    // dynamite, cones, and the warning signs either side
    if (pts.length > 1) {
      const a = pts[pts.length - 2], b = pts[pts.length - 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, fx = (b.x - a.x) / l, fz = (b.z - a.z) / l;
      const X = (u, v) => ({ x: b.x + fx * v - fz * u, z: b.z + fz * v + fx * u }), yaw = Math.atan2(fx, fz);
      for (let k = -5; k <= 5; k++) { const q = X(k * 6, 14); put('gabion', q.x, q.z, yaw + Math.PI / 2, { r: 1.1, maxSlope: 1.2 }); }
      for (const [u, v, type, r] of [[sl.w * 0.7, 4, 'digger', 3], [-sl.w * 0.7, 8, 'digger', 3], [sl.w * 0.9, 22, 'slideSign', 0.5], [-sl.w * 0.9, 22, 'slideSign', 0.5],
        [sl.w * 0.5, 26, 'dynamiteBox', 0.6], [sl.w * 0.55, 27.5, 'dynamiteBox', 0.6], [-sl.w * 0.5, 26, 'roadCone', 0.3], [0, 26, 'roadCone', 0.3], [sl.w * 0.2, 26, 'roadCone', 0.3]]) {
        const q = X(u, v); put(type, q.x, q.z, yaw, { r, maxSlope: 1.2 });
      }
      animalHerd('person', b.x, b.z + 20, 12, 3, PEOPLE.porter);
    }
  }

  // ---------- the rice: irrigation channels, straw heaps, sacks, scarecrows, buffalo in the stubble
  const tmask = (T.areaData || {}).tmask;
  const tm = (x, z) => grid(tmask, x, z);
  for (let t = 0, n = 0; t < 9000 && n < 220; t++) {
    const x = rng.range(-950, 950), z = rng.range(-560, 300);
    if (tm(x, z) < 0.8) continue;
    const u = rng.next();
    if (u < 0.3) { const gx = (T.heightAt(x + 3, z) - T.heightAt(x - 3, z)) / 6, gz = (T.heightAt(x, z + 3) - T.heightAt(x, z - 3)) / 6; if (put('kulo', x, z, Math.atan2(gx, gz), { r: 2.4, maxSlope: 0.6 })) n++; }
    else if (u < 0.55) { if (put('strawHeap', x, z, rng.range(0, TAU), { r: 1.5, maxSlope: 0.5 })) n++; }
    else if (u < 0.7) { if (put('riceSacks', x, z, rng.range(0, TAU), { r: 0.7, maxSlope: 0.5 })) n++; }
    else if (u < 0.8) { if (put('scarecrow', x, z, rng.range(0, TAU), { r: 0.5, maxSlope: 0.6 })) n++; }
    else if (u < 0.9) { if (put('milletStack', x, z, rng.range(0, TAU), { r: 1.0, maxSlope: 0.5 })) n++; }
    else { if (animalHerd('cow', x, z, 16, rng.int(2, 3), BUFFALO, false)) n++; }
  }

  // ---------- the river: hot springs and kayaks on the banks
  const river = f('river');
  if (river) {
    const rp = featurePoints(river) || [];
    for (let t = 0, hs = 0, ky = 0; t < 2000 && (hs < 14 || ky < 10); t++) {
      const p = rp[rng.int(0, rp.length - 1)];
      if (!p || Math.abs(p.x) > 950) continue;
      const side = rng.chance(0.5) ? 1 : -1, off = rng.range(16, 26), x = p.x + rng.range(-4, 4), z = p.z + side * off;
      if (T.heightAt(x, z) < 0.7) continue;
      if (hs < 14 && rng.chance(0.6)) { if (put('tatopani', x, z, 0, { r: 2.0, maxSlope: 0.8 })) hs++; }
      else if (ky < 10 && put('kayak', x, z, rng.range(0, TAU), { r: 1.4, maxSlope: 0.8 })) ky++;
    }
  }

  // ---------- animals over the open hill: yaks on the high pastures, goats on the steep grass, crows everywhere
  for (let t = 0, herds = 0; t < 500 && herds < 6; t++) {
    const x = rng.range(-900, 900), z = rng.range(560, 980);
    if (T.heightAt(x, z) < 360 || slope(x, z) > 0.6 || iceAt(x, z) > 0.3) continue;
    if (animalHerd('cow', x, z, 22, rng.int(3, 6), YAK, true) >= 2) herds++;
  }
  for (let t = 0, herds = 0; t < 500 && herds < 6; t++) {
    const x = rng.range(-950, 950), z = rng.range(-600, 900), s = slope(x, z);
    if (s < 0.35 || s > 0.8 || groundId(x, z) !== 'longGrass') continue;
    if (animalHerd('goat', x, z, 14, rng.int(3, 5), {}, true) >= 2) herds++;
  }
  animalHerd('magpie', 0, 200, 400, 14, CROW);

  // ---------- trees: the forest patches, cliff honey and mossy logs under them, then a sprinkle over the open grass
  const SP = { rhododendron: 'rhododendron', pine: 'deodar', alder: 'alder', bamboo: 'bamboo' };
  const patches = all('forest');
  let area = 0;
  for (const p of patches) area += p.r * p.r;
  const BUDGET = 2200;
  for (const p of patches) {
    const sp = SP[p.species] || 'alder', n = Math.round(BUDGET * (p.r * p.r) / Math.max(1, area));
    const gap = sp === 'bamboo' ? 1.6 : 2.8;
    for (let t = 0, made = 0; t < n * 4 && made < n; t++) {
      const a = rng.range(0, TAU), d = Math.sqrt(rng.next()) * p.r;
      const kind = sp === 'rhododendron' && rng.chance(0.2) ? 'deodar' : sp === 'deodar' && rng.chance(0.15) ? 'rhododendron' : sp;
      if (tree(kind, p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, p.name ? p.name.toLowerCase() : 'forest', gap, 1.3)) made++;
    }
    const logs = Math.max(2, Math.round(p.r / 18));
    for (let k = 0, t = 0; k < logs && t < 60; t++) {
      const a = rng.range(0, TAU), d = Math.sqrt(rng.next()) * p.r, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      const gx = (T.heightAt(x + 3, z) - T.heightAt(x - 3, z)) / 6, gz = (T.heightAt(x, z + 3) - T.heightAt(x, z - 3)) / 6;
      if (put('mossLog', x, z, Math.atan2(gx, gz), { r: 2.0, maxSlope: 1.0 })) k++;
    }
    for (let k = 0, t = 0; k < 2 && t < 30; t++) { const a = rng.range(0, TAU), d = rng.range(0.3, 1) * p.r; if (put('beehive', p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, 0, { r: 0.5, maxSlope: 1.2 })) k++; }
  }
  for (let t = 0, n = 0; t < 3000 && n < 260; t++) {
    const x = rng.range(-950, 950), z = rng.range(-950, 950);
    if (groundId(x, z) !== 'longGrass' || tm(x, z) > 0.2) continue;
    const hh = T.heightAt(x, z);
    if (tree(hh > 300 ? 'rhododendron' : hh > 120 ? (rng.chance(0.5) ? 'alder' : 'deodar') : 'bamboo', x, z, 'hillside', 3, 1.2)) n++;
  }

  // ---------- last: every 100 m square of land gets at least two things that speed the tyre up, two that blow up and
  // ten in all (CLAUDE.md 22b and 22c), each by its ground
  fillSquares(P, feats, K, iceAt);
}

/** Every 100 m square: two speed, two bangs, ten things in all, picked by the ground (see the header). */
function fillSquares(P, feats, K, iceAt) {
  const { T, rng, put, groundId } = K;
  const speedy = new Map(), bangs = new Map(), any = new Map(), key = (x, z) => Math.floor((x + 1000) / 100) * 100 + Math.floor((z + 1000) / 100);
  const bump = (m, x, z) => m.set(key(x, z), (m.get(key(x, z)) || 0) + 1);
  for (const q of feats) if (q.type === 'kicker') bump(speedy, q.x, q.z);
  for (const o of P.stuff.list) {
    const Z = o.T.zone;
    bump(any, o.x0, o.z0);
    if ((Z && (Z.vy || Z.push || Z.slow > 1)) || o.T.bounce) bump(speedy, o.x0, o.z0);
    if (o.T.boom || o.T.rocket) bump(bangs, o.x0, o.z0);
  }
  const SPEED_BY = { shell: ['blueIce', 'crevasseLadder'], rock: ['screeChute'], ash: ['screeChute'], longGrass: ['strawHeap', 'kulo', 'screeChute'],
    pasture: ['kulo', 'strawHeap', 'lodgeMattresses'], scrub: ['mossLog'], sand: ['tatopani'], mud: ['kulo'], gravelRoad: [], sealedRoad: [] };
  const BANG_BY = { shell: ['oxygenBottle', 'avgasDrum'], rock: ['dynamiteBox', 'oxygenBottle'], ash: ['dynamiteBox', 'redDrum'], longGrass: ['redDrum', 'keroseneJerry', 'gasCylinder'],
    pasture: ['keroseneJerry', 'gasCylinder', 'redDrum'], scrub: ['keroseneJerry', 'gasCylinder'], sand: ['petrolBottles', 'redDrum'], mud: ['redDrum'], gravelRoad: [], sealedRoad: [] };
  const UNIQUE = { shell: ['serac', 'expeditionTent', 'stoneCairn'], rock: ['stoneCairn', 'looseBoulder'], ash: ['looseBoulder', 'gabion', 'slideSign'],
    longGrass: ['stoneCairn', 'doko', 'darchog', 'trekkerPack'], pasture: ['riceSacks', 'doko', 'yakDung', 'waterDrum', 'milletStack'], scrub: ['beehive', 'trekkerPack', 'doko'],
    sand: ['kayak', 'stoneCairn'], mud: ['doko'], gravelRoad: [], sealedRoad: [] };
  const EVERY_BY = {};
  for (const g of Object.keys(SPEED_BY)) EVERY_BY[g] = [...SPEED_BY[g], ...BANG_BY[g], ...UNIQUE[g]];
  for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) {
    const x0 = -1000 + i * 100, z0 = -1000 + j * 100, k = i * 100 + j;
    for (const [m, BY, want] of [[speedy, SPEED_BY, 2], [bangs, BANG_BY, 2], [any, EVERY_BY, z0 < -500 ? 16 : 12]]) {
      for (let t = 0; t < 140 && (m.get(k) || 0) < want; t++) {
        const x = x0 + 4 + rng.next() * 92, z = z0 + 4 + rng.next() * 92;
        if (Math.max(Math.abs(x), Math.abs(z)) > INNER - STUFF_R_MAX) continue;      // (not behind the edge wall, where no tyre can reach)
        if (T.heightAt(x, z) < 0.6) continue;
        const g = groundId(x, z);
        const menu = BY[g];
        if (!menu || !menu.length) continue;
        const type = rng.pick(menu), big = STUFF_R[type] || 0.6;
        if (put(type, x, z, rng.range(0, TAU), { r: big, maxSlope: 1.0 })) { m.set(k, (m.get(k) || 0) + 1); if (m !== any) any.set(k, (any.get(k) || 0) + 1); }
      }
    }
  }
}
// (inside the edge wall's inner face, with room for the biggest filler)
const INNER = EDGE_WALL.r - EDGE_WALL.half - 1, STUFF_R_MAX = 3.5;
// (how much room each kind of filler needs)
const STUFF_R = { solarPanels: 1.3, marketStall: 1.9, yetiStatue: 1.8, avalancheDebris: 3.4, frozenFall: 2.0, digger: 3.4, fuelBowser: 3.2, baggageCart: 1.2, blueIce: 3.4, crevasseLadder: 2.6, screeChute: 3.0, strawHeap: 1.5, kulo: 2.4, lodgeMattresses: 1.3, mossLog: 2.0, tatopani: 2.0, serac: 2.0,
  expeditionTent: 1.3, looseBoulder: 1.0, gabion: 1.1, avgasDrum: 0.35, petrolBottles: 0.7, kayak: 1.4 };

/** The runway drawn: tarmac over the shelf, a kerb each side, the centre line, the threshold bars and the numbers' blocks. */
function drawRunway(P, s, gb) {
  const T = P.terrain, H = (x, z) => T.heightAt(x, z) + 0.05;
  const xs = [-s.hw, -s.hw * 0.5, 0, s.hw * 0.5, s.hw];
  for (let z = s.end; z < s.top; z += 4) {
    const z1 = Math.min(s.top, z + 4);
    for (let k = 0; k + 1 < xs.length; k++) {
      const a = s.x + xs[k], b = s.x + xs[k + 1];
      upQuad(gb, [a, H(a, z), z], [b, H(b, z), z], [b, H(b, z1), z1], [a, H(a, z1), z1], ASPHALT);
    }
    for (const e of [-1, 1]) {
      const a = s.x + e * s.hw, b = s.x + e * (s.hw + 0.6);
      upQuad(gb, [a, H(a, z) + 0.01, z], [b, H(b, z) + 0.01, z], [b, H(b, z1) + 0.01, z1], [a, H(a, z1) + 0.01, z1], KERB);
    }
    // the centre line: dashes 12 m long with 8 m gaps
    if (((z - s.end) % 20) < 12) {
      const a = s.x - 0.35, b = s.x + 0.35;
      upQuad(gb, [a, H(a, z) + 0.02, z], [b, H(b, z) + 0.02, z], [b, H(b, z1) + 0.02, z1], [a, H(a, z1) + 0.02, z1], PAINT);
    }
  }
  // the threshold bars at each end and the edge lines
  for (const [z0, dir] of [[s.end + 2, 1], [s.top - 2, -1]]) {
    for (let k = -5; k <= 5; k++) {
      if (k === 0) continue;
      const a = s.x + k * 2.4 - 0.7, b = a + 1.4, za = z0, zb = z0 + dir * 14;
      upQuad(gb, [a, H(a, za) + 0.02, za], [b, H(b, za) + 0.02, za], [b, H(b, zb) + 0.02, zb], [a, H(a, zb) + 0.02, zb], PAINT);
    }
  }
  for (const e of [-1, 1]) for (let z = s.end; z < s.top; z += 4) {
    const z1 = Math.min(s.top, z + 4), a = s.x + e * (s.hw - 1.0), b = s.x + e * (s.hw - 0.6);
    upQuad(gb, [a, H(a, z) + 0.02, z], [b, H(b, z) + 0.02, z], [b, H(b, z1) + 0.02, z1], [a, H(a, z1) + 0.02, z1], PAINT);
  }
}
