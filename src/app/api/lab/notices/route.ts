/**
 * The outbound queue.
 *
 * A notice is prepared here and leaves only after a named person approves it. Preparing
 * is not sending: a draft has no approver and no time, and the queue is the list of
 * things waiting for a human to read them.
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { pendingNotices, prepareNotice, resultReadyText } from '@/lib/lab/notices';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const status = (req.nextUrl.searchParams.get('status') ?? 'DRAFT').toUpperCase();
  const rows = status === 'DRAFT'
    ? await pendingNotices(session.clinicId!)
    : await prisma.labNotice.findMany({
        where: { clinicId: session.clinicId!, status },
        orderBy: [{ preparedAt: 'desc' }, { id: 'desc' }],
        take: 100,
      });

  const patientIds = [...new Set(rows.map(r => r.patientId))];
  const users = [...new Set(rows.flatMap(r => [r.preparedById, r.approvedById, r.sentById]).filter(Boolean))] as string[];
  const [patients, people] = await Promise.all([
    prisma.patient.findMany({ where: { id: { in: patientIds } }, select: { id: true, name: true, phone: true } }),
    users.length ? prisma.user.findMany({ where: { id: { in: users } }, select: { id: true, name: true } }) : [],
  ]);
  const patient = new Map(patients.map(p => [p.id, p]));
  const person = new Map(people.map(u => [u.id, u.name]));

  return ok({
    notices: rows.map(r => ({
      id: r.id, kind: r.kind, channel: r.channel, status: r.status, body: r.body,
      approvedBody: r.approvedBody,
      // the queue has to show whether the printed report is attached, and what was approved
      filePath: r.filePath, fileHash: r.fileHash, fileBytes: r.fileBytes, approvedHash: r.approvedHash,
      patientName: patient.get(r.patientId)?.name ?? '—',
      patientPhone: patient.get(r.patientId)?.phone ?? null,
      preparedByName: r.preparedById ? person.get(r.preparedById) ?? null : null,
      preparedAt: r.preparedAt,
      approvedByName: r.approvedById ? person.get(r.approvedById) ?? null : null,
      approvedAt: r.approvedAt,
      sentAt: r.sentAt,
      orderId: r.orderId,
    })),
  });
}

/** Prepare a result-ready notice for an order that has been released. */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const body = await req.json().catch(() => ({}));
  const orderId = String(body?.orderId ?? '');
  if (!orderId) return bad('مطلوب الطلب');

  const order = await prisma.labOrder.findFirst({
    where: { id: orderId, clinicId: session.clinicId!, deletedAt: null },
    include: {
      lines: { include: { test: { select: { nameAr: true } } } },
    },
  });
  if (!order) return bad('الطلب غير موجود', 404);
  // nothing is announced before it is released: a notice about a result that is not out
  // is a promise the lab has not made
  if (order.status !== 'RELEASED') return bad('لم يُفرج عن الطلب بعد — يُجهَّز الإشعار بعد الإفراج', 400);

  const [lab, patient] = await Promise.all([
    prisma.clinic.findUnique({ where: { id: session.clinicId! }, select: { name: true } }),
    prisma.patient.findUnique({ where: { id: order.patientId }, select: { id: true, name: true, phone: true } }),
  ]);
  // one fixed sentence: the report number is in the attached document, not in the text
  const text = resultReadyText({ labName: lab?.name ?? null });

  const notice = await prepareNotice({
    clinicId: session.clinicId!,
    patientId: order.patientId,
    orderId: order.id,
    body: text,
    preparedById: session.userId!,
    // the address is copied now and checked again at send: an approval covers where it goes
    recipientKind: 'PATIENT',
    recipientName: patient?.name ?? null,
    recipientAddress: patient?.phone ?? null,
  });
  return ok({ notice: { id: notice.id, status: notice.status, body: notice.body } });
}
