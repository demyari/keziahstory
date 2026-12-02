// Checks the internet two-player link against the REAL public message brokers: for each one, a host and a
// joiner meet in a throw-away room and then exchange messages at the game's own rate for a few seconds
// (relay mode: Node has no WebRTC). Run it from a machine with normal internet access:
//   node tools/check-internet-link.mjs
// Prints one line per broker with delivery and delay. Exit code 1 only if none of them works.
import { InternetTransport, PUBLIC_BROKERS, randomCode } from '../js/net/internet.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const RATE = 9, SECONDS = 5;       // messages per second each way (the game sends about 8 when relayed)

async function tryBroker(brokers, label) {
  const code = randomCode() + '-' + randomCode();
  const host = new InternetTransport({ brokers, rtc: false }), join = new InternetTransport({ brokers, rtc: false });
  const t0 = Date.now();
  try {
    const got = { h: [], j: [] }, lat = { h: [], j: [] };
    host.onMessage = (m) => { got.h.push(m.i); lat.h.push(Date.now() - m.at); };
    join.onMessage = (m) => { got.j.push(m.i); lat.j.push(Date.now() - m.at); };
    const info = await host.host(code);
    const tHost = Date.now() - t0;
    await join.join(code, 20000);
    const tJoin = Date.now() - t0;
    const t1 = Date.now();
    while (!host.open && Date.now() - t1 < 5000) await wait(20);       // the host opens one message later than the joiner
    if (!host.open) throw new Error('the host never saw the joiner');
    const n = RATE * SECONDS;
    for (let i = 0; i < n; i++) { const at = Date.now(); join.send({ i, at, pad: 'x'.repeat(120) }); host.send({ i, at, pad: 'x'.repeat(120) }); await wait(1000 / RATE); }
    const t2 = Date.now();
    while ((got.h.length < n || got.j.length < n) && Date.now() - t2 < 6000) await wait(50);
    const disorder = (a) => a.reduce((c, v, k) => c + (k > 0 && v < a[k - 1] ? 1 : 0), 0);
    const med = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : -1);
    const max = (a) => (a.length ? Math.max(...a) : -1);
    const ok = got.h.length >= n * 0.9 && got.j.length >= n * 0.9;
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}: hosted in ${tHost} ms (${info.brokers} connected), joined after ${tJoin} ms | ` +
      `to host ${got.h.length}/${n} (${disorder(got.h)} out of order, delay median ${med(lat.h)} ms, worst ${max(lat.h)} ms) | ` +
      `to joiner ${got.j.length}/${n} (${disorder(got.j)} out of order, delay median ${med(lat.j)} ms, worst ${max(lat.j)} ms)`);
    return ok;
  } catch (e) {
    console.log(`FAIL ${label}: ${e && e.message || e} (after ${Date.now() - t0} ms)`);
    return false;
  } finally {
    host.close(); join.close();
    await wait(300);
  }
}

let good = 0;
for (const url of PUBLIC_BROKERS) if (await tryBroker([url], new URL(url).host)) good++;
const all = await tryBroker(PUBLIC_BROKERS, 'all together (what the game does)');
console.log(`${good} of ${PUBLIC_BROKERS.length} public brokers work on their own; all together: ${all ? 'works' : 'FAILS'}`);
process.exit(good > 0 || all ? 0 : 1);
