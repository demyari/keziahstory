// Two-player chat: a round button that opens a small box and closes it again. Lines are plain text.
//
//   const chat = new Chat({ root, onSend(text) -> string sent ('' if it could not be) })
//   chat.show() / chat.hide()          the button, while a two-player game is on (hide() also closes the box)
//   chat.place('menu'|'aim'|'run'|'result')   which corner the button sits in, so it never covers the screen's own buttons
//   chat.add('me'|'them', text)        a line; one from them while the box is closed pops up beside the button for a moment
//   chat.toggle() / open() / close();  chat.clear();  chat.handleBack() -> bool (closed the box)
import { el, ensureUiRoot } from './dom.js';

const QUICK = ['👍', '😂', '😱', 'Nice one!', 'Ouch', 'Hurry up!', 'Again?'];
const KEEP = 40, MAX = 120;

export class Chat {
  constructor({ root = null, onSend = () => '' } = {}) {
    this.root = root || ensureUiRoot();
    this.onSend = onSend;
    this.isOpen = false;
    this.unread = 0;
    this.lines = 0;
    this._popT = 0;

    this.badge = el('span.tr-chat-badge', { hidden: true });
    this.btn = el('button.tr-chat-btn', { type: 'button', 'aria-label': 'Chat', 'aria-expanded': 'false', onclick: () => this.toggle() },
      el('span.tr-chat-ico', { 'aria-hidden': 'true', text: '💬' }), this.badge);
    this.pop = el('button.tr-chat-pop', { type: 'button', hidden: true, onclick: () => this.open() });

    this.log = el('div.tr-chat-log', { role: 'log', 'aria-live': 'polite' });
    this.empty = el('p.tr-chat-empty', { text: 'Say something' });
    this.log.appendChild(this.empty);
    this.input = el('input.tr-chat-input', { type: 'text', maxlength: String(MAX), autocomplete: 'off', enterkeyhint: 'send', placeholder: 'Message', 'aria-label': 'Message' });
    // typing must not reach the game's own keys (aim, boosts)
    for (const ev of ['keydown', 'keyup', 'keypress']) this.input.addEventListener(ev, (e) => e.stopPropagation());
    this.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this._send(this.input.value); } else if (e.key === 'Escape') this.close(); });
    this.panel = el('div.tr-chat-panel.tr-panel', { hidden: true, role: 'dialog', 'aria-label': 'Chat' },
      el('div.tr-chat-head', {}, el('span.tr-chat-title', { text: 'Chat' }),
        el('button.tr-chat-x', { type: 'button', 'aria-label': 'Close chat', onclick: () => this.close() }, '✕')),
      this.log,
      el('div.tr-chat-quick', {}, ...QUICK.map((q) => el('button.tr-chat-q', { type: 'button', onclick: () => this._send(q) }, q))),
      el('div.tr-chat-row', {}, this.input,
        el('button.tr-chat-send', { type: 'button', 'aria-label': 'Send', onclick: () => this._send(this.input.value) }, '➤')));
    // On a phone the keyboard covers the lower half of the screen: while typing, the box sits at the top (see the CSS).
    this.input.addEventListener('focus', () => this.panel.classList.add('is-typing'));
    this.input.addEventListener('blur', () => this.panel.classList.remove('is-typing'));
    // ...and the buttons in the box do not take the focus (which would put the keyboard away and move the box mid-tap)
    for (const b of this.panel.querySelectorAll('.tr-chat-q, .tr-chat-send')) b.addEventListener('pointerdown', (e) => e.preventDefault());
    // a tap in the box must not also be a throw or a camera drag underneath
    for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'click']) this.panel.addEventListener(ev, (e) => e.stopPropagation());

    this.el = el('div.tr-chat', { hidden: true, 'data-at': 'menu' }, this.btn, this.pop, this.panel);
    this.root.appendChild(this.el);
  }

  get visible() { return !this.el.hidden; }

  show() { this.el.hidden = false; this._mark(); }

  hide() { this.close(); this._hidePop(); this.el.hidden = true; this._mark(); }

  place(where) {
    if (this.el.getAttribute('data-at') !== where) { this.el.setAttribute('data-at', where); this._mark(); }
  }

  /** (the screen under the button can keep its corner clear: data-chat on the root says where the button is, if shown) */
  _mark() {
    const w = this.el.hidden ? '' : this.el.getAttribute('data-at');
    if (this.root && this.root.dataset && this.root.dataset.chat !== w) { if (w) this.root.dataset.chat = w; else delete this.root.dataset.chat; }
  }

  toggle() { if (this.isOpen) this.close(); else this.open(); }

  open() {
    if (this.el.hidden) return;
    this.isOpen = true;
    this.panel.hidden = false;
    this.btn.setAttribute('aria-expanded', 'true');
    this.btn.classList.add('is-open');
    this.unread = 0; this._badge();
    this._hidePop();
    this.log.scrollTop = this.log.scrollHeight;
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.panel.hidden = true;
    this.btn.setAttribute('aria-expanded', 'false');
    this.btn.classList.remove('is-open');
    try { this.input.blur(); } catch (e) { /* ignore */ }
  }

  handleBack() {
    if (!this.isOpen) return false;
    this.close();
    return true;
  }

  clear() {
    this.log.replaceChildren(this.empty);
    this.lines = 0; this.unread = 0;
    this._badge(); this._hidePop();
    this.input.value = '';
  }

  add(who, text) {
    text = String(text || '').slice(0, MAX);
    if (!text) return;
    if (!this.lines) this.log.replaceChildren();
    this.lines += 1;
    const mine = who === 'me';
    this.log.appendChild(el(`div.tr-chat-line.${mine ? 'is-me' : 'is-them'}`, {},
      el('span.tr-chat-who', { text: mine ? 'You' : 'Them' }), el('span.tr-chat-text', { text })));
    while (this.log.childElementCount > KEEP) this.log.firstElementChild.remove();
    this.log.scrollTop = this.log.scrollHeight;
    if (mine || this.isOpen) return;
    this.unread += 1; this._badge();
    // closed: show the line beside the button for a few seconds (tap it to open the box)
    this.pop.textContent = text;
    this.pop.hidden = false;
    this.pop.classList.remove('is-on'); void this.pop.offsetWidth; this.pop.classList.add('is-on');
    clearTimeout(this._popT);
    this._popT = setTimeout(() => this._hidePop(), 6000);
  }

  _hidePop() { clearTimeout(this._popT); this.pop.hidden = true; this.pop.classList.remove('is-on'); }

  _badge() {
    this.badge.hidden = !(this.unread > 0);
    this.badge.textContent = this.unread > 9 ? '9+' : String(this.unread);
  }

  _send(text) {
    let sent = '';
    try { sent = this.onSend(String(text || '')) || ''; } catch (e) { console.error(e); }
    if (!sent) return;
    this.add('me', sent);
    if (text === this.input.value) this.input.value = '';
  }
}
