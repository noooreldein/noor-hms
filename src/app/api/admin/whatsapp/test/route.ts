import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { sendWhatsApp } from '@/lib/whatsapp';

export async function POST() {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinic = await prisma.clinic.findUnique({ where: { id: session.clinicId! } });
  if (!clinic?.waConnectedAt || !clinic.waPhone) return bad('لا يوجد رقم متصل', 400);
  const res = await sendWhatsApp(clinic.id, clinic.waPhone, 'TEST',
    '✅ رسالة تجريبية من Noor HMS — ربط الواتساب يعمل بنجاح.');
  return ok(res);
}
