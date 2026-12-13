import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok, pageEnvelope, readPage } from '@/lib/api';

/** Companies and insurers the clinic bills. */
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const page = readPage(req);
  const where = { clinicId: session.clinicId! };
  const [items, total] = await Promise.all([
    prisma.payer.findMany({ where, orderBy: { name: 'asc' }, skip: page.skip, take: page.take }),
    prisma.payer.count({ where }),
  ]);
  return ok(pageEnvelope(items, total, page));
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('المساعد مش مسموح له يضيف جهات تحمل', 403);
  const body = await req.json().catch(() => null);
  if (!body?.name || !String(body.name).trim()) return bad('اسم الجهة مطلوب');
  const coverageBp = body.coverageBp == null ? 0 : Math.max(0, Math.min(10_000, Math.trunc(Number(body.coverageBp))));
  const payer = await prisma.payer.create({
    data: {
      clinicId: session.clinicId!,
      name: String(body.name).trim(),
      kind: ['COMPANY', 'INSURER'].includes(body.kind) ? body.kind : 'COMPANY',
      contactPhone: body.contactPhone ? String(body.contactPhone) : null,
      contractRef: body.contractRef ? String(body.contractRef) : null,
      coverageBp,
    },
  });
  return ok(payer);
}
