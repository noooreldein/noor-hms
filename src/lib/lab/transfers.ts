/**
 * Branch to central lab: the manifest.
 *
 * A branch can draw blood and cannot run the test, so the specimen travels. The manifest is the
 * document that says what left, with whom, and what arrived. Its one job is that no sample goes
 * unaccounted for: a barcode that is neither received nor recorded as missing or rejected is a
 * sample nobody can trace, and the manifest refuses to close until every barcode has an answer.
 *
 * The paper carries the accession and the patient, never a value: what travels with a sample is
 * its identity, not a clinical opinion.
 */
import { prisma } from '@/lib/db';

export const TRANSFER_NUMBER_PREFIX = 'TRF';

export function formatTransferNumber(year: number, sequence: number): string {
  return `${TRANSFER_NUMBER_PREFIX}-${year}-${String(sequence).padStart(4, '0')}`;
}

export type ItemStatus = 'PACKED' | 'RECEIVED' | 'MISSING' | 'REJECTED';

/** A specimen can be packed only once, and only while it is in the branch. */
export async function packTransfer(
  clinicId: string,
  input: { specimenIds: string[]; toLab: string; courier?: string | null; byName?: string | null; notes?: string | null },
) {
  if (!input.specimenIds.length) throw new Error('لا توجد عينات في الصندوق');
  const lab = await prisma.clinic.findUnique({ where: { id: clinicId }, select: { name: true } });
  const year = new Date().getFullYear();

  return prisma.$transaction(async tx => {
    const specimens = await tx.specimen.findMany({
      where: { id: { in: input.specimenIds }, clinicId },
      select: { id: true, barcode: true, status: true, transferItem: { select: { id: true } } },
    });
    if (specimens.length !== input.specimenIds.length) throw new Error('توجد عينة غير موجودة في المعمل');
    const taken = specimens.find(s => s.transferItem);
    if (taken) throw new Error(`العينة ${taken.barcode} سافرت بالفعل في مناوبة أخرى`);
    // only a drawn sample travels: a printed sticker with no blood behind it is not a sample
    const notDrawn = specimens.find(s => s.status !== 'COLLECTED' && s.status !== 'IN_LAB');
    if (notDrawn) throw new Error(`العينة ${notDrawn.barcode} لم تُسحب بعد`);

    const last = await tx.labTransfer.findFirst({
      where: { clinicId },
      orderBy: { packedAt: 'desc' },
      select: { number: true },
    });
    const lastSeq = last ? Number(last.number.split('-')[2] ?? 0) : 0;
    const created = await tx.labTransfer.create({
      data: {
        clinicId,
        number: formatTransferNumber(year, lastSeq + 1),
        fromBranch: lab?.name ?? 'الفرع',
        toLab: input.toLab,
        courier: input.courier ?? null,
        packedByName: input.byName ?? null,
        notes: input.notes ?? null,
        status: 'OPEN',
        items: { create: specimens.map(s => ({ specimenId: s.id, barcode: s.barcode })) },
      },
      include: { items: true },
    });
    return created;
  });
}

/** Leaving the branch: the samples are on the courier, and each specimen says so. */
export async function dispatchTransfer(clinicId: string, transferId: string) {
  return prisma.$transaction(async tx => {
    const transfer = await tx.labTransfer.findFirst({ where: { id: transferId, clinicId }, include: { items: true } });
    if (!transfer) throw new Error('المناوبة غير موجودة');
    if (transfer.status !== 'OPEN') throw new Error('أُرسلت المناوبة بالفعل');
    if (!transfer.items.length) throw new Error('الصندوق فاضي');
    await tx.specimen.updateMany({
      where: { id: { in: transfer.items.map(i => i.specimenId) }, status: 'COLLECTED' },
      data: { status: 'IN_TRANSIT' },
    });
    return tx.labTransfer.update({ where: { id: transferId }, data: { status: 'IN_TRANSIT', dispatchedAt: new Date() } });
  });
}

/**
 * One barcode arrives. Received, missing or rejected, every barcode gets an answer and a reason
 * where a reason is owed: "missing" with no reason is an accusation nobody can check.
 */
export async function receiveItem(
  clinicId: string,
  transferId: string,
  input: { barcode: string; status: Exclude<ItemStatus, 'PACKED'>; reason?: string | null },
) {
  // scanned or typed, the accession arrives with whatever case the reader gave it: match it
  // without case, and keep the stored barcode as it was printed
  const barcode = input.barcode.trim();
  return prisma.$transaction(async tx => {
    const transfer = await tx.labTransfer.findFirst({ where: { id: transferId, clinicId }, select: { id: true, status: true } });
    if (!transfer) throw new Error('المناوبة غير موجودة');
    if (transfer.status === 'CLOSED') throw new Error('المناوبة مقفولة');
    const item = await tx.labTransferItem.findFirst({
      where: { transferId, barcode: { equals: barcode, mode: 'insensitive' } },
    });
    if (!item) throw new Error(`الباركود ${barcode} ليس في هذه المناوبة`);
    if (input.status !== 'RECEIVED' && !input.reason?.trim()) throw new Error('لازم سبب للمفقود أو المرفوض');
    if (input.status === 'RECEIVED' && item.status === 'RECEIVED') throw new Error('سُلِّمت هذه العينة بالفعل');

    const now = new Date();
    await tx.labTransferItem.update({
      where: { id: item.id },
      data: { status: input.status, receivedAt: now, reason: input.status === 'RECEIVED' ? null : input.reason!.trim() },
    });
    if (input.status === 'RECEIVED') {
      await tx.specimen.update({ where: { id: item.specimenId }, data: { status: 'RECEIVED', receivedAt: now } });
    } else if (input.status === 'REJECTED') {
      await tx.specimen.update({
        where: { id: item.specimenId },
        data: { status: 'REJECTED', rejectionReason: input.reason!.trim() },
      });
    }
    return tx.labTransferItem.findUnique({ where: { id: item.id } });
  });
}

/** Closes only when every barcode in the box has an answer. */
export async function closeTransfer(clinicId: string, transferId: string) {
  return prisma.$transaction(async tx => {
    const transfer = await tx.labTransfer.findFirst({ where: { id: transferId, clinicId }, include: { items: true } });
    if (!transfer) throw new Error('المناوبة غير موجودة');
    if (transfer.status === 'CLOSED') throw new Error('المناوبة مغلقة بالفعل');
    const unaccounted = transfer.items.filter(i => i.status === 'PACKED');
    if (unaccounted.length) {
      throw new Error(`يوجد ${unaccounted.length} باركود بلا رد بعد: ${unaccounted.map(i => i.barcode).join(' · ')}`);
    }
    return tx.labTransfer.update({ where: { id: transferId }, data: { status: 'CLOSED', arrivedAt: new Date() } });
  });
}

/** What is in the branch right now and not already in a box. */
export async function transferWorklist(clinicId: string) {
  const specimens = await prisma.specimen.findMany({
    where: { clinicId, status: 'COLLECTED', transferItem: null },
    orderBy: [{ collectedAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      barcode: true,
      container: true,
      collectedAt: true,
      order: { select: { reportNo: true, patient: { select: { name: true } } } },
    },
  });
  return specimens;
}

/** Every item lands in exactly one bucket, so the buckets add up to the box. */
export function countItems(items: { status: string }[]) {
  const bucket = (status: string) => items.filter(i => i.status === status).length;
  const known = ['PACKED', 'RECEIVED', 'MISSING', 'REJECTED'];
  return {
    total: items.length,
    packed: bucket('PACKED'),
    received: bucket('RECEIVED'),
    missing: bucket('MISSING'),
    rejected: bucket('REJECTED'),
    // a status this screen has not learned yet still counts: the row must add up
    other: items.filter(i => !known.includes(i.status)).length,
  };
}

export async function listTransfers(clinicId: string) {
  const transfers = await prisma.labTransfer.findMany({
    where: { clinicId },
    orderBy: { packedAt: 'desc' },
    take: 50,
    include: { items: { select: { status: true } } },
  });
  return transfers.map(t => {
    const counts = countItems(t.items);
    // the counts are a partition of the box: they have to add up to what is in it, or the header
    // is telling the reader a story the rows do not tell
    const sum = counts.packed + counts.received + counts.missing + counts.rejected + counts.other;
    if (sum !== counts.total) throw new Error(`عدّاد الصندوق ${t.number} لا يطابق عدد العينات`);
    return { ...t, counts };
  });
}

export async function getTransfer(clinicId: string, transferId: string) {
  const transfer = await prisma.labTransfer.findFirst({
    where: { id: transferId, clinicId },
    include: {
      items: {
        orderBy: { barcode: 'asc' },
        include: {
          specimen: {
            select: {
              container: true,
              collectedAt: true,
              order: { select: { reportNo: true, patient: { select: { name: true } } } },
            },
          },
        },
      },
    },
  });
  if (!transfer) return null;
  return transfer;
}
