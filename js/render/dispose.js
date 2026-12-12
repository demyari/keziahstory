// Throwing a built thing away (a hill, when the area changes): its geometry, its materials and the pictures it owns.
// Pictures from the asset cache (render/assets.js, shared by every load of the same file) and its stand-ins are
// borrowed, never disposed here.

/** Is this texture the asset cache's (shared), not the object's own? */
export function sharedTexture(t) { return !!(t && t.userData && (t.userData.shared || t.userData.fallback)); }

export function disposeTree(root) {
  root.traverse((o) => {
    // (shared shapes, render/shapes.js, and shared materials belong to every hill: kept)
    if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) {
      if (m.userData && m.userData.shared) continue;
      for (const v of Object.values(m)) if (v && v.isTexture && !sharedTexture(v)) v.dispose();
      m.dispose();
    }
    if (o.isInstancedMesh && o.dispose) o.dispose();
  });
}
