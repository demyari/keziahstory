// The planning tools (plan-ramps, plan-targets, plan-ends) each write one data file holding every spot of every place.
// A run plans one place's spots; just before it writes, it reads the file again and puts its own spots into what is
// there NOW, so two runs for different places at once cannot wipe each other's work (review 12). Spots that no place
// has any more are dropped.
import { ALL_SITE_IDS } from '../../js/world/areas.js';

export async function mergeFresh(fileUrl, name, mine) {
  const latest = { ...(await import(fileUrl + '?fresh=' + Date.now() + Math.random()))[name] };
  for (const [k, v] of Object.entries(mine)) if (v !== undefined) latest[k] = v;
  const keep = new Set([...ALL_SITE_IDS, 'bigAir']);
  for (const k of Object.keys(latest)) if (!keep.has(k)) delete latest[k];
  return latest;
}
