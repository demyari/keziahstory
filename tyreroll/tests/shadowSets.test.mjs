// node --test tests/shadowSets.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAKE_CAST, LIVE_CAST } from '../js/render/shadowSets.js';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';

test('everything with a baked shadow throws a live one too (the live shadow stands in for the baked near the tyre)', () => {
  const missing = [...BAKE_CAST].filter((n) => !LIVE_CAST.has(n));
  assert.deepEqual(missing, []);
});

test('every name in the shadow sets is a group the props really have', () => {
  const names = new Set(new Props(new Terrain()).mesh.children.map((g) => g.name));
  assert.deepEqual([...BAKE_CAST, ...LIVE_CAST].filter((n) => !names.has(n)), []);
});
