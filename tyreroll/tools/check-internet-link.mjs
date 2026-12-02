// Checks the internet two-player link against the REAL public message brokers: a host and a joiner meet in a
// throw-away room, exchange position updates at the game's own rate for a few seconds, then a batch of
// must-arrive game events (relay mode: Node has no WebRTC). Run from a machine with normal internet access:
//   node tools/check-internet-link.mjs
// Prints one line per case; on a failure, the trace of what each side sent and received. Exit code 1 if the
// all-brokers case (what the game does) fails.
import { InternetTransport, PUBLIC_BROKERS, randomCode } from '../js/net/internet.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const RATE = 8, SECONDS = 4;       // position updates per second each way (what the game sends when relayed)

async function tryBrokers(brokers, label) {
  const code = randomCode() + '-' + randomCode();
  const t0 = Date.now();
  const trace = [];
  const dbg = (who) => (what, detail) => { if (trace.length < 400) trace.push(`    ${String(Date.now() - t0).padStart(6)} ms ${who} ${what} ${detail}`); };
  const host = new InternetTransport({ brokers, rtc: false, debug: dbg('HOST') }), join = new InternetTransport({ brokers, rtc: false, debug: dbg('JOIN') });
  let ok = false;
  try {
    const got = { hs: [], js: [], he: [], je: [] }, lat = [];
    host.onMessage = (m) => { if (m.t === 's') { got.hs.push(m.i); lat.push(Date.now() - m.at); } else got.he.push(m.i); };
    join.onMessage = (m) => { if (m.t === 's') { got.js.push(m.i); lat.push(Date.now() - m.at); } else got.je.push(m.i); };
    const info = await host.host(code);
    const tHost = Date.now() - t0;
    await join.join(code, 20000);
    const tJoin = Date.now() - t0;
    const t1 = Date.now();
    while (!host.open && Date.now() - t1 < 6000) await wait(20);
    if (!host.open) throw new Error('the joiner got in but the host never saw them');
    const n = RATE * SECONDS;
    for (let i = 0; i < n; i++) { const at = Date.now(); join.send({ t: 's', i, at, pad: 'x'.repeat(100) }); host.send({ t: 's', i, at, pad: 'x'.repeat(100) }); await wait(1000 / RATE); }
    const E = 12;
    for (let i = 0; i < E; i++) { join.send({ t: 'ev', i }); host.send({ t: 'ev', i }); await wait(120); }
    const t2 = Date.now();
    while ((got.he.length < E || got.je.length < E) && Date.now() - t2 < 8000) await wait(50);
    const inOrder = (a) => a.every((v, k) => v === k);
    const med = [...lat].sort((x, y) => x - y)[Math.floor(lat.length / 2)] ?? -1;
    const eventsOk = got.he.length === E && got.je.length === E && inOrder(got.he) && inOrder(got.je);
    ok = eventsOk && got.hs.length >= n * 0.8 && got.js.length >= n * 0.8;
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}: hosted in ${tHost} ms (${info.brokers} connected), joined after ${tJoin} ms | positions ${got.hs.length}/${n} and ${got.js.length}/${n} ` +
      `(delay median ${med} ms, worst ${lat.length ? Math.max(...lat) : -1} ms) | events ${got.he.length}/${E} and ${got.je.length}/${E}${eventsOk ? ', in order' : ' NOT complete or out of order'}`);
  } catch (e) {
    console.log(`FAIL ${label}: ${e && e.message || e} (after ${Date.now() - t0} ms)`);
  } finally {
    host.close(); join.close();
    await wait(400);
  }
  if (!ok) console.log(trace.slice(0, 120).join('\n'));
  return ok;
}

const names = PUBLIC_BROKERS.map((u) => new URL(u).host);
// what the game does, first and more than once (before the single-broker runs can upset any rate limits)
let all = 0;
for (let k = 1; k <= 3; k++) if (await tryBrokers(PUBLIC_BROKERS, `all together, try ${k}`)) all++;
let good = 0;
for (let i = 0; i < PUBLIC_BROKERS.length; i++) if (await tryBrokers([PUBLIC_BROKERS[i]], names[i])) good++;
console.log(`all together: ${all} of 3 tries worked; on their own: ${good} of ${PUBLIC_BROKERS.length} brokers work`);
process.exit(all === 3 ? 0 : 1);
