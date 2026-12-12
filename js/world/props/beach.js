// The beach (1.17): people in their togs on the west sand below the dunes, with umbrellas, towels and a chilly bin.
// They are bystanders (animals.js 'person'): they wander about their patch, scatter from a tyre and get bowled.
//   addBeachgoers(props, rng)       before animals.buildMore(), and the umbrellas go into the extras' fixed mesh
import { THREE, mat } from './util.js';

const LOOKS = ['beachBoard', 'beachRed', 'beachTogs', 'beachSun'];
const UMBRELLA = [0xe84a3a, 0x2a6ac8, 0xf2c21a, 0x2e9a5a];
const TOWEL = [0xf2a0a8, 0xa8c8f2, 0xf4f0e0, 0xf2c21a];
const A = (key, pts, hit, line) => ({ key, pts, hit, line, group: 'animal' });
const AWARD = A('beachgoer', 140, 'Bowled a beachgoer! Sand everywhere', 'Beachgoers bowled');

/** Is (x, z) dry sand? */
function sandAt(T, x, z) { const g = T.groundAt(x, z); return g && g.id === 'sand' && T.heightAt(x, z) > 0.4; }

export function addBeachgoers(P, rng) {
  const T = P.terrain, AN = P.animals, X = P.extras;
  if (!AN || !X || !X.fixed) return 0;
  let n = 0;
  // groups every 110 m or so along the west beach, z from -380 to 940
  for (let z = -360; z < 940; z += rng.range(90, 140)) {
    // the middle of the sand at this z
    let x0 = null, x1 = null;
    for (let x = -910; x <= -740; x += 4) if (sandAt(T, x, z)) { if (x0 == null) x0 = x; x1 = x; }
    if (x0 == null || x1 - x0 < 8) continue;
    const cx = (x0 + x1) / 2, cz = z + rng.range(-20, 20);
    if (!sandAt(T, cx, cz) || !P._placeOk(cx, cz, 3)) continue;
    // an umbrella and a towel or two
    const gy = T.heightAt(cx, cz), col = UMBRELLA[n % UMBRELLA.length];
    X.fixed.add(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 5), mat(cx, gy + 1.1, cz, 0, 0, 0.12), 0xe4e0d8);
    X.fixed.add(new THREE.ConeGeometry(1.3, 0.5, 8, 1, true), mat(cx + 0.13, gy + 2.2, cz, 0, 0, 0.12), col);
    for (let k = 0; k < 2; k++) {
      const tx = cx + rng.range(-3, 3), tz = cz + rng.range(-3, 3);
      if (!sandAt(T, tx, tz)) continue;
      X.fixed.add(new THREE.BoxGeometry(1.8, 0.02, 0.9), mat(tx, T.heightAt(tx, tz) + 0.02, tz, 0, rng.range(0, Math.PI), 0), TOWEL[(n + k) % TOWEL.length]);
    }
    if (rng.next() < 0.5) X.fixed.add(new THREE.BoxGeometry(0.6, 0.42, 0.4), mat(cx - 1.4, gy + 0.21, cz + 1.2), 0x2a6ac8);
    // and the people, two to four of them
    const k = 2 + Math.floor(rng.next() * 3);
    for (let i = 0; i < k; i++) {
      const px = cx + rng.range(-6, 6), pz = cz + rng.range(-6, 6);
      if (!sandAt(T, px, pz) || !P._animalOk(px, pz, true)) continue;
      AN.add('person', px, pz, rng.range(0, Math.PI * 2), { x: cx, z: cz, r: 14 }, null, { look: LOOKS[(n + i) % LOOKS.length], name: 'Beachgoer', award: AWARD });
      n++;
    }
  }
  return n;
}
