import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { requirePatient } from '@/lib/patient-auth';
import { bad, ok, readPage, pageEnvelope } from '@/lib/api';
import { ASSISTANT_CHAT_MESSAGE, canPostAsDoctor } from '@/lib/permissions';

/** Resolve the caller's right to this thread and their side. */
async function resolve(threadId: string) {
  const clinic = (await requireSession()).session ?? null;
  const patient = (await requirePatient()).session ?? null;
  if (!clinic && !patient) return { error: Response.json({ error: 'غير مصرح' }, { status: 401 }) };

  const thread = await prisma.chatThread.findUnique({ where: { id: threadId } });
  if (!thread) return { error: bad('المحادثة غير موجودة', 404) };

  if (clinic) {
    if (thread.clinicId !== clinic.clinicId) return { error: bad('غير مصرح', 403) };
    return { side: 'DOCTOR' as const, role: clinic.role, thread };
  }
  if (thread.patientUserId !== patient!.userId) return { error: bad('غير مصرح', 403) };
  return { side: 'PATIENT' as const, thread };
}

/** Live-poll endpoint: returns messages after a timestamp + marks incoming read. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const r = await resolve(params.id);
  if (r.error) return r.error;
  const { side, thread } = r as any;

  const after = req.nextUrl.searchParams.get('after');
  const page = readPage(req, 100);
  const where = { threadId: thread.id, ...(after ? { createdAt: { gt: new Date(after) } } : {}) };
  const [messages, total] = await Promise.all([
    prisma.chatMessage.findMany({
      where, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], skip: page.skip, take: page.take,
    }),
    prisma.chatMessage.count({ where }),
  ]);

  // mark the other side's messages as read
  await prisma.chatMessage.updateMany({
    where: {
      threadId: thread.id,
      senderType: side === 'DOCTOR' ? 'PATIENT' : 'DOCTOR',
      readAt: null,
    },
    data: { readAt: new Date() },
  });

  return ok(pageEnvelope(messages, total, page));
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const r = await resolve(params.id);
  if (r.error) return r.error;
  const { side, role, thread } = r as any;

  // A patient conversation is the doctor's voice: assistants may read it but
  // must not answer in it as the doctor.
  if (side === 'DOCTOR' && !canPostAsDoctor(role)) return bad(ASSISTANT_CHAT_MESSAGE, 403);

  const { body } = await req.json().catch(() => ({ body: null }));
  if (!body || typeof body !== 'string' || !body.trim()) return bad('اكتب رسالة');
  if (body.length > 2000) return bad('الرسالة طويلة جداً');

  const message = await prisma.chatMessage.create({
    data: { threadId: thread.id, senderType: side, body: body.trim() },
  });
  await prisma.chatThread.update({
    where: { id: thread.id }, data: { lastMessageAt: new Date() },
  });
  return ok(message);
}
