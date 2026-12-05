// Shader patches cannot fail silently. Run: node --test tests/shaderpatch.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { patch, patching, patchLog } from '../js/render/shaderPatch.js';

const quiet = (fn) => { const real = console.error, said = []; console.error = (...a) => said.push(a.join(' ')); try { fn(); } finally { console.error = real; } return said; };

test('a patch that finds its text changes the shader and is counted', () => {
  const n = patchLog.applied;
  const out = patching('a\n#include <common>\nb\n#include <fog_fragment>\nEND', 'test')
    .after('#include <common>', 'uniform float x;').before('#include <fog_fragment>', 'y();').put('END', 'd').src;
  assert.equal(out, 'a\n#include <common>\nuniform float x;\nb\ny();\n#include <fog_fragment>\nd');
  assert.equal(patchLog.applied, n + 3);
});

test('a patch whose text is not there says so, is remembered, and leaves the shader as it was', () => {
  const before = patchLog.failed.length;
  let out;
  const said = quiet(() => { out = patch('void main() {}', '#include <gone_in_this_release>', 'x', 'grass vertex'); });
  assert.equal(out, 'void main() {}');
  assert.equal(said.length, 1);
  assert.match(said[0], /did not apply/); assert.match(said[0], /grass vertex/); assert.match(said[0], /gone_in_this_release/);
  assert.equal(patchLog.failed.length, before + 1);
  quiet(() => patch('void main() {}', '#include <gone_in_this_release>', 'x', 'grass vertex'));
  assert.equal(patchLog.failed.length, before + 1, 'the same failure is listed once');
  quiet(() => patch(undefined, 'a', 'b', 'no shader at all'));
  assert.equal(patchLog.failed.length, before + 2);
});

test('shader text with dollar signs in it is put in as written', () => {
  assert.equal(patch('A X B', 'X', '$& $1 $$', 't'), 'A $& $1 $$ B');
});

test('no shader in the game is patched with a bare .replace(): every patch goes through the checked helper', () => {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'js');
  const bad = [];
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, f.name);
      if (f.isDirectory()) { walk(p); continue; }
      if (!f.name.endsWith('.js')) continue;
      const src = fs.readFileSync(p, 'utf8');
      if (!src.includes('onBeforeCompile')) continue;
      src.split('\n').forEach((line, i) => {
        if (/(vertexShader|fragmentShader|ShaderChunk\.\w+|\bchunk)\s*\.replace\(|^\s*\.replace\(\s*['"`](#include|void main|vec4 diffuseColor)/.test(line)) bad.push(`${path.relative(root, p)}:${i + 1}`);
      });
    }
  };
  walk(root);
  assert.deepEqual(bad, []);
});

test('the vendored three.js is the release the credits say it is, and still has the shader pieces the game leans on', async () => {
  const THREE = await import('../vendor/three.module.min.js');
  const here = path.dirname(fileURLToPath(import.meta.url));
  const credits = fs.readFileSync(path.join(here, '..', 'CREDITS.md'), 'utf8');
  assert.match(credits, new RegExp(`three\\.js r${THREE.REVISION}\\b`), `CREDITS.md names r${THREE.REVISION}`);
  assert.ok(fs.readFileSync(path.join(here, '..', 'vendor', 'three.LICENSE'), 'utf8').includes('MIT'));
  // the one patch that rewrites a line inside a chunk (the others are checked when the game compiles them)
  assert.ok(THREE.ShaderChunk.lights_lambert_pars_fragment.includes('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );'));
  for (const chunk of ['common', 'begin_vertex', 'beginnormal_vertex', 'project_vertex', 'color_vertex', 'color_fragment', 'map_fragment', 'fog_fragment', 'normal_fragment_begin', 'normal_fragment_maps', 'lights_fragment_end', 'clipping_planes_fragment', 'specularmap_fragment']) {
    assert.equal(typeof THREE.ShaderChunk[chunk], 'string', `chunk ${chunk} exists`);
  }
  // and each built-in shader the game patches still includes the piece it is patched at
  const need = { lambert: { v: ['common', 'begin_vertex', 'beginnormal_vertex', 'project_vertex', 'color_vertex'], f: ['common', 'map_fragment', 'color_fragment', 'normal_fragment_begin', 'normal_fragment_maps', 'lights_fragment_end', 'clipping_planes_fragment', 'specularmap_fragment', 'lights_lambert_pars_fragment'] },
    basic: { v: ['common'], f: ['color_fragment'] }, phong: { v: ['common', 'begin_vertex'], f: ['specularmap_fragment'] } };
  for (const [lib, { v, f }] of Object.entries(need)) {
    for (const c of v) assert.ok(THREE.ShaderLib[lib].vertexShader.includes(`#include <${c}>`), `${lib} vertex shader includes <${c}>`);
    for (const c of f) assert.ok(THREE.ShaderLib[lib].fragmentShader.includes(`#include <${c}>`), `${lib} fragment shader includes <${c}>`);
  }
  assert.ok(THREE.ShaderLib.basic.fragmentShader.includes('#include <fog_fragment>'));
  assert.ok(THREE.ShaderLib.lambert.fragmentShader.includes('vec4 diffuseColor = vec4( diffuse, opacity );'), 'the line the grass replaces');
});
