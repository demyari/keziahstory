// Diagnostics: what the game says about itself, on the phone, in words a person can read out.
//   const diag = new Diag({ root, getSnapshot, onTestSound })
//   diag.show() / diag.hide() / diag.handleBack() -> bool
//   diag.setLive(on)     a one-line readout that stays on while playing (remembered)
//   diag.tick()          call every frame; it only does anything twice a second
// diagRows(snapshot) is the wording, kept apart from the page so it can be tested without one.
import { el, ensureUiRoot, storeGet, storeSet } from './dom.js';
import { VERSION, BUILD } from '../version.js';

const LIVE_KEY = 'tyreroll.diag.live';
const GFX = ['best', 'medium', 'lightest'];
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '?');

/** One line for the corner of the screen while playing. */
export function diagLine(s) {
  if (!s) return '';
  const p = s.perf || {}, r = s.render || {}, a = s.audio || {};
  let out = `${num(p.fps)} fps · worst ${num(p.worstMs)} ms · ${num(r.calls)} draws · sound ${a.state || 'none'}`;
  if (a.dropped) out += ` (${a.dropped} lost)`;
  const mp = s.mp;
  if (mp && mp.active) {
    const po = mp.playout || {};
    out += ` · ${mp.mode || 'link'} ${num(po.delayMs)} ms behind`;
    if (po.starvedFrames) out += `, waited ${po.starvedFrames}`;
  }
  return out;
}

/** The whole panel as sections of [label, value, warn?] rows. warn marks a value worth telling the developer about. */
export function diagRows(s) {
  if (!s) return [];
  const out = [];
  const p = s.perf || {}, r = s.render || {}, a = s.audio || null, mp = s.mp || null;
  out.push({ title: 'Picture', rows: [
    ['Game version', `${VERSION} (build ${BUILD})`],
    ['Frames a second', `${num(p.fps)} (worst frame lately ${num(p.worstMs)} ms)`, p.fps < 40],
    ['Game work each frame', `${num(p.updateMs, 1)} ms`, p.updateMs > 8],
    ['Sending the picture to the chip', `${num(p.renderMs, 1)} ms`, p.renderMs > 10],
    ['Draw calls / triangles', `${num(r.calls)} / ${num(r.triangles)}`],
    ['Detail level', `${GFX[s.gfx] || s.gfx}${p.gfxAuto === false ? ' (fixed)' : ''}`],
    ['Picture size', r.canvas ? `${r.canvas[0]} x ${r.canvas[1]} (x${num(r.dpr, 2)})` : '?'],
    ['Graphics chip', r.gl || '?'],
    ['3D library', `three.js r${s.three}`],
    ...(s.shaders ? [['Shader changes', s.shaders.failed && s.shaders.failed.length ? `${s.shaders.failed.length} FAILED: ${s.shaders.failed.join('; ').slice(0, 200)}` : `${s.shaders.patched || 0} applied`, !!(s.shaders.failed && s.shaders.failed.length)]] : []),
  ] });
  if (a) {
    out.push({ title: 'Sound', rows: [
      ['Sound engine', a.ok ? a.state : 'not available', !a.ok || (a.state !== 'running' && !a.muted)],
      ['Muted', a.muted ? 'yes' : 'no'],
      ['Sounds played / late / lost', `${a.played || 0} / ${a.late || 0} / ${a.dropped || 0}`, a.dropped > 0],
      ...(a.bank ? [
        ['Sounds kept in memory', !a.bank.can ? 'this phone cannot (played the slow way)' : `${a.bank.ready} (${a.bank.mb} MB, ${a.bank.busy ? 'still making' : `${a.bank.ms} ms to make`})${a.bank.failed ? `, ${a.bank.failed} FAILED` : ''}`, !a.bank.can || a.bank.failed > 0],
        ['Played the slow way / folded together / too far / cut short', `${a.live || 0} / ${a.merged || 0} / ${a.culled || 0} / ${a.stolen || 0}`],
        ['Sounds at once', `${a.voices || 0} of ${a.maxVoices || 0}`],
      ] : []),
      ...(s.music ? musicRows(s.music) : []),
      ['Restarts / failed restarts', `${a.resumes || 0} / ${a.resumeFails || 0}`, a.resumeFails > 0],
      ['Errors', a.errors ? `${a.errors}: ${String(a.lastError || '').slice(0, 80)}` : 'none', a.errors > 0],
      ['Delay to the speaker', a.outputLatencyMs == null ? 'not reported' : `${a.outputLatencyMs} ms`],
      ['Sample rate', `${a.sampleRate || '?'} Hz`],
    ] });
  }
  if (mp && mp.active) {
    const po = mp.playout || {}, ev = mp.events || {}, link = mp.link || {}, net = link.net || null, rtc = net && net.rtc;
    const rows = [
      ['Link', ({ lan: 'same Wi-Fi', direct: 'straight between the phones', relay: 'relayed through the game service' })[mp.mode] || mp.mode || 'two tabs', mp.mode === 'relay'],
      // (taking turns it is a recording: being behind is how it manages to play everything, so it is not a fault)
      po.recording ? ['Their picture is a recording, behind by', `${num(po.behindMs)} ms (it means to keep ${num(po.delayMs)})`, po.behindMs > 5000]
        : ['Their picture is behind by', `${num(po.delayMs)} ms`, po.delayMs > 400],
      ['Updates received / late / repeated / unusable', `${po.received || 0} / ${po.late || 0} / ${po.duplicate || 0} / ${po.refused || 0}`, po.refused > 0],
      ['Unevenness of the link', `${num(po.jitterMs)} ms (worst lately ${num(po.peakLateMs)} ms)`, po.peakLateMs > 300],
      ['Frames spent waiting for an update', `${po.starvedFrames || 0} of ${po.frames || 0}`, po.frames > 300 && po.starvedFrames > po.frames * 0.05],
      ...(po.recording ? [['Times the recording waited for the link / updates it could not keep', `${po.holds || 0} / ${po.lost || 0}`, po.lost > 0]] : []),
      ['Their events received / played / too late', `${ev.received || 0} / ${ev.played || 0} / ${ev.dropped || 0}`, ev.dropped > 0],
      // (turned away: not usable, or a thud that made way in a full queue. lost: something that had to happen did not get in)
      ['Their events turned away / lost', `${ev.refused || 0} / ${ev.lost || 0}`, ev.lost > 0],
    ];
    rows.push(['Messages in another version of the game / from another round', `${mp.wrongVersion || 0} / ${mp.stale || 0}`, mp.wrongVersion > 0]);
    // taking turns: what their tyre touched and broke, as this phone was told it
    const ps = mp.props;
    if (ps && (ps.contacts || ps.told || ps.refused || ps.sent)) rows.push(['Their hits on the hill felt / things broken / refused', `${ps.contacts || 0} / ${ps.told || 0} / ${ps.refused || 0}`, ps.refused > 0]);
    if (rtc) {
      rows.push(['Direct link', `${rtc.state}${rtc.reason ? ': ' + rtc.reason : ''} (try ${rtc.attempt})`, rtc.state === 'failed']);
      rows.push(['Game service connections', `${net.brokers} of ${net.brokersTotal}`, net.brokers === 0]);
    }
    out.push({ title: 'Two players', rows });
  }
  const run = s.run;
  out.push({ title: 'Game', rows: [
    ['Screen', String(s.state)],
    ['Spot / deal', `${s.site || 'none'} / ${s.seed == null ? 'none' : s.seed}`],
    ...(run ? [['Tyre', `${num(run.speed * 3.6)} km/h, ${num(run.distance)} m, on ${run.ground || 'nothing'}`]] : []),
  ] });
  return out;
}

/** Everything, as text to paste into a message. */
export function diagText(s) {
  return diagRows(s).map((sec) => `${sec.title}\n` + sec.rows.map((r) => `  ${r[0]}: ${r[1]}${r[2] ? '  <-- look at this' : ''}`).join('\n')).join('\n');
}

/** The music: what is playing, what it cost to make, and anything that went wrong. */
function musicRows(m) {
  if (!(m.volume > 0)) return [['Music', 'off (none is made)']];
  const tune = m.tune === 'roll' ? 'the roll tune' : m.tune === 'menu' ? 'the waiting tune' : 'none';
  return [
    ['Music', `${m.volume >= 0.75 ? 'full' : 'half'} · ${tune}${m.layers ? `, layers ${m.layers}` : ''}${m.tune === 'roll' ? `, excitement ${m.level}, speed x${m.rate}` : ''}`],
    ['Music kept in memory', `${m.ready} of ${m.of} (${m.mb} MB, ${m.busy ? 'still making' : `${m.renderMs} ms to make`}, longest hold-up ${m.setupMs} ms)${m.failed ? `, ${m.failed} FAILED` : ''}`, m.failed > 0],
    ['Music starts / stingers / not ready / joined late', `${m.starts || 0} / ${m.stings || 0} / ${m.missed || 0} / ${m.joined || 0}`],
    ...(m.errors ? [['Music errors', `${m.errors}: ${String(m.lastError || '').slice(0, 80)}`, true]] : []),
  ];
}

export class Diag {
  constructor({ root = null, getSnapshot = () => null, onTestSound = () => {} } = {}) {
    this.root = root || ensureUiRoot();
    this.getSnapshot = getSnapshot; this.onTestSound = onTestSound;
    this.visible = false; this.live = storeGet(LIVE_KEY, false) === true;
    this._last = 0;
    this.body = el('div.tr-diag-body');
    this.liveBtn = el('button.tr-btn.tr-btn-ghost', { type: 'button', 'aria-pressed': 'false', onclick: () => this.setLive(!this.live) }, '');
    this.copyBtn = el('button.tr-btn.tr-btn-ghost', { type: 'button', onclick: () => this._copy() }, 'Copy');
    this.panel = el('section.tr-diag', { hidden: true, role: 'dialog', 'aria-label': 'Diagnostics' },
      el('div.tr-panel.tr-diag-card', {},
        el('h2.tr-lobby-title', { text: 'Diagnostics' }),
        this.body,
        el('div.tr-diag-actions', {},
          el('button.tr-btn.tr-btn-primary', { type: 'button', onclick: () => { try { this.onTestSound(); } catch (e) { console.error(e); } this._last = 0; } }, 'Test sound'),
          this.liveBtn, this.copyBtn,
          el('button.tr-btn.tr-btn-ghost', { type: 'button', onclick: () => this.hide() }, 'Close'))));
    this.line = el('div.tr-diag-line', { hidden: true, 'aria-hidden': 'true' });
    this.root.append(this.panel, this.line);
    this.setLive(this.live);
  }

  show() { this.visible = true; this.panel.hidden = false; this._last = 0; this.tick(); }
  hide() { this.visible = false; this.panel.hidden = true; }
  handleBack() { if (!this.visible) return false; this.hide(); return true; }

  setLive(on) {
    this.live = !!on;
    storeSet(LIVE_KEY, this.live);
    this.line.hidden = !this.live;
    this.liveBtn.textContent = this.live ? 'Readout while playing: on' : 'Readout while playing: off';
    this.liveBtn.setAttribute('aria-pressed', String(this.live));
    this._last = 0;
  }

  /** Every frame; redraws twice a second, and only what is on screen. */
  tick(now = (typeof performance !== 'undefined' ? performance.now() : Date.now())) {
    if (!this.visible && !this.live) return;
    if (now - this._last < 500) return;
    this._last = now;
    const s = this.getSnapshot();
    if (this.live) this.line.textContent = diagLine(s);
    if (!this.visible) return;
    const kids = [];
    for (const sec of diagRows(s)) {
      kids.push(el('h3.tr-diag-h', { text: sec.title }));
      for (const [label, value, warn] of sec.rows) {
        // (a warning is marked with a symbol and a word as well as a colour)
        kids.push(el('div.tr-diag-row', { class: warn ? 'is-warn' : '' }, el('span.tr-diag-k', { text: label }), el('span.tr-diag-v', { text: (warn ? '⚠ ' : '') + value })));
      }
    }
    this.body.replaceChildren(...kids);
  }

  _copy() {
    const text = diagText(this.getSnapshot());
    const done = (ok) => { this.copyBtn.textContent = ok ? 'Copied' : 'Could not copy'; setTimeout(() => { this.copyBtn.textContent = 'Copy'; }, 1500); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => done(true), () => done(this._copyOld(text)));
      else done(this._copyOld(text));
    } catch (e) { done(false); }
  }

  _copyOld(text) {
    try {
      const t = el('textarea', { style: { position: 'fixed', opacity: '0' } }); t.value = text;
      document.body.appendChild(t); t.select();
      const ok = document.execCommand('copy'); t.remove();
      return ok;
    } catch (e) { return false; }
  }
}
