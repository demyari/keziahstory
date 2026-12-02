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
  constructor() { super(); this.kind = 'tab'; this.ch = null; this.role = null; this.id = Math.random().toString(36).slice(2); this.peer = null; }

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

  send(obj) { if (this.open && this.ch) this.ch.postMessage({ k: 'msg', from: this.id, to: this.peer, d: obj }); }

  close() {
    clearTimeout(this._knock);
    if (this.ch) { try { if (this.peer) this.ch.postMessage({ k: 'fin', from: this.id }); this.ch.close(); } catch (e) { /* ignore */ } }
    this.ch = null; this.peer = null; this.open = false;
  }
}

export function createTransport() {
  if (typeof window !== 'undefined' && window.TyreNet) return new NativeTransport(window.TyreNet);
  if (typeof BroadcastChannel !== 'undefined') return new TabTransport();
  return null;
}

/** True when real phone-to-phone play is available (the Android app). */
export function hasNativeLink() { return typeof window !== 'undefined' && !!window.TyreNet; }
