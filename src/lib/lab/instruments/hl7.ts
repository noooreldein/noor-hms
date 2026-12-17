/**
 * HL7 v2, the other half of the world.
 *
 * Same rule as ASTM: this module reads and reports, it does not interpret. MLLP framing
 * is VT (0x0b) … FS (0x1c) CR; segments end with CR; fields with `|`, components `^`,
 * repeats `~`, sub-components `&`.
 *
 * Only what a lab instrument sends is read here: ORU^R01 (unsolicited result) with OBX
 * segments. Anything else is refused by type rather than half-read.
 */

import type { InstrumentResult } from './astm';

export interface Hl7Message {
  protocol: 'HL7';
  /** MSH-3: the sending application, which is the analyser's name. */
  sender: string | null;
  messageType: string;
  controlId: string | null;
  results: InstrumentResult[];
  sampleIds: string[];
}

export function unframeMllp(raw: string): string {
  return raw.replace(/^\x0b/, '').replace(/\x1c\r?$/, '').replace(/\x1c$/, '');
}

const fields = (segment: string) => segment.split('|');
const parts = (field: string | undefined) => (field ?? '').split('^');

/** HL7 TS: YYYYMMDDHHMMSS[±ZZZZ]. */
export function parseHl7Time(text: string): Date | null {
  const m = text.match(/^(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?/);
  if (!m) return null;
  const [, y, mo, d, h = '00', mi = '00', s = '00'] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseHl7(raw: string): Hl7Message {
  const text = unframeMllp(raw).replace(/\r\n/g, '\r');
  const segments = text.split('\r').filter(s => s.trim().length > 0);

  const msh = segments.find(s => s.startsWith('MSH'));
  if (!msh) throw new Error('HL7: لا يوجد مقطع MSH في الرسالة');
  const mshFields = fields(msh);
  const messageType = (mshFields[8] ?? '').trim();
  const controlId = (mshFields[9] ?? '').trim() || null;
  const sender = (mshFields[2] ?? '').trim() || null;

  if (!messageType.startsWith('ORU')) {
    throw new Error(`HL7: نوع الرسالة ${messageType || 'غير معروف'} غير مدعوم — نقرأ ORU^R01 بس`);
  }

  const sampleIds: string[] = [];
  const results: InstrumentResult[] = [];
  let currentSample = '';

  for (const segment of segments) {
    const f = fields(segment);
    if (segment.startsWith('OBR')) {
      // OBR|1|placerOrderNumber|fillerOrderNumber|… — the specimen id rides in OBR-3,
      // with OBR-2 as the fallback the instruments use when they were not given one
      currentSample = (f[3] ?? '').trim() || (f[2] ?? '').trim();
      if (currentSample && !sampleIds.includes(currentSample)) sampleIds.push(currentSample);
      continue;
    }
    if (!segment.startsWith('OBX')) continue;

    // OBX|seq|valueType|code^name|…|value|unit|referenceRange|flag|||status|…|time
    const testCode = parts(f[3])[0]?.trim() ?? '';
    const value = (f[5] ?? '').trim();
    const measuredRaw = (f.slice(10).find(x => /^\d{12,14}/.test((x ?? '').trim())) ?? '').trim();
    results.push({
      sampleId: currentSample,
      testCode,
      value,
      unit: (f[6] ?? '').trim() || null,
      instrumentFlag: (f[8] ?? '').trim() || null,
      status: ((f[11] ?? '').trim() || 'F').toUpperCase(),
      measuredAt: measuredRaw ? parseHl7Time(measuredRaw) : null,
      raw: segment,
    });
  }

  return { protocol: 'HL7', sender, messageType, controlId, results, sampleIds };
}

/** The ACK an HL7 sender expects, framed in MLLP. */
export function hl7Ack({ controlId, accepted, error }: { controlId: string | null; accepted: boolean; error?: string }): string {
  const now = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
  const msh = `MSH|^~\\&|MADAR|LAB|INSTRUMENT|LAB|${stamp}||ACK|${controlId ?? stamp}|P|2.5`;
  const msa = `MSA|${accepted ? 'AA' : 'AE'}|${controlId ?? ''}${accepted ? '' : `|${error ?? ''}`}`;
  return `\x0b${msh}\r${msa}\r\x1c\r`;
}
