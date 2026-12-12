// Tyre Roll: Awhitu — the Tyre Shed (Phase 8: the Floating Glass Shed). The 3D wheel turns on its stand in the middle of
// the woolshed; over it only frosted-glass capsules, the same as Home and Worlds & Spots:
//   top left    ← Back, the tyre's name over three little bars (Speed, Bounce, Smash: no numbers), and its size as a
//               tier (S / M / L / XL) that a tap steps to the next size
//   top right   the Lug-Nut pill (a tap opens Paint; not in two-player)
//   bottom      the dock: the five benches (Tyre, Rim, Air, Weights, Paint), the size tiers (on the Tyre bench only:
//               they size the tyre, never the rim) and the amber Done →, over one row for the open bench: every tyre in
//               one strip; the rims; Air Soft / Stock / Hard; Weights None / Balanced / Lopsided / Wobbly and Light /
//               Heavy / Max; or the look slots (in the head, in the sizes' place) and their swatches. A look tried on
//               and not owned gets a Buy bar above the dock.
// No tyre code (205/55R16) is ever button text: it is in the size's aria-label and title only. It owns no game state:
// render(model) draws game/shedBench.js shedModel(); every tap goes back through on.onShedPick(kind, value) (shedApply
// in main.js); Back and Done call on.onShedClose(). Touches on the open woolshed go through to the wheel (it spins).
//
//   const panel = new ShedPanel({ on })   panel.el (the whole screen), panel.render(model), panel.previewRect()
// Lists are built again only when their choices change; picking one only re-marks it. Every control is at least
// 48 x 48 CSS px (Done → and Buy 56); only transform and opacity animate.

import { el, tyreIcon } from './dom.js';
import { BADGE_ART } from './art.js';
import { SHED_TABS } from '../game/shedBench.js';

const cssHex = (hex) => '#' + (hex >>> 0).toString(16).padStart(6, '0').slice(-6);
const nz = (n) => Math.round(n || 0).toLocaleString('en-NZ');
/** The Lug-Nut count on its pill: whole up to 9,999, then 12k (the whole number is in its aria-label), so the top bar fits a 360 px phone. */
const coinShort = (n) => { const v = Math.max(0, Math.round(n || 0)); return v < 10000 ? nz(v) : `${Math.floor(v / 1000)}k`; };

/** The little picture of a look on its swatch: its colour where it goes on a tyre, or the colours of an effect. */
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
    const close = () => { const f = this.on.onShedClose; if (f) { try { f(); } catch (e) { console.error(e); } } };
    this._pick = pick;
    const btn = (cls, kids, onClick, attrs = {}) => el(`button.${cls}`, { type: 'button', ...attrs, onclick: (e) => { e.stopPropagation(); onClick(e); } }, ...[].concat(kids).filter((x) => x != null));
    this._btn = btn;
    this.model = null;

    // ---- top left: Back, the name over its three bars, the size tier ----
    this.backBtn = btn('sh-shd-back', el('span', { text: '←', 'aria-hidden': 'true' }), close, { 'aria-label': 'Back' });
    this.nameEl = el('b.sh-shd-name');
    this.meters = {};
    const meter = (id, label) => {
      const fill = el('span.sh-meter-fill');
      const row = el('span.sh-meter', { class: `is-${id}`, role: 'img', 'aria-label': label }, el('span.sh-meter-k', { text: label }), el('span.sh-meter-bar', { 'aria-hidden': 'true' }, fill));
      this.meters[id] = { fill, row, label };
      return row;
    };
    this.meterRow = el('span.sh-meters', {}, meter('speed', 'Speed'), meter('bounce', 'Bounce'), meter('smash', 'Smash'));
    this.sizeBtn = btn('sh-shd-size', el('span.sh-shd-tier'), () => this._nextSize(), { 'aria-label': 'Size' });
    this.titlePill = el('div.sh-glass.sh-shd-title', {}, this.backBtn, el('span.sh-shd-col', {}, this.nameEl, this.meterRow), this.sizeBtn);

    // ---- top right: the Lug-Nuts ----
    this.coinNum = el('b.sh-coin-num', { text: '0' });
    this.lugBtn = btn('sh-glass.sh-shd-lug', [el('img.sh-coin-img', { src: BADGE_ART.lugnut, alt: '', draggable: 'false' }), this.coinNum], () => pick('tab', 'shop'), { 'aria-label': 'Lug-Nuts: open Paint' });

    // ---- the dock: its head (benches, sizes, Done) and one strip for the open bench ----
    this.tabBtns = {};
    this.tabBar = el('div.sh-shd-tabs', { role: 'tablist', 'aria-label': 'Tyre Shed benches' });
    for (const { id, label } of SHED_TABS) {
      this.tabBtns[id] = btn('sh-shd-tab', el('span', { text: label }), () => pick('tab', id), { role: 'tab', 'aria-selected': 'false', 'data-tab': id, 'aria-controls': `sh-shd-${id}` });
      this.tabBar.appendChild(this.tabBtns[id]);
    }
    this.sizeRow = el('div.sh-shd-sizes', { role: 'radiogroup', 'aria-label': 'Size' });
    this.doneBtn = btn('sh-shd-done', el('span', { text: 'Done →' }), close);
    // Paint's slots (Rubber, Sidewall, ...) take the sizes' place in the head while Paint is open
    this.slotStrip = el('div.sh-shd-strip.sh-shd-slots', { role: 'radiogroup', 'aria-label': 'What to paint', hidden: true });
    this.head = el('div.sh-shd-head', {}, this.tabBar, this.sizeRow, this.slotStrip, this.doneBtn);

    this.strips = {};
    // Tyre: all nineteen in one strip
    this.tyreStrip = el('div.sh-shd-strip.sh-shd-tyres', { role: 'radiogroup', 'aria-label': 'Tyre' });
    // Rim
    this.rimStrip = el('div.sh-shd-strip.sh-shd-rims', { role: 'radiogroup', 'aria-label': 'Rim' });
    // Air: three stops (locked, with the reason, when there is no air)
    this.airSeg = el('div.sh-shd-seg', { role: 'radiogroup', 'aria-label': 'Air' });
    this.airTag = el('span.sh-shd-offtag', { hidden: true });
    this.airRow = el('div.sh-shd-strip.sh-shd-feel.sh-shd-air', {},
      el('span.sh-shd-group', {}, el('span.sh-shd-k', { text: 'Air' }), this.airSeg, this.airTag));
    // Weights: the lead (None / Balanced / Lopsided / Wobbly) and how much of it (Light / Heavy / Max, off with None)
    this.kindSeg = el('div.sh-shd-seg', { role: 'radiogroup', 'aria-label': 'Weights' });
    this.amtSeg = el('div.sh-shd-seg', { role: 'radiogroup', 'aria-label': 'How much lead' });
    // (no visible labels: the bench is called Weights, and "Size" read as the tyre's size)
    this.leadRow = el('div.sh-shd-strip.sh-shd-feel.sh-shd-lead', {},
      el('span.sh-shd-group', {}, this.kindSeg), el('span.sh-shd-group', {}, this.amtSeg));
    // Paint: the swatches of the slot open (the slots are in the head)
    this.swatchStrip = el('div.sh-shd-strip.sh-shd-swatches', { role: 'radiogroup', 'aria-label': 'Looks' });
    this.paintBox = el('div.sh-shd-paint', {}, this.swatchStrip);
    for (const [id, node] of [['tyre', this.tyreStrip], ['rim', this.rimStrip], ['air', this.airRow], ['lead', this.leadRow], ['shop', this.paintBox]]) {
      node.setAttribute('id', `sh-shd-${id}`); node.setAttribute('role', node.getAttribute('role') || 'tabpanel');
      this.strips[id] = node;
    }
    this.dock = el('div.sh-glass.sh-shed-dock', {}, this.head, ...Object.values(this.strips));

    // ---- the Buy bar, above the dock, for a look tried on ----
    this.buyName = el('b.sh-buy-name'); this.buyInfo = el('span.sh-buy-info');
    this.buyBtn = btn('sh-shd-buy', 'Buy', () => pick('buy'));
    this.buyBar = el('div.sh-glass.sh-buybar', { hidden: true }, el('span.sh-buy-txt', {}, this.buyName, this.buyInfo), this.buyBtn);

    this.panel = this.dock;                    // (shell.js: shedCard)
    this.el = el('div.sh-garage', { hidden: true }, this.titlePill, this.lugBtn, this.buyBar, this.dock);
    this.tab = '';
    // the Buy bar sits on the dock: follow the dock's height whenever it changes (a turn of the phone, bigger text)
    if (typeof ResizeObserver !== 'undefined') { this._ro = new ResizeObserver(() => this._dockH()); this._ro.observe(this.dock); }
  }

  _dockH() { const h = this.dock.offsetHeight; if (h > 0) this.el.style.setProperty('--dock-h', `${h}px`); }

  /** Shown (shell.js, as the Shed comes up): the tyre, rim or slot that is on is brought into the strip's view. */
  shown() {
    const m = this.model;
    if (!m || this.el.hidden) return;
    const box = m.tab === 'shop' ? this.slotStrip : this.strips[m.tab];
    if (box) this._reveal(box);
    this._dockH();
  }

  /** The next size (wrapping round), from the tier over the wheel. */
  _nextSize() {
    const m = this.model;
    if (!m || m.sizes.length < 2) return null;
    const cur = Math.max(0, m.sizes.findIndex((s) => s.on));
    const next = (cur + 1) % m.sizes.length;
    this._pick('size', m.sizes[next].i);
    return next;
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
  /** Bring the chosen one of a strip into view (a new tab, or a new pick). */
  _reveal(box) {
    if (this.el.hidden) return;
    const kids = box.children;
    for (let i = 0; i < kids.length; i++) if (kids[i].classList.contains('is-on')) { if (kids[i].scrollIntoView) try { kids[i].scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (_) {} return; }
  }

  /** The whole screen: the glass floats over its top and bottom, the wheel in the open middle. */
  previewRect() { return this.el.getBoundingClientRect(); }

  render(m) {
    this.model = m;
    const newTab = this.tab !== m.tab;
    if (newTab) {
      this.tab = m.tab;
      for (const [id, node] of Object.entries(this.strips)) {
        const on = id === m.tab;
        node.hidden = !on;
        this.tabBtns[id].classList.toggle('is-on', on);
        this.tabBtns[id].setAttribute('aria-selected', String(on));
      }
      this.dock.dataset.cat = m.tab;
      this.slotStrip.hidden = m.tab !== 'shop';
    }
    for (const t of m.tabs) if (this.tabBtns[t.id]) this.tabBtns[t.id].setAttribute('aria-label', `${t.label}: ${t.value}`);
    // the top: name, bars, size tier, Lug-Nuts
    this.nameEl.textContent = m.name;
    for (const x of m.meters) {
      const mt = this.meters[x.id];
      if (!mt) continue;
      const f = Math.max(0, Math.min(1, Number(x.f) || 0));
      mt.fill.style.transform = `scaleX(${f.toFixed(3)})`;
      mt.row.setAttribute('aria-label', `${x.label}: ${Math.round(f * 10)} of 10`);
    }
    this.sizeBtn.firstChild.textContent = m.sizeShort;
    this.sizeBtn.disabled = m.sizes.length < 2;
    this.sizeBtn.title = m.sizeLabel;
    this.sizeBtn.setAttribute('aria-label', m.sizes.length < 2 ? `Tyre size ${m.sizeShort} (${m.sizeLabel}): the only size` : `Tyre size ${m.sizeShort} (${m.sizeLabel}): tap for the next size`);
    this.coinNum.textContent = coinShort(m.shop.coins);
    this.lugBtn.hidden = !!m.mp;
    this.backBtn.hidden = !!m.mp;          // (two players: Done says the next step; the phone's Back still works)
    this.lugBtn.setAttribute('aria-label', `${nz(m.shop.coins)} Lug-Nuts: open Paint`);
    // the head: sizes and Done
    this._sync(this.sizeRow, m.sizes.map((s) => `${s.i}:${s.short}:${s.label}`).join('|'), () => m.sizes.map((s) => this._btn('sh-shd-sz', el('span', { text: s.short }),
      () => this._pick('size', s.i), { role: 'radio', 'aria-checked': 'false', 'data-id': String(s.i), 'aria-label': `Tyre size ${s.short} (${s.label})`, title: s.label })), m.sizes);
    // (1.39) only on the Tyre bench: on Rim they read as the rim's size. The tier up top sizes the tyre from any bench.
    this.sizeRow.hidden = m.sizes.length < 2 || m.tab !== 'tyre';
    this.doneBtn.firstChild.textContent = m.done;
    this.doneBtn.setAttribute('aria-label', m.done.replace(' →', ''));
    // Tyre: every tyre
    this._sync(this.tyreStrip, m.allTyres.map((t) => t.id).join(), () => m.allTyres.map((t) => this._btn('sh-shd-item.sh-shd-tyre',
      [el('span.sh-shd-ico', { html: tyreIcon(t.icon) }), el('span', { text: t.name })], () => this._pick('tyre', t.id),
      { role: 'radio', 'aria-checked': 'false', 'data-id': t.id, 'data-cat': t.cat })), m.allTyres);
    // Rim
    this._sync(this.rimStrip, m.rims.map((r) => r.id).join(), () => m.rims.map((r) => this._btn('sh-shd-item.sh-shd-rim', el('span', { text: r.name }),
      () => this._pick('rim', r.id), { role: 'radio', 'aria-checked': 'false', 'data-id': r.id })), m.rims);
    // Air
    const airOff = !!m.offReason;
    this._sync(this.airSeg, 'air', () => m.airStops.map((a) => this._btn('sh-shd-stop', el('span', { text: a.label }), () => this._pick('airStop', a.id),
      { role: 'radio', 'aria-checked': 'false', 'data-id': a.id })), m.airStops);
    for (const b of Array.from(this.airSeg.children)) { b.setAttribute('aria-disabled', String(airOff)); b.setAttribute('aria-label', airOff ? `${b.textContent}: locked (${m.offReason}: no air)` : b.textContent); }
    this.airSeg.classList.toggle('is-off', airOff);
    this.airTag.hidden = !airOff;
    this.airTag.textContent = m.offReason || '';
    // Weights
    this._sync(this.kindSeg, 'kind', () => m.weights.map((k) => this._btn('sh-shd-stop', el('span', { text: k.label }), () => this._pick('weight', k.id),
      { role: 'radio', 'aria-checked': 'false', 'data-id': k.id, title: k.tip })), m.weights);
    this._sync(this.amtSeg, 'amt', () => m.amounts.map((a) => this._btn('sh-shd-stop', el('span', { text: a.label }), () => this._pick('amount', a.v),
      { role: 'radio', 'aria-checked': 'false', 'data-id': String(a.v) })), m.amounts);
    const noLead = m.amounts.length > 0 && m.amounts.every((a) => a.off);
    for (const b of Array.from(this.amtSeg.children)) { b.setAttribute('aria-disabled', String(noLead)); b.setAttribute('aria-label', noLead ? `${b.textContent}: pick some lead first` : b.textContent); }
    this.amtSeg.classList.toggle('is-off', noLead);
    // Paint (only while it is the open bench)
    const sh = m.shop;
    this.buyBar.hidden = !sh.buy || m.tab !== 'shop';
    if (m.tab === 'shop') this._paint(sh);
    if (!this.buyBar.hidden) this._dockH();
    if (newTab || this._shown !== m.name) {
      this._shown = m.name;
      const box = m.tab === 'shop' ? this.slotStrip : this.strips[m.tab];
      if (box) this._reveal(box);
    }
  }

  _paint(sh) {
    this._sync(this.slotStrip, sh.slots.map((s) => s.id).join(), () => sh.slots.map((s) => this._btn('sh-shd-item.sh-shd-slot', el('span', { text: s.name }),
      () => this._pick('slot', s.id), { role: 'radio', 'aria-checked': 'false', 'data-id': s.id })), sh.slots);
    this._sync(this.swatchStrip, sh.slot, () => sh.items.map((c) => {
      const sw = el('span.sh-swatch', { 'aria-hidden': 'true' });
      paintSwatch(sw, c.swatch);
      return this._btn('sh-shd-swatch', [sw, el('span.sh-shd-price')], () => this._pick('item', c.id), { role: 'radio', 'aria-checked': 'false', 'data-id': c.id });
    }), sh.items.map((c) => ({ on: c.on || c.trying })));
    const kids = this.swatchStrip.children;
    for (let i = 0; i < kids.length && i < sh.items.length; i++) {
      const b = kids[i], c = sh.items[i];
      const price = b.querySelector('.sh-shd-price');
      if (price) price.replaceChildren(...(c.on ? [el('span.sh-shd-check', { text: '✓' })] : c.own ? [] : [el('img.sh-coin-img', { src: BADGE_ART.lugnut, alt: '', draggable: 'false' }), nz(c.price)]));
      b.classList.toggle('is-owned', c.own); b.classList.toggle('is-worn', c.on); b.classList.toggle('is-trying', c.trying); b.classList.toggle('is-poor', c.poor);
      b.title = c.name;
      b.setAttribute('aria-label', `${c.name}, ${c.tierName}. ${c.on ? 'On your tyre.' : c.own ? 'Owned: tap to put it on.' : `${c.price} Lug-Nuts: tap to try it on.`}`);
    }
    const buy = sh.buy;
    if (buy) {
      this.buyName.textContent = buy.name;
      this.buyInfo.textContent = buy.info;
      this.buyBtn.replaceChildren(el('img.sh-coin-img', { src: BADGE_ART.lugnut, alt: '', draggable: 'false' }), el('span', { text: `Buy ${nz(buy.price)}` }));
      this.buyBtn.disabled = buy.short > 0;
    }
  }
}

export default ShedPanel;
