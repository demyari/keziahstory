// node --test tests/trail.test.mjs
// The Yoshida trail is a climbers' path up the ash (to the props it is a gravel 'road'), but no farmer drives it: the
// review of 1.28 found a farm quad on it, going through the climbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { featurePoints } from '../js/world/props/util.js';

test('no traffic drives the climbers\' trail', () => {
  const terrain = new Terrain(undefined, { area: 'kumano' });
  const props = new Props(terrain);
  const trail = (terrain.features || []).find((f) => f.name === 'Yoshida trail');
  assert.ok(trail, 'the trail is there');
  const pts = featurePoints(trail);
  const near = (x, z) => pts.some((p) => Math.hypot(p.x - x, p.z - z) < 12);
  for (const v of props.traffic.list) assert.ok(!v.route.pts || !v.route.pts.some((p) => near(p.x, p.z)) || v.kind === 'train', `a ${v.kind} drives the trail`);
  for (let t = 0; t < 120; t += 0.5) {
    props.update(0.5);
    for (const v of props.traffic.list) if (!v.away) assert.ok(!near(v.x, v.z), `a ${v.kind} on the trail at (${v.x.toFixed(0)}, ${v.z.toFixed(0)})`);
  }
});
