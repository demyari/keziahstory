// Nepal, 1.30: the Khumbu's set pieces, each a thing that is really there (CLAUDE.md 22b, 22d):
//   cricket      a Saturday match on the flattest open ground of the valley floor (Awhitu's pitch, stumps and screens:
//                Nepal is cricket mad), the players in whites, the umpires, the drinks cooler
//   market       Namche's Saturday market round the middle of the village: Tibetan traders' stalls, loads in dokos, the
//                crowd, and the lodges' yeti statue in the square (Khumjung keeps a "yeti scalp" in its gompa)
//   mani rimdu   the masked dance in the monastery's courtyard, the dancers in a ring
//   avalanches   cones of old snow at the foot of the high gullies (up them and off), frozen waterfalls down the rock steps
//   the trail    the pollution committee's rubbish bins and the trail signs along the mule trail
//   the lodges   solar panels beside them (hot showers)
//
//   khumbuExtras(P, feats, K, { PEOPLE, around, at }) -> { cricket, market, dancers, debris, falls, bins, signs, panels }
import { featurePoints } from './util.js';

const TAU = Math.PI * 2;

export function khumbuExtras(P, feats, K, tools) {
  const { T, rng, put, local, animalHerd, groundId, slope, occ } = K;
  const { PEOPLE, around, at } = tools;
  const f = (t) => feats.find((q) => q.type === t);
  const S = P.stuff, out = { cricket: null, market: 0, dancers: 0, debris: 0, falls: 0, bins: 0, signs: 0, panels: 0 };
  const person = (x, z, yaw, o) => { if (!P._animalOk(x, z, false)) return false; P.animals.add('person', x, z, yaw, { x, z, r: 2.5 }, undefined, o); return true; };

  // ---------- the cricket: the flattest clear open ground on the valley floor, 64 x 48 m, the pitch along the contour
  // (level along its length: stuff is never tilted, so a pitch across the slope would float at one end)
  {
    let best = null;
    for (let z = -580; z <= 0; z += 8) for (let x = -900; x <= 900; x += 8) {
      const gx = T.heightAt(x + 2, z) - T.heightAt(x - 2, z), gz = T.heightAt(x, z + 2) - T.heightAt(x, z - 2);
      const yaw = Math.atan2(-gz, gx);          // (local +Z = (sin yaw, cos yaw) runs along the contour)
      const yc = T.heightAt(x, z);
      if ([-11, 11].some((e) => { const q = local(x, z, yaw, 0, e); return Math.abs(T.heightAt(q.x, q.z) - yc) > 0.15; })) continue;
      let ok = true, lo = Infinity, hi = -Infinity;
      for (let i = -2; i <= 2 && ok; i++) for (let j = -2; j <= 2 && ok; j++) {
        const q = local(x, z, yaw, i * 12, j * 16), px = q.x, pz = q.z, g = groundId(px, pz), y = T.heightAt(px, pz);
        if ((g !== 'pasture' && g !== 'longGrass') || y < 2 || !P._placeOk(px, pz, 3) || P._nearFenceLine(px, pz, 3) || K.nearPlanned(px, pz, 3) || !occ.free(px, pz, 3)) ok = false;
        lo = Math.min(lo, y); hi = Math.max(hi, y);
      }
      if (ok && hi - lo < 6 && (!best || hi - lo < best.d)) best = { x, z, yaw, d: hi - lo };
    }
    if (best) {
      const yaw = best.yaw, A = (lx, lz) => local(best.x, best.z, yaw, lx, lz);
      // (a person's yaw y faces (cos y, -sin y): along the pitch toward +Z is yaw - pi/2)
      const face = yaw - Math.PI / 2, back = yaw + Math.PI / 2;
      S.add('cricketPitch', best.x, best.z, yaw);
      occ.add(best.x, best.z, 1.4);
      // (no wall across the ground: the walls are laid after this, round the disc)
      P.noWalls.push([best.x, best.z, 36]);
      for (const end of [-10.06, 10.06]) {
        const set = [];
        for (const b of [-0.115, 0, 0.115]) { const q = A(b, end); set.push(S.add('stump', q.x, q.z, yaw + Math.PI / 2, { set })); occ.add(q.x, q.z, 0.3); }
      }
      const whites = { look: 'cricketer' };
      const A2 = (lx, lz) => { const q = A(lx, lz); return [q.x, q.z]; };
      person(...A2(0.6, 9.2), back, { ...whites, name: 'Batsman', award: { key: 'batsman', pts: 200, hit: 'Bowled the batsman. With a tyre', line: 'Batsmen bowled', group: 'animal' } });
      person(...A2(-0.7, -9.2), face, { ...whites, name: 'Batsman', award: { key: 'batsman', pts: 200, hit: 'Run out! Bowled the batsman', line: 'Batsmen bowled', group: 'animal' } });
      person(...A2(0.9, -13.5), face, { ...whites, name: 'Bowler', award: { key: 'fielder', pts: 120, hit: 'Took out the bowler', line: 'Fielders bowled', group: 'animal' } });
      person(...A2(0, 12.6), back, { ...whites, name: 'Wicketkeeper', award: { key: 'fielder', pts: 120, hit: 'Took out the keeper', line: 'Fielders bowled', group: 'animal' } });
      person(...A2(0, -11.4), face, { look: 'umpire', name: 'Umpire', award: { key: 'umpire', pts: 250, hit: 'Bowled the umpire. Not out?', line: 'Umpires bowled', group: 'animal' } });
      person(...A2(-16, 8.8), yaw, { look: 'umpire', name: 'Umpire', award: { key: 'umpire', pts: 250, hit: 'Bowled the square-leg umpire', line: 'Umpires bowled', group: 'animal' } });
      for (let k = 0; k < 8; k++) { const an = k / 8 * TAU + 0.3, r = rng.range(18, 26); person(...A2(Math.cos(an) * r, Math.sin(an) * r), rng.range(0, TAU), { ...whites, name: 'Fielder', award: { key: 'fielder', pts: 120, hit: 'Took out a fielder', line: 'Fielders bowled', group: 'animal' } }); }
      // (a sight screen is wide along its local X: across the pitch, facing the batsman)
      for (const lz of [-30, 30]) { const q = A(0, lz); put('sightScreen', q.x, q.z, yaw, { r: 2.4, maxSlope: 0.4 }); }
      { const q = A(-28, 4); put('scoreboard', q.x, q.z, yaw + Math.PI / 2, { r: 1.8, maxSlope: 0.4 }); }
      { const q = A(4, -3); put('pitchRoller', q.x, q.z, yaw, { r: 1.0, maxSlope: 0.3 }); }
      for (const [lx, lz] of [[-26, -8], [-26, -6.5]]) { const q = A(lx, lz); put('drinksCooler', q.x, q.z, yaw, { r: 0.6, maxSlope: 0.4 }); }
      // (the crowd along the boundary, the porters' loads set down to watch)
      animalHerd('person', A(-30, 14).x, A(-30, 14).z, 6, 8, { look: 'villager', name: 'Cricket fan', award: { key: 'fan', pts: 80, hit: 'Bowled a fan! Six!', line: 'Fans bowled', group: 'animal' } });
      for (let k = 0; k < 4; k++) { const q = A(-31, 20 + k * 1.6); put('doko', q.x, q.z, 0, { r: 0.4 }); }
      out.cricket = { x: best.x, z: best.z, yaw };
    }
  }

  // ---------- Namche's Saturday market, round the middle of the village, and the yeti in the square
  const village = f('village'), houses = village ? village.houses || [] : [];
  if (houses.length) {
    const cx = houses.reduce((t, h) => t + h.x, 0) / houses.length, cz = houses.reduce((t, h) => t + h.z, 0) / houses.length;
    let made = 0;
    for (let t = 0; t < 400 && made < 14; t++) {
      const a = rng.range(0, TAU), d = rng.range(6, 70), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (put('marketStall', x, z, rng.range(0, TAU), { r: 1.9, maxSlope: 0.45 })) {
        made++;
        put(rng.pick(['doko', 'riceSacks', 'potatoSacks', 'gasCylinder']), x + rng.range(-3, 3), z + rng.range(2.5, 3.5), rng.range(0, TAU), { r: 0.6 });
      }
    }
    out.market = made;
    animalHerd('person', cx, cz, 60, 14, { look: 'villager', name: 'Shopper' });
    animalHerd('person', cx, cz, 60, 6, PEOPLE.porter);
    animalHerd('person', cx, cz, 60, 6, PEOPLE.trekker);
    for (let t = 0; t < 60; t++) { const a = rng.range(0, TAU), d = rng.range(0, 40); if (put('yetiStatue', cx + Math.cos(a) * d, cz + Math.sin(a) * d, rng.range(0, TAU), { r: 1.8, maxSlope: 0.4 })) break; }
  }

  // ---------- Mani Rimdu: the masked dancers in a ring in front of the monastery
  const gompa = f('gompa');
  if (gompa) {
    const hz = (gompa.d || 12) / 2;
    for (const lz of [hz + 22, hz + 28, -hz - 16]) {
      const q = local(gompa.x, gompa.z, gompa.yaw || 0, 0, lz);
      // (only where there is room for the whole ring: tried first with the place checks, then danced)
      let room = 0;
      for (let k = 0; k < 10; k++) { const an = k / 10 * TAU, x = q.x + Math.cos(an) * 5, z = q.z + Math.sin(an) * 5; if (P._animalOk(x, z, true)) room++; }
      if (room < 8) continue;
      out.dancers += animalHerd('person', q.x, q.z, 6, 10, { look: 'dancer', name: 'Mani Rimdu dancer', award: { key: 'dancer', pts: 170, hit: 'Bowled a masked dancer! The demons win', line: 'Dancers bowled', group: 'animal' } });
      at(gompa, 'butterLamps', 0, lz, 0, { r: 0.8 });
      break;
    }
  }

  // ---------- up high: avalanche cones at the foot of the gullies, frozen waterfalls down the rock steps
  for (let t = 0; t < 4000 && (out.debris < 16 || out.falls < 6); t++) {
    const x = rng.range(-960, 960), z = rng.range(300, 960), y = T.heightAt(x, z), sl = slope(x, z), g = groundId(x, z);
    // (only where it is snow, ice or bare rock: 'shell' is the snow and the glacier up here)
    if (y < 330 || (g !== 'shell' && g !== 'rock')) continue;
    // (the way the hill falls, for the waterfall's face)
    const e = 3, gx = T.heightAt(x + e, z) - T.heightAt(x - e, z), gz = T.heightAt(x, z + e) - T.heightAt(x, z - e), down = Math.atan2(-gx, -gz);
    if (sl > 0.95 && out.falls < 6) { if (put('frozenFall', x, z, down, { r: 2.0, maxSlope: 2.5 })) out.falls++; }
    else if (sl > 0.3 && sl < 0.85 && out.debris < 16) { if (put('avalancheDebris', x, z, rng.range(0, TAU), { r: 3.4, maxSlope: 0.9 })) out.debris++; }
  }

  // ---------- the mule trail: a bin or a sign at its side every 50-70 m
  const trail = feats.find((q) => q.type === 'road' && /Mule/.test(q.name || ''));
  const tp = trail ? featurePoints(trail) || [] : [];
  for (let k = 1, s = 0, next = 30; k < tp.length; k++) {
    const a = tp[k - 1], b = tp[k], L = Math.hypot(b.x - a.x, b.z - a.z);
    s += L;
    if (s < next || L < 1e-6) continue;
    next = s + rng.range(50, 70);
    const nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L, side = rng.chance(0.5) ? 1 : -1, off = (trail.width || 4.4) / 2 + 1.8;
    const x = b.x + nx * off * side, z = b.z + nz * off * side;
    if (rng.chance(0.55)) { if (put('spccBin', x, z, 0, { r: 0.5, maxSlope: 0.8 })) out.bins++; }
    else if (put('trailSign', x, z, Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2, { r: 0.7, maxSlope: 0.8 })) out.signs++;     // (its arms along the trail)
  }

  // ---------- the lodges' solar panels
  for (const h of houses) if (h.kind === 'lodge' && around(h, h.w, h.d, ['solarPanels'], 0.6).length) out.panels++;
  return out;
}
