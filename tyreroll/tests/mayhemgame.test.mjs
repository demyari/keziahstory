// node --test tests/mayhemgame.test.mjs
// The game's side of the mayhem (js/game/mayhem.js): what the tyre itself does when the hill says something happened.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';

// (just enough of a page for the particle sprite and the flash overlay)
if (typeof document === 'undefined') {
  const el = () => ({ style: {}, width: 0, height: 0, offsetWidth: 0, appendChild() {}, classList: { add() {}, remove() {} },
    getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, fillStyle: null }) });
  globalThis.document = { createElement: el, body: el() };
}
const { Particles } = await import('../js/render/particles.js');
const { Mayhem } = await import('../js/game/mayhem.js');

const terrain = new Terrain();
const props = new Props(terrain);
const scene = new THREE.Scene();
const played = [], toasts = [], scored = [];
const sfx = new Proxy({}, { get: (_, k) => (...a) => { played.push(k === 'play' ? a[0] : String(k)); } });
const hud = { toast: (s) => toasts.push(s) };
const rig = { addShake() {}, camera: { position: new THREE.Vector3() } };
const mayhem = new Mayhem({ scene, terrain, props, particles: new Particles(scene, 200, 0.3), sfx, hud, rig, score: (aw, id) => scored.push({ ...aw, id }) });
const spec = buildWheelSpec('car', 'steel', 1);

function start(x, z, dx = 0, dz = -1, speed = 8) {
  props.reset(); played.length = 0; toasts.length = 0; scored.length = 0;
  const b = new TyreBody(spec);
  b.warp(x, terrain.heightAt(x, z) + spec.outerRadius + 0.05, z, dx, dz, speed);
  mayhem.begin(b, spec);
  return b;
}
const run = (b, secs, each) => { for (let i = 0; i < secs * 60; i++) { b.step(1 / 60, terrain, props); props.update(1 / 60); mayhem.update(1 / 60); if (each && each(i) === false) break; } };

test('the lamp is not in the scene by day (so daytime does not pay for it)', () => {
  assert.ok(mayhem.lamp.isPointLight && mayhem.lamp.parent === null);
  assert.equal(mayhem.lamp.intensity, 0);
  assert.equal(mayhem.trail, props.hot, 'the grass fire is the world\'s too');
});

test('flying fox: the tyre is carried down the wire, clear of the ground, and let go near the bottom', () => {
  const o = props.stuff.list.find((q) => q.type === 'zipStart');
  const Z = o.zip;
  const b = start(Z.x0, Z.z0, Z.x1 - Z.x0, Z.z1 - Z.z0, 9);
  assert.ok(mayhem.onEvent('stuff', { what: 'zone', kind: 'zipStart', zip: Z, x: Z.x0, y: Z.y0, z: Z.z0 }, true));
  assert.ok(mayhem.zip, 'hooked on');
  assert.ok(played.includes('zip'));
  let low = Infinity, vmax = 0, t = 0, off = Infinity;
  run(b, 40, () => {
    t += 1 / 60;
    if (!mayhem.zip) return false;
    const p = b.position;
    if (t > 0.6) {
      low = Math.min(low, p.y - spec.outerRadius - terrain.heightAt(p.x, p.z));
      // on the line between the two ends
      const ux = (Z.x1 - Z.x0) / Z.L, uz = (Z.z1 - Z.z0) / Z.L;
      off = Math.max(off === Infinity ? 0 : off, Math.abs((p.x - Z.x0) * uz - (p.z - Z.z0) * ux));
    }
    vmax = Math.max(vmax, Math.hypot(b.velocity.x, b.velocity.z));
  });
  assert.ok(!mayhem.zip, `let go (after ${t.toFixed(1)} s)`);
  assert.ok(t > 2 && t < 30, `a ride of ${t.toFixed(1)} s`);
  assert.ok(low >= 0, `never under the ground (${low.toFixed(2)})`);
  assert.ok(off < 0.5, `stays on the wire (${off.toFixed(2)} m off)`);
  assert.ok(vmax > 10 && vmax <= 28, `top speed ${vmax.toFixed(1)}`);
  assert.ok(Math.hypot(b.position.x - Z.x1, b.position.z - Z.z1) < Z.L * 0.08 + 3, 'at the bottom end');
  assert.ok([b.position.x, b.position.y, b.position.z, b.velocity.x, b.velocity.y, b.velocity.z].every(Number.isFinite));
  mayhem.end();
});

test('a burning tyre leaves the grass alight behind it, scores for it, and the patches burn out', () => {
  // somewhere grassy with room to roll
  const site = terrain.getSite('trig');
  const fx = -Math.sin(site.heading), fz = -Math.cos(site.heading);
  const b = start(site.position.x + fx * 12, site.position.z + fz * 12, fx, fz, 10);
  assert.ok(mayhem.ignite('test'));
  run(b, 12, () => mayhem.onFire);
  assert.ok(mayhem.trail.length >= 8, `${mayhem.trail.length} patches`);
  assert.ok(mayhem.trail.length <= 64);
  for (const h of mayhem.trail) assert.ok(Number.isFinite(h.x + h.z + h.y + h.t));
  assert.ok(scored.some((s) => s.key === 'grassFire'), `scored (${mayhem.trailM.toFixed(0)} m burnt, ${b.stats.distance.toFixed(0)} m run, fire ${mayhem.onFire})`);
  assert.ok(new Set(scored.filter((s) => s.key === 'grassFire').map((s) => s.id)).size === scored.filter((s) => s.key === 'grassFire').length, 'each stretch once');
  mayhem.douse(true);
  const n = mayhem.trail.length;
  for (let i = 0; i < 60 * 9; i++) mayhem.update(1 / 60);
  assert.equal(mayhem.trail.length, 0, `burnt out (was ${n})`);
  mayhem.end();
});

test('the night stage: lit for free, and the lamp follows the burning tyre', () => {
  const b = start(0, 520);
  mayhem.setNight(true);
  assert.equal(mayhem.lamp.parent, scene, 'the lamp goes up at night');
  assert.ok(mayhem.ignite('night', true));
  assert.equal(scored.length, 0, 'no points for being handed a burning tyre');
  assert.equal(toasts.length, 0);
  run(b, 0.5);
  assert.ok(mayhem.lamp.intensity > 50, 'alight');
  assert.ok(mayhem.lamp.position.distanceTo(b.position) < 2);
  mayhem.douse(true);
  for (let i = 0; i < 120; i++) mayhem.update(1 / 60);
  assert.ok(mayhem.lamp.intensity < 1, 'and out goes the light');
  mayhem.setNight(false);
  assert.equal(mayhem.lamp.intensity, 0);
  assert.equal(mayhem.lamp.parent, null, 'and comes down by day');
  mayhem.end();
});

test('what the hill does to the tyre: bull, turbine, hot wire, long-drop', () => {
  const b = start(0, 520, 0, -1, 6);
  // the bull throws it back the way the bull was going
  mayhem.onEvent('bullHit', { hx: 0, hz: 1, x: 0, y: 0, z: 520 }, true);
  assert.ok(b.velocity.z > 8 && b.velocity.y > 5, `tossed back up the hill (${b.velocity.z.toFixed(1)}, ${b.velocity.y.toFixed(1)})`);
  assert.ok(played.includes('snort'));
  // a turbine blade
  const v0 = b.velocity.clone ? b.velocity.clone() : { ...b.velocity };
  mayhem.onEvent('bat', { kx: 3, ky: 9, kz: -4 }, true);
  assert.ok(Math.abs(b.velocity.x - v0.x - 3) < 1e-6 && Math.abs(b.velocity.y - v0.y - 9) < 1e-6);
  // the hot wire: a jolt upward, and the ordinary twang still plays (returns false)
  b.kick(0, -b.velocity.y, 0);
  const r = mayhem.onEvent('wireHit', { hot: true, x: 0, y: 1, z: 520 }, true);
  assert.equal(r, false);
  assert.ok(b.velocity.y > 4, 'jumped');
  assert.ok(played.includes('zap'));
  const vy = b.velocity.y;
  mayhem.onEvent('wireHit', { hot: true, x: 0, y: 1, z: 520 }, true);
  assert.equal(b.velocity.y, vy, 'not every strand of the same fence');
  assert.equal(mayhem.onEvent('wireHit', { hot: false }, true), false);
  // the long-drop
  b.kick(0, -b.velocity.y, 0);
  mayhem.onEvent('stuff', { what: 'smash', kind: 'longDrop', vy: 13, x: 0, y: 0, z: 520, snd: 'wood' }, true);
  assert.ok(b.velocity.y >= 13 - 1e-6, 'out through the roof');
  // everything else new is at least heard, and nothing throws
  for (const [type, d] of [['bullCharge', {}], ['swoop', {}], ['magpie', {}], ['possumStare', {}], ['looRun', {}], ['animalFire', { kind: 'sheep' }], ['planeDown', {}],
    ['balloon', { what: 'pop' }], ['balloon', { what: 'loose' }], ['stuff', { what: 'topple' }], ['stuff', { what: 'thud', shake: 1 }], ['stuff', { what: 'jack' }], ['stuff', { what: 'set' }],
    ['stuff', { what: 'boom', boom: 17, x: 0, y: 0, z: 0 }], ['animalHit', { kind: 'shorn' }], ['animalHit', { kind: 'person' }]]) {
    assert.equal(mayhem.onEvent(type, { x: 0, y: 0, z: 0, ...d }, true), true, type + ' ' + (d.what || ''));
  }
  for (let i = 0; i < 120; i++) mayhem.update(1 / 60);
  mayhem.end();
});

test('after the hill is swapped for another place, the new hill gets the effects and the burning grass (review 12)', () => {
  const T2 = new Terrain(undefined, { area: 'kumano' }), P2 = new Props(T2);
  assert.equal(P2.onFx, null);
  mayhem.setWorld(T2, P2);
  assert.equal(mayhem.terrain, T2);
  assert.equal(mayhem.props, P2);
  assert.equal(typeof P2.onFx, 'function', 'the new hill draws no flames or smoke');
  assert.ok(Array.isArray(P2.hot) && mayhem.trail === P2.hot, 'the burning trail goes into the old hill');
  mayhem.setWorld(terrain, props);         // (back to Awhitu for the tests after this one)
  assert.equal(mayhem.trail, props.hot);
});

// Once the run is over the tyre settles (TyreBody.settle, 1.25): nothing on the hill shoves it, sets it alight or
// carries it off any more, nor says it did; what was already happening ends quietly; water still puts it out.
// (third review: a run ended on the flying fox threw the tyre off at wire speed, 40-90 m; a settling tyre could catch
// fire but not be put out, and a burning one went on scoring behind the result card)
test('a settling tyre: no shoves, no new fire, no more points for burning, and the flying fox lets it drop', () => {
  // shoves and their words
  let b = start(0, 520, 0, -1, 6);
  b.settle();
  const v = { x: b.velocity.x, y: b.velocity.y, z: b.velocity.z };
  mayhem.onEvent('bullHit', { hx: 0, hz: 1, x: 0, y: 0, z: 520 }, true);
  mayhem.onEvent('bat', { kx: 3, ky: 9, kz: -4 }, true);
  mayhem.onEvent('traffic', { what: 'honk', kx: 3, ky: 2, kz: 0 }, true);
  assert.deepEqual({ x: b.velocity.x, y: b.velocity.y, z: b.velocity.z }, v, 'not shoved');
  assert.deepEqual(toasts, [], 'and nothing says it was');
  // no new fire
  mayhem.onEvent('ignite', { name: 'a haybale' }, true);
  assert.equal(mayhem.onFire, false, 'a settling tyre does not catch');
  mayhem.end();
  // already burning: no more points for it once the run is over, and water still puts it out
  b = start(0, 520, 0, -1, 6);
  assert.ok(mayhem.ignite('test'));
  b.settle();
  scored.length = 0;
  run(b, 12);
  assert.deepEqual(scored.map((s) => s.key), [], 'nothing scored after the run is over');
  mayhem.onEvent('stuff', { what: 'zone', douse: true, x: 0, y: 0, z: 520 }, true);
  assert.equal(mayhem.onFire, false, 'put out');
  mayhem.end();
  // the flying fox: the run ends on the wire (the two-minute cap)
  b = start(0, 520, 0, -1, 8);
  const y0 = terrain.heightAt(0, 520) + 12;
  mayhem.zipOn({ x0: 0, y0, z0: 520, x1: 0, y1: y0 - 20, z1: 400, sag: 2, L: 120 });
  run(b, 2);
  assert.ok(mayhem.zip, 'on the wire');
  b.settle();
  played.length = 0;
  // the carriage brakes along the wire, as hard as a settling tyre on the ground (never stopped dead in mid-air at
  // speed: the fifth review of settle()), and once all but stopped the tyre lets go
  const v0 = mayhem.zip.v;
  const across = () => Math.hypot(b.velocity.x, b.velocity.z);
  let t = 0, peak = 0, prev = across();
  while (mayhem.zip && t < 5) {
    run(b, 1 / 60); t += 1 / 60;
    peak = Math.max(peak, (prev - across()) * 60 / 9.81); prev = across();
  }
  assert.equal(mayhem.zip, null, `lets go (${t.toFixed(1)} s after the run ended, from ${v0.toFixed(0)} m/s)`);
  assert.ok(t < v0 / 9 + 0.2, `within a second or two, not running on to the end of the wire (${t.toFixed(1)} s)`);
  assert.ok(peak < 1.5, `braked believably (${peak.toFixed(2)} g)`);
  assert.ok(Math.hypot(b.velocity.x, b.velocity.z) < 1, `dropped, not thrown (${Math.hypot(b.velocity.x, b.velocity.z).toFixed(1)} m/s)`);
  assert.ok(!played.includes('ting'), 'no end-of-wire flick');
  const p = { x: b.position.x, z: b.position.z };
  run(b, 6);
  assert.ok(Math.hypot(b.position.x - p.x, b.position.z - p.z) < 6, `and comes to rest below the wire, after a fall of over 12 m (${Math.hypot(b.position.x - p.x, b.position.z - p.z).toFixed(1)} m, ${b.state}, ${b.stats.speed.toFixed(1)} m/s)`);
  mayhem.end();
});

test('a speed pad (onsen vent, flume, ice) adds speed the way the tyre is going, up to its cap, and never past it (1.29)', () => {
  const b = start(0, 520, 0, -1, 10);
  const v0 = Math.hypot(b.velocity.x, b.velocity.z);
  mayhem.onEvent('stuff', { what: 'zone', push: 6, cap: 30, x: 0, y: 0, z: 520 }, true);
  const v1 = Math.hypot(b.velocity.x, b.velocity.z);
  assert.ok(Math.abs(v1 - v0 - 6) < 1e-6, `pushed by 6: ${v0} -> ${v1}`);
  assert.ok(Math.abs(b.velocity.x / v1) < 1e-6 && b.velocity.z < 0, 'still going the same way');
  for (let k = 0; k < 10; k++) mayhem.onEvent('stuff', { what: 'zone', push: 6, cap: 30, x: 0, y: 0, z: 520 }, true);
  assert.ok(Math.abs(Math.hypot(b.velocity.x, b.velocity.z) - 30) < 1e-6, 'a row of pads stops at the cap');
});

test('a big boom can say what blew up (the petrol station, not always the servo) (1.29)', () => {
  start(0, 520);
  mayhem.onEvent('stuff', { what: 'boom', boom: 17, x: 0, y: 0, z: 400, toast: '💥 There goes the petrol station' }, true);
  assert.ok(toasts.includes('💥 There goes the petrol station'), toasts.join('|'));
  toasts.length = 0;
  mayhem.onEvent('stuff', { what: 'boom', boom: 17, x: 0, y: 0, z: 400 }, true);
  assert.ok(toasts.includes('💥 There goes the servo'), toasts.join('|'));
});
