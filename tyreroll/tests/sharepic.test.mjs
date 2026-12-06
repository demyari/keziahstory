// Result card: "share a picture". What goes on the picture and in the message is worked out here, without a DOM; the
// drawing itself is checked in the browser. On the phone the picture goes to Android's share sheet through the app's
// TyreShare bridge (a WebView has no Web Share); in a browser, Web Share with a file where it works, else a download.
import test from 'node:test';
import assert from 'node:assert/strict';
import { shareData, shareCaption, shareRoute, shareFileName, MAX_TEXT } from '../js/ui/sharePic.js';

const lines = [
  { label: 'Distance', value: '512 m', points: 512 },
  { label: 'Big air', value: '6.1 m high', points: 122 },
  { label: 'Fence posts snapped', value: 'x4', points: 240 },
  { label: 'Bounces', value: '11', points: 31 },
];

test('the picture shows the score, where, which tyre, the best moments and the stamp', () => {
  const d = shareData({ total: 2480.4, headline: 'Sweet as!', lines }, { tyreName: 'Car tyre', siteName: 'Trig' }, [0, 2, 1], [true, false, false],
    { stamp: 'Personal best!', medal: { id: 'silver', letter: 'S', name: 'Silver' } });
  assert.equal(d.total, 2480);
  assert.equal(d.headline, 'Sweet as!');
  assert.equal(d.where, 'Trig · Car tyre');
  assert.deepEqual(d.moments.map((m) => [m.label, m.value, m.points, m.record]),
    [['Distance', '512 m', 512, true], ['Fence posts snapped', 'x4', 240, false], ['Big air', '6.1 m high', 122, false]]);
  assert.equal(d.stamp, 'Personal best!');
  assert.deepEqual(d.medal, { id: 'silver', letter: 'S', name: 'Silver' });
});

test('whatever comes in, the picture gets short, clean text and at most three moments', () => {
  const long = 'x'.repeat(500);
  const d = shareData({ total: NaN, headline: long + '\n\u0007', lines: [...lines, ...lines] }, { tyreName: long, siteName: '' },
    [0, 1, 2, 3, 4, 5, 99, -1, 'a'], null, { stamp: 7, medal: { id: '<b>', letter: 'Q', name: 'x' } });
  assert.equal(d.total, 0);
  assert.ok(d.headline.length <= MAX_TEXT && !/[\u0000-\u001f]/.test(d.headline));
  assert.ok(d.where.length <= MAX_TEXT * 2 + 3);
  assert.equal(d.moments.length, 3);
  assert.equal(d.stamp, '');
  assert.equal(d.medal, null, 'only a real medal');
  const empty = shareData(null, null, null, null, null);
  assert.deepEqual([empty.total, empty.headline, empty.where, empty.moments.length, empty.stamp, empty.medal], [0, '', '', 0, '', null]);
});

test('the message says the score, the spot and the game', () => {
  const d = shareData({ total: 828, headline: 'Sweet as!', lines }, { tyreName: 'Car tyre', siteName: 'Harbour View' }, [0], [], {});
  assert.equal(shareCaption(d), '828 points at Harbour View with a car tyre in Tyre Roll: Awhitu');
  assert.equal(shareCaption(shareData({ total: 5 }, {}, [], [], {})), '5 points in Tyre Roll: Awhitu');
  assert.equal(shareCaption(shareData({ total: 5 }, { tyreName: 'Car tyre 175/65R14' }, [], [], {})), '5 points with a car tyre 175/65R14 in Tyre Roll: Awhitu', 'a tyre size keeps its capital R');
  assert.ok(shareCaption(shareData({ total: 9 }, { siteName: 'y'.repeat(900), tyreName: 'z'.repeat(900) }, [], [], {})).length <= 300);
});

test('the app\'s share sheet first, then Web Share, then a download; nothing at all is said as such', () => {
  assert.equal(shareRoute({ TyreShare: { sharePicture() {} } }), 'native');
  assert.equal(shareRoute({ TyreShare: {}, navigator: { share() {}, canShare() { return true; } } }), 'web', 'a bridge without the method is not used');
  assert.equal(shareRoute({ navigator: { share() {} }, document: {} }), 'download', 'no canShare: files cannot be shared');
  assert.equal(shareRoute({ navigator: {}, document: {} }), 'download');
  assert.equal(shareRoute({}), null);
  assert.equal(shareRoute(null), null);
});

test('the file has a plain name', () => {
  assert.equal(shareFileName(1733500000000), 'tyre-roll-1733500000000.jpg');
  assert.match(shareFileName(NaN), /^tyre-roll-\d+\.jpg$/);
  assert.match(shareFileName(-5), /^tyre-roll-\d+\.jpg$/);
});
