// How good is the picture of the other player's tyre? Runs a tyre with a known true path over simulated links
// and measures the old way of drawing it (v1.15) against the new one (js/net/playout.js).
//   node tools/net-check.mjs
// These are simulated links with made-up but plausible delay, jitter and loss. They show the method works; they
// are not measurements of any real phone or network.
import { makeTruth, makeSamples, carry, watch, LINKS } from '../tests/lib/netsim.mjs';
import { LINK } from '../js/net/playout.js';

const truth = makeTruth({ speed: 22 });      // about 80 km/h
const f = (v, n = 2) => v.toFixed(n).padStart(7);
console.log('link                      way   behind  path error (m)    worst frame  stalls  back-  wheel turn');
console.log('                                  (ms)    typical   worst  lurch (m)            wards  error (deg/frame)');
for (const [id, L] of Object.entries(LINKS)) {
  const link = LINK[L.link];
  // v1.15 used one ordered, reliable channel on every link
  const oldDel = carry(makeSamples(truth, { sendMs: L.sendOld }), { ...L.net, ordered: true, rto: L.net.rto || 200 });
  const newDel = carry(makeSamples(truth, { sendMs: link.sendMs }), L.net);
  for (const [kind, del] of [['old', oldDel], ['new', newDel]]) {
    const m = watch(del, truth, kind, link);
    console.log(`${(kind === 'old' ? L.label : '').padEnd(25)} ${kind}  ${f(m.behindMs, 0)}  ${f(m.posRms)}  ${f(m.posMax)}  ${f(m.stepWorst)}   ${String(m.stalls).padStart(6)}  ${String(m.backwards).padStart(5)}  ${f(m.spinMax, 1)}`);
  }
}
