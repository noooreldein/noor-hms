import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';
import { CreditNoteError, issueCreditNote } from '@/lib/credit-notes';

/** The notes against one invoice. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const notes = await prisma.creditNote.findMany({
    where: { clinicId: session.clinicId!, invoiceId: params.id, deletedAt: null },
    orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
  });
  return ok({ items: notes });
}

/**
 * Issue a credit note. Every rule lives in issueCreditNote, so a second caller cannot skip a
 * check by not being the panel.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('لا يُسمح للمساعد بإصدار إشعار دائن', 403);

  const body = await req.json().catch(() => null);
  try {
    const result = await issueCreditNote({
      clinicId: session.clinicId!,
      userId: session.userId,
      invoiceId: params.id,
      amountMinor: Number(body?.amountMinor ?? 0),
      reason: body?.reason,
      reasonNote: body?.reasonNote ?? null,
    });

    await recordAudit({
      clinicId: session.clinicId!,
      actor: userActor(session),
      action: 'CREATE',
      entity: 'Invoice',
      entityId: params.id,
      patientId: result.invoice.patientId,
      before: { creditedMinor: result.invoice.creditedMinor ?? 0 } as never,
      after: {
        creditNote: result.note.number, amountMinor: result.note.amountMinor,
        reason: result.note.reason, creditedMinor: (result.invoice.creditedMinor ?? 0) + result.note.amountMinor,
      } as never,
      ...requestMeta(req),
    });

    // the invoice as it now reads, so the caller does not have to re-fetch to show the badge
    const invoice = await prisma.invoice.findFirst({
      where: { id: params.id, clinicId: session.clinicId!, ...NOT_DELETED },
    });
    return ok({ note: result.note, invoice });
  } catch (e) {
    if (e instanceof CreditNoteError) return bad(e.message, e.status);
    throw e;
  }
}
