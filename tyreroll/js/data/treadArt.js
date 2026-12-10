// The photographed treads (assets/manifest.json textures) and which tyre wears which. No three.js, no DOM.
//
//   TREAD_ART                      { key: { tex, name, aspect, flip?, wear? } }   aspect = the picture's height / width: how much
//                                  of the tyre's circumference one picture covers, in tread widths; flip turns it
//                                  round (the pattern points the other way); wear 0..1 flattens the moulding
//   treadArtFor(texKind, chosen)   the manifest id a tyre wears, or null (its own drawn tread)
//   SIDEWALL_ART                   the moulded sidewall: a picture of a whole tyre seen side on, with its ring
//
// Only a tyre without moulded lugs takes a picture (look.texKind set in render/wheel/tyre.js): on a lugged tractor or
// knobbly tyre the lugs are real shapes, and a picture of other lugs over them would fight them. The cosmetic choice
// (data/cosmetics.js, slot 'pattern') wins over the tyre's own; 'stock' leaves the tyre as it comes.

export const TREAD_ART = Object.freeze({
  allterrain: Object.freeze({ tex: 'tyre_tread', name: 'All-terrain', aspect: 1 }),
  highway: Object.freeze({ tex: 'tyre_ute_radial', name: 'Highway radial', aspect: 2 }),
  slick: Object.freeze({ tex: 'tyre_slick', name: 'Racing slick', aspect: 2 }),
  whitewall: Object.freeze({ tex: 'tyre_whitewall', name: 'Classic whitewall', aspect: 2 }),
  tractor: Object.freeze({ tex: 'tyre_tractor', name: 'Tractor bar', aspect: 2 }),
  // (the same pictures, other ways: a farm tyre put on backwards, the bars pointing the wrong way; a half-worn radial)
  tractorrev: Object.freeze({ tex: 'tyre_tractor', name: 'Tractor, backwards', aspect: 2, flip: true }),
  worn: Object.freeze({ tex: 'tyre_ute_radial', name: 'Worn highway', aspect: 2, wear: 0.6 }),
});

// the tyre's own, when nothing is chosen: road tyres the highway radial, slicks the slick; the rest keep theirs
const OWN = Object.freeze({ road: 'highway', slick: 'slick' });

/** The tread picture key ({ tex, aspect } in TREAD_ART) for this tyre, or null. */
export function treadArtFor(texKind, chosen) {
  if (!texKind) return null;
  if (chosen && Object.hasOwn(TREAD_ART, chosen)) return chosen;
  return OWN[texKind] || null;
}

// The sidewall picture's ring, as fractions of the picture's half-width from its centre (measured from its alpha).
export const SIDEWALL_ART = Object.freeze({ tex: 'tyre_sidewall', inner: 0.408, outer: 0.975 });
