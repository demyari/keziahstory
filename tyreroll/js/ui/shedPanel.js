// Tyre Roll: Awhitu — the Tyre Shed's workshop (Release Phase 3, after 015ab6c's Garage): the 3D wheel on its stand in
// an open preview window, its name, size and 7-bar spec sheet over it; and a 9-slice timber panel with five benches:
// Tyre (kinds, tyre cards, sizes), Rim ("No rim" and the rims that fit), Air (a pressure slider), Lead (weights) and
// Shop (nine look slots, swatches, a try-on on the wheel, and Buy). It owns no game state: render(model) draws
// game/shedBench.js shedModel(); every tap goes back through on.onShedPick(kind, value) (shedApply in main.js).
//
//   const panel = new ShedPanel({ on })   panel.el (the whole screen), panel.render(model), panel.previewRect()
// Lists are built again only when their choices change; picking one only re-marks it. Every control is at least
// 48 x 48 CSS px; the slider is a role=slider of our own (no <input type=range>). Only transform and opacity animate.

import { el, tyreIcon, scrollBox, artIcon } from './dom.js';
import { TAB_ART, BADGE_ART, RARITY_ART } from './art.js';

const TAB_ICON = { tyre: TAB_ART.tyre, rim: TAB_ART.rim, air: TAB_ART.air, lead: TAB_ART.lead, shop: BADGE_ART.lugnut };
const RARITY_OF_TIER = { common: 'common', uncommon: 'rare', rare: 'epic', epic: 'legendary', legendary: 'mythic' };
const cssHex = (hex) => '#' + (hex >>> 0).toString(16).padStart(6, '0').slice(-6);

/** The little picture of a look on its card: its colour where it goes on a tyre, or the colours of an effect. */
export function paintSwatch(node, c) {
  node.dataset.slot = c.slot;
  if (c.slot === 'words') { node.textContent = 'Aa'; return; }
  const cols = c.hex != null ? [c.hex] : c.fire || c.smoke || c.trail || c.puff || null;
  if (!cols) { node.classList.add('is-none'); return; }
  const k = cols.map(cssHex);
  const fill = k.length === 1 ? k[0] : c.cycle ? `conic-gradient(${k.join(', ')}, ${k[0]})` : `linear-gradient(135deg, ${k.join(', ')})`;
  if (c.slot === 'tread') node.style.background = `radial-gradient(circle, #9aa0a6 0 34%, #2a2a2c 35% 40%, ${k[0]} 41%)`;
  else if (c.slot === 'wall') node.style.background = `radial-gradient(circle, #9aa0a6 0 30%, #232325 31% 48%, ${k[0]} 49% 66%, #232325 67%)`;
  else if (c.slot === 'rim') node.style.background = `radial-gradient(circle, ${k[0]} 0 52%, #1e1e20 53%)`;
  else node.style.background = fill;
}

export class ShedPanel {
  constructor({ on = {} } = {}) {
    this.on = on;
    const pick = (kind, value) => { const f = this.on.onShedPick; if (f) { try { f(kind, value); } catch (e) { console.error(e); } } };
    this._pick = pick;
    const btn = (cls, kids, onClick, attrs = {}) => el(`button.${cls}`, { type: 'button', ...attrs, onclick: (e) => { e.stopPropagation(); onClick(e); } }, ...[].concat(kids).filter((x) => x != null));
    this._btn = btn;

    // ---- the preview window over the 3D wheel (touches go through it to the wheel) ----
    this.nameEl = el('b.sh-gw-name');
    this.sizeEl = el('span.sh-gw-size');
    this.perkEl = el('span.sh-gw-perk');
    this.specs = {};
    const spec = (id, label, fun) => {
      const fill = el('span.sh-spec-fill'), v = el('span.sh-spec-v');
      this.specs[id] = { fill, v, row: null };
      const row = el('div.sh-spec', { class: fun ? 'is-fun' : '', role: 'img' }, el('span.sh-spec-k', { text: label }), el('span.sh-spec-bar', { 'aria-hidden': 'true' }, fill), v);
      this.specs[id].row = row;
      return row;
    };
    this.specSheet = el('div.sh-specsheet', { 'aria-label': 'Spec sheet' },
      spec('bounce', 'Bounce', true), spec('size', 'Size'), spec('roll', 'Roll', true), spec('width', 'Width'),
      spec('heft', 'Heft', true), spec('mass', 'Weight'), spec('air', 'Air'));
    this.preview = el('div.sh-gw-preview', {},
      el('div.sh-gw-label', {}, this.nameEl, this.sizeEl, this.perkEl),
      el('div.sh-gw-foot', {}, this.specSheet));

    // ---- the five benches ----
    this.tabBtns = {}; this.tabVals = {}; this.pages = {}; this.boxes = {};
    this.tabBar = el('div.sh-gw-tabs', { role: 'tablist', 'aria-label': 'Tyre Shed benches' });
    for (const [id, label] of [['tyre', 'Tyre'], ['rim', 'Rim'], ['air', 'Air'], ['lead', 'Lead'], ['shop', 'Shop']]) {
      this.tabVals[id] = el('span.sh-gw-tab-v');
      this.tabBtns[id] = btn('sh-gw-tab', [artIcon(TAB_ICON[id], '.sh-gw-tab-ico'), el('span.sh-gw-tab-txt', {}, el('span.sh-gw-tab-k', { text: label }), this.tabVals[id])],
        () => pick('tab', id), { role: 'tab', 'aria-selected': 'false', 'data-tab': id });
      this.tabBar.appendChild(this.tabBtns[id]);
    }
    const head = (text) => el('h3.sh-gw-h', { text });
    // Tyre: kinds, cards, sizes
    this.catRow = el('div.sh-chips.sh-gw-cats', { role: 'radiogroup', 'aria-label': 'Kind of tyre' });
    this.cardGrid = el('div.sh-gw-cards', { role: 'radiogroup', 'aria-label': 'Tyre' });
    this.sizeRow = el('div.sh-chips.sh-gw-sizes', { role: 'radiogroup', 'aria-label': 'Size' });
    this.pages.tyre = el('div.sh-gw-page', {}, this.catRow, this.cardGrid, head('Size'), this.sizeRow);
    // Rim
    this.rimRow = el('div.sh-chips.sh-gw-rims', { role: 'radiogroup', 'aria-label': 'Rim' });
    this.pages.rim = el('div.sh-gw-page', {}, head('Rim'), this.rimRow);
    // Air: a slider of our own (pointer drag, a tap on the track, arrow keys), snapping to the usual pressure
    this.psiRead = el('b.sh-psi-read');
    this.psiUsual = btn('sh-chip.sh-psi-usual', 'Usual', () => pick('usual'), { 'aria-pressed': 'false' });
    this.psiFill = el('span.sh-slider-fill');
    this.psiKnob = el('span.sh-slider-knob');
    this.psiSlider = el('div.sh-slider', { role: 'slider', tabindex: '0', 'aria-label': 'Tyre pressure', 'aria-valuemin': '33', 'aria-valuemax': '160' },
      el('span.sh-slider-track', {}, this.psiFill), this.psiKnob);
    this._bindSlider();
    this.psiField = el('div.sh-gw-psi', {},
      el('div.sh-gw-row', {}, this.psiRead, this.psiUsual), this.psiSlider,
      el('div.sh-slider-ends', {}, el('span', { text: 'Grip' }), el('span', { text: 'Bounce' })));
    this.pages.air = el('div.sh-gw-page', {}, head('Air pressure'), this.psiField);
    // Lead
    this.weightRow = el('div.sh-chips.sh-gw-weights', { role: 'radiogroup', 'aria-label': 'Wheel weights' });
    this.weightTip = el('p.sh-gw-note');
    this.amountRow = el('div.sh-chips.sh-gw-amounts', { role: 'radiogroup', 'aria-label': 'How much lead' });
    this.pages.lead = el('div.sh-gw-page', {}, head('Lead weights'), this.weightRow, this.weightTip, head('How much'), this.amountRow);
    // Shop
    this.coinRead = el('span.sh-gw-coins');
    this.ownRead = el('span.sh-gw-owned');
    this.slotRow = el('div.sh-chips.sh-gw-slots', { role: 'radiogroup', 'aria-label': 'What to change' });
    this.slotBlurb = el('p.sh-gw-note');
    this.itemGrid = el('div.sh-gw-swatches', { role: 'radiogroup', 'aria-label': 'Looks' });
    this.buyName = el('b.sh-buy-name'); this.buyInfo = el('span.sh-buy-info');
    this.buyBtn = btn('sh-btn.sh-buy-btn', 'Buy', () => pick('buy'));
    this.buyBar = el('div.sh-buybar', { hidden: true }, el('span.sh-buy-txt', {}, this.buyName, this.buyInfo), this.buyBtn);
    this.pages.shop = el('div.sh-gw-page', {}, el('div.sh-gw-row', {}, this.coinRead, this.ownRead), this.slotRow, this.slotBlurb, this.itemGrid);
    for (const [id, page] of Object.entries(this.pages)) {
      const box = scrollBox(page);
      box.classList.add('sh-gw-body');
      box.setAttribute('role', 'tabpanel');
      this.boxes[id] = box;
    }

    this.backBtn = btn('sh-btn.sh-shed-back', el('span', { text: '← Back to Hill' }), () => { const f = this.on.onShedClose; if (f) f(); });
    this.panel = el('section.sh-shedcard.sh-gw-panel', { 'aria-label': 'Tyre Shed' },
      this.tabBar, ...Object.values(this.boxes), this.buyBar, el('div.sh-gw-foot-bar', {}, this.backBtn));
    this.el = el('div.sh-garage', { hidden: true }, this.preview, this.panel);
    this.tab = '';
  }

  _bindSlider() {
    const s = this.psiSlider;
    let dragging = false;
    const valueAt = (x) => { const r = s.getBoundingClientRect(); const u = r.width > 0 ? (x - r.left - 20) / Math.max(1, r.width - 40) : 0.5; return Math.round(33 + Math.max(0, Math.min(1, u)) * 127); };
    s.addEventListener('pointerdown', (e) => { if (s.getAttribute('aria-disabled') === 'true') return; dragging = true; try { s.setPointerCapture(e.pointerId); } catch (_) {} this._pick('psi', valueAt(e.clientX) / 100); e.preventDefault(); });
    s.addEventListener('pointermove', (e) => { if (dragging) this._pick('psi', valueAt(e.clientX) / 100); });
    const up = () => { if (dragging) { dragging = false; this._pick('psiDone'); } };
    s.addEventListener('pointerup', up); s.addEventListener('pointercancel', up);
    s.addEventListener('keydown', (e) => {
      if (s.getAttribute('aria-disabled') === 'true') return;
      const v = Number(s.getAttribute('aria-valuenow')) || 100;
      const d = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -5 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 5 : 0;
      if (d) { e.preventDefault(); this._pick('psi', (v + d) / 100); this._pick('psiDone'); }
    });
  }

  /** (Re)fill a list only when its choices changed, then mark the one that is on. */
  _sync(box, key, build, list) {
    if (box._key !== key) { box._key = key; box.replaceChildren(...build()); }
    const kids = box.children;
    for (let i = 0; i < kids.length && i < list.length; i++) {
      const on = !!list[i].on;
      kids[i].classList.toggle('is-on', on);
      kids[i].setAttribute('aria-checked', String(on));
    }
  }
  _chips(box, kind, list, labelOf = (x) => x.label || x.name, valueOf = (x) => x.id) {
    this._sync(box, list.map((x) => `${valueOf(x)}:${labelOf(x)}`).join('|'),
      () => list.map((x) => this._btn('sh-chip', labelOf(x), () => this._pick(kind, valueOf(x)), { role: 'radio', 'aria-checked': 'false', 'data-id': String(valueOf(x)), title: x.tip || null })), list);
  }

  /** The bounds of the open preview window (CSS px), for the camera to frame the wheel in. */
  previewRect() { return this.preview.getBoundingClientRect(); }

  render(m) {
    // the benches
    if (this.tab !== m.tab) {
      this.tab = m.tab;
      for (const [id, box] of Object.entries(this.boxes)) {
        const on = id === m.tab;
        box.hidden = !on;
        this.tabBtns[id].classList.toggle('is-on', on);
        this.tabBtns[id].setAttribute('aria-selected', String(on));
      }
      this.panel.dataset.cat = m.tab;
      const page = this.pages[m.tab];
      if (page && page.scrollTo) try { page.scrollTo(0, 0); } catch (_) {}
    }
    for (const t of m.tabs) this.tabVals[t.id].textContent = t.value;
    // the preview window
    this.nameEl.textContent = m.name;
    this.sizeEl.textContent = m.sizeLabel; this.sizeEl.hidden = !m.sizeLabel;
    this.perkEl.textContent = m.perk;
    for (const row of m.telemetry) {
      const sp = this.specs[row.id];
      if (!sp) continue;
      sp.fill.style.transform = `scaleX(${Math.max(0, Math.min(1, row.f)).toFixed(3)})`;
      const mm = /^(\S+) (\S+)$/.exec(row.value);
      sp.v.replaceChildren(...(mm ? [mm[1], el('small', { text: mm[2] })] : [row.value]));
      sp.row.setAttribute('aria-label', `${row.label} ${row.value}`);
    }
    // Tyre
    this._chips(this.catRow, 'cat', m.cats);
    this._sync(this.cardGrid, m.tyres.map((t) => t.id).join(), () => m.tyres.map((t) => this._btn('sh-gw-card',
      [el('span.sh-gw-card-icon', { html: tyreIcon(t.icon) }), el('span.sh-gw-card-name', { text: t.name })], () => this._pick('tyre', t.id),
      { role: 'radio', 'aria-checked': 'false', 'data-id': t.id })), m.tyres);
    this.cardGrid.dataset.n = String(m.tyres.length);
    this._chips(this.sizeRow, 'size', m.sizes, (s) => s.label, (s) => s.i);
    // Rim
    this._chips(this.rimRow, 'rim', m.rims, (r) => r.name);
    // Air
    const p = m.psi;
    this.psiField.classList.toggle('is-off', !p.on);
    this.psiSlider.setAttribute('aria-disabled', String(!p.on));
    this.psiSlider.tabIndex = p.on ? 0 : -1;
    this.psiSlider.setAttribute('aria-valuenow', String(p.value));
    this.psiSlider.setAttribute('aria-valuetext', p.read);
    const u = (Math.max(33, Math.min(160, p.value)) - 33) / 127;
    this.psiSlider.style.setProperty('--u', u.toFixed(4));
    this.psiFill.style.transform = `scaleX(${u.toFixed(4)})`;
    this.psiRead.textContent = p.read;
    this.psiUsual.hidden = !p.on;
    this.psiUsual.textContent = p.usual;
    this.psiUsual.classList.toggle('is-on', !!p.atUsual);
    this.psiUsual.setAttribute('aria-pressed', String(!!p.atUsual));
    // Lead
    this._chips(this.weightRow, 'weight', m.weights);
    const wk = m.weights.find((w) => w.on);
    this.weightTip.textContent = wk ? wk.tip : '';
    this._chips(this.amountRow, 'amount', m.amounts, (a) => a.label, (a) => a.v);
    for (const b of this.amountRow.children) b.disabled = !!(m.amounts[0] && m.amounts[0].off);
    this.amountRow.classList.toggle('is-off', !!(m.amounts[0] && m.amounts[0].off));
    // Shop (only while it is the open bench: a tab change renders again, and a drag of the Air slider rebuilds nothing here)
    const sh = m.shop;
    this.buyBar.hidden = !sh.buy || m.tab !== 'shop';
    if (m.tab === 'shop') this._shop(sh);
    this.backBtn.firstChild.textContent = m.back;
    for (const box of Object.values(this.boxes)) if (box.firstChild && box.firstChild._cue) box.firstChild._cue();
  }

  _shop(sh) {
    this.coinRead.replaceChildren(el('img.sh-coin-img', { src: BADGE_ART.lugnut, alt: '', draggable: 'false' }), el('b', { text: `${sh.coins.toLocaleString('en-NZ')} Lug-Nuts` }));
    this.ownRead.textContent = `${sh.owned} of ${sh.forSale} owned`;
    this._chips(this.slotRow, 'slot', sh.slots, (s) => s.name);
    this.slotBlurb.textContent = sh.blurb;
    this._sync(this.itemGrid, sh.slot, () => sh.items.map((c) => {
      const sw = el('span.sh-swatch', { 'aria-hidden': 'true' });
      paintSwatch(sw, c.swatch);
      const stamp = c.tier && RARITY_ART[RARITY_OF_TIER[c.tier]] ? el('img.sh-rarity', { src: RARITY_ART[RARITY_OF_TIER[c.tier]], alt: '', draggable: 'false' }) : null;
      return this._btn('sh-swatchcard', [sw, el('span.sh-swatch-txt', {}, el('span.sh-swatch-name', { text: c.name }),
        el('span.sh-swatch-meta', {}, stamp, el('span.sh-swatch-tier', { text: c.tierName }), el('span.sh-swatch-price')))],
      () => this._pick('item', c.id), { role: 'radio', 'aria-checked': 'false', 'data-id': c.id });
    }), sh.items.map((c) => ({ on: c.on || c.trying })));
    for (let i = 0; i < this.itemGrid.children.length && i < sh.items.length; i++) {
      const b = this.itemGrid.children[i], c = sh.items[i];
      const price = b.querySelector('.sh-swatch-price');
      if (price) {
        if (c.on) price.replaceChildren('On');
        else if (c.own) price.replaceChildren('Owned');
        else price.replaceChildren(el('img.sh-coin-img', { src: BADGE_ART.lugnut, alt: '', draggable: 'false' }), c.price.toLocaleString('en-NZ'));
      }
      b.classList.toggle('is-owned', c.own); b.classList.toggle('is-worn', c.on); b.classList.toggle('is-trying', c.trying); b.classList.toggle('is-poor', c.poor);
      b.setAttribute('aria-label', `${c.name}, ${c.tierName}. ${c.on ? 'On your tyre.' : c.own ? 'Owned: tap to put it on.' : `${c.price} Lug-Nuts: tap to try it on.`}`);
    }
    const buy = sh.buy;
    if (buy) {
      this.buyName.textContent = buy.name;
      this.buyInfo.textContent = buy.info;
      this.buyBtn.replaceChildren(el('img.sh-coin-img', { src: BADGE_ART.lugnut, alt: '', draggable: 'false' }), el('span', { text: `Buy ${buy.price.toLocaleString('en-NZ')}` }));
      this.buyBtn.disabled = buy.short > 0;
    }
  }
}

export default ShedPanel;
