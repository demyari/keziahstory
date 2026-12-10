// The reflection map is drawn from the sky dome's own material. (review, 2026-12-10: the painted sky is stored and
// sampled as sRGB, right for the screen, which the dome writes to unconverted; drawn into the linear reflection map the
// same numbers came out too bright, so shiny things reflected a washed-out sky.)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { SkyEnv } from '../js/render/envMap.js';

test('sky reflection: the painted sky is turned linear while the reflection map is drawn, and back after', () => {
  const mat = new THREE.ShaderMaterial({ uniforms: { picLin: { value: 0 } } });
  const env = Object.create(SkyEnv.prototype);
  env.scene = new THREE.Scene();
  env.dome = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  env.rt = null;
  let during = -1;
  env.pmrem = { fromScene: () => { during = mat.uniforms.picLin.value; return { texture: new THREE.Texture(), dispose() {} }; } };
  env.refresh();
  assert.equal(during, 1, 'linear while drawn into the map');
  assert.equal(mat.uniforms.picLin.value, 0, 'as stored again for the screen');
});
