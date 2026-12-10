// Tyre Roll: Awhitu — the About screen (from Settings): which build this is, what it is made with and the licences,
// the privacy policy, a progress code to move to another phone, and Reset progress. Back closes it.
//
//   new AboutPanel({ root, version, build, credits, ownWork, store, fetchText, onReload, onSound })
//   .show() .hide() .visible .handleBack()
// store: localStorage; fetchText(path) -> Promise<string> (files shipped with the game: the privacy page, licences);
// onReload(): start the game again on what is now stored; onSound(): a press was taken (a click).

import { el, ensureUiRoot } from './dom.js';
import { makeCode, readCode, applyCode, resetProgress } from '../game/progressCode.js';

const ARMED_MS = 4000;      // a button that erases something must be pressed twice within this long

const PLAIN = new Set(['H1', 'H2', 'H3', 'P', 'UL', 'OL', 'LI', 'B', 'STRONG', 'EM', 'I', 'BR']);
// a copy of a node keeping only its text and the tags above (an unknown tag keeps its text, without the tag)
function plainCopy(n) {
  if (n.nodeType === 3) return document.createTextNode(n.nodeValue);
  if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(n.tagName)) return null;
  const kids = [...n.childNodes].map(plainCopy).filter(Boolean);
  if (!PLAIN.has(n.tagName)) { const f = document.createDocumentFragment(); f.append(...kids); return f; }
  const e = document.createElement(n.tagName.toLowerCase());
  if (n.tagName === 'P' && n.classList.contains('dim')) e.className = 'dim';
  e.append(...kids);
  return e;
}

export class AboutPanel {
  constructor({ root = null, version = '', build = 0, credits = [], ownWork = '', store = null, fetchText = null, onReload = () => {}, onSound = () => {}, onClose = null } = {}) {
    this.onClose = onClose;        // (once, each time it closes)
    this.root = root || ensureUiRoot();
    this.store = store; this.fetchText = fetchText || ((p) => fetch(p).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }));
    this.onReload = onReload; this.onSound = onSound;
    this.visible = false;
    this._armed = { reset: 0, load: 0 };

    const credRows = credits.map((c) => {
      const lic = el('pre.tr-about-licence', { hidden: true });
      const btn = el('button.tr-btn.tr-btn-ghost.tr-btn-sm', { type: 'button', onclick: () => this._toggleText(lic, c.licenceFile, btn, 'Licence text') }, 'Licence text');
      return el('div.tr-about-credit', {},
        el('div', {}, el('b', { text: c.name }), ` — ${c.what}, by ${c.by}. ${c.licence}.`),
        c.url ? el('div.tr-about-url', { text: c.url }) : null,
        c.licenceFile ? btn : null, lic);
    });

    this.privacyBody = el('div.tr-about-privacy', { hidden: true });
    this.privacyBtn = el('button.tr-btn.tr-btn-ghost.tr-btn-sm', { type: 'button', onclick: () => this._privacy() }, 'Read the privacy policy');

    this.codeOut = el('textarea.tr-about-code', { readOnly: true, hidden: true, rows: 3, 'aria-label': 'Your progress code' });
    this.copyNote = el('div.tr-about-note', { role: 'status' });
    this.codeIn = el('textarea.tr-about-code', { rows: 3, placeholder: 'Paste a progress code here', 'aria-label': 'Paste a progress code' });
    this.loadBtn = el('button.tr-btn.tr-btn-ghost', { type: 'button', onclick: () => this._load() }, 'Load this code');
    this.loadNote = el('div.tr-about-note', { role: 'status' });
    this.resetBtn = el('button.tr-btn.tr-btn-ghost.tr-about-danger', { type: 'button', onclick: () => this._reset() }, 'Reset progress');
    this.resetNote = el('div.tr-about-note', { role: 'status' });
    this.closeBtn = el('button.tr-btn.tr-btn-primary.tr-set-done', { type: 'button', onclick: () => this.hide() }, 'Done');

    this.panel = el('section.tr-diag.tr-about', { hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'About' },
      el('div.tr-panel.tr-diag-card.tr-set-card', {},
        el('div.tr-set-head', {}, el('h2.tr-lobby-title', { text: 'About' }), this.closeBtn),
        el('div.tr-diag-body.tr-about-body', {},
          el('p.tr-about-ver', {}, el('b', { text: 'Tyre Roll: Awhitu' }), ` · version ${version} (build ${build})`),
          el('h3.tr-diag-h', { text: 'Made with' }), ...credRows, el('p', { text: ownWork }),
          el('h3.tr-diag-h', { text: 'Privacy' }),
          el('p', { text: 'The game collects nothing about you: no accounts, no adverts, no tracking. Only two-player games use the internet.' }),
          this.privacyBtn, this.privacyBody,
          el('h3.tr-diag-h', { text: 'Move to another phone' }),
          el('p', { text: 'Copy your progress code here and paste it into the game on the other phone. It carries your scores, medals, credits, looks and settings.' }),
          el('button.tr-btn.tr-btn-ghost', { type: 'button', onclick: () => this._copy() }, 'Copy progress code'),
          this.codeOut, this.copyNote, this.codeIn, this.loadBtn, this.loadNote,
          el('h3.tr-diag-h', { text: 'Start again' }),
          el('p', { text: 'Erases your scores, medals, credits and looks on this phone. Your settings stay.' }),
          this.resetBtn, this.resetNote)));
    this.root.append(this.panel);
  }

  show() { this.visible = true; this.panel.hidden = false; this._disarm(); try { this.closeBtn.focus({ preventScroll: true }); } catch (_) {} }
  hide() {
    const was = this.visible;
    this.visible = false; this.panel.hidden = true; this._disarm();
    if (was && this.onClose) { try { this.onClose(); } catch (e) { console.error(e); } }
  }
  handleBack() { if (!this.visible) return false; this.hide(); return true; }

  _disarm() {
    this._armed.reset = 0; this._armed.load = 0;
    this.resetBtn.textContent = 'Reset progress'; this.resetBtn.classList.remove('is-armed'); this.resetNote.textContent = '';
    this.loadBtn.textContent = 'Load this code'; this.loadBtn.classList.remove('is-armed');
  }

  async _toggleText(box, path, btn, label) {
    this.onSound();
    if (!box.hidden) { box.hidden = true; btn.textContent = label; return; }
    box.textContent = 'Loading…'; box.hidden = false; btn.textContent = 'Hide';
    try { box.textContent = await this.fetchText(path); } catch (e) { box.textContent = 'Could not open it here: ' + path; }
  }

  async _privacy() {
    this.onSound();
    const box = this.privacyBody;
    if (!box.hidden) { box.hidden = true; this.privacyBtn.textContent = 'Read the privacy policy'; return; }
    box.hidden = false; box.textContent = 'Loading…'; this.privacyBtn.textContent = 'Hide the privacy policy';
    try {
      // (the game's own page: the text of its <main>, rebuilt from plain headings, paragraphs and lists only, with no
      // attributes: nothing in that file can run or load anything here)
      const doc = new DOMParser().parseFromString(await this.fetchText('privacy.html'), 'text/html');
      const main = doc.querySelector('main');
      if (!main) throw new Error('no main');
      box.replaceChildren(...[...main.childNodes].map(plainCopy).filter(Boolean));
    } catch (e) { box.textContent = 'Could not open the privacy policy here.'; }
  }

  async _copy() {
    this.onSound();
    let code = '';
    try { code = makeCode(this.store); } catch (e) { this.copyNote.textContent = 'Could not read the progress on this phone.'; return; }
    this.codeOut.value = code; this.codeOut.hidden = false;
    try { this.codeOut.select(); } catch (_) {}
    let copied = false;
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(code); copied = true; } } catch (_) { copied = false; }
    if (!copied) { try { copied = document.execCommand && document.execCommand('copy'); } catch (_) { copied = false; } }
    this.copyNote.textContent = copied ? 'Copied. Paste it into the game on the other phone.' : 'Select the code above and copy it.';
  }

  _load() {
    this.onSound();
    const r = readCode(this.codeIn.value);
    if (!r.ok) { this.loadNote.textContent = r.why; this._armed.load = 0; this.loadBtn.textContent = 'Load this code'; this.loadBtn.classList.remove('is-armed'); return; }
    const now = Date.now();
    if (now - this._armed.load > ARMED_MS) {
      this._armed.load = now;
      this.loadBtn.textContent = 'Tap again to replace this phone’s progress'; this.loadBtn.classList.add('is-armed');
      this.loadNote.textContent = 'The code is good. Loading it replaces the scores, credits and settings on this phone.';
      return;
    }
    try { applyCode(this.store, r.data); } catch (e) { this.loadNote.textContent = 'Could not save it on this phone.'; return; }
    this.loadNote.textContent = 'Loaded. Starting again…';
    this.onReload();
  }

  _reset() {
    this.onSound();
    const now = Date.now();
    if (now - this._armed.reset > ARMED_MS) {
      this._armed.reset = now;
      this.resetBtn.textContent = 'Tap again to erase everything'; this.resetBtn.classList.add('is-armed');
      this.resetNote.textContent = 'This cannot be undone. Copy your progress code first if you might want it back.';
      return;
    }
    resetProgress(this.store);
    this.resetNote.textContent = 'Erased. Starting again…';
    this.onReload();
  }
}
