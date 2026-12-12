// Tyre Roll: Awhitu — Worlds & Spots (Phase 7: the Floating Glass Dock). The live 3D spot fills the screen; over it
// only two slim frosted-glass rows: a top bar (Back and the four region tabs on the left, the Jumps switch and, setting
// up two players, Take turns on the right) and a stepper dock at the bottom (‹ previous spot, the spot's whole name with
// its three medals, where it is in the list and its tags, › next spot, and the amber Roll → button). A tap on the
// spot's name opens a small glass list of every spot by its whole name above the dock (closed by default, so the hill
// stays in sight); a sideways swipe over the open hill steps to the next or previous spot.
// It owns no game state: render(model) draws game/mapPicker.js mapModel(); every tap goes back through
// on.onMapPick(kind, value) (mapApply in main.js); Back calls on.onMapBack(). No spot name is ever shortened.
//
//   const panel = new MapPanel({ on })   panel.el (the whole screen), panel.render(model), panel.step(+1 | -1),
//                                        panel.openList(on) / closeList() -> bool, panel.previewRect()
// Lists are built again only when their choices change; picking one only re-marks it. Every control is at least
// 48 x 48 CSS px (Roll → 56 or more); only transform and opacity animate.

import { el, medalCoin } from './dom.js';
import { MEDALS } from '../data/spotMedals.js';

const MEDAL_BY_ID = Object.fromEntries(MEDALS.map((m) => [m.id, m]));
/** How far a finger must slide sideways over the open hill to step a spot (CSS px). */
export const SWIPE_PX = 48;

export class MapPanel {
  constructor({ on = {} } = {}) {
    this.on = on;
    const pick = (kind, value) => { const f = this.on.onMapPick; if (f) { try { f(kind, value); } catch (e) { console.error(e); } } };
    this._pick = pick;
    const btn = (cls, kids, onClick, attrs = {}) => el(`button.${cls}`, { type: 'button', ...attrs, onclick: (e) => { e.stopPropagation(); onClick(e); } }, ...[].concat(kids).filter((x) => x != null));
    this._btn = btn;
    this.model = null;

    // ---- the top bar: Back and the regions (left), the switches (right) ----
    this.backBtn = btn('sh-mp-back', el('span', { text: '←', 'aria-hidden': 'true' }), () => { const f = this.on.onMapBack; if (f) f(); }, { 'aria-label': 'Back' });
    this.areaRow = el('div.sh-mp-areas', { role: 'radiogroup', 'aria-label': 'World' });
    this.left = el('div.sh-glass.sh-mp-left', {}, this.backBtn, this.areaRow);
    this.jumpsText = el('b.sh-mp-switch-v', { text: 'Off' });
    this.jumpsBtn = btn('sh-mp-switch.sh-mp-jumps', [el('span.sh-mp-switch-k', { text: 'Jumps' }), this.jumpsText],
      () => pick('jumps'), { role: 'switch', 'aria-checked': 'false', 'aria-label': 'Jumps: ramps and kickers down the hill' });
    this.turnsText = el('b.sh-mp-switch-v', { text: 'Off' });
    this.turnsBtn = btn('sh-mp-switch.sh-mp-turns', [el('span.sh-mp-switch-k', { text: 'Turns' }), this.turnsText],
      () => pick('turns'), { role: 'switch', 'aria-checked': 'false', hidden: true });
    this.right = el('div.sh-glass.sh-mp-right', {}, this.jumpsBtn, this.turnsBtn);
    this.top = el('div.sh-mp-topbar', {}, this.left, this.right);

    // ---- the open hill: a sideways swipe steps the spot ----
    this.swipe = el('div.sh-mp-swipe', { 'aria-hidden': 'true' });
    let sx = 0, sy = 0, down = false;
    this.swipe.addEventListener('pointerdown', (e) => { down = true; sx = e.clientX; sy = e.clientY; if (this.listOpen) this.closeList(); });
    this.swipe.addEventListener('pointercancel', () => { down = false; });
    this.swipe.addEventListener('pointerup', (e) => {
      if (!down) return;
      down = false;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) this.step(dx < 0 ? 1 : -1);
    });

    // ---- the spot list: a glass popover above the dock, closed by default ----
    this.spotList = el('div.sh-mp-spots', { role: 'radiogroup', 'aria-label': 'Launch spot' });
    this.pop = el('div.sh-glass.sh-mp-pop', { hidden: true, id: 'sh-mp-spotlist' }, this.spotList);
    this.listOpen = false;

    // ---- the stepper dock ----
    this.prevBtn = btn('sh-mp-step.sh-mp-prev', el('span', { text: '‹', 'aria-hidden': 'true' }), () => this.step(-1), { 'aria-label': 'Previous spot' });
    this.nextBtn = btn('sh-mp-step.sh-mp-next', el('span', { text: '›', 'aria-hidden': 'true' }), () => this.step(1), { 'aria-label': 'Next spot' });
    this.cardName = el('b.sh-mp-card-name', { 'aria-live': 'polite' });
    this.cardMedals = el('span.sh-mp-medals');                // (inside a button: its aria-label says the medals)
    this.counter = el('span.sh-mp-count');
    this.tags = el('span.sh-mp-tags');
    this.card = btn('sh-mp-sum', [this.cardName, el('span.sh-mp-subrow', {}, this.cardMedals, this.counter, this.tags)],
      () => this.openList(!this.listOpen), { 'aria-expanded': 'false', 'aria-controls': 'sh-mp-spotlist' });
    this.goBtn = btn('sh-mp-go', el('span', { text: 'Roll →' }), () => pick('go'));
    this.dock = el('div.sh-glass.sh-mp-dock', {}, this.prevBtn, this.card, this.nextBtn, this.goBtn);

    this.el = el('div.sh-mapscreen', { hidden: true }, this.swipe, this.top, this.pop, this.dock);
    this._siteId = null;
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

  /** The bounds of the open preview (CSS px): the whole screen; the glass rows float over its top and bottom. */
  previewRect() { return this.el.getBoundingClientRect(); }

  /** The spot before (-1) or after (+1) the one showing, wrapping round; null when there is no other. */
  neighbour(dir) {
    const m = this.model;
    if (!m || !m.spots || m.spots.length < 2) return null;
    const n = m.spots.length;
    const i = Math.max(0, m.spots.findIndex((s) => s.id === m.siteId));
    return m.spots[(i + (dir < 0 ? n - 1 : 1)) % n].id;
  }
  /** Step to the previous or next spot (a preview, never a launch). Returns the spot asked for, or null. */
  step(dir) {
    const id = this.neighbour(dir);
    if (id) this._pick('spot', id);
    return id;
  }

  /** Open or close the spot list above the dock. */
  openList(on = true) {
    // (the focus was in the list as it closes: back to the spot's name, not lost to the page)
    const inList = !on && typeof document !== 'undefined' && document.activeElement && this.pop.contains(document.activeElement);
    this.listOpen = !!on;
    this.pop.hidden = !this.listOpen;
    this.card.setAttribute('aria-expanded', String(this.listOpen));
    this.card.classList.toggle('is-open', this.listOpen);
    if (inList) try { this.card.focus({ preventScroll: true }); } catch (_) {}
    if (this.listOpen) {
      // (just above the dock, however tall the dock is with a long name)
      this.pop.style.setProperty('--dock-h', `${Math.round(this.dock.getBoundingClientRect().height || 70)}px`);
      const row = this.spotList.querySelector(`[data-id="${this._siteId}"]`);
      if (row && row.scrollIntoView) try { row.scrollIntoView({ block: 'nearest' }); } catch (_) {}
    }
  }
  /** Close the spot list; true if it was open (Android's Back closes it before leaving the map). */
  closeList() { const was = this.listOpen; this.openList(false); return was; }

  render(m) {
    this.model = m;
    const c = m.card;
    const i = m.spots.findIndex((s) => s.id === m.siteId);
    const row = i >= 0 ? m.spots[i] : null;
    // the dock's middle: the whole name, three medals, where it is in the list, its tags
    this.cardName.textContent = c ? c.name : '';
    if (c) {
      this.cardMedals.replaceChildren(...c.medals.map((x) => medalCoin(MEDAL_BY_ID[x.id], x.won, { 'aria-label': x.label, title: x.label })));
      const tags = row ? row.tags.slice() : [];
      if (c.jumpsNote) tags.push('Jumps on');
      this.tags.replaceChildren(...tags.map((t) => el('span.sh-mp-tag', { class: t === 'Night' ? 'is-night' : t === 'Jumps on' ? 'is-jumpson' : 'is-jump', text: t })));
      this.card.title = [c.bestText, c.nextText, c.jumpsNote].filter(Boolean).join(' · ');
    } else { this.cardMedals.replaceChildren(); this.tags.replaceChildren(); this.card.title = ''; }
    this.counter.textContent = i >= 0 ? `${i + 1} / ${m.spots.length}` : '';
    this.card.setAttribute('aria-label', c ? `${c.name}, spot ${i + 1} of ${m.spots.length}. ${c.bestText}${c.nextText ? `. ${c.nextText}` : ''}${c.jumpsNote ? `. ${c.jumpsNote}` : ''}. Show every spot` : 'Show every spot');
    const lone = m.spots.length < 2;
    this.prevBtn.disabled = lone; this.nextBtn.disabled = lone;
    const name = (id) => { const s = m.spots.find((x) => x.id === id); return s ? s.name : ''; };
    if (!lone) {
      this.prevBtn.setAttribute('aria-label', `Previous spot: ${name(this.neighbour(-1))}`);
      this.nextBtn.setAttribute('aria-label', `Next spot: ${name(this.neighbour(1))}`);
    }
    // the switches
    this.jumpsBtn.setAttribute('aria-checked', String(!!m.jumps.on));
    this.jumpsBtn.classList.toggle('is-on', !!m.jumps.on);
    this.jumpsText.textContent = m.jumps.on ? 'On' : 'Off';
    this.jumpsBtn.setAttribute('aria-disabled', String(!!m.jumps.locked));     // (still tappable: the refusal is heard)
    this.jumpsBtn.classList.toggle('is-locked', !!m.jumps.locked);
    this.jumpsBtn.title = m.jumps.locked ? 'This spot is all jump: always on' : '';
    this.jumpsBtn.setAttribute('aria-label', `Jumps: ${m.jumps.on ? 'on' : 'off'}${m.jumps.locked ? ', always on at this spot' : ''}`);
    this.turnsBtn.hidden = !m.turns.show;
    this.turnsBtn.setAttribute('aria-checked', String(!!m.turns.on));
    this.turnsBtn.classList.toggle('is-on', !!m.turns.on);
    this.turnsText.textContent = m.turns.on ? 'On' : 'Off';
    this.turnsBtn.title = m.turns.text;
    this.turnsBtn.setAttribute('aria-label', `Take turns: ${m.turns.text}`);
    // the region tabs: a small picture and the name
    this._sync(this.areaRow, m.areas.map((a) => a.id).join(), () => m.areas.map((a) => this._btn('sh-mp-area', [
      a.art ? el('img.sh-mp-area-img', { src: a.art, alt: '', draggable: 'false', decoding: 'async' }) : null,
      el('span.sh-mp-area-name', { text: a.name })],
    () => this._pick('area', a.id), { role: 'radio', 'aria-checked': 'false', 'data-id': a.id, 'aria-label': a.label })), m.areas);
    for (const [k, b] of Array.from(this.areaRow.children).entries()) {
      const a = m.areas[k];
      if (!a) continue;
      b.setAttribute('aria-label', a.label);
      b.title = `${a.name}: medals at ${a.medalText} spots`;            // (a medal won since: the count up to date)
      if (a.on && this._areaId !== a.id && b.scrollIntoView && !this.el.hidden) try { b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (_) {}
    }
    const here = m.areas.find((a) => a.on);
    if (!this.el.hidden) this._areaId = here ? here.id : null;
    // the spot list, each by its whole name
    this._sync(this.spotList, m.spots.map((s) => `${s.id}:${s.medal || ''}`).join(), () => m.spots.map((s) => this._btn('sh-mp-spot', [
      el('span.sh-mp-spot-name', { text: s.name }),
      el('span.sh-mp-spot-meta', {},
        el('span.sh-mp-pips', { 'aria-hidden': 'true' }, ...[1, 2, 3, 4, 5].map((k) => el('span.sh-mp-pip', { class: k <= s.difficulty ? 'is-on' : '' }))),
        ...s.tags.map((t) => el('span.sh-mp-tag', { class: t === 'Night' ? 'is-night' : 'is-jump', text: t })),
        s.medal ? medalCoin(MEDAL_BY_ID[s.medal], true, { 'aria-hidden': 'true' }) : null)],
    () => { this._pick('spot', s.id); this.closeList(); }, { role: 'radio', 'aria-checked': 'false', 'data-id': s.id, 'aria-label': s.label })), m.spots);
    for (const [k, b] of Array.from(this.spotList.children).entries()) {
      const on = b.classList.contains('is-on'), s = m.spots[k];
      b.title = on ? 'Tap again to roll from here' : '';
      if (s) b.setAttribute('aria-label', on ? `${s.label}. Showing: activate again to roll from here` : s.label);
    }
    if (m.siteId !== this._siteId) {
      this._siteId = m.siteId;
      const r = this.spotList.querySelector(`[data-id="${m.siteId}"]`);
      if (r && r.scrollIntoView && this.listOpen && !this.el.hidden) try { r.scrollIntoView({ block: 'nearest' }); } catch (_) {}
    }
    // Roll →
    this.goBtn.firstChild.textContent = m.go.label;
    this.dock.classList.toggle('is-longgo', m.go.label.length > 8);   // (two players' "Next: pick tyres": its own row on a tall screen)
    this.goBtn.disabled = !m.go.siteId;
    this.goBtn.setAttribute('aria-label', `${m.go.label.replace(' →', '')}${c ? ` from ${c.name}` : ''}${m.badge ? ` with ${m.badge}` : ''}`);
  }
}

export default MapPanel;
