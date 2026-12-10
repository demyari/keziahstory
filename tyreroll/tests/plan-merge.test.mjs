// The planning tools put their own place's spots into the data file as it is when they write (tools/lib/merge.mjs):
// another run's work done meanwhile is kept, and spots no place has any more are dropped (review 12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mergeFresh } from '../tools/lib/merge.mjs';

test('a planning run keeps what another run wrote meanwhile, and drops spots that are gone', async () => {
  const f = join(mkdtempSync(join(tmpdir(), 'merge-')), 'data.js');
  writeFileSync(f, 'export const D = {"trig":[1],"kmHighway":[2],"oldSpot":[9]};\n');
  const url = pathToFileURL(f).href;
  // (meanwhile another run, for another place, wrote its spots)
  writeFileSync(f, 'export const D = {"trig":[1],"kmHighway":[2],"npAirstrip":[3],"oldSpot":[9]};\n');
  const out = await mergeFresh(url, 'D', { msSaddle: [4], kmHighway: [5] });
  assert.deepEqual(out, { trig: [1], kmHighway: [5], npAirstrip: [3], msSaddle: [4] });
});
