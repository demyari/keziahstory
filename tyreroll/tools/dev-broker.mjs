// A tiny stand-in for a public MQTT message broker (MQTT 3.1.1 over WebSocket, QoS 0 only), for testing the
// internet two-player link on one machine, or for running your own relay.
// Usage: node tools/dev-broker.mjs [port]      then open the game with  ?brokers=ws://localhost:8091
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';

/** opts.drop: fraction of published messages to lose (0..1); opts.connackDelay: ms before accepting a client. For tests. */
export function startBroker(port = 8091, opts = {}) {
  const drop = opts.drop || 0;
  const connackDelay = opts.connackDelay || 0;      // ms to wait before accepting a client (a slow, far-away broker)
  const clients = new Set();
  const stats = { connects: 0, publishes: 0, bytes: 0 };
  const server = createServer((req, res) => { res.writeHead(426); res.end('WebSocket only'); });
  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) { socket.destroy(); return; }
    const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    const proto = String(req.headers['sec-websocket-protocol'] || '').split(',').map((s) => s.trim()).includes('mqtt') ? 'Sec-WebSocket-Protocol: mqtt\r\n' : '';
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n${proto}\r\n`);
    const c = { socket, subs: new Set(), ws: Buffer.alloc(0), mq: Buffer.alloc(0), frag: [] };
    clients.add(c);
    const sendFrame = (payload, opcode = 2) => {
      const n = payload.length;
      const head = n < 126 ? Buffer.from([0x80 | opcode, n]) : n < 65536 ? Buffer.from([0x80 | opcode, 126, n >> 8, n & 255])
        : Buffer.concat([Buffer.from([0x80 | opcode, 127, 0, 0, 0, 0]), Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255])]);
      try { socket.write(Buffer.concat([head, payload])); } catch (e) { /* gone */ }
    };
    c.send = sendFrame;
    const onMqtt = (type, flagsByte, body, raw) => {
      if (type === 1) { stats.connects++; if (connackDelay) setTimeout(() => sendFrame(Buffer.from([0x20, 2, 0, 0])), connackDelay); else sendFrame(Buffer.from([0x20, 2, 0, 0])); }
      else if (type === 8) {                                   // SUBSCRIBE
        const id = body.subarray(0, 2); let o = 2; const codes = [];
        while (o < body.length) { const l = (body[o] << 8) | body[o + 1]; c.subs.add(body.subarray(o + 2, o + 2 + l).toString('utf8')); o += 2 + l + 1; codes.push(0); }
        sendFrame(Buffer.concat([Buffer.from([0x90, 2 + codes.length]), id, Buffer.from(codes)]));
      } else if (type === 3) {                                 // PUBLISH: forward as-is to every subscriber of that exact topic
        const l = (body[0] << 8) | body[1], topic = body.subarray(2, 2 + l).toString('utf8');
        stats.publishes++; stats.bytes += raw.length;
        for (const o of clients) if (o.subs.has(topic) && !(drop > 0 && Math.random() < drop)) o.send(raw);
      } else if (type === 12) sendFrame(Buffer.from([0xd0, 0]));
      else if (type === 14) socket.end();
    };
    const feedMqtt = (chunk) => {
      c.mq = Buffer.concat([c.mq, chunk]);
      let o = 0;
      while (c.mq.length - o >= 2) {
        let len = 0, mul = 1, i = o + 1, ok = false;
        for (; i < c.mq.length && i < o + 5; i++) { len += (c.mq[i] & 127) * mul; mul *= 128; if (!(c.mq[i] & 128)) { ok = true; i++; break; } }
        if (!ok || c.mq.length - i < len) break;
        onMqtt(c.mq[o] >> 4, c.mq[o] & 15, c.mq.subarray(i, i + len), c.mq.subarray(o, i + len));
        o = i + len;
      }
      c.mq = c.mq.subarray(o);
    };
    socket.on('data', (d) => {
      c.ws = Buffer.concat([c.ws, d]);
      for (;;) {
        if (c.ws.length < 2) return;
        const fin = c.ws[0] & 0x80, op = c.ws[0] & 15, masked = c.ws[1] & 0x80;
        let n = c.ws[1] & 127, o = 2;
        if (n === 126) { if (c.ws.length < 4) return; n = c.ws.readUInt16BE(2); o = 4; }
        else if (n === 127) { if (c.ws.length < 10) return; n = Number(c.ws.readBigUInt64BE(2)); o = 10; }
        const need = o + (masked ? 4 : 0) + n;
        if (c.ws.length < need) return;
        let payload = c.ws.subarray(o + (masked ? 4 : 0), need);
        if (masked) { const m = c.ws.subarray(o, o + 4); payload = Buffer.from(payload); for (let i = 0; i < n; i++) payload[i] ^= m[i & 3]; }
        c.ws = c.ws.subarray(need);
        if (op === 8) { socket.end(); return; }
        if (op === 9) { sendFrame(payload, 10); continue; }
        if (op === 2 || op === 0) { c.frag.push(payload); if (fin) { feedMqtt(Buffer.concat(c.frag)); c.frag = []; } }
      }
    });
    const gone = () => clients.delete(c);
    socket.on('close', gone); socket.on('error', gone);
  });
  return new Promise((resolve) => server.listen(port, () => resolve({ port: server.address().port, stats,
    close: () => new Promise((r) => { for (const c of clients) c.socket.destroy(); server.close(() => r()); }) })));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const b = await startBroker(+(process.argv[2] || 8091));
  console.log(`stand-in message broker listening on ws://localhost:${b.port}`);
}
