// Tyre Roll: Awhitu — the rare feats the result card makes a fuss of (js/game/highlights.js), and how rare each is.
//
// pct: how often it came up, per cent of throws, measured with tools/feat-sample.mjs (random tyre, size, spot, power,
// aim, loft and spin; scored as the game scores). MEASURED below says on how many throws. Left out on purpose:
//   - feats players can simply aim for (bowling a sheep or a cow): random throws make those look rarer than they are;
//   - feats that hang on what the sample leaves out (fire, explosions and so the damage-bill medals; ramps and hoops);
//   - medals that are common on their own ("Awhitu Legend", 2000+ points, came up in about a third of throws).
// Ramps make air commoner, so the air feats here are less rare in a game with ramps on: the card says "rare", never
// "1 in N".
export const MEASURED = 'tools/feat-sample.mjs, 4000 throws (2000 each with seeds 7 and 11, averaged)';

/** { id, name, desc, needs: medal ids (scoring.js _medals), pct } */
export const FEAT_TABLE = [
  { id: 'harbourrun', name: 'All the way down', desc: 'Rolled into the Manukau Harbour', needs: ['harbour'], pct: 0.05 },
  { id: 'giantkiller', name: 'Giant killer', desc: '2000 points from a tiny wheel', needs: ['legend', 'tiddler'], pct: 0.2 },
  { id: 'lobcentury', name: 'Lob of the century', desc: 'A 10 m lob and 2000 points', needs: ['legend', 'lobber'], pct: 0.1 },
  { id: 'moonlob', name: 'Moon lob', desc: 'Lobbed 10 m and 8 m high', needs: ['lobber', 'skyhigh'], pct: 0.25 },
  { id: 'roadhop', name: 'Road hop', desc: 'A 10 m lob, then over the road', needs: ['lobber', 'road'], pct: 0.45 },
  { id: 'hitchhiker', name: 'Hitchhiker', desc: 'A tiny wheel made it over the road', needs: ['road', 'tiddler'], pct: 0.85 },
  { id: 'airfreight', name: 'Air freight', desc: 'Half a tonne of rubber, 8 m up', needs: ['skyhigh', 'unit'], pct: 1.2 },
  { id: 'airmail', name: 'Air mail', desc: 'Lobbed 10 m and 2 s in the air', needs: ['flyer', 'lobber'], pct: 0.9 },
  { id: 'pocketrocket', name: 'Pocket rocket', desc: 'A tiny wheel, 8 m above the paddock', needs: ['skyhigh', 'tiddler'], pct: 1.4 },
  { id: 'flicked', name: 'Flick of the wrist', desc: 'A tiny wheel lobbed 10 m', needs: ['lobber', 'tiddler'], pct: 1.15 },
  { id: 'upaway', name: 'Up, up and away', desc: '8 m up and 500 m out', needs: ['longhaul', 'skyhigh'], pct: 1.85 },
  { id: 'flyover', name: 'Flyover', desc: '8 m up and over the road', needs: ['road', 'skyhigh'], pct: 1.75 },
  { id: 'paperplane', name: 'Paper plane', desc: 'A tiny wheel, 2 s in the air', needs: ['flyer', 'tiddler'], pct: 2.3 },
  { id: 'longhaulflight', name: 'Long-haul flight', desc: '2 s in the air and 500 m down the hill', needs: ['flyer', 'longhaul'], pct: 3.7 },
];
