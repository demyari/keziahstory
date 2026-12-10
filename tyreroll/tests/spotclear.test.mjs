// node --test tests/spotclear.test.mjs
// No building stands on a launch spot: the 1.28 pictures found the Chureito pagoda built on the Pagoda spot itself, so
// the aim camera looked out from inside its roofs. Every building's colliders keep clear of every spot in every place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { AREAS } from '../js/world/areas.js';

const CLEAR = 6;            // m: from the spot to the nearest side of any building's collider

for (const area of AREAS) {
  test(`${area.id}: no building on a launch spot`, () => {
    const terrain = new Terrain(undefined, { area: area.id });
    const props = new Props(terrain);
    const bad = [];
    for (const s of terrain.launchSites) {
      const p = s.position;
      for (const w of props.wrecks.list) for (const c of w.colliders) {
        const r = c.type === 'box' ? Math.hypot(c.hx, c.hz) : (c.r || 0);
        const d = Math.hypot(c.cx - p.x, c.cz - p.z) - r;
        if (d < CLEAR) bad.push(`${s.id}: ${w.name || w.kind} ${d.toFixed(1)} m`);
      }
    }
    assert.deepEqual([...new Set(bad)], []);
  });
}
