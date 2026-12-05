// The player's settings: a plain object, kept as one small versioned record. No DOM and no three.js in here, so it
// can be tested in Node; the caller hands in the storage (localStorage in the game).
//
// Adding a setting is one line in FIELDS. A record written by an older version is read field by field, so a new
// field simply takes its default; anything that is not a number in range is replaced by the default rather than used.

export const SETTINGS_KEY = 'tyreroll.settings';
export const SETTINGS_VERSION = 1;

/** name -> { def, min, max, calm } (calm: the default for a player whose system asks for reduced motion) */
export const FIELDS = {
  shake: { def: 1, min: 0, max: 1, calm: 0 },       // camera shake strength
};

export function defaultSettings({ reducedMotion = false } = {}) {
  const s = {};
  for (const k in FIELDS) s[k] = reducedMotion && FIELDS[k].calm != null ? FIELDS[k].calm : FIELDS[k].def;
  return s;
}

/** A value for one field, or its default if the value is not a finite number; clamped into the field's range. */
function clean(k, v, fallback) {
  const f = FIELDS[k];
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return v < f.min ? f.min : v > f.max ? f.max : v;
}

/** Read the settings; never throws, whatever is in the storage. */
export function loadSettings(storage, opts = {}) {
  const s = defaultSettings(opts);
  let rec = null;
  try { rec = JSON.parse(storage.getItem(SETTINGS_KEY)); } catch (_) { rec = null; }
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return s;
  if (!(rec.v >= 1) || rec.v > SETTINGS_VERSION) return s;        // (written by a newer game: do not guess at it)
  for (const k in FIELDS) if (k in rec) s[k] = clean(k, rec[k], s[k]);
  return s;
}

/** Change one setting in place and store the lot. Returns the value that was actually set. */
export function setSetting(storage, settings, name, value) {
  if (!(name in FIELDS)) return undefined;
  settings[name] = clean(name, value, settings[name]);
  saveSettings(storage, settings);
  return settings[name];
}

export function saveSettings(storage, settings) {
  const rec = { v: SETTINGS_VERSION };
  for (const k in FIELDS) rec[k] = clean(k, settings[k], FIELDS[k].def);
  try { storage.setItem(SETTINGS_KEY, JSON.stringify(rec)); return true; } catch (_) { return false; }     // (private mode, or full)
}
