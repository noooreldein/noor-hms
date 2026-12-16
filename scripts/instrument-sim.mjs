#!/usr/bin/env node
/**
 * An analyser that does not exist.
 *
 * Speaks ASTM and HL7 over the same socket protocol a real instrument uses, and sends
 * the messages that break naive interfaces: a result for a sample we never sent, a
 * transmission repeated, a test code nobody ordered, a value that is not a value, and a
 * message split across two packets so the listener has to hold the pieces together.
 *
 *   PORT=5100 SAMPLE=SP-100247 node scripts/instrument-sim.mjs
 */
import { createConnection } from 'node:net';

const PORT = Number(process.env.PORT || 5100);
const HOST = process.env.HOST || '127.0.0.1';
const SAMPLE = process.env.SAMPLE || 'SP-100247';
const CODE = process.env.CODE || 'K';

/**
 * A framed ASTM message, the way an analyser sends it over a socket: STX, frame number,
 * records separated by CR, ETX, the checksum of everything between, then CR LF.
 */
const astm = (sampleId, code, value, flag = 'N') => {
  const body = [
    'H|\\^&|||SIM^1.0|||||||P|E1394-97|20261217010000',
    'P|1||||',
    `O|1|${sampleId}||^^^${code}^1|R|||||||N||||||||||||F`,
    `R|1|^^^${code}^1|${value}|mmol/L|3.5-5.1|${flag}|||F||||20261217005500`,
    'L|1|N',
  ].join('\r') + '\r';
  const sum = [...body].reduce((n, ch) => n + ch.charCodeAt(0), 0) & 0xff;
  return `\x021${body}\x03${sum.toString(16).toUpperCase().padStart(2, '0')}\r\n`;
};

const hl7 = (sampleId, code, value) => [
  'MSH|^~\\&|SIM|LAB|MADAR|LAB|20261217010000||ORU^R01|SIM0001|P|2.5',
  'PID|1||P-1||مريض',
  `OBR|1||${sampleId}|^^^${code}^1|||||||||||||||||||F`,
  `OBX|1|NM|${code}^Potassium||${value}|mmol/L|3.5-5.1|N|||F||||20261217005500`,
].join('\r') + '\r';

const MESSAGES = [
  ['ASTM accepted', astm(SAMPLE, CODE, '4.4')],
  ['ASTM same transmission again', astm(SAMPLE, CODE, '4.4')],
  ['ASTM sample we never sent', astm('SP-NOT-OURS', CODE, '4.1')],
  ['ASTM test nobody ordered', astm(SAMPLE, 'ZZZ', '4.1')],
  ['ASTM value that is not a value', astm(SAMPLE, CODE, '   ')],
  ['HL7 accepted', '\x0b' + hl7(SAMPLE, CODE, '4.6') + '\x1c\r'],
];

function send(payload, { split = false } = {}) {
  return new Promise(resolve => {
    const socket = createConnection({ port: PORT, host: HOST }, () => {
      const buf = Buffer.from(payload, 'latin1');
      if (split) {
        // a real serial link delivers in pieces; the listener must not answer half a message
        const half = Math.floor(buf.length / 2);
        socket.write(buf.subarray(0, half));
        setTimeout(() => socket.write(buf.subarray(half)), 120);
      } else {
        socket.write(buf);
      }
    });
    let reply = '';
    socket.on('data', d => { reply += d.toString('latin1'); });
    socket.on('close', () => resolve(reply));
    socket.on('error', e => resolve(`ERROR ${e.message}`));
    setTimeout(() => socket.end(), 900);
  });
}

for (const [label, payload] of MESSAGES) {
  const reply = await send(payload, { split: label === 'HL7 accepted' });
  const msa = reply.match(/MSA\|(AA|AE)\|?([^|\r]*)/);
  const accepted = reply.includes('L|1|N') || msa?.[1] === 'AA';
  console.log(`${label}: ${accepted ? 'ACK' : 'NAK'}${msa ? ` (${msa[1]})` : ''}`);
}
