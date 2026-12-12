// A minimal MQTT 3.1.1 client over WebSocket: connect, subscribe, publish (QoS 0), keep-alive. Nothing else.
// Used only to pass small messages between two players over the internet through a public message broker
// (see internet.js). Works in browsers, the Android WebView and Node 22+ (global WebSocket).
//
//   const c = new MqttClient('wss://broker.example:8884/mqtt')
//   c.onMessage = (topic, bytes) => {};  c.onClose = () => {}
//   await c.connect();  await c.subscribe('some/topic');  c.publish('some/topic', bytes);  c.close()

const enc = new TextEncoder(), dec = new TextDecoder();

function varint(n) {
  const out = [];
  do { let b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 0x80; out.push(b); } while (n > 0);
  return out;
}
function str(s) { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; }
function packet(type, ...parts) {
  let len = 0;
  for (const p of parts) len += p.length;
  const head = [type, ...varint(len)];
  const out = new Uint8Array(head.length + len);
  out.set(head, 0);
  let o = head.length;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export function randomId(n = 16) {
  const a = '0123456789abcdefghijklmnopqrstuvwxyz';
  let s = '';
  const r = new Uint8Array(n);
  (globalThis.crypto || { getRandomValues: (x) => { for (let i = 0; i < x.length; i++) x[i] = Math.random() * 256; return x; } }).getRandomValues(r);
  for (let i = 0; i < n; i++) s += a[r[i] % a.length];
  return s;
}

export class MqttClient {
  constructor(url, { clientId = 'c' + randomId(18), keepAlive = 20, WebSocketImpl = globalThis.WebSocket } = {}) {
    this.url = url; this.clientId = clientId; this.keepAlive = keepAlive; this.WS = WebSocketImpl;
    this.ws = null; this.connected = false;
    this.onMessage = null; this.onClose = null;
    this._buf = new Uint8Array(0);
    this._pid = 1; this._subs = new Map(); this._ping = null; this._lastRx = 0;
  }

  connect(timeoutMs = 7000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (why) => { if (!settled) { settled = true; clearTimeout(timer); this._drop(); reject(new Error(why)); } };
      const timer = setTimeout(() => fail('timed out'), timeoutMs);
      let ws;
      try { ws = new this.WS(this.url, 'mqtt'); } catch (e) { fail(String(e && e.message || e)); return; }
      this.ws = ws;
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => {
        // CONNECT: protocol "MQTT" level 4, clean session, keep-alive, client id
        ws.send(packet(0x10, str('MQTT'), [4, 0x02, this.keepAlive >> 8, this.keepAlive & 255], str(this.clientId)));
      };
      ws.onmessage = (ev) => {
        if (typeof ev.data === 'string') return;
        this._lastRx = Date.now();
        this._feed(new Uint8Array(ev.data), (type, body) => {
          if (type === 2) {                                   // CONNACK
            if (body[1] !== 0) { fail('broker refused the connection (' + body[1] + ')'); return; }
            if (!settled) {
              settled = true; clearTimeout(timer);
              this.connected = true;
              this._ping = setInterval(() => this._keepAlive(), Math.max(5, this.keepAlive / 2) * 1000);
              resolve();
            }
          } else this._handle(type, body);
        });
      };
      ws.onerror = () => fail('could not connect');
      ws.onclose = () => { if (!settled) fail('closed'); else this._closed(); };
    });
  }

  subscribe(topic, timeoutMs = 6000) {
    return new Promise((resolve, reject) => {
      if (!this.connected) { reject(new Error('not connected')); return; }
      const id = this._pid = (this._pid % 65535) + 1;
      const timer = setTimeout(() => { this._subs.delete(id); reject(new Error('subscribe timed out')); }, timeoutMs);
      this._subs.set(id, { resolve: () => { clearTimeout(timer); resolve(); }, reject: (e) => { clearTimeout(timer); reject(e); } });
      this._send(packet(0x82, [id >> 8, id & 255], str(topic), [0]));
    });
  }

  /** QoS 0: fire and forget. payload: Uint8Array or string. */
  publish(topic, payload) {
    if (!this.connected) return false;
    const body = typeof payload === 'string' ? enc.encode(payload) : payload;
    return this._send(packet(0x30, str(topic), body));
  }

  close() {
    if (this.connected) this._send(new Uint8Array([0xe0, 0]));
    this._drop();
  }

  // ---- internals
  _send(bytes) { try { if (this.ws && this.ws.readyState === 1) { this.ws.send(bytes); return true; } } catch (e) { /* dropped */ } return false; }

  _keepAlive() {
    if (!this.connected) return;
    // nothing heard for well over a keep-alive period (the broker answers every ping): the connection is dead
    if (Date.now() - this._lastRx > this.keepAlive * 1600) { this._closed(); return; }
    this._send(new Uint8Array([0xc0, 0]));
  }

  /**
   * Is this connection really alive right now? (After the app was in the background a socket can look open but be
   * dead.) Sends a ping; if nothing at all arrives within timeoutMs the connection is closed, which fires onClose.
   */
  check(timeoutMs = 4000) {
    if (!this.connected) return;
    const before = this._lastRx;
    if (!this._send(new Uint8Array([0xc0, 0]))) { this._closed(); return; }
    setTimeout(() => { if (this.connected && this._lastRx === before) this._closed(); }, timeoutMs);
  }

  /** Split the byte stream into packets (a WebSocket message normally holds exactly one, but need not). */
  _feed(chunk, each) {
    let buf = this._buf;
    if (buf.length) { const m = new Uint8Array(buf.length + chunk.length); m.set(buf); m.set(chunk, buf.length); buf = m; } else buf = chunk;
    let o = 0;
    while (buf.length - o >= 2) {
      let len = 0, mul = 1, i = o + 1, ok = false;
      for (; i < buf.length && i < o + 5; i++) { len += (buf[i] & 127) * mul; mul *= 128; if (!(buf[i] & 128)) { ok = true; i++; break; } }
      if (!ok || buf.length - i < len) break;
      each(buf[o] >> 4, buf.subarray(i, i + len));
      o = i + len;
    }
    this._buf = o < buf.length ? buf.slice(o) : new Uint8Array(0);
  }

  _handle(type, body) {
    if (type === 3) {                                         // PUBLISH (QoS 0 as we only subscribe at 0)
      const tl = (body[0] << 8) | body[1];
      const topic = dec.decode(body.subarray(2, 2 + tl));
      if (this.onMessage) try { this.onMessage(topic, body.slice(2 + tl)); } catch (e) { console.error(e); }
    } else if (type === 9) {                                  // SUBACK
      const id = (body[0] << 8) | body[1], p = this._subs.get(id);
      if (p) { this._subs.delete(id); if (body[2] === 0x80) p.reject(new Error('subscribe refused')); else p.resolve(); }
    }                                                         // PINGRESP (13) and anything else: nothing to do
  }

  _drop() {
    this.connected = false;
    clearInterval(this._ping); this._ping = null;
    const ws = this.ws; this.ws = null;
    if (ws) { ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null; try { ws.close(); } catch (e) { /* ignore */ } }
    for (const p of this._subs.values()) p.reject(new Error('closed'));
    this._subs.clear();
  }

  _closed() {
    const was = this.connected;
    this._drop();
    if (was && this.onClose) try { this.onClose(); } catch (e) { console.error(e); }
  }
}
