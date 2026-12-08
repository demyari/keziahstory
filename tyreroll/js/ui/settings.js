// Tyre Roll: Awhitu — the settings screen: one row per setting (game/settings.js SETTING_ROWS), each a set of two or
// three buttons. A panel over whatever is behind it, like the diagnostics; the Android back button closes it.
//
//   new SettingsPanel({ root, rows, get: (field) => value, onChange: (field, value) => void, note: (field) => text })
//   .show() .hide() .handleBack() .refresh()
// note(field): a line under a row, or '' (for example 'Not on this phone' under Vibration; the row is then off).
// The panel owns no settings: it shows what get() says and reports presses; the caller stores and applies them.

import { el, ensureUiRoot } from './dom.js';
import { choiceFor } from '../game/settings.js';

export class SettingsPanel {
  constructor({ root = null, rows = [], get = () => 0, onChange = () => {}, note = () => '', onClose = null, onAbout = null } = {}) {
    this.root = root || ensureUiRoot();
    this.onClose = onClose;        // (once, each time it closes: the pause sheet comes back)
    this.rows = rows; this.get = get; this.onChange = onChange; this.note = note;
    this.visible = false;
    this._rows = rows.map((row) => {
      const id = `tr-set-${row.field}`;
      const btns = row.choices.map(([label, value]) => el('button.tr-btn.tr-set-opt', {
        type: 'button', role: 'radio', 'aria-checked': 'false',
        onclick: () => this._press(row, value),
      }, label));
      const noteEl = el('div.tr-set-note', { hidden: true });
      const node = el(row.wide ? 'div.tr-set-row.is-wide' : 'div.tr-set-row', {},       // (wide: five choices, across both columns)
        el('div.tr-set-label', { id, text: row.label }),
        el('div.tr-set-opts', { role: 'radiogroup', 'aria-labelledby': id }, ...btns),
        noteEl);
      return { row, btns, noteEl, node };
    });
    this.closeBtn = el('button.tr-btn.tr-btn-primary.tr-set-done', { type: 'button', onclick: () => this.hide() }, 'Done');
    this.panel = el('section.tr-diag.tr-settings', { hidden: true, role: 'dialog', 'aria-label': 'Settings' },
      el('div.tr-panel.tr-diag-card.tr-set-card', {},
        el('div.tr-set-head', {}, el('h2.tr-lobby-title', { text: 'Settings' }),
          onAbout ? el('button.tr-btn.tr-btn-ghost.tr-set-about', { type: 'button', onclick: () => { try { onAbout(); } catch (e) { console.error(e); } } }, 'About') : null,
          this.closeBtn),
        el('div.tr-set-body', {}, ...this._rows.map((r) => r.node))));
    this.root.append(this.panel);
  }

  show() { this.visible = true; this.refresh(); this.panel.hidden = false; try { this.closeBtn.focus({ preventScroll: true }); } catch (_) {} }
  hide() {
    const was = this.visible;
    this.visible = false; this.panel.hidden = true;
    if (was && this.onClose) { try { this.onClose(); } catch (e) { console.error(e); } }
  }
  handleBack() { if (!this.visible) return false; this.hide(); return true; }

  /** Show each setting as it is now. */
  refresh() {
    for (const r of this._rows) {
      let v = 0, note = '';
      try { v = this.get(r.row.field); } catch (e) { console.error(e); }
      try { note = this.note(r.row.field) || ''; } catch (e) { console.error(e); }
      const on = choiceFor(r.row, v);
      r.btns.forEach((b, i) => {
        b.setAttribute('aria-checked', String(i === on));
        b.classList.toggle('is-on', i === on);
        b.disabled = !!note && r.row.field === 'vibration';
      });
      r.noteEl.textContent = note; r.noteEl.hidden = !note;
    }
  }

  _press(row, value) {
    try { this.onChange(row.field, value); } catch (e) { console.error(e); }
    this.refresh();
  }
}
