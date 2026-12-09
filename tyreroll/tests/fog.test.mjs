// Height fog (js/render/fog.js): the sum, the hill's reference height, and the change to three.js's fog chunks.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { fogAmount, fogForTerrain, installHeightFog, heightFog, fogSun, fogSunColour } from '../js/render/fog.js';

const O = { near: 350, far: 2600, ref: 100, fall: 1 / 120, least: 0.5 };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

test('a level look at the reference height fogs about as the old fog did, and never nearer', () => {
  for (const T of [200, 350, 600, 1000, 1500, 2000]) {
    const f = fogAmount(T, 0, O.ref, O), old = smooth(O.near, O.far, T);
    assert.ok(Math.abs(f - old) < 0.12, `${T} m: ${f.toFixed(3)} against ${old.toFixed(3)}`);
  }
  assert.equal(fogAmount(300, 0, O.ref, O), 0);              // (nothing inside the near distance)
  assert.ok(fogAmount(O.far * 1.15, 0.3, 900, O) > 0.999);   // (all gone before the painted skyline, even looking up from high)
  assert.ok(fogAmount(3350, 0.5, 2000, O) > 0.999);
});

test('the valleys hold the haze and the high ridges stand out of it', () => {
  const T = 1200;
  const level = fogAmount(T, 0, O.ref, O);
  assert.ok(fogAmount(T, 0, O.ref - 80, O) > level + 0.1);          // a look across a valley floor: hazier
  assert.ok(fogAmount(T, 0, O.ref + 120, O) < level - 0.1);         // across the tops: clearer
  assert.ok(fogAmount(T, -0.12, O.ref + 120, O) > fogAmount(T, 0, O.ref + 120, O));   // down into the valley from a top
  assert.ok(fogAmount(T, 0.15, O.ref, O) < level);                  // up at a far ridge
  // thinning has a floor: far land does not come out of the fog altogether
  assert.ok(fogAmount(2400, 0, O.ref + 400, O) > 0.3);
  // and the sum is smooth through a level ray (no seam at the horizon)
  assert.ok(Math.abs(fogAmount(T, 1e-6, O.ref, O) - fogAmount(T, -1e-6, O.ref, O)) < 1e-4);
});

test('a hill\'s reference height sits in its heights, above the water', () => {
  const h = new Float32Array(10000);
  for (let i = 0; i < h.length; i++) h[i] = (i % 100) * 2 - 20;    // -20 .. 178 m
  const o = fogForTerrain(h, 0);
  assert.ok(o.ref > 60 && o.ref < 110, String(o.ref));
  assert.ok(o.fall >= 1 / 250 && o.fall <= 1 / 50);
  const flat = fogForTerrain(new Float32Array(400).fill(5), 0);
  assert.equal(flat.ref, 5);
  assert.equal(flat.fall, 1 / 50);
});

test('the fog chunks change all at once, once, and every fogged material reads the same values', () => {
  const chunks = { ...THREE.ShaderChunk };
  const lib = {};
  for (const k of Object.keys(THREE.ShaderLib)) lib[k] = { uniforms: { ...THREE.ShaderLib[k].uniforms } };
  assert.equal(installHeightFog(chunks, lib), true);
  assert.match(chunks.fog_vertex, /vTyFogRay = mvPosition\.xyz \* mat3\( viewMatrix \);/);
  assert.match(chunks.fog_fragment, /uTyFog\.w > 0\.5/);
  assert.match(chunks.fog_pars_fragment, /uniform vec4 uTyFog;/);
  const once = chunks.fog_fragment;
  assert.equal(installHeightFog(chunks, lib), true);
  assert.equal(chunks.fog_fragment, once);
  assert.equal(lib.lambert.uniforms.uTyFog.value, heightFog);
  assert.equal(lib.sprite.uniforms.uTySun.value, fogSun);
  assert.equal(lib.standard.uniforms.uTySunCol.value, fogSunColour);
  assert.equal(lib.depth.uniforms.uTyFog, undefined);              // (no fog there)
  // three.js hands a plain object on to each material as it is: one change reaches them all
  const a = THREE.UniformsUtils.clone(lib.lambert.uniforms), b = THREE.UniformsUtils.clone(lib.basic.uniforms);
  assert.equal(a.uTyFog.value, b.uTyFog.value);

  // a three.js whose fog no longer reads as expected: nothing is changed
  const err = console.error; console.error = () => {};
  try {
    const odd = { ...THREE.ShaderChunk, fog_vertex: 'vFogDepth = length( mvPosition );' };
    const before = { ...odd };
    assert.equal(installHeightFog(odd, null), false);
    for (const k of ['fog_pars_vertex', 'fog_vertex', 'fog_pars_fragment', 'fog_fragment']) assert.equal(odd[k], before[k]);
  } finally { console.error = err; }
});
