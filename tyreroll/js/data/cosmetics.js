// Cosmetics: how your tyre looks, bought with credits. Looks only: nothing here changes how a tyre rolls, bounces or
// scores. No DOM and no rendering in here, so Node can test it.
//
//   SLOTS                        the things you can change, in shop order
//   COSMETICS                    every item: { id, slot, name, price, tier, ... what it looks like }
//   cosmeticById(id)             the item, or null
//   priceOf(item | id)           its price in Lug-Nuts (0: stock or unknown)
//   STOCK                        the free item each slot starts on: { tread:'tread.stock', ... }
//   cleanLook(look)              any object (a saved file, the other phone) -> a look that only names real items
//   applyLook(visual, look)      a wheel spec's .visual -> a copy with the look's colours on it (render/wheelMesh.js)
//   lookItems(look)              { slot: item }: worked out once a throw, then handed to the effect functions below
//   fireColours(items, t, out)   the two flame colours for this moment (rainbow fire changes with time t)
//   fireLamp(items)              the light it throws at night
//   smokeColour(items, t, i)     fire smoke
//   trailOf(items) / trailColour(items, t, i)   the trail behind a fast tyre (null: none)
//   puffColours(items)           the burst of colour on a big landing, or null
//
// Prices are meant to be saved up for. A throw pays about ten credits (js/game/wallet.js creditsFor: one per 300
// points, at most 20, plus 2 for a personal best and 2 for a win), so a plain colour is twenty-odd throws and the
// legendary ones are hundreds.

export const TIERS = {
  common: { price: 200, name: 'Common' },
  uncommon: { price: 500, name: 'Uncommon' },
  rare: { price: 1000, name: 'Rare' },
  epic: { price: 2000, name: 'Epic' },
  legendary: { price: 4000, name: 'Legendary' },
};

export const SLOTS = [
  { id: 'tread', name: 'Rubber', blurb: 'The colour of the tyre itself' },
  { id: 'wall', name: 'Sidewall', blurb: 'Lettering and stripes on the side' },
  { id: 'pattern', name: 'Tread', blurb: 'The tread pattern (tyres without big lugs)' },
  { id: 'words', name: 'Words', blurb: 'What is moulded on the sidewall' },
  { id: 'rim', name: 'Rim paint', blurb: 'Shows when the tyre is on a rim' },
  { id: 'fire', name: 'Fire', blurb: 'When your tyre catches fire' },
  { id: 'smoke', name: 'Smoke', blurb: 'What comes off it when it burns' },
  { id: 'trail', name: 'Trail', blurb: 'Left behind a fast tyre' },
  { id: 'puff', name: 'Landing', blurb: 'A burst of colour on a big landing' },
];
export const SLOT_IDS = SLOTS.map((s) => s.id);

const RAINBOW = [0xff3b30, 0xff9500, 0xffcc00, 0x34c759, 0x32ade6, 0x5856d6, 0xaf52de];
const PARTY = [0xe84a3a, 0x3a7ae8, 0xe8c21a, 0x3aa85a, 0xe87ab0, 0xf28a1a, 0xffffff];

// [id, name, tier, what it looks like]
const LIST = {
  tread: [
    ['stock', 'Stock black', null, {}],
    ['brick', 'Brick red', 'common', { hex: 0x8a2c22 }],
    ['red', 'Fire-engine red', 'uncommon', { hex: 0xc4161c }],
    ['tangerine', 'Tangerine', 'common', { hex: 0xe0661a }],
    ['mustard', 'Mustard', 'common', { hex: 0xc99a16 }],
    ['lime', 'Lime', 'uncommon', { hex: 0x7fc21e }],
    ['paddock', 'Paddock green', 'common', { hex: 0x2f6b2a }],
    ['teal', 'Teal', 'common', { hex: 0x167a78 }],
    ['sky', 'Sky blue', 'uncommon', { hex: 0x3f9bd8 }],
    ['navy', 'Navy', 'common', { hex: 0x1b2a5a }],
    ['grape', 'Grape', 'uncommon', { hex: 0x5a2a86 }],
    ['hotpink', 'Hot pink', 'rare', { hex: 0xe5338f }],
    ['bubblegum', 'Bubblegum', 'uncommon', { hex: 0xf28cc0 }],
    ['choc', 'Chocolate', 'common', { hex: 0x4a2c1a }],
    ['sand', 'Beach sand', 'common', { hex: 0xc8b48a }],
    ['snow', 'Snow white', 'rare', { hex: 0xe8e8e4 }],
    ['ghost', 'Ghost grey', 'uncommon', { hex: 0x8a8d92 }],
    ['midnight', 'Midnight blue', 'rare', { hex: 0x0e1640 }],
    ['gold', 'Solid gold', 'epic', { hex: 0xd4a21a }],
    ['glow', 'Glow-stick green', 'epic', { hex: 0x5cff3a }],
  ],
  wall: [
    ['stock', 'Stock', null, {}],
    ['white', 'White letters', 'common', { hex: 0xeeeeea, style: 'whiteLetter' }],
    ['yellow', 'Yellow letters', 'common', { hex: 0xf2c81a, style: 'whiteLetter' }],
    ['red', 'Red letters', 'common', { hex: 0xd8322a, style: 'whiteLetter' }],
    ['blue', 'Blue letters', 'common', { hex: 0x2f7fe0, style: 'whiteLetter' }],
    ['green', 'Green letters', 'common', { hex: 0x3cb04a, style: 'whiteLetter' }],
    ['orange', 'Orange letters', 'common', { hex: 0xf07a1a, style: 'whiteLetter' }],
    ['pink', 'Pink letters', 'uncommon', { hex: 0xf06aa8, style: 'whiteLetter' }],
    ['purple', 'Purple letters', 'uncommon', { hex: 0x9a5ae0, style: 'whiteLetter' }],
    ['teal', 'Teal letters', 'uncommon', { hex: 0x1fb8b0, style: 'whiteLetter' }],
    ['lime', 'Lime letters', 'uncommon', { hex: 0xa8e030, style: 'whiteLetter' }],
    ['cream', 'Cream letters', 'common', { hex: 0xe8dcb8, style: 'whiteLetter' }],
    ['silver', 'Silver letters', 'rare', { hex: 0xc8ccd2, style: 'whiteLetter' }],
    ['goldletter', 'Gold letters', 'epic', { hex: 0xe8b818, style: 'whiteLetter' }],
    ['whitewall', 'Whitewall', 'rare', { hex: 0xf2f0e8, style: 'whitewall' }],
    ['redwall', 'Red wall', 'rare', { hex: 0xc42a22, style: 'whitewall' }],
    ['bluewall', 'Blue wall', 'rare', { hex: 0x2a5ac4, style: 'whitewall' }],
    ['tanwall', 'Tan skinwall', 'uncommon', { hex: 0xb89a62, style: 'skinwall' }],
    ['gumwall', 'Gum skinwall', 'uncommon', { hex: 0x9a6a3a, style: 'skinwall' }],
    ['mintwall', 'Mint skinwall', 'epic', { hex: 0x8ee0c0, style: 'skinwall' }],
  ],
  words: [
    ['stock', 'AWHITU', null, { text: 'AWHITU' }],
    ['sendit', 'SEND IT', 'common', { text: 'SEND IT' }],
    ['chur', 'CHUR', 'common', { text: 'CHUR' }],
    ['sweetas', 'SWEET AS', 'common', { text: 'SWEET AS' }],
    ['hardout', 'HARD OUT', 'common', { text: 'HARD OUT' }],
    ['yeehaa', 'YEEHAA', 'uncommon', { text: 'YEEHAA' }],
    ['nobrakes', 'NO BRAKES', 'uncommon', { text: 'NO BRAKES' }],
    ['mums', "MUM'S TYRE", 'uncommon', { text: "MUM'S TYRE" }],
    ['boom', 'BOOM', 'common', { text: 'BOOM' }],
    ['rollon', 'ROLL ON', 'common', { text: 'ROLL ON' }],
    ['bigair', 'BIG AIR', 'uncommon', { text: 'BIG AIR' }],
    ['shellberight', "SHE'LL BE RIGHT", 'rare', { text: "SHE'LL BE RIGHT" }],
    ['kicker', 'TYRE KICKER', 'rare', { text: 'TYRE KICKER' }],
    ['oi', 'OI!', 'uncommon', { text: 'OI!' }],
    ['legend', 'LEGEND', 'epic', { text: 'LEGEND' }],
  ],
  rim: [
    ['stock', 'Stock', null, {}],
    ['black', 'Gloss black', 'common', { hex: 0x1a1b1e }],
    ['white', 'White', 'common', { hex: 0xeef0f2 }],
    ['red', 'Red', 'common', { hex: 0xc8221c }],
    ['orange', 'Orange', 'common', { hex: 0xf0761a }],
    ['yellow', 'Yellow', 'common', { hex: 0xf2cc1a }],
    ['lime', 'Lime', 'uncommon', { hex: 0x8ad21e }],
    ['green', 'Racing green', 'common', { hex: 0x1e5a32 }],
    ['teal', 'Teal', 'uncommon', { hex: 0x18a29a }],
    ['blue', 'Blue', 'common', { hex: 0x2462c8 }],
    ['navy', 'Navy', 'common', { hex: 0x1a2650 }],
    ['purple', 'Purple', 'uncommon', { hex: 0x6a32b0 }],
    ['pink', 'Pink', 'uncommon', { hex: 0xec5aa0 }],
    ['babyblue', 'Baby blue', 'uncommon', { hex: 0x9ccaf0 }],
    ['mint', 'Mint', 'uncommon', { hex: 0x9ae8c8 }],
    ['olive', 'Army olive', 'common', { hex: 0x5a5e32 }],
    ['gunmetal', 'Gunmetal', 'uncommon', { hex: 0x3e434a }],
    ['bronze', 'Bronze', 'rare', { hex: 0x9a6a32 }],
    ['copper', 'Copper', 'rare', { hex: 0xb8643a }],
    ['candy', 'Candy apple', 'rare', { hex: 0xe0101a }],
    ['rosegold', 'Rose gold', 'epic', { hex: 0xe8a090 }],
    ['gold', 'Gold', 'epic', { hex: 0xe8b818 }],
  ],
  fire: [
    ['stock', 'Orange flames', null, { fire: [0xff6a10, 0xffc21e], lamp: 0xff9a3a }],
    ['red', 'Red hot', 'common', { fire: [0xe0180c, 0xff5a1a], lamp: 0xff4a2a }],
    ['gold', 'Golden', 'common', { fire: [0xffb400, 0xffe86a], lamp: 0xffc84a }],
    ['white', 'White hot', 'uncommon', { fire: [0xfff4e0, 0xffd27a], lamp: 0xfff0d0 }],
    ['blue', 'Gas blue', 'uncommon', { fire: [0x1a6aff, 0x7ad4ff], lamp: 0x5a9aff }],
    ['green', 'Copper green', 'uncommon', { fire: [0x18c84a, 0xa8ff5a], lamp: 0x5aff7a }],
    ['purple', 'Purple', 'rare', { fire: [0x8a2ae0, 0xd07aff], lamp: 0xb05aff }],
    ['pink', 'Pink', 'rare', { fire: [0xff3a9a, 0xffa0d0], lamp: 0xff6ab8 }],
    ['ice', 'Ice', 'rare', { fire: [0x7ae8ff, 0xf0ffff], lamp: 0xa8f0ff }],
    ['toxic', 'Toxic', 'rare', { fire: [0x9aff1a, 0xeaff6a], lamp: 0xb8ff3a }],
    ['sunset', 'Sunset', 'epic', { fire: [0xff3a5a, 0xffa01a], lamp: 0xff6a4a }],
    ['ocean', 'Ocean', 'epic', { fire: [0x1a8aff, 0x1ae8c8], lamp: 0x3ab8e8 }],
    ['ghost', 'Ghost fire', 'epic', { fire: [0xc8f0e8, 0x7ae8c8], lamp: 0xa8e8d8 }],
    ['black', 'Black flames', 'epic', { fire: [0x1a1418, 0x5a1a2a], lamp: 0x8a2a3a }],
    ['rainbow', 'Rainbow fire', 'legendary', { fire: RAINBOW, lamp: 0xffd8b0, cycle: true }],
    ['disco', 'Disco inferno', 'legendary', { fire: PARTY, lamp: 0xffc8e0, cycle: true, fast: true }],
  ],
  smoke: [
    ['stock', 'Grey', null, { smoke: [0x34302e] }],
    ['white', 'White', 'common', { smoke: [0xe8eaec] }],
    ['black', 'Black', 'common', { smoke: [0x121214] }],
    ['red', 'Red', 'uncommon', { smoke: [0xc8302a] }],
    ['blue', 'Blue', 'uncommon', { smoke: [0x2a6ad0] }],
    ['green', 'Green', 'uncommon', { smoke: [0x2aa84a] }],
    ['yellow', 'Yellow', 'uncommon', { smoke: [0xe8c81a] }],
    ['purple', 'Purple', 'rare', { smoke: [0x7a3ac8] }],
    ['pink', 'Pink', 'rare', { smoke: [0xf07ab8] }],
    ['orange', 'Orange', 'uncommon', { smoke: [0xf08a2a] }],
    ['rainbow', 'Rainbow smoke', 'legendary', { smoke: RAINBOW, cycle: true }],
    ['candyfloss', 'Candyfloss', 'epic', { smoke: [0xf07ab8, 0x6ab0f0] }],
  ],
  trail: [
    ['stock', 'No trail', null, {}],
    ['dust', 'Chalk dust', 'common', { trail: [0xf2f0ea] }],
    ['sparks', 'Sparks', 'uncommon', { trail: [0xffe060, 0xffa01a], sparks: true }],
    ['red', 'Red', 'common', { trail: [0xe0302a] }],
    ['blue', 'Blue', 'common', { trail: [0x2a7ae8] }],
    ['green', 'Green', 'common', { trail: [0x3ac85a] }],
    ['purple', 'Purple', 'uncommon', { trail: [0x9a4ae8] }],
    ['pink', 'Pink', 'uncommon', { trail: [0xf06ab0] }],
    ['leaves', 'Autumn leaves', 'uncommon', { trail: [0xc8641a, 0xe8a01a, 0x8a3a12] }],
    ['bubbles', 'Bubbles', 'rare', { trail: [0xcfeaff, 0xffffff], float: true }],
    ['stars', 'Stars', 'rare', { trail: [0xffffff, 0xfff2a0], sparks: true }],
    ['fireflies', 'Fireflies', 'rare', { trail: [0xd8ff5a, 0xfff07a], float: true }],
    ['gold', 'Gold glitter', 'epic', { trail: [0xffd23f, 0xfff0a0, 0xd4a21a], sparks: true }],
    ['confetti', 'Confetti', 'epic', { trail: PARTY }],
    ['rainbow', 'Rainbow', 'legendary', { trail: RAINBOW, cycle: true }],
    ['comet', 'Comet', 'legendary', { trail: [0xffffff, 0x7ad4ff, 0x3a6aff], sparks: true, big: true }],
  ],
  pattern: [
    ['stock', 'As it comes', null, {}],
    ['highway', 'Highway radial', 'common', { art: 'highway' }],
    ['allterrain', 'All-terrain', 'uncommon', { art: 'allterrain' }],
    ['slick', 'Racing slick', 'rare', { art: 'slick' }],
    ['tractor', 'Tractor bar', 'rare', { art: 'tractor' }],
    ['tractorrev', 'Tractor, backwards', 'uncommon', { art: 'tractorrev' }],
    ['worn', 'Worn highway', 'common', { art: 'worn' }],
    ['whitewall', 'Classic whitewall', 'epic', { art: 'whitewall' }],
  ],
  puff: [
    ['stock', 'Just dirt', null, {}],
    ['white', 'Talc', 'common', { puff: [0xf4f4f0] }],
    ['pink', 'Pink powder', 'uncommon', { puff: [0xf28cc0] }],
    ['blue', 'Blue powder', 'uncommon', { puff: [0x6ab0f0] }],
    ['green', 'Green powder', 'uncommon', { puff: [0x6ae07a] }],
    ['yellow', 'Yellow powder', 'uncommon', { puff: [0xf2d23a] }],
    ['holi', 'Colour run', 'rare', { puff: [0xf28cc0, 0x6ab0f0, 0xf2d23a, 0x6ae07a, 0xb07af0] }],
    ['confetti', 'Confetti', 'epic', { puff: PARTY }],
    ['gold', 'Gold dust', 'epic', { puff: [0xffd23f, 0xfff0a0] }],
    ['rainbow', 'Rainbow burst', 'legendary', { puff: RAINBOW }],
  ],
};

export const COSMETICS = [];
export const STOCK = {};
for (const slot of SLOT_IDS) {
  for (const [key, name, tier, look] of LIST[slot]) {
    const id = `${slot}.${key}`;
    COSMETICS.push(Object.freeze({ id, slot, key, name, tier: tier || 'stock', price: tier ? TIERS[tier].price : 0, ...look }));
    if (!tier) STOCK[slot] = id;
  }
}
Object.freeze(STOCK);
const BY_ID = new Map(COSMETICS.map((c) => [c.id, c]));
export const cosmeticById = (id) => (typeof id === 'string' && BY_ID.get(id)) || null;
export const itemsFor = (slot) => COSMETICS.filter((c) => c.slot === slot);
/** What a look costs in Lug-Nuts (an id or the item; 0 for stock, unknown or bad input). */
export function priceOf(c) {
  const x = typeof c === 'string' ? cosmeticById(c) : c;
  return x && Number.isFinite(x.price) && x.price > 0 ? x.price : 0;
}

/** Any object -> { slot: id } naming only real items in the right slot; anything else is that slot's stock item. */
export function cleanLook(look) {
  const out = {};
  const l = look && typeof look === 'object' ? look : {};
  for (const slot of SLOT_IDS) {
    const c = Object.hasOwn(l, slot) ? cosmeticById(l[slot]) : null;       // (its own: not something inherited)
    out[slot] = c && c.slot === slot ? c.id : STOCK[slot];
  }
  return out;
}

/** Only what differs from stock (what a two-player message carries). */
export function lookDiff(look) {
  const l = cleanLook(look), out = {};
  for (const slot of SLOT_IDS) if (l[slot] !== STOCK[slot]) out[slot] = l[slot];
  return out;
}

/** A wheel spec's .visual with the look's colours and words on it. The physics spec is never touched. */
export function applyLook(visual, look) {
  const v = { ...(visual || {}) };
  const l = cleanLook(look);
  const tread = cosmeticById(l.tread), wall = cosmeticById(l.wall), words = cosmeticById(l.words), rim = cosmeticById(l.rim);
  const pattern = cosmeticById(l.pattern);
  if (pattern.art) v.treadArt = pattern.art;
  if (tread.hex != null) v.tyreColor = tread.hex;
  if (wall.hex != null) { v.sidewallColor = wall.hex; v.sidewallStyle = wall.style; }
  if (words.key !== 'stock') v.brand = words.text;
  if (rim.hex != null && v.rimStyle && v.rimStyle !== 'none') v.rimPaint = rim.hex;
  return v;
}

// ---- the effects. Their functions take the look's items (lookItems, worked out once a run) rather than a look, so
// nothing is made anew each frame (CLAUDE.md rule 10). Colours go by time t (s), so rainbow ones change as they go.

/** { slot: item } for a look: work it out once (each throw), then hand it to the functions below every frame. */
export function lookItems(look) {
  const l = cleanLook(look), out = {};
  for (const slot of SLOT_IDS) out[slot] = cosmeticById(l[slot]);
  return out;
}
const STOCK_ITEMS = lookItems(null);
const item = (items, slot) => (items && items[slot] && items[slot].slot === slot ? items[slot] : STOCK_ITEMS[slot]);
const pickCycle = (cols, t, rate) => {
  const i = Math.floor((Number.isFinite(t) ? t : 0) * rate) % cols.length;
  return cols[i < 0 ? i + cols.length : i];
};

/** The two flame colours for this moment, into out (an array of 2). */
export function fireColours(items, t = 0, out = [0, 0]) {
  const c = item(items, 'fire');
  if (c.cycle) {
    const rate = c.fast ? 9 : 3;
    out[0] = pickCycle(c.fire, t, rate); out[1] = pickCycle(c.fire, t + 0.5 / rate, rate);
  } else { out[0] = c.fire[0]; out[1] = c.fire[1]; }
  return out;
}

/** The colour of the light a burning tyre throws at night. */
export function fireLamp(items) { return item(items, 'fire').lamp; }

export function smokeColour(items, t = 0, i = 0) {
  const c = item(items, 'smoke');
  return c.cycle ? pickCycle(c.smoke, t, 2) : c.smoke[(i >>> 0) % c.smoke.length];
}

/** The trail item, or null when there is none. */
export function trailOf(items) {
  const c = item(items, 'trail');
  return c.trail ? c : null;
}

/** Colour of the i-th trail puff at time t, or null for no trail. */
export function trailColour(items, t = 0, i = 0) {
  const c = trailOf(items);
  if (!c) return null;
  return c.cycle ? pickCycle(c.trail, t, 6) : c.trail[(i >>> 0) % c.trail.length];
}

/** The colours of the burst on a big landing, or null for just the dirt. */
export function puffColours(items) { return item(items, 'puff').puff || null; }
