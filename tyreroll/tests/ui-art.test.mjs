// The workshop UI art: every picture the UI points at is shipped, matches assets/manifest.json, and the 9-slice
// insets written in css/game.css are the manifest's (a wrong inset stretches the corners of every panel and button).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { UI_ART, AREA_ART, TAB_ART, GRIP_ART, MEDAL_ART, RARITY_ART, BADGE_ART, COACH_ART, OVERLAY_ART, rarityFor } from '../js/ui/art.js';
import { MEDALS } from '../js/data/spotMedals.js';
import { STANCES } from '../js/ui/touchRig.js';
import { AREAS } from '../js/world/areas.js';

const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'));
const css = readFileSync(new URL('../css/game.css', import.meta.url), 'utf8');
const rel = (href) => 'assets/' + href.split('/assets/')[1];

test('every UI picture exists and is one the manifest lists', () => {
  const listed = new Set(JSON.stringify(manifest.ui).match(/assets\/ui\/[a-z_]+\.webp/g));
  for (const set of [UI_ART, AREA_ART, TAB_ART, GRIP_ART, MEDAL_ART, RARITY_ART, BADGE_ART, COACH_ART, OVERLAY_ART]) {
    for (const [k, href] of Object.entries(set)) {
      assert.ok(existsSync(fileURLToPath(href)), `${k}: ${href} is missing`);
      assert.ok(listed.has(rel(href)), `${k}: ${rel(href)} is not in manifest.json`);
    }
  }
});

test('a picture for every medal, every stance and every place', () => {
  for (const m of MEDALS) assert.ok(MEDAL_ART[m.id], m.id);
  for (const id of Object.keys(STANCES)) assert.ok(GRIP_ART[id], id);
  for (const a of AREAS) assert.ok(AREA_ART[a.id], a.id);
});

test('every feat tier has a rarity stamp; only the rarest legendary feats are mythic', async () => {
  const { TIERS } = await import('../js/game/highlights.js');
  for (const t of TIERS) assert.ok(RARITY_ART[rarityFor(t.id, 1)], t.id);
  assert.equal(rarityFor('legendary', 0.05), 'mythic');
  assert.equal(rarityFor('legendary', 0.2), 'legendary');
  assert.equal(rarityFor('veryrare', 0.5), 'epic');
});

test('Release Phase 3: the 9-slice insets in game.css are the manifest\'s, and the Workshop board, PLAY and Back to Hill use them', () => {
  const ins = (k, fill = false) => { const n = manifest.ui.chrome[k].nine_slice_px; return `${n.top} ${n.right} ${n.bottom} ${n.left}${fill ? ' fill' : ''}`; };
  const v = (name) => { const m = new RegExp(`--${name}:\\s*([^;]+);`).exec(css); return m ? m[1].trim() : null; };
  assert.equal(v('sh-slice-panel'), ins('panel_frame'));
  assert.equal(v('sh-slice-primary'), ins('btn_primary', true));
  assert.equal(v('sh-slice-secondary'), ins('btn_secondary', true));
  assert.deepEqual([ins('panel_frame'), ins('btn_primary', true), ins('btn_secondary', true)], ['98 121 98 121', '62 81 70 81 fill', '60 122 64 122 fill']);
  const rule = (sel) => { const i = css.indexOf(`\n${sel} {`); assert.ok(i >= 0, `${sel} is styled`); return css.slice(i, css.indexOf('}', i)); };
  for (const sel of ['.sh-board', '.sh-gw-panel']) {
    const r = rule(sel);
    assert.match(r, /panel_frame\.webp/, `${sel}: the timber frame`); assert.match(r, /border-image-slice: var\(--sh-slice-panel\)/);
  }
  for (const sel of ['.sh-menu-play', '.sh-buy-btn, .sh-shed-back']) {
    const r = rule(sel);
    assert.match(r, /btn_primary\.webp/, `${sel}: the enamel plate`); assert.match(r, /border-image-slice: var\(--sh-slice-primary\)/);
  }
  // (Rule 21: nothing in the new Workshop styles animates anything but transform and opacity)
  const phase3 = css.slice(css.indexOf('Release Phase 3: the Workshop'));
  for (const m of phase3.matchAll(/transition:\s*([^;]+);/g)) for (const part of m[1].replace(/\([^)]*\)/g, '').split(',')) assert.match(part.trim(), /^(transform|opacity|none)\b/, `transition: ${m[1]}`);
  for (const m of phase3.matchAll(/@keyframes\s+([\w-]+)\s*\{([^@]*?)\}\s*\}/g)) assert.doesNotMatch(m[2].replace(/transform|opacity/g, ''), /[a-z-]+\s*:/, `@keyframes ${m[1]}`);
});

test('Release Phase 3: every control in the Workshop styles is at least 48 px, the primary ones 56 or more', () => {
  const minH = (sel) => { const i = css.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); const m = /min-height:\s*(\d+)px/.exec(css.slice(i, css.indexOf('}', i))); return m ? +m[1] : 0; };
  for (const sel of ['.sh-chip', '.sh-menu-settings', '.sh-gw-tab', '.sh-menu-card', '.sh-swatchcard', '.sh-gw-card']) assert.ok(minH(sel) >= 48, `${sel}: ${minH(sel)}`);
  for (const sel of ['.sh-menu-play', '.sh-shed-back', '.sh-buy-btn']) assert.ok(minH(sel) >= 56, `${sel}: ${minH(sel)}`);
  assert.ok(minH('.sh-menu-play') >= 64, 'PLAY is a primary button');
  // and no media query takes them under that
  for (const m of css.matchAll(/(\.sh-(?:chip|menu-card|menu-settings|gw-tab|gw-card|swatchcard|menu-play|shed-back|buy-btn))\s*\{[^}]*min-height:\s*(\d+)px/g)) assert.ok(+m[2] >= 48, `${m[1]} ${m[2]}`);
  // (the primary actions, PLAY, Buy and Back to Hill, at 64 or more in every rule, phone-on-its-side ones too: CLAUDE.md 20)
  for (const m of css.matchAll(/(\.sh-(?:menu-play|shed-back|buy-btn))\s*\{[^}]*min-height:\s*(\d+)px/g)) assert.ok(+m[2] >= 64, `${m[1]} ${m[2]}`);
});
