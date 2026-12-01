// Headless batch runs: every tyre (middle size, usual rim) from every launch site at 80% power.
// Usage: node tools/simulate.mjs [tyreId,...]
import { TYRES, rimsFor, buildWheelSpec } from '../js/data/tyres.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';

const only = process.argv[2] ? process.argv[2].split(',') : null;
const terrain = new Terrain();
const props = new Props(terrain);
const rows = [];
for (const t of TYRES) {
  if (only && !only.includes(t.id)) continue;
  const si = Math.floor((t.sizes.length - 1) / 2);
  const rim = rimsFor(t.id)[0];
  const spec = buildWheelSpec(t.id, rim ? rim.id : 'none', si);
  for (const site of terrain.launchSites) {
    props.reset();
    const hits = {};
    props.onEvent = (type) => { hits[type] = (hits[type] || 0) + 1; };
    const b = new TyreBody(spec);
    b.applyLaunch({ power: 0.8, aimYaw: 0, spin: 0, lean: 0, position: site.position, heading: site.heading, terrain });
    let maxH = 0, stopped = false;
    b.onEvent = (type) => { if (type === 'stopped') stopped = true; };
    for (let i = 0; i < 120 * 30 && !stopped; i++) { b.step(1 / 30, terrain, props); props.update(1 / 30); }
    rows.push([t.id.padEnd(12), site.id.padEnd(12), b.stats.distance.toFixed(0).padStart(5) + 'm',
      (b.stats.maxSpeed * 3.6).toFixed(0).padStart(4) + 'kmh', b.stats.maxHeightAboveGround.toFixed(1).padStart(5) + 'mUp',
      b.state.padEnd(9), (b.ground && b.ground.id || '').padEnd(10), JSON.stringify(hits)].join(' '));
  }
}
console.log(rows.join('\n'));
