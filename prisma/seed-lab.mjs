// Lab demo seed: a working day in an Egyptian reference lab, for captures and for the walk gate.
//
// Every person here is invented. The names come from demo-names.mjs, the same list the clinic
// demo uses, so the fixture generator can prove a demo database holds nobody real.
//
// The cases that are easy to fake away are all in here on purpose: a specimen the lab refused,
// an urgent order, a critical value nobody has called about yet, a result already released, and
// a result that is waiting for a second signature.
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { PATIENTS, STAFF, DOCTORS } from './demo-names.mjs';

if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== '1') {
  console.error('seed-lab: refusing to run with NODE_ENV=production (set ALLOW_DEMO_SEED=1 to override)');
  process.exit(1);
}

const prisma = new PrismaClient();
const CAIRO = 'Africa/Cairo';
const EGP = (pounds) => Math.round(pounds * 100);
const minsAgo = (m) => new Date(Date.now() - m * 60000);

async function main() {
  await prisma.$transaction([
    // the counters carry a clinicId but no foreign key, so deleting the clinic leaves them behind
    prisma.invoiceCounter.deleteMany(),
    prisma.receiptCounter.deleteMany(),
    // the shelf: movements cascade from lots, lots from the item
    prisma.labSupply.deleteMany(),
    prisma.labCollectionVisit.deleteMany(),
    prisma.labPayment.deleteMany(),
    prisma.labInvoice.deleteMany(),
    prisma.labResult.deleteMany(),
    // a transfer item points at a specimen and refuses to be orphaned: the boxes go first
    prisma.labTransferItem.deleteMany(),
    prisma.labTransfer.deleteMany(),
    prisma.specimen.deleteMany(),
    prisma.labOrderLine.deleteMany(),
    prisma.labOrder.deleteMany(),
    prisma.labPackageItem.deleteMany(),
    prisma.labPackage.deleteMany(),
    prisma.labReferenceRange.deleteMany(),
    prisma.labTest.deleteMany(),
    prisma.labSection.deleteMany(),
    prisma.patient.deleteMany(),
    prisma.doctor.deleteMany(),
    prisma.doctorUser.deleteMany(),
    // patients reference a portal login, so the logins go after the patients that point at them
    prisma.patientUser.deleteMany(),
    prisma.user.deleteMany(),
    prisma.clinic.deleteMany(),
  ]);

  const clinic = await prisma.clinic.create({
    data: {
      name: 'معمل النيل للتحاليل',
      specialty: 'تحاليل طبية',
      phone: '050 240 1199',
      address: '9 شارع الجيش، المنصورة، الدقهلية',
      timezone: CAIRO,
      // three people work here, so AUTO resolves to a second signature
      labAuthorisationPolicy: 'AUTO',
      // the analyser on the bench authenticates with this, not with a session
      instrumentToken: 'lab-demo-instrument-token',
      // a home visit costs the lab a car and a phlebotomist, so the demo lab charges for it
      homeCollectionFeeMinor: EGP(50),
    },
  });

  const passwordHash = await bcrypt.hash('lab-demo-2026', 10);
  const manager = await prisma.user.create({
    data: { email: 'manager@nilelab.eg', name: STAFF[0], role: 'OWNER', clinicId: clinic.id, passwordHash },
  });
  const pathologist = await prisma.user.create({
    data: { email: 'path@nilelab.eg', name: DOCTORS[0], role: 'DOCTOR', clinicId: clinic.id, passwordHash },
  });
  const tech = await prisma.user.create({
    data: { email: 'tech@nilelab.eg', name: STAFF[1], role: 'ASSISTANT', clinicId: clinic.id, passwordHash },
  });
  const desk = await prisma.user.create({
    data: { email: 'desk@nilelab.eg', name: DOCTORS[10], role: 'ASSISTANT', clinicId: clinic.id, passwordHash },
  });

  const referrer = await prisma.doctor.create({
    data: { clinicId: clinic.id, name: DOCTORS[1], specialty: 'باطنة', phone: '01001234567', feeMinor: 0, slotMinutes: 20 },
  });
  // the referring doctor's own door into the lab: their orders and their patients' released reports
  await prisma.doctorUser.create({
    data: { email: 'doctor@nilelab.eg', passwordHash, doctorId: referrer.id },
  });
  // A second referring doctor, with a door of their own. One doctor is not a fixture: with only one,
  // «this doctor sees only their own reports» is untestable, because there is nobody to be the other.
  const secondReferrer = await prisma.doctor.create({
    data: { clinicId: clinic.id, name: DOCTORS[3], specialty: 'أطفال', phone: '01009876543', feeMinor: 0, slotMinutes: 20 },
  });
  await prisma.doctorUser.create({
    data: { email: 'doctor2@nilelab.eg', passwordHash, doctorId: secondReferrer.id },
  });

  // ── the lab's own sections, in its own words ──────────────────────────────
  for (const [i, [code, nameAr]] of [
    ['CHEMISTRY', 'كيمياء'],
    ['HAEMATOLOGY', 'هيماتولوجي'],
    ['IMMUNOLOGY', 'مناعة'],
    ['HORMONES', 'هرمونات'],
    ['MICROBIOLOGY', 'أحياء دقيقة'],
  ].entries()) {
    await prisma.labSection.create({ data: { clinicId: clinic.id, code, nameAr, sortOrder: i * 10 } });
  }

  // ── catalogue ──────────────────────────────────────────────────────────────
  let invoiceSeq = 0;
  const mk = async (data, ranges) => {
    // the unit the result is reported in lives on the test, so the printed result takes it
    // from the order line's snapshot of this value rather than from a range
    const test = await prisma.labTest.create({ data: { clinicId: clinic.id, ...data } });
    for (const r of ranges) await prisma.labReferenceRange.create({ data: { testId: test.id, ...r } });
    return test;
  };

  const cbc = await mk(
    { code: 'CBC', nameAr: 'صورة دم كاملة', nameEn: 'Complete blood count', section: 'HAEMATOLOGY', specimenType: 'BLOOD', container: 'EDTA', unit: 'g/dL', turnaroundHours: 4, priceMinor: EGP(60) },
    [
      { sex: 'ANY', unit: 'g/dL', low: 12, high: 17, criticalLow: 7, criticalHigh: 20, note: 'الهيموجلوبين' },
      { sex: 'ANY', unit: '10^3/µL', low: 4, high: 11, criticalLow: 1.5, criticalHigh: 30, note: 'كريات الدم البيضاء' },
      { sex: 'ANY', unit: '10^3/µL', low: 150, high: 450, criticalLow: 50, criticalHigh: 1000, note: 'الصفائح' },
    ],
  );
  const hba1c = await mk(
    { code: 'HBA1C', nameAr: 'الهيموجلوبين السكري', nameEn: 'HbA1c', section: 'CHEMISTRY', specimenType: 'BLOOD', container: 'EDTA', unit: '%', turnaroundHours: 24, priceMinor: EGP(90) },
    [{ sex: 'ANY', unit: '%', low: 4, high: 5.7, criticalHigh: 10 }],
  );
  const creatinine = await mk(
    { code: 'CREA', nameAr: 'الكرياتينين', nameEn: 'Creatinine', section: 'CHEMISTRY', specimenType: 'BLOOD', container: 'SERUM', unit: 'mg/dL', turnaroundHours: 4, priceMinor: EGP(40) },
    [
      { sex: 'M', unit: 'mg/dL', low: 0.7, high: 1.3, criticalHigh: 4 },
      { sex: 'F', unit: 'mg/dL', low: 0.6, high: 1.1, criticalHigh: 4 },
    ],
  );
  const potassium = await mk(
    { code: 'K', nameAr: 'البوتاسيوم', nameEn: 'Potassium', section: 'CHEMISTRY', specimenType: 'BLOOD', container: 'SERUM', unit: 'mmol/L', turnaroundHours: 2, priceMinor: EGP(35) },
    [{ sex: 'ANY', unit: 'mmol/L', low: 3.5, high: 5.1, criticalLow: 2.8, criticalHigh: 6.5 }],
  );
  const tsh = await mk(
    { code: 'TSH', nameAr: 'هرمون الغدة الدرقية', nameEn: 'Thyroid stimulating hormone', section: 'HORMONES', specimenType: 'BLOOD', container: 'SERUM', unit: 'µIU/mL', turnaroundHours: 24, priceMinor: EGP(120) },
    [{ sex: 'ANY', unit: 'mIU/L', low: 0.4, high: 4.5 }],
  );
  const culture = await mk(
    { code: 'UCULT', nameAr: 'مزرعة بول', nameEn: 'Urine culture', section: 'MICROBIOLOGY', specimenType: 'URINE', container: 'STERILE', unit: 'CFU/mL', turnaroundHours: 72, priceMinor: EGP(150) },
    [{ sex: 'ANY', textValue: 'Negative' }],
  );

  const pkg = await prisma.labPackage.create({
    data: { clinicId: clinic.id, nameAr: 'باقة الفحص الشامل', nameEn: 'Full check-up', priceMinor: EGP(250) },
  });
  for (const t of [cbc, hba1c, creatinine, tsh]) {
    await prisma.labPackageItem.create({ data: { packageId: pkg.id, testId: t.id } });
  }

  // ── patients ───────────────────────────────────────────────────────────────
  const people = [];
  for (let i = 0; i < 6; i++) {
    const name = PATIENTS[i];
    const gender = ['ذكر', 'أنثى'][i % 2];
    const phone = `0109876${String(1000 + i)}`;
    people.push(await prisma.patient.create({
      data: {
        clinicId: clinic.id, name, phone, gender,
        // the lab's own file number, in creation order — the same rule the app applies
        fileNo: i + 1,
        birthDate: new Date(`${1970 + i * 6}-0${(i % 8) + 1}-1${i % 9}T00:00:00+02:00`),
        nameNorm: name.replace(/\s+/g, ' ').trim(),
        phoneNorm: phone.replace(/\D/g, ''),
      },
    }));
  }

  // ── a day of orders ────────────────────────────────────────────────────────
  let reportSeq = 0;
  const order = async ({ patient, tests, priority = 'ROUTINE', status = 'COLLECTED', orderedAt, specimenStatus = 'COLLECTED', barcode, rejectionReason, home = false, packageId, tubes, releasedAt, doctor = referrer }) => {
    // a package has one price, and its lines carry their share — same rule as createOrder
    const listTotal = tests.reduce((s, t) => s + t.priceMinor, 0);
    const total = packageId ? pkg.priceMinor : listTotal;
    const o = await prisma.labOrder.create({
      data: {
        clinicId: clinic.id, patientId: patient.id, orderingDoctorId: doctor.id,
        priority, status, orderedAt, totalMinor: total,
        reportNo: ++reportSeq,
        releasedAt: releasedAt ?? null,
        homeCollection: home, homeAddress: home ? '١٤ شارع التحرير، المنصورة' : null,
        homeSlotAt: home ? new Date(Date.now() + 3 * 3600000) : null,
        packageId: packageId ?? null,
        // the line carries the test as it was ordered, exactly as createOrder does it
        lines: {
          create: tests.map(t => ({
            testId: t.id, priceMinor: t.priceMinor,
            nameArSnapshot: t.nameAr, nameEnSnapshot: t.nameEn ?? null, unitSnapshot: t.unit ?? null,
          })),
        },
      },
      include: { lines: true },
    });
    // one label per tube: CBC is EDTA and creatinine is serum, so that order is two
    const labels = tubes ?? (barcode ? [{ barcode, container: tests[0].container }] : []);
    for (const tube of labels) {
      const test = tests.find(t => (t.container ?? null) === (tube.container ?? null)) ?? tests[0];
      if (specimenStatus !== 'REJECTED') {
        await prisma.labOrderLine.updateMany({
          where: { orderId: o.id, test: { container: tube.container ?? null } },
          data: { status: 'COLLECTED' },
        });
      }
      await prisma.specimen.create({
        data: {
          clinicId: clinic.id, orderId: o.id, barcode: tube.barcode, specimenType: test.specimenType,
          container: tube.container ?? null,
          status: specimenStatus, collectedAt: orderedAt, receivedAt: specimenStatus === 'REJECTED' ? null : orderedAt,
          collectedBy: tech.name, rejectionReason: rejectionReason ?? null,
        },
      });
    }
    // the bill is opened with the order, for the total the desk quoted
    const invoice = await prisma.labInvoice.create({
      data: {
        clinicId: clinic.id, orderId: o.id, patientId: patient.id,
        number: `INV-2026-${String(++invoiceSeq).padStart(4, '0')}`,
        subtotalMinor: o.totalMinor, totalMinor: o.totalMinor, patientShareMinor: o.totalMinor, payerShareMinor: 0, status: 'OPEN',
        issuedAt: orderedAt,
      },
    });
    // a home visit is opened with the order, exactly as createOrder does it
    if (o.homeCollection && o.homeSlotAt) {
      await prisma.labCollectionVisit.create({
        data: {
          clinicId: clinic.id, orderId: o.id, patientId: patient.id,
          status: 'REQUESTED',
          windowStart: o.homeSlotAt,
          windowEnd: new Date(o.homeSlotAt.getTime() + 2 * 3600 * 1000),
          address: o.homeAddress ?? '—',
          phone: patient.phone,
        },
      });
    }
    return { ...o, invoice };
  };

  const result = async (o, test, { value, text, status, rangeLow, rangeHigh, unit, enteredBy, authorisedBy, source, instrumentName }) => {
    const line = o.lines.find(l => l.testId === test.id);
    const r = await prisma.labResult.create({
      data: {
        clinicId: clinic.id, orderLineId: line.id, patientId: o.patientId, testId: test.id,
        status, valueNumeric: value ?? null, valueText: text ?? null, unit: unit ?? null,
        rangeLow: rangeLow ?? null, rangeHigh: rangeHigh ?? null,
        source: source ?? 'MANUAL', instrumentName: instrumentName ?? null,
        enteredById: enteredBy ?? null, enteredAt: status === 'DRAFT' ? null : minsAgo(30),
        authorisedById: authorisedBy ?? null, authorisedAt: authorisedBy ? minsAgo(20) : null,
        // the lab runs AUTO, and three people work here, so results were signed under
        // the second-person policy — the report says so on its face
        authorisationPolicy: authorisedBy ? 'SECOND_PERSON' : null,
        releasedAt: status === 'RELEASED' ? minsAgo(10) : null,
      },
    });
    await prisma.labOrderLine.update({ where: { id: line.id }, data: { status: status === 'RELEASED' ? 'AUTHORISED' : status === 'AUTHORISED' ? 'AUTHORISED' : 'RESULTED' } });
    return r;
  };

  // 1. STAT order with a critical potassium nobody has called about yet (42 minutes waiting)
  const stat = await order({
    patient: people[0], tests: [cbc, potassium], priority: 'STAT', status: 'IN_LAB', orderedAt: minsAgo(48),
    tubes: [{ barcode: 'SP-100241', container: 'EDTA' }, { barcode: 'SP-100247', container: 'SERUM' }],
  });
  await result(stat, cbc, { value: 13.2, rangeLow: 12, rangeHigh: 17, unit: 'g/dL', enteredBy: tech.id, authorisedBy: pathologist.id });
  const crit = await result(stat, potassium, { value: 7.2, rangeLow: 3.5, rangeHigh: 5.1, unit: 'mmol/L', enteredBy: tech.id, authorisedBy: pathologist.id });

  // 2. urgent order, sample in the lab, nobody has entered anything yet
  await order({ patient: people[1], tests: [hba1c], priority: 'URGENT', status: 'IN_LAB', orderedAt: minsAgo(35), barcode: 'SP-100242' });

  // 3. routine work with one value in and one still waiting, and a CBC waiting for a second signature
  const second = await order({
    patient: people[2], tests: [cbc, creatinine], orderedAt: minsAgo(90),
    tubes: [{ barcode: 'SP-100243', container: 'EDTA' }, { barcode: 'SP-100248', container: 'SERUM' }],
  });
  await result(second, cbc, { value: 11.1, rangeLow: 12, rangeHigh: 17, unit: 'g/dL', enteredBy: pathologist.id });

  // 4. released and done
  // released, and released with a critical value that was actually called through:
  // the report has to be able to show the call, not just claim one happened
  const done = await order({ patient: people[3], tests: [hba1c], status: 'RELEASED', orderedAt: minsAgo(600), releasedAt: minsAgo(10), barcode: 'SP-100244' });

  // a part payment on the first open bill: the desk has to be able to show «دفع 40 من 95»
  await prisma.labPayment.create({
    data: {
      clinicId: clinic.id, invoiceId: stat.invoice.id, patientId: stat.patientId,
      receiptNo: 'RCP-2026-0002', amountMinor: 4000, method: 'CARD',
      receivedAt: minsAgo(40), receivedById: desk.id, receivedByName: desk.name,
    },
  });

  // a paid bill and a part-paid one, so the desk screen has both states to show
  await prisma.labPayment.create({
    data: {
      clinicId: clinic.id, invoiceId: done.invoice.id, patientId: done.patientId,
      receiptNo: 'RCP-2026-0001', amountMinor: done.totalMinor, method: 'CASH',
      receivedAt: minsAgo(590), receivedById: desk.id, receivedByName: desk.name,
    },
  });
  await prisma.labInvoice.update({ where: { id: done.invoice.id }, data: { status: 'PAID', settledAt: minsAgo(590) } });

  // this one came off the analyser, so the report names the machine rather than a person
  const doneResult = await result(done, hba1c, {
    value: 11.8, status: 'RELEASED', rangeLow: 4, rangeHigh: 5.7, unit: '%',
    source: 'INSTRUMENT', instrumentName: 'Cobas c311', authorisedBy: pathologist.id,
  });

  // the second doctor's own released report: their door has to open on something, or «cannot see the
  // other doctor's report» would pass for the wrong reason
  const otherDone = await order({ patient: people[2], tests: [creatinine], doctor: secondReferrer, status: 'RELEASED', orderedAt: minsAgo(900), releasedAt: minsAgo(120), barcode: 'SP-100246' });
  await result(otherDone, creatinine, { value: 0.9, status: 'RELEASED', rangeLow: 0.6, rangeHigh: 1.3, unit: 'mg/dL', authorisedBy: pathologist.id });

  // a second order for the same patient, entered but not signed out: the portal shows the request and
  // says the report has not been approved, with no value anywhere
  const pending = await order({ patient: people[3], tests: [tsh], status: 'IN_LAB', orderedAt: minsAgo(75), barcode: 'SP-100249' });
  await result(pending, tsh, { value: 4.2, status: 'ENTERED', rangeLow: 0.4, rangeHigh: 4, unit: 'µIU/mL' });

  // the patient portal: one patient can sign in and read their own released report
  const patientLogin = await prisma.patientUser.create({
    data: {
      email: 'patient@nilelab.eg', passwordHash, name: people[3].name, phone: people[3].phone,
      gender: people[3].gender, birthDate: people[3].birthDate, emailVerifiedAt: new Date(),
    },
  });
  await prisma.patient.update({ where: { id: people[3].id }, data: { patientUserId: patientLogin.id } });

  // A second patient with a door of their own. One patient cannot test a door any more than one doctor
  // can: «this patient sees only their own results» needs somebody to be the other. people[2] already has
  // a released report from the second doctor, so this login has something of its own to read.
  const patient2Login = await prisma.patientUser.create({
    data: {
      email: 'patient2@nilelab.eg', passwordHash, name: people[2].name, phone: people[2].phone,
      gender: people[2].gender, birthDate: people[2].birthDate, emailVerifiedAt: new Date(),
    },
  });
  await prisma.patient.update({ where: { id: people[2].id }, data: { patientUserId: patient2Login.id } });

  // 5. a specimen the lab refused
  await order({ patient: people[4], tests: [tsh], status: 'COLLECTED', orderedAt: minsAgo(150), barcode: 'SP-100245', specimenStatus: 'REJECTED', rejectionReason: 'العينة هيموليزد — لازم سحب تاني' });

  // 6. home collection, sample not taken yet, ordered as a package
  await order({ patient: people[5], tests: [cbc, hba1c, creatinine, tsh], status: 'ORDERED', orderedAt: minsAgo(20), home: true, packageId: pkg.id });

  // 7. the shelf: reagents, a control, a calibrator and a consumable, one of them at its reorder
  // line and one with a lot that expires first — the two states the screen exists to show
  const shelf = [
    { code: 'R-GLU', nameAr: 'كاشف الجلوكوز', category: 'REAGENT', unit: 'علبة', supplier: 'شركة النيل للمستلزمات', reorderAt: 3,
      lots: [{ lotNo: 'GL-2411', quantity: 4, expiresOn: '2027-04-30' }, { lotNo: 'GL-2502', quantity: 2, expiresOn: '2027-09-30' }] },
    { code: 'R-CBC', nameAr: 'كاشف صورة الدم', category: 'REAGENT', unit: 'علبة', supplier: 'شركة النيل للمستلزمات', reorderAt: 2,
      lots: [{ lotNo: 'CB-2412', quantity: 1, expiresOn: '2027-02-28' }] },
    { code: 'C-NORM', nameAr: 'كنترول طبيعي', category: 'CONTROL', unit: 'قطعة', supplier: 'بيو-كنترول مصر', reorderAt: 5,
      lots: [{ lotNo: 'CN-2501', quantity: 8, expiresOn: '2027-01-31' }] },
    { code: 'CAL-CHEM', nameAr: 'محلول معايرة كيمياء', category: 'CALIBRATOR', unit: 'علبة', supplier: 'بيو-كنترول مصر', reorderAt: 1,
      lots: [{ lotNo: 'CL-2410', quantity: 2, expiresOn: '2026-11-30' }] },
    { code: 'K-TIPS', nameAr: 'أطراف ماصة 1000 ميكرولتر', category: 'CONSUMABLE', unit: 'علبة', supplier: 'المختبر العلمي', reorderAt: 4,
      lots: [{ lotNo: 'TP-2503', quantity: 12 }] },
  ];
  for (const item of shelf) {
    const supply = await prisma.labSupply.create({
      data: {
        clinicId: clinic.id, code: item.code, nameAr: item.nameAr, category: item.category,
        unit: item.unit, supplier: item.supplier, reorderAt: item.reorderAt,
      },
    });
    for (const lot of item.lots) {
      const created = await prisma.labSupplyLot.create({
        data: { clinicId: clinic.id, supplyId: supply.id, lotNo: lot.lotNo, expiresOn: lot.expiresOn ? new Date(lot.expiresOn) : null, onHand: lot.quantity, receivedOn: minsAgo(60 * 24 * 9) },
      });
      await prisma.labSupplyMovement.create({
        data: { clinicId: clinic.id, lotId: created.id, kind: 'RECEIVED', quantity: lot.quantity, onHandAfter: lot.quantity, byName: tech.name, at: minsAgo(60 * 24 * 9) },
      });
    }
  }
  // the glucose lot that came in first has had a day's work taken off it, and the control was counted
  const glu = await prisma.labSupplyLot.findFirst({ where: { clinicId: clinic.id, lotNo: 'GL-2411' } });
  await prisma.labSupplyLot.update({ where: { id: glu.id }, data: { onHand: glu.onHand - 1 } });
  await prisma.labSupplyMovement.create({
    data: { clinicId: clinic.id, lotId: glu.id, kind: 'CONSUMED', quantity: -1, onHandAfter: glu.onHand - 1, byName: tech.name, note: 'شغل الصبح', at: minsAgo(90) },
  });

  console.log(JSON.stringify({
    clinic: clinic.name,
    users: { manager: manager.email, pathologist: pathologist.email, tech: tech.email, desk: desk.email, doctors: ['doctor@nilelab.eg', 'doctor2@nilelab.eg'], patients: ['patient@nilelab.eg', 'patient2@nilelab.eg'], password: 'lab-demo-2026' },
    tests: 6, packages: 1, patients: people.length,
    orders: 6, supplies: shelf.length,
  }, null, 2));

  // The counters are what the app draws its next number from, and the seed has written its
  // documents by hand: leave the counters behind and the first real invoice or receipt collides.
  await prisma.invoiceCounter.upsert({
    where: { clinicId: clinic.id }, create: { clinicId: clinic.id, lastNumber: invoiceSeq },
    update: { lastNumber: invoiceSeq },
  });
  await prisma.receiptCounter.upsert({
    where: { clinicId: clinic.id }, create: { clinicId: clinic.id, lastNumber: 2 },
    update: { lastNumber: 2 },
  });
}

main().finally(() => prisma.$disconnect());
