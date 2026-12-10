// The skid picture along a tyre track (js/render/tracks.js aSkid): its distance along the line only ever grows within
// one unbroken line. (review, 2026-12-10: after 100 km in one session the distance wrapped to 0 in the middle of a
// line, and that one segment ran from 100 km back to 0, squeezing the whole picture into it.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Tracks } from '../js/render/tracks.js';

const terrain = new Terrain();
const site = terrain.getSite('trig');

test('skid marks: the distance along a line never runs backwards inside a segment, even where it wraps', () => {
  const tracks = new Tracks(terrain);
  tracks._skidAlong = 1e5 - 3;
  const x0 = site.position.x, z0 = site.position.z;
  for (let i = 0; i < 40; i++) tracks.addPoint(x0 + i * 0.4, z0 + (i % 2) * 0.3, 0.2, 'pasture', 0.6, i * 0.02);      // (a zigzag: no straight stretches)
  tracks.breakLine();
  let segs = 0;
  for (let slot = 0; slot < 1024; slot++) {
    const a = tracks._skid[slot * 8 * 3 + 1], b = tracks._skid[(slot * 8 + 4) * 3 + 1];
    if (a === 0 && b === 0) continue;
    segs++;
    assert.ok(b >= a - 1e-3 && b - a < 5, `segment ${slot}: ${a} -> ${b}`);
  }
  assert.ok(segs > 5, `${segs} segments`);
});
