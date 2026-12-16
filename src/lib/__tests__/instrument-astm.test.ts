/**
 * The instrument's own message, read as data.
 *
 * These are the parser's tests, not the ingest's: nothing here decides what a result
 * means. A field that the analyser did not send stays empty rather than being invented.
 */
import { describe, expect, it } from 'vitest';
import { astmAck, parseAstm, parseAstmTime, unframe } from '../lab/instruments/astm';

const MESSAGE = [
  'H|\\^&|||Roche^cobas c311|||||||P|E1394-97|20261217000100',
  'P|1||||',
  'O|1|SP-100247||^^^K^1|R|||||||N||||||||||||F',
  'R|1|^^^K^1|7.2|mmol/L|3.5-5.1|H|||F||||20261216235900',
  'R|2|^^^NA^1|139|mmol/L|136-145|N|||F||||20261216235900',
  'L|1|N',
].join('\r');

describe('an ASTM result message', () => {
  it('reads one result per R record, with the sample id from the O record', () => {
    const parsed = parseAstm(MESSAGE);
    expect(parsed.results).toHaveLength(2);
    expect(parsed.sampleIds).toEqual(['SP-100247']);
    expect(parsed.results[0]).toMatchObject({
      sampleId: 'SP-100247', testCode: 'K', value: '7.2', unit: 'mmol/L', status: 'F',
    });
    expect(parsed.results[1].testCode).toBe('NA');
  });

  it('keeps the instrument flag as data rather than a verdict', () => {
    const parsed = parseAstm(MESSAGE);
    expect(parsed.results[0].instrumentFlag).toBe('H');
    // nothing in the parsed shape says «critical» — that is the lab's comparison to make
    expect(Object.keys(parsed.results[0])).not.toContain('flag');
  });

  it('carries the measured time and the raw record', () => {
    const parsed = parseAstm(MESSAGE);
    expect(parsed.results[0].measuredAt?.getFullYear()).toBe(2026);
    expect(parsed.results[0].measuredAt?.getMonth()).toBe(11); // December
    expect(parsed.results[0].raw).toContain('|7.2|');
  });

  it('accepts a framed message and verifies its checksum', () => {
    const body = MESSAGE + '\r';
    const sum = [...body].reduce((n, ch) => n + ch.charCodeAt(0), 0) & 0xff;
    const framed = `\x021${body}\x03${sum.toString(16).toUpperCase().padStart(2, '0')}\r\n`;
    const { checksumOk } = unframe(framed);
    expect(checksumOk).toBe(true);
    expect(parseAstm(framed).results).toHaveLength(2);
  });

  it('flags a checksum that does not match instead of trusting the frame', () => {
    const framed = `\x021${MESSAGE}\r\x03FF\r\n`;
    expect(unframe(framed).checksumOk).toBe(false);
  });

  it('builds an acknowledgement with a checksum an analyser can verify', () => {
    const ack = astmAck({ accepted: true });
    expect(ack.startsWith('\x02')).toBe(true);
    const { checksumOk } = unframe(ack);
    expect(checksumOk).toBe(true);
    expect(ack).toContain('L|1|N');
  });

  it('reads a time in ASTM format', () => {
    expect(parseAstmTime('20261216235900')?.getHours()).toBe(23);
    expect(parseAstmTime('nonsense')).toBeNull();
  });
});
