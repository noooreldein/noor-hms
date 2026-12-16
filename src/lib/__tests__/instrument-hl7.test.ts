/**
 * HL7 v2 ORU^R01, read the same way: fields in, results out, no opinion attached.
 */
import { describe, expect, it } from 'vitest';
import { hl7Ack, parseHl7, unframeMllp } from '../lab/instruments/hl7';

const MESSAGE = [
  'MSH|^~\\&|COBAS|LAB|MADAR|LAB|20261217000100||ORU^R01|MSG00042|P|2.5',
  'PID|1||P-1001||أحمد سمير',
  'OBR|1||SP-100247|^^^K^1|||||||||||||||||||F',
  'OBX|1|NM|K^Potassium||7.2|mmol/L|3.5-5.1|H|||F||||20261216235900',
  'OBX|2|NM|NA^Sodium||139|mmol/L|136-145|N|||F||||20261216235900',
].join('\r');

describe('an HL7 result message', () => {
  it('reads one result per OBX, against the sample in the OBR', () => {
    const parsed = parseHl7(MESSAGE);
    expect(parsed.messageType).toBe('ORU^R01');
    expect(parsed.controlId).toBe('MSG00042');
    expect(parsed.results).toHaveLength(2);
    expect(parsed.results[0]).toMatchObject({ sampleId: 'SP-100247', testCode: 'K', value: '7.2', unit: 'mmol/L' });
  });

  it('refuses a message type it does not read, instead of half-reading it', () => {
    const adt = MESSAGE.replace('ORU^R01', 'ADT^A01');
    expect(() => parseHl7(adt)).toThrow(/ORU/);
  });

  it('strips MLLP framing', () => {
    expect(unframeMllp('\x0bMSH|a\r\x1c\r')).toBe('MSH|a\r');
  });

  it('answers with an ACK that repeats the control id', () => {
    const ack = hl7Ack({ controlId: 'MSG00042', accepted: true });
    expect(ack.startsWith('\x0b')).toBe(true);
    expect(ack).toContain('MSA|AA|MSG00042');
    expect(hl7Ack({ controlId: 'MSG00042', accepted: false, error: 'عينة غير معروفة' }))
      .toContain('MSA|AE|MSG00042|عينة غير معروفة');
  });
});
