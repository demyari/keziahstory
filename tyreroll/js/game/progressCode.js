// Tyre Roll: Awhitu — what the game keeps on the phone, a code that carries it to another phone, and starting again.
//
//   PROGRESS_KEYS   scores, medals, credits, cosmetics, the first-run count: what "Reset progress" erases
//   SETTING_KEYS    the player's choices (sound, effects, graphics, throw style): kept by a reset, carried by a code
//   LOCAL_KEYS      this phone only: never in a code, never erased by a reset (the other phone's Wi-Fi address,
//                   the diagnostics' live mode)
//   makeCode(store) -> 'TR1-....'         store: { getItem(k) } (localStorage in the game)
//   readCode(text)  -> { ok: true, data: { key: string } } | { ok: false, why }
//   applyCode(store, data)                 replaces progress and settings with the code's (store.setItem / removeItem)
//   resetProgress(store)                   erases PROGRESS_KEYS
//
// A code is TR1- + base64url of {"v":1,"d":{key:value}} + '.' + an 8-digit check of that text, so a code cut short
// or mistyped is caught before anything is written. Everything read from a code is checked: only known keys, only
// strings, and no more than MAX_CODE characters in all.

export const PROGRESS_KEYS = ['tyreroll.best.v1', 'tyreroll.wallet.v1', 'tyreroll.lineBests', 'tyreroll.selection.v1',
  'tyreroll.throws', 'tyreroll.thrownOnce', 'tyreroll.learn', 'tyreroll.throw.v1', 'tyreroll.daily.v1', 'tyreroll.goals.v1', 'tyreroll.progress.v1',
  'tyreroll_career_v3'];
export const SETTING_KEYS = ['tyreroll.settings', 'tyreroll.muted', 'tyreroll.flickMode', 'tyreroll.aim', 'tyreroll.mp.turns', 'tyreroll.rampLevel', 'tyreroll.slingshot'];
// (the graphics level belongs to this phone's hardware: a fast phone's level would crash a slow one)
export const LOCAL_KEYS = ['tyreroll.mp.lastIp', 'tyreroll.diag.live', 'tyreroll.gfx', 'tyreroll.gfxChosen'];
export const MAX_CODE = 400000;
const CARRIED = new Set([...PROGRESS_KEYS, ...SETTING_KEYS]);
const PREFIX = 'TR1-';

function check(s) {
  // FNV-1a, 32 bits, as 8 hex digits
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
function toB64url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(s) {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '==='.slice((b.length + 3) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

export function makeCode(store) {
  const d = {};
  for (const k of CARRIED) {
    let v = null;
    try { v = store.getItem(k); } catch (_) { v = null; }
    if (typeof v === 'string') d[k] = v;
  }
  const body = toB64url(JSON.stringify({ v: 1, d }));
  return PREFIX + body + '.' + check(body);
}

export function readCode(text) {
  const s = String(text == null ? '' : text).replace(/\s+/g, '');
  if (!s) return { ok: false, why: 'Paste a code first' };
  if (s.length > MAX_CODE) return { ok: false, why: 'That is far too long to be a progress code' };
  if (!s.startsWith(PREFIX)) return { ok: false, why: 'That is not a Tyre Roll progress code (they start TR1-)' };
  const dot = s.lastIndexOf('.');
  if (dot < PREFIX.length) return { ok: false, why: 'The end of the code is missing' };
  const body = s.slice(PREFIX.length, dot), sum = s.slice(dot + 1);
  if (!/^[A-Za-z0-9_-]+$/.test(body) || check(body) !== sum.toLowerCase()) return { ok: false, why: 'The code is not complete or has a typo: copy it again' };
  let obj;
  try { obj = JSON.parse(fromB64url(body)); } catch (_) { return { ok: false, why: 'The code is damaged' }; }
  if (!obj || typeof obj !== 'object' || obj.v !== 1 || !obj.d || typeof obj.d !== 'object' || Array.isArray(obj.d)) return { ok: false, why: 'The code is from a newer version of the game' };
  const data = {};
  for (const [k, v] of Object.entries(obj.d)) {
    if (!CARRIED.has(k)) continue;                         // (unknown keys are dropped, never written)
    if (typeof v !== 'string') return { ok: false, why: 'The code is damaged' };
    data[k] = v;
  }
  return { ok: true, data };
}

// All or nothing: if a write fails (storage full), what was there is put back and the error is passed on.
export function applyCode(store, data) {
  const old = new Map();
  for (const k of CARRIED) old.set(k, store.getItem(k));
  try {
    for (const k of CARRIED) {
      if (Object.prototype.hasOwnProperty.call(data, k)) store.setItem(k, data[k]);
      else store.removeItem(k);
    }
  } catch (e) {
    for (const [k, v] of old) { try { if (v === null) store.removeItem(k); else store.setItem(k, v); } catch (_) {} }
    throw e;
  }
}

export function resetProgress(store) {
  for (const k of PROGRESS_KEYS) { try { store.removeItem(k); } catch (_) {} }
}
