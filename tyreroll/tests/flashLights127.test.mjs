// node --test tests/flashLights127.test.mjs
// The 1.27 review of the light that explosions and fires throw on the world (render/flashLights.js, Mayhem.light):
// a fire glows steadily instead of strobing, world flashes follow the Screen flashes setting (0: none) and come no
// more than three a second (CLAUDE.md rule 16), and a bad number never reaches the shader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { FlashLights, flashPos, flashCol, flashMeta, SLOTS } from '../js/render/flashLights.js';

if (typeof document === 'undefined') {
  const el = () => ({ style: {}, width: 0, height: 0, offsetWidth: 0, appendChild() {}, classList: { add() {}, remove() {} },
    getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, fillStyle: null }) });
  globalThis.document = { createElement: el, body: el() };
}
const { Particles } = await import('../js/render/particles.js');
const { Mayhem } = await import('../js/game/mayhem.js');

const terrain = new Terrain(), props = new Props(terrain);
function game() {
  const scene = new THREE.Scene(), lights = new FlashLights();
  const sfx = new Proxy({}, { get: () => () => {} });
  const m = new Mayhem({ scene, terrain, props, particles: new Particles(scene, 50, 0.3), sfx, hud: { toast() {} }, lights,
    rig: { addShake() {}, camera: { position: new THREE.Vector3() } } });
  lights.clear();
  return m;
}
const total = () => { let s = 0; for (let i = 0; i < SLOTS; i++) s += flashCol[i * 4] + flashCol[i * 4 + 1] + flashCol[i * 4 + 2]; return s; };

test('a fire left burning lights the ground steadily: no sudden jumps in its light, frame to frame', () => {
  const m = game();
  const s = terrain.launchSites[0].position;
  m.burnAt(s.x + 30, s.z + 30, 1.4, 6);
  const L = [];
  for (let i = 0; i < 60 * 4; i++) { m.update(1 / 60); L.push(total()); }
  const top = Math.max(...L);
  assert.ok(top > 0, 'the fire lights something');
  let worst = 0;
  for (let i = 1; i < L.length; i++) worst = Math.max(worst, Math.abs(L[i] - L[i - 1]) / top);
  assert.ok(worst < 0.08, `the fire's light jumps by ${(worst * 100).toFixed(0)} % of its brightest in one frame`);
  m.end(false);
});

test('with Screen flashes off, an explosion throws no flash of light on the world', () => {
  const m = game();
  m.flashSetting = 0;
  const s = terrain.launchSites[0].position;
  m.blast(s.x + 30, terrain.heightAt(s.x + 30, s.z + 30), s.z + 30, 7);
  m.update(1 / 60);
  // (the fires it leaves glow, steadily; the bang itself must not light anything)
  let bang = 0;
  for (let i = 0; i < SLOTS; i++) if (flashCol[i * 4 + 3] && m.lights.left[i] !== Infinity) bang++;
  assert.equal(bang, 0, 'a short flash of light was added');
  m.end(false);
});

test('explosions and fireworks light the world no more than three times a second', () => {
  const m = game();
  let adds = 0;
  const add = m.lights.add.bind(m.lights);
  m.lights.add = (...a) => { adds++; return add(...a); };
  const s = terrain.launchSites[0].position;
  for (let i = 0; i < 20; i++) {                                   // 20 bangs in 2 seconds
    m.blast(s.x + 30 + i, terrain.heightAt(s.x + 30, s.z + 30), s.z + 30, 7);
    for (let k = 0; k < 6; k++) m.update(1 / 60);
  }
  assert.ok(adds <= 7, `${adds} flashes of light in 2 s`);
  m.end(false);
});

test('a flash or a held light given a bad number leaves the shader\'s values as they were', () => {
  const fl = new FlashLights();
  fl.clear();
  const before = [...flashPos], beforeC = [...flashCol], n = flashMeta.x;
  fl.add(NaN, 1, 2, 1, 1, 1, 50, 10, 0.5);
  fl.add(0, 1, 2, 1, NaN, 1, 50, 10, 0.5);
  fl.add(0, 1, 2, 1, 1, 1, Infinity, 10, 0.5);
  fl.hold(0, 0, Infinity, 0, 1, 1, 1, 10, 10);
  fl.update(0.1);
  assert.ok(flashPos.every(Number.isFinite) && flashCol.every(Number.isFinite), 'every value finite');
  assert.deepEqual([...flashPos], before); assert.deepEqual([...flashCol], beforeC); assert.equal(flashMeta.x, n);
});
