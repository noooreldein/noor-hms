/**
 * Taking a result from an instrument.
 *
 * The rule this file exists to obey: the analyser produced the number, and the system
 * carries it. Nothing here decides what the value means, whether it is acceptable, or
 * what should happen next. It matches the result to the specimen and the test it claims
 * to belong to, stores it, and reports back per observation what it did — including
 * every case where it did nothing, because an instrument whose result vanished without
 * an answer is worse than one that is told plainly.
 */
import { prisma } from '../../db';
import { enterResult } from '../orders';
import type { InstrumentResult } from './astm';

export type IngestOutcome =
  | { kind: 'ACCEPTED'; sampleId: string; testCode: string; resultId: string; flag: string | null }
  | { kind: 'UNKNOWN_SAMPLE'; sampleId: string; testCode: string }
  | { kind: 'UNKNOWN_TEST'; sampleId: string; testCode: string }
  | { kind: 'REJECTED_SPECIMEN'; sampleId: string; testCode: string; reason: string | null }
  | { kind: 'DUPLICATE'; sampleId: string; testCode: string; resultId: string }
  | { kind: 'BAD_VALUE'; sampleId: string; testCode: string; value: string };

export interface IngestReport {
  outcomes: IngestOutcome[];
  accepted: number;
  refused: number;
  /** True when every observation landed, which is what the instrument's ACK reports. */
  complete: boolean;
}

export async function ingestResults(
  clinicId: string,
  results: InstrumentResult[],
  instrumentName: string | null = null,
): Promise<IngestReport> {
  const outcomes: IngestOutcome[] = [];

  for (const incoming of results) {
    const sampleId = incoming.sampleId?.trim() ?? '';
    const testCode = incoming.testCode?.trim() ?? '';

    // A result for a sample we never sent, or a test we cannot name, is refused with a
    // reason the instrument can log — not dropped.
    if (!sampleId) {
      outcomes.push({ kind: 'UNKNOWN_SAMPLE', sampleId: '', testCode });
      continue;
    }

    const specimen = await prisma.specimen.findFirst({
      where: { clinicId, barcode: sampleId },
      select: { id: true, orderId: true, status: true, rejectionReason: true, specimenType: true, container: true },
    });
    if (!specimen) {
      outcomes.push({ kind: 'UNKNOWN_SAMPLE', sampleId, testCode });
      continue;
    }

    if (specimen.status === 'REJECTED') {
      outcomes.push({ kind: 'REJECTED_SPECIMEN', sampleId, testCode, reason: specimen.rejectionReason });
      continue;
    }

    const line = await prisma.labOrderLine.findFirst({
      where: {
        orderId: specimen.orderId,
        test: {
          clinicId,
          code: testCode,
          specimenType: specimen.specimenType,
          container: specimen.container ?? null,
        },
      },
      select: { id: true, testId: true, result: { select: { id: true, valueNumeric: true, valueText: true, status: true } } },
    });
    if (!line) {
      outcomes.push({ kind: 'UNKNOWN_TEST', sampleId, testCode });
      continue;
    }

    const raw = incoming.value.trim();
    const numeric = Number(raw.replace(',', '.'));
    const isNumeric = raw !== '' && Number.isFinite(numeric);
    if (!isNumeric && raw === '') {
      outcomes.push({ kind: 'BAD_VALUE', sampleId, testCode, value: raw });
      continue;
    }

    // The same transmission twice is the commonest thing a serial link does. A value
    // that is already stored, unchanged, is reported as a duplicate rather than
    // overwriting the result — the first one is the record.
    if (
      line.result
      && line.result.status !== 'DRAFT'
      && ((isNumeric && line.result.valueNumeric === numeric)
        || (!isNumeric && line.result.valueText === raw))
    ) {
      outcomes.push({ kind: 'DUPLICATE', sampleId, testCode, resultId: line.result.id });
      continue;
    }

    try {
      const { result, flag } = await enterResult(clinicId, {
        orderLineId: line.id,
        valueNumeric: isNumeric ? numeric : null,
        valueText: isNumeric ? null : raw,
        enteredById: null,
      });
      await prisma.labResult.update({
        where: { id: result.id },
        data: { source: 'INSTRUMENT', instrumentFlag: incoming.instrumentFlag, instrumentName },
      });
      outcomes.push({ kind: 'ACCEPTED', sampleId, testCode, resultId: result.id, flag });
    } catch (error: any) {
      // anything the store refuses (a released result, a rejected tube) is reported as
      // it was refused, with the reason the lab will read
      outcomes.push({ kind: 'BAD_VALUE', sampleId, testCode, value: error?.message ?? raw });
    }
  }

  const accepted = outcomes.filter(o => o.kind === 'ACCEPTED' || o.kind === 'DUPLICATE').length;
  return { outcomes, accepted, refused: outcomes.length - accepted, complete: outcomes.every(o => o.kind === 'ACCEPTED' || o.kind === 'DUPLICATE') };
}
