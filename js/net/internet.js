// Two players over the internet, with no router set-up.
//
// A home router drops incoming connections nobody asked for, so two phones on different networks cannot
// simply connect to each other's IP address. What this does instead:
//   1. Both players connect OUT to a public message broker (MQTT over WebSocket; no account) and meet in a
//      "room" named after the address the host shares (normally the host's public IP address).
//   2. Through that room they swap the details WebRTC needs and try to open a direct, phone-to-phone data
//      channel (WebRTC punches through most home routers).
//   3. If a direct channel opens, the game talks over it. If it cannot (some mobile networks never allow it),
//      the game simply keeps passing its messages through the broker. Either way it works.
// Everything sent through the broker is encrypted with a key made from the shared address, and the room name
// is a hash of it, so the broker's operator and other users see neither the address nor the messages.
//
//   const t = new InternetTransport({ brokers? })
//   t.onOpen / t.onMessage / t.onClose as transport.js;  t.onMode = ('direct' | 'relay') => {}
//   await t.host(code)   -> { code, brokers: n }       await t.join(code)      t.send(obj)   t.close()
//   await publicAddress() -> '203.0.113.7' | null      (this device's public IPv4, asked of a STUN server)
import { MqttClient, randomId } from './mqtt.js';

export const PUBLIC_BROKERS = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];
export const STUN_SERVERS = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478', 'stun:stun1.l.google.com:19302'];

const enc = new TextEncoder(), dec = new TextDecoder();
const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || null;

export function normaliseCode(code) { return String(code || '').trim().toLowerCase().replace(/\s+/g, ''); }

/** A code to share when the public IP cannot be found: six digits, easy to read out. */
const AHEAD_MAX = 256;      // how far ahead of the next expected number a must-arrive message may be

export function randomCode() {
  const r = new Uint32Array(1);
  (globalThis.crypto || { getRandomValues: (x) => { x[0] = Math.random() * 2 ** 32; return x; } }).getRandomValues(r);
  return String(100000 + (r[0] % 900000));
}

async function sha256(text) {
  const s = subtle();
  if (!s) throw new Error('no crypto');
  return new Uint8Array(await s.digest('SHA-256', enc.encode(text)));
}
const hex = (bytes, n) => Array.from(bytes.subarray(0, n), (b) => b.toString(16).padStart(2, '0')).join('');

/** Room name (a hash: says nothing about the address) and the AES key for everything sent through the broker. */
export async function roomFor(code) {
  const c = normaliseCode(code);
  const topic = 'r1/' + hex(await sha256('room\n' + c), 14);
  const key = await subtle().importKey('raw', await sha256('key\n' + c), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  return { topic, key };
}

async function seal(key, obj) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return out;
}
async function unseal(key, bytes) {
  if (bytes.length < 13) return null;
  try {
    const pt = await subtle().decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, key, bytes.subarray(12));
    const obj = JSON.parse(dec.decode(pt));
    return obj && typeof obj === 'object' ? obj : null;
  } catch (e) { return null; }      // not for this room, or garbage
}

/** This device's public IPv4 address as the internet sees it (via STUN), or null if it cannot be found. */
export function publicAddress(timeoutMs = 3500, servers = STUN_SERVERS) {
  return new Promise((resolve) => {
    const PC = globalThis.RTCPeerConnection;
    if (!PC) { resolve(null); return; }
    let pc, done = false;
    const finish = (ip) => { if (done) return; done = true; clearTimeout(timer); try { pc && pc.close(); } catch (e) { /* ignore */ } resolve(ip); };
    const timer = setTimeout(() => finish(null), timeoutMs);
    try {
      pc = new PC({ iceServers: [{ urls: servers }] });
      pc.createDataChannel('x');
      pc.onicecandidate = (ev) => {
        if (!ev.candidate) { finish(null); return; }
        const c = ev.candidate.candidate || '';
        // "candidate:… 1 udp … 203.0.113.7 54321 typ srflx …": the server-reflexive address is the public one
        const m = / (\d{1,3}(?:\.\d{1,3}){3}) \d+ typ srflx/.exec(c);
        if (m) finish(m[1]);
      };
      pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(() => finish(null));
    } catch (e) { finish(null); }
  });
}

export class InternetTransport {
  constructor({ brokers = PUBLIC_BROKERS, stun = STUN_SERVERS, rtc = true, debug = null } = {}) {
    this.kind = 'internet';
    this.debug = debug;                // optional (what, detail) => {} trace, for tools/check-internet-link.mjs
    this.brokers = brokers; this.stun = stun; this.useRtc = rtc;
    this.onOpen = null; this.onMessage = null; this.onClose = null; this.onMode = null;
    this.onStatus = null;              // ({ connected, total }) how many message brokers are connected right now
    this.open = false; this.mode = 'relay';
    this.role = null; this.id = randomId(12); this.peer = null;
    this.clients = [];                 // connected MqttClient, in broker order (null where one failed)
    this.room = null; this.inbox = ''; this.outbox = '';
    this.seq = 0; this.seen = new Set(); this.seenOrder = [];
    this.peerVia = new Set();          // broker indexes the other player's messages have arrived through
    this.pc = null; this.dc = null;
    this.sdc = null;                   // the second direct channel: positions only, never waits for a lost packet
    // the direct link: which attempt this is, how far it got and why it failed (shown in the diagnostics panel)
    this.rtc = { attempt: 0, fails: 0, state: rtc ? 'not started' : 'off', reason: '', skipped: 0 };
    this._rtcTimer = null; this._rtcAgain = null; this._offer = null; this._answer = null; this._myIce = [];
    this._knock = null; this._closed = false; this._pendingJoin = null; this._ice = [];
    // encryption is asynchronous: these chains keep messages in the order they were sent and received
    this._outChain = Promise.resolve(); this._inChain = Promise.resolve();
    this._retry = []; this._retryDelay = [];
    // The brokers deliver "at most once": a message can go missing. The other tyre's position does not matter (the
    // next one replaces it), but game events (ready, thrown, stopped…) must arrive, once and in order. Those are
    // numbered, acknowledged and re-sent until acknowledged.
    this._rid = 0; this._pending = new Map(); this._expect = 1; this._held = new Map(); this._resend = null;
    this.maxTries = 40;          // re-sends of one must-arrive message, half a second apart, before the game is given up
  }

  get relayed() { return this.mode !== 'direct'; }

  /** For the diagnostics panel and tests: plain data, nothing secret. */
  report() {
    const st = (c) => (c ? c.readyState : 'none');
    return {
      kind: 'internet', mode: this.mode, role: this.role, open: this.open,
      brokers: this.clients.filter(Boolean).length, brokersTotal: this.brokers.length,
      rtc: { ...this.rtc, game: st(this.dc), state2: st(this.sdc), ice: this.pc ? this.pc.iceConnectionState : 'none' },
      pending: this._pending.size,
    };
  }

  // ------------------------------------------------------------------ public
  async host(code) {
    this.role = 'host';
    await this._enter(code);
    return { code: normaliseCode(code), brokers: this.clients.filter(Boolean).length };
  }

  async join(code, timeoutMs = 45000) {
    this.role = 'join';
    await this._enter(code);
    // The first broker to connect is knocked on at once, so the host may already have answered while the other
    // brokers were still connecting: then we are in.
    if (this.open) return undefined;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pendingJoin = null; clearInterval(this._knock);
        const n = this.clients.filter(Boolean).length;
        reject(new Error(n ? `nobody answered at that address (game service reached: ${n} of ${this.brokers.length})` : 'lost the connection to the game service'));
        this.close();
      }, timeoutMs);
      this._pendingJoin = { resolve: () => { clearTimeout(timer); resolve(); }, cancel: () => { clearTimeout(timer); reject(new Error('cancelled')); } };
      const knock = () => { if (!this.open && !this._closed) this._publish({ k: 'syn' }, true); };
      knock();
      this._knock = setInterval(knock, 900);
    });
  }

  send(obj) {
    if (!this.open) return;
    if (obj && obj.t === 's') {
      // positions: the next one replaces this one, so it is never queued and never re-sent
      const sdc = this.sdc;
      if (sdc && sdc.readyState === 'open') {
        if (sdc.bufferedAmount > 16384) { this.rtc.skipped++; return; }
        try { sdc.send(JSON.stringify(obj)); return; } catch (e) { /* fall through to the relay */ }
      }
      this._publish({ k: 'g', d: obj }, false);
      return;
    }
    if (obj && obj.t === 'p') {             // keep-alives: disposable too
      if (!this._direct({ k: 'g', d: obj })) this._publish({ k: 'g', d: obj }, false);
      return;
    }
    // Everything else must get there, once and in order, whichever path it takes and even if the path changes on
    // the way: it is numbered, kept until the other side says it has it, and said again until then.
    const r = ++this._rid;
    this._pending.set(r, { d: obj, tries: 0 });
    if (!this._direct({ k: 'g', d: obj, r })) this._publish({ k: 'g', d: obj, r }, true);
    if (!this._resend) this._resend = setInterval(() => this._resendPending(), 500);
  }

  /** Write to the direct link if there is one. Returns false if there is not (or it would not take it). */
  _direct(msg) {
    const dc = this.dc;
    if (!dc || dc.readyState !== 'open') return false;
    try { dc.send(JSON.stringify(msg)); return true; } catch (e) { return false; }
  }

  _resendPending() {
    if (this._closed || !this._pending.size) { clearInterval(this._resend); this._resend = null; return; }
    for (const [r, p] of this._pending) {
      // 20 s without an answer. Forgetting the message quietly would leave the other side waiting for its number for
      // ever, with everything after it held back: the game is over, and says so.
      if (++p.tries > this.maxTries) { this._fail('the other player is not answering'); return; }
      // not acknowledged in half a second: say it again, down the direct link and (it may have died quietly) the relay
      this._direct({ k: 'g', d: p.d, r });
      this._publish({ k: 'g', d: p.d, r }, true);
    }
  }

  /** A numbered game message arrived: acknowledge it, and hand messages on strictly in order, each once. */
  _reliableIn(m, direct = false) {
    // (numbered far ahead of anything a real sender could have outstanding: not acknowledged, not kept)
    if (m.r > this._expect + AHEAD_MAX) return;
    if (!(direct && this._direct({ k: 'ga', r: m.r }))) this._publish({ k: 'ga', r: m.r }, true);
    if (m.r < this._expect || this._held.has(m.r)) return;             // a repeat
    this._held.set(m.r, m.d);
    while (this._held.has(this._expect)) {
      const d = this._held.get(this._expect);
      this._held.delete(this._expect);
      this._expect++;
      this._deliver(d);
    }
  }

  close() {
    if (this._closed) return;
    if (this.open) this._publish({ k: 'fin' }, true);
    this._closed = true; this.open = false;
    clearInterval(this._knock);
    clearInterval(this._resend); this._resend = null;
    for (const t of this._retry) clearTimeout(t);
    if (this._pendingJoin && this._pendingJoin.cancel) { this._pendingJoin.cancel(); this._pendingJoin = null; }
    this._dropRtc();
    // give the goodbye a moment to leave before the sockets close
    const cs = this.clients; this.clients = [];
    setTimeout(() => { for (const c of cs) if (c) c.close(); }, 150);
  }

  // ------------------------------------------------------------------ room
  async _enter(code) {
    if (!subtle()) throw new Error('this device cannot do encrypted internet play');
    this.room = await roomFor(code);
    this.inbox = `${this.room.topic}/${this.role === 'host' ? 'h' : 'j'}`;
    this.outbox = `${this.room.topic}/${this.role === 'host' ? 'j' : 'h'}`;
    // connect to every broker that answers; one is enough. The rest are retried in the background.
    this.clients = this.brokers.map(() => null);
    await Promise.all(this.brokers.map((url, i) => this._connectBroker(i)));
    if (this._closed) throw new Error('closed');
    if (!this.clients.some(Boolean)) {
      for (const t of this._retry) clearTimeout(t);
      throw new Error('could not reach the internet game service (no connection?)');
    }
  }

  /** (Re)connect one broker and listen on our inbox there. On failure, or if it drops later, it is tried again. */
  async _connectBroker(i) {
    if (this._closed || this.clients[i]) return;
    const c = new MqttClient(this.brokers[i]);
    try {
      await c.connect();
      c.onMessage = (topic, bytes) => { if (topic === this.inbox) this._inChain = this._inChain.then(() => this._incoming(bytes, i)).catch(() => {}); };
      c.onClose = () => this._brokerLost(i);
      await c.subscribe(this.inbox);
      if (this._closed || this.clients[i]) { c.onClose = null; c.close(); return; }
      this.clients[i] = c;
      if (this.debug) this.debug('broker up', String(i));
      this._retryDelay[i] = 0;
      this._status();
      // back in touch: a joiner still looking knocks again straight away
      if (this.role === 'join' && !this.open) this._publish({ k: 'syn' }, true);
    } catch (e) {
      if (this.debug) this.debug('broker failed', `${i}: ${e && e.message || e}`);
      c.onClose = null; c.close();
      this._scheduleRetry(i);
    }
  }

  _scheduleRetry(i) {
    if (this._closed) return;
    const d = this._retryDelay[i] = Math.min(8000, (this._retryDelay[i] || 800) * 1.6);
    clearTimeout(this._retry[i]);
    this._retry[i] = setTimeout(() => this._connectBroker(i), d);
  }

  _brokerLost(i) {
    if (this.clients[i]) { this.clients[i].onClose = null; this.clients[i] = null; }
    if (this.debug) this.debug('broker lost', String(i));
    this.peerVia.delete(i);
    this._status();
    this._scheduleRetry(i);        // keep trying for as long as the game is on
  }

  _status() {
    if (this.onStatus) try { this.onStatus({ connected: this.clients.filter(Boolean).length, total: this.brokers.length }); } catch (e) { console.error(e); }
  }

  /**
   * Call when the app comes back to the foreground: connections that died while it was away are found and
   * replaced straight away instead of at the next keep-alive.
   */
  poke() {
    if (this._closed) return;
    this.clients.forEach((c, i) => {
      if (c) c.check(3500);
      else { this._retryDelay[i] = 0; clearTimeout(this._retry[i]); this._connectBroker(i); }
    });
    if (this.role === 'join' && !this.open) this._publish({ k: 'syn' }, true);
  }

  /** Send through the broker(s). Hand-shakes go through all of them; game traffic through one the other side is on. */
  _publish(msg, all) {
    if (!this.room) return;
    const full = { f: this.id, t: this.peer, n: ++this.seq, ...msg };
    const clients = this.clients;      // as they are now: close() empties the list before the goodbye is sealed
    this._outChain = this._outChain.then(() => seal(this.room.key, full)).then((bytes) => {
      let via = -1;
      if (!all) for (let i = 0; i < clients.length; i++) if (clients[i] && this.peerVia.has(i)) { via = i; break; }
      const sent = [];
      for (let i = 0; i < clients.length; i++) {
        const c = clients[i];
        if (c && (via < 0 || via === i)) sent.push(c.publish(this.outbox, bytes) ? i : `${i}!`);
      }
      if (this.debug) this.debug('tx ' + msg.k, `n=${full.n} via [${sent.join(',')}]`);
    }).catch(() => {});
  }

  async _incoming(bytes, brokerIndex) {
    const m = await unseal(this.room.key, bytes);
    if (this.debug) this.debug('rx ' + (m ? m.k : 'undecodable'), `broker ${brokerIndex}${m ? ` n=${m.n} from ${m.f === this.id ? 'MYSELF' : m.f.slice(0, 4)} to ${m.t ? (m.t === this.id ? 'me' : m.t.slice(0, 4)) : 'anyone'}` : ''}`);
    if (!m || this._closed || typeof m.f !== 'string' || m.f === this.id) return;
    // the same message may arrive through more than one broker
    const tag = m.f + ':' + m.n;
    if (this.seen.has(tag)) return;
    this.seen.add(tag); this.seenOrder.push(tag);
    if (this.seenOrder.length > 600) this.seen.delete(this.seenOrder.shift());

    if (this.role === 'host') {
      if (m.k === 'syn') {
        // answer anyone knocking while free (or the player we already have, whose 'est' may have been lost)
        if (!this.peer || this.peer === m.f) this._publishTo(m.f, { k: 'ack' });
        return;
      }
      // 'est' completes the hand-shake; a game message addressed to us does too, in case the 'est' itself was lost
      if ((m.k === 'est' || m.k === 'g') && m.t === this.id && !this.peer) {
        this.peer = m.f; this.peerVia.add(brokerIndex);
        this._opened();
        this._startRtc();
        if (m.k === 'est') { this._publish({ k: 'ok' }, true); return; }
      }
      // the joiner repeats 'est' until it hears 'ok' (either may have been lost on the way)
      if (m.k === 'est' && m.f === this.peer) { this._publish({ k: 'ok' }, true); return; }
    } else if (m.k === 'ack' && m.t === this.id && !this.peer) {
      this.peer = m.f; this.peerVia.add(brokerIndex);
      clearInterval(this._knock);
      this._publish({ k: 'est' }, true);
      let tries = 0;
      this._knock = setInterval(() => { if (this._closed || this._estOk || ++tries > 40) clearInterval(this._knock); else this._publish({ k: 'est' }, true); }, 600);
      this._opened();
      if (this._pendingJoin) { this._pendingJoin.resolve(); this._pendingJoin = null; }
      return;
    }
    if (m.f !== this.peer || m.t !== this.id) return;
    this.peerVia.add(brokerIndex);
    if (m.k !== 'ack') this._estOk = true;   // anything else from the other side means the hand-shake got through
    if (m.k === 'g') { if (m.r === undefined) this._deliver(m.d); else if (Number.isInteger(m.r) && m.r > 0) this._reliableIn(m); }   // (a number that is not one: dropped)
    else if (m.k === 'ga') this._pending.delete(m.r);
    else if (m.k === 'rtc') this._onRtc(m.d);
    else if (m.k === 'ack' || m.k === 'est') { /* repeats of the hand-shake */ }
    else if (m.k === 'fin') this._fail('the other player left');
  }

  _publishTo(target, msg) {
    const keep = this.peer; this.peer = target;
    this._publish(msg, true);
    this.peer = keep;
  }

  _opened() {
    if (this.open) return;
    this.open = true;
    if (this.onOpen) try { this.onOpen('internet'); } catch (e) { console.error(e); }
  }

  _deliver(obj) {
    if (obj && typeof obj === 'object' && this.onMessage) try { this.onMessage(obj); } catch (e) { console.error(e); }
  }

  _fail(reason) {
    if (this._closed) return;
    const was = this.open;
    this._closed = true; this.open = false;
    clearInterval(this._knock);
    clearInterval(this._resend); this._resend = null;
    for (const t of this._retry) clearTimeout(t);
    this._dropRtc();
    for (const c of this.clients) if (c) c.close();
    this.clients = [];
    if (was && this.onClose) try { this.onClose(reason); } catch (e) { console.error(e); }
  }

  // ------------------------------------------------------------------ direct channel (WebRTC)
  _setMode(mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    if (this.onMode) try { this.onMode(mode); } catch (e) { console.error(e); }
  }

  _makePc() {
    const PC = globalThis.RTCPeerConnection;
    if (!PC || !this.useRtc) { this.rtc.state = 'unavailable'; this.rtc.reason = PC ? 'switched off' : 'this device has no WebRTC'; return null; }
    try {
      const pc = new PC({ iceServers: [{ urls: this.stun }] });
      const a = this.rtc.attempt;
      // the set-up messages go through every broker (one lost message used to leave the game relayed for good)
      this._myIce = [];
      pc.onicecandidate = (ev) => {
        if (!ev.candidate || this.pc !== pc) return;
        const ice = ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate;
        if (this._myIce.length < 24) this._myIce.push(ice);      // kept, to be said again until the link is up (see _rtcRepeat)
        this._publish({ k: 'rtc', d: { a, ice } }, true);
      };
      pc.onconnectionstatechange = () => {
        if (this.pc !== pc) return;
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this._rtcLost('the phones could not reach each other directly (' + pc.connectionState + ')', pc);
        // "disconnected" can mend itself; one that has not after 4 s is treated as lost (the relay is better than nothing)
        else if (pc.connectionState === 'disconnected') setTimeout(() => { if (this.pc === pc && pc.connectionState === 'disconnected') this._rtcLost('the direct link went quiet', pc); }, 4000);
      };
      this.pc = pc;
      return pc;
    } catch (e) { this.rtc.state = 'unavailable'; this.rtc.reason = String(e && e.message || e); return null; }
  }

  /** Both channels are agreed by number on both sides, so neither depends on a message arriving to exist. */
  _channels(pc) {
    this._wire(pc, pc.createDataChannel('game', { ordered: true, negotiated: true, id: 0 }));
    const sdc = pc.createDataChannel('state', { ordered: false, maxRetransmits: 0, negotiated: true, id: 1 });
    this.sdc = sdc;
    sdc.onclose = () => { if (this.sdc === sdc) this.sdc = null; };
    sdc.onerror = () => {};
    sdc.onmessage = (ev) => {
      if (this.sdc !== sdc || typeof ev.data !== 'string') return;
      let obj = null;
      try { obj = JSON.parse(ev.data); } catch (e) { return; }
      if (obj && obj.t === 's') this._deliver(obj);       // positions only on this channel
    };
  }

  _wire(pc, dc) {
    this.dc = dc;
    dc.onopen = () => {
      if (this.dc !== dc) return;                    // a link that was given up on: it must not come back to life
      this.rtc.state = 'connected'; this.rtc.reason = ''; this.rtc.fails = 0;
      clearInterval(this._rtcTimer); clearTimeout(this._rtcAgain);
      this._setMode('direct');
    };
    dc.onclose = () => { if (this.dc === dc) this._rtcLost('the direct link closed', pc); };
    dc.onerror = () => {};
    dc.onmessage = (ev) => {
      if (this.dc !== dc || typeof ev.data !== 'string') return;
      let m = null;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (!m || typeof m !== 'object') return;
      if (m.k === 'g') { if (m.r === undefined) this._deliver(m.d); else if (Number.isInteger(m.r) && m.r > 0) this._reliableIn(m, true); }
      else if (m.k === 'ga') this._pending.delete(m.r);
    };
  }

  /**
   * The direct link (the one made with pc) failed or dropped: close it, carry on through the relay, and (host) try
   * again a few times. Reports about a link that has already been replaced or given up on are ignored, so one drop
   * is one failure however many ways the browser announces it.
   */
  _rtcLost(reason, pc) {
    if (this._closed || !pc || this.pc !== pc) return;
    // tell the other phone, whose browser may take half a minute to notice by itself and would send positions into
    // the dead link until then
    this._publish({ k: 'rtc', d: { a: this.rtc.attempt, lost: 1 } }, true);
    this._dropRtc();                                 // nothing more is written to it; what it never delivered is re-sent
    this.rtc.state = 'failed'; this.rtc.reason = reason;
    if (this.debug) this.debug('rtc lost', reason);
    if (this.role !== 'host' || !this.open) return;
    // four tries in a row, counted from the last time it worked (a link that drops once a minute is still worth having)
    this.rtc.fails++;
    if (this.rtc.fails <= 4) this._rtcAgain = setTimeout(() => this._startRtc(), 1500 * this.rtc.fails);
    else this.rtc.reason = reason + '; gave up after 4 tries';
  }

  /** Host side: offer a direct link. The relay keeps working while (and whether or not) this succeeds. */
  _startRtc() {
    if (this._closed || this.role !== 'host') return;
    this._dropRtc();
    this.rtc.attempt++; this.rtc.state = 'offering'; this.rtc.reason = '';
    const attempt = this.rtc.attempt;
    const pc = this._makePc();
    if (!pc) return;
    try {
      this._channels(pc);
      pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => {
        if (this.pc !== pc) return;
        this._offer = { a: attempt, sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } };
        this._publish({ k: 'rtc', d: this._offer }, true);
      }).catch((e) => this._rtcLost('could not make an offer: ' + (e && e.message || e), pc));
    } catch (e) { this._rtcLost('could not start: ' + (e && e.message || e), pc); return; }
    // The offer is repeated until it is answered; an attempt that has not connected in 15 s is abandoned.
    let n = 0;
    this._rtcTimer = setInterval(() => {
      if (this._closed || this.pc !== pc || this.mode === 'direct') { clearInterval(this._rtcTimer); return; }
      n++;
      if (n <= 6) this._rtcRepeat(pc, this._offer, !pc.remoteDescription);
      if (n >= 10) { clearInterval(this._rtcTimer); this._rtcLost(pc.remoteDescription ? 'answered, but no path between the phones was found' : 'the other phone did not answer the offer', pc); }
    }, 1500);
  }

  /**
   * Say the set-up again: the brokers lose messages, and one lost address used to cost a whole 15 s attempt.
   * The description only while it is unanswered; the addresses (ICE candidates) every time. Repeats are harmless.
   */
  _rtcRepeat(pc, desc, withDesc) {
    if (this.pc !== pc || !desc) return;
    if (withDesc) this._publish({ k: 'rtc', d: desc }, true);
    for (const ice of this._myIce) this._publish({ k: 'rtc', d: { a: desc.a, ice } }, true);
  }

  _onRtc(d) {
    if (!d || typeof d !== 'object') return;
    // (from the network: the attempt number must be a small whole number, or a wild one would shut out every later offer)
    if (!Number.isInteger(d.a) || d.a < 1 || d.a > this.rtc.attempt + 64) return;
    const a = d.a;
    if (d.lost) { if (a === this.rtc.attempt && this.pc) this._rtcLost('the other phone lost the direct link', this.pc); return; }
    try {
      if (d.sdp && d.sdp.type === 'offer' && this.role === 'join') {
        if (typeof d.sdp.sdp !== 'string' || d.sdp.sdp.length > 20000) return;
        // a repeat of the offer we already answered: our answer was lost on the way, send it again
        if (a === this.rtc.attempt && this._answer) { this._publish({ k: 'rtc', d: this._answer }, true); return; }
        if (a < this.rtc.attempt) return;                 // an old attempt
        this._dropRtc();
        this.rtc.attempt = a; this.rtc.state = 'answering'; this.rtc.reason = '';
        const pc = this._makePc();
        if (!pc) return;
        this._channels(pc);
        pc.setRemoteDescription(d.sdp).then(() => pc.createAnswer()).then((ans) => pc.setLocalDescription(ans)).then(() => {
          if (this.pc !== pc) return;
          this._answer = { a, sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } };
          this._publish({ k: 'rtc', d: this._answer }, true);
          for (const c of this._ice.splice(0)) if (c.a === a) pc.addIceCandidate(c.ice).catch(() => {});
          // until the link is up, say the answer and our addresses again a few times (the host ignores repeats)
          let n = 0;
          clearInterval(this._rtcTimer);
          this._rtcTimer = setInterval(() => {
            if (this._closed || this.pc !== pc || this.mode === 'direct' || ++n > 6) { clearInterval(this._rtcTimer); return; }
            this._rtcRepeat(pc, this._answer, true);
          }, 1500);
        }).catch((e) => this._rtcLost('could not answer: ' + (e && e.message || e), pc));
      } else if (d.sdp && d.sdp.type === 'answer' && this.role === 'host' && this.pc) {
        if (a !== this.rtc.attempt || this.pc.remoteDescription || typeof d.sdp.sdp !== 'string' || d.sdp.sdp.length > 20000) return;
        const pc = this.pc;
        pc.setRemoteDescription(d.sdp).then(() => { for (const c of this._ice.splice(0)) if (c.a === a) pc.addIceCandidate(c.ice).catch(() => {}); })
          .catch((e) => this._rtcLost('could not use the answer: ' + (e && e.message || e), pc));
      } else if (d.ice && typeof d.ice === 'object') {
        if (a < this.rtc.attempt) return;                 // left over from an attempt that was dropped
        if (this.pc && this.pc.remoteDescription && a === this.rtc.attempt) this.pc.addIceCandidate(d.ice).catch(() => {});
        else if (this._ice.length < 64) this._ice.push({ a, ice: d.ice });
      }
    } catch (e) { this.rtc.state = 'failed'; this.rtc.reason = String(e && e.message || e); }
  }

  _dropRtc() {
    const dc = this.dc, pc = this.pc, sdc = this.sdc;
    this.dc = null; this.pc = null; this.sdc = null; this._offer = null; this._answer = null;
    clearInterval(this._rtcTimer); clearTimeout(this._rtcAgain);
    try { if (sdc) { sdc.onclose = null; sdc.close(); } } catch (e) { /* ignore */ }
    try { if (dc) { dc.onclose = null; dc.close(); } } catch (e) { /* ignore */ }
    try { if (pc) pc.close(); } catch (e) { /* ignore */ }
    this._myIce = [];
    if (this._closed) this.mode = 'relay'; else this._setMode('relay');      // (says so only if it was direct)
  }
}
