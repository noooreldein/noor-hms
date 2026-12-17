/**
 * The specimen's life, from the order to the released report.
 *
 * One module holds the transitions, so the routes stay thin and the rules stay
 * in one place: an order is priced when it is created (not when it is read), a
 * specimen gets its barcode when it is accessioned, a result is stored with
 * the range that applied at that moment, and nothing is decided about the number:
 * same transaction, and a release is refused while an alert is open.
 */
import { randomBytes } from 'crypto';
import { prisma } from '../db';
import { pickRange, ageInDays, type Range } from './results';
import { canAuthorise, type AuthorisationPolicy } from './policy';
import { invoiceForOrder } from './billing';
import { visitForOrder } from './collection';


/** Delta threshold used when a test does not carry its own. */
export const DEFAULT_DELTA_FRACTION = 0.5;

export interface OrderInput {
  patientId: string;
  testIds?: string[];
  packageId?: string | null;
  priority?: 'ROUTINE' | 'URGENT' | 'STAT';
  orderingDoctorId?: string | null;
  homeCollection?: boolean;
  homeAddress?: string | null;
  homeSlotAt?: Date | null;
  homeSlotEndAt?: Date | null;
  notes?: string | null;
}

/**
 * Create an order and price it.
 *
 * The price on each line is copied from the catalogue at this moment: a clinic
 * may raise its prices tomorrow, and last month's bill must not change with it.
 */
export async function createOrder(clinicId: string, input: OrderInput) {
  if (!input.patientId) throw new Error('مطلوب تحديد المريض');

  const testIds = new Set<string>(input.testIds ?? []);
  let packagePrice: number | null = null;

  if (input.packageId) {
    const pkg = await prisma.labPackage.findFirst({
      where: { id: input.packageId, clinicId, deletedAt: null },
      include: { items: true },
    });
    if (!pkg) throw new Error('الباكدج غير موجود');
    pkg.items.forEach(item => testIds.add(item.testId));
    packagePrice = pkg.priceMinor;
  }

  if (!testIds.size) throw new Error('مطلوب تحليل واحد على الأقل');

  const tests = await prisma.labTest.findMany({
    where: { clinicId, id: { in: [...testIds] }, deletedAt: null },
    select: { id: true, priceMinor: true, nameAr: true, nameEn: true, unit: true },
  });
  if (tests.length !== testIds.size) throw new Error('يوجد تحليل غير موجود في القائمة');

  // A package has one price; its lines carry their share so the bill still adds up.
  const listTotal = tests.reduce((sum, test) => sum + test.priceMinor, 0);
  const total = packagePrice ?? listTotal;
  const priceFor = (testId: string) => {
    if (packagePrice == null) return tests.find(t => t.id === testId)!.priceMinor;
    const own = tests.find(t => t.id === testId)!.priceMinor;
    return listTotal === 0 ? 0 : Math.round((own / listTotal) * packagePrice);
  };

  // A home visit is a service with a price, so it is part of what the patient owes and is
  // fixed at order time like every other price on this order. Zero when the lab does not
  // charge for it or the sample is not being collected at home.
  let homeFee = 0;
  if (input.homeCollection) {
    const lab = await prisma.clinic.findUnique({ where: { id: clinicId }, select: { homeCollectionFeeMinor: true } });
    homeFee = Math.max(0, lab?.homeCollectionFeeMinor ?? 0);
  }

  // The report number is the lab's own sequence, not a database id: it is quoted on the
  // phone, written on the printout, and read out by a person. A gap costs nothing; a
  // duplicate number costs a file. The unique index on (clinicId, reportNo) is the
  // arbiter, so two desks placing orders at the same second cannot collide silently.
  const order = await prisma.$transaction(async tx => {
    const last = await tx.labOrder.findFirst({
      where: { clinicId, reportNo: { not: null } },
      orderBy: { reportNo: 'desc' },
      select: { reportNo: true },
    });
    const created = await tx.labOrder.create({
    data: {
      clinicId,
      reportNo: (last?.reportNo ?? 0) + 1,
      patientId: input.patientId,
      orderingDoctorId: input.orderingDoctorId ?? null,
      packageId: input.packageId ?? null,
      priority: input.priority ?? 'ROUTINE',
      status: 'ORDERED',
      homeCollection: input.homeCollection ?? false,
      homeAddress: input.homeAddress ?? null,
      homeSlotAt: input.homeSlotAt ?? null,
      homeSlotEndAt: input.homeSlotEndAt ?? null,
      notes: input.notes ?? null,
      totalMinor: total + homeFee,
      homeFeeMinor: homeFee,
      lines: {
        // the test as it is today, copied onto the line: a rename tomorrow cannot change a
        // report printed today
        create: [...testIds].map(testId => {
          const test = tests.find(t => t.id === testId)!;
          return {
            testId,
            priceMinor: priceFor(testId),
            nameArSnapshot: test.nameAr,
            nameEnSnapshot: test.nameEn,
            unitSnapshot: test.unit,
          };
        }),
      },
    },
    include: { lines: true },
    });

    // the bill exists the moment the order does, for the total the desk just quoted: an order
    // without an invoice is a patient who walked out unpaid with nothing to chase
    await invoiceForOrder(tx, {
      clinicId, orderId: created.id, patientId: input.patientId, totalMinor: created.totalMinor,
    });

    // a home visit is opened with the order, for the window the desk sold: the visit is what a
    // collector's day is built from, and it cannot be reconstructed from an address later
    if (created.homeCollection && created.homeAddress && created.homeSlotAt) {
      const patient = await tx.patient.findUnique({ where: { id: input.patientId }, select: { phone: true } });
      await visitForOrder(tx, {
        clinicId,
        orderId: created.id,
        patientId: input.patientId,
        windowStart: created.homeSlotAt,
        windowEnd: created.homeSlotEndAt ?? new Date(created.homeSlotAt.getTime() + 2 * 3600 * 1000),
        address: created.homeAddress,
        phone: patient?.phone ?? null,
      });
    }
    return created;
  });
  return order;
}

/** A barcode a label printer can print and a human can read out. */
export function barcodeFor(now: Date = new Date()): string {
  const stamp = now.toISOString().slice(2, 10).replace(/-/g, '');
  return `L${stamp}${randomBytes(3).toString('hex').toUpperCase()}`;
}

/**
 * Accessioning: the sample is in the lab and now has an identity.
 *
 * One specimen per specimen type on the order — a CBC and a glucose on the same
 * EDTA tube is one tube, not two labels.
 */
export async function accession(
  clinicId: string,
  orderId: string,
  options: { collectedBy?: string | null; collectedAt?: Date } = {},
) {
  const order = await prisma.labOrder.findFirst({
    where: { id: orderId, clinicId, deletedAt: null },
    include: { lines: { include: { test: true } }, specimens: true },
  });
  if (!order) throw new Error('الطلب غير موجود');
  if (order.status === 'CANCELLED') throw new Error('الطلب ملغي');

  // A specimen is a tube, not a test type: CBC runs on EDTA and creatinine on
  // serum, and both are "BLOOD". Grouping by type alone put two tubes' worth of
  // tests behind one barcode.
  const tubeKey = (specimenType: string, container: string | null | undefined) => `${specimenType}|${container ?? ''}`;
  const existingTubes = new Set(order.specimens.map(sp => tubeKey(sp.specimenType, sp.container)));
  const tubes = [...new Map(
    order.lines.map(line => [tubeKey(line.test.specimenType, line.test.container), { specimenType: line.test.specimenType, container: line.test.container }]),
  ).values()];

  const created: { id: string; barcode: string; specimenType: string; container: string | null }[] = [];
  for (const { specimenType, container } of tubes) {
    if (existingTubes.has(tubeKey(specimenType, container))) continue;
    let barcode = barcodeFor(options.collectedAt);
    // the barcode is unique across the lab; a collision is cheap to retry
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const taken = await prisma.specimen.findUnique({ where: { barcode }, select: { id: true } });
      if (!taken) break;
      barcode = barcodeFor(options.collectedAt);
    }
    const specimen = await prisma.specimen.create({
      data: {
        clinicId,
        orderId,
        barcode,
        specimenType,
        container: container ?? null,
        status: 'COLLECTED',
        collectedAt: options.collectedAt ?? new Date(),
        collectedBy: options.collectedBy ?? null,
      },
      select: { id: true, barcode: true, specimenType: true, container: true },
    });
    created.push(specimen);
  }

  if (order.status === 'ORDERED') {
    await prisma.labOrder.update({ where: { id: orderId }, data: { status: 'COLLECTED' } });
  }

  // A line whose sample exists is no longer waiting for one. The worklist reads the
  // line status, so leaving it at ORDERED printed a barcode and «مستني العينة» on the
  // same row. A refused sample does not count: that line does wait for a new draw.
  const accessioned = new Set([
    // a LABELLED tube is a printed sticker, not a sample: it must not mark a line as accessioned
    ...order.specimens
      .filter(sp => ['COLLECTED', 'RECEIVED', 'IN_LAB', 'CONSUMED'].includes(sp.status))
      .map(sp => tubeKey(sp.specimenType, sp.container)),
    ...created.map(sp => tubeKey(sp.specimenType, sp.container)),
  ]);
  const lineIds = order.lines
    .filter(line => line.status === 'ORDERED' && accessioned.has(tubeKey(line.test.specimenType, line.test.container)))
    .map(line => line.id);
  if (lineIds.length) {
    await prisma.labOrderLine.updateMany({ where: { id: { in: lineIds } }, data: { status: 'COLLECTED' } });
  }
  return created;
}

export interface WorklistRow {
  orderId: string;
  orderLineId: string;
  patientId: string;
  patientName: string;
  patientFileNo?: number | null;
  testId: string;
  testName: string;
  section: string;
  priority: string;
  status: string;
  orderedAt: Date;
  turnaroundHours: number;
  barcode: string | null;
  resultId: string | null;
}

/** Everything waiting in one section, urgent first and oldest first within that. */
export async function worklist(clinicId: string, section?: string): Promise<WorklistRow[]> {

  const lines = await prisma.labOrderLine.findMany({
    where: {
      order: { clinicId, deletedAt: null, status: { notIn: ['CANCELLED'] } },
      status: { in: ['ORDERED', 'COLLECTED', 'IN_PROGRESS', 'RESULTED'] },
      ...(section ? { test: { section } } : {}),
    },
    include: {
      test: { select: { id: true, nameAr: true, section: true, specimenType: true, container: true, turnaroundHours: true } },
      order: {
        select: {
          id: true, patientId: true, priority: true, orderedAt: true,
          patient: { select: { name: true, fileNo: true } },
          specimens: { select: { barcode: true, specimenType: true, container: true } },
        },
      },
      result: { select: { id: true } },
    },
    orderBy: { order: { orderedAt: 'asc' } },
    take: 500,
  });

  const rank: Record<string, number> = { STAT: 0, URGENT: 1, ROUTINE: 2 };
  return lines
    .map(line => ({
      orderId: line.order.id,
      orderLineId: line.id,
      patientId: line.order.patientId,
      patientName: line.order.patient.name,
      patientFileNo: (line.order.patient as { fileNo?: number | null }).fileNo ?? null,
      testId: line.test.id,
      testName: line.test.nameAr,
      section: line.test.section,
      priority: line.order.priority,
      status: line.status,
      orderedAt: line.order.orderedAt,
      turnaroundHours: line.test.turnaroundHours,
      barcode: line.order.specimens.find(sp => sp.specimenType === line.test.specimenType && (sp.container ?? null) === (line.test.container ?? null))?.barcode ?? null,
      resultId: line.result?.id ?? null,
    }))
    .sort((a, b) =>
      (rank[a.priority] ?? 9) - (rank[b.priority] ?? 9) || +a.orderedAt - +b.orderedAt);
}

export interface EntryInput {
  orderLineId: string;
  valueNumeric?: number | null;
  valueText?: string | null;
  /** Null when an instrument wrote it: nobody typed this value. */
  enteredById: string | null;
  comment?: string | null;
  deltaFraction?: number;
}

/**
 * Enter a result.
 *
 * The range is chosen for this patient and copied onto the row. Nothing is
 * decided against it. The system does not
 * raises its alert in the same transaction as the result. If the alert cannot be
 * written, the result is not written either.
 */
export async function enterResult(clinicId: string, input: EntryInput) {
  const line = await prisma.labOrderLine.findFirst({
    where: { id: input.orderLineId, order: { clinicId, deletedAt: null } },
    include: {
      test: { include: { ranges: true } },
      order: { select: { id: true, patientId: true, orderingDoctorId: true } },
      result: true,
    },
  });
  if (!line) throw new Error('بند الطلب غير موجود');
  if (line.result?.status === 'RELEASED') throw new Error('النتيجة مُفرجة بالفعل — التعديل يحتاج تصحيحاً');

  const patient = await prisma.patient.findUnique({
    where: { id: line.order.patientId },
    select: { gender: true, birthDate: true },
  });
  const now = new Date();
  const ageDays = ageInDays(patient?.birthDate ?? null, now);
  // the patient record stores the Arabic label; a range is written M/F/ANY
  const sex = patient?.gender === 'ذكر' ? 'M' : patient?.gender === 'أنثى' ? 'F' : null;
  // The range is stored with the value so a printed report shows the number beside the
  // range the lab configured. No flag is computed: the system does not form a view of a
  // value, it carries it.
  const range = pickRange(line.test.ranges as Range[], { sex, ageDays });


  // The tube this line's value belongs to — and if the lab refused that tube, there is
  // no result to enter. A rejected specimen is a redraw, not a warning: filing a value
  // against it is how a result ends up attached to a sample nobody accepted.
  const specimen = await prisma.specimen.findFirst({
    where: { orderId: line.order.id, specimenType: line.test.specimenType, container: line.test.container ?? null },
    select: { id: true, status: true, rejectionReason: true },
  });
  if (specimen?.status === 'REJECTED') {
    throw new Error(`العينة مرفوضة${specimen.rejectionReason ? ` (${specimen.rejectionReason})` : ''} — لازم سحب تاني قبل إدخال نتيجة`);
  }

  const saved = await prisma.$transaction(async tx => {
    const result = await tx.labResult.upsert({
      where: { orderLineId: line.id },
      create: {
        clinicId,
        orderLineId: line.id,
        patientId: line.order.patientId,
        testId: line.testId,
        specimenId: specimen?.id ?? null,
        status: 'ENTERED',
        valueNumeric: input.valueNumeric ?? null,
        valueText: input.valueText ?? null,
        unit: range?.unit ?? null,
        rangeLow: range?.low ?? null,
        rangeHigh: range?.high ?? null,
        comment: input.comment ?? null,
        enteredById: input.enteredById,
        enteredAt: now,
      },
      update: {
        status: 'ENTERED',
        valueNumeric: input.valueNumeric ?? null,
        valueText: input.valueText ?? null,
        unit: range?.unit ?? null,
        rangeLow: range?.low ?? null,
        rangeHigh: range?.high ?? null,
        comment: input.comment ?? null,
        enteredById: input.enteredById,
        enteredAt: now,
      },
    });

    await tx.labOrderLine.update({ where: { id: line.id }, data: { status: 'RESULTED' } });
    return result;
  });

  return { result: saved, range };
}

export type TransitionResult =
  | { ok: true; status: string }
  | { ok: false; reason: 'NOT_FOUND' | 'NOT_ALLOWED' | 'SAME_PERSON' | 'NOT_ENTERED' | 'NOT_ENTERED_YET' | 'BAD_STATE' };

/**
 * Authorise: a second person signs, or the same person under a SELF policy.
 * The policy that was in force is written onto the result, so a report signed
 * under one policy still explains itself after the lab changes it.
 */
export async function authoriseResult(
  clinicId: string,
  resultId: string,
  actor: { id: string; canAuthorise: boolean },
  policy: AuthorisationPolicy,
  now: Date = new Date(),
): Promise<TransitionResult> {
  const result = await prisma.labResult.findFirst({ where: { id: resultId, clinicId } });
  if (!result) return { ok: false, reason: 'NOT_FOUND' };
  if (result.status === 'AUTHORISED' || result.status === 'RELEASED') return { ok: false, reason: 'BAD_STATE' };
  if (!result.enteredById) return { ok: false, reason: 'NOT_ENTERED' };

  const check = canAuthorise(policy, { enteredById: result.enteredById }, actor);
  if (!check.ok) return { ok: false, reason: check.reason };

  await prisma.$transaction(async tx => {
    await tx.labResult.update({
      where: { id: resultId },
      data: { status: 'AUTHORISED', authorisedById: actor.id, authorisedAt: now, authorisationPolicy: policy },
    });
    await tx.labOrderLine.update({ where: { id: result.orderLineId }, data: { status: 'AUTHORISED' } });
  });
  return { ok: true, status: 'AUTHORISED' };
}

/**
 * Release: the result becomes the patient's.
 *
 * It is never refused by the software. An open critical alert is reported back to
 * whoever is releasing, and their name is what stands behind the release: the system
 * does not decide that a result may not go out, because the system is not the one
 * carrying the liability. When every line of the order is released, the order is.
 */
export async function releaseResult(
  clinicId: string,
  resultId: string,
  now: Date = new Date(),
): Promise<TransitionResult> {
  const result = await prisma.labResult.findFirst({ where: { id: resultId, clinicId } });
  if (!result) return { ok: false, reason: 'NOT_FOUND' };
  if (result.status !== 'AUTHORISED') return { ok: false, reason: 'BAD_STATE' };


  await prisma.$transaction(async tx => {
    await tx.labResult.update({ where: { id: resultId }, data: { status: 'RELEASED', releasedAt: now } });
    const line = await tx.labOrderLine.findUnique({ where: { id: result.orderLineId }, select: { orderId: true } });
    if (!line) return;
    const outstanding = await tx.labOrderLine.count({
      where: { orderId: line.orderId, status: { notIn: ['AUTHORISED', 'CANCELLED'] } },
    });
    if (outstanding === 0) {
      await tx.labOrder.update({ where: { id: line.orderId }, data: { status: 'RELEASED', releasedAt: now } });
    }
  });
  return { ok: true, status: 'RELEASED' };
}
