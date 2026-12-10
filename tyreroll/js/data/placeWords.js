// What the result screen calls a place's own things: the big water at the bottom of its hill, its legend medal, and
// what a fence that wins is made of. Keyed by area (world/areas.js); Awhitu's words are the default.
//
//   placeWords(siteId) -> { water, waterLong, splash: [headlines], splashLabel, waterLine, waterMedal, waterMedalDesc,
//                           legend, fenceWon: [headlines], waterFeat }
//   waterFeat: whether reaching the water is the rare 'All the way down' feat. Its rarity (featRarity.js) was measured
//   at Awhitu, where few throws reach the harbour; at Ghandruk (now Khumbu) 1 throw in 3 from some spots reaches the river.
import { areaOfSite } from '../world/areas.js';

export const PLACE_WORDS = {
  awhitu: {
    water: 'the Manukau', waterLong: 'the Manukau Harbour', splash: ['Into the harbour!', 'Manukau splashdown!', 'Gone fishing!'],
    splashLabel: 'SPLASH! Into the Manukau!', waterLine: ['Harbour splashdown', 'Manukau'], waterMedal: 'Harbour Hero',
    legend: 'Awhitu Legend', fenceWon: ['The fence won', 'Number 8 wire wins'], waterFeat: true,
  },
  kumano: {
    water: 'Lake Kawaguchi', waterLong: 'Lake Kawaguchi', splash: ['Into the lake!', 'Kawaguchi splashdown!', 'Gone swimming!'],
    splashLabel: 'SPLASH! Into Lake Kawaguchi!', waterLine: ['Lake splashdown', 'Kawaguchi'], waterMedal: 'Lake Hero',
    legend: 'Fuji Legend', fenceWon: ['The wall won', 'The stone wall wins'], waterFeat: false,
  },
  ghandruk: {
    water: 'the Dudh Kosi', waterLong: 'the Dudh Kosi', splash: ['Into the Dudh Kosi!', 'River splashdown!', 'Gone fishing!'],
    splashLabel: 'SPLASH! Into the Dudh Kosi!', waterLine: ['River splashdown', 'Dudh Kosi'], waterMedal: 'River Hero',
    legend: 'Khumbu Legend', fenceWon: ['The wall won', 'The stone wall wins'], waterFeat: false,
  },
  kenepuru: {
    water: 'the Sound', waterLong: 'Kenepuru Sound', splash: ['Into the Sound!', 'Kenepuru splashdown!', 'Gone fishing!'],
    splashLabel: 'SPLASH! Into the Sound!', waterLine: ['Sound splashdown', 'Kenepuru Sound'], waterMedal: 'Sound Hero',
    legend: 'Kenepuru Legend', fenceWon: ['The fence won', 'Number 8 wire wins'], waterFeat: false,
  },
};

export function placeWords(siteId) {
  return PLACE_WORDS[areaOfSite(String(siteId || ''))] || PLACE_WORDS.awhitu;
}
