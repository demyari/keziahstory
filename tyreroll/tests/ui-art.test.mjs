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

test('Phase 8: the timber is gone: no active style uses the panel frame, the enamel plates, the slider track or knob, or a 9-slice inset', () => {
  const live = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(live, /panel_frame|btn_primary|btn_secondary|slider_track|slider_knob/, 'a timber picture in the CSS');
  assert.doesNotMatch(live, /--sh-slice-|border-image/, 'a 9-slice border image in the CSS');
  assert.doesNotMatch(live, /\.sh-gw-|\.sh-specsheet|\.sh-slider/, 'the old workshop panel, spec sheet or slider');
  // (the manifest still lists the pictures, for the art they came from)
  assert.ok(manifest.ui.chrome.panel_frame, 'the manifest keeps its record');
});

// ---- Phase 7: the Floating Glass Dock (Home, the pad, the run end, Worlds & Spots) ----
const phase7 = css.slice(css.indexOf('Phase 7: the Floating Glass Dock'));
const rule7 = (sel) => { const i = phase7.indexOf(`\n${sel} {`); assert.ok(i >= 0, `${sel} is styled in the Phase 7 section`); return phase7.slice(i, phase7.indexOf('}', i)); };

test('Phase 7: one dark frosted glass for every floating thing; the main actions are the amber-to-orange pill; no timber, no enamel', () => {
  assert.ok(css.indexOf('Phase 7: the Floating Glass Dock') > 0);
  const glass = /\n(\.sh-glass, [^{]+)\{([^}]*)\}/.exec(phase7);
  assert.ok(glass, 'the shared glass rule');
  for (const sel of ['.sh-glass', '.sh-pill', '.sh-round', '.sh-stance', '.sh-toast', '.sh-banner', '.sh-card']) assert.ok(glass[1].split(',').map((x) => x.trim()).includes(sel), `${sel} is glass`);
  assert.match(glass[2], /background: var\(--gl-bg\)/);
  assert.match(glass[2], /-webkit-backdrop-filter: blur\(14px\)/); assert.match(glass[2], /[^-]backdrop-filter: blur\(14px\)/);
  assert.match(glass[2], /border: 1px solid var\(--gl-line\)/); assert.match(glass[2], /box-shadow: var\(--gl-shadow\)/);
  const v = (name) => { const m = new RegExp(`--${name}:\\s*([^;]+);`).exec(phase7); return m ? m[1].trim() : null; };
  assert.equal(v('gl-bg'), 'rgba(13, 18, 28, 0.72)');
  assert.equal(v('gl-line'), 'rgba(255, 255, 255, 0.16)');
  assert.equal(v('gl-shadow'), '0 10px 28px rgba(0, 0, 0, 0.42)');
  assert.equal(v('gl-ink'), '#f8fafc');
  assert.equal(v('gl-cta'), 'linear-gradient(135deg, #fbbf24 0%, #f97316 100%)');
  assert.equal(v('gl-cta-ink'), '#0f172a');
  for (const sel of ['.sh-dock-go', '.sh-mp-go', '.sh-btn-go']) { const r = rule7(sel); assert.match(r, /background: var\(--gl-cta\)/, sel); assert.match(r, /color: var\(--gl-cta-ink\)/, sel); }
  assert.doesNotMatch(phase7, /panel_frame|btn_primary|btn_secondary|border-image/, 'no timber frames or enamel plates in the glass');
  // the old Workshop Title Board and the Maps panel are gone from the styles
  for (const gone of ['.sh-board', '.sh-menu-card', '.sh-menu-play', '.sh-mp-panel', '.sh-mp-preview']) assert.equal(css.indexOf(`\n${gone} {`), -1, `${gone} is no longer styled`);
});

test('Phase 7: every glass control is at least 48 x 48, the main ones 56 or more, in every rule', () => {
  const px = (r, k) => { const m = new RegExp(`(?:^|[\\s;{])${k}:\\s*(\\d+)px`).exec(r); return m ? +m[1] : 0; };
  assert.ok(px(rule7('.sh-mp-spot'), 'min-height') >= 48, 'a spot in the list');
  assert.match(rule7('.sh-mp-spots'), /minmax\(150px, 1fr\)/, 'and 150 px wide or more (its grid column)');
  for (const sel of ['.sh-home-lug', '.sh-home-mode', '.sh-mp-area', '.sh-mp-switch']) { const r = rule7(sel); assert.ok(px(r, 'min-height') >= 48 && px(r, 'min-width') >= 48, `${sel}: ${px(r, 'min-height')} x ${px(r, 'min-width')}`); }
  for (const sel of ['.sh-mp-back', '.sh-mp-step', '.sh-home-gear']) { const r = rule7(sel); assert.ok(px(r, 'width') >= 48, `${sel} width`); }
  for (const sel of ['.sh-mp-back', '.sh-mp-step']) assert.ok(px(rule7(sel), 'height') >= 48, `${sel} height`);
  for (const sel of ['.sh-dock-btn', '.sh-dock-go', '.sh-mp-go', '.sh-mp-sum']) assert.ok(px(rule7(sel), 'min-height') >= 56, `${sel}: ${px(rule7(sel), 'min-height')}`);
  // no media query takes them under that
  for (const m of phase7.matchAll(/(\.sh-(?:home-lug|home-mode|mp-area|mp-switch|mp-spot|mp-back|mp-step))\s*\{[^}]*(?:min-)?height:\s*(\d+)px/g)) assert.ok(+m[2] >= 48, `${m[1]} ${m[2]}`);
  for (const m of phase7.matchAll(/(\.sh-(?:dock-btn|dock-go|mp-go|mp-sum))\s*\{[^}]*min-height:\s*(\d+)px/g)) assert.ok(+m[2] >= 56, `${m[1]} ${m[2]}`);
  for (const m of phase7.matchAll(/(\.sh-(?:home-mode|home-gear|mp-step|mp-back|dock-shed))\s*\{[^}]*[^-]width:\s*(\d+)px/g)) assert.ok(+m[2] >= 48, `${m[1]} width ${m[2]}`);
});

test('Phase 7 (rule 21): the glass styles animate only transform and opacity', () => {
  let n = 0;
  for (const m of phase7.matchAll(/transition:\s*([^;]+);/g)) { n++; for (const part of m[1].replace(/\([^)]*\)/g, '').split(',')) assert.match(part.trim(), /^(transform|opacity|none)\b/, `transition: ${m[1]}`); }
  let k = 0;
  for (const m of phase7.matchAll(/@keyframes\s+([\w-]+)\s*\{([^@]*?)\}\s*\}/g)) { k++; assert.doesNotMatch(m[2].replace(/transform|opacity/g, ''), /[a-z-]+\s*:/, `@keyframes ${m[1]}`); }
  assert.ok(n >= 10 && k >= 3, `the scan saw the section (${n} transitions, ${k} keyframes)`);
});

// ---- Phase 8: the Floating Glass Shed ----
const phase8 = css.slice(css.indexOf('(Phase 8) the Tyre Shed'));
const rule8 = (sel) => { const i = phase8.indexOf(`\n${sel} {`); assert.ok(i >= 0, `${sel} is styled in the Phase 8 section`); return phase8.slice(i, phase8.indexOf('}', i)); };

test('Phase 8: the Shed is the same glass: the dock, the title and the Lug-Nut pill are .sh-glass; Done and Buy are the amber pill', async () => {
  const src = readFileSync(new URL('../js/ui/shedPanel.js', import.meta.url), 'utf8');
  for (const cls of ['sh-glass.sh-shd-title', 'sh-glass.sh-shd-lug', 'sh-glass.sh-shed-dock', 'sh-glass.sh-buybar']) assert.ok(src.includes(cls), cls);
  for (const sel of ['.sh-shd-done', '.sh-shd-buy']) { const r = rule8(sel); assert.match(r, /background: var\(--gl-cta\)/, sel); assert.match(r, /color: var\(--gl-cta-ink\)/, sel); }
  assert.match(rule8('.sh-garage'), /pointer-events: none/, 'the open middle lets the wheel be spun');
  const dom = readFileSync(new URL('../js/ui/dom.js', import.meta.url), 'utf8');
  for (const c of ['.sh-shd-back', '.sh-shd-tab', '.sh-shd-sz', '.sh-shd-done', '.sh-shd-item', '.sh-shd-stop', '.sh-shd-swatch', '.sh-shd-buy']) assert.ok(dom.includes(c), `${c} presses`);
});

test('Phase 8: every Shed control is at least 48 x 48, Done and Buy 56 or more, in every rule (phone upright too)', () => {
  const px = (r, p) => { const m = new RegExp(`(?:^|[^-])${p}:\\s*(\\d+)px`).exec(r); return m ? +m[1] : 0; };
  for (const sel of ['.sh-shd-back', '.sh-shd-size', '.sh-shd-swatch']) { const r = rule8(sel); assert.ok(px(r, 'width') >= 48 && px(r, 'height') >= 48, `${sel}: ${px(r, 'width')} x ${px(r, 'height')}`); }
  for (const sel of ['.sh-shd-lug', '.sh-shd-tab', '.sh-shd-sz', '.sh-shd-item', '.sh-shd-stop']) { const r = rule8(sel); assert.ok(px(r, 'min-height') >= 48 && px(r, 'min-width') >= 48, `${sel}: ${px(r, 'min-height')} x ${px(r, 'min-width')}`); }
  for (const sel of ['.sh-shd-done', '.sh-shd-buy']) assert.ok(px(rule8(sel), 'min-height') >= 56, `${sel}: ${px(rule8(sel), 'min-height')}`);
  let n = 0;
  for (const m of phase8.matchAll(/(\.sh-shd-[\w-]+)\s*\{([^}]*)\}/g)) {
    for (const h of m[2].matchAll(/(?:^|[\s;])(min-height|min-width|height|width):\s*(\d+)px/g)) {
      if (!/^\.sh-shd-(back|size|lug|tab|sz|done|item|stop|swatch|buy)$/.test(m[1])) continue;
      n++; assert.ok(+h[2] >= (/done|buy/.test(m[1]) && h[1] === 'min-height' ? 56 : 48), `${m[1]} ${h[1]} ${h[2]}`);
    }
  }
  assert.ok(n >= 15, `the scan saw the rules (${n})`);
});

test('Phase 8 (rule 21): the Shed glass animates only transform and opacity', () => {
  let n = 0;
  for (const m of phase8.matchAll(/transition:\s*([^;]+);/g)) { n++; for (const part of m[1].replace(/\([^)]*\)/g, '').split(',')) assert.match(part.trim(), /^(transform|opacity|none)\b/, `transition: ${m[1]}`); }
  for (const m of phase8.matchAll(/animation:\s*([\w-]+)/g)) if (m[1] !== 'none') { const k = new RegExp(`@keyframes\\s+${m[1]}\\s*\\{([^@]*?)\\}\\s*\\}`).exec(css); assert.ok(k, `@keyframes ${m[1]}`); assert.doesNotMatch(k[1].replace(/transform|opacity/g, ''), /[a-z-]+\s*:/, `@keyframes ${m[1]}`); }
  assert.ok(n >= 10, `the scan saw the section (${n} transitions)`);
  assert.match(rule8('.sh-meter-fill'), /transform: scaleX\(0\)/, 'the bars fill by scaleX');
});
