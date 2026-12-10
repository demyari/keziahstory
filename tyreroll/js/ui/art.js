// Tyre Roll: Awhitu — the workshop UI art (assets/ui/, listed in assets/manifest.json under "ui"). URLs are resolved
// from this file, so they work from any page, in the APK, and in Node (where nothing is fetched).
// The 9-slice insets of the frame and buttons live in css/game.css; a test keeps them equal to the manifest's.

const BASE = new URL('../../assets/ui/', import.meta.url);
const url = (name) => new URL(name + '.webp', BASE).href;

export const UI_ART = Object.freeze({
  hero: url('hero_splash'),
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

/** Throw grip icons, by flick.js PRESETS id (the two heavy holds borrow the nearest picture). */
export const GRIP_ART = Object.freeze({
  roll: url('grip_bowl'), lob: url('grip_lob'), frisbee: url('grip_frisbee'), tumble: url('grip_tumble'), wobbler: url('grip_wobbler'),
  shove: url('grip_bowl'), tip: url('grip_wobbler'),
});

/** Spot medal pictures, by spotMedals.js MEDALS id. */
export const MEDAL_ART = Object.freeze({ bronze: url('medal_bronze'), silver: url('medal_silver'), gold: url('medal_gold') });
