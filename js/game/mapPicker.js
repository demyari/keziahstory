// Tyre Roll: Awhitu — Maps & Spots as plain data (Release Phase 4). Pure: no DOM, no three.js, so Node tests drive it
// exactly as the game does. The map panel (ui/mapPanel.js) draws what mapModel() returns and calls back; main.js hands
// each call to mapApply(), brings the 3D preview in line with syncWorld(), and frames it with spotView().
//
//   MAP_AREA_ORDER                         the four region postcards, in order
//   difficulty5(d) / shortScore(n)         1..5 pips; 1200 -> "1.2k"
//   spotCard(site, best, ramps)            the Spot Detail Card: description, best, next medal, three medal chips, jumps note
//   areaCards(areaId, byCombo)             the postcards: name, place, art, on, medals won at how many of how many spots
//   spotRows(sites, byCombo, previewId)    every launch spot by its whole name: difficulty pips, Night / Ski jump, medal
//   mapModel(ctx) -> the panel's model     ctx: { sites, areaId, view, picks, byCombo, tyre, mp, daily }
//   mapApply(ctx, kind, value) -> change   'spot' | 'go' | 'jumps' | 'area' | 'turns'
//   previewWorld(site, picks)              { siteId, night, ramps, targets } the 3D world should show for a spot
//   syncWorld(world, want, have)           calls world.setNight / setRamps / setTargets for what differs; have = applied
//   spotView(site, opt, eye, look)         where the camera stands to preview a spot: behind and above the pad, looking
//                                          down its throw, the pad and run-out centred between the glass top bar and
//                                          the stepper dock (Phase 7), >= 3 m over the ground
//
// view (main.js owns it, the panel only shows it): { siteId } — the spot being previewed. Nothing here is ever
// abbreviated: a spot is always called by its whole name (the old map's 2-letter pin initials are gone for good).

import { AREAS, areaById } from '../world/areas.js';
import { MEDALS, spotMedals, medalTier, nextMedal, bestAtSpot, rampsTakeMedals } from '../data/spotMedals.js';
import { AREA_ART } from '../ui/art.js';

export const MAP_AREA_ORDER = Object.freeze(['awhitu', 'kenepuru', 'kumano', 'ghandruk']);
export const JUMPS_NOTE = 'Jumps on: just for fun, no medals or records';
export const TURNS_TEXT = Object.freeze({ on: 'One throws, one watches', off: 'Both throw together' });

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const fmtN = (n) => Math.round(n || 0).toLocaleString('en-NZ');

/** A spot's difficulty as 1..5 pips (a 0..1 fraction is read as a share of five). */
export function difficulty5(d) {
  const n = Number(d);
  if (!Number.isFinite(n)) return 1;
  if (n > 0 && n <= 1 && !Number.isInteger(n)) return clamp(Math.round(n * 5), 1, 5);
  return clamp(Math.round(n), 1, 5);
}

/** 1200 -> "1.2k", 15000 -> "15k", 640 -> "640" (the medal chips are small). */
export function shortScore(n) {
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 1000) return String(Math.round(n));
  const k = n / 1000;
  return `${k < 10 ? +k.toFixed(1) : Math.round(k)}k`;
}

const bestOf = (byCombo, id) => { const v = bestAtSpot(byCombo, id); return Number.isFinite(v) && v > 0 ? Math.round(v) : 0; };

/**
 * The Spot Detail Card. site: a launch site ({ id, name, description, alwaysRamps }); best: the best score there (0 for
 * none); ramps: the player's Jumps switch. medals: three chips, each with its letter and threshold (never colour alone).
 */
export function spotCard(site, best = 0, ramps = false) {
  if (!site) return null;
  const thr = spotMedals(site.id);
  const b = Number.isFinite(best) && best > 0 ? Math.round(best) : 0;
  const tier = medalTier(b, thr);
  const next = nextMedal(b, thr);
  return {
    id: site.id, name: site.name, description: site.description || '',
    best: b, bestText: b > 0 ? `Best ${fmtN(b)}` : 'Not rolled here yet',
    next: next ? { name: next.name, need: next.need, at: next.at } : null,
    nextText: next ? `${fmtN(next.need)} to ${next.name}` : b > 0 ? 'Gold won here' : '',
    tier,
    medals: MEDALS.map((m, i) => ({ id: m.id, name: m.name, letter: m.letter, tier: m.tier, at: thr[i], atText: shortScore(thr[i]), won: tier >= m.tier,
      label: `${m.name}: ${fmtN(thr[i])} points${tier >= m.tier ? ', won' : ''}` })),
    jumpsNote: rampsTakeMedals(!!ramps, site) ? JUMPS_NOTE : '',
  };
}

/** The region postcards: [{ id, name, place, art, on, won (spots with a medal), total, medalText }]. */
export function areaCards(areaId, byCombo) {
  return MAP_AREA_ORDER.map((id) => {
    const a = areaById(id);
    const won = a.siteIds.reduce((n, s) => n + (medalTier(bestOf(byCombo, s), spotMedals(s)) > 0 ? 1 : 0), 0);
    return { id, name: a.name, place: a.place || '', art: AREA_ART[id] || '', on: id === areaId, won, total: a.siteIds.length,
      medalText: `${won}/${a.siteIds.length}`, label: `${a.name}, ${a.place}: medals at ${won} of ${a.siteIds.length} spots${id === areaId ? ' (here now)' : ''}` };
  });
}

/** One row per launch spot, named in full: [{ id, name, difficulty, tags, medal, on, label }]. */
export function spotRows(sites, byCombo, previewId) {
  return (sites || []).map((s) => {
    const tier = medalTier(bestOf(byCombo, s.id), spotMedals(s.id));
    const medal = tier ? MEDALS[tier - 1] : null;
    const tags = [];
    if (s.night) tags.push('Night');
    if (s.bigAir || s.alwaysRamps) tags.push('Ski jump');
    const d = difficulty5(s.difficulty);
    return { id: s.id, name: s.name || s.id, difficulty: d, tags, medal: medal ? medal.id : null, on: s.id === previewId,
      label: `${s.name || s.id}. Difficulty ${d} of 5${tags.length ? `. ${tags.join(', ')}` : ''}${medal ? `. ${medal.name} medal` : ''}` };
  });
}

/** The spot to preview: the one wanted if it is on this hill, else the hill's first. */
export function startPreviewId(sites, wanted) {
  if (!sites || !sites.length) return null;
  return sites.some((s) => s.id === wanted) ? wanted : sites[0].id;
}
const previewOf = (ctx) => {
  const id = startPreviewId(ctx.sites, ctx.view && ctx.view.siteId);
  return (ctx.sites || []).find((s) => s.id === id) || null;
};

/**
 * Everything the panel draws. ctx: { sites (terrain.launchSites), areaId, view: { siteId }, picks: { ramps },
 * byCombo (records' bests), tyre: { name, size, rim }, mp: null | { sitesLabel, turns }, daily: { label, sub } | null }.
 */
export function mapModel(ctx) {
  const site = previewOf(ctx);
  const picks = ctx.picks || {};
  const always = !!(site && site.alwaysRamps);
  const t = ctx.tyre || {};
  const mp = ctx.mp || null;
  return {
    title: 'Maps & Spots',
    siteId: site ? site.id : null,
    badge: [t.name, t.size, t.rim].filter(Boolean).join(' · '),
    card: spotCard(site, site ? bestOf(ctx.byCombo, site.id) : 0, !!picks.ramps),
    areas: areaCards(ctx.areaId, ctx.byCombo),
    spots: spotRows(ctx.sites, ctx.byCombo, site ? site.id : null),
    jumps: { on: always || !!picks.ramps, locked: always },
    mode: mp ? 'mp' : 'solo',
    daily: mp ? null : ctx.daily || null,
    versus: !mp,
    turns: mp ? { show: true, on: !!mp.turns, text: mp.turns ? TURNS_TEXT.on : TURNS_TEXT.off } : { show: false, on: false, text: '' },
    go: { label: mp ? mp.sitesLabel || 'Next: pick tyres' : 'Roll →', siteId: site ? site.id : null },
  };
}

/**
 * One tap in the panel. Changes view / picks in place and says what to do:
 * { preview (show the previewed spot in 3D again), launch: siteId, area: id, turns: bool, picks (save them), sound }.
 * Returns null for a tap that changes nothing it may (an unknown spot, the Jumps switch on a ski-jump-only spot).
 */
export function mapApply(ctx, kind, value) {
  const { view, picks } = ctx;
  const out = { preview: false, launch: null, area: null, turns: null, picks: false, sound: 'pop' };
  switch (kind) {
    case 'spot': {
      if (!(ctx.sites || []).some((s) => s.id === value)) return null;
      const cur = startPreviewId(ctx.sites, view.siteId);
      if (cur === value) { out.launch = value; out.sound = 'go'; }        // (a second tap on the spot showing: go)
      else { view.siteId = value; out.preview = true; }
      break;
    }
    case 'go': {
      const s = previewOf(ctx);
      if (!s) return null;
      out.launch = s.id; out.sound = 'go';
      break;
    }
    case 'jumps': {
      const s = previewOf(ctx);
      if (!s || s.alwaysRamps) return null;
      picks.ramps = !picks.ramps; out.picks = true; out.preview = true; out.sound = 'thud';
      break;
    }
    case 'area': {
      if (!MAP_AREA_ORDER.includes(value) || value === ctx.areaId) return null;
      out.area = value;
      break;
    }
    case 'turns': {
      if (!ctx.mp) return null;
      out.turns = !ctx.mp.turns;
      break;
    }
    default: return null;
  }
  return out;
}

/** What the 3D world should show for a spot: its sky (night or day), its ramps (the Jumps switch, or always), its hoops. */
export function previewWorld(site, picks) {
  if (!site) return null;
  return { siteId: site.id, night: !!site.night, ramps: !!((picks && picks.ramps) || site.alwaysRamps), targets: site.id };
}

/**
 * Bring the world in line with want (a previewWorld()), calling only what differs. world: { setNight(on),
 * setRamps(siteId, on), setTargets(siteId) }; have: what was applied last (updated in place; {} at first, which
 * applies everything). Returns how many calls it made.
 */
export function syncWorld(world, want, have) {
  if (!want) return 0;
  let n = 0;
  if (have.night !== want.night) { world.setNight(want.night); have.night = want.night; n++; }
  if (have.siteId !== want.siteId || have.ramps !== want.ramps) { world.setRamps(want.siteId, want.ramps); have.siteId = want.siteId; have.ramps = want.ramps; n++; }
  if (have.targets !== want.targets) { world.setTargets(want.targets); have.targets = want.targets; n++; }
  return n;
}

// the preview's framing (metres): the camera stands BACK behind the pad, off to one SIDE (a three-quarter view: from
// straight behind, the launch ramp hid the hill) and UP above it, and looks at a point AHEAD down the throw, so the pad,
// its launch ramp and the run-out sit in the open window
// landX/landY, portY: where the subject sits on screen (NDC, -1..1, +y up). (Phase 7, the Floating Glass Dock) nothing
// covers half the screen any more: a glass top bar and a glass stepper dock at the bottom, the hill open between them,
// so the subject sits in the middle across and a little above the middle (clear of the dock) on every screen
export const VIEW = Object.freeze({ back: 38, side: 14, up: 26, ahead: 40, clear: 3, minClear: 3, landX: 0, landY: 0.15, portY: 0.15 });

/**
 * Where the camera stands to preview a launch spot, and where it looks (written into eye and look, which need only
 * x, y, z: a THREE.Vector3 or a plain object; nothing is allocated). opt: { aspect, fov (the vertical field of view the
 * camera really has, degrees), heightAt(x, z) }. The open window is the whole screen between the glass top bar and
 * the glass stepper dock (Phase 7): the view is turned so the spot's subject sits in the middle across, a little above
 * the middle, on a wide screen and a tall one alike. The eye is always VIEW.minClear or more above the
 * ground under it, and lifted over any rise between it and the pad.
 */
export function spotView(site, opt, eye, look) {
  const aspect = opt && opt.aspect > 0 ? opt.aspect : 1;
  const fov = opt && opt.fov > 0 ? opt.fov : 55;
  const H = opt && opt.heightAt ? opt.heightAt : () => 0;
  const p = site.position;
  const fx = -Math.sin(site.heading || 0), fz = -Math.cos(site.heading || 0);     // (the way the spot throws)
  const py = H(p.x, p.z);
  // the subject: a point down the throw, between the pad and the run-out
  const sx = p.x + fx * VIEW.ahead, sz = p.z + fz * VIEW.ahead;
  const sy = 0.5 * (py + H(sx, sz));
  // the eye: back and up; then lifted clear of the ground under it and of any rise between it and the pad
  const ex = p.x - fx * VIEW.back - fz * VIEW.side, ez = p.z - fz * VIEW.back + fx * VIEW.side;
  let ey = Math.max(py + VIEW.up, H(ex, ez) + VIEW.minClear);
  for (let i = 1; i < 4; i++) {
    const u = i / 4, gx = ex + (p.x - ex) * u, gz = ez + (p.z - ez) * u;
    const lineY = ey + (py + 1.5 - ey) * u, g = H(gx, gz) + VIEW.clear;
    if (g > lineY) ey += (g - lineY) / (1 - u);
  }
  eye.x = ex; eye.y = ey; eye.z = ez;
  // turn the view until the subject sits where the window's middle is (NDC tx, ty): a few steps of moving the point
  // looked at by the subject's error on screen, in world units at the subject's distance
  const land = aspect >= 1;
  const tx = land ? VIEW.landX : 0, ty = land ? VIEW.landY : VIEW.portY;
  const t = Math.tan((fov * Math.PI) / 360);
  look.x = sx; look.y = sy; look.z = sz;
  for (let k = 0; k < 8; k++) {
    let dx = look.x - ex, dy = look.y - ey, dz = look.z - ez;
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl; dy /= dl; dz /= dl;
    let rx = -dz, rz = dx;                                     // (right = forward x up)
    const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
    const ux = -rz * dy, uy = rz * dx - rx * dz, uz = rx * dy;  // (up = right x forward)
    const vx = sx - ex, vy = sy - ey, vz = sz - ez;
    const z = Math.max(1, vx * dx + vy * dy + vz * dz);
    const nx = (vx * rx + vz * rz) / (z * t * aspect), ny = (vx * ux + vy * uy + vz * uz) / (z * t);
    const mx = (nx - tx) * dl * t * aspect, my = (ny - ty) * dl * t;     // (at the distance of the point looked at)
    look.x += rx * mx + ux * my; look.y += uy * my; look.z += rz * mx + uz * my;
  }
}
