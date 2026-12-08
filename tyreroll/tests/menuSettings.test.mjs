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

test('the result card has a Settings button too: two-player "Again!" goes straight to aiming, past both menus', () => {
  // (review of 1f20ddf: pause is off in two-player, so between Again rounds neither phone could reach Settings.
  // Seen on screen with a headless two-tab check: the card's cog opens Settings and a ramp chosen there is the next
  // round's ramp on both phones.)
  const hud = readFileSync(new URL('../js/ui/hud.js', import.meta.url), 'utf8');
  assert.match(hud, /this\.resTools = el\('div\.tr-res-tools', \{\}, [^\n]*this\.resSettings\)/, 'in the card\'s row of tools');
  assert.match(hud, /this\.resSettings = el\('button[^\n]*'aria-label': 'Settings'[^\n]*this\.onSettings\(\)/, 'a named button that opens Settings');
  assert.match(hud, /this\.resSettings\.hidden = typeof this\.onSettings !== 'function';/, 'there whenever the game gives it somewhere to go');
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(main, /hud\.onSettings = \(\) => \{ overlays\.open\(settingsPanel\); sfx\.ui\('pop'\); \};/, 'and main.js gives it Settings');
});

test('Settings opened from the result card does not stay up over the next round (two-player: the other phone starts it)', () => {
  // (second review of the result card's cog: with Settings left open over the aim screen, the throw presets and the
  // aim layer at the screen's edges still took taps beside the panel)
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  const prep = main.match(/\nfunction prepareRound\(sel, keep = false\) \{\n([\s\S]*?)\n\}\n/);
  assert.ok(prep, 'prepareRound is there');
  assert.match(prep[1], /hud\.hideResult\(\);\s*\n\s*overlays\.clear\(\);/, 'every new round closes what was open over the card');
  const tidy = main.match(/\nfunction mpTidy\(message\) \{\n([\s\S]*?)\n\}\n/);
  assert.ok(tidy, 'mpTidy is there');
  assert.match(tidy[1], /overlays\.clear\(\);/, 'and so does leaving a two-player game');
});
