// What the result screen calls a place's own things: the big water at the bottom of its hill, its legend medal, and
// what a fence that wins is made of. Keyed by area (world/areas.js); Awhitu's words are the default.
//
//   placeWords(siteId) -> { water, waterLong, splash: [headlines], splashLabel, waterLine, waterMedal, waterMedalDesc,
//                           legend, fenceWon: [headlines], waterFeat }
//   waterFeat: whether reaching the water is the rare 'All the way down' feat. Its rarity (featRarity.js) was measured
//   at Awhitu, where few throws reach the harbour; at Ghandruk 1 throw in 3 from some spots reaches the river.
import { areaOfSite } from '../world/areas.js';

export const PLACE_WORDS = {
  awhitu: {
    water: 'the Manukau', waterLong: 'the Manukau Harbour', splash: ['Into the harbour!', 'Manukau splashdown!', 'Gone fishing!'],
    splashLabel: 'SPLASH! Into the Manukau!', waterLine: ['Harbour splashdown', 'Manukau'], waterMedal: 'Harbour Hero',
    legend: 'Awhitu Legend', fenceWon: ['The fence won', 'Number 8 wire wins'], waterFeat: true,
  },
  kumano: {
    water: 'the Kitayama River', waterLong: 'the Kitayama River', splash: ['Into the river!', 'Kitayama splashdown!', 'Gone fishing!'],
    splashLabel: 'SPLASH! Into the Kitayama!', waterLine: ['River splashdown', 'Kitayama'], waterMedal: 'River Hero',
    legend: 'Kumano Legend', fenceWon: ['The fence won', 'The boar fence wins'], waterFeat: false,
  },
  ghandruk: {
    water: 'the Modi Khola', waterLong: 'the Modi Khola', splash: ['Into the Modi Khola!', 'River splashdown!', 'Gone fishing!'],
    splashLabel: 'SPLASH! Into the Modi Khola!', waterLine: ['River splashdown', 'Modi Khola'], waterMedal: 'River Hero',
    legend: 'Ghandruk Legend', fenceWon: ['The fence won', 'The goat fence wins'], waterFeat: false,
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
