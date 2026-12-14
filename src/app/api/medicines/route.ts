import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, minorFromBody, ok, pageEnvelope, readPage } from '@/lib/api';
import { required } from '@/lib/validation';
import { EXPIRY_WARN_DAYS, applyStock, expiryState } from '@/lib/pharmacy';

/** The shelf: what is on it, how much, and what is about to expire. */
export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const url = new URL(req.url);
  const q = url.searchParams.get('q')?.trim();
  const filter = url.searchParams.get('filter');
  const p = readPage(req, 200);

  const now = new Date();
  const warnEnd = new Date(now.getTime() + EXPIRY_WARN_DAYS * 86_400_000);
  const where = {
    clinicId: cid,
    ...(q ? { OR: [{ name: { contains: q } }, { category: { contains: q } }] } : {}),
    ...(filter === 'expired' ? { expiryDate: { lt: now } } : {}),
    ...(filter === 'expiring' ? { expiryDate: { gte: now, lte: warnEnd } } : {}),
  };

  const [total, medicines] = await Promise.all([
    prisma.medicine.count({ where }),
    prisma.medicine.findMany({ where, orderBy: { name: 'asc' }, skip: p.skip, take: p.take }),
  ]);

  // "low" is a comparison between two columns, which Prisma cannot express in
  // the where clause; it is a small table, so the shelf is filtered here.
  const rows = filter === 'low' ? medicines.filter(m => m.stock <= m.minStock) : medicines;

  // The three figures at the top of the shelf are about the shelf, not about the page. Computed
  // from the page they would shrink to whatever the page size happens to be — a total that
  // depends on how much is on screen is wrong for a reason nobody will guess. The table is small,
  // so the whole matching set is read for these three numbers and nothing else.
  const shelf = await prisma.medicine.findMany({
    where,
    select: { stock: true, minStock: true, priceMinor: true, expiryDate: true },
  });
  const summary = {
    inventoryValueMinor: shelf.reduce((sum, m) => sum + m.stock * m.priceMinor, 0),
    lowCount: shelf.filter(m => m.stock <= m.minStock).length,
    // two numbers, because they are two instructions: «منتهي» means do not dispense this,
    // «قرب الانتهاء» means order more of it. One mixed figure could not be acted on
    expiredCount: shelf.filter(m => expiryState(m.expiryDate, now) === 'expired').length,
    expiringCount: shelf.filter(m => expiryState(m.expiryDate, now) === 'expiring').length,
  };

  const envelope = pageEnvelope(rows.map(m => ({
    ...m,
    expiryState: expiryState(m.expiryDate, now),
    low: m.stock <= m.minStock,
  })), filter === 'low' ? rows.length : total, p);
  return ok({ ...envelope, summary });
}

/** Add a medicine to the shelf, with an opening count if there is one. */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body || !required(body.name)) return bad('اسم الدواء مطلوب');
  const price = minorFromBody(body, 'priceMinor', 'price');
  if (!price.ok) return bad(price.error);

  const opening = Number(body.stock) || 0;
  if (!Number.isInteger(opening) || opening < 0) return bad('الكمية الافتتاحية لازم تكون رقم صحيح غير سالب');

  const medicine = await prisma.$transaction(async tx => {
    const created = await tx.medicine.create({
      data: {
        clinicId: cid,
        name: String(body.name).trim(),
        category: body.category || 'عام',
        priceMinor: price.minor,
        stock: 0,
        minStock: Number(body.minStock) || 5,
        expiryDate: body.expiryDate ? new Date(body.expiryDate) : null,
      },
    });
    if (opening > 0) {
      await applyStock(tx, {
        clinicId: cid,
        medicineId: created.id,
        delta: opening,
        reason: 'ADJUSTMENT',
        note: 'رصيد افتتاحي عند إضافة الدواء',
        userId: session.userId,
      });
    }
    return created;
  });

  const fresh = await prisma.medicine.findUnique({ where: { id: medicine.id } });
  return ok(fresh);
}
