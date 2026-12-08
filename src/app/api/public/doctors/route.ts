import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { ok, readPage, pageEnvelope } from '@/lib/api';

/**
 * Public doctor discovery (no auth) — the Vezeeta-style marketplace face.
 * Exposes only what a patient needs to choose a doctor.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('q')?.trim();
  const specialty = req.nextUrl.searchParams.get('specialty')?.trim();

  const page = readPage(req, 60);
  const where = {
    ...(specialty ? { specialty } : {}),
    ...(q ? { OR: [{ name: { contains: q } }, { specialty: { contains: q } }] } : {}),
  };
  const [doctors, total] = await Promise.all([
    prisma.doctor.findMany({
      where,
      include: {
        clinic: { select: { name: true, specialty: true, address: true } },
        reviews: { select: { stars: true } },
      },
      skip: page.skip, take: page.take,
    }),
    prisma.doctor.count({ where }),
  ]);

  return ok(pageEnvelope(doctors.map(d => {
    const avg = d.reviews.length
      ? d.reviews.reduce((s, r) => s + r.stars, 0) / d.reviews.length
      : 0;
    return {
      id: d.id, name: d.name, specialty: d.specialty, feeMinor: d.feeMinor,
      clinic: d.clinic.name, clinicSpecialty: d.clinic.specialty,
      address: d.clinic.address,
      rating: Math.round(avg * 10) / 10, reviewsCount: d.reviews.length,
    };
  }), total, page));
}
