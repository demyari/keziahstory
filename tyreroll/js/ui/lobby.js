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
  constructor({ root = null, onHost = () => {}, onJoin = () => {}, onLeave = () => {}, native = true, tab = false } = {}) {
    this.root = root || ensureUiRoot();
    this.onHost = onHost; this.onJoin = onJoin; this.onLeave = onLeave;
    this.native = native;
    this.tab = tab;              // two tabs of one browser stand in for two devices (tests)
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
      el('p.tr-lobby-text', { text: 'Play someone anywhere over the internet. One of you hosts and reads out their address; the other joins with it. No accounts and nothing to set up on your router.' }),
      this._btn('Host a game', () => this.onHost(), true),
      this._btn('Join a game', () => this.showJoin()),
      this._btn('Back', () => { this.hide(); this.onLeave('back'); }));
  }

  /**
   * After hosting started. internet: the address to share for internet play (the host's public IP, or a game code when
   * the IP could not be found), or null with internetError. lan: this device's home-network addresses (same Wi-Fi).
   */
  showHosting({ internet = null, internetIsIp = false, internetError = '', lan = [], ips = null } = {}) {
    if (ips) {                       // two tabs of one browser (tests)
      this._set('hosting', el('h2.tr-lobby-title', { text: 'Hosting' }),
        el('p.tr-lobby-text', { text: 'In the other tab, choose “Join a game” and press Join.' }),
        el('div.tr-lobby-wait', {}, el('span.tr-lobby-spin'), el('span', { text: 'Waiting for the other player…' })),
        this._btn('Cancel', () => { this.hide(); this.onLeave('cancel'); }));
      return;
    }
    this._set('hosting',
      el('h2.tr-lobby-title', { text: 'Hosting' }),
      internet
        ? [el('p.tr-lobby-text', { text: 'Tell the other player to tap “Join a game” and type this:' }),
           el('div.tr-lobby-ips', {}, el('div.tr-lobby-ip', {}, internet)),
           el('p.tr-lobby-hint', { text: internetIsIp ? 'That is your internet address. It works from anywhere.' : 'Could not find your internet address, so this is a game code instead. It works the same way.' })]
        : el('p.tr-lobby-error', { role: 'alert', text: `Internet play is not available right now (${internetError || 'no connection'}).` }),
      internet ? (this.serviceEl = el('p.tr-lobby-hint.tr-lobby-service', { text: '' })) : null,
      internet ? el('p.tr-lobby-hint', { text: 'Stay on this screen until they are in. If you switch apps to send the address, come straight back.' }) : null,
      lan.length ? el('p.tr-lobby-hint', {}, 'On the same Wi-Fi they can also use ', el('b.tr-lobby-lan', { text: lan[0] }), internet ? ' (works with no internet).' : '.') : null,
      el('div.tr-lobby-wait', {}, el('span.tr-lobby-spin'), el('span', { text: 'Waiting for the other player…' })),
      this._btn('Cancel', () => { this.hide(); this.onLeave('cancel'); }));
  }

  showJoin(error = '') {
    const last = storeGet(LAST_IP_KEY, '') || '';
    const input = el('input.tr-lobby-input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      placeholder: '203.0.113.7', value: last, 'aria-label': 'Host address', maxlength: '60' });
    const go = () => {
      const ip = String(input.value || '').trim();
      if (!ip && !this.tab) { input.focus(); return; }
      storeSet(LAST_IP_KEY, ip);
      this._set('joining', el('h2.tr-lobby-title', { text: 'Joining…' }),
        el('div.tr-lobby-wait', {}, el('span.tr-lobby-spin'), el('span', { text: `Looking for ${ip || 'the host'}` })),
        (this.serviceEl = el('p.tr-lobby-hint.tr-lobby-service', { text: '' })),
        el('p.tr-lobby-hint', { text: 'This keeps trying for up to 45 seconds. The host’s game must be open on its Hosting screen.' }),
        this._btn('Cancel', () => { this.hide(); this.onLeave('cancel'); }));
      try { this.onJoin(ip); } catch (e) { console.error(e); }
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    this._set('join',
      el('h2.tr-lobby-title', { text: 'Join a game' }),
      el('p.tr-lobby-text', { text: this.tab ? 'The other tab must be hosting first.' : 'Type the address shown on the host’s screen.' }),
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

  /** Show how the connection to the internet game service is doing (Hosting and Joining screens). */
  setService(connected, total) {
    if (!this.serviceEl || !this.serviceEl.isConnected) return;
    this.serviceEl.textContent = connected > 0 ? `Game service: connected (${connected} of ${total})` : 'Game service: reconnecting…';
    this.serviceEl.classList.toggle('is-bad', connected === 0);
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
