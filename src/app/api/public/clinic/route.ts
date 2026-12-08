export const dynamic = 'force-dynamic';

import { prisma } from '@/lib/db';
import { ok } from '@/lib/api';

/** Public clinic identity for the landing page of this deployment. */
export async function GET() {
  const clinic = await prisma.clinic.findFirst({
    select: { name: true, specialty: true, phone: true, address: true, timezone: true },
  });
  return ok(clinic);
}
