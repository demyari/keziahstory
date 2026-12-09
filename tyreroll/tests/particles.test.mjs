import test from 'node:test';
import assert from 'node:assert/strict';
import { ParticleSim, FX } from '../js/render/particles.js';
import { FlashLights, installFlashLights, flashCol, flashMeta, SLOTS } from '../js/render/flashLights.js';

test('particles: only live ones are drawn, packed at the front, and the pool wraps', () => {
  const s = new ParticleSim(10, 1);
  s.emit(6, 0, 0, 0, 0, 1, 0, 0, 1, 1, 1, 1, 0, 0);
  assert.equal(s.step(0.01), 6);
  s.emit(8, 5, 5, 5, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0);       // (wraps: 14 into 10 slots)
  assert.equal(s.step(0.01), 10);
  assert.equal(s.live, 10);
  s.step(5);                                           // everything has died
  assert.equal(s.count, 0);
  assert.equal(s.live, 0);
});

test('particles: fire runs from white-hot through its colour to dark smoke, and glows less as it ages', () => {
  const s = new ParticleSim(1, 1);
  s.rand = () => 0.5;                                  // (life = 1.2 x 0.9 = 1.08 s; shade 0.975)
  s.emit(1, 0, 0, 0, 0, 0, 0, 0, 1, 0.4, 0, 1.2, 0, 0, FX.fire);
  s.step(0.01);
  const early = [...s.iCol.slice(0, 3)], earlyGlow = s.iVel[3];
  assert.ok(early[1] > 0.7 && early[2] > 0.4, `starts white-hot ${early}`);
  assert.ok(earlyGlow > 0.95, 'it glows');
  s.step(0.95);
  const late = [...s.iCol.slice(0, 3)];
  assert.ok(late[0] < 0.2 && late[1] < 0.1, `ends dark ${late}`);
  assert.ok(s.iVel[3] < 0.05, 'a covering puff of smoke by then');
});

test('particles: size grows and coverage fades out by the end of life', () => {
  const s = new ParticleSim(1, 1);
  s.rand = () => 0.5;
  s.emit(1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, FX.smoke);
  s.step(0.05);
  const s0 = s.iData[1];
  s.step(0.8);                                         // (life 1 x 0.9 = 0.9 s: nearly gone)
  assert.equal(s.count, 1);
  assert.ok(s.iData[1] > s0 * 2, 'smoke spreads');
  assert.ok(s.iCol[3] < 0.1, 'and thins away');
});

test('particles: stepping allocates nothing (the arrays are the same objects, the count is a number)', () => {
  const s = new ParticleSim(50, 1);
  const before = [s.iPos, s.iVel, s.iData, s.iCol, s.pos];
  for (let k = 0; k < 100; k++) { s.emit(3, 0, 0, 0, 1, 2, 3, 1, 1, 1, 1, 0.5, 1, 1, FX.spark); s.step(1 / 60); }
  assert.deepEqual([s.iPos, s.iVel, s.iData, s.iCol, s.pos], before);
  for (let i = 0; i < s.count * 4; i++) assert.ok(Number.isFinite(s.iData[i]) && Number.isFinite(s.iCol[i]));
});

test('flash lights: four slots, the faintest is replaced, and each fades out', () => {
  const L = new FlashLights();
  for (let i = 0; i < SLOTS; i++) L.add(i, 0, 0, 1, 1, 1, 100 * (i + 1), 20, 1);
  assert.equal(flashMeta.x, SLOTS);
  const s = L.add(9, 9, 9, 1, 0, 0, 1000, 20, 1);
  assert.equal(s, 0, 'took the faintest slot');
  L.update(0.5);
  assert.ok(Math.abs(flashCol[0] - 1000 * 0.25) < 1e-3, 'a quarter left half way (it dies away as the square)');
  L.update(0.6);
  assert.equal(flashMeta.x, 0, 'all out');
  assert.equal(L.active, 0);
});

test('flash lights: the light chunk is changed, and only once', () => {
  const chunks = {
    lights_pars_begin: 'uniform bool receiveShadow;\nuniform vec3 ambientLightColor;',
    lights_fragment_begin: 'IncidentLight directLight;\n#if defined( RE_IndirectDiffuse )\n\tvec3 iblIrradiance = vec3( 0.0 );',
  };
  const lib = { lambert: { uniforms: {} }, basic: { uniforms: {} } };
  assert.equal(installFlashLights(chunks, lib), true);
  assert.match(chunks.lights_pars_begin, /uTyFlashP\[ 4 \]/);
  assert.match(chunks.lights_fragment_begin, /RE_Direct\( directLight/);
  assert.ok(lib.lambert.uniforms.uTyFlashC.value === flashCol, 'shared, not copied');
  assert.equal(lib.basic.uniforms.uTyFlashC, undefined, 'unlit materials are left alone');
  const once = chunks.lights_fragment_begin;
  assert.equal(installFlashLights(chunks, lib), true);
  assert.equal(chunks.lights_fragment_begin, once);
  // a three.js without the text: nothing changed, and it says so
  const old = { lights_pars_begin: 'x', lights_fragment_begin: 'y' };
  const err = console.error; console.error = () => {};
  try { assert.equal(installFlashLights(old, null), false); } finally { console.error = err; }
  assert.equal(old.lights_fragment_begin, 'y');
});
