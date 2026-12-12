// The game's glTF models (assets/models/*.glb, listed in assets/models/manifest.json): loaded once at boot, before the
// world is built, and put into the registry in render/modelKit.js as plain parts. From there the builders draw them
// (wheelMesh.js: the five shed wheels; world/props: sheep, utes, the woolshed, torii, road cones). A model that is
// missing, fails to load or takes too long leaves the built-in one in its place and says so as a warning, never an error.
//
// The loader is three's own GLTFLoader from the same release as the core (r187, vendor/addons/, reached through the
// import map in index.html): no npm package, nothing from the network; the APK serves the same files. It is imported
// only in a browser: under Node (the tests) there is no window and nothing is loaded, so everything is built in code.
//
// Materials: the models' PBR materials are not used. Each part's base colour goes into the vertex colours of the
// game's own materials (Lambert and Phong, lit by the stylised light, render/stylizedShader.js, with its rim), so a
// model sits in the same light and palette as everything else, and a kind of prop stays one draw call.
import { GAME_BASE } from './assets.js';
import { cleanModelManifest, setModelParts, modelIds } from './modelKit.js';

export { cleanModelManifest, modelParts, modelIds } from './modelKit.js';
export const MODEL_DIR = new URL('assets/models/', GAME_BASE);
const GAME_ROOT = new URL('./', GAME_BASE);
/** How long boot waits for the models before building the world without them (ms). */
export const MODEL_WAIT_MS = 6000;

let manifestP = null;
/** assets/models/manifest.json, cleaned; an empty one when there is none (or under Node). */
export function modelManifest() {
  if (manifestP) return manifestP;
  if (typeof window === 'undefined' || typeof fetch !== 'function') return (manifestP = Promise.resolve(cleanModelManifest(null)));
  manifestP = fetch(new URL('manifest.json', MODEL_DIR))
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then(cleanModelManifest);
  return manifestP;
}

/** A loaded glTF scene as the registry's plain parts: every mesh (and every material group of it) in world space. */
export function partsFromScene(THREE, root) {
  root.updateMatrixWorld(true);
  const parts = [], v = new THREE.Vector3(), nm = new THREE.Matrix3();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const g = o.geometry, P = g.attributes.position, N = g.attributes.normal;
    nm.getNormalMatrix(o.matrixWorld);
    const pos = new Float32Array(P.count * 3), nrm = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
      if (N) { v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nrm[i * 3] = v.x; nrm[i * 3 + 1] = v.y; nrm[i * 3 + 2] = v.z; }
    }
    const all = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: P.count }, (_, i) => i);
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const groups = g.groups.length ? g.groups : [{ start: 0, count: all.length, materialIndex: 0 }];
    for (const gr of groups) {
      const m = mats[gr.materialIndex] || mats[0] || {};
      const c = m.color || { r: 1, g: 1, b: 1 };
      // (the colour as glTF wrote it: linear, the space three keeps vertex colours in)
      parts.push({ name: m.name || '', color: [c.r, c.g, c.b], metal: m.metalness ?? 0, pos, nrm, idx: all.subarray(gr.start, gr.start + gr.count) });
    }
  });
  return parts;
}

let loadP = null;
/**
 * Load every model the manifest lists into the registry. Resolves to { props: [ids], wheels: [ids], failed: [ids] };
 * never rejects. Safe to call again: it loads once.
 */
export function preloadModels() {
  if (loadP) return loadP;
  if (typeof window === 'undefined') return (loadP = Promise.resolve({ props: [], wheels: [], failed: [] }));   // (headless: built in code)
  loadP = (async () => {
    const man = await modelManifest();
    const all = [...Object.entries(man.props).map(([id, e]) => ['props', id, e]), ...Object.entries(man.wheels).map(([id, e]) => ['wheels', id, e])];
    const out = { props: [], wheels: [], failed: [] };
    if (!all.length) return out;
    let THREE, GLTFLoader;
    try {
      THREE = await import('three');
      ({ GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'));
    } catch (e) { console.warn('models: the glTF loader would not load; every model is built in code:', e && e.message); out.failed = all.map((a) => a[1]); return out; }
    const loader = new GLTFLoader();
    await Promise.all(all.map(async ([kind, id, e]) => {
      try {
        const gltf = await loader.loadAsync(new URL(e.path, GAME_ROOT).href);
        const parts = partsFromScene(THREE, gltf.scene);
        if (!parts.length) throw new Error('no meshes in it');
        setModelParts(id, parts, e);
        out[kind].push(id);
        // (the loaded copy is not kept: its geometry goes now, the parts are plain arrays)
        gltf.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      } catch (err) { out.failed.push(id); console.warn(`model ${id} (${e.path}) not used: ${err && err.message}; the built-in one stays`); }
    }));
    return out;
  })();
  return loadP;
}

/** preloadModels, but give up waiting after ms (the world is then built with whatever has arrived). */
export function modelsReady(ms = MODEL_WAIT_MS) {
  let timer = 0;
  return Promise.race([preloadModels(), new Promise((ok) => { timer = setTimeout(() => ok({ props: [], wheels: [], failed: [], late: true }), ms); })])
    .then((r) => { clearTimeout(timer); return { ...r, loaded: modelIds() }; });
}
