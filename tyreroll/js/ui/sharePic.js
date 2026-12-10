// Tyre Roll: Awhitu — "share a picture" from the result card: a Polaroid (assets/ui/share_polaroid_frame.webp). The
// hill as the throw ended fills the photo, with the headline and the run's best moments on it; the white strip under
// it carries the spot, the score and the distance, and the medal won there as a stamp.
//
//   shareData(result, ctx, top, records, extra) -> what goes on the picture (short, clean text; at most three moments)
//   shareCaption(data)                          -> the message that goes with it
//   shareRoute(win)                             -> 'native' (the app's share sheet), 'web' (Web Share), 'download', or null
//   drawSharePicture(g, data, bg, font, art)    -> draws on a SHARE_W x SHARE_H 2D canvas; bg: the scene's canvas or null;
//                                                  art: { frame, medal } loaded images (either may be missing)
//   sharePicture(canvas, data, win)             -> Promise of the route used ('native' | 'web' | 'download' | 'none')
//
// On the phone the game runs in a WebView, which has no Web Share: the app's TyreShare bridge
// (tyreroll-android ShareBridge.kt) takes the picture as base64 JPEG and opens Android's share sheet. Nothing here goes
// over the network; the player picks where it goes.

export const SHARE_W = 1080, SHARE_H = 1080;
/** The photo window of the Polaroid frame (its transparent middle), and the strip under it, in SHARE_W x SHARE_H px. */
export const PHOTO = { x: 60, y: 60, w: 961, h: 825 }, STRIP = { x: 60, y: 885, w: 961, h: 135 };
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
    distance: Math.max(0, num(r.stats && r.stats.distance)),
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

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
}

export function drawSharePicture(g, d, bg, font = 'system-ui, sans-serif', art = {}) {
  const W = SHARE_W, H = SHARE_H, P = PHOTO, S = STRIP;
  g.save();
  // the card itself (cream), then the photo: the hill as the throw ended, cover-fit into the window
  g.fillStyle = '#f4ecd8'; g.fillRect(0, 0, W, H);
  g.save();
  g.beginPath(); g.rect(P.x, P.y, P.w, P.h); g.clip();
  if (bg && bg.width > 0 && bg.height > 0) {
    const k = Math.max(P.w / bg.width, P.h / bg.height), bw = bg.width * k, bh = bg.height * k;
    g.drawImage(bg, P.x + (P.w - bw) / 2, P.y + (P.h - bh) / 2, bw, bh);
  } else {
    const sky = g.createLinearGradient(0, P.y, 0, P.y + P.h); sky.addColorStop(0, '#8ec5e8'); sky.addColorStop(0.62, '#cfe6f2'); sky.addColorStop(0.63, '#6f9a45'); sky.addColorStop(1, '#4e7a2f');
    g.fillStyle = sky; g.fillRect(P.x, P.y, P.w, P.h);
  }
  // a soft dark wash at the top of the photo so the words on it read over any sky (rule 20)
  const wash = g.createLinearGradient(0, P.y, 0, P.y + 340); wash.addColorStop(0, 'rgba(10,14,10,0.72)'); wash.addColorStop(1, 'rgba(10,14,10,0)');
  g.fillStyle = wash; g.fillRect(P.x, P.y, P.w, 340);
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  const L = P.x + 36;
  g.fillStyle = ACCENT; g.font = `900 26px ${font}`;
  g.fillText('TYRE ROLL: AWHITU', L, P.y + 56);
  if (d.headline) { g.fillStyle = '#ffffff'; fit(g, d.headline, 520, 46, 900, font); g.fillText(d.headline, L, P.y + 112); }
  if (d.stamp) {
    g.font = `900 26px ${font}`;
    const w = Math.min(460, g.measureText(d.stamp).width + 44);
    const grad = g.createLinearGradient(L, 0, L + w, 0); grad.addColorStop(0, ACCENT); grad.addColorStop(1, ACCENT_2);
    pill(g, L, P.y + 136, w, 48, grad);
    g.fillStyle = INK; fit(g, d.stamp, w - 44, 26, 900, font); g.fillText(d.stamp, L + 22, P.y + 169);
  }
  // the best moments, as tags down the right of the photo
  const R = P.x + P.w - 28;
  d.moments.forEach((m, i) => {
    const pts = `${m.points >= 0 ? '+' : ''}${m.points}`;
    g.font = `900 26px ${font}`;
    const label = m.label, lw = Math.min(300, g.measureText(label).width), pw = g.measureText(pts).width;
    const w = lw + pw + 48, y = P.y + 30 + i * 64;
    g.fillStyle = m.record ? 'rgba(255,194,26,0.92)' : 'rgba(20,16,12,0.78)';
    roundRect(g, R - w, y, w, 50, 12); g.fill();
    g.fillStyle = m.record ? INK : '#ffffff';
    fit(g, label, lw, 26, 900, font); g.fillText(label, R - w + 16, y + 34);
    g.font = `900 26px ${font}`; g.textAlign = 'right'; g.fillText(pts, R - 16, y + 34); g.textAlign = 'left';
  });
  g.restore();
  // the frame over the photo's edge
  if (art.frame && art.frame.width > 0) g.drawImage(art.frame, 0, 0, W, H);
  else { g.lineWidth = 12; g.strokeStyle = '#23272a'; g.strokeRect(P.x, P.y, P.w, P.h); }
  // the strip: spot (and tyre) on the left, the score and the distance, the medal stamp on the right
  const stampW = d.medal ? 150 : 0;
  const midX = S.x + 24, top = S.y + 18;
  g.fillStyle = '#23272a';
  const score = `${d.total.toLocaleString('en-NZ')} pts`;
  fit(g, score, S.w - 48 - stampW - 330, 64, 900, font);
  g.fillText(score, midX, top + 62);
  const scoreW = g.measureText(score).width;
  if (d.distance > 0) { g.fillStyle = '#9a4300'; g.font = `900 34px ${font}`; g.fillText(`${d.distance} m`, midX + scoreW + 22, top + 60); }
  const place = [d.daily ? `Daily ${d.daily}` : '', d.site, d.tyre].filter(Boolean).join(' · ');
  if (place) { g.fillStyle = 'rgba(35,39,42,0.82)'; fit(g, place, S.w - 48 - stampW, 30, 800, font); g.fillText(place, midX, top + 104); }
  if (d.medal) {
    const cx = S.x + S.w - 90, cy = S.y + S.h / 2 - 4;
    g.save(); g.translate(cx, cy); g.rotate(-0.12);
    if (art.medal && art.medal.width > 0) g.drawImage(art.medal, -62, -62, 124, 124);
    else { g.beginPath(); g.arc(0, 0, 46, 0, Math.PI * 2); g.fillStyle = MEDAL_FILL[d.medal.id] || ACCENT; g.fill(); }
    // its letter as well as its picture (never colour alone)
    g.beginPath(); g.arc(40, 38, 20, 0, Math.PI * 2); g.fillStyle = '#23272a'; g.fill();
    g.fillStyle = '#ffffff'; g.font = `900 24px ${font}`; g.textAlign = 'center'; g.fillText(d.medal.letter, 40, 47);
    g.restore();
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
