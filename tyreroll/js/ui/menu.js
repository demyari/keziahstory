// Tyre Roll: Awhitu — menus (title, garage, launch-site picker). DOM overlay inside div#ui.
//
// new Menu({ root, tyres, rims, rimsFor, sites, buildWheelSpec, onStart, onPreview, initial,
//            onScreenChange, onSitePreview, onSound, muted })
//   onStart({ tyreId, sizeIndex, rimId, siteId })
//   onPreview({ tyreId, sizeIndex, rimId, spec, rect })  rect = DOMRect of the transparent preview window
//   onScreenChange(screen)  'title' | 'garage' | 'sites' | null (hidden)
//   onSitePreview(site)     whenever the highlighted launch site changes
//   onSound(muted)          optional; shows a sound toggle on the title screen
//   onShake(strength), shake  optional; shows a camera-shake button on the title screen (full, half, off)
//   onMusic(volume), music    optional; shows a music button on the title screen (full, half, off)
//   onSettings()              optional; shows a Settings button on the title screen
//   onPlay()                  optional; Play on the title. Return true when it went somewhere itself (the first run
//                             goes straight to the hill); otherwise Play opens the garage

import { el, ensureUiRoot, storeGet, storeSet, clamp, tyreIcon, scrollBox } from './dom.js';
import { MEDALS, spotMedals, medalTier, nextMedal } from '../data/spotMedals.js';

const STORE_KEY = 'tyreroll.selection.v1';
const TURNS_KEY = 'tyreroll.mp.turns';

export const CATEGORIES = [
  { id: 'bike', label: 'Bike' },
  { id: 'motorbike', label: 'Motorbike' },
  { id: 'car', label: 'Car/4x4' },
  { id: 'truck', label: 'Truck' },
  { id: 'tractor', label: 'Tractor' },
  { id: 'earthmover', label: 'Earthmover' },
  { id: 'aircraft', label: 'Aircraft' },
  { id: 'other', label: 'Other' },
];

/** Map whatever category string the data uses onto our chip ids. */
export function categoryOf(tyre) {
  const c = String((tyre && (tyre.category || tyre.type)) || '').toLowerCase();
  if (/aircraft|plane|aero/.test(c)) return 'aircraft';
  if (/motor|moto|dirt|scooter|quad|atv/.test(c)) return 'motorbike';
  if (/bike|bicycle|cycle|bmx|mtb|pram|barrow/.test(c)) return 'bike';
  if (/car|4x4|suv|ute|van|passenger|light/.test(c)) return 'car';
  if (/truck|lorry|bus|heavy/.test(c)) return 'truck';
  if (/tractor|farm|ag/.test(c)) return 'tractor';
  if (/earth|mining|loader|dozer|digger|haul|otr|giant/.test(c)) return 'earthmover';
  return 'other';
}

const fmt1 = (v) => (Math.round(v * 10) / 10).toString();

// two levels: pick the tyre; then, if you like, Tune it (rim, air and lead on one page). And the boosts shop.
const GARAGE_TABS = [['tyre', 'Tyre'], ['tune', 'Tune'], ['boosts', 'Boosts']];
const WEIGHT_KINDS = [
  ['none', 'None', 'No lead on it'],
  ['balanced', 'Balanced', 'Lead all the way round: heavier, harder to stop'],
  ['lopsided', 'Lopsided', 'One lump of lead: it gallops'],
  ['wobble', 'Wobbly', 'Two lumps on opposite sides: it shimmies'],
];
const WEIGHT_AMOUNTS = [[0.05, 'A bit'], [0.2, 'Heaps'], [0.5, 'Ridiculous']];

/** "Kids' bike tyre" -> "Kids' bike": the cards and tabs are all tyres already. */
const shortName = (t) => String((t && (t.name || t.id)) || '').replace(/\s+tyre$/i, '');

export class Menu {
  constructor({
    root = null, tyres = [], rims = [], rimsFor = null, sites = [], buildWheelSpec = null,
    onStart = () => {}, onPreview = () => {}, initial = null,
    onScreenChange = null, onSitePreview = null, onSound = null, muted = false, onShake = null, shake = 1, onMusic = null, music = 1, onDiag = null, onSettings = null, onMultiplayer = null, onRamps = null, onPlay = null, spotBest = null,
    wallet = null, boosts = [], boostsPerRun = 3, onBuy = null,
  } = {}) {
    this.root = root || ensureUiRoot();
    this.tyres = tyres || [];
    this.rims = rims || [];
    this.rimsForFn = rimsFor;
    this.sites = sites || [];
    this.buildWheelSpec = buildWheelSpec;
    this.onStart = onStart;
    this.onPreview = onPreview;
    this.onScreenChange = onScreenChange;
    this.onSitePreview = onSitePreview;
    this.onSound = onSound; this.onDiag = onDiag; this.onSettings = onSettings;
    this.onShake = onShake; this.shake = shake;
    this.onMusic = onMusic; this.music = music;
    this.onMultiplayer = onMultiplayer;
    this.onRamps = onRamps;
    this.onPlay = onPlay;      // optional: Play on the title; returns true if it took the player somewhere itself (the first run)
    this.spotBest = spotBest;  // optional: (siteId) -> the best score at that spot with any tyre (for the spot medals)
    this.wallet = wallet;      // credits and boosts in hand (js/game/boosts.js); the Boosts tab is its shop
    this.boosts = wallet ? boosts || [] : [];
    this.boostsPerRun = boostsPerRun;
    this.onBuy = onBuy;
    this.tabs = GARAGE_TABS.filter(([id]) => id !== 'boosts' || this.boosts.length);
    this.flow = null;          // two-player games re-route the Next/Back buttons (see setFlow)
    this.muted = muted;
    this.screen = null;
    this.spec = null;

    this.noRimId = (this.rims.find((r) => /^(none|no-?rim|bare)$/i.test(String(r.id))) || {}).id ?? null;
    this.sel = this._initialSelection(initial);

    this.el = el('div.tr-menu', { 'aria-live': 'polite' });
    this.root.appendChild(this.el);
    this._buildTitle();
    this._buildGarage();
    this._buildSites();
    this._onResize = () => this._emitPreview();
    window.addEventListener('resize', this._onResize);
    this.hide();
  }

  // ---------------- selection state ----------------
  _initialSelection(initial) {
    const saved = storeGet(STORE_KEY, {}) || {};
    const s = { ...saved, ...(initial || {}) };
    let tyre = this.tyres.find((t) => t.id === s.tyreId) || this.tyres.find((t) => categoryOf(t) === 'car') || this.tyres[0];
    const tyreId = tyre ? tyre.id : null;
    const nSizes = tyre && tyre.sizes ? tyre.sizes.length : 1;
    const sizeIndex = clamp(Number.isInteger(s.sizeIndex) ? s.sizeIndex : Math.floor((nSizes - 1) / 2), 0, Math.max(0, nSizes - 1));
    const site = this.sites.find((x) => x.id === s.siteId) || this.sites[0];
    const sel = { tyreId, sizeIndex, rimId: null, siteId: site ? site.id : null, mount: s.mount !== false, lastRim: s.lastRim || s.rimId || null, ramps: !!s.ramps,
      psi: Number.isFinite(s.psi) ? clamp(s.psi, 0.33, 1.6) : 1,            // tyre pressure as a fraction of the usual
      weightKind: ['balanced', 'lopsided', 'wobble'].includes(s.weightKind) ? s.weightKind : 'none',
      weightAmount: [0.05, 0.2, 0.5].includes(s.weightAmount) ? s.weightAmount : 0.2 };
    if (initial && 'rimId' in initial) {
      const none = initial.rimId == null || initial.rimId === this.noRimId || /^(none|no-?rim|bare)$/i.test(String(initial.rimId));
      sel.mount = !none;
      if (!none) sel.lastRim = initial.rimId;
    }
    sel.category = tyre ? categoryOf(tyre) : 'car';
    this._fixRim(sel);
    return sel;
  }

  _rimChoices(tyreId) {
    let list = [];
    try {
      list = this.rimsForFn ? this.rimsForFn(tyreId) || [] : this.rims;
    } catch (_) { list = this.rims; }
    return list
      .map((r) => (typeof r === 'string' ? this.rims.find((x) => x.id === r) || { id: r, name: r } : r))
      .filter((r) => r && r.id !== this.noRimId && !/^(none|no-?rim|bare)$/i.test(String(r.id)));
  }

  _fixRim(sel = this.sel) {
    const choices = this._rimChoices(sel.tyreId);
    if (!choices.length) sel.mount = false;
    if (sel.mount) {
      const keep = choices.find((r) => r.id === sel.lastRim) || choices[0];
      sel.rimId = keep.id;
      sel.lastRim = keep.id;
    } else {
      sel.rimId = this.noRimId;
    }
    return choices;
  }

  get selection() {
    const { tyreId, sizeIndex, rimId, siteId, ramps, psi, weightKind, weightAmount } = this.sel;
    return { tyreId, sizeIndex, rimId, siteId, ramps: !!ramps, psi, weights: { kind: weightKind, amount: weightKind === 'none' ? 0 : weightAmount } };
  }

  _save() {
    const { tyreId, sizeIndex, rimId, siteId, mount, lastRim, ramps, psi, weightKind, weightAmount } = this.sel;
    storeSet(STORE_KEY, { tyreId, sizeIndex, rimId, siteId, mount, lastRim, ramps: !!ramps, psi, weightKind, weightAmount });
  }

  _tyre() {
    return this.tyres.find((t) => t.id === this.sel.tyreId) || null;
  }

  // ---------------- screens ----------------
  show(screen = 'title') {
    this.screen = screen;
    this.el.hidden = false;
    for (const [name, node] of Object.entries(this.screens)) {
      const on = name === screen;
      node.hidden = !on;
      node.classList.toggle('tr-in', on);
    }
    if (screen === 'garage') this._renderGarage();
    if (screen === 'sites') this._renderSites();
    this._restoreScroll();
    this._applyFlowLabels();
    if (this.onScreenChange) try { this.onScreenChange(screen); } catch (e) { console.error(e); }
    if (screen === 'garage') requestAnimationFrame(() => this._emitPreview());
  }

  hide() {
    this.screen = null;
    this.el.hidden = true;
    for (const node of Object.values(this.screens || {})) node.hidden = true;
    if (this.onScreenChange) try { this.onScreenChange(null); } catch (e) { console.error(e); }
  }

  get visible() {
    return this.screen != null;
  }

  back() {
    return this.handleBack();
  }

  /** Android back button. Returns true if the menu handled it. */
  handleBack() {
    if (this.screen === 'sites') { this._sitesBack(); return true; }
    if (this.screen === 'garage') { this._garageBack(); return true; }
    return false;
  }

  /**
   * Re-route the garage and launch-spot screens (two-player games). flow = null for the normal single-player order, or
   * { garageLabel, onGarageNext(selection), onGarageBack(), sitesLabel, onSitesNext(siteId), onSitesBack(),
   *   turnsSwitch: true to offer the "Take turns" switch on the launch-spot screen (read it from menu.turns) }.
   */
  setFlow(flow) {
    this.flow = flow || null;
    this._applyFlowLabels();
    this._renderTurns();
  }

  /** The two-player "Take turns" switch (on unless the player has switched it off). */
  get turns() { return storeGet(TURNS_KEY, true) !== false; }

  _renderTurns() {
    if (!this.turnsToggle) return;
    const on = this.turns;
    this.turnsRow.hidden = !(this.flow && this.flow.turnsSwitch);
    this.turnsToggle.setAttribute('aria-checked', String(on));
    this.turnsToggle.classList.toggle('is-on', on);
    this.turnsNote.textContent = on ? 'One throws, one watches' : 'Both throw together';
  }

  _applyFlowLabels() {
    const f = this.flow || {};
    if (this.garageNextBtn) this.garageNextBtn.textContent = f.garageLabel || 'Pick a launch spot';
    if (this.sitesGoBtn) this.sitesGoBtn.textContent = f.sitesLabel || 'Let’s roll!';
  }

  _garageNext() {
    if (this.flow && this.flow.onGarageNext) { this._save(); try { this.flow.onGarageNext(this.selection); } catch (e) { console.error(e); } }
    else this.show('sites');
  }

  _garageBack() {
    if (this.flow && this.flow.onGarageBack) { try { this.flow.onGarageBack(); } catch (e) { console.error(e); } }
    else this.show('title');
  }

  _sitesBack() {
    if (this.flow && this.flow.onSitesBack) { try { this.flow.onSitesBack(); } catch (e) { console.error(e); } }
    else this.show('garage');
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.soundBtn) {
      this.soundBtn.textContent = this.muted ? 'Sound: off' : 'Sound: on';
      this.soundBtn.setAttribute('aria-pressed', String(!this.muted));
    }
  }

  /** Camera shake strength, 0 to 1: shown as full, half or off. */
  setShake(v) {
    this.shake = v;
    if (this.shakeBtn) {
      const name = v >= 0.75 ? 'full' : v > 0.05 ? 'half' : 'off';
      this.shakeBtn.textContent = `Shake: ${name}`;
      this.shakeBtn.setAttribute('aria-label', `Camera shake: ${name}. Tap to change.`);
    }
  }

  /** Music volume, 0 to 1: shown as full, half or off. */
  setMusic(v) {
    this.music = v;
    if (this.musicBtn) {
      const name = v >= 0.75 ? 'full' : v > 0.05 ? 'half' : 'off';
      this.musicBtn.textContent = `Music: ${name}`;
      this.musicBtn.setAttribute('aria-label', `Music: ${name}. Tap to change.`);
    }
  }

  setSites(sites) {
    this.sites = sites || [];
    if (!this.sites.find((s) => s.id === this.sel.siteId)) this.sel.siteId = this.sites[0] ? this.sites[0].id : null;
    if (this.screen === 'sites') this._renderSites();
  }

  /** DOMRect of the transparent preview window (garage), or null. */
  getPreviewRect() {
    if (this.screen !== 'garage' || !this.previewWin) return null;
    return this.previewWin.getBoundingClientRect();
  }

  destroy() {
    window.removeEventListener('resize', this._onResize);
    this.el.remove();
  }

  // ---------------- title ----------------
  _buildTitle() {
    this.soundBtn = this.onSound
      ? el('button.tr-btn.tr-btn-ghost.tr-btn-sm', {
        type: 'button',
        onclick: () => { this.setMuted(!this.muted); this.onSound(this.muted); },
      }, '')
      : null;
    // full -> half -> off -> full
    this.shakeBtn = this.onShake
      ? el('button.tr-btn.tr-btn-ghost.tr-btn-sm', {
        type: 'button',
        onclick: () => { const next = this.shake >= 0.75 ? 0.5 : this.shake > 0.05 ? 0 : 1; this.setShake(next); try { this.onShake(next); } catch (e) { console.error(e); } },
      }, '')
      : null;
    this.musicBtn = this.onMusic
      ? el('button.tr-btn.tr-btn-ghost.tr-btn-sm', {
        type: 'button',
        onclick: () => { const next = this.music >= 0.75 ? 0.5 : this.music > 0.05 ? 0 : 1; this.setMusic(next); try { this.onMusic(next); } catch (e) { console.error(e); } },
      }, '')
      : null;
    const node = el('section.tr-screen.tr-title-screen', {},
      el('div.tr-title-card', {},
        el('h1.tr-title', {}, el('span.tr-title-a', { text: 'Tyre Roll' }), el('span.tr-title-b', { text: 'Awhitu' })),
        el('button.tr-btn.tr-btn-primary.tr-btn-xl', { type: 'button', onclick: () => this._play() }, 'Play'),
        this.onMultiplayer ? el('button.tr-btn.tr-btn-ghost.tr-btn-2p', { type: 'button', onclick: () => { try { this.onMultiplayer(); } catch (e) { console.error(e); } } }, 'Two players') : null,
        el('div.tr-title-row', {}, this.soundBtn, this.musicBtn, this.shakeBtn,
          this.onSettings ? el('button.tr-btn.tr-btn-ghost.tr-btn-sm.tr-settings-btn', { type: 'button', onclick: () => { try { this.onSettings(); } catch (e) { console.error(e); } } }, 'Settings') : null,
          this.onDiag ? el('button.tr-btn.tr-btn-ghost.tr-btn-sm', { type: 'button', onclick: () => { try { this.onDiag(); } catch (e) { console.error(e); } } }, 'Diagnostics') : null),
      ));
    this.screens = { title: node };
    this.el.appendChild(node);
    this.setMuted(this.muted);
    this.setShake(this.shake);
    this.setMusic(this.music);
  }

  // ---------------- garage ----------------
  _backBtn(onBack) {
    return el('button.tr-btn.tr-btn-icon', { type: 'button', 'aria-label': 'Back', onclick: onBack, html: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
  }

  /** A scrolling page body that remembers where it was scrolled to (see show / _setTab). */
  _scroller(cls, ...kids) {
    const body = el(`div.tr-panel-body${cls}`, {}, ...kids);
    body.addEventListener('scroll', () => { if (body.offsetParent) body._top = body.scrollTop; }, { passive: true });
    (this._scrollers || (this._scrollers = [])).push(body);
    return body;
  }

  _restoreScroll() {
    for (const s of this._scrollers || []) {
      if (s._top != null && s.offsetParent && Math.abs(s.scrollTop - s._top) > 1) s.scrollTop = s._top;
      if (s._cue) s._cue();
    }
  }

  /** One choice button. The list it sits in is only rebuilt when its choices change; picking one just re-marks it. */
  _opt(cls, id, onClick, ...kids) {
    return el(`button.${cls}`, { type: 'button', role: 'radio', 'data-id': String(id), 'aria-checked': 'false', onclick: onClick }, ...kids);
  }

  _buildGarage() {
    // the transparent window over the 3D wheel: name, size, three quick meters and the numbers
    this.meterFills = {};
    const meter = (id, label) => el('div.tr-meter', {}, el('span.tr-meter-k', { text: label }),
      el('span.tr-meter-bar', {}, (this.meterFills[id] = el('span.tr-meter-fill'))));
    this.meters = el('div.tr-meters', {}, meter('bounce', 'Bounce'), meter('roll', 'Roll'), meter('heft', 'Heft'));
    this.previewWin = el('div.tr-preview-window', {},
      el('div.tr-preview-label', {}, el('span.tr-preview-name'), el('span.tr-preview-size')),
      el('div.tr-preview-foot', {}, this.meters, el('div.tr-statstrip')));

    // a page per tab: nothing scrolls sideways and each tab shows what is currently picked
    this.tab = 'tyre';
    this.tabBtns = {}; this.tabVals = {}; this.pages = {};
    const tabBar = el('div.tr-tabs', { role: 'tablist', 'aria-label': 'Garage', 'data-n': String(this.tabs.length) }, ...this.tabs.map(([id, label]) => {
      this.tabVals[id] = el('span.tr-tab-v');
      return (this.tabBtns[id] = el('button.tr-tab', { type: 'button', role: 'tab', onclick: () => this._setTab(id) },
        el('span.tr-tab-k', { text: label }), this.tabVals[id]));
    }));

    // tyre: type, tyre, size
    this.catRow = el('div.tr-opts.tr-cats', { role: 'radiogroup', 'aria-label': 'Tyre type' },
      ...this._visibleCategories().map((c) => this._opt('tr-chip', c.id, () => this._pickCategory(c.id), c.label)));
    this.cardGrid = el('div.tr-cardgrid', { role: 'radiogroup', 'aria-label': 'Tyre' });
    this.sizeSeg = el('div.tr-opts.tr-sizes', { role: 'radiogroup', 'aria-label': 'Size' });
    this.pages.tyre = this._scroller('.tr-page', this.catRow, this.cardGrid,
      el('div.tr-field', {}, el('div.tr-label', { text: 'Size' }), this.sizeSeg));

    // rim: none, or one of the rims that fit
    this.rimGrid = el('div.tr-opts.tr-rims', { role: 'radiogroup', 'aria-label': 'Rim' });

    // air: more = bouncier and faster, less = grippier and easier to place
    this.psiRead = el('span.tr-psi-read');
    this.psiSlider = el('input.tr-range', { type: 'range', min: '33', max: '160', step: '1', 'aria-label': 'Tyre pressure' });
    this.psiSlider.addEventListener('input', () => {
      let v = Number(this.psiSlider.value) / 100;
      if (Math.abs(v - 1) < 0.04) v = 1;                      // snaps to the usual pressure
      this.sel.psi = v;
      this._save(); this._renderStats(); this._renderPsi(); this._renderTabs(); this._emitPreview();
    });
    this.psiUsual = el('button.tr-chip.tr-psi-usual', { type: 'button', onclick: () => { this.sel.psi = 1; this._changed(); } }, 'Usual');
    this.psiField = el('div.tr-field.tr-psi', {},
      el('div.tr-label-row', {}, this.psiRead, this.psiUsual),
      this.psiSlider,
      el('div.tr-range-ends', {}, el('span', { text: 'Grip' }), el('span', { text: 'Bounce' })));

    // weights: lead on the rim
    this.weightRow = el('div.tr-opts.tr-weights', { role: 'radiogroup', 'aria-label': 'Wheel weights' },
      ...WEIGHT_KINDS.map(([id, label, tip]) => {
        const b = this._opt('tr-chip', id, () => { this.sel.weightKind = id; this._changed(); }, label);
        b.title = tip;
        return b;
      }));
    this.weightAmt = el('div.tr-opts.tr-amounts', { role: 'radiogroup', 'aria-label': 'How much weight' },
      ...WEIGHT_AMOUNTS.map(([v, label]) => this._opt('tr-chip', v, () => { this.sel.weightAmount = v; this._changed(); }, label)));
    this.weightAmtField = el('div.tr-field', {}, el('div.tr-label', { text: 'How much' }), this.weightAmt);
    // Tune: everything that changes how the picked tyre behaves, top to bottom
    const head = (text) => el('h3.tr-tune-head', { text });
    this.pages.tune = this._scroller('.tr-page.tr-tune',
      el('section.tr-tune-sec', {}, head('Rim'), this.rimGrid),
      el('section.tr-tune-sec', {}, head('Air'), this.psiField),
      el('section.tr-tune-sec', {}, head('Lead weights'), this.weightRow, this.weightAmtField));

    // boosts: the shop. One tap buys one; they are fired with the buttons that show during a run.
    if (this.boosts.length) {
      this.creditRead = el('span.tr-credit-read');
      this.shopCards = {};
      this.boostGrid = el('div.tr-shopgrid', {}, ...this.boosts.map((b) => {
        const own = el('span.tr-shop-own'), price = el('span.tr-shop-price', {}, el('span.tr-coin', { 'aria-hidden': 'true' }), String(b.price));
        const card = el('button.tr-shopcard', { type: 'button', 'data-id': b.id, onclick: () => this._buy(b.id) },
          el('span.tr-shop-ico', { text: b.icon }),
          el('span.tr-shop-txt', {}, el('span.tr-shop-name', { text: b.name }), el('span.tr-shop-blurb', { text: b.blurb })),
          price, own);
        this.shopCards[b.id] = { card, own };
        return card;
      }));
      this.pages.boosts = this._scroller('.tr-page',
        el('div.tr-label-row', {}, this.creditRead, el('span.tr-shop-note', { text: `Use ${this.boostsPerRun} per run` })), this.boostGrid);
      this.wallet.onChange = () => { this._renderShop(); this._renderTabs(); };
    }

    const next = el('button.tr-btn.tr-btn-primary.tr-btn-wide', { type: 'button', onclick: () => this._garageNext() }, 'Pick a launch spot');
    this.garageNextBtn = next;

    const panel = el('div.tr-panel.tr-garage-panel', {},
      el('header.tr-panel-head.tr-garage-head', {}, this._backBtn(() => this._garageBack()), tabBar),
      ...this.tabs.map(([id]) => {
        const box = scrollBox(this.pages[id]);
        box.setAttribute('role', 'tabpanel');
        this.pages[id]._box = box;
        return box;
      }),
      el('footer.tr-panel-foot', {}, next));
    const node = el('section.tr-screen.tr-split.tr-garage', {}, this.previewWin, panel);
    this.screens.garage = node;
    this.el.appendChild(node);
    this._setTab(this.tab);
  }

  _setTab(id) {
    this.tab = this.pages[id] ? id : 'tyre';
    for (const [k, page] of Object.entries(this.pages)) {
      const on = k === this.tab;
      page._box.hidden = !on;
      this.tabBtns[k].classList.toggle('is-on', on);
      this.tabBtns[k].setAttribute('aria-selected', String(on));
    }
    this._restoreScroll();
  }

  _visibleCategories() {
    const have = new Set(this.tyres.map(categoryOf));
    return CATEGORIES.filter((c) => have.has(c.id));
  }

  /** (Re)fill a list of choices only when the choices themselves changed, then mark the one that is on. */
  _sync(box, key, build, isOn) {
    if (box._key !== key) { box._key = key; box.replaceChildren(...build()); }
    this._mark(box, isOn);
  }

  _mark(box, isOn) {
    for (const b of box.children) {
      const on = !!isOn(b.dataset.id);
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', String(on));
    }
  }

  _renderGarage() {
    const tyre = this._tyre();
    if (tyre) this.sel.category = categoryOf(tyre);
    const S = this.sel;
    this._mark(this.catRow, (id) => id === S.category);
    // tyres of this type
    const list = this.tyres.filter((t) => categoryOf(t) === S.category);
    this._sync(this.cardGrid, list.map((t) => t.id).join(), () => list.map((t) => {
      const cat = categoryOf(t);
      const ratio = { bike: 0.82, motorbike: 0.62, car: 0.62, truck: 0.55, tractor: 0.5, earthmover: 0.45 }[cat] || 0.6;
      const tread = cat === 'tractor' ? 'lug' : cat === 'earthmover' || cat === 'motorbike' ? 'knobby' : 'road';
      return this._opt('tr-card', t.id, () => this._pickTyre(t.id),
        el('span.tr-card-icon', { html: tyreIcon({ ratio, rim: true, spokes: cat === 'bike' ? 16 : 5, tread }) }),
        el('span.tr-card-name', { text: shortName(t) }));
    }), (id) => id === S.tyreId);
    this.cardGrid.dataset.n = String(list.length);
    // sizes
    const sizes = (tyre && tyre.sizes) || [];
    this._sync(this.sizeSeg, `${S.tyreId}:${sizes.length}`, () => sizes.map((sz, i) => this._opt('tr-chip', i,
      () => { this.sel.sizeIndex = i; this._changed(); }, sz.label || sz.name || `Size ${i + 1}`)), (id) => Number(id) === S.sizeIndex);
    // rims: "No rim" plus whatever fits this tyre
    const choices = this._rimChoices(S.tyreId);
    this._sync(this.rimGrid, `${S.tyreId}:${choices.map((r) => r.id).join()}`, () => [
      this._opt('tr-chip', '', () => { this.sel.mount = false; this._fixRim(); this._changed(); }, 'No rim'),
      ...choices.map((r) => this._opt('tr-chip', r.id, () => { this.sel.mount = true; this.sel.lastRim = r.id; this._fixRim(); this._changed(); }, r.name || r.id)),
    ], (id) => (S.mount ? id === S.rimId : id === ''));
    // weights
    this._mark(this.weightRow, (id) => id === S.weightKind);
    this._mark(this.weightAmt, (id) => S.weightKind !== 'none' && Number(id) === S.weightAmount);
    this.weightAmtField.classList.toggle('is-off', S.weightKind === 'none');
    for (const b of this.weightAmt.children) b.disabled = S.weightKind === 'none';
    this._renderStats();
    this._renderPsi();
    this._renderShop();
    this._renderTabs();
    this._restoreScroll();
  }

  _buy(id) {
    const ok = this.wallet.buy(id);              // (re-renders through wallet.onChange)
    const c = this.shopCards[id];
    if (c) { c.card.classList.remove('is-bought', 'is-no'); void c.card.offsetWidth; c.card.classList.add(ok ? 'is-bought' : 'is-no'); }
    if (this.onBuy) try { this.onBuy(id, ok); } catch (e) { console.error(e); }
  }

  _renderShop() {
    if (!this.boosts.length) return;
    const w = this.wallet;
    this.creditRead.replaceChildren(el('span.tr-coin', { 'aria-hidden': 'true' }), `${w.credits} credits`);
    for (const b of this.boosts) {
      const c = this.shopCards[b.id], n = w.count(b.id);
      c.own.textContent = n ? `×${n}` : '';
      c.card.classList.toggle('is-owned', n > 0);
      c.card.classList.toggle('is-poor', !w.canBuy(b.id));
      c.card.setAttribute('aria-label', `${b.name}: ${b.blurb}. ${b.price} credits. You have ${n}.`);
    }
  }

  _renderTabs() {
    const S = this.sel, tyre = this._tyre(), spec = this.spec;
    const rim = S.mount ? this._rimChoices(S.tyreId).find((r) => r.id === S.rimId) : null;
    this.tabVals.tyre.textContent = tyre ? shortName(tyre) : '';
    // (Tune: the rim and the air; the lead only when there is some)
    const psi = spec && spec.pressureRange ? `${Math.round(spec.airPressureKPa * 0.145038)} psi` : '';
    const lead = S.weightKind && S.weightKind !== 'none' ? (WEIGHT_KINDS.find((k) => k[0] === S.weightKind) || WEIGHT_KINDS[0])[1] : '';
    this.tabVals.tune.textContent = [rim ? rim.name || rim.id : 'No rim', psi, lead].filter(Boolean).join(' · ');
    if (this.tabVals.boosts) this.tabVals.boosts.textContent = `${this.wallet.credits} cr`;
  }

  _renderPsi() {
    const spec = this.spec;
    const range = spec && spec.pressureRange;
    this.psiField.classList.toggle('is-off', !range);
    this.psiSlider.disabled = !range;
    this.psiUsual.hidden = !range;
    if (!range) { this.psiRead.textContent = spec && spec.solid ? 'Solid: no air' : 'No rim: no air'; return; }
    if (document.activeElement !== this.psiSlider) this.psiSlider.value = String(Math.round(this.sel.psi * 100));
    const psi = Math.round(spec.airPressureKPa * 0.145038), usual = Math.round(range.rated * 0.145038);
    const atUsual = Math.abs(this.sel.psi - 1) < 0.02;
    this.psiRead.textContent = `${psi} psi`;
    this.psiUsual.textContent = `Usual: ${usual}`;
    this.psiUsual.classList.toggle('is-on', atUsual);
    this.psiUsual.setAttribute('aria-pressed', String(atUsual));
  }

  _pickCategory(id) {
    if (this.sel.category === id) return;
    const cur = this._tyre();
    if (cur) (this._lastInCat || (this._lastInCat = {}))[categoryOf(cur)] = cur.id;
    const inCat = this.tyres.filter((t) => categoryOf(t) === id);
    const pick = inCat.find((t) => t.id === (this._lastInCat || {})[id]) || inCat[0];
    if (!pick) return;
    this.sel.category = id;
    this._pickTyre(pick.id);
  }

  _pickTyre(id) {
    const prev = this._tyre();
    const prevLabel = prev && prev.sizes && prev.sizes[this.sel.sizeIndex] ? prev.sizes[this.sel.sizeIndex] : null;
    this.sel.tyreId = id;
    const t = this._tyre();
    const n = t && t.sizes ? t.sizes.length : 1;
    // keep relative size position (small/medium/large feel)
    const rel = prev && prev.sizes && prev.sizes.length > 1 ? this.sel.sizeIndex / (prev.sizes.length - 1) : 0.5;
    this.sel.sizeIndex = n > 1 ? Math.round(rel * (n - 1)) : 0;
    void prevLabel;
    this._fixRim();
    this._changed();
  }

  _changed() {
    this._save();
    if (this.screen === 'garage') this._renderGarage();
    this._emitPreview();
  }

  _ratedKPa() {
    const t = this._tyre();
    const size = t && t.sizes ? t.sizes[this.sel.sizeIndex] : null;
    return size && Number.isFinite(size.pressureKPa) ? size.pressureKPa : 0;
  }

  _computeSpec() {
    if (!this.buildWheelSpec || !this.sel.tyreId) return null;
    try {
      const rated = this._ratedKPa();
      return this.buildWheelSpec(this.sel.tyreId, this.sel.rimId, this.sel.sizeIndex, {
        pressureKPa: rated ? rated * this.sel.psi : undefined,
        weights: { kind: this.sel.weightKind, amount: this.sel.weightKind === 'none' ? 0 : this.sel.weightAmount },
      }) || null;
    } catch (e) {
      console.warn('buildWheelSpec failed', e);
      return null;
    }
  }

  _renderStats() {
    const spec = this.spec = this._computeSpec();
    const tyre = this._tyre();
    const size = tyre && tyre.sizes ? tyre.sizes[this.sel.sizeIndex] : null;
    this.previewWin.querySelector('.tr-preview-name').textContent = tyre ? tyre.name : '';
    this.previewWin.querySelector('.tr-preview-size').textContent = size ? size.label || '' : '';
    const strip = this.previewWin.querySelector('.tr-statstrip');
    // (the unit is set smaller than the number, so that "1016 mm" fits a tile 43 px wide on a small phone)
    const tile = (k, v) => {
      const m = /^(\S+) (\S+)$/.exec(v);
      return el('div.tr-stat', {}, m ? el('div.tr-stat-v', {}, m[1], el('small', { text: m[2] })) : el('div.tr-stat-v', { text: v }), el('div.tr-stat-k', { text: k }));
    };
    if (!spec) {
      strip.replaceChildren(tile('Diam.', '—'), tile('Mass', '—'));
      for (const f of Object.values(this.meterFills)) f.style.width = '0%';
      return;
    }
    const dM = 2 * (spec.outerRadius || 0);
    const kpa = spec.airPressureKPa || 0;
    const mounted = kpa > 0;
    const mass = spec.mass || 0;
    strip.replaceChildren(
      tile('Diam.', `${Math.round(dM * 100)} cm`),
      tile('Width', `${Math.round((spec.width || 0) * 1000)} mm`),
      tile('Mass', mass >= 1000 ? `${fmt1(mass / 1000)} t` : `${mass >= 10 ? Math.round(mass) : fmt1(mass)} kg`),
      tile('Air', mounted ? `${Math.round(kpa * 0.145038)} psi` : spec.solid ? 'Solid' : 'None'),
    );
    const m = hillOMeter(spec, mounted || !!spec.solid);
    for (const k of ['bounce', 'roll', 'heft']) this.meterFills[k].style.width = `${Math.round(m[k] * 100)}%`;
  }

  _emitPreview() {
    if (this.screen !== 'garage') return;
    if (!this.spec) this.spec = this._computeSpec();
    const rect = this.getPreviewRect();
    try {
      this.onPreview({ ...this.selection, spec: this.spec, rect });
    } catch (e) { console.error(e); }
  }

  // ---------------- sites ----------------
  _buildSites() {
    this.siteList = el('div.tr-sitelist', { role: 'radiogroup', 'aria-label': 'Launch spot' });
    const go = el('button.tr-btn.tr-btn-primary.tr-btn-wide', { type: 'button', onclick: () => this._start() }, 'Let’s roll!');
    this.sitesGoBtn = go;
    // the picture is the live view of the spot behind this window; over it, what is special there and its medals
    this.spotAbout = el('p.tr-spot-about');
    this.spotBestEl = el('div.tr-spot-best');
    this.spotMedalRow = el('div.tr-spot-medals', { role: 'list', 'aria-label': 'Medals at this spot' });
    this.spotCard = el('div.tr-spot-card', {}, this.spotAbout, el('div.tr-spot-score', {}, this.spotBestEl, this.spotMedalRow));
    this.siteWin = el('div.tr-preview-window.tr-site-window', {}, el('div.tr-preview-label', {}, el('span.tr-preview-name'), el('span.tr-preview-size')), this.spotCard);
    // every spot has a second version with a giant ski jump and kickers down the hill
    this.rampToggle = el('button.tr-toggle.tr-ramp-toggle', {
      type: 'button', role: 'switch', 'aria-label': 'Ramps',
      onclick: () => { this.sel.ramps = !this.sel.ramps; this._save(); this._renderRampToggle(); this._emitRamps(); },
    }, el('span.tr-toggle-label', { text: 'Ramps' }), el('span.tr-toggle-track', {}, el('span.tr-toggle-knob')));
    this.siteBody = this._scroller('', this.siteList);
    // two players: one at a time, or both together
    this.turnsToggle = el('button.tr-toggle.tr-turns-toggle', {
      type: 'button', role: 'switch', 'aria-label': 'Take turns',
      onclick: () => { storeSet(TURNS_KEY, !this.turns); this._renderTurns(); },
    }, el('span.tr-toggle-label', { text: 'Take turns' }), el('span.tr-toggle-track', {}, el('span.tr-toggle-knob')));
    this.turnsNote = el('span.tr-turns-note');
    this.turnsRow = el('div.tr-turns-row', { hidden: true }, this.turnsNote, this.turnsToggle);
    const panel = el('div.tr-panel.tr-sites-panel', {},
      el('header.tr-panel-head', {}, this._backBtn(() => this._sitesBack()), el('h2.tr-panel-title', { text: 'Launch spot' }), this.rampToggle),
      this.turnsRow,
      scrollBox(this.siteBody),
      el('footer.tr-panel-foot', {}, go));
    const node = el('section.tr-screen.tr-split.tr-sites', {}, this.siteWin, panel);
    this.screens.sites = node;
    this.el.appendChild(node);
  }

  _renderRampToggle() {
    // (the ski-jump stage is nothing but its jump: no choice there)
    const site = this.sites.find((x) => x.id === this.sel.siteId);
    const always = !!(site && site.alwaysRamps);
    const on = always || !!this.sel.ramps;
    this.rampToggle.disabled = always;
    this.rampToggle.setAttribute('aria-checked', String(on));
    this.rampToggle.classList.toggle('is-on', on);
  }

  _emitRamps() {
    if (this.onRamps) try { this.onRamps(!!this.sel.ramps, this.sites.find((x) => x.id === this.sel.siteId) || null); } catch (e) { console.error(e); }
  }

  _renderSites() {
    this._renderRampToggle();
    this._renderTurns();
    const tyre = this._tyre();
    const nm = this.siteWin.querySelector('.tr-preview-name');
    const sz = this.siteWin.querySelector('.tr-preview-size');
    nm.textContent = tyre ? tyre.name : '';
    const rim = this._rimChoices(this.sel.tyreId).find((r) => r.id === this.sel.rimId);
    sz.textContent = [tyre && tyre.sizes && tyre.sizes[this.sel.sizeIndex] && tyre.sizes[this.sel.sizeIndex].label, rim ? rim.name : 'no rim'].filter(Boolean).join(' · ');
    const best = (id) => { try { const v = this.spotBest ? this.spotBest(id) : 0; return Number.isFinite(v) && v > 0 ? Math.round(v) : 0; } catch (_) { return 0; } };
    const tiers = this.sites.map((s) => medalTier(best(s.id), spotMedals(s.id)));
    this._sync(this.siteList, this.sites.map((s, i) => `${s.id}:${tiers[i]}`).join(), () => this.sites.map((s, i) => {
      const d = difficulty5(s.difficulty);
      const won = tiers[i] ? MEDALS[tiers[i] - 1] : null;
      const pips = el('span.tr-pips', { role: 'img', 'aria-label': `Difficulty ${d} of 5` },
        ...[1, 2, 3, 4, 5].map((i) => el('span.tr-pip', { class: i <= d ? 'is-on' : '' })));
      return this._opt('tr-site', s.id, () => {
        if (this.sel.siteId === s.id) return;
        this.sel.siteId = s.id;
        this._save();
        this._renderSites();
      },
      el('span.tr-site-name', { text: s.name || s.id }),
      el('span.tr-site-meta', {}, pips, s.bigAir ? el('span.tr-site-tag', { text: 'Ski jump' }) : null,
        won ? el('span.tr-coin-medal.is-won', { class: `is-${won.id}`, role: 'img', 'aria-label': `${won.name} medal`, text: won.letter }) : null));
    }), (id) => id === this.sel.siteId);
    this._renderSpotCard(this.sites.find((x) => x.id === this.sel.siteId) || null, best(this.sel.siteId));
    this._restoreScroll();
    this._emitSite();
  }

  /** The selected spot: what is special there, the best score, and its three medals (won ones filled and ticked). */
  _renderSpotCard(site, best) {
    this.spotCard.hidden = !site;
    if (!site) return;
    this.spotAbout.textContent = site.description || '';
    const thr = spotMedals(site.id);
    const tier = medalTier(best, thr);
    const next = nextMedal(best, thr);
    // (replaceChildren would write a null as the word "null": leave the missing ones out)
    this.spotBestEl.replaceChildren(...[
      el('span.tr-spot-best-k', { text: best > 0 ? 'Best' : 'Not rolled here yet' }),
      best > 0 ? el('b', { text: best.toLocaleString('en-NZ') }) : null,
      next && best > 0 ? el('span.tr-spot-next', { text: `${next.need.toLocaleString('en-NZ')} to ${next.name.toLowerCase()}` }) : null,
    ].filter(Boolean));
    this.spotMedalRow.replaceChildren(...MEDALS.map((m, i) => {
      const won = tier >= m.tier, chip = medalChipText(m, won, thr[i]);
      return el('span.tr-spot-medal', { class: `is-${m.id}${won ? ' is-won' : ''}`, role: 'listitem',
        'aria-label': `${m.name}: ${thr[i].toLocaleString('en-NZ')} points${won ? ', won' : ''}` },
        el('span.tr-coin-medal', { class: `is-${m.id}${won ? ' is-won' : ''}`, 'aria-hidden': 'true', text: chip.coin }),
        el('span.tr-spot-medal-v', { 'aria-hidden': 'true', text: chip.value }));
    }));
  }

  _emitSite() {
    const s = this.sites.find((x) => x.id === this.sel.siteId);
    if (s && this.onSitePreview) try { this.onSitePreview(s); } catch (e) { console.error(e); }
  }

  _play() {
    let took = false;
    if (this.onPlay) try { took = this.onPlay() === true; } catch (e) { console.error(e); }
    if (!took) this.show('garage');
  }

  _start() {
    if (this.flow && this.flow.onSitesNext) {
      if (!this.sel.siteId) return;
      this._save();
      try { this.flow.onSitesNext(this.sel.siteId); } catch (e) { console.error(e); }
      return;
    }
    if (!this.sel.tyreId || !this.sel.siteId) return;
    this._save();
    const sel = this.selection;
    this.hide();
    try { this.onStart(sel); } catch (e) { console.error(e); }
  }
}

/** 1200 -> "1.2k", 15000 -> "15k" (the medal chips are small). */
/** A spot medal's chip: the coin always carries its letter, and a won one a tick by its score (never colour alone). */
export function medalChipText(m, won, at) {
  return { coin: m.letter, value: `${won ? '✓ ' : ''}${shortScore(at)}` };
}

export function shortScore(n) {
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 1000) return String(Math.round(n));
  const k = n / 1000;
  return `${k < 10 ? +k.toFixed(1) : Math.round(k)}k`;
}

export function difficulty5(d) {
  const n = Number(d);
  if (!Number.isFinite(n)) return 1;
  if (n > 0 && n <= 1 && !Number.isInteger(n)) return clamp(Math.round(n * 5), 1, 5);
  return clamp(Math.round(n), 1, 5);
}

/** Fun 0..1 bars from a wheel spec. */
export function hillOMeter(spec, mounted = true) {
  const mass = Math.max(0.1, spec.mass || 1);
  const R = Math.max(0.05, spec.outerRadius || 0.3);
  const heft = clamp(Math.log10(mass) / Math.log10(4000), 0.04, 1);
  const rr = spec.rollingResistance ?? 0.015;
  const roll = clamp((0.3 + 0.7 * Math.sqrt(R / 1.4)) * (1 - clamp(rr * 12, 0, 0.6)), 0.05, 1);
  const kpa = spec.airPressureKPa || 0;
  const bounce = mounted ? clamp(0.25 + (kpa / 650) * 0.65 - heft * 0.2, 0.08, 1) : clamp(0.5 - heft * 0.25, 0.1, 1);
  return { bounce, roll, heft };
}

export default Menu;
