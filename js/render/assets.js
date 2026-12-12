// Texture loader for the files listed in tyreroll/assets/manifest.json (textures, normal maps, skies, sprites).
//
// Everything here loads from the game's own folder (the APK serves the same files from its assets), never from the
// network. Image textures come in two kinds:
//   'albedo' – colour, UI and sprite pictures (WebP or PNG): SRGBColorSpace.
//   'normal' – tangent-space normal map (*_normal.webp): NoColorSpace (the data is not a colour).
// Both get the manifest's wrapS / wrapT, mipmaps, and anisotropy min(4, the GPU's max).
//
// Every load resolves, never rejects: when there is no DOM (node --test), when the file is missing or fails to
// decode, the caller gets a small procedural DataTexture instead (flat colour for albedo, a flat +Z normal for a
// normal map), so a material always has something valid in its slot and the game still runs.
import * as THREE from '../../vendor/three.module.min.js';

/** Base URL of tyreroll/ (the game's folder), resolved from this file so it works from any page, the APK and Node. */
export const GAME_BASE = new URL('../../', import.meta.url);
/** Base URL of tyreroll/assets/. */
export const ASSET_BASE = new URL('assets/', GAME_BASE);

/** Anisotropy is never more than this, whatever the GPU offers (fill rate on a mid-range phone). */
export const MAX_ANISOTROPY = 4;

/** True where images can be decoded into textures (a browser or WebView), false under Node. */
export const CAN_LOAD_IMAGES = typeof window !== 'undefined' && typeof document !== 'undefined'
  && typeof document.createElementNS === 'function' && typeof Image !== 'undefined';

const KINDS = ['albedo', 'normal'];
const WRAPS = { RepeatWrapping: THREE.RepeatWrapping, ClampToEdgeWrapping: THREE.ClampToEdgeWrapping, MirroredRepeatWrapping: THREE.MirroredRepeatWrapping };
let maxAnisotropy = 1;
let loader = null;
let imageLoader = null; // setImageLoader: url -> Promise<THREE.Texture>, replaces TextureLoader (checks, tests)
let manifest = null;           // assets/manifest.json once read
let manifestP = null;          // ... and the promise of it
const fallbacks = new Map();
const loaded = new Map();      // cache key -> Promise<THREE.Texture>
const textures = new Set();    // every texture given image settings, so configureAssets can update anisotropy

/**
 * Read assets/manifest.json (once; later calls share the promise). Resolves to the manifest, or to null where there
 * is no window (node --test) or the file cannot be read: everything then falls back to the procedural stand-ins.
 */
export function loadManifest() {
  if (manifestP) return manifestP;
  if (typeof window === 'undefined' || typeof fetch !== 'function') return (manifestP = Promise.resolve(manifest));
  manifestP = fetch(new URL('assets/manifest.json', GAME_BASE).href)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
    .then((m) => (manifest = m))
    .catch((err) => { console.warn(`assets: no manifest (${err.message}); using flat stand-ins`); return null; });
  return manifestP;
}

/** Use this manifest object instead of reading the file (tests, checks). Clears the texture cache. */
export function useManifest(m) {
  manifest = m || null;
  manifestP = Promise.resolve(manifest);
  loaded.clear();
}

/** The manifest as read so far (null until loadManifest resolves, and always null under Node unless useManifest). */
export function getManifest() { return manifest; }

/**
 * The loading entry for a manifest id: a texture set (`textures.<id>`, kind 'albedo' or 'normal') or a sprite
 * (`sprites.<id>`, albedo only). Returns { kind, url (from the game folder), wrapS, wrapT } or null.
 */
export function manifestEntry(id, kind = 'albedo', m = manifest) {
  if (!m) return null;
  const t = m.textures && Object.hasOwn(m.textures, id) ? m.textures[id] : null;
  if (t && typeof t[kind] === 'string') return { kind, url: t[kind], wrapS: t.wrapS, wrapT: t.wrapT };
  const sp = m.sprites && Object.hasOwn(m.sprites, id) ? m.sprites[id] : null;
  if (sp && kind === 'albedo' && typeof sp.path === 'string') return { kind, url: sp.path, wrapS: 'ClampToEdgeWrapping', wrapT: 'ClampToEdgeWrapping' };
  return null;
}

/** Tell the loader which renderer it feeds: anisotropy is capped to what that GPU supports. Safe to call again. */
export function configureAssets(renderer) {
  const max = renderer?.capabilities?.getMaxAnisotropy?.();
  maxAnisotropy = Number.isFinite(max) && max >= 1 ? Math.min(MAX_ANISOTROPY, max) : 1;
  for (const t of textures) { t.anisotropy = maxAnisotropy; t.needsUpdate = true; }
}

/**
 * Replace how image files become textures: fn(absoluteUrl) -> Promise<THREE.Texture>. For scripted checks and
 * tests; it also lets loads run where there is no DOM. Pass null to go back to THREE.TextureLoader.
 */
export function setImageLoader(fn) {
  imageLoader = typeof fn === 'function' ? fn : null;
  loaded.clear();
}

/** Anisotropy applied to loaded textures: min(4, the renderer's max), or 1 before configureAssets. */
export function textureAnisotropy() { return maxAnisotropy; }

/** Resolve a path to an absolute URL: 'assets/...' (as the manifest writes them) from the game folder, else from assets/. */
export function assetUrl(path) { return new URL(path, /^assets\//.test(path) ? GAME_BASE : ASSET_BASE).href; }

function checkKind(kind) {
  if (!KINDS.includes(kind)) throw new Error(`assets: unknown texture kind "${kind}"`);
}

const wrapOf = (w) => (typeof w === 'number' ? w : WRAPS[w] ?? THREE.RepeatWrapping);

/**
 * Apply the settings for a texture kind to an image texture: colour space (sRGB for colour, none for a normal map),
 * wrapping (the manifest's wrapS / wrapT; repeat when not given), trilinear mipmaps and anisotropy. Returns the texture.
 */
export function applyTextureSettings(tex, kind, { wrapS, wrapT, repeat } = {}) {
  checkKind(kind);
  tex.colorSpace = kind === 'albedo' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrapOf(wrapS); tex.wrapT = wrapOf(wrapT);
  if (repeat) tex.repeat.set(repeat[0], repeat[1]);
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  textures.add(tex);
  return tex;
}

/**
 * A 1 x 1 procedural stand-in, shared per kind and colour (do not dispose it). Albedo: the given colour (default
 * mid grey). Normal: (0.5, 0.5, 1), a flat surface, so lighting is unchanged.
 */
export function fallbackTexture(kind, color) {
  checkKind(kind);
  if (!Number.isFinite(color)) color = 0x808080;
  const key = kind === 'normal' ? 'normal' : 'albedo:' + (color >>> 0);
  let tex = fallbacks.get(key);
  if (tex) return tex;
  const px = kind === 'normal'
    ? new Uint8Array([128, 128, 255, 255])
    : new Uint8Array([color >> 16 & 255, color >> 8 & 255, color & 255, 255]);
  tex = new THREE.DataTexture(px, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = kind === 'albedo' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.userData.fallback = true;
  tex.needsUpdate = true;
  fallbacks.set(key, tex);
  return tex;
}

function checkEntry(e) {
  if (!e || typeof e.url !== 'string') throw new Error(`assets: bad texture entry ${JSON.stringify(e)}`);
  checkKind(e.kind);
  return e;
}

function fallbackFor(e) {
  return fallbackTexture(e.kind, e.fallback);
}

function loadImage(url) {
  if (imageLoader) return imageLoader(url);
  loader ??= new THREE.TextureLoader();
  return new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
}

function loadEntry(e) {
  if (!CAN_LOAD_IMAGES && !imageLoader) return Promise.resolve(fallbackFor(e));
  const url = assetUrl(e.url);
  const key = [e.kind, e.wrapS, e.wrapT, e.repeat ? e.repeat.join('x') : '', url].join('|');
  let p = loaded.get(key);
  if (p) return p;
  p = Promise.resolve()
    .then(() => loadImage(url))
    .then((tex) => { applyTextureSettings(tex, e.kind, e); tex.userData.shared = true; return tex; })      // (render/dispose.js keeps it)
    .catch((err) => {
      console.warn(`assets: could not load ${e.url} (${err?.message ?? 'error'}), using a flat stand-in`);
      if (loaded.get(key) === p) loaded.delete(key);
      return fallbackFor(e);
    });
  loaded.set(key, p);
  return p;
}

/**
 * Load a texture: by manifest id (`loadTexture('grass', 'normal')`, `loadTexture('fx_dust_puff')`) or by an entry
 * object { kind, url, wrapS?, wrapT?, repeat?, fallback? }. Resolves to the loaded texture, or to the procedural
 * fallback (tex.userData.fallback === true) when there is no DOM, no manifest, or the file fails. Never rejects.
 * An id the manifest does not have is a bug: it is reported with console.error (a capture fails on it).
 *
 * Loads of the same file and settings share ONE texture object: never dispose a texture from here while another
 * material may use it, and never dispose a fallback. Anisotropy follows configureAssets, before or after the load.
 */
export function loadTexture(idOrEntry, kind = 'albedo') {
  if (typeof idOrEntry !== 'string') return loadEntry(checkEntry(idOrEntry));
  checkKind(kind);
  return loadManifest().then((m) => {
    const e = manifestEntry(idOrEntry, kind, m);
    if (e) return loadEntry(e);
    if (m) console.error(`assets: manifest.json has no ${kind} "${idOrEntry}"`);
    return fallbackTexture(kind);
  });
}

/**
 * Put a texture into a material slot ('map', 'normalMap', ...): the fallback goes in at once (so the shader is
 * built with the slot in use and never recompiles), the real texture replaces it when it arrives, unless a later
 * loadInto for the same slot came first. Resolves to whichever texture is in the slot.
 */
export function loadInto(material, slot, idOrEntry, kind = 'albedo') {
  const k = typeof idOrEntry === 'string' ? kind : checkEntry(idOrEntry).kind;
  checkKind(k);
  const had = !!material[slot];
  material[slot] = typeof idOrEntry === 'string' ? fallbackTexture(k) : fallbackFor(idOrEntry);
  if (!had) material.needsUpdate = true;
  // Only the latest request for this slot may fill it: an earlier, slower load must not overwrite a later one.
  const pending = (material.userData.assetLoads ??= {});
  const token = (pending[slot] = (pending[slot] ?? 0) + 1);
  return loadTexture(idOrEntry, k).then((tex) => {
    if (pending[slot] === token) material[slot] = tex;
    return material[slot];
  });
}

const means = new WeakMap();
/**
 * A loaded picture's average colour, in linear RGB [r, g, b] (0..1), worked out once on a small canvas. Null for a
 * fallback, with no DOM, or if the picture cannot be read. Used to take only the detail of a photo (photo / average).
 */
export function averageColour(tex) {
  if (!tex || tex.userData?.fallback || !tex.image || typeof document === 'undefined') return null;
  if (means.has(tex)) return means.get(tex);
  let out = null;
  try {
    const N = 16, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(tex.image, 0, 0, N, N);
    const px = g.getImageData(0, 0, N, N).data;
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const sum = [0, 0, 0];
    for (let i = 0; i < px.length; i += 4) { sum[0] += lin(px[i]); sum[1] += lin(px[i + 1]); sum[2] += lin(px[i + 2]); }
    const n = px.length / 4;
    out = sum.map((v) => Math.max(1e-3, v / n));
  } catch (e) { out = null; }
  means.set(tex, out);
  return out;
}
