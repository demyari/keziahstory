// node --test tests/species.test.mjs
// A tree species' place in TREE_SPECIES seeds its canopy's shape (flora.js canopyGeo), so a new species goes on the
// end: the review of 1.28 found the tea bush put in the middle, which reshaped trees in Nepal and the Sounds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TREE_SPECIES } from '../js/world/props/flora.js';

// the order as released in 1.27
const RELEASED = ["pine","macrocarpa","pohutukawa","totara","cabbage","poplar","willow","nikau","kowhai","apple","manuka","ponga","deadTree","gorse","flax","toetoe","hebe","sugi","bamboo","momiji","kaki","blackPine","rhododendron","deodar","alder","beech","kanuka"];

test('every species released before keeps its place in the list (and so its shape); new ones go on the end', () => {
  assert.deepEqual(Object.keys(TREE_SPECIES).slice(0, RELEASED.length), RELEASED);
});
