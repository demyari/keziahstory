// Asset manifest and texture loader for files shipped under tyreroll/assets/.
//
// Everything here loads from the game's own folder (the APK serves the same files from its assets), never from the
// network. Image textures come in two kinds:
//   'albedo' – colour (WebP or PNG): SRGBColorSpace, RepeatWrapping, mipmaps, anisotropy up to the renderer's max.
//   'normal' – tangent-space normal map: NoColorSpace (the data is not a colour), otherwise the same.
//
// Every load resolves, never rejects: when there is no DOM (node --test), when the file is missing or fails to
// decode, the caller gets a small procedural DataTexture instead (flat colour for albedo, a flat +Z normal for a
// normal map), so a material always has something valid in its slot and the game still runs.
import * as THREE from '../../vendor/three.module.min.js';

/** Base URL of tyreroll/assets/, resolved from this file so it works from any page and in Node. */
export const ASSET_BASE = new URL('../../assets/', import.meta.url);

/**
 * The manifest: id -> { kind: 'albedo'|'normal', url (relative to assets/), repeat?: [u, v], fallback?: 0xRRGGBB }.
 * `fallback` is the flat colour used for an albedo when the file cannot be loaded. Add an entry here (and the file's
 * licence to CREDITS.md) when a texture is committed under assets/textures/.
 */
export const TEXTURES = Object.freeze({});

/** True where images can be decoded into textures (a browser or WebView), false under Node. */
export const CAN_LOAD_IMAGES = typeof document !== 'undefined' && typeof document.createElementNS === 'function'
  && typeof Image !== 'undefined';

const KINDS = ['albedo', 'normal'];
let maxAnisotropy = 1;
let loader = null;
let imageLoader = null; // setImageLoader: url -> Promise<THREE.Texture>, replaces TextureLoader (checks, tests)
const fallbacks = new Map();
const loaded = new Map();      // cache key -> Promise<THREE.Texture>
const textures = new Set();    // every texture given image settings, so configureAssets can update anisotropy

/** Tell the loader which renderer it feeds: anisotropy is capped to what that GPU supports. Safe to call again. */
export function configureAssets(renderer) {
  const max = renderer?.capabilities?.getMaxAnisotropy?.();
  maxAnisotropy = Number.isFinite(max) && max >= 1 ? max : 1;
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

/** Anisotropy currently applied to loaded textures (the renderer's max, or 1 before configureAssets). */
export function textureAnisotropy() { return maxAnisotropy; }

/** Resolve a path under assets/ to an absolute URL string. */
export function assetUrl(path) { return new URL(path, ASSET_BASE).href; }

function checkKind(kind) {
  if (!KINDS.includes(kind)) throw new Error(`assets: unknown texture kind "${kind}"`);
}

function applyRepeat(tex, repeat) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (repeat) tex.repeat.set(repeat[0], repeat[1]);
}

/**
 * Apply the settings for a texture kind to an image texture: colour space, repeat wrapping, trilinear mipmaps and
 * anisotropy. Returns the texture.
 */
export function applyTextureSettings(tex, kind, repeat) {
  checkKind(kind);
  tex.colorSpace = kind === 'albedo' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  applyRepeat(tex, repeat);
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

function entryFor(idOrEntry) {
  const e = typeof idOrEntry === 'string' ? TEXTURES[idOrEntry] : idOrEntry;
  if (!e || typeof e.url !== 'string') throw new Error(`assets: no texture entry for ${JSON.stringify(idOrEntry)}`);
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

/**
 * Load a texture by manifest id or by an entry object. Resolves to the loaded texture, or to the procedural
 * fallback (tex.userData.fallback === true) when there is no DOM or the file fails. Never rejects.
 *
 * Loads of the same URL, kind and repeat share ONE texture object: never dispose a texture from here while another
 * material may use it, and never dispose a fallback. Anisotropy follows configureAssets, before or after the load.
 */
export function loadTexture(idOrEntry) {
  const e = entryFor(idOrEntry);
  if (!CAN_LOAD_IMAGES && !imageLoader) return Promise.resolve(fallbackFor(e));
  const url = assetUrl(e.url);
  const key = e.kind + '|' + (e.repeat ? e.repeat.join('x') : '') + '|' + url;
  let p = loaded.get(key);
  if (p) return p;
  p = Promise.resolve()
    .then(() => loadImage(url))
    .then((tex) => applyTextureSettings(tex, e.kind, e.repeat))
    .catch((err) => {
      console.warn(`assets: could not load ${e.url} (${err?.message ?? 'error'}), using a flat stand-in`);
      if (loaded.get(key) === p) loaded.delete(key);
      return fallbackFor(e);
    });
  loaded.set(key, p);
  return p;
}

/**
 * Put a texture into a material slot ('map', 'normalMap', ...): the fallback goes in at once (so the shader is
 * built with the slot in use and never recompiles), the real texture replaces it when it arrives, unless a later
 * loadInto for the same slot came first. Resolves to whichever texture is in the slot.
 */
export function loadInto(material, slot, idOrEntry) {
  const e = entryFor(idOrEntry);
  const had = !!material[slot];
  material[slot] = fallbackFor(e);
  if (!had) material.needsUpdate = true;
  // Only the latest request for this slot may fill it: an earlier, slower load must not overwrite a later one.
  const pending = (material.userData.assetLoads ??= {});
  const token = (pending[slot] = (pending[slot] ?? 0) + 1);
  return loadTexture(e).then((tex) => {
    if (pending[slot] === token) material[slot] = tex;
    return material[slot];
  });
}
