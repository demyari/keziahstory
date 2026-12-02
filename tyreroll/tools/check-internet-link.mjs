// Checks the internet two-player link against the REAL public message brokers: for each one, a host and a
// joiner meet in a throw-away room and swap a few messages (relay mode: Node has no WebRTC). Run it from a
// machine with normal internet access:   node tools/check-internet-link.mjs
// Prints one line per broker. Exit code 1 only if none of them works.
import { InternetTransport, PUBLIC_BROKERS, randomCode } from '../js/net/internet.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function tryBroker(brokers, label) {
  const code = randomCode() + '-' + randomCode();
  const host = new InternetTransport({ brokers, rtc: false }), join = new InternetTransport({ brokers, rtc: false });
  const t0 = Date.now();
  try {
    const got = { h: [], j: [] };
    host.onMessage = (m) => got.h.push(m); join.onMessage = (m) => got.j.push(m);
    const info = await host.host(code);
    const tHost = Date.now() - t0;
    await join.join(code, 20000);
    const tJoin = Date.now() - t0;
    for (let i = 0; i < 10; i++) { join.send({ i }); host.send({ i }); await wait(40); }
    const t1 = Date.now();
    while ((got.h.length < 10 || got.j.length < 10) && Date.now() - t1 < 8000) await wait(50);
    const inOrder = (a) => a.every((m, k) => m.i === k);
    const ok = got.h.length === 10 && got.j.length === 10 && inOrder(got.h) && inOrder(got.j);
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}: hosted in ${tHost} ms (${info.brokers} connected), joined after ${tJoin} ms, host received ${got.h.length}/10, joiner received ${got.j.length}/10${ok ? '' : ' (lost or out of order)'}`);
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
