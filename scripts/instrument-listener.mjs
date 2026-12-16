#!/usr/bin/env node
/**
 * The TCP end an analyser talks to.
 *
 * An analyser opens a socket and pushes a message; it has no session, no cookies and no
 * idea what an API is. This process owns the socket, frames what arrives (ASTM ends at
 * ETX/ETB, HL7 at FS), hands the message to the app's own ingest route, and writes the
 * protocol's acknowledgement back on the same connection. Parsing and storing stay in
 * one place — this file only carries bytes.
 *
 *   APP=http://127.0.0.1:3322 TOKEN=lab-demo-instrument-token node scripts/instrument-listener.mjs
 */
import { createServer } from 'node:net';

const PORT = Number(process.env.PORT || 5100);
const APP = process.env.APP || 'http://127.0.0.1:3322';
const TOKEN = process.env.TOKEN || '';

const detect = buf => (buf[0] === 0x0b || buf.toString('latin1').startsWith('MSH') ? 'HL7' : 'ASTM');
const end = buf => {
  const etx = buf.indexOf(0x03);
  const etb = buf.indexOf(0x17);
  const fs = buf.indexOf(0x1c);
  const candidates = [etx, etb, fs].filter(i => i >= 0);
  return candidates.length ? Math.min(...candidates) : -1;
};

const server = createServer(socket => {
  let buffer = Buffer.alloc(0);
  socket.on('data', async chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    const cut = end(buffer);
    if (cut < 0) return; // the message is not finished; a real link sends in pieces

    // keep anything after the terminator: a second message can arrive in the same packet
    const tail = buffer.slice(cut + 1);
    const raw = buffer.slice(0, cut + 1).toString('latin1');
    buffer = tail;

    const protocol = detect(Buffer.from(raw, 'latin1'));
    try {
      const res = await fetch(`${APP}/api/lab/instruments/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-instrument-token': TOKEN },
        body: JSON.stringify({ protocol, message: raw }),
      });
      const data = await res.json();
      if (!res.ok) {
        console.log(`[${protocol}] refused: ${data?.error ?? res.status}`);
        socket.write(protocol === 'HL7' ? '\x0bMSH|^~\\&|MADAR|||ACK|\rMSA|AE||refused\r\x1c\r' : '\x02\x03\r\n');
        return;
      }
      console.log(`[${protocol}] accepted=${data.accepted} refused=${data.refused} ` +
        data.outcomes.map(o => `${o.kind}:${o.testCode}`).join(','));
      socket.write(Buffer.from(data.ack, 'latin1'));
    } catch (error) {
      console.log(`[${protocol}] app unreachable: ${error.message}`);
      socket.write(protocol === 'HL7' ? '\x0bMSH|^~\\&|MADAR|||ACK|\rMSA|AE||unreachable\r\x1c\r' : '\x02\x03\r\n');
    }
  });
  socket.on('error', err => console.log('socket error', err.message));
});

server.listen(PORT, () => console.log(`instrument listener on ${PORT} -> ${APP}`));
