// Tyre Roll: Awhitu — "share a picture" from the result card: the hill as the throw ended, the score, where and with
// which tyre, the run's best moments and any personal best or medal, on one 16:9 picture.
//
//   shareData(result, ctx, top, records, extra) -> what goes on the picture (short, clean text; at most three moments)
//   shareCaption(data)                          -> the message that goes with it
//   shareRoute(win)                             -> 'native' (the app's share sheet), 'web' (Web Share), 'download', or null
//   drawSharePicture(g, data, bg, font)         -> draws on a SHARE_W x SHARE_H 2D canvas; bg: the scene's canvas or null
//   sharePicture(canvas, data, win)             -> Promise of the route used ('native' | 'web' | 'download' | 'none')
//
// On the phone the game runs in a WebView, which has no Web Share: the app's TyreShare bridge
// (tyreroll-android ShareBridge.kt) takes the picture as base64 JPEG and opens Android's share sheet. Nothing here goes
// over the network; the player picks where it goes.

export const SHARE_W = 1200, SHARE_H = 675;
export const MAX_TEXT = 40;
const MEDAL_IDS = new Set(['bronze', 'silver', 'gold']);

const clean = (s, n = MAX_TEXT) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n).trim() : '');
const num = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : 0);

export function shareData(result, ctx, top, records, extra) {
  const r = result && typeof result === 'object' ? result : {};
  const c = ctx && typeof ctx === 'object' ? ctx : {};
  const x = extra && typeof extra === 'object' ? extra : {};
  const lines = Array.isArray(r.lines) ? r.lines : [];
  const moments = [];
  for (const i of Array.isArray(top) ? top : []) {
    if (moments.length >= 3) break;
    const l = Number.isInteger(i) && i >= 0 ? lines[i] : null;
    if (!l || typeof l.label !== 'string') continue;
    moments.push({ label: clean(l.label), value: clean(l.value, 24), points: num(l.points), record: !!(Array.isArray(records) && records[i]) });
  }
  const m = x.medal;
  const medal = m && MEDAL_IDS.has(m.id) ? { id: m.id, letter: clean(m.letter, 1), name: clean(m.name, 12) } : null;
  return {
    total: Math.max(0, num(r.total)),
    headline: clean(r.headline),
    where: [c.daily && c.daily.label ? clean('Daily ' + c.daily.label) : '', clean(c.siteName), clean(c.tyreName)].filter(Boolean).join(' · '),
    daily: c.daily && c.daily.label ? clean(c.daily.label) : '',
    site: clean(c.siteName), tyre: clean(c.tyreName),
    moments,
    stamp: clean(x.stamp),
    medal,
  };
}

export function shareCaption(d) {
  const site = d && d.site ? ` at ${d.site}` : '';
  const tyre = d && d.tyre ? ` with a ${d.tyre[0].toLowerCase()}${d.tyre.slice(1)}` : '';      // ("Car tyre 175/65R14": only the first letter)
  const day = d && d.daily ? `Daily challenge ${d.daily}: ` : '';
  return `${day}${d ? d.total : 0} points${site}${tyre} in Tyre Roll: Awhitu`.slice(0, 300);
}

export function shareRoute(win) {
  if (!win || typeof win !== 'object') return null;
  if (win.TyreShare && typeof win.TyreShare.sharePicture === 'function') return 'native';
  const nav = win.navigator;
  if (nav && typeof nav.share === 'function' && typeof nav.canShare === 'function') return 'web';
  if (nav || win.document) return 'download';
  return null;
}

export function shareFileName(now) {
  const t = typeof now === 'number' && Number.isFinite(now) && now > 0 ? Math.floor(now) : Date.now();
  return `tyre-roll-${t}.jpg`;
}

// ---------------- drawing (browser only) ----------------
const ACCENT = '#ffc21a', ACCENT_2 = '#ff7a00', INK = '#2a1a00';
const MEDAL_FILL = { bronze: '#d08a4a', silver: '#d9dee6', gold: '#ffd23f' };

function fit(g, text, maxW, size, weight, font) {
  let s = size;
  g.font = `${weight} ${s}px ${font}`;
  while (s > 12 && g.measureText(text).width > maxW) { s -= 2; g.font = `${weight} ${s}px ${font}`; }
  return s;
}

function pill(g, x, y, w, h, fill) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, h / 2); else g.rect(x, y, w, h);
  g.fillStyle = fill; g.fill();
}

export function drawSharePicture(g, d, bg, font = 'system-ui, sans-serif') {
  const W = SHARE_W, H = SHARE_H;
  g.save();
  // the hill as the throw ended (cover-fit), or the game's sky if there is no picture of it
  if (bg && bg.width > 0 && bg.height > 0) {
    const k = Math.max(W / bg.width, H / bg.height), bw = bg.width * k, bh = bg.height * k;
    g.drawImage(bg, (W - bw) / 2, (H - bh) / 2, bw, bh);
  } else {
    const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#8ec5e8'); sky.addColorStop(0.62, '#cfe6f2'); sky.addColorStop(0.63, '#6f9a45'); sky.addColorStop(1, '#4e7a2f');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
  }
  // a dark wash under the words so they read over any hill (rule 20: contrast over the scene)
  const wash = g.createLinearGradient(0, 0, W, 0); wash.addColorStop(0, 'rgba(10,14,10,0.86)'); wash.addColorStop(0.55, 'rgba(10,14,10,0.62)'); wash.addColorStop(1, 'rgba(10,14,10,0.30)');
  g.fillStyle = wash; g.fillRect(0, 0, W, H);

  const L = 64;
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.fillStyle = ACCENT; g.font = `900 28px ${font}`;
  g.fillText('TYRE ROLL: AWHITU', L, 78);
  if (d.headline) { g.fillStyle = '#ffffff'; fit(g, d.headline, 520, 44, 900, font); g.fillText(d.headline, L, 150); }
  // the score
  const score = String(d.total);
  fit(g, score, 560, 168, 900, font);
  g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.strokeText(score, L, 320);
  g.fillStyle = ACCENT; g.fillText(score, L, 320);
  g.fillStyle = 'rgba(255,255,255,0.85)'; g.font = `800 30px ${font}`;
  g.fillText('POINTS', L + 6, 362);
  if (d.where) { g.fillStyle = '#ffffff'; fit(g, d.where, 560, 32, 800, font); g.fillText(d.where, L, 420); }
  // the stamp: personal best, and a medal won here (a letter on the coin as well as its colour: never colour alone)
  if (d.stamp || d.medal) {
    const words = [d.stamp, d.medal ? `${d.medal.name} medal` : ''].filter(Boolean).join('  ·  ');
    g.font = `900 30px ${font}`;
    const coin = d.medal ? 52 : 0, w = Math.min(600, g.measureText(words).width + 56 + coin), y = 462;
    const grad = g.createLinearGradient(L, y, L + w, y); grad.addColorStop(0, ACCENT); grad.addColorStop(1, ACCENT_2);
    pill(g, L, y, w, 60, grad);
    if (d.medal) {
      g.beginPath(); g.arc(L + 34, y + 30, 20, 0, Math.PI * 2); g.fillStyle = MEDAL_FILL[d.medal.id] || ACCENT; g.fill();
      g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
      g.fillStyle = INK; g.font = `900 22px ${font}`; g.textAlign = 'center'; g.fillText(d.medal.letter, L + 34, y + 38); g.textAlign = 'left';
    }
    g.fillStyle = INK; fit(g, words, w - 56 - coin, 30, 900, font); g.fillText(words, L + 28 + coin, y + 41);
  }
  // the best moments, down the right
  const R = W - 64, X = 700;
  if (d.moments.length) {
    g.fillStyle = 'rgba(255,255,255,0.75)'; g.font = `900 22px ${font}`;
    g.fillText('BEST MOMENTS', X, 214);
    d.moments.forEach((m, i) => {
      const y = 236 + i * 96;
      g.fillStyle = m.record ? 'rgba(255,194,26,0.24)' : 'rgba(255,255,255,0.10)';
      g.beginPath(); if (g.roundRect) g.roundRect(X - 16, y, R - X + 16, 82, 14); else g.rect(X - 16, y, R - X + 16, 82); g.fill();
      const pts = `${m.points >= 0 ? '+' : ''}${m.points}`;
      g.font = `900 34px ${font}`; const pw = g.measureText(pts).width;
      g.textAlign = 'right'; g.fillStyle = '#ffffff'; g.fillText(pts, R - 16, y + 52); g.textAlign = 'left';
      const lw = R - 16 - pw - 24 - X;
      g.fillStyle = m.record ? ACCENT : '#ffffff'; fit(g, m.label, lw, 30, 900, font); g.fillText(m.label, X, y + 38);
      const sub = [m.record ? '★ RECORD' : '', m.value].filter(Boolean).join('  ');
      if (sub) { g.fillStyle = m.record ? ACCENT : 'rgba(255,255,255,0.78)'; fit(g, sub, lw, 22, 800, font); g.fillText(sub, X, y + 68); }
    });
  }
  g.restore();
}

/** Draws nothing; sends the picture already drawn on `canvas` the best way this device has. */
export async function sharePicture(canvas, d, win = globalThis) {
  const route = shareRoute(win);
  const caption = shareCaption(d), name = shareFileName(Date.now());
  if (route === 'native') {
    const b64 = canvas.toDataURL('image/jpeg', 0.9).replace(/^data:image\/jpeg;base64,/, '');
    return win.TyreShare.sharePicture(b64, caption) ? 'native' : 'none';
  }
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.9));
  if (!blob) return 'none';
  if (route === 'web' && typeof win.File === 'function') {
    const file = new win.File([blob], name, { type: 'image/jpeg' });
    if (win.navigator.canShare({ files: [file] })) {
      try { await win.navigator.share({ files: [file], text: caption }); return 'web'; } catch (e) { if (e && e.name === 'AbortError') return 'web'; }
    }
  }
  if (!win.document || !win.URL) return 'none';
  const a = win.document.createElement('a');
  a.href = win.URL.createObjectURL(blob); a.download = name;
  win.document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => win.URL.revokeObjectURL(a.href), 10000);
  return 'download';
}
