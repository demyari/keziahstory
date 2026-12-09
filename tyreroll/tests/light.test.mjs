// The light story's maths (js/render/light.js): the sky light probe and the colour grade.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { skyProbe, irradianceAt, grade, gradeGLSL, installGrade, GRADE } from '../js/render/light.js';

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const lin = (hex) => new THREE.Color(hex).toArray();   // THREE.Color keeps linear RGB

test('a surface facing up gets the old hemisphere light\'s sky brightness; facing down, its ground colour', () => {
  for (const o of [{ hemiSky: 0xd4e9ff, hemiGround: 0x66703f, hemiI: 1.0 }, { hemiSky: 0xc9ddf5, hemiGround: 0x5e6a3a, hemiI: 0.8, sunDir: [-0.78, 0.52, 0.34] }, { hemiSky: 0xd8e4f0, hemiGround: 0x6a5a3a, hemiI: 1.0, top: 0x4a86c0, horizon: 0xdbe4e2 },
    { hemiSky: 0x25304a, hemiGround: 0x07090c, hemiI: 0.3, top: 0x03050c, horizon: 0x0b1220 }]) {
    const sh = skyProbe(o);
    const I = o.hemiI ?? 1;
    const up = irradianceAt(sh, 0, 1, 0), down = irradianceAt(sh, 0, -1, 0);
    const wantUp = lum(lin(o.hemiSky ?? 0xd4e9ff)) * I;
    assert.ok(Math.abs(lum(up) - wantUp) / wantUp < 0.08, `up ${lum(up)} vs ${wantUp}`);
    const g = lin(o.hemiGround ?? 0x66703f).map((v) => v * I);
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(down[k] - g[k]) < 0.04 * I + 0.01, `down[${k}] ${down[k]} vs ${g[k]}`);
    assert.ok(lum(up) > lum(down), 'the sky is brighter than the ground');
  }
});

test('the light varies with direction: a side facing the sun is lighter than one facing away, and it is blue from above', () => {
  const sun = [-0.7, 0.45, -0.5];
  const sh = skyProbe({ sunDir: sun });
  const l = Math.hypot(...sun), sx = sun[0] / l, sz = sun[2] / l, hx = Math.hypot(sx, sz);
  const toward = irradianceAt(sh, sx / hx, 0, sz / hx), away = irradianceAt(sh, -sx / hx, 0, -sz / hx);
  assert.ok(lum(toward) > lum(away) * 1.03, `toward ${lum(toward)} away ${lum(away)}`);
  const up = irradianceAt(sh, 0, 1, 0);
  assert.ok(up[2] > up[0], 'sky light from above is bluer than it is red');
  const side = irradianceAt(sh, 1, 0, 0);
  assert.ok(lum(side) < lum(up) && lum(side) > lum(irradianceAt(sh, 0, -1, 0)), 'a wall is between the sky and the ground');
});

test('the projection matches three.js: a probe built from our coefficients gives the same irradiance in its shader maths', () => {
  const sh = skyProbe({});
  const s3 = new THREE.SphericalHarmonics3().fromArray(sh);
  const n = new THREE.Vector3(0.3, 0.8, -0.52).normalize();
  const t = s3.getIrradianceAt(n, new THREE.Vector3());     // three.js: (π-convolved) irradiance
  const ours = irradianceAt(sh, n.x, n.y, n.z);
  assert.ok(Math.abs(t.x - ours[0]) < 1e-3 && Math.abs(t.y - ours[1]) < 1e-3 && Math.abs(t.z - ours[2]) < 1e-3, `${t.toArray()} vs ${ours}`);
});

test('the grade tames neon green, keeps greys grey, cools shadows and warms highlights', () => {
  const sat = (c) => (Math.max(...c) - Math.min(...c)) / (Math.max(...c) || 1);
  const neon = [0.12, 0.5, 0.05];
  const g = grade(...neon);
  assert.ok(sat(g) < sat(neon) * 0.95, `green saturation ${sat(neon)} -> ${sat(g)}`);
  assert.ok(g[0] / g[1] > neon[0] / neon[1], 'green moves toward olive (more red relative to green)');
  for (const v of [0.02, 0.2, 0.6, 0.9]) {
    const o = grade(v, v, v);
    assert.ok(Math.abs(o[0] - v) / v < 0.09 && Math.abs(o[2] - v) / v < 0.09, `grey ${v} -> ${o}`);
  }
  const dark = grade(0.03, 0.03, 0.03), light = grade(0.8, 0.8, 0.8);
  assert.ok(dark[2] > dark[0], 'shadows lean blue');
  assert.ok(light[0] > light[2], 'highlights lean warm');
  for (const c of [[0, 0, 0], [1, 1, 1], [1, 0, 0], [0, 1, 0], [0, 0, 1]]) for (const x of grade(...c)) assert.ok(x >= 0 && x < 1.2);
});

test('the grade goes into three.js\'s tone-mapping chunks once, and the GLSL carries the same numbers as the JS', () => {
  const chunks = { tonemapping_fragment: THREE.ShaderChunk.tonemapping_fragment, tonemapping_pars_fragment: THREE.ShaderChunk.tonemapping_pars_fragment };
  assert.equal(installGrade(chunks), true);
  assert.match(chunks.tonemapping_fragment, /toneMapping\( gl_FragColor\.rgb \);\s*gl_FragColor\.rgb = tyreGrade\( gl_FragColor\.rgb \);/);
  assert.match(chunks.tonemapping_pars_fragment, /vec3 tyreGrade\( vec3 c \)/);
  const before = chunks.tonemapping_fragment;
  assert.equal(installGrade(chunks), true);
  assert.equal(chunks.tonemapping_fragment, before, 'a second install changes nothing');
  const { fn } = gradeGLSL();
  for (const n of [GRADE.greenToRed, GRADE.greenLoss, GRADE.sat, ...GRADE.shadow, ...GRADE.high]) assert.ok(fn.includes(String(n)), `GLSL has ${n}`);
  // and a chunk without the expected text is refused, loudly, not half-patched
  const broken = { tonemapping_fragment: 'nothing here', tonemapping_pars_fragment: 'vec3 LinearToneMapping(' };
  const err = console.error; console.error = () => {};
  try { assert.equal(installGrade(broken), false); } finally { console.error = err; }
  assert.equal(broken.tonemapping_fragment, 'nothing here');
});
