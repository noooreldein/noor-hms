/**
 * ASTM E1394-97, the protocol analysers actually speak.
 *
 * Read-only on purpose: this module turns bytes into a neutral list of results. It does
 * not interpret them, does not compare them to anything and does not decide what they
 * mean. The instrument produced the number; we carry it.
 *
 * Framing: an optional STX (0x02), a frame number, the message text, ETX (0x03) or ETB
 * (0x17) for a continuation, a checksum, then CR LF. Records end with CR, fields are
 * separated by `|`, components by `^`, repeats by `\`, and escapes start with `&`.
 */

export interface InstrumentResult {
  /** The sample id the instrument was given, which is our specimen barcode. */
  sampleId: string;
  /** The test code as the instrument knows it. */
  testCode: string;
  /** The value exactly as transmitted: no rounding, no conversion, no unit maths. */
  value: string;
  unit: string | null;
  /** The instrument's own flag character (N, H, L, …), kept as data, not as a verdict. */
  instrumentFlag: string | null;
  /** F final, P preliminary, C correction, X cannot be done — ASTM field 9 of the R record. */
  status: string;
  measuredAt: Date | null;
  /** The record as received, so a disputed result can be read back verbatim. */
  raw: string;
}

export interface AstmMessage {
  protocol: 'ASTM';
  /** The analyser's own name, from the H record, so a result can say who produced it. */
  sender: string | null;
  results: InstrumentResult[];
  /** Sample ids the message mentions, in order, so an unknown one can be answered. */
  sampleIds: string[];
}

/** Strip the frame envelope: STX, frame number, checksum and terminators. */
export function unframe(raw: string): { text: string; checksumOk: boolean | null } {
  let text = raw.replace(/\r\n/g, '\r').replace(/\n/g, '\r');
  text = text.replace(/^\x02/, '');
  // frame number is the first byte after STX, in the printable range
  text = text.replace(/^\d/, '');
  const etx = text.search(/[\x03\x17]/);
  let checksumOk: boolean | null = null;
  if (etx >= 0) {
    const after = text.slice(etx + 1);
    const declared = after.match(/^([0-9A-Fa-f]{2})/);
    const body = text.slice(0, etx);
    if (declared) {
      // the checksum is the low byte of the sum of the message characters
      const sum = [...body].reduce((n, ch) => n + ch.charCodeAt(0), 0) & 0xff;
      checksumOk = sum === parseInt(declared[1], 16);
    }
    text = body;
  }
  return { text, checksumOk };
}

const fields = (record: string) => record.split('|');

/** The components of one field, split on `^`. */
const parts = (field: string | undefined) => (field ?? '').split('^');

export function parseAstm(raw: string): AstmMessage {
  const { text } = unframe(raw);
  const records = text.split('\r').filter(r => r.trim().length > 0);
  const results: InstrumentResult[] = [];
  const sampleIds: string[] = [];
  let sender: string | null = null;

  for (const record of records) {
    const type = record[0];
    const f = fields(record);

    if (type === 'H') {
      // H|\^&|||sender^version|… — the analyser names itself here
      sender = parts(f[4])[0]?.trim() || null;
    }

    if (type === 'O') {
      // O|seq|sampleId^instrumentSampleId|instrumentSpecimenId|testId^^^code…
      const sampleId = parts(f[2])[0]?.trim();
      if (sampleId && !sampleIds.includes(sampleId)) sampleIds.push(sampleId);
    }

    if (type === 'P') {
      // a patient record carries no result; it is kept only so the message is not
      // silently half-read
      continue;
    }

    if (type === 'R') {
      // R|seq|^^^testCode|value|unit|referenceRange|flag|||status|…|measuredAt
      const testCode = parts(f[2])[3]?.trim() ?? '';
      const value = (f[3] ?? '').trim();
      // Instruments disagree about which field carries the completion time, so the
      // timestamp is taken from wherever it actually is rather than from one convention.
      const measuredRaw = (f.slice(9).find(x => /^\d{14}/.test((x ?? '').trim())) ?? '').trim();
      results.push({
        sampleId: sampleIds[sampleIds.length - 1] ?? '',
        testCode,
        value,
        unit: f[4]?.trim() || null,
        instrumentFlag: f[6]?.trim() || null,
        status: (f[8] ?? '').trim().toUpperCase() || 'F',
        measuredAt: measuredRaw ? parseAstmTime(measuredRaw) : null,
        raw: record,
      });
    }
  }

  return { protocol: 'ASTM', sender, results, sampleIds };
}

/** ASTM timestamps: YYYYMMDDHHMMSS, sometimes with a fraction. */
export function parseAstmTime(text: string): Date | null {
  const m = text.match(/^(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?/);
  if (!m) return null;
  const [, y, mo, d, h = '00', mi = '00', s = '00'] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The acknowledgement an analyser expects, with our checksum. */
export function astmAck({ accepted }: { accepted: boolean }): string {
  const body = `H|\\^&|||MADAR^1.0|||||||P|E1394-97|${stampNow()}\r` +
    `L|1|${accepted ? 'N' : 'E'}\r`;
  const sum = [...body].reduce((n, ch) => n + ch.charCodeAt(0), 0) & 0xff;
  return `\x02${(1).toString(16).toUpperCase()}${body}\x03${sum.toString(16).toUpperCase().padStart(2, '0')}\r\n`;
}

function stampNow(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
