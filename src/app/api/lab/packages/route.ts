/** The packages a lab sells, with the tests inside them and the one price they carry. */
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;

  const packages = await prisma.labPackage.findMany({
    where: { clinicId: session.clinicId!, deletedAt: null, active: true },
    orderBy: { nameAr: 'asc' },
    include: {
      items: {
        include: { test: { select: { id: true, nameAr: true, priceMinor: true } } },
      },
    },
  });

  const lab = await prisma.clinic.findUnique({
    where: { id: session.clinicId! },
    select: { homeCollectionFeeMinor: true },
  });

  return ok({
    // what a home visit costs, so the desk sees the fee land in the total before saving
    homeCollectionFeeMinor: lab?.homeCollectionFeeMinor ?? 0,
    packages: packages.map(p => ({
      id: p.id,
      nameAr: p.nameAr,
      nameEn: p.nameEn,
      priceMinor: p.priceMinor,
      tests: p.items.map(i => ({ id: i.test.id, nameAr: i.test.nameAr, priceMinor: i.test.priceMinor })),
      listTotal: p.items.reduce((sum, i) => sum + i.test.priceMinor, 0),
    })),
  });
}
