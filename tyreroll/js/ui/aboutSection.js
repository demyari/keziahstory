// "About & your progress", a fold-out in the gear card (Clean-Slate M1; it was its own screen before): the build,
// the credits and licences, the privacy policy, a progress code to move to another phone, and Reset progress.
//   const about = new AboutSection({ version, build, credits, ownWork, store, fetchText, onReload, onSound })
//   about.el  (append it where it goes)   about.disarm()  (when the card closes)
import { el } from './dom.js';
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
  e.append(...kids);
  return e;
}

const btn = (label, onclick, cls = '') => el(`button.sh-btn.sh-btn-quiet${cls}`, { type: 'button', onclick }, label);

export class AboutSection {
  constructor({ version = '', build = 0, credits = [], ownWork = '', store = null, fetchText = null, onReload = () => {}, onSound = () => {} } = {}) {
    this.store = store;
    this.fetchText = fetchText || ((p) => fetch(p).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }));
    this.onReload = onReload; this.onSound = onSound;
    this._armed = { reset: 0, load: 0 };
    const credRows = credits.map((c) => {
      const lic = el('pre.sh-about-licence', { hidden: true });
      const b = btn('Licence text', () => this._toggleText(lic, c.licenceFile, b, 'Licence text'));
      return el('div.sh-about-credit', {},
        el('div', {}, el('b', { text: c.name }), ` — ${c.what}, by ${c.by}. ${c.licence}.`),
        c.url ? el('div.sh-about-url', { text: c.url }) : null,
        c.licenceFile ? b : null, lic);
    });
    this.privacyBody = el('div.sh-about-privacy', { hidden: true });
    this.privacyBtn = btn('Read the privacy policy', () => this._privacy());
    this.codeOut = el('textarea.sh-about-code', { readOnly: true, hidden: true, rows: 3, 'aria-label': 'Your progress code' });
    this.copyNote = el('div.sh-about-note', { role: 'status' });
    this.codeIn = el('textarea.sh-about-code', { rows: 3, placeholder: 'Paste a progress code here', 'aria-label': 'Paste a progress code' });
    this.loadBtn = btn('Load this code', () => this._load());
    this.loadNote = el('div.sh-about-note', { role: 'status' });
    this.resetBtn = btn('Reset progress', () => this._reset(), '.sh-danger');
    this.resetNote = el('div.sh-about-note', { role: 'status' });
    this.el = el('div.sh-about', {},
      el('p.sh-about-ver', {}, el('b', { text: 'Tyre Roll: Awhitu' }), ` · version ${version} (build ${build})`),
      el('h3.sh-h', { text: 'Made with' }), ...credRows, el('p', { text: ownWork }),
      el('h3.sh-h', { text: 'Privacy' }),
      el('p', { text: 'The game collects nothing about you: no accounts, no adverts, no tracking. Only two-player games use the internet.' }),
      this.privacyBtn, this.privacyBody,
      el('h3.sh-h', { text: 'Move to another phone' }),
      el('p', { text: 'Copy your progress code and paste it into the game on the other phone. It carries your rank, missions, scores, medals, coins, looks and settings.' }),
      btn('Copy progress code', () => this._copy()),
      this.codeOut, this.copyNote, this.codeIn, this.loadBtn, this.loadNote,
      el('h3.sh-h', { text: 'Start again' }),
      el('p', { text: 'Erases your rank, missions, scores, medals, coins and looks on this phone. Your settings stay.' }),
      this.resetBtn, this.resetNote);
  }

  disarm() {
    this._armed.reset = 0; this._armed.load = 0;
    this.resetBtn.textContent = 'Reset progress'; this.resetBtn.classList.remove('is-armed'); this.resetNote.textContent = '';
    this.loadBtn.textContent = 'Load this code'; this.loadBtn.classList.remove('is-armed');
  }

  async _toggleText(box, path, b, label) {
    this.onSound();
    if (!box.hidden) { box.hidden = true; b.textContent = label; return; }
    box.textContent = 'Loading…'; box.hidden = false; b.textContent = 'Hide';
    try { box.textContent = await this.fetchText(path); } catch (e) { box.textContent = 'Could not open it here: ' + path; }
  }

  async _privacy() {
    this.onSound();
    const box = this.privacyBody;
    if (!box.hidden) { box.hidden = true; this.privacyBtn.textContent = 'Read the privacy policy'; return; }
    box.hidden = false; box.textContent = 'Loading…'; this.privacyBtn.textContent = 'Hide the privacy policy';
    try {
      // (the game's own page, rebuilt from plain headings, paragraphs and lists only: nothing in it can run here)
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
      this.loadNote.textContent = 'The code is good. Loading it replaces the progress and settings on this phone.';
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
