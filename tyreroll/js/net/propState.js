// What is broken on a hill, as sorted lists of ids: for comparing two phones' hills (tests, tools/mp-check.cjs and
// window.__tyre.hill()). No three.js, no DOM.

/** props: a Props. Returns { wires, posts, gates, smashed, fell, squashed, jack, dead, trees }: lists of indices / ids. */
export function brokenOn(P) {
  const F = P.fences, out = { wires: [], posts: [], gates: [], smashed: [], fell: [], squashed: [], jack: [], dead: [], trees: [] };
  for (let w = 0; w < F.wBroken.length; w++) if (F.wBroken[w]) out.wires.push(w);
  F.posts.forEach((p, i) => { if (p.snapped) out.posts.push(i); });
  F.gates.forEach((g, i) => { if (!g.latched) out.gates.push(i); });
  for (const o of P.stuff.list) {
    if (o.off) continue;
    if (o.gone) out.smashed.push(o.id);
    if (o.fell) out.fell.push(o.id);
    if (o.sqTo && !o.charred && !(o.T.zone && o.T.zone.flatten)) out.squashed.push(o.id);
    if (o.jk) out.jack.push(o.id);
  }
  P.animals.list.forEach((a, i) => { if (a.dead) out.dead.push(i); });
  P.trees.trees.forEach((t, i) => { if (t.felled) out.trees.push(i); });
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
