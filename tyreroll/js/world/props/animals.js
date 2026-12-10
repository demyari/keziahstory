// Romney / Perendale sheep and Angus / Hereford cattle. Each animal is a finite-mass sphere collider.
// Hit → impulse/mass gives Δv; a big Δv bowls it (ballistic tumble, lie stunned, get up), then it
// flees. Otherwise animals graze and amble inside their paddock (cheap: a few flops per animal).
import { THREE, GeoBuilder, materials, instanced, mat, pointInPoly, clamp } from './util.js';
import { modelGeometry, geoBox } from './modelGeo.js';

// mass (kg), r (collider), standH (centre above the ground), run / walk (m/s), scare (m), tumbleDv (m/s that bowls it),
// popDv (m/s of push that bursts it, given a hard enough hit), gib: colours of the bits, feathers: a bird
const M_SOFT = { mu: 0.7, restitution: 0.12, stiffness: 5.0e4, damping: 1.5e3 };
export const SPEC = {
  sheep: { mass: 60, r: 0.48, standH: 0.62, run: 4.5, walk: 0.35, scare: 14, tumbleDv: 0.8, popDv: 1.5, gib: [0xeee8d8, 0x8a1010, 0xb01818, 0xeee8d8], mat: M_SOFT },
  cow: { mass: 550, r: 0.85, standH: 1.0, run: 3.5, walk: 0.3, scare: 9, tumbleDv: 0.9, popDv: 0.5, gib: [0x8a1010, 0xb01818, 0x3a2a26, 0xd8c8b8], mat: { mu: 0.6, restitution: 0.1, stiffness: 1.5e5, damping: 6.0e3 } },
  pig: { mass: 110, r: 0.5, standH: 0.5, run: 3.6, walk: 0.25, scare: 8, tumbleDv: 0.8, popDv: 1.4, gib: [0xe8a8a0, 0x8a1010, 0xb01818], mat: M_SOFT,
    name: 'Kunekune pig', award: { key: 'pig', pts: 180, hit: 'Bowled a pig!', line: 'Pigs bowled', group: 'animal' } },
  goat: { mass: 55, r: 0.42, standH: 0.6, run: 5.2, walk: 0.4, scare: 11, tumbleDv: 0.8, popDv: 1.6, gib: [0xd8d0c0, 0x8a1010, 0xb01818], mat: M_SOFT,
    name: 'Goat', award: { key: 'goat', pts: 160, hit: 'Butted a goat!', line: 'Goats butted', group: 'animal' } },
  alpaca: { mass: 65, r: 0.46, standH: 0.9, run: 4.6, walk: 0.35, scare: 13, tumbleDv: 0.8, popDv: 1.6, gib: [0xc8a070, 0x8a1010, 0xb01818, 0xc8a070], mat: M_SOFT,
    name: 'Alpaca', award: { key: 'alpaca', pts: 220, hit: 'Bowled an alpaca!', line: 'Alpacas bowled', group: 'animal' } },
  dog: { mass: 24, r: 0.34, standH: 0.42, run: 9, walk: 0.5, scare: 40, tumbleDv: 1.0, popDv: Infinity, chase: true, gib: [], mat: M_SOFT,
    name: 'Huntaway', award: { key: 'dog', pts: 90, hit: 'Sorry, doggo!', line: 'Dogs bumped', group: 'animal' } },
  chicken: { mass: 2.5, r: 0.2, standH: 0.24, run: 3.6, walk: 0.35, scare: 9, tumbleDv: 1.5, popSpeed: 9, feathers: 0xf2efe6, gib: [0xf2efe6, 0xf2efe6, 0xb01818], mat: M_SOFT,
    name: 'Chook', award: { key: 'chicken', pts: 80, hit: 'Scattered a chook!', line: 'Chooks scattered', group: 'animal' } },
  pukeko: { mass: 1, r: 0.2, standH: 0.32, run: 5, walk: 0.5, scare: 12, tumbleDv: 1.5, popSpeed: 9, feathers: 0x2a3a8a, gib: [0x2a3a8a, 0x1a2240, 0xb01818], mat: M_SOFT,
    name: 'Pūkeko', award: { key: 'pukeko', pts: 100, hit: 'Punted a pūkeko!', line: 'Pūkeko punted', group: 'animal' } },
  duck: { mass: 1.2, r: 0.2, standH: 0.2, run: 3, walk: 0.3, scare: 10, tumbleDv: 1.5, popSpeed: 9, fly: true, feathers: 0x7a6a4a, gib: [0x7a6a4a, 0x3a5a3a, 0xb01818], mat: M_SOFT,
    name: 'Duck', award: { key: 'duck', pts: 80, hit: 'Duck!', line: 'Ducks ducked', group: 'animal' } },
  seagull: { mass: 1, r: 0.22, standH: 0.2, run: 2.5, walk: 0.3, scare: 16, tumbleDv: 1.5, popSpeed: 9, fly: true, feathers: 0xf4f4f4, gib: [0xf4f4f4, 0xc8ccd0, 0xb01818], mat: M_SOFT,
    name: 'Seagull', award: { key: 'seagull', pts: 90, hit: 'Got a seagull!', line: 'Seagulls got', group: 'animal' } },
  // charge: goes for the tyre and tosses it; swoop: dives at it and takes points; freeze: stares at it (night only);
  // burns: its coat catches (it runs about spreading the fire)
  bull: { mass: 800, r: 0.95, standH: 1.05, run: 10.5, walk: 0.35, scare: 50, tumbleDv: 2.6, popDv: Infinity, charge: true, gib: [], mat: { mu: 0.6, restitution: 0.1, stiffness: 1.5e5, damping: 6.0e3 },
    name: 'Bull', award: { key: 'bullBump', pts: 200, hit: 'Bumped the bull. Brave', line: 'Bulls bumped', group: 'animal' } },
  magpie: { mass: 0.35, r: 0.2, standH: 0.2, run: 3, walk: 0.3, scare: 60, tumbleDv: 1.5, popSpeed: 9, fly: true, swoop: true, feathers: 0x18181c, gib: [0x18181c, 0xf4f4f4, 0xb01818], mat: M_SOFT,
    name: 'Magpie', award: { key: 'magpieHit', pts: 150, hit: 'Got the magpie back!', line: 'Magpies got back', group: 'animal' } },
  possum: { mass: 3, r: 0.24, standH: 0.22, run: 4, walk: 0.3, scare: 26, tumbleDv: 1.5, popSpeed: 6.5, freeze: true, burns: true, gib: [0x6a5a48, 0x8a1010, 0xb01818], mat: M_SOFT,
    name: 'Possum', award: { key: 'possumHit', pts: 200, hit: 'Pest control! Possum', line: 'Possums controlled', group: 'animal' } },
  shorn: { mass: 50, r: 0.42, standH: 0.6, run: 5, walk: 0.35, scare: 14, tumbleDv: 0.8, popDv: 1.5, gib: [0xf0c8b8, 0x8a1010, 0xb01818], mat: M_SOFT,
    name: 'Shorn sheep', award: { key: 'shorn', pts: 170, hit: 'Bowled a nudie sheep!', line: 'Shorn sheep bowled', group: 'animal' } },
  person: { mass: 75, r: 0.42, standH: 0.9, run: 5.5, walk: 0.45, scare: 15, tumbleDv: 0.7, popDv: Infinity, gib: [], mat: M_SOFT,
    name: 'Bystander', award: { key: 'person', pts: 120, hit: 'Bowled a bystander! They are fine', line: 'Bystanders bowled', group: 'animal' } },
};
SPEC.sheep.burns = SPEC.alpaca.burns = SPEC.goat.burns = true;
const MAX_ALIGHT = 14, MAX_STOCK_FIRE_AWARDS = 8, MAX_SWOOPS = 4;
// a hard enough hit for an animal to burst rather than tumble (closing speed, m/s)
const POP_SPEED = 7.5;
const POP = {
  sheep: { key: 'sheepPop', pts: 300, hit: 'Sheep exploded!', line: 'Sheep exploded', group: 'animal' },
  cow: { key: 'cowPop', pts: 500, hit: 'Cow exploded!!', line: 'Cows exploded', group: 'animal' },
};
const ROAST = {
  bull: 'Singed the bull. He noticed', magpie: 'Scorched a magpie!', possum: 'Possum pie!', shorn: 'Roast hogget!', person: 'Singed a bystander. Sorry!',
  sheep: 'Roast lamb!', cow: 'Well-done steak!', pig: 'Crackling!', chicken: 'Fried chicken!', duck: 'Crispy duck!', goat: 'Goat curry!', alpaca: 'Singed an alpaca!', pukeko: 'Scorched a pūkeko!', seagull: 'Flame-grilled gull!', dog: 'Singed the dog. Sorry!',
};

function animalOnContact(info) { this._sys._contact(this, info); }

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _ax = new THREE.Vector3();
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0);
const G = 9.81;

// Clean-Slate M3: sheep and cattle are built from icosahedron "puffs" (20 faces each, flat shaded), so they read as
// soft, round, hand-made animals from the chase camera instead of boxes. About 220 triangles a sheep; one draw call
// for every sheep (instanced), one per breed of cattle. The colliders and the physics are unchanged (SPEC above).
const PUFF = new THREE.IcosahedronGeometry(1, 0);
function puff(g, x, y, z, sx, sy, sz, color, ry = 0) { g.add(PUFF, mat(x, y, z, 0, ry, 0, sx, sy, sz), color); }
// a leg: a narrow stretched puff (reads round from every side, 20 triangles)
function leg(g, x, y, z, r, h, color) { g.add(PUFF, mat(x, y, z, 0, 0, 0, r, h, r), color); }

export const SHEEP_TRIS = 220;
function sheepGeo() {
  const g = new GeoBuilder();
  const wool = 0xf2ede0, wool2 = 0xe8e1cf, face = 0x4a423b, hoof = 0x5d554c;
  // the fleece: a big middle puff and four smaller ones round it (a cloud, not a box)
  puff(g, 0, 0.68, 0, 0.5, 0.34, 0.34, wool);
  puff(g, 0.26, 0.74, 0.08, 0.28, 0.26, 0.26, wool2);
  puff(g, -0.28, 0.72, -0.06, 0.3, 0.27, 0.27, wool2);
  puff(g, 0.04, 0.84, -0.12, 0.3, 0.2, 0.22, wool);
  puff(g, -0.06, 0.8, 0.14, 0.28, 0.2, 0.2, wool);
  // the face: a dark puff and a woolly cap
  puff(g, 0.56, 0.76, 0, 0.16, 0.13, 0.11, face);
  puff(g, 0.5, 0.88, 0, 0.12, 0.08, 0.12, wool);
  // four legs
  for (const x of [0.24, -0.24]) for (const z of [0.13, -0.13]) leg(g, x, 0.26, z, 0.06, 0.22, hoof);
  return g.build();
}

function cowGeo(hereford) {
  const g = new GeoBuilder();
  const body = hereford ? 0x7a3a1f : 0x1c1a19, body2 = hereford ? 0x6c331b : 0x262321, white = 0xefe9df;
  // barrel, shoulders and rump: three overlapping puffs
  puff(g, 0, 1.06, 0, 0.84, 0.42, 0.38, body);
  puff(g, 0.42, 1.12, 0, 0.42, 0.42, 0.37, body2);
  puff(g, -0.48, 1.1, 0, 0.42, 0.4, 0.36, body2);
  if (hereford) puff(g, 0, 0.78, 0, 0.6, 0.16, 0.3, white);            // the white belly
  // head, muzzle, ears and horns
  puff(g, 0.98, 1.22, 0, 0.26, 0.24, 0.2, hereford ? white : body);
  puff(g, 1.18, 1.06, 0, 0.14, 0.12, 0.15, hereford ? 0xd9b7a6 : 0x2c2928);
  puff(g, 0.96, 1.4, 0, 0.05, 0.05, 0.3, body2);
  puff(g, -0.9, 0.98, 0, 0.04, 0.3, 0.04, body);                          // tail
  for (const [x, z] of [[0.56, 0.2], [0.56, -0.2], [-0.56, 0.2], [-0.56, -0.2]]) {
    leg(g, x, 0.36, z, 0.09, 0.36, body);
    if (hereford) leg(g, x, 0.08, z, 0.095, 0.08, white);
  }
  return g.build();
}


// --- the smaller stock and the birds (all face +X, feet on y = 0) ---
function pigGeo() {
  const g = new GeoBuilder();
  const pink = 0xe2a69c, dark = 0x4a3a36;
  g.add(new THREE.IcosahedronGeometry(1, 0), mat(0, 0.48, 0, 0, 0, 0, 0.62, 0.36, 0.4), pink, (f) => (f % 5 === 0 ? dark : null));
  g.add(new THREE.BoxGeometry(0.28, 0.26, 0.28), mat(0.62, 0.5, 0), pink);
  g.add(new THREE.BoxGeometry(0.1, 0.14, 0.16), mat(0.8, 0.46, 0), 0xc98a80);
  for (const x of [0.3, -0.3]) for (const z of [0.16, -0.16]) g.add(new THREE.PlaneGeometry(0.1, 0.24), mat(x, 0.12, z, 0, Math.PI / 2 * (x > 0 ? 1 : 0.6), 0), dark);
  return g.build();
}
function goatGeo() {
  const g = new GeoBuilder();
  const coat = 0xd8d0c0;
  g.add(new THREE.BoxGeometry(0.85, 0.4, 0.34), mat(0, 0.62, 0), coat);
  g.add(new THREE.BoxGeometry(0.2, 0.34, 0.2), mat(0.48, 0.86, 0, 0, 0, -0.4), coat);
  g.add(new THREE.BoxGeometry(0.22, 0.14, 0.16), mat(0.62, 0.98, 0), 0xb8ae9c);
  g.add(new THREE.BoxGeometry(0.04, 0.2, 0.3), mat(0.5, 1.12, 0, 0, 0, 0.5), 0x4a4038);          // horns
  g.add(new THREE.BoxGeometry(0.04, 0.14, 0.04), mat(0.66, 0.86, 0), 0xf0ece0);                  // beard
  for (const x of [0.3, -0.3]) for (const z of [0.12, -0.12]) g.add(new THREE.PlaneGeometry(0.07, 0.44), mat(x, 0.22, z, 0, Math.PI / 2 * (x > 0 ? 1 : 0.6), 0), 0x6a6258);
  return g.build();
}
function alpacaGeo() {
  const g = new GeoBuilder();
  const fl = 0xc8a070;
  g.add(new THREE.IcosahedronGeometry(1, 0), mat(0, 0.9, 0, 0, 0, 0, 0.52, 0.34, 0.32), fl);
  g.add(new THREE.BoxGeometry(0.2, 0.7, 0.2), mat(0.42, 1.36, 0, 0, 0, -0.18), fl);
  g.add(new THREE.BoxGeometry(0.26, 0.2, 0.2), mat(0.52, 1.74, 0), 0xb89060);
  g.add(new THREE.BoxGeometry(0.06, 0.12, 0.26), mat(0.44, 1.88, 0), 0x8a6a48);
  for (const x of [0.28, -0.28]) for (const z of [0.12, -0.12]) g.add(new THREE.PlaneGeometry(0.09, 0.62), mat(x, 0.31, z, 0, Math.PI / 2 * (x > 0 ? 1 : 0.6), 0), 0x9a7a52);
  return g.build();
}
function dogGeo() {
  const g = new GeoBuilder();
  const blk = 0x1c1a19, tan = 0xb07a3a;
  g.add(new THREE.BoxGeometry(0.72, 0.28, 0.26), mat(0, 0.44, 0), blk);
  g.add(new THREE.BoxGeometry(0.24, 0.22, 0.22), mat(0.44, 0.62, 0), blk);
  g.add(new THREE.BoxGeometry(0.16, 0.1, 0.12), mat(0.6, 0.57, 0), tan);
  g.add(new THREE.BoxGeometry(0.06, 0.12, 0.26), mat(0.4, 0.76, 0), blk);                        // ears
  g.add(new THREE.BoxGeometry(0.3, 0.05, 0.05), mat(-0.46, 0.58, 0, 0, 0, -0.7), blk);           // tail up
  for (const x of [0.26, -0.26]) for (const z of [0.09, -0.09]) g.add(new THREE.PlaneGeometry(0.07, 0.32), mat(x, 0.16, z, 0, Math.PI / 2 * (x > 0 ? 1 : 0.6), 0), tan);
  return g.build();
}
function birdGeo(body, head, beak, legs, opts = {}) {
  const g = new GeoBuilder();
  const s = opts.size || 1;
  g.add(new THREE.OctahedronGeometry(1, 0), mat(0, 0.24 * s + (opts.leg || 0), 0, 0, 0, 0.2, 0.2 * s, 0.14 * s, 0.13 * s), body);
  g.add(new THREE.BoxGeometry(0.09 * s, 0.1 * s, 0.08 * s), mat(0.17 * s, 0.38 * s + (opts.leg || 0), 0), head);
  g.add(new THREE.BoxGeometry(0.08 * s, 0.035 * s, 0.04 * s), mat(0.25 * s, 0.37 * s + (opts.leg || 0), 0), beak);
  if (opts.comb) g.add(new THREE.BoxGeometry(0.07, 0.05, 0.02), mat(0.17, 0.46, 0), opts.comb);
  if (opts.tail) g.add(new THREE.BoxGeometry(0.12 * s, 0.1 * s, 0.03 * s), mat(-0.2 * s, 0.32 * s + (opts.leg || 0), 0, 0, 0, -0.6), opts.tail);
  if (opts.wings) g.add(new THREE.PlaneGeometry(0.2 * s, 0.62 * s), mat(-0.02, 0.3 * s, 0, -Math.PI / 2, 0, 0), opts.wings);
  g.add(new THREE.PlaneGeometry(0.03, 0.12 + (opts.leg || 0)), mat(0, (0.12 + (opts.leg || 0)) / 2, 0, 0, Math.PI / 2, 0), legs);
  return g.build();
}

function bullGeo() {
  const g = new GeoBuilder();
  const body = 0x2a1c16, horn = 0xe8e0c8;
  g.add(new THREE.BoxGeometry(1.9, 0.95, 0.9), mat(0, 1.15, 0), body);
  g.add(new THREE.BoxGeometry(0.7, 0.5, 0.95), mat(0.55, 1.62, 0), body);                         // the hump
  g.add(new THREE.BoxGeometry(0.5, 0.56, 0.5), mat(1.15, 1.2, 0, 0, 0, -0.35), body);
  g.add(new THREE.BoxGeometry(0.22, 0.22, 0.34), mat(1.38, 0.98, 0), 0x4a3028);
  g.add(new THREE.BoxGeometry(0.06, 0.06, 0.12), mat(1.5, 0.9, 0), 0xd8b020);                     // the ring
  g.add(new THREE.BoxGeometry(0.08, 0.08, 0.95), mat(1.1, 1.5, 0), horn);
  g.add(new THREE.BoxGeometry(0.2, 0.07, 0.07), mat(1.2, 1.56, 0.45, 0, 0, 0.5), horn);
  g.add(new THREE.BoxGeometry(0.2, 0.07, 0.07), mat(1.2, 1.56, -0.45, 0, 0, 0.5), horn);
  g.add(new THREE.BoxGeometry(0.05, 0.7, 0.05), mat(-0.96, 1.0, 0, 0, 0, 0.15), body);
  for (const [x, z] of [[0.68, 0.3], [0.68, -0.3], [-0.68, 0.3], [-0.68, -0.3]]) g.add(new THREE.BoxGeometry(0.2, 0.7, 0.2), mat(x, 0.35, z), body);
  return g.build();
}
function possumGeo() {
  const g = new GeoBuilder();
  const fur = 0x6a5a48;
  g.add(new THREE.IcosahedronGeometry(1, 0), mat(0, 0.2, 0, 0, 0, 0, 0.24, 0.16, 0.15), fur);
  g.add(new THREE.BoxGeometry(0.13, 0.12, 0.13), mat(0.24, 0.3, 0), 0x7a6a56);
  g.add(new THREE.BoxGeometry(0.03, 0.08, 0.04), mat(0.24, 0.4, 0.05), 0x8a7a66);
  g.add(new THREE.BoxGeometry(0.03, 0.08, 0.04), mat(0.24, 0.4, -0.05), 0x8a7a66);
  g.add(new THREE.BoxGeometry(0.05, 0.04, 0.05), mat(0.32, 0.28, 0), 0xd89a9a);
  g.add(new THREE.BoxGeometry(0.34, 0.07, 0.07), mat(-0.36, 0.22, 0, 0, 0, 0.5), 0x2a2420);       // the tail
  return g.build();
}
function possumEyesGeo() {
  const g = new GeoBuilder();
  for (const z of [0.045, -0.045]) g.add(new THREE.OctahedronGeometry(0.03, 0), mat(0.31, 0.33, z), 0xffffff);
  return g.build();
}
function shornGeo() {
  const g = new GeoBuilder();
  const skin = 0xf0d0c0;
  g.add(new THREE.BoxGeometry(0.8, 0.36, 0.3), mat(0, 0.62, 0), skin, (f) => (f % 4 === 1 ? 0xf6e8dc : null));
  g.add(new THREE.BoxGeometry(0.24, 0.2, 0.18), mat(0.5, 0.76, 0, 0, 0, -0.35), 0xd8cfc0);
  g.add(new THREE.BoxGeometry(0.1, 0.1, 0.13), mat(0.62, 0.7, 0), 0x5b5149);
  g.add(new THREE.BoxGeometry(0.06, 0.04, 0.3), mat(0.46, 0.84, 0), 0xd8cfc0);
  for (const x of [0.28, -0.28]) for (const z of [0.12, -0.12]) g.add(new THREE.PlaneGeometry(0.07, 0.44), mat(x, 0.22, z, 0, Math.PI / 2 * (x > 0 ? 1 : 0.6), 0), 0x5d554c);
  return g.build();
}
// People (they face +X, 1.75 m tall). top: shirt, legs: trousers (null = bare), dress: a frock instead of legs, hat, extra
function personGeo(o = {}) {
  const g = new GeoBuilder();
  const skin = o.skin ?? 0xe8b896, top = o.top ?? 0xffffff, legs = o.legs ?? 0xd8d8d2, hair = o.hair ?? 0x3a2a1c;
  if (o.togs) {
    // at the beach: bare legs and arms, togs or board shorts
    for (const z of [0.1, -0.1]) g.add(new THREE.BoxGeometry(0.15, 0.82, 0.15), mat(0, 0.41, z), skin);
    g.add(new THREE.BoxGeometry(0.27, o.board ? 0.34 : 0.18, 0.42), mat(0, o.board ? 0.72 : 0.8, 0), o.togs);
  } else if (o.dress) {
    g.add(new THREE.ConeGeometry(0.46, 1.05, 7, 1, true), mat(0, 0.53, 0), o.dress);
  } else {
    for (const z of [0.1, -0.1]) g.add(new THREE.BoxGeometry(0.15, 0.82, 0.15), mat(0, 0.41, z), legs);
  }
  g.add(new THREE.BoxGeometry(0.24, 0.6, 0.4), mat(0, 1.12, 0), o.dress || top);
  for (const z of [0.26, -0.26]) {
    if (o.armsUp) g.add(new THREE.BoxGeometry(0.1, 0.55, 0.1), mat(0.08, 1.62, z, 0, 0, -0.3), o.sleeves === false ? skin : top);
    else g.add(new THREE.BoxGeometry(0.1, 0.56, 0.1), mat(0, 1.1, z), o.sleeves === false ? skin : top);
  }
  g.add(new THREE.IcosahedronGeometry(0.14, 0), mat(0, 1.57, 0), skin);
  g.add(new THREE.BoxGeometry(0.2, 0.09, 0.26), mat(-0.04, 1.68, 0), hair);
  if (o.hat) g.add(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 8), mat(0, 1.72, 0), o.hat);
  if (o.hat) g.add(new THREE.CylinderGeometry(0.13, 0.14, 0.12, 8), mat(0, 1.78, 0), o.hat);
  if (o.veil) g.add(new THREE.PlaneGeometry(0.5, 0.9), mat(-0.16, 1.3, 0, 0, Math.PI / 2, 0.15), 0xffffff);
  if (o.pants) {
    // caught short: trousers round the ankles, the paper still in hand
    g.add(new THREE.BoxGeometry(0.3, 0.16, 0.4), mat(0, 0.09, 0), o.pants);
    g.add(new THREE.BoxGeometry(0.22, 0.2, 0.36), mat(0, 0.8, 0), 0xf4f4f4);
    g.add(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 7), mat(0.14, 1.94, 0.26, Math.PI / 2, 0, 0), 0xffffff);
  }
  return g.build();
}

// ---- the other places (world/areas.js): drawn with these, behaving as one of the kinds above
function quadGeo(o) {
  // a four-legged beast from boxes: o = { body, len, h, w, legH, head, horns, shag, tail, neck }
  const g = new GeoBuilder();
  const L = o.len, H = o.h, Wd = o.w, lh = o.legH;
  g.add(new THREE.BoxGeometry(L, H, Wd), mat(0, lh + H / 2, 0), o.body);
  if (o.shag) g.add(new THREE.BoxGeometry(L * 0.95, H * 0.35, Wd * 1.08), mat(0, lh + H * 0.12, 0), o.shag);
  const hx = L / 2 + (o.neck || 0.15), hy = lh + H * (o.headUp ?? 0.95);
  if (o.neck) g.add(new THREE.BoxGeometry(o.neck * 1.4, H * 0.45, Wd * 0.45), mat(L / 2 + o.neck * 0.3, lh + H * 0.8, 0, 0, 0, -0.6), o.body);
  g.add(new THREE.BoxGeometry(o.headL || 0.32, o.headH || 0.26, o.headW || 0.24), mat(hx, hy, 0), o.head ?? o.body);
  if (o.horns) {
    g.add(new THREE.BoxGeometry(0.06, 0.06, o.hornSpan || 0.7), mat(hx - 0.05, hy + 0.14, 0), o.horns);
    g.add(new THREE.BoxGeometry(0.05, 0.22, 0.05), mat(hx - 0.08, hy + 0.24, (o.hornSpan || 0.7) / 2, 0.4, 0, 0), o.horns);
    g.add(new THREE.BoxGeometry(0.05, 0.22, 0.05), mat(hx - 0.08, hy + 0.24, -(o.hornSpan || 0.7) / 2, -0.4, 0, 0), o.horns);
  }
  if (o.antlers) for (const z of [0.08, -0.08]) { g.add(new THREE.BoxGeometry(0.03, 0.32, 0.03), mat(hx - 0.06, hy + 0.28, z, z > 0 ? 0.3 : -0.3, 0, 0), o.antlers); g.add(new THREE.BoxGeometry(0.12, 0.03, 0.03), mat(hx - 0.02, hy + 0.32, z * 1.6), o.antlers); }
  if (o.ears) for (const z of [0.09, -0.09]) g.add(new THREE.BoxGeometry(0.05, 0.12, 0.05), mat(hx - 0.06, hy + 0.17, z), o.ears);
  if (o.tail) g.add(new THREE.BoxGeometry(0.06, o.tailL || 0.4, 0.06), mat(-L / 2 - 0.02, lh + H * 0.6, 0, 0, 0, o.tailUp ? -0.9 : 0.2), o.tail);
  const lw = o.legW || 0.12;
  for (const [x, z] of [[L * 0.36, Wd * 0.32], [L * 0.36, -Wd * 0.32], [-L * 0.36, Wd * 0.32], [-L * 0.36, -Wd * 0.32]]) g.add(new THREE.BoxGeometry(lw, lh + 0.04, lw), mat(x, lh / 2, z), o.legs ?? o.body);
  return g.build();
}
function macaqueGeo() {
  // a Japanese macaque sitting up: grey-brown fur, a red face
  const g = new GeoBuilder(), fur = 0x9a8a78;
  g.add(new THREE.IcosahedronGeometry(1, 0), mat(0, 0.3, 0, 0, 0, 0.25, 0.2, 0.26, 0.2), fur);
  g.add(new THREE.IcosahedronGeometry(1, 0), mat(0.06, 0.6, 0, 0, 0, 0, 0.14, 0.13, 0.14), fur);
  g.add(new THREE.BoxGeometry(0.06, 0.1, 0.12), mat(0.18, 0.59, 0), 0xd8504a);
  for (const z of [0.12, -0.12]) { g.add(new THREE.BoxGeometry(0.08, 0.3, 0.08), mat(0.12, 0.2, z, 0, 0, 0.3), fur); g.add(new THREE.BoxGeometry(0.22, 0.08, 0.09), mat(0.05, 0.05, z), fur); }
  return g.build();
}
// the sheep from assets/models/sheep.glb when it has loaded (render/models.js): its face (+Z in the model) turned to the
// built-in sheep's +X, its hooves on y = 0, scaled evenly to the built-in sheep's length (so it fills what the herd's
// colliders and walking were made for, in its own proportions). null when not loaded: the built-in sheep above.
// The herd is drawn with a lighter copy of the model (SHEEP_FAR_TRIS) and the sheep near the eye (SHEEP_NEAR_M) with the
// whole model (SHEEP_NEAR_MAX at once, a second instanced mesh: AnimalSystem._lod), so a field of sheep costs about
// what the built-in ones did and a sheep beside the tyre is the full model.
export const SHEEP_FAR_TRIS = 420, SHEEP_NEAR_M = 45, SHEEP_NEAR_MAX = 24;
export function modelSheep(near = false) {
  const own = sheepGeo(), b = geoBox(own);
  b.min[1] = 0;            // (its hooves on the ground: the built-in sheep's legs stop a little above it)
  // (its own proportions, as long nose to tail as the built-in sheep: the herd's colliders and walk were made for that)
  const g = modelGeometry('sheep', b, { turn: 1, copy: { y: 'x', z: 'x' }, lighter: near ? 0 : SHEEP_FAR_TRIS });
  own.dispose();
  return g;
}
// which mesh an animal is drawn with, and how to make it
export const MESHES = {
  sheep: () => modelSheep() || sheepGeo(), cowAngus: () => cowGeo(false), cowHereford: () => cowGeo(true),
  pig: pigGeo, goat: goatGeo, alpaca: alpacaGeo, dog: dogGeo,
  chicken: () => birdGeo(0xf2efe6, 0xf2efe6, 0xe0a020, 0xd8a020, { comb: 0xc0281c, tail: 0xe6e0d0 }),
  pukeko: () => birdGeo(0x2a3a8a, 0x1a2240, 0xc8281e, 0xc8502a, { leg: 0.12, tail: 0xf2f2f2, size: 1.1 }),
  duck: () => birdGeo(0x7a6a4a, 0x2a5a3a, 0xd8b020, 0xd88020, { tail: 0x5a4a34, size: 1.05 }),
  seagull: () => birdGeo(0xf4f4f4, 0xf4f4f4, 0xe0b020, 0xc8a020, { wings: 0xb8bcc2, size: 1.1 }),
  bull: bullGeo, possum: possumGeo, shorn: shornGeo,
  magpie: () => birdGeo(0x18181c, 0x18181c, 0xc8c8c8, 0x333333, { tail: 0xf4f4f4, wings: 0xf4f4f4, size: 1.25 }),
  // people: the shirt is white so that each one's own colour shows; the others are what they are
  person: () => personGeo(),
  suit: () => personGeo({ top: 0x26262c, legs: 0x26262c }),
  bride: () => personGeo({ dress: 0xffffff, veil: true, hair: 0x5a3a1c }),
  shearer: () => personGeo({ top: 0x1c1c1c, legs: 0x3a4a6a, sleeves: false, hair: 0x2a2a2a }),
  umpire: () => personGeo({ top: 0xffffff, legs: 0x26262c, hat: 0xf4f0e0 }),
  looGuy: () => personGeo({ top: 0xc8402a, legs: 0xe8b896, pants: 0x3a4a6a, armsUp: true }),
  // at the beach (1.17)
  beachBoard: () => personGeo({ togs: 0x2a6ac8, board: true, top: 0xe8b896, sleeves: false, hair: 0xd8b060 }),
  beachRed: () => personGeo({ togs: 0xd82a2a, board: true, top: 0xe8b896, sleeves: false }),
  beachTogs: () => personGeo({ togs: 0x1c1c1c, top: 0x1c1c1c, sleeves: false, hair: 0x5a3a1c }),
  beachSun: () => personGeo({ togs: 0xf2c21a, top: 0xf2c21a, sleeves: false, hat: 0xf4ecd0 }),
  // the other places
  macaque: macaqueGeo,
  crow: () => birdGeo(0x141418, 0x141418, 0x26262c, 0x26262c, { tail: 0x141418, wings: 0x1c1c22, size: 1.35 }),
  heron: () => birdGeo(0xb8bcc4, 0xf0f0ec, 0xd8b020, 0x8a8a7a, { leg: 0.45, tail: 0x8a909a, size: 1.6 }),
  sika: () => quadGeo({ body: 0x9a6a3e, len: 0.95, h: 0.42, w: 0.32, legH: 0.55, neck: 0.22, head: 0x8a5e36, headL: 0.28, headH: 0.18, headW: 0.16, headUp: 1.4, antlers: 0xd8ccb0, ears: 0x8a5e36, tail: 0xf2ece0, tailL: 0.14, tailUp: true, legW: 0.07 }),
  shiba: () => quadGeo({ body: 0xd8803a, len: 0.62, h: 0.26, w: 0.24, legH: 0.24, head: 0xd8803a, headL: 0.22, headH: 0.2, headW: 0.2, headUp: 1.25, ears: 0xc8702a, tail: 0xf2e0c8, tailL: 0.18, tailUp: true, legs: 0xf2e0c8, legW: 0.07 }),
  buffalo: () => quadGeo({ body: 0x2a2626, len: 1.8, h: 0.85, w: 0.8, legH: 0.62, head: 0x2a2626, headL: 0.45, headH: 0.38, headW: 0.34, headUp: 0.7, horns: 0x4a443e, hornSpan: 0.9, tail: 0x2a2626, tailL: 0.6, legW: 0.16 }),
  yak: () => quadGeo({ body: 0x2e2420, len: 1.6, h: 0.85, w: 0.75, legH: 0.5, shag: 0x1e1814, head: 0x2e2420, headL: 0.4, headH: 0.36, headW: 0.32, headUp: 0.85, horns: 0xe8e0d0, hornSpan: 0.6, tail: 0xf0ece0, tailL: 0.5, legW: 0.15 }),
  mule: () => quadGeo({ body: 0x6a4a32, len: 1.25, h: 0.6, w: 0.42, legH: 0.7, neck: 0.3, head: 0x5a3e2a, headL: 0.45, headH: 0.22, headW: 0.2, headUp: 1.35, ears: 0x5a3e2a, tail: 0x2a201a, tailL: 0.5, legW: 0.1 }),
  weka: () => birdGeo(0x7a5a3a, 0x6a4a30, 0x8a4a2a, 0x8a5a3a, { tail: 0x5a4028, size: 1.3 }),
  farmerJp: () => personGeo({ top: 0x3a4a6a, legs: 0x3a4a6a, hat: 0xd8c070 }),
  villager: () => personGeo({ top: 0xb83a4a, legs: 0x3a3a44, skin: 0xc8946a, hair: 0x1a1a1a }),
  trekker: () => personGeo({ top: 0xf2c21a, legs: 0x3a4a5a, hat: 0xe86a1a }),
  porter: () => personGeo({ top: 0x6a6a5a, legs: 0x4a4a44, skin: 0xb8845a, hair: 0x1a1a1a }),
};
const meshKey = (a) => a.look || (a.kind === 'cow' ? (a.breed === 'Angus' ? 'cowAngus' : 'cowHereford') : a.kind);

const FOLLOWS = { graze: 1, walk: 1, flee: 1, freeze: 1, chase: 1, charge: 1 };      // states in which an animal can be led (two-player, watching)

export class AnimalSystem {
  constructor(props) {
    this.props = props;
    this.terrain = props.terrain;
    this.rng = props.rng;
    this.list = [];
  }

  // region: { poly } or { x, z, r } (where it may wander), or null
  // o: { look (which mesh), name, award (instead of the kind's own), pop (its burst award), roast (its fire line), tint, hidden (until release()), night (only out at night) }
  add(kind, x, z, yaw, region, breed, o = {}) {
    const S = SPEC[kind];
    const a = {
      kind, breed, S, region, x, z, yaw, x0: x, z0: z, yaw0: yaw,
      state: 'graze', timer: this.rng.range(0, 6), speed: 0, heading: yaw,
      cy: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, q: new THREE.Quaternion(),
      Jx: 0, Jy: 0, Jz: 0, hitX: 0, hitZ: 0, cool: 0, dirty: true, hitCount: 0,
      Jacc: 0, jAge: 9, hitSpeed: 0, dead: false, roast: false, lift: 0, tint: 0xffffff,
      look: o.look || null, award: o.award || S.award || null, popAward: o.pop || null, roastHit: o.roast || null, tint0: o.tint ?? null, hidden: !!o.hidden, hidden0: !!o.hidden, night: !!o.night,
      fireT: 0, fireN: 0, cool2: 0, swoops: 0, pass: 0, paper: 0,
    };
    a.collider = this.props.addCollider({
      type: 'sphere', cx: x, cy: 0, cz: z, r: S.r, mass: S.mass,
      material: { ...S.mat }, stiffness: S.mat.stiffness, damping: S.mat.damping,
      kind, name: o.name || (kind === 'sheep' ? `${breed} sheep` : kind === 'cow' ? `${breed} ${breed === 'Angus' ? 'steer' : 'cow'}` : S.name),
      broken: false, air: !!S.fly, onContact: animalOnContact, _sys: this, _a: a, award: false,
    }, true);
    this._stand(a);
    if (this._away(a)) a.collider.broken = true;
    this.list.push(a);
    return a;
  }

  /** Not in play just now: still in the portaloo, or a possum in daylight. */
  _away(a) { return a.hidden || (a.night && !this.props.night); }

  /** Day or night has changed: the possums come out (or go home). */
  setNight() {
    for (const a of this.list) if (a.night) { a.collider.broken = a.dead || this._away(a); a.dirty = true; this._write(a); }
    for (const m of this.meshes || []) { if (m.userData.night) m.visible = !!this.props.night; m.instanceMatrix.needsUpdate = true; }
  }

  /** Out they come (whoever was in the portaloo), running away from the tyre. */
  release(a, x, z, ns = false) {
    if (!a || !a.hidden) return;
    const P = this.props;
    a.hidden = false; a.collider.broken = false;
    a.x = x; a.z = z;
    const t = P.tyre;
    this._flee(a, t ? t.x : x + 1, t ? t.z : z);
    a.timer = 9; a.paper = 7;
    this._stand(a);
    P.fx('feathers', a.x, a.cy + 0.5, a.z, 14, 0xffffff, 0.6, 0, 0);
    // (ns: the portaloo was knocked over by the other player's doing: they run out all the same, for no points)
    P._event('looRun', { kind: 'person', id: 'loo' + a.collider.id, name: a.collider.name, x: a.x, y: a.cy, z: a.z, ns: ns || undefined,
      award: ns ? undefined : { key: 'looRun', pts: 350, hit: 'Somebody was in there!!', line: 'Caught short in the portaloo', group: 'animal' } });
  }

  /** Something big has come down along (x0, z0)-(x1, z1). ns: it was the other player's doing (no score for it here). */
  crush(x0, z0, x1, z1, w, ns = false) {
    const dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz || 1;
    for (const a of this.list) {
      if (a.dead || this._away(a)) continue;
      const t = clamp(((a.x - x0) * dx + (a.z - z0) * dz) / L2, 0, 1);
      if (Math.hypot(a.x - x0 - dx * t, a.z - z0 - dz * t) > w + a.S.r) continue;
      if (a.S.popSpeed || Number.isFinite(a.S.popDv)) this._pop(a, null, false, ns);
      else { a.Jy += 4 * a.S.mass; a.Jx += (a.x - x0 - dx * t) * 3 * a.S.mass; a.Jz += (a.z - z0 - dz * t) * 3 * a.S.mass; a.nsHit = !!ns; }
    }
  }

  count(kind) { let n = 0; for (const a of this.list) if (a.kind === kind) n++; return n; }

  _stand(a) {
    const gy = this.terrain.heightAt(a.x, a.z);
    a.gy = gy;
    a.cy = gy + a.S.standH + a.lift;
    a.q.setFromAxisAngle(_up, a.yaw);
    this._sync(a);
  }

  _sync(a) {
    const c = a.collider;
    c.cx = a.x; c.cy = a.cy; c.cz = a.z;
    a.dirty = true;
  }

  build() {
    this.group = new THREE.Group();
    this.group.name = 'animals';
    this.meshes = [];
    this._meshUp(this.rng);
  }

  /** Meshes for whatever has been added since build() (the people and beasts of the later layouts). */
  buildMore(rng) { this._meshUp(rng || this.rng); }

  _meshUp(rng) {
    const M = materials();
    const col = new THREE.Color();
    const todo = this.list.filter((a) => !a.mesh);
    for (const key of Object.keys(MESHES)) {
      const arr = todo.filter(a => meshKey(a) === key);
      if (!arr.length) continue;
      const m = instanced(MESHES[key](), M.lambertRim, arr.length, key === 'sheep' ? 'sheep' : key === 'cowAngus' ? 'cattleAngus' : key === 'cowHereford' ? 'cattleHereford' : key);
      arr.forEach((a, i) => {
        a.mesh = m; a.inst = i;
        a.tint = a.tint0 != null ? a.tint0 : a.black ? 0x3a3532 : this._tint(0.88, 1.0, rng);
        m.setColorAt(i, col.setHex(a.tint));
      });
      if (arr[0].night) { m.userData.night = true; m.visible = !!this.props.night; }
      this.group.add(m);
      this.meshes.push(m);
      const nearGeo = key === 'sheep' ? modelSheep(true) : null;
      if (nearGeo) {
        const n = instanced(nearGeo, M.lambertRim, SHEEP_NEAR_MAX, 'sheepNear');
        n.count = 0;
        n.userData.far = m; m.userData.items = arr;
        this.group.add(n);
        (this.lods || (this.lods = [])).push(n);
      }
      if (key === 'possum') {
        // eyes that shine back at the only light there is
        const e = instanced(possumEyesGeo(), new THREE.MeshBasicMaterial({ color: 0xfff0a0, fog: false }), arr.length, 'possumEyes');
        arr.forEach((a) => { a.eyes = e; });
        e.userData.night = true; e.visible = !!this.props.night;
        this.group.add(e);
        this.meshes.push(e);
      }
    }
    for (const a of todo) this._write(a);
  }

  _tint(a, b, rng = this.rng) { const v = rng.range(a, b); const c = new THREE.Color(v, v, v * 0.98); return c.getHex(); }

  _contact(c, info) {
    const a = c._a;
    const J = info.impulse > 0 ? info.impulse : (info.force > 0 ? info.force * (info.dt > 0 ? info.dt : 0.001) : 0);
    if (!J) return;
    if (a.nsHit && !this.props.puppet) a.nsHit = false;      // (this player's own tyre has hit it: the knock is theirs)
    a.byTyre = true;
    const n = info.normal;
    // n = direction the animal is pushed (physics contract: from the tyre into the collider)
    if (n) { a.Jx += n.x * J; a.Jy += n.y * J; a.Jz += n.z * J; }
    else if (info.point) { const dx = a.x - info.point.x, dz = a.z - info.point.z, l = Math.hypot(dx, dz) || 1; a.Jx += dx / l * J; a.Jz += dz / l * J; }
    if (info.point) { a.hitX = info.point.x; a.hitZ = info.point.z; }
    a.Jacc += J; a.jAge = 0;
    if (info.relSpeed > a.hitSpeed) a.hitSpeed = info.relSpeed;
    // hit hard enough, it bursts: let the tyre through at once
    const S = a.S;
    if (!a.dead && a.hitSpeed > (S.popSpeed || POP_SPEED) && (S.popSpeed || a.Jacc / S.mass > S.popDv)) this._pop(a, n);
  }

  /** It bursts: blood (or feathers), bits everywhere, and it is gone until the next run. */
  _pop(a, n, told = false, ns = false) {
    const P = this.props, S = a.S;
    if (a.dead || (P.puppet && !told)) return;       // (watching the other player's tyre, this phone is told: net/propSync.js)
    a.dead = true; a.collider.broken = true; a.dirty = true;
    const big = Math.min(2, S.r / 0.45);
    const vx = n ? n.x * 4 : 0, vz = n ? n.z * 4 : 0;
    P.fx(S.feathers ? 'feathers' : 'blood', a.x, a.cy, a.z, Math.round((S.feathers ? 26 : 60) * big), S.feathers || 0xa01010, S.r, vx, vz);
    if (S.feathers) P.fx('blood', a.x, a.cy, a.z, 10, 0xa01010, S.r, vx, vz);
    P.fx('splat', a.x, a.gy, a.z, 1, 0x7a0c0c, S.r * (S.feathers ? 1.6 : 2.6));
    if (P.debris && S.gib.length) P.debris.spawn(Math.round((S.feathers ? 6 : 14) * big), a.x, a.cy, a.z, vx, 2.5, vz, 5 + big * 2, S.gib, S.feathers ? 0.07 : 0.1 + 0.08 * big, 4, S.feathers ? 'tuft' : 'chunk');
    if (a.fireT > 0) { a.fireT = 0; this.alight = Math.max(0, (this.alight || 0) - 1); }
    const base = a.popAward || POP[a.kind] || { key: a.kind + 'Pop', pts: Math.round((S.award ? S.award.pts : 100) * 1.8), hit: `${cap(S.name)} exploded!`, line: `${cap(S.name)} exploded`, group: 'animal' };
    P._event(a.kind + 'Pop', { collider: a.collider, kind: a.kind, id: 'pop' + a.collider.id, name: a.collider.name, exploded: true, x: a.x, y: a.cy, z: a.z, award: ns ? undefined : base, ns: ns || undefined });
  }

  // ---- two-player, watching: told by the other phone
  /** It burst over there. Returns true if it changed anything here. */
  forcePop(c) {
    const a = c._a;
    if (c._sys !== this || !a || a.dead) return false;
    a.hidden = false;
    const l = Math.hypot(a.Jx, a.Jz);
    this._pop(a, l > 1e-6 ? { x: a.Jx / l, y: 0, z: a.Jz / l } : null, true);
    return true;
  }
  /** Its coat caught over there. Returns true if it changed anything here. */
  forceLight(c) {
    const a = c._a;
    if (c._sys !== this || !a) return null;
    return this._light(a, false);
  }
  /** It was roasted over there. */
  forceRoast(c) {
    const a = c._a;
    if (c._sys !== this || !a) return null;
    if (a.roast || a.dead) return false;
    if (a.fireT > 0) { a.fireT = 0; this.alight = Math.max(0, (this.alight || 0) - 1); }
    a.ns = true;
    this._roast(a);
    return true;
  }
  /** The turn has passed to this phone: the animals alight now were the other player's doing. */
  disownFires() { for (const a of this.list) if (a.fireT > 0) a.ns = true; }
  /** It is standing there, on the other phone. */
  put(a, x, z) {
    if (a.dead || this._away(a)) return;
    a.x = x; a.z = z; a.netT = 0;
    if (a.state === 'tumble' || a.state === 'down' || a.state === 'getup') { a.gy = this.terrain.heightAt(x, z); this._sync(a); }
    else this._stand(a);
  }
  /** Walk to where the other phone has it (called a few times a second for the animals near their tyre). */
  steer(a, x, z, yaw) { a.netX = x; a.netZ = z; a.netYaw = yaw; a.netT = 0.7; }
  _follow(a, dt) {
    a.netT -= dt;
    const dx = a.netX - a.x, dz = a.netZ - a.z, d2 = dx * dx + dz * dz;
    if (d2 < 1e-4) return;
    // (it had wandered right off on this phone: no sliding across the paddock, it is simply there)
    const k = d2 > 144 ? 1 : 1 - Math.exp(-7 * dt);
    a.x += dx * k; a.z += dz * k;
    const dy = Math.atan2(Math.sin(a.netYaw - a.yaw), Math.cos(a.netYaw - a.yaw));
    a.yaw += dy * k;
    this._stand(a);
  }

  /** A burning tyre got it, or its burning coat has done for it. (a.ns: the fire was not this player's: no score) */
  _roast(a) {
    a.roast = true; a.roastT = 4;
    if (a.mesh) { a.mesh.setColorAt(a.inst, _col.setHex(0x2a2018)); if (a.mesh.instanceColor) a.mesh.instanceColor.needsUpdate = true; }
    this.props._event('roast', { collider: a.collider, kind: 'roast', id: 'roast' + a.collider.id, name: a.collider.name, x: a.x, y: a.cy, z: a.z,
      award: a.ns ? undefined : { key: 'roast', pts: 150, hit: a.roastHit || ROAST[a.kind] || 'Roasted!', line: 'Animals roasted', group: 'fire' } });
  }

  /**
   * Its coat has caught: it runs about on fire, lighting whatever it passes, until it is cooked.
   * from: what it caught from (a burning thing or animal). Two-player, watching: only when the other phone says so.
   */
  _light(a, byTyre, from = null) {
    const P = this.props, told = !!P._told;
    if (a.fireT > 0 || a.roast || a.dead) return false;
    if (P.puppet && !told) return false;
    if (!told && (this.alight || 0) >= MAX_ALIGHT) return false;
    a.fireT = a.S.r < 0.3 ? 3.5 : 7.5; a.fireN = 0;
    a.ns = told || !!(from && from.ns);
    this.alight = (this.alight || 0) + 1;
    const name = a.kind === 'sheep' ? 'Sheep' : cap(a.S.name || a.kind);
    const scores = !a.ns && (byTyre || (this.stockFires = (this.stockFires || 0) + 1) <= MAX_STOCK_FIRE_AWARDS);
    P._event('animalFire', { collider: a.collider, kind: a.kind, id: 'afire' + a.collider.id, name: a.collider.name, byTyre, x: a.x, y: a.cy, z: a.z,
      award: !scores ? undefined : byTyre ? { key: 'animalFire', pts: 200, hit: `${name} on fire!!`, line: 'Animals set alight', group: 'fire' }
        : { key: 'stockFire', pts: 60, hit: 'The fire has got into the stock!', line: 'Stock caught fire', group: 'fire' } });
    if (a.state !== 'tumble' && a.state !== 'down' && a.state !== 'getup') { const t = P.tyre; this._flee(a, t ? t.x : a.x + 1, t ? t.z : a.z); }
    return true;
  }

  // one burning animal, one frame
  _burn(a, dt) {
    const P = this.props, S = a.S, rng = this.rng;
    a.fireT -= dt;
    if (rng.chance(dt * 22)) P.fx('flame', a.x + rng.range(-S.r, S.r) * 0.6, a.cy + rng.range(-0.2, 0.5) * S.r, a.z + rng.range(-S.r, S.r) * 0.6, 1, 0, S.r * 1.6);
    if (rng.chance(dt * 4)) P.fx('smoke', a.x, a.cy + S.r, a.z, 1, 0, S.r);
    // it does not stand still
    if (a.state === 'graze' || a.state === 'walk' || (a.state === 'flee' && a.timer < 1)) { this._flee(a, a.x - Math.cos(a.yaw) + rng.range(-2, 2), a.z + Math.sin(a.yaw) + rng.range(-2, 2)); a.timer = rng.range(1.2, 2.6); }
    if ((a.fireN += dt) > 0.3) {
      a.fireN = 0;
      if (P.fire) P.fire._near(a.x, a.z, 2.4, (it) => { if (!it.lit && !it.burnt && !it.gone && Math.hypot(it.x - a.x, it.z - a.z) < it.r + 1.1) P.fire.ignite(it, false, a); });
      for (const b of this.list) {
        if (b === a || !b.S.burns || b.fireT > 0 || b.roast || b.dead || Math.abs(b.x - a.x) > 1.7 || Math.abs(b.z - a.z) > 1.7 || this._away(b)) continue;
        this._light(b, false, a);
      }
      const t = P.tyre;
      if (t && !t.onFire && Math.hypot(t.x - a.x, t.z - a.z) < S.r + t.r + 0.2 && Math.abs(t.y - a.cy) < t.r + S.r + 0.3) P._event('ignite', { kind: 'fire', id: 'af' + a.collider.id, name: 'a burning ' + (a.kind === 'sheep' ? 'sheep' : a.S.name || a.kind), x: t.x, y: t.y, z: t.z });
    }
    if (a.fireT <= 0) {
      a.fireT = 0; this.alight = Math.max(0, (this.alight || 0) - 1);
      this._roast(a);
      if (a.state !== 'tumble') { a.state = 'down'; a.timer = rng.range(2, 3.5); a.lift = 0; }
    }
  }

  /** Is there fire where it stands? (burning things, and the grass a burning tyre has left alight: props.hot) */
  _inFire(a) {
    const P = this.props;
    if (P.fire) for (const it of P.fire.burning) if (Math.abs(it.x - a.x) < it.r + 0.9 && Math.abs(it.z - a.z) < it.r + 0.9) return it;
    if (P.hot) for (const h of P.hot) if (h.t > 0 && Math.abs(h.x - a.x) < 1.3 && Math.abs(h.z - a.z) < 1.3) return h;
    return null;
  }

  _canStand(a, x, z) {
    const r = a.region;
    if (r) {
      if (r.poly) { if (!pointInPoly(x, z, r.poly)) return false; }
      else if (Math.hypot(x - r.x, z - r.z) > r.r) return false;
    }
    return this.props._animalOk(x, z);
  }

  update(dt, threat) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    const rng = this.rng, P = this.props;
    const onFire = !!(P.tyre && P.tyre.onFire);
    const fires = (P.fire && P.fire.burning.length > 0) || (P.hot && P.hot.length > 0);
    const tick = this._tick = ((this._tick || 0) + 1) % 12;
    let i = 0;
    for (const a of this.list) {
      i++;
      if (a.dead || this._away(a)) { if (a.dirty) this._write(a); continue; }
      const S = a.S;
      if (a.cool > 0) a.cool -= dt;
      if (a.cool2 > 0) a.cool2 -= dt;
      if (a.pass > 0 && (a.pass -= dt) <= 0) a.collider.broken = false;
      if (a.fireT > 0) this._burn(a, dt);
      else if (fires && S.burns && !a.roast && i % 12 === tick) { const src = this._inFire(a); if (src) this._light(a, false, src); }
      if (a.paper > 0) { a.paper -= dt; if (rng.chance(dt * 9)) P.fx('feathers', a.x, a.cy + 0.9, a.z, 1, 0xffffff, 0.3, 0, 0); }
      if ((a.jAge += dt) > 0.35) { a.Jacc = 0; a.hitSpeed = 0; }
      if (a.roastT > 0) { a.roastT -= dt; if (rng.chance(0.4)) P.fx('smoke', a.x, a.cy + S.r, a.z, 1, 0, S.r); }
      if (a.Jx || a.Jy || a.Jz) {
        const dvx = a.Jx / S.mass, dvy = a.Jy / S.mass, dvz = a.Jz / S.mass;
        a.Jx = a.Jy = a.Jz = 0;
        const nsHit = a.nsHit; a.nsHit = false;            // (shoved by something the other player set going)
        const byTyre = a.byTyre; a.byTyre = false;         // (or by the tyre itself, and not by a thing falling on it)
        const dvh = Math.hypot(dvx, dvz), dv = Math.hypot(dvx, dvy, dvz);
        if (a.cool <= 0 && dv > 0.15) {
          a.cool = 1.5;
          a.hitCount++;
          P._event(a.kind === 'sheep' ? 'sheepHit' : a.kind === 'cow' ? 'cowHit' : 'animalHit', {
            collider: a.collider, kind: a.kind, name: a.collider.name, speed: dv, impulse: dv * S.mass,
            bowled: dv > S.tumbleDv, x: a.x, y: a.cy, z: a.z, award: nsHit ? undefined : a.award || undefined, ns: nsHit || undefined,
          });
          if (S.feathers) P.fx('feathers', a.x, a.cy, a.z, 8, S.feathers, S.r, 0, 0);
          // (watching the other player's burning tyre, this phone is told what it lit and what it roasted)
          if (onFire && byTyre && !a.roast && !(a.fireT > 0) && !P.puppet) { a.ns = false; if (!S.burns || !this._light(a, true)) this._roast(a); }
        }
        if (dv > S.tumbleDv || a.state === 'tumble') {
          if (a.state !== 'tumble') { a.vx = 0; a.vy = 0; a.vz = 0; }
          a.state = 'tumble';
          a.lift = 0;
          a.vx += dvx; a.vz += dvz;
          a.vy += Math.max(dvy, 0) + Math.min(4, 0.35 * dvh + 0.6);
          // (light things are not fired off like a bullet by a 2 tonne tyre)
          const sp = Math.hypot(a.vx, a.vz), cap2 = 22;
          if (sp > cap2) { a.vx *= cap2 / sp; a.vz *= cap2 / sp; }
          if (a.vy > 9) a.vy = 9;
          if (dvh > 1e-3) {
            const om = Math.min(18, dvh / S.r * 0.6);
            a.wx += (dvz / dvh) * om; a.wz += (-dvx / dvh) * om; a.wy += rng.range(-1, 1) * om * 0.3;
          }
        } else if (a.state !== 'down' && a.state !== 'getup') {
          a.x += dvx * 0.2; a.z += dvz * 0.2;
          if (!this._canStand(a, a.x, a.z)) { a.x -= dvx * 0.2; a.z -= dvz * 0.2; }
          this._flee(a, a.x - dvx, a.z - dvz);
        }
      }
      switch (a.state) {
        case 'tumble': this._tumble(a, dt); break;
        case 'down':
          a.timer -= dt;
          if (a.timer <= 0) { a.state = 'getup'; a.timer = 0.6; a.q0 = a.q.clone(); a.cy0 = a.cy; }
          break;
        case 'getup': {
          a.timer -= dt;
          const t = clamp(1 - a.timer / 0.6, 0, 1);
          a.yaw = a.heading;
          _q.setFromAxisAngle(_up, a.yaw);
          a.q.slerpQuaternions(a.q0, _q, t);
          a.gy = this.terrain.heightAt(a.x, a.z);
          a.cy = a.cy0 + (a.gy + S.standH - a.cy0) * t;
          this._sync(a);
          if (a.timer <= 0) this._flee(a, a.hitX, a.hitZ);
          break;
        }
        default:
          this._wander(a, dt, threat);
          if (a.netT > 0 && FOLLOWS[a.state]) this._follow(a, dt);
      }
      if (a.dirty) this._write(a);
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
    this._lod();
  }

  _flee(a, fromX, fromZ) {
    let dx = a.x - fromX, dz = a.z - fromZ;
    const l = Math.hypot(dx, dz);
    a.heading = l > 1e-3 ? Math.atan2(-dz, dx) : this.rng.range(-Math.PI, Math.PI);
    a.heading += this.rng.range(-0.5, 0.5);
    a.state = 'flee';
    a.timer = this.rng.range(3, 5.5);
    a.speed = a.S.run;
  }

  _tumble(a, dt) {
    const S = a.S;
    a.vy -= G * dt;
    const nx = a.x + a.vx * dt, nz = a.z + a.vz * dt;
    if (this.props._animalOk(nx, nz, true)) { a.x = nx; a.z = nz; } else { a.vx *= -0.3; a.vz *= -0.3; }
    a.cy += a.vy * dt;
    a.gy = this.terrain.heightAt(a.x, a.z);
    const rest = a.gy + S.r * 0.85;
    let onGround = false;
    if (a.cy < rest) {
      a.cy = rest; onGround = true;
      if (a.vy < 0) a.vy = -a.vy * 0.25;
      const f = Math.exp(-4 * dt);
      a.vx *= f; a.vz *= f;
      a.wx *= Math.exp(-3 * dt); a.wy *= Math.exp(-3 * dt); a.wz *= Math.exp(-3 * dt);
    }
    const w = Math.hypot(a.wx, a.wy, a.wz);
    if (w > 1e-4) { _q.setFromAxisAngle(_ax.set(a.wx / w, a.wy / w, a.wz / w), w * dt); a.q.premultiply(_q); }
    this._sync(a);
    if (onGround && Math.hypot(a.vx, a.vz) < 0.4 && Math.abs(a.vy) < 0.6) {
      a.state = 'down';
      a.timer = this.rng.range(0.8, 1.8);
      a.vx = a.vy = a.vz = a.wx = a.wy = a.wz = 0;
    }
  }

  _wander(a, dt, threat) {
    const S = a.S;
    if (threat && threat.speed > 3 && (a.state === 'graze' || a.state === 'walk')) {
      const d = Math.hypot(a.x - threat.x, a.z - threat.z);
      if (d < S.scare) {
        if (S.charge) {
          if (a.cool2 <= 0) {
            a.state = 'charge'; a.timer = 7; a.speed = 2;
            this.props._event('bullCharge', { kind: 'bull', id: 'charge' + a.collider.id + '_' + a.hitCount, name: S.name, x: a.x, y: a.cy, z: a.z,
              award: { key: 'bullCharge', pts: 50, hit: 'The bull has seen you!', line: 'Bulls annoyed', group: 'animal' } });
          }
        } else if (S.swoop) {
          if (a.cool2 <= 0 && a.swoops < 2 && (this.swoopN || 0) < MAX_SWOOPS) { a.state = 'swoop'; a.timer = 8; a.speed = 0; this.props._event('magpie', { kind: 'magpie', x: a.x, y: a.cy, z: a.z }); }
        } else if (S.freeze) {
          a.state = 'freeze'; a.timer = this.rng.range(1.6, 2.6);
          this.props._event('possumStare', { kind: 'possum', x: a.x, y: a.cy, z: a.z });
        } else if (S.chase) {
          // the dog: after it!
          a.state = 'chase'; a.timer = this.rng.range(7, 11); a.speed = S.run;
          this.props._event('dogChase', { kind: 'dog', id: 'chase' + a.collider.id, name: S.name, x: a.x, y: a.cy, z: a.z,
            award: { key: 'dogChase', pts: 50, hit: 'The dog is after it!', line: 'Dog chases', group: 'animal' } });
        } else {
          this._flee(a, threat.x, threat.z);
          if (S.fly) { a.timer = this.rng.range(5, 8); a.climb = this.rng.range(5, 11); this.props.fx('feathers', a.x, a.cy, a.z, 3, S.feathers, S.r, 0, 0); }
        }
      }
    }
    a.timer -= dt;
    if (a.state === 'charge') { if (this._charge(a, dt, threat)) return; }
    else if (a.state === 'swoop') { this._swoop(a, dt); return; }
    else if (a.state === 'freeze') {
      // stock still, staring at the light, then it bolts
      if (threat) { const dh = Math.atan2(Math.sin(Math.atan2(-(threat.z - a.z), threat.x - a.x) - a.yaw), Math.cos(Math.atan2(-(threat.z - a.z), threat.x - a.x) - a.yaw)); a.yaw += clamp(dh, -6 * dt, 6 * dt); a.q.setFromAxisAngle(_up, a.yaw); a.dirty = true; }
      if (a.timer <= 0) this._flee(a, threat ? threat.x : a.x + 1, threat ? threat.z : a.z);
      return;
    }
    if (a.state === 'chase') {
      if (threat && a.timer > 0) a.heading = Math.atan2(-(threat.z - a.z), threat.x - a.x);
      else { a.state = 'walk'; a.timer = 2; a.speed = S.walk; }
    } else if (a.timer <= 0) {
      if (a.state === 'graze') { a.state = 'walk'; a.timer = this.rng.range(1.5, 5); a.heading = a.yaw + this.rng.range(-1.2, 1.2); a.speed = S.walk * this.rng.range(0.7, 1.3); }
      else { a.state = 'graze'; a.timer = this.rng.range(3, 9); a.speed = 0; }
    }
    // birds that fly: up and away while fleeing, back down before the end of it
    if (S.fly) {
      const want = a.state === 'flee' && a.timer > 1.2 ? (a.climb || 6) : 0;
      if (a.lift !== want) { a.lift += clamp(want - a.lift, -5 * dt, 4 * dt); a.dirty = true; if (a.state === 'graze' || a.lift > 0) { a.cy = a.gy + S.standH + a.lift; this._sync(a); } }
    }
    if (a.state === 'graze') return;
    if (a.state === 'flee') a.speed = S.run * (S.fly && a.lift > 1 ? 3 : 1) * clamp(a.timer / 1.5, 0.25, 1);
    // turn toward heading
    let dh = a.heading - a.yaw;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    a.yaw += clamp(dh, -3 * dt, 3 * dt);
    const fx = Math.cos(a.yaw), fz = -Math.sin(a.yaw);
    const nx = a.x + fx * a.speed * dt, nz = a.z + fz * a.speed * dt;
    if (a.lift > 1 ? !this.props._inBuilding(nx, nz, 0) : (a.state === 'chase' || a.state === 'charge' ? this.props._animalOk(nx, nz, true) : this._canStand(a, nx, nz))) { a.x = nx; a.z = nz; }
    else { a.heading = a.yaw + Math.PI * this.rng.range(0.6, 1.4); }
    a.gy = this.terrain.heightAt(a.x, a.z);
    a.cy = Math.max(a.gy, this.props.waterLevel || 0) + S.standH + a.lift;
    a.q.setFromAxisAngle(_up, a.yaw);
    this._sync(a);
  }

  /** The bull: straight at the tyre, and up it goes. Returns true while it is still at it. */
  _charge(a, dt, threat) {
    const P = this.props, S = a.S, t = P.tyre;
    if (!threat || a.timer <= 0) { a.state = 'walk'; a.timer = 3; a.speed = S.walk; a.cool2 = 4; return false; }
    let tx = threat.x, tz = threat.z;
    const d = Math.hypot(tx - a.x, tz - a.z);
    if (t && Number.isFinite(t.vx)) { const lead = clamp(d / (S.run + 4), 0, 1.1); tx += t.vx * lead; tz += t.vz * lead; }
    a.heading = Math.atan2(-(tz - a.z), tx - a.x);
    a.speed = Math.min(S.run, a.speed + 8 * dt);
    if (this.rng.chance(dt * 10)) P.fx('dust', a.x, a.gy + 0.1, a.z, 1, 0xb8ab90, 0.5);
    if (t && d < S.r + t.r + 0.35 && Math.abs(t.y - a.cy) < 1.5 + t.r) {
      // got it
      const hx = Math.cos(a.yaw), hz = -Math.sin(a.yaw);
      P._event('bullHit', { kind: 'bull', id: 'toss' + a.collider.id + '_' + (a.tosses = (a.tosses || 0) + 1), name: S.name, x: a.x, y: a.cy, z: a.z, hx, hz,
        award: { key: 'bullToss', pts: 350, hit: 'Tossed by the bull!!', line: 'Tossed by the bull', group: 'animal' } });
      a.state = 'walk'; a.timer = 4; a.speed = S.walk; a.cool2 = 7;
      a.collider.broken = true; a.pass = 0.7;
    }
    return false;
  }

  /** The magpie: down out of the sky at the tyre, a peck, and away with some of the points. */
  _swoop(a, dt) {
    const P = this.props, S = a.S, t = P.tyre;
    if (!t || a.timer <= 0) { a.state = 'flee'; a.timer = 5; a.climb = 8; a.cool2 = 3; return; }
    const dx = t.x - a.x, dz = t.z - a.z, d = Math.hypot(dx, dz);
    a.speed = Math.min(24, a.speed + 26 * dt);
    const want = Math.atan2(-dz, dx);
    const dh = Math.atan2(Math.sin(want - a.yaw), Math.cos(want - a.yaw));
    a.yaw += clamp(dh, -7 * dt, 7 * dt);
    const step = Math.min(d, a.speed * dt);
    a.x += Math.cos(a.yaw) * step; a.z -= Math.sin(a.yaw) * step;
    a.gy = this.terrain.heightAt(a.x, a.z);
    // up first, then down the line to the tyre
    const up = Math.max(0.3, t.y + 0.5 - a.gy - S.standH + clamp(d - 5, 0, 26) * 0.3);
    a.lift += clamp(up - a.lift, -12 * dt, 7 * dt);
    a.cy = Math.max(a.gy, P.waterLevel || 0) + S.standH + a.lift;
    a.q.setFromAxisAngle(_up, a.yaw);
    this._sync(a);
    if (Math.hypot(dx, t.y - a.cy, dz) < t.r + 0.9) {
      this.swoopN = (this.swoopN || 0) + 1;
      a.swoops++; a.cool2 = 6; a.state = 'flee'; a.timer = 5; a.climb = 9; a.heading = a.yaw + this.rng.range(-0.6, 0.6);
      a.collider.broken = true; a.pass = 1;
      P.fx('feathers', a.x, a.cy, a.z, 4, 0x18181c, 0.3, 0, 0);
      P._event('swoop', { kind: 'magpie', id: 'swoop' + a.collider.id + '_' + a.swoops, name: S.name, x: a.x, y: a.cy, z: a.z,
        award: { key: 'magpie', pts: -75, hit: 'Swooped by a magpie! It took your points', line: 'Magpie swoops', group: 'animal' } });
    }
  }

  _write(a) {
    a.dirty = false;
    if (!a.mesh) return;
    if (a.dead || this._away(a)) { a.mesh.setMatrixAt(a.inst, _m.makeScale(0, 0, 0)); if (a.eyes) a.eyes.setMatrixAt(a.inst, _m); return; }
    this._matrix(a, _m);
    a.mesh.setMatrixAt(a.inst, _m);
    if (a.eyes) a.eyes.setMatrixAt(a.inst, _m);
  }
  /** Where an animal is drawn: T(center) · R(q) · T(0, -standH, 0), into m. */
  _matrix(a, m) {
    _v.set(a.x, a.cy, a.z);
    m.compose(_v, a.q, _s);
    _m2.makeTranslation(0, -a.S.standH, 0);
    return m.multiply(_m2);
  }
  /**
   * The sheep near the eye move to the whole model (the near mesh) and leave the lighter one (their slot there is
   * shrunk to nothing until they are far again). Every frame, after the herd has moved; no allocation.
   */
  _lod() {
    const eye = this.props.eye;
    if (!this.lods || !eye) return;
    const r2 = SHEEP_NEAR_M * SHEEP_NEAR_M;
    for (const near of this.lods) {
      const far = near.userData.far;
      let n = 0;
      for (const a of far.userData.items) {
        const dx = a.x - eye.x, dz = a.z - eye.z;
        if (n < SHEEP_NEAR_MAX && dx * dx + dz * dz < r2 && !a.dead && !this._away(a)) {
          near.setMatrixAt(n, this._matrix(a, _m));
          if (far.instanceColor) { far.getColorAt(a.inst, _col); near.setColorAt(n, _col); }
          far.setMatrixAt(a.inst, _m.makeScale(0, 0, 0));
          a.lodNear = true; n++;
        } else if (a.lodNear) { a.lodNear = false; this._write(a); }
      }
      near.count = n;
      near.instanceMatrix.needsUpdate = true;
      if (near.instanceColor) near.instanceColor.needsUpdate = true;
      far.instanceMatrix.needsUpdate = true;
    }
  }

  reset() {
    for (const a of this.list) {
      a.x = a.x0; a.z = a.z0; a.yaw = a.heading = a.yaw0;
      a.state = 'graze'; a.timer = this.rng.range(0, 6); a.speed = 0;
      a.vx = a.vy = a.vz = a.wx = a.wy = a.wz = 0; a.Jx = a.Jy = a.Jz = 0; a.cool = 0; a.hitCount = 0;
      a.Jacc = 0; a.hitSpeed = 0; a.jAge = 9; a.lift = 0; a.roastT = 0;
      a.fireT = 0; a.ns = false; a.nsHit = false; a.byTyre = false; a.cool2 = 0; a.swoops = 0; a.pass = 0; a.paper = 0; a.tosses = 0; a.hidden = a.hidden0; a.netT = 0;
      a.dead = false; a.collider.broken = this._away(a);
      if (a.roast) { a.roast = false; if (a.mesh) { a.mesh.setColorAt(a.inst, _col.setHex(a.tint)); if (a.mesh.instanceColor) a.mesh.instanceColor.needsUpdate = true; } }
      this._stand(a);
      this._write(a);
    }
    this.alight = 0; this.stockFires = 0; this.swoopN = 0;
    for (const m of this.meshes || []) m.instanceMatrix.needsUpdate = true;
    this._lod();   // (_write put the near sheep back in the lighter mesh too; a paused frame would draw them twice)
  }
}

const _col = new THREE.Color();
function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
