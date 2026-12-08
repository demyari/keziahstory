// 1.25: the aim mode and the launch ramp's steepness moved off the aim screen into Settings. Settings must then be
// reachable before every throw: from the spot picker (one player, or the host of two) and from the garage (the
// other phone of two goes straight there). The final review found it only on the title screen.
// (Seen on screen with a headless check: 48 px wide in both headers at 915x412, 412x915 and 1280x720, and it opens Settings.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../js/ui/menu.js', import.meta.url), 'utf8');

test('the spot picker and the garage both have a Settings button in their header', () => {
  assert.match(src, /el\('header\.tr-panel-head\.tr-garage-head', \{\}, [^\n]*this\._settingsBtn\(\)\),/, 'the garage');
  assert.match(src, /el\('header\.tr-panel-head', \{\}, this\._backBtn\(\(\) => this\._sitesBack\(\)\)[\s\S]{0,200}?this\._settingsBtn\(\)\),/, 'the spot picker');
  const fn = src.match(/\n  _settingsBtn\(\) \{\n([\s\S]*?)\n  \}\n/);
  assert.ok(fn, '_settingsBtn is there');
  assert.match(fn[1], /'aria-label': 'Settings'/, 'named for a screen reader (the face is only a cog)');
  assert.match(fn[1], /tr-btn-sm/, 'a 48 px button');
  assert.match(fn[1], /this\.onSettings\(\)/);
});
