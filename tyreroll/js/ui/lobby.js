// Two-player screens: host or join, the address to share, and the "waiting for the other player" states.
//
//   const lobby = new Lobby({ root, onHost(), onJoin(ip), onLeave(), defaultPort })
//   lobby.show('choose')                       // Host a game / Join a game
//   lobby.showHosting({ ips, port, tab })      // after hosting started: the address the other player types in
//   lobby.showJoin(error?)                     // the address box (remembers the last one)
//   lobby.showWait(text, { leave = true })     // a small card: "Waiting for the host to pick a spot…"
//   lobby.status(text | null)                  // a small pill at the top during a two-player game
//   lobby.hide(); lobby.handleBack() -> bool
import { el, ensureUiRoot, storeGet, storeSet } from './dom.js';

const LAST_IP_KEY = 'tyreroll.mp.lastIp';

export class Lobby {
  constructor({ root = null, onHost = () => {}, onJoin = () => {}, onLeave = () => {}, native = true } = {}) {
    this.root = root || ensureUiRoot();
    this.onHost = onHost; this.onJoin = onJoin; this.onLeave = onLeave;
    this.native = native;
    this.screen = null;
    this.el = el('div.tr-lobby', { hidden: true });
    this.card = el('div.tr-lobby-card.tr-panel');
    this.el.appendChild(this.card);
    this.pill = el('div.tr-mp-pill', { hidden: true });
    this.root.append(this.el, this.pill);
  }

  get visible() { return this.screen != null; }

  _set(screen, ...kids) {
    this.screen = screen;
    this.card.replaceChildren(...kids.flat().filter(Boolean));
    this.card.className = `tr-lobby-card tr-panel is-${screen}`;
    this.el.hidden = false;
  }

  _btn(label, onClick, primary = false, extra = '') {
    return el(`button.tr-btn.${primary ? 'tr-btn-primary' : 'tr-btn-ghost'}.tr-btn-wide${extra}`, { type: 'button', onclick: () => { try { onClick(); } catch (e) { console.error(e); } } }, label);
  }

  show(screen = 'choose') {
    if (screen !== 'choose') return;
    this._set('choose',
      el('h2.tr-lobby-title', { text: 'Two players' }),
      el('p.tr-lobby-text', { text: this.native
        ? 'Both phones on the same Wi-Fi (or one phone’s hotspot). One hosts, the other joins with the host’s address. No accounts, no server.'
        : 'In a browser, open this page in a second tab: one tab hosts, the other joins. Phone-to-phone play needs the Android app.' }),
      this._btn('Host a game', () => this.onHost(), true),
      this._btn('Join a game', () => this.showJoin()),
      this._btn('Back', () => { this.hide(); this.onLeave('back'); }));
  }

  showHosting({ ips = [], port = 0, defaultPort = 0 } = {}) {
    const list = ips.length ? ips : ['(no network found: connect to Wi-Fi or turn on your hotspot)'];
    this._set('hosting',
      el('h2.tr-lobby-title', { text: 'Hosting' }),
      el('p.tr-lobby-text', { text: this.native ? 'Tell the other player to tap “Join a game” and type this address:' : 'In the other tab, choose “Join a game” and press Join.' }),
      el('div.tr-lobby-ips', {}, ...list.slice(0, 3).map((ip, i) => el('div.tr-lobby-ip', { class: i ? 'is-alt' : '' }, port && defaultPort && port !== defaultPort && /^\d/.test(ip) ? `${ip}:${port}` : ip))),
      list.length > 1 ? el('p.tr-lobby-hint', { text: 'More than one address: try the top one first.' }) : null,
      el('div.tr-lobby-wait', {}, el('span.tr-lobby-spin'), el('span', { text: 'Waiting for the other player…' })),
      this._btn('Cancel', () => { this.hide(); this.onLeave('cancel'); }));
  }

  showJoin(error = '') {
    const last = storeGet(LAST_IP_KEY, '') || '';
    const input = el('input.tr-lobby-input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      placeholder: this.native ? '192.168.1.23' : 'anything (same browser)', value: last, 'aria-label': 'Host address', maxlength: '60' });
    const go = () => {
      const ip = String(input.value || '').trim();
      if (!ip && this.native) { input.focus(); return; }
      storeSet(LAST_IP_KEY, ip);
      this._set('joining', el('h2.tr-lobby-title', { text: 'Joining…' }),
        el('div.tr-lobby-wait', {}, el('span.tr-lobby-spin'), el('span', { text: `Looking for ${ip || 'the host'}` })),
        this._btn('Cancel', () => { this.hide(); this.onLeave('cancel'); }));
      try { this.onJoin(ip); } catch (e) { console.error(e); }
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    this._set('join',
      el('h2.tr-lobby-title', { text: 'Join a game' }),
      el('p.tr-lobby-text', { text: this.native ? 'Type the address shown on the host’s phone.' : 'The other tab must be hosting first.' }),
      input,
      error ? el('p.tr-lobby-error', { role: 'alert', text: error }) : null,
      this._btn('Join', go, true),
      this._btn('Back', () => this.show('choose')));
    if (error) setTimeout(() => { try { input.focus({ preventScroll: true }); } catch (_) {} }, 50);
  }

  showWait(text, { leave = true, sub = '' } = {}) {
    this._set('wait',
      el('div.tr-lobby-wait', {}, el('span.tr-lobby-spin'), el('span', { text })),
      sub ? el('p.tr-lobby-hint', { text: sub }) : null,
      leave ? this._btn('Leave game', () => { this.hide(); this.onLeave('leave'); }) : null);
  }

  /** A small pill during a two-player game, e.g. "2P · waiting for their throw". null hides it. */
  status(text, raised = false) {
    this.pill.hidden = !text;
    this.pill.classList.toggle('is-raised', !!raised);   // above the throw controls
    if (text) this.pill.textContent = text;
  }

  hide() { this.screen = null; this.el.hidden = true; }

  handleBack() {
    if (!this.visible) return false;
    if (this.screen === 'join') { this.show('choose'); return true; }
    if (this.screen === 'wait') return true;                       // waiting on the other player: stay put
    this.hide(); this.onLeave(this.screen === 'choose' ? 'back' : 'cancel');
    return true;
  }
}
