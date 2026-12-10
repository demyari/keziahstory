// Optional glTF models (Clean-Slate M3). Every prop in the game is built in code; a GLB listed in
// assets/models/manifest.json can stand in for one of them without touching the code that places it:
//
//   { "version": 1, "models": [ { "id": "ute", "file": "ute.glb", "replaces": "ute", "scale": 1, "yaw": 0 } ] }
//
// "replaces" is the name of an instanced mesh the props build (sheep, cattleAngus, ute, ...): its geometry and
// material are swapped for the model's (all the model's meshes merged into one, so it stays one draw call), and every
// instance, collider and bit of physics stays as it was. A missing manifest, a missing file or a model that will not
// load leaves the built-in prop in place and says so on the console as a warning, never an error.
//
// Loaded from the game's own folder (the APK serves the same files), never the network. GLTFLoader and
// BufferGeometryUtils are vendored from the same three.js release (r187) as the core, through the import map in
// index.html. The loader is imported only when a manifest lists something, so Node tests never touch it.
import { GAME_BASE } from './assets.js';

export const MODEL_BASE = new URL('assets/models/', GAME_BASE);
const MAX_MODELS = 64;

/** Check a manifest read from disk: a version, and only entries with a sensible id, file and target. */
export function cleanModelManifest(m) {
  if (!m || typeof m !== 'object' || m.version !== 1 || !Array.isArray(m.models)) return { version: 1, models: [] };
  const name = (s) => typeof s === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(s);
  const num = (v, lo, hi, d) => (Number.isFinite(v) && v >= lo && v <= hi ? v : d);
  const models = [];
  for (const e of m.models.slice(0, MAX_MODELS)) {
    if (!e || !name(e.id) || !name(e.file) || !/\.(glb|gltf)$/i.test(e.file) || e.file.includes('..')) continue;
    models.push({ id: e.id, file: e.file, replaces: name(e.replaces) ? e.replaces : null, scale: num(e.scale, 0.001, 1000, 1), yaw: num(e.yaw, -7, 7, 0), lift: num(e.lift, -100, 100, 0) });
  }
  return { version: 1, models };
}

let manifestP = null;
/** assets/models/manifest.json, cleaned; { models: [] } when there is none (or under Node). */
export function modelManifest() {
  if (manifestP) return manifestP;
  if (typeof fetch !== 'function' || typeof window === 'undefined') return (manifestP = Promise.resolve(cleanModelManifest(null)));
  manifestP = fetch(new URL('manifest.json', MODEL_BASE))
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then(cleanModelManifest);
  return manifestP;
}

const cache = new Map();
/** One model, as { geometry, material } merged and ready for an InstancedMesh; null if it cannot be had. */
export function loadModel(entry) {
  if (cache.has(entry.id)) return cache.get(entry.id);
  const p = (async () => {
    const THREE = await import('three');
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const { mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js');
    const gltf = await new GLTFLoader().loadAsync(new URL(entry.file, MODEL_BASE).href);
    gltf.scene.updateMatrixWorld(true);
    const parts = [], mats = [];
    gltf.scene.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      parts.push(g); mats.push(Array.isArray(o.material) ? o.material[0] : o.material);
    });
    if (!parts.length) throw new Error('no meshes in it');
    // (the attributes must match to merge: drop any that not every part has)
    for (const k of ['uv', 'color']) if (!parts.every((g) => g.attributes[k])) for (const g of parts) if (g.attributes[k]) g.deleteAttribute(k);
    const geometry = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
    if (!geometry) throw new Error('its parts would not merge');
    geometry.scale(entry.scale, entry.scale, entry.scale);
    if (entry.yaw) geometry.rotateY(entry.yaw);
    if (entry.lift) geometry.translate(0, entry.lift, 0);
    geometry.computeBoundingSphere();
    // (into the game's own light: a Lambert with the model's colour, picture and vertex colours. A glTF PBR material
    // left as it is would be metal by default and black under a sky with no environment map)
    const src = mats[0] && mats[0].isMaterial ? mats[0] : null;
    const material = new THREE.MeshLambertMaterial({
      color: src && src.color ? src.color.clone() : 0xffffff, map: (src && src.map) || null,
      vertexColors: !!geometry.attributes.color, side: src ? src.side : THREE.FrontSide,
    });
    return { geometry, material, tris: (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3 };
  })().catch((e) => { console.warn(`model ${entry.id} (${entry.file}) not used: ${e && e.message}; the built-in one stays`); return null; });
  cache.set(entry.id, p);
  return p;
}

/**
 * Swap the built-in instanced meshes under root for the models the manifest names. Resolves to a list of what was
 * swapped ({ id, replaces, tris }). Safe to call after every world build: the props are rebuilt each time.
 */
export async function applyModels(root, alive = () => true) {
  const m = await modelManifest();
  const done = [];
  for (const e of m.models) {
    if (!e.replaces) continue;
    const targets = [];
    root.traverse((o) => { if (o.name === e.replaces && (o.isInstancedMesh || o.isMesh)) targets.push(o); });
    if (!targets.length) continue;
    const model = await loadModel(e);
    if (!model) continue;
    if (!alive()) return done;               // (the hill was rebuilt while this loaded: these props are gone)
    for (const t of targets) {
      if (t.geometry !== model.geometry && !(t.geometry.userData && t.geometry.userData.shared)) t.geometry.dispose();
      t.geometry = model.geometry;          // (the shared model is not disposed with the props: render/dispose.js)
      t.geometry.userData.shared = true;
      // (a rim the built-in one had, the stylised light's, it keeps)
      const rim = t.material && t.material.defines && t.material.defines.TYRE_RIM;
      t.material = rim ? model.material.clone() : model.material;
      if (rim) t.material.defines = { ...(t.material.defines || {}), TYRE_RIM: rim };
      t.material.userData.shared = !rim;
      // (an instanced mesh caches its bounds from the old shape; drop them so culling and picking use the new one)
      if (t.isInstancedMesh) { t.boundingSphere = null; t.boundingBox = null; }
    }
    done.push({ id: e.id, replaces: e.replaces, tris: model.tris });
  }
  return done;
}
