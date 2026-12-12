// Tyre Roll: Awhitu — the workshop UI art (assets/ui/, listed in assets/manifest.json under "ui"). URLs are resolved
// from this file, so they work from any page, in the APK, and in Node (where nothing is fetched).
// The 9-slice insets of the frame and buttons live in css/game.css; a test keeps them equal to the manifest's.

const BASE = new URL('../../assets/ui/', import.meta.url);
const url = (name) => new URL(name + '.webp', BASE).href;

export const UI_ART = Object.freeze({
  hero: url('hero_splash'),
  loadingTyre: url('loading_tyre'),            // (1.41) the boot pill's spinning tyre (index.html loads it by path)
  panel: url('panel_frame'),
  btnPrimary: url('btn_primary'),
  btnSecondary: url('btn_secondary'),
  sliderTrack: url('slider_track'),
  sliderKnob: url('slider_knob'),
  padRing: url('pad_ring'),
});

/** Postcard for each place (world/areas.js ids). */
export const AREA_ART = Object.freeze({
  awhitu: url('area_awhitu'), kumano: url('area_kumano'), ghandruk: url('area_ghandruk'), kenepuru: url('area_kenepuru'),
});

/** Garage tab icons. */
export const TAB_ART = Object.freeze({ tyre: url('icon_tyre'), rim: url('icon_rim'), air: url('icon_air'), lead: url('icon_weights') });

/** Throw grip icons, by stance (ui/touchRig.js STANCES; the old holds keep theirs). */
export const GRIP_ART = Object.freeze({
  roll: url('grip_bowl'), lob: url('grip_lob'), frisbee: url('grip_frisbee'), tumble: url('grip_tumble'), wobbler: url('grip_wobbler'),
  shove: url('grip_bowl'), tip: url('grip_wobbler'),
});

/** Spot medal pictures, by spotMedals.js MEDALS id. */
export const MEDAL_ART = Object.freeze({ bronze: url('medal_bronze'), silver: url('medal_silver'), gold: url('medal_gold') });

/** Rarity stamps, by name: feats (game/highlights.js tiers) are mapped onto them by rarityArtFor. */
export const RARITY_ART = Object.freeze({
  common: url('rarity_common'), rare: url('rarity_rare'), epic: url('rarity_epic'), legendary: url('rarity_legendary'), mythic: url('rarity_mythic'),
});
/** The stamp for a feat: rare -> rare, very rare -> epic, legendary -> legendary, and the very rarest (a twentieth
 *  of one per cent of throws or fewer) -> mythic. */
export function rarityFor(tierId, pct) {
  if (tierId === 'legendary') return Number.isFinite(pct) && pct <= 0.05 ? 'mythic' : 'legendary';
  if (tierId === 'veryrare') return 'epic';
  if (tierId === 'rare') return 'rare';
  return 'common';
}

/** Money, the daily challenge, two players, the binocular view. */
export const BADGE_ART = Object.freeze({
  lugnut: url('currency_lugnut'), daily: url('badge_daily'), versus: url('badge_vs_multiplayer'), binoculars: url('icon_binoculars'),
});

/** The first throws' three picture cards. */
export const COACH_ART = Object.freeze({ flick: url('coach_flick'), skyAim: url('coach_sky_aim'), spotTarget: url('coach_spot_target') });

/** Full-screen overlays and the share picture's frame. */
export const OVERLAY_ART = Object.freeze({ binocular: url('binocular_hud_overlay'), polaroid: url('share_polaroid_frame') });
