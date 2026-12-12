// What is broken on a hill, as sorted lists of ids: for comparing two phones' hills (tests, tools/mp-check.cjs and
// window.__tyre.hill()). No three.js, no DOM.

/**
 * props: a Props. Returns lists of indices / ids:
 *   { wires, posts, gates, smashed, fell, squashed, jack, dead, trees, burnt, charred, roast, extras, buildings }
 * jack: the id of each part of a jack-knifed rig, negative if it folded the other way. burnt: things that are alight
 * or burnt out. roast: animals alight or roasted. extras: 'plane' (shot down), 'balloon:pop', 'balloon:loose'.
 * buildings: the ids of the buildings that have fallen down (world/props/wrecks.js).
 */
export function brokenOn(P) {
  const F = P.fences, out = { wires: [], posts: [], gates: [], smashed: [], fell: [], squashed: [], jack: [], dead: [], trees: [], burnt: [], charred: [], roast: [], extras: [], buildings: [] };
  for (let w = 0; w < F.wBroken.length; w++) if (F.wBroken[w]) out.wires.push(w);
  F.posts.forEach((p, i) => { if (p.snapped) out.posts.push(i); });
  F.gates.forEach((g, i) => { if (!g.latched) out.gates.push(i); });
  for (const o of P.stuff.list) {
    if (o.off) continue;
    if (o.gone) out.smashed.push(o.id);
    if (o.fell) out.fell.push(o.id);
    if (o.sqTo && !o.charred && !(o.T.zone && o.T.zone.flatten)) out.squashed.push(o.id);
    if (o.jk) out.jack.push(o.jk.s < 0 ? -o.id : o.id);
    if (o.charred) out.charred.push(o.id);
  }
  P.animals.list.forEach((a, i) => { if (a.dead) out.dead.push(i); if (a.roast || a.fireT > 0) out.roast.push(i); });
  P.trees.trees.forEach((t, i) => { if (t.felled) out.trees.push(i); });
  if (P.fire) P.fire.items.forEach((it, i) => { if (it.lit || it.burnt) out.burnt.push(i + 1); });
  const E = P.extras;
  if (E && E.plane && E.plane.state !== 'fly') out.extras.push('plane');
  if (E && E.balloon && E.balloon.state !== 'tied') out.extras.push('balloon:' + E.balloon.state);
  if (P.traffic) for (const v of P.traffic.list) if (v.state !== 'drive') out.extras.push('traffic:' + v.idx);
  if (P.wrecks) for (const w of P.wrecks.list) if (w.down) out.buildings.push(w.id);
  return out;
}

/** How many things are broken in a brokenOn() result. */
export const brokenCount = (b) => Object.values(b).reduce((n, a) => n + a.length, 0);

/** What differs between two brokenOn() results: { kind: { onlyFirst: [...], onlySecond: [...] } } (empty = the same). */
export function brokenDiff(a, b) {
  const out = {};
  for (const k of Object.keys(a)) {
    const sb = new Set(b[k] || []), sa = new Set(a[k]);
    const x = a[k].filter((v) => !sb.has(v)), y = (b[k] || []).filter((v) => !sa.has(v));
    if (x.length || y.length) out[k] = { onlyFirst: x, onlySecond: y };
  }
  return out;
}
