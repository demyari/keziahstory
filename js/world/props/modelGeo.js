// The glTF models (render/models.js loads them, render/modelKit.js keeps them) as the props' own geometry. Every
// function here gives null when the model is not loaded (Node, safe mode, a missing file), and the caller then
// builds its own as before: the models only ever change how a thing looks, never where it is or what it hits.
//
//   geoBox(geometry) -> { min, max }                         the box round a built-in geometry, to fit a model to
//   modelGeometry(id, dst, opts, colourOf?, slotOf?) -> BufferGeometry | null
//        fitted onto dst (modelKit.fitBox opts: turn, pivot, copy, lighter), vertex-coloured; with slotOf, one draw group per slot
//   drawModel(gb, id, matrix, dst, opts) -> fit | null       into a GeoBuilder (the merged buildings), placed by matrix
//   clippedParts(id, keep) -> parts | null                   the model without a piece (the woolshed's ramp)
import { THREE } from './util.js';
import { modelParts, partsBox, fitBox, bakeParts, lighterParts, clipParts } from '../../render/modelKit.js';

export function geoBox(geo) {
  if (!geo.boundingBox) geo.computeBoundingBox();
  const b = geo.boundingBox;
  return { min: [b.min.x, b.min.y, b.min.z], max: [b.max.x, b.max.y, b.max.z] };
}

/** The model's box, or a part of it (test(part)): what fitBox fits onto the game's box. */
export function modelBox(id, test = null) {
  const parts = modelParts(id);
  return parts ? partsBox(parts, test) : null;
}

// (the lighter copies, worked out once per loaded model: render/modelKit.js lighterParts)
const LIGHT = new WeakMap();
function lighter(parts, tris) {
  let m = LIGHT.get(parts);
  if (!m) LIGHT.set(parts, m = new Map());
  if (!m.has(tris)) m.set(tris, lighterParts(parts, tris));
  return m.get(tris);
}

/** opts.lighter: at most this many triangles (for far away), fitted with the full model's box so both match. */
export function modelGeometry(id, dst, opts = {}, colourOf = null, slotOf = null) {
  const full = modelParts(id);
  if (!full) return null;
  const parts = opts.lighter ? lighter(full, opts.lighter) : full;
  const fit = fitBox(opts.ref || partsBox(full), dst, opts);
  const b = bakeParts(parts, fit, colourOf, slotOf);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(b.nrm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(b.col, 3));
  if (slotOf) {
    for (let i = 0; i < b.count;) {
      let j = i; while (j < b.count && b.slot[j] === b.slot[i]) j++;
      g.addGroup(i, j - i, b.slot[i]);
      i = j;
    }
  }
  g.computeBoundingBox(); g.computeBoundingSphere();
  g.userData.model = { id, fit, tris: b.count / 3 };
  return g;
}

// (the clipped copies, once per loaded model and keep function)
const CLIP = new WeakMap();
/** A model's parts without the triangles keep(x, y, z) turns down a corner of (modelKit.clipParts), or null when it is not loaded. */
export function clippedParts(id, keep) {
  const full = modelParts(id);
  if (!full) return null;
  let m = CLIP.get(full);
  if (!m) CLIP.set(full, m = new Map());
  if (!m.has(keep)) m.set(keep, clipParts(full, keep));
  return m.get(keep);
}

/** opts.keep: leave out the triangles it turns down (clippedParts); opts.fit: a fit worked out already (dst unused). */
export function drawModel(gb, id, matrix, dst, opts = {}, colourOf = null) {
  const parts = opts.keep ? clippedParts(id, opts.keep) : modelParts(id);
  if (!parts) return null;
  const fit = opts.fit || fitBox(opts.ref || partsBox(parts), dst, opts);
  const b = bakeParts(parts, fit, colourOf);
  gb.addColoured(b.pos, b.col, matrix);
  return fit;
}
