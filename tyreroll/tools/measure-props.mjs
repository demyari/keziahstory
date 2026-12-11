// node tools/measure-props.mjs: the props' triangles and draw calls in every area, counted as tests/props.test.mjs counts
// them (the whole map with no farm fill; the fill and the draw calls at the worst eye). Prints one JSON line per area.
import { Props } from '../js/world/props.js';
import { Terrain } from '../js/world/terrain.js';
import { AREAS } from '../js/world/areas.js';

function fillTriangles(p) {
  let t = 0;
  for (const m of p.stuff.meshes.values()) {
    if (!m.userData.items || !m.visible) continue;
    const g = m.geometry, per = (g.index ? g.index.count : g.attributes.position.count) / 3;
    for (const o of m.userData.items) if (o.fill && o.inst < m.count) t += per;
  }
  return t;
}
function worstView(p) {
  let fill = 0, drawCalls = 0;
  for (let x = -960; x <= 960; x += 160) for (let z = -960; z <= 960; z += 160) {
    for (const [dx, dz] of [[0, 0], [300, 0], [-300, 0], [0, 300], [0, -300]]) {
      p.stuff.packAround(x, z, x + dx, z + dz);
      fill = Math.max(fill, fillTriangles(p));
      drawCalls = Math.max(drawCalls, p.stats().drawCalls);
    }
  }
  p.stuff.packAround(NaN, NaN, NaN, NaN);
  return { triangles: p.stats().triangles - fillTriangles(p), fill, drawCalls };
}
for (const a of AREAS) {
  const t = new Terrain(undefined, { triangleBudget: Math.round(88000 * (a.meshScale || 1)), area: a.id });
  const p = new Props(t);
  console.log(JSON.stringify({ area: a.id, ...worstView(p) }));
}
