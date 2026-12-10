// The workshop UI art: every picture the UI points at is shipped, matches assets/manifest.json, and the 9-slice
// insets written in css/game.css are the manifest's (a wrong inset stretches the corners of every panel and button).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { UI_ART, AREA_ART, TAB_ART, GRIP_ART, MEDAL_ART, RARITY_ART, BADGE_ART, COACH_ART, OVERLAY_ART, rarityFor } from '../js/ui/art.js';
import { MEDALS } from '../js/data/spotMedals.js';
import { PRESETS } from '../js/ui/flick.js';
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

test('a picture for every medal, every grip and every place', () => {
  for (const m of MEDALS) assert.ok(MEDAL_ART[m.id], m.id);
  for (const p of PRESETS) assert.ok(GRIP_ART[p.id], p.id);
  for (const a of AREAS) assert.ok(AREA_ART[a.id], a.id);
});

test('the 9-slice insets in game.css are the manifest\'s', () => {
  for (const [name, cls] of [['panel_frame', '--tr-slice-panel'], ['btn_primary', '--tr-slice-primary'], ['btn_secondary', '--tr-slice-secondary']]) {
    const n = manifest.ui.chrome[name].nine_slice_px;
    const m = css.match(new RegExp(`${cls}:\\s*([\\d ]+)\\s*(?:fill)?;`));
    assert.ok(m, `${cls} is set in game.css`);
    assert.deepEqual(m[1].trim().split(/\s+/).map(Number), [n.top, n.right, n.bottom, n.left], name);
    assert.match(css, new RegExp(`url\\("\\.\\./assets/ui/${name}\\.webp"\\)`), `${name} is used`);
  }
});

test('every feat tier has a rarity stamp; only the rarest legendary feats are mythic', async () => {
  const { TIERS } = await import('../js/game/highlights.js');
  for (const t of TIERS) assert.ok(RARITY_ART[rarityFor(t.id, 1)], t.id);
  assert.equal(rarityFor('legendary', 0.05), 'mythic');
  assert.equal(rarityFor('legendary', 0.2), 'legendary');
  assert.equal(rarityFor('veryrare', 0.5), 'epic');
});
