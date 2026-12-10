// The player's settings: a plain object, kept as one small versioned record. No DOM and no three.js in here, so it
// can be tested in Node; the caller hands in the storage (localStorage in the game).
//
// Adding a setting is one line in FIELDS. A record written by an older version is read field by field, so a new
// field simply takes its default; anything that is not a number is ignored rather than used. Only what the player
// chose is stored: see setSetting.

export const SETTINGS_KEY = 'tyreroll.settings';
export const SETTINGS_VERSION = 1;

/** name -> { def, min, max, calm } (calm: the default for a player whose system asks for reduced motion) */
export const FIELDS = {
  shake: { def: 1, min: 0, max: 1, calm: 0 },       // camera shake strength
  music: { def: 1, min: 0, max: 1 },                // music volume (0: off, and then none is made)
  effects: { def: 1, min: 0, max: 1 },              // sound effects volume (the mute button on the title is apart from it)
  ambience: { def: 1, min: 0, max: 1 },             // the breeze, the sea and the sheep
  flashes: { def: 1, min: 0, max: 1, calm: 0.5 },   // how strong a screen flash is (0: none)
  vibration: { def: 1, min: 0, max: 1 },            // how strong the phone's vibration is (0: none)
  motion: { def: 1, min: 0, max: 1, calm: 0 },      // 0: reduced (things appear rather than fly in), 1: full
  textSize: { def: 1, min: 1, max: 1.5 },           // how big the words and buttons are drawn (1, 1.25, 1.5)
  voice: { def: 1, min: 0, max: 1 },                // the announcer's callouts (1: on, 0: off)
};

/**
 * The settings screen, as data: one row per setting, two or three choices each ([label, value]). A stored value
 * between the choices shows as the nearest one (choiceFor).
 */
export const SETTING_ROWS = [
  { field: 'effects', label: 'Sound effects', choices: [['Off', 0], ['Low', 0.5], ['Full', 1]] },
  { field: 'music', label: 'Music', choices: [['Off', 0], ['Low', 0.5], ['Full', 1]] },
  { field: 'ambience', label: 'Wind, sea, sheep', choices: [['Off', 0], ['Low', 0.5], ['Full', 1]] },
  { field: 'voice', label: 'Voice callouts', choices: [['Off', 0], ['On', 1]] },
  { field: 'shake', label: 'Camera shake', choices: [['Off', 0], ['Half', 0.5], ['Full', 1]] },
  { field: 'flashes', label: 'Screen flashes', choices: [['Off', 0], ['Soft', 0.5], ['Full', 1]] },
  { field: 'vibration', label: 'Vibration', choices: [['Off', 0], ['Light', 0.6], ['Full', 1]] },
  { field: 'motion', label: 'Motion', choices: [['Reduced', 0], ['Full', 1]] },
  { field: 'textSize', label: 'Text size', choices: [['Normal', 1], ['Large', 1.25], ['Largest', 1.5]] },
];

/** Which of a row's choices a value shows as: the nearest. */
export function choiceFor(row, v) {
  let best = 0;
  for (let i = 1; i < row.choices.length; i++) if (Math.abs(row.choices[i][1] - v) < Math.abs(row.choices[best][1] - v)) best = i;
  return best;
}

export function defaultSettings(opts) {
  const calm = !!(opts && opts.reducedMotion), s = {};
  for (const k of Object.keys(FIELDS)) s[k] = calm && FIELDS[k].calm != null ? FIELDS[k].calm : FIELDS[k].def;
  return s;
}

/** A value for one field, or the fallback if the value is not a finite number; clamped into the field's range. */
function clean(k, v, fallback) {
  const f = FIELDS[k];
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return v < f.min ? f.min : v > f.max ? f.max : v;
}

/**
 * What the player has chosen, read from storage: only known fields holding a number, clamped. Empty if there is no
 * record, it is not ours, or a newer game wrote it (do not guess at it). Never throws, whatever is in the storage.
 */
function chosen(storage) {
  const out = {};
  let rec = null;
  try { rec = JSON.parse(storage.getItem(SETTINGS_KEY)); } catch (_) { rec = null; }
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return out;
  if (!(rec.v >= 1) || rec.v > SETTINGS_VERSION) return out;
  for (const k of Object.keys(FIELDS)) {
    const v = clean(k, rec[k], undefined);          // (missing, or not a number: not chosen)
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** Read the settings: the defaults (for this phone), with what the player chose on top. Never throws. */
export function loadSettings(storage, opts) {
  return Object.assign(defaultSettings(opts), chosen(storage));
}

/**
 * Change one setting in place and store it. Only settings the player has chosen are stored, so one they never
 * touched keeps following the defaults (a phone that stops asking for reduced motion gets its shake back unless the
 * player set it). Returns the value now in force; a value that is not a number changes and stores nothing.
 */
export function setSetting(storage, settings, name, value) {
  if (!Object.hasOwn(FIELDS, name)) return undefined;
  const v = clean(name, value, undefined);
  if (v === undefined) return settings[name];
  settings[name] = v;
  const rec = chosen(storage);
  rec[name] = v;
  saveSettings(storage, rec);
  return v;
}

/** Store these fields as the player's choices (fields that are missing or not numbers are left out). */
export function saveSettings(storage, fields) {
  const rec = { v: SETTINGS_VERSION };
  for (const k of Object.keys(FIELDS)) {
    const v = fields && Object.hasOwn(fields, k) ? clean(k, fields[k], undefined) : undefined;
    if (v !== undefined) rec[k] = v;
  }
  try { storage.setItem(SETTINGS_KEY, JSON.stringify(rec)); return true; } catch (_) { return false; }     // (private mode, or full)
}

/**
 * A setting given as text (a URL parameter, for checks): the number in range, or undefined if the name is not a
 * setting or the text is not a number. Empty text is not a number: Number('') is 0, which would switch the thing off.
 */
export function settingFromText(name, text) {
  if (!Object.hasOwn(FIELDS, name) || typeof text !== 'string' || text.trim() === '') return undefined;
  return clean(name, Number(text), undefined);
}

// How much the interface can really be enlarged on this screen. The layouts are made for at least 640 x 360 CSS px
// (the smallest phone the game is checked on), so a 915 x 412 phone has room for about 1.14, not 1.5: bigger, and
// the result card's rows land on each other. (The short side is the height in landscape, the width in portrait.)
export const UI_MIN_W = 640, UI_MIN_H = 360;
export function textZoom(want, w, h) {
  const f = FIELDS.textSize;
  const v = Number.isFinite(want) ? Math.max(f.min, Math.min(f.max, want)) : f.def;
  const short = Math.min(w, h), long = Math.max(w, h);
  if (!(short > 0)) return 1;
  return Math.max(1, Math.min(v, short / UI_MIN_H, long / UI_MIN_W));
}
