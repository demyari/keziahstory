// The build number the game shows is the one the Android app says it is (moved here from the old diagnostics panel's
// test when that panel went, Clean-Slate M1).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VERSION, BUILD } from '../js/version.js';

test('js/version.js and the Android build agree on the version and the build number', () => {
  const gradle = fs.readFileSync(new URL('../../tyreroll-android/build.gradle.kts', import.meta.url), 'utf8');
  assert.equal(/versionName = "([^"]+)"/.exec(gradle)[1], VERSION);
  assert.equal(+/versionCode = (\d+)/.exec(gradle)[1], BUILD);
});
