// Patching three.js's built-in shaders, in a way that cannot fail silently.
//
// The game changes built-in materials by replacing pieces of their shader text (in `onBeforeCompile`). A plain
// string `.replace()` on text that is not there does nothing and says nothing, so after a three.js upgrade a patch
// can quietly stop working and the grass just stops waving. Every patch goes through here instead:
//
//   sh.vertexShader = patching(sh.vertexShader, 'grass vertex')
//     .after('#include <common>', PARS)          // keep the line, add text after it
//     .before('#include <fog_fragment>', TEXT)   // keep the line, add text before it
//     .put('#include <map_fragment>', TEXT)      // replace the line
//     .src;
//
// A piece that is not found is reported with console.error (the capture tool counts those) and kept in
// `patchLog.failed`, which the game's snapshot and diagnostics panel show. No three.js or DOM needed.

export const patchLog = { applied: 0, failed: [] };

/** Replace the first `find` in `src` with `text`. Says so, loudly, if `find` is not there. */
export function patch(src, find, text, where = '') {
  const i = typeof src === 'string' ? src.indexOf(find) : -1;
  if (i < 0) {
    const what = `${where || 'shader'}: "${String(find).slice(0, 80)}"`;
    if (patchLog.failed.length < 50 && !patchLog.failed.includes(what)) patchLog.failed.push(what);
    console.error(`shader patch did not apply (the three.js shader no longer contains this text): ${what}`);
    return src;
  }
  patchLog.applied++;
  // (slices, not String.replace: a "$&" in shader text must stay as it is)
  return src.slice(0, i) + text + src.slice(i + find.length);
}

/** Several patches to one shader, chained. Read the result from `.src`. */
export function patching(src, where = '') {
  const o = {
    src,
    put(find, text) { o.src = patch(o.src, find, text, where); return o; },
    after(find, text) { return o.put(find, find + '\n' + text); },
    before(find, text) { return o.put(find, text + '\n' + find); },
  };
  return o;
}
