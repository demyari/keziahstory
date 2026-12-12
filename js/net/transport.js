// Two-player link. One side hosts, the other joins by IP address.
//
//   const t = createTransport()
//   t.onOpen = (peerAddress) => {}     // the other player is connected
//   t.onMessage = (object) => {}       // one parsed message
//   t.onClose = (reason) => {}         // connection lost or closed by the other side
//   await t.host(port)  -> { port, ips: [...] }   (resolves once listening; onOpen fires when someone joins)
//   await t.join(ip, port)                        (resolves once connected; onOpen fires too)
//   t.send(object); t.close()
//
// In the Android app this is a plain TCP socket between the two phones (window.TyreNet, see NetBridge.kt):
// same Wi-Fi or a phone hotspot, no server and no router set-up. In a desktop browser there is no way to
// listen on a socket, so a BroadcastChannel stands in: two tabs of the same browser can play each other
// (used by the tests); the "IP address" is ignored and the port picks the channel.

export const DEFAULT_PORT = 47600;

class Base {
  constructor() { this.onOpen = null; this.onMessage = null; this.onClose = null; this.open = false; }
  _open(addr) { if (this.open) return; this.open = true; if (this.onOpen) try { this.onOpen(addr); } catch (e) { console.error(e); } }
  _msg(obj) { if (this.onMessage) try { this.onMessage(obj); } catch (e) { console.error(e); } }
  _closed(reason) { const was = this.open; this.open = false; if (was && this.onClose) try { this.onClose(reason); } catch (e) { console.error(e); } }
}

/** Android app: TCP via the NetBridge JavaScript interface. */
export class NativeTransport extends Base {
  constructor(bridge = window.TyreNet) {
    super();
    this.bridge = bridge;
    this.kind = 'native';
    this._pendingJoin = null;
    window.tyreNetEvent = (type, data) => this._event(type, data);
  }

  localIps() { try { return JSON.parse(this.bridge.localIps()) || []; } catch (e) { return []; } }

  host(port = DEFAULT_PORT) {
    let res;
    try { res = JSON.parse(this.bridge.host(port)); } catch (e) { res = { ok: false, error: String(e && e.message || e) }; }
    if (!res.ok) return Promise.reject(new Error(res.error || 'Could not start hosting'));
    return Promise.resolve({ port: res.port, ips: res.ips || [] });
  }

  join(ip, port = DEFAULT_PORT) {
    return new Promise((resolve, reject) => {
      this._pendingJoin = { resolve, reject };
      try { this.bridge.join(String(ip), port); } catch (e) { this._pendingJoin = null; reject(e); }
    });
  }

  send(obj) { if (this.open) try { this.bridge.send(JSON.stringify(obj)); } catch (e) { /* dropped */ } }

  close() { try { this.bridge.close(); } catch (e) { /* ignore */ } this._pendingJoin = null; this.open = false; }

  _event(type, data) {
    if (type === 'open') {
      const p = this._pendingJoin; this._pendingJoin = null;
      this._open(data);
      if (p) p.resolve();
    } else if (type === 'message') {
      let obj = null;
      try { obj = JSON.parse(data); } catch (e) { return; }
      if (obj && typeof obj === 'object') this._msg(obj);
    } else if (type === 'error') {
      const p = this._pendingJoin; this._pendingJoin = null;
      if (p) p.reject(new Error(data || 'Could not connect'));
      else this._closed(data || 'error');
    } else if (type === 'close') {
      this._closed(data || 'closed');
    }
  }
}

/** Browser stand-in: two tabs of the same browser on the same page origin. */
export class TabTransport extends Base {
  /** bad: { delay, jitter, loss } (ms, ms, 0..1): a worse link for tests. Positions can be late, out of order or lost; the rest only late. */
  constructor(bad = null) {
    super(); this.kind = 'tab'; this.ch = null; this.role = null; this.id = Math.random().toString(36).slice(2); this.peer = null;
    this.bad = bad; this._seed = 12345; this._due = 0;
  }

  _rand() { this._seed = (this._seed * 1664525 + 1013904223) >>> 0; return this._seed / 4294967296; }
  report() { return { kind: 'tab', bad: this.bad }; }

  localIps() { return ['this browser (open a second tab)']; }

  _channel(port) {
    if (this.ch) this.ch.close();
    this.ch = new BroadcastChannel(`tyreroll-mp-${port}`);
    this.ch.onmessage = (ev) => this._rx(ev.data);
  }

  host(port = DEFAULT_PORT) {
    this.role = 'host'; this.peer = null; this.open = false;
    this._channel(port);
    return Promise.resolve({ port, ips: this.localIps() });
  }

  join(ip, port = DEFAULT_PORT) {
    this.role = 'join'; this.peer = null; this.open = false;
    this._channel(port);
    return new Promise((resolve, reject) => {
      this._joinResolve = resolve;
      let tries = 0;
      const knock = () => {
        if (this.open || !this.ch) return;
        if (tries++ > 12) { this._joinResolve = null; reject(new Error('Nobody is hosting')); return; }
        this.ch.postMessage({ k: 'syn', from: this.id });
        this._knock = setTimeout(knock, 250);
      };
      knock();
    });
  }

  _rx(m) {
    if (!m || m.from === this.id) return;
    if (m.k === 'syn' && this.role === 'host' && !this.peer) {
      this.peer = m.from;
      this.ch.postMessage({ k: 'ack', from: this.id, to: m.from });
      this._open('tab');
    } else if (m.k === 'ack' && this.role === 'join' && m.to === this.id && !this.peer) {
      this.peer = m.from;
      clearTimeout(this._knock);
      this._open('tab');
      if (this._joinResolve) { this._joinResolve(); this._joinResolve = null; }
    } else if (m.k === 'msg' && m.from === this.peer && m.to === this.id) {
      this._msg(m.d);
    } else if (m.k === 'fin' && m.from === this.peer) {
      this.peer = null;
      this._closed('the other player left');
    }
  }

  send(obj) {
    if (!this.open || !this.ch) return;
    const post = () => { if (this.open && this.ch) this.ch.postMessage({ k: 'msg', from: this.id, to: this.peer, d: obj }); };
    if (!this.bad) { post(); return; }
    const b = this.bad;
    if (obj && obj.t === 's') {
      if (this._rand() < b.loss) return;
      // mostly a little late, now and then a lot (a burst)
      setTimeout(post, b.delay + this._rand() * b.jitter + (this._rand() < 0.03 ? b.jitter * 4 : 0));
    } else {
      // must arrive, and in order: never before the one sent before it
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this._due = Math.max(this._due + 1, now + b.delay + this._rand() * b.jitter);
      setTimeout(post, this._due - now);
    }
  }

  close() {
    clearTimeout(this._knock);
    if (this.ch) { try { if (this.peer) this.ch.postMessage({ k: 'fin', from: this.id }); this.ch.close(); } catch (e) { /* ignore */ } }
    this.ch = null; this.peer = null; this.open = false;
  }
}

const PRIVATE_IP = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)\d/;
/** True for an address on a home/hotspot network (same Wi-Fi), which the internet cannot reach. */
export function isLanAddress(addr) { return PRIVATE_IP.test(String(addr || '').trim()); }

/**
 * The link the game uses: over the internet by default, straight over the local network when both phones are
 * on the same Wi-Fi.
 *   host()  -> { internet: '203.0.113.7' | code | null, internetIsIp, internetError, lan: [...], port }
 *              listens both ways; whichever the other player uses wins.
 *   join(address): a home-network address (192.168.x.x, 10.x.x.x …) uses the local link, anything else the internet.
 * mode: 'lan' | 'direct' (internet, phone to phone) | 'relay' (internet, passed along by the message service).
 */
export class LinkTransport extends Base {
  constructor({ native = null, internet = null, publicAddress = null, randomCode = null } = {}) {
    super();
    this.kind = 'link';
    this.native = native;            // NativeTransport or null
    this.makeInternet = internet;    // () => InternetTransport, or null
    this.publicAddress = publicAddress; this.randomCode = randomCode;
    this.net = null; this.active = null; this.mode = null; this.onMode = null;
    this.onStatus = null;            // ({ connected, total }) internet game service connections
  }

  _adopt(t, mode) {
    if (this.active) return;
    this.active = t;
    // drop the link that was not used
    if (t !== this.native && this.native) this.native.close();
    if (t !== this.net && this.net) { this.net.close(); this.net = null; }
    t.onMessage = (m) => this._msg(m);
    t.onClose = (r) => { this.active = null; this._closed(r); };
    this._setMode(mode);
  }

  _setMode(mode) { if (this.mode !== mode) { this.mode = mode; if (this.onMode) try { this.onMode(mode); } catch (e) { console.error(e); } } }

  _watchNet(net) {
    net.onOpen = (a) => { this._adopt(net, net.mode === 'direct' ? 'direct' : 'relay'); this._open(a); };
    net.onMode = (m) => { if (this.active === net) this._setMode(m === 'direct' ? 'direct' : 'relay'); };
    net.onStatus = (st) => { if (this.onStatus) try { this.onStatus(st); } catch (e) { console.error(e); } };
  }

  async host(port = DEFAULT_PORT) {
    this.close();
    const out = { internet: null, internetIsIp: false, internetError: '', lan: [], port };
    if (this.native) {
      this.native.onOpen = (a) => { this._adopt(this.native, 'lan'); this._open(a); };
      try { const r = await this.native.host(port); out.lan = r.ips || []; out.port = r.port; } catch (e) { out.lanError = String(e && e.message || e); }
    }
    if (this.makeInternet) {
      try {
        const ip = this.publicAddress ? await this.publicAddress() : null;
        const code = ip || (this.randomCode ? this.randomCode() : String(Math.floor(100000 + Math.random() * 900000)));
        const net = this.makeInternet();
        this._watchNet(net);
        this.net = net;
        await net.host(code);
        out.internet = code; out.internetIsIp = !!ip;
      } catch (e) {
        out.internetError = String(e && e.message || e);
        if (this.net) { this.net.close(); this.net = null; }
      }
    }
    if (!out.internet && !out.lan.length) throw new Error(out.internetError || out.lanError || 'no way to host from this device');
    return out;
  }

  async join(address, port = DEFAULT_PORT) {
    this.close();
    const addr = String(address || '').trim();
    if (this.native && isLanAddress(addr)) {
      this.native.onOpen = (a) => { this._adopt(this.native, 'lan'); this._open(a); };
      return this.native.join(addr, port);
    }
    if (!this.makeInternet) throw new Error('internet play is not available on this device');
    const net = this.makeInternet();
    this._watchNet(net);
    this.net = net;
    try { await net.join(addr); } catch (e) { if (this.net === net) this.net = null; net.close(); throw e; }
  }

  send(obj) { if (this.active) this.active.send(obj); }

  /** The app is back in the foreground: check the internet connections now. */
  poke() { if (this.net && this.net.poke) this.net.poke(); }

  /** For the diagnostics panel: which link is in use and how the direct link is doing. */
  report() {
    const a = this.active;
    return { kind: 'link', mode: this.mode, via: a ? a.kind : null, net: a && a.report ? a.report() : (this.net && this.net.report ? this.net.report() : null) };
  }

  close() {
    const a = this.active; this.active = null; this.open = false; this.mode = null;
    if (a) a.close();
    if (this.native && a !== this.native) this.native.close();
    if (this.net && a !== this.net) this.net.close();
    this.net = null;
  }
}

/**
 * The transport for this device.
 *   Android app: internet + same-Wi-Fi.   Browser: internet (two tabs or two computers).
 *   ?mp=tab in the page address: two tabs of one browser with no network at all (used by automated tests).
 *   ?brokers=ws://host:port[,…]: use these message brokers instead of the public ones (tests, or your own relay).
 */
export async function makeLink() {
  const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
  if (params.get('mp') === 'tab' && typeof BroadcastChannel !== 'undefined') {
    // ?mplink=delay,jitter,loss%  e.g. 80,60,5: a worse link between the two tabs
    const n = (params.get('mplink') || '').split(',').map(Number);
    const bad = n.length === 3 && n.every((v) => Number.isFinite(v) && v >= 0) ? { delay: Math.min(2000, n[0]), jitter: Math.min(2000, n[1]), loss: Math.min(0.9, n[2] / 100) } : null;
    return new TabTransport(bad);
  }
  const net = await import('./internet.js');
  const custom = (params.get('brokers') || '').split(',').map((s) => s.trim()).filter((s) => /^wss?:\/\//.test(s));
  const brokers = custom.length ? custom : net.PUBLIC_BROKERS;
  const native = typeof window !== 'undefined' && window.TyreNet ? new NativeTransport(window.TyreNet) : null;
  const hasWs = typeof WebSocket !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle;
  return new LinkTransport({
    native,
    // ?nortc: never try a direct channel (to test the relayed path)
    internet: hasWs ? () => new net.InternetTransport({ brokers, rtc: !params.has('nortc') }) : null,
    publicAddress: params.has('noip') ? null : () => net.publicAddress(),
    randomCode: net.randomCode,
  });
}

export function createTransport() {
  if (typeof window !== 'undefined' && window.TyreNet) return new NativeTransport(window.TyreNet);
  if (typeof BroadcastChannel !== 'undefined') return new TabTransport();
  return null;
}

/** True when real phone-to-phone play is available (the Android app). */
export function hasNativeLink() { return typeof window !== 'undefined' && !!window.TyreNet; }
