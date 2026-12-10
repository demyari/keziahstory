// The asset loader under Node: no DOM, so every load must resolve to a procedural stand-in, never throw or reject.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import {
  CAN_LOAD_IMAGES, TEXTURES, assetUrl, configureAssets, textureAnisotropy, applyTextureSettings,
  fallbackTexture, loadTexture, loadInto,
} from '../js/render/assets.js';

test('headless: images cannot load, manifest is a frozen map', () => {
  assert.equal(CAN_LOAD_IMAGES, false);
  assert.ok(Object.isFrozen(TEXTURES));
  assert.match(assetUrl('textures/x.webp'), /\/tyreroll\/assets\/textures\/x\.webp$/);
});

test('albedo load falls back to a flat sRGB colour', async () => {
  const tex = await loadTexture({ kind: 'albedo', url: 'textures/missing.webp', fallback: 0x336699 });
  assert.ok(tex.isDataTexture && tex.userData.fallback);
  assert.equal(tex.colorSpace, THREE.SRGBColorSpace);
  assert.deepEqual([...tex.image.data], [0x33, 0x66, 0x99, 255]);
});

test('normal load falls back to a flat +Z normal with no colour space', async () => {
  const tex = await loadTexture({ kind: 'normal', url: 'textures/missing_n.png' });
  assert.equal(tex.colorSpace, THREE.NoColorSpace);
  assert.deepEqual([...tex.image.data], [128, 128, 255, 255]);
  assert.equal(tex, fallbackTexture('normal'), 'stand-ins are shared');
});

test('unknown id or kind throws (a typo is a bug, not a missing file)', () => {
  assert.throws(() => loadTexture('no-such-id'));
  assert.throws(() => fallbackTexture('rough'));
});

test('loadInto fills the slot at once and keeps it filled', async () => {
  const m = new THREE.MeshStandardMaterial();
  const p = loadInto(m, 'normalMap', { kind: 'normal', url: 'textures/a_n.webp' });
  assert.ok(m.normalMap, 'slot filled before the load finishes');
  const tex = await p;
  assert.equal(m.normalMap, tex);
});

test('texture settings: colour spaces, repeat, mipmaps, anisotropy capped to the renderer', () => {
  configureAssets({ capabilities: { getMaxAnisotropy: () => 8 } });
  assert.equal(textureAnisotropy(), 8);
  const a = applyTextureSettings(new THREE.Texture(), 'albedo', [4, 2]);
  assert.equal(a.colorSpace, THREE.SRGBColorSpace);
  assert.equal(a.wrapS, THREE.RepeatWrapping); assert.equal(a.wrapT, THREE.RepeatWrapping);
  assert.deepEqual([a.repeat.x, a.repeat.y], [4, 2]);
  assert.equal(a.generateMipmaps, true);
  assert.equal(a.minFilter, THREE.LinearMipmapLinearFilter);
  assert.equal(a.anisotropy, 8);
  const n = applyTextureSettings(new THREE.Texture(), 'normal');
  assert.equal(n.colorSpace, THREE.NoColorSpace);
  configureAssets(null);
  assert.equal(textureAnisotropy(), 1);
});

// Review fixes. setImageLoader stands in for the browser's image decode so Node can drive the real load path.
import { setImageLoader } from '../js/render/assets.js';

const later = (ms, v, fail) => new Promise((res, rej) => setTimeout(() => (fail ? rej(v) : res(v)), ms));

test('fix: a slow earlier loadInto does not overwrite a later one in the same slot', async () => {
  const A = new THREE.Texture(), B = new THREE.Texture();
  setImageLoader((url) => (url.endsWith('slowA.webp') ? later(30, A) : later(1, B)));
  try {
    const m = new THREE.MeshStandardMaterial();
    const pa = loadInto(m, 'map', { kind: 'albedo', url: 'textures/slowA.webp' });
    const pb = loadInto(m, 'map', { kind: 'albedo', url: 'textures/fastB.webp' });
    await Promise.all([pa, pb]);
    assert.equal(m.map, B);
  } finally { setImageLoader(null); }
});

test('fix: configureAssets after a load raises anisotropy on textures already loaded', async () => {
  configureAssets(null);
  const T = new THREE.Texture();
  setImageLoader(() => Promise.resolve(T));
  try {
    const tex = await loadTexture({ kind: 'albedo', url: 'textures/early.webp' });
    assert.equal(tex.anisotropy, 1);
    configureAssets({ capabilities: { getMaxAnisotropy: () => 16 } });
    assert.equal(tex.anisotropy, 16);
  } finally { setImageLoader(null); configureAssets(null); }
});

test('fix: a null or non-number fallback colour gives grey, not black', () => {
  assert.deepEqual([...fallbackTexture('albedo', null).image.data], [128, 128, 128, 255]);
  assert.deepEqual([...fallbackTexture('albedo', 'red').image.data], [128, 128, 128, 255]);
});

test('fix: a failure while finishing a loaded texture still resolves to the stand-in', async () => {
  setImageLoader(() => Promise.resolve(null)); // applyTextureSettings throws on null
  try {
    const tex = await loadTexture({ kind: 'normal', url: 'textures/bad_n.webp' });
    assert.equal(tex.userData.fallback, true);
  } finally { setImageLoader(null); }
});

test('fix: a loader that rejects or throws resolves to the stand-in', async () => {
  setImageLoader(() => { throw new Error('boom'); });
  try {
    assert.equal((await loadTexture({ kind: 'albedo', url: 'textures/t1.webp' })).userData.fallback, true);
    setImageLoader(() => Promise.reject(new Error('404')));
    assert.equal((await loadTexture({ kind: 'albedo', url: 'textures/t2.webp' })).userData.fallback, true);
  } finally { setImageLoader(null); }
});
