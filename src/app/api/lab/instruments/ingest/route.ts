/**
 * Where an analyser's results arrive.
 *
 * An instrument has no session and never will, so it presents a token issued to its lab.
 * The message is parsed by the same code the tests use, and every observation gets an
 * answer: what was stored, and what was refused and why. The reply is the protocol's own
 * acknowledgement, so the analyser knows whether to keep or resend the message.
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { bad, ok } from '@/lib/api';
import { astmAck, parseAstm } from '@/lib/lab/instruments/astm';
import { hl7Ack, parseHl7 } from '@/lib/lab/instruments/hl7';
import { ingestResults } from '@/lib/lab/instruments/ingest';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const token = req.headers.get('x-instrument-token') ?? '';
  if (!token) return bad('مطلوب توكن الجهاز', 401);

  const clinic = await prisma.clinic.findFirst({
    where: { instrumentToken: token },
    select: { id: true },
  });
  if (!clinic) return bad('توكن الجهاز غير معروف', 401);

  const body = await req.json().catch(() => ({}));
  const message = String(body?.message ?? '');
  if (!message) return bad('مطلوب نص الرسالة');

  const protocol = String(body?.protocol ?? '').toUpperCase()
    || (message.includes('\x0b') || message.startsWith('MSH') ? 'HL7' : 'ASTM');

  try {
    if (protocol === 'HL7') {
      const parsed = parseHl7(message);
      const report = await ingestResults(clinic.id, parsed.results, parsed.sender);
      return ok({
        protocol, ...report,
        ack: hl7Ack({
          controlId: parsed.controlId,
          accepted: report.complete,
          error: report.complete ? undefined : report.outcomes.find(o => o.kind !== 'ACCEPTED' && o.kind !== 'DUPLICATE')?.kind,
        }),
      });
    }

    const parsed = parseAstm(message);
    const report = await ingestResults(clinic.id, parsed.results, parsed.sender);
    return ok({ protocol: 'ASTM', ...report, ack: astmAck({ accepted: report.complete }) });
  } catch (error: any) {
    return bad(error?.message ?? 'الرسالة غير مفهومة', 400);
  }
}
