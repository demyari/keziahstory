// Clean-Slate M3: optional glTF models (render/models.js) and the vendored loader.
// Run: node --test tests/models.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { cleanModelManifest, modelManifest } from '../js/render/models.js';

const here = (p) => new URL('../' + p, import.meta.url);

test('a model manifest is range-checked: bad entries are dropped, numbers clamped to their defaults', () => {
  assert.deepEqual(cleanModelManifest(null), { version: 1, models: [] });
  assert.deepEqual(cleanModelManifest({ version: 2, models: [{ id: 'a', file: 'a.glb' }] }).models, []);
  const m = cleanModelManifest({ version: 1, models: [
    { id: 'ute', file: 'ute.glb', replaces: 'ute', scale: 2, yaw: 1 },
    { id: 'up', file: '../../secret.glb' },
    { id: 'http', file: 'https://example.com/x.glb' },
    { id: 'png', file: 'x.png' },
    { id: 'big', file: 'big.glb', scale: 1e9, yaw: 'x' },
  ] });
  assert.deepEqual(m.models.map((e) => e.id), ['ute', 'big']);
  assert.equal(m.models[0].scale, 2);
  assert.equal(m.models[1].scale, 1, 'an absurd scale falls back to 1');
  assert.equal(m.models[1].yaw, 0);
  assert.equal(m.models[1].replaces, null);
});

test('the shipped manifest is valid and empty (every prop is built in code until a model is added)', async () => {
  const raw = JSON.parse(readFileSync(here('assets/models/manifest.json'), 'utf8'));
  assert.equal(raw.version, 1);
  assert.deepEqual(cleanModelManifest(raw).models, []);
  assert.deepEqual((await modelManifest()).models, [], 'under Node there is no fetch of it');
});

test('the add-ons are vendored from the same three.js and reached through a local import map', () => {
  const html = readFileSync(here('index.html'), 'utf8');
  const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  assert.equal(map.imports.three, './vendor/three.module.min.js');
  assert.equal(map.imports['three/addons/'], './vendor/addons/');
  assert.ok(html.indexOf('importmap') < html.indexOf('type="module"'), 'the map comes before any module');
  for (const dir of ['loaders', 'utils']) {
    for (const f of readdirSync(here('vendor/addons/' + dir))) {
      const src = readFileSync(here(`vendor/addons/${dir}/${f}`), 'utf8');
      for (const [, spec] of src.matchAll(/^(?:import|\})[^\n*]*from\s+'([^']+)'/gm)) {
        assert.ok(spec === 'three' || spec.startsWith('../') || spec.startsWith('./'), `${f} imports ${spec}: nothing from the network`);
      }
      assert.doesNotMatch(src, /\bimport\(\s*['"]https?:/, `${f}: no network import`);
    }
  }
  const core = readFileSync(here('vendor/three.module.min.js'), 'utf8').slice(0, 400);
  assert.match(core, /three\.js r187/);
  assert.match(readFileSync(here('vendor/addons/README.md'), 'utf8'), /r187/);
});
