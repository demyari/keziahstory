import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// cameraRig.js imports three.js; read the pure function's source and run it on its own
const src = readFileSync(new URL('../js/render/cameraRig.js', import.meta.url), 'utf8');
const m = src.match(/export function binocularView[\s\S]*?\n}/);
const binocularView = new Function(`${m[0].replace('export ', '')}; return binocularView;`)();

test('binocular view: only the hilltop camera, zoomed well in', () => {
  assert.equal(binocularView(false, 'hilltop', 50, 50), false);
  assert.equal(binocularView(false, 'hilltop', 20, 50), true);
  assert.equal(binocularView(false, 'chase', 10, 50), false);
  assert.equal(binocularView(false, '', 10, 50), false);
  assert.equal(binocularView(false, 'hilltop', NaN, 50), false);
});
test('binocular view: a gap between on and off so it does not flicker', () => {
  assert.equal(binocularView(false, 'hilltop', 30, 50), false); // 60%: not yet on
  assert.equal(binocularView(true, 'hilltop', 30, 50), true);   // 60%: stays on
  assert.equal(binocularView(true, 'hilltop', 36, 50), false);  // 72%: off
});
