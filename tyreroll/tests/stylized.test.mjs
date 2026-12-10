// Clean-Slate M3: the stylised light (render/stylizedShader.js) and the puff animals.
// Run: node --test tests/stylized.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { installStylized, stylizedGLSL, addRim, bounceFor, BOUNCE, linearVec3, STYLE } from '../js/render/stylizedShader.js';
import { patchLog } from '../js/render/shaderPatch.js';

test('the stylised light goes into three.js r187 lights_fragment_end, once, and asserts that it did', () => {
  assert.equal(THREE.REVISION, '187');
  const chunks = { lights_fragment_end: THREE.ShaderChunk.lights_fragment_end };
  const failed = patchLog.failed.length;
  assert.equal(installStylized(chunks), true);
  assert.equal(patchLog.failed.length, failed, 'no failed patch');
  assert.match(chunks.lights_fragment_end, /tyre roll: stylised light/);
  // after the indirect diffuse is gathered, before the specular
  const at = chunks.lights_fragment_end.indexOf('tyre roll: stylised light');
  assert.ok(at > chunks.lights_fragment_end.indexOf('RE_IndirectDiffuse('), 'after the indirect diffuse');
  assert.ok(at < chunks.lights_fragment_end.indexOf('#if defined( RE_IndirectSpecular )'), 'before the specular');
  const once = chunks.lights_fragment_end;
  assert.equal(installStylized(chunks), true);
  assert.equal(chunks.lights_fragment_end, once, 'a second install changes nothing');
});

test('a chunk that has lost the text is reported, not silently left alone', () => {
  const before = patchLog.failed.length, err = console.error;
  console.error = () => {};
  try {
    assert.equal(installStylized({ lights_fragment_end: 'void main() {}' }), false);
  } finally { console.error = err; }
  assert.equal(patchLog.failed.length, before + 1);
});

test('the ramp colours are the spec\'s, in linear light, and the GLSL is balanced', () => {
  const g = stylizedGLSL();
  assert.ok(g.includes(linearVec3(0xfff3d1)), 'warm sun #FFF3D1');
  assert.ok(g.includes(linearVec3(0x6d86a3)), 'sky shadow #6D86A3');
  assert.equal((g.match(/{/g) || []).length, (g.match(/}/g) || []).length, 'braces balance');
  assert.equal((g.match(/#if/g) || []).length, (g.match(/#endif/g) || []).length, '#if/#endif balance');
  assert.equal(linearVec3(0xffffff), 'vec3( 1.0000, 1.0000, 1.0000 )');
  assert.ok(STYLE.strength > 0 && STYLE.strength < 1);
});

test('the ground bounce is the place\'s ground colour', () => {
  assert.equal(BOUNCE.pasture, 0x5e8c3e); assert.equal(BOUNCE.ironsand, 0x383c42);
  assert.equal(BOUNCE.moss, 0x7b846b); assert.equal(BOUNCE.slate, 0x7d8894);
  assert.equal(bounceFor('awhitu'), BOUNCE.pasture);
  assert.equal(bounceFor('kumano'), BOUNCE.moss);
  assert.equal(bounceFor('ghandruk'), BOUNCE.slate);
  assert.equal(bounceFor('awhitu', 'ironsandBeach'), BOUNCE.ironsand);
  assert.equal(bounceFor('nowhere'), BOUNCE.pasture);
});

test('a material opts into the rim with a define, and only once', () => {
  const m = new THREE.MeshLambertMaterial();
  const v = m.version;
  addRim(m, 0.5);
  assert.equal(m.defines.TYRE_RIM, '0.500');
  assert.ok(m.version > v, 'recompiled');
  const v2 = m.version;
  addRim(m, 0.5);
  assert.equal(m.version, v2, 'the same rim twice does not recompile');
});

test('sheep and cattle are icosahedron puffs, about 220 triangles a sheep', async () => {
  const { MESHES } = await import('../js/world/props/animals.js');
  const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  assert.equal(tris(MESHES.sheep()), 220);
  assert.ok(tris(MESHES.cowAngus()) <= 260, `angus ${tris(MESHES.cowAngus())}`);
  assert.ok(tris(MESHES.cowHereford()) <= 340, `hereford ${tris(MESHES.cowHereford())}`);
  const { materials } = await import('../js/world/props/util.js');
  assert.ok(materials().lambertRim.defines.TYRE_RIM, 'the animals carry the rim');
});
