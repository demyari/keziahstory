// node --test tests/graphics.test.mjs — the graphics level (game/graphics.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GFX_ROW, firstGfx, drawDue, MENU_FPS } from '../js/game/graphics.js';
import { THREE, materials, disposeTree } from '../js/world/props/util.js';

test('the first guess: small phones save battery, big ones get everything, unknown is not taken as slow', () => {
  assert.equal(firstGfx({ cores: 4, memoryGB: 2 }), 2);
  assert.equal(firstGfx({ cores: 8, memoryGB: 2 }), 2);
  assert.equal(firstGfx({ cores: 6, memoryGB: 8 }), 1);
  assert.equal(firstGfx({ cores: 8, memoryGB: 4 }), 1);
  assert.equal(firstGfx({ cores: 8, memoryGB: 8, pixels: 2400 * 1080 * 1.75 * 1.75 }), 1, 'a very sharp screen');
  assert.equal(firstGfx({ cores: 8, memoryGB: 8, pixels: 2400 * 1080 }), 0);
  assert.equal(firstGfx({}), 0);
  assert.equal(firstGfx({ cores: 8 }), 0, 'iPhone Safari tells no memory');
});

test('the settings row offers the three levels by name', () => {
  assert.deepEqual(GFX_ROW.choices.map((c) => c[1]).sort(), [0, 1, 2]);
  assert.ok(GFX_ROW.choices.every(([l]) => l.length > 3));
});

test('menus at 30 a second: every other frame of a 60 Hz screen, every frame of a 30 Hz one', () => {
  let drawn = 0, last = -1e9;
  for (let i = 0; i < 120; i++) { const now = i * 1000 / 60; if (drawDue(now, last, MENU_FPS)) { drawn++; last = now; } }
  assert.equal(drawn, 60);
  drawn = 0; last = -1e9;
  for (let i = 0; i < 60; i++) { const now = i * 1000 / 30 + (i % 2 ? 1.5 : -1.5); if (drawDue(now, last, MENU_FPS)) { drawn++; last = now; } }
  assert.equal(drawn, 60, 'a 30 Hz screen with jittery timestamps loses no frames');
  assert.equal(drawDue(5, 0, 0), true, 'no cap');
});

test('disposeTree frees per-world geometries and materials without disposing shared prop materials', () => {
  const M = materials();
  assert.equal(M.lambert.userData.shared, true, 'cached lambert material is marked shared');
  let sharedDisposed = 0, localDisposed = 0, texDisposed = 0, geoDisposed = 0;
  const origShared = M.lambert.dispose;
  M.lambert.dispose = () => { sharedDisposed++; };
  const g1 = new THREE.BoxGeometry(1, 1, 1);
  g1.dispose = () => { geoDisposed++; };
  const tex = new THREE.Texture();
  tex.dispose = () => { texDisposed++; };
  const mLocal = new THREE.MeshBasicMaterial({ map: tex });
  mLocal.dispose = () => { localDisposed++; };
  const root = new THREE.Group();
  root.add(new THREE.Mesh(g1, M.lambert));
  root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mLocal));
  try {
    disposeTree(root);
  } finally {
    M.lambert.dispose = origShared;
  }
  assert.equal(sharedDisposed, 0, 'shared material must not be disposed on area swap');
  assert.equal(localDisposed, 1, 'local material is disposed');
  assert.equal(texDisposed, 1, 'local texture is disposed');
  assert.equal(geoDisposed, 1, 'geometry is disposed');
});

