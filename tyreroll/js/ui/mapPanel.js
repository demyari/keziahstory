// Tyre Roll: Awhitu — Maps & Spots (Release Phase 4, after 015ab6c's Launch spot screen): the live 3D preview of a
// launch spot in an open window (the equipped tyre's badge at the top, the Spot Detail Card at the bottom), and a
// 9-slice timber panel beside it (landscape) or under it (portrait): a header with Back, the title, the Jumps switch
// and Daily / 1v1 (or, setting up two players, Take turns); four illustrated region postcards; every launch spot as a
// card with its whole name, difficulty pips, Night / Ski jump tags and its medal; and a sticky LET'S ROLL! footer.
// It owns no game state: render(model) draws game/mapPicker.js mapModel(); every tap goes back through
// on.onMapPick(kind, value) (mapApply in main.js); Back calls on.onMapBack(). No spot name is ever shortened.
//
//   const panel = new MapPanel({ on })   panel.el (the whole screen), panel.render(model), panel.previewRect()
// Lists are built again only when their choices change; picking one only re-marks it. Every control is at least
// 48 x 48 CSS px (LET'S ROLL! 64); only transform and opacity animate.

import { el, scrollBox, artIcon, medalCoin } from './dom.js';
import { BADGE_ART, MEDAL_ART } from './art.js';
import { MEDALS } from '../data/spotMedals.js';

const MEDAL_BY_ID = Object.fromEntries(MEDALS.map((m) => [m.id, m]));

export class MapPanel {
  constructor({ on = {} } = {}) {
    this.on = on;
    const pick = (kind, value) => { const f = this.on.onMapPick; if (f) { try { f(kind, value); } catch (e) { console.error(e); } } };
    this._pick = pick;
    const btn = (cls, kids, onClick, attrs = {}) => el(`button.${cls}`, { type: 'button', ...attrs, onclick: (e) => { e.stopPropagation(); onClick(e); } }, ...[].concat(kids).filter((x) => x != null));
    this._btn = btn;

    // ---- the open window over the 3D spot (touches go through it) ----
    this.badge = el('b.sh-mp-badge');
    this.cardName = el('b.sh-mp-card-name', { 'aria-live': 'polite' });
    this.cardAbout = el('p.sh-mp-about');
    this.cardBest = el('span.sh-mp-best');
    this.cardNext = el('span.sh-mp-next');
    this.cardMedals = el('div.sh-mp-medals', { role: 'list', 'aria-label': 'Medals at this spot' });
    this.cardJumps = el('p.sh-mp-jumpsnote', { hidden: true });
    this.card = el('div.sh-mp-card', {},
      this.cardName, this.cardAbout, el('div.sh-mp-score', {}, el('span.sh-mp-bestline', {}, this.cardBest, this.cardNext), this.cardMedals), this.cardJumps);
    this.preview = el('div.sh-mp-preview', {}, el('div.sh-mp-top', {}, this.badge), this.card);

    // ---- the workshop panel ----
    this.backBtn = btn('sh-mp-back', el('span', { text: '←', 'aria-hidden': 'true' }), () => { const f = this.on.onMapBack; if (f) f(); }, { 'aria-label': 'Back' });
    this.jumpsBtn = btn('sh-mp-switch.sh-mp-jumps', [el('span.sh-mp-switch-k', { text: 'Jumps' }), el('span.sh-mp-track', { 'aria-hidden': 'true' }, el('span.sh-mp-knob'))],
      () => pick('jumps'), { role: 'switch', 'aria-checked': 'false', 'aria-label': 'Jumps: ramps and kickers down the hill' });
    this.dailyBtn = btn('sh-mp-act.sh-mp-daily', [artIcon(BADGE_ART.daily, '.sh-mp-act-ico'), el('span', { text: 'Daily' })], () => { const f = this.on.onMapDaily; if (f) f(); }, { 'aria-label': 'Daily challenge' });
    this.versusBtn = btn('sh-mp-act.sh-mp-versus', [artIcon(BADGE_ART.versus, '.sh-mp-act-ico'), el('span', { text: '1v1' })], () => { const f = this.on.onMap1v1; if (f) f(); }, { 'aria-label': '1v1: play a mate' });
    this.turnsText = el('small.sh-mp-turns-v');
    this.turnsBtn = btn('sh-mp-switch.sh-mp-turns', [el('span.sh-mp-switch-txt', {}, el('span.sh-mp-switch-k', { text: 'Take turns' }), this.turnsText), el('span.sh-mp-track', { 'aria-hidden': 'true' }, el('span.sh-mp-knob'))],
      () => pick('turns'), { role: 'switch', 'aria-checked': 'false', hidden: true });
    this.title = el('h2.sh-mp-title', { text: 'Maps & Spots' });
    this.head = el('div.sh-mp-head', {}, this.backBtn, this.title, this.jumpsBtn, el('div.sh-mp-acts', {}, this.dailyBtn, this.versusBtn, this.turnsBtn));

    this.areaRow = el('div.sh-mp-areas', { role: 'radiogroup', 'aria-label': 'Region' });
    this.spotList = el('div.sh-mp-spots', { role: 'radiogroup', 'aria-label': 'Launch spot' });
    this.page = el('div.sh-gw-page.sh-mp-page', {}, this.areaRow, el('h3.sh-gw-h', { text: 'Launch spots' }), this.spotList);
    this.box = scrollBox(this.page);
    this.box.classList.add('sh-gw-body');

    this.goBtn = btn('sh-mp-go', el('span', { text: 'LET’S ROLL!' }), () => pick('go'));
    this.panel = el('section.sh-mp-panel', { 'aria-label': 'Maps and spots' }, this.head, this.box, el('div.sh-gw-foot-bar', {}, this.goBtn));
    this.el = el('div.sh-mapscreen', { hidden: true }, this.preview, this.panel);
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

  /** The bounds of the open preview window (CSS px). */
  previewRect() { return this.preview.getBoundingClientRect(); }

  render(m) {
    // the window: the tyre's badge and the Spot Detail Card
    this.badge.textContent = m.badge;
    this.badge.hidden = !m.badge;
    const c = m.card;
    this.card.hidden = !c;
    if (c) {
      this.cardName.textContent = c.name;
      this.cardAbout.textContent = c.description;
      this.cardBest.textContent = c.bestText;
      this.cardNext.textContent = c.nextText;
      this.cardNext.hidden = !c.nextText;
      this.cardMedals.replaceChildren(...c.medals.map((x) => el('span.sh-mp-medal', { class: `is-${x.id}${x.won ? ' is-won' : ''}`, role: 'listitem', 'aria-label': x.label },
        medalCoin(MEDAL_BY_ID[x.id], x.won, { 'aria-hidden': 'true' }), el('span.sh-mp-medal-v', { 'aria-hidden': 'true', text: `${x.won ? '✓ ' : ''}${x.atText}` }))));
      this.cardJumps.hidden = !c.jumpsNote;
      this.cardJumps.textContent = c.jumpsNote;
      this.card.classList.toggle('is-jumps', !!c.jumpsNote);
    }
    // the header
    this.title.textContent = m.title;
    this.jumpsBtn.setAttribute('aria-checked', String(!!m.jumps.on));
    this.jumpsBtn.classList.toggle('is-on', !!m.jumps.on);
    this.jumpsBtn.setAttribute('aria-disabled', String(!!m.jumps.locked));     // (still tappable: the refusal is heard)
    this.jumpsBtn.classList.toggle('is-locked', !!m.jumps.locked);
    this.jumpsBtn.title = m.jumps.locked ? 'This spot is all jump: always on' : '';
    this.dailyBtn.hidden = !m.daily;
    if (m.daily) this.dailyBtn.setAttribute('aria-label', `${m.daily.label}${m.daily.sub ? `: ${m.daily.sub}` : ''}`);
    this.versusBtn.hidden = !m.versus;
    this.turnsBtn.hidden = !m.turns.show;
    this.turnsBtn.setAttribute('aria-checked', String(!!m.turns.on));
    this.turnsBtn.classList.toggle('is-on', !!m.turns.on);
    this.turnsText.textContent = m.turns.text;
    this.turnsBtn.setAttribute('aria-label', `Take turns: ${m.turns.text}`);
    // the region postcards
    this._sync(this.areaRow, m.areas.map((a) => `${a.id}:${a.medalText}`).join(), () => m.areas.map((a) => {
      const b = this._btn('sh-mp-area', [
        el('span.sh-mp-area-name', { text: a.name }), el('span.sh-mp-area-place', { text: a.place }),
        el('span.sh-mp-area-medals', { 'aria-hidden': 'true', class: a.won ? 'is-won' : '' }, el('img.sh-mp-area-coin', { src: MEDAL_ART.gold, alt: '', draggable: 'false' }), el('span', { text: a.medalText }))],
      () => this._pick('area', a.id), { role: 'radio', 'aria-checked': 'false', 'data-id': a.id, 'aria-label': a.label });
      if (a.art) b.style.backgroundImage = `url("${a.art}")`;
      return b;
    }), m.areas);
    // the launch spots, each by its whole name
    this._sync(this.spotList, m.spots.map((s) => `${s.id}:${s.medal || ''}`).join(), () => m.spots.map((s) => this._btn('sh-mp-spot', [
      el('span.sh-mp-spot-name', { text: s.name }),
      el('span.sh-mp-spot-meta', {},
        el('span.sh-mp-pips', { 'aria-hidden': 'true' }, ...[1, 2, 3, 4, 5].map((i) => el('span.sh-mp-pip', { class: i <= s.difficulty ? 'is-on' : '' }))),
        ...s.tags.map((t) => el('span.sh-mp-tag', { class: t === 'Night' ? 'is-night' : 'is-jump', text: t })),
        s.medal ? medalCoin(MEDAL_BY_ID[s.medal], true, { 'aria-hidden': 'true' }) : null)],
    () => this._pick('spot', s.id), { role: 'radio', 'aria-checked': 'false', 'data-id': s.id, 'aria-label': s.label })), m.spots);
    // a newly previewed spot: bring its card into view (a first tap previews it; a second tap on it goes)
    if (m.siteId !== this._siteId) {
      this._siteId = m.siteId;
      const row = this.spotList.querySelector(`[data-id="${m.siteId}"]`);
      if (row && row.scrollIntoView && !this.el.hidden) try { row.scrollIntoView({ block: 'nearest' }); } catch (_) {}
    }
    for (const [i, b] of Array.from(this.spotList.children).entries()) {
      const on = b.classList.contains('is-on'), s = m.spots[i];
      b.title = on ? 'Tap again to roll from here' : '';
      if (s) b.setAttribute('aria-label', on ? `${s.label}. Showing: activate again to roll from here` : s.label);
    }
    // the footer
    this.goBtn.firstChild.textContent = m.go.label;
    this.goBtn.disabled = !m.go.siteId;
    this.goBtn.setAttribute('aria-label', `${m.go.label}${c ? ` from ${c.name}` : ''}`);
    if (this.page._cue) this.page._cue();
  }
}

export default MapPanel;
