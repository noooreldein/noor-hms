// Demo seed: an Egyptian clinic with a real day in it, for captures.
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { DOCTORS, PATIENTS, STAFF } from './demo-names.mjs';
import { randomBytes } from 'node:crypto';

// A demo seed empties the tables it touches, so it refuses to run against a
// production build unless someone says so explicitly.
if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== '1') {
  console.error('seed-demo: refusing to run with NODE_ENV=production (set ALLOW_DEMO_SEED=1 to override)');
  process.exit(1);
}

const prisma = new PrismaClient();
const CAIRO = 'Africa/Cairo';
const day = (offsetDays = 0) => {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: CAIRO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const base = new Date(`${parts}T00:00:00+02:00`);
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return base;
};
const at = (offsetDays, hh, mm = 0) => {
  const d = day(offsetDays);
  return new Date(d.getTime() + (hh * 60 + mm) * 60000);
};
const plus = (d, mins) => new Date(d.getTime() + mins * 60000);
/** The clinic's calendar day as a date-only value, which is what @db.Date stores. */
const dayOnly = (offsetDays = 0) =>
  new Date(new Intl.DateTimeFormat('en-CA', { timeZone: CAIRO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(day(offsetDays)));
const EGP = (pounds) => Math.round(pounds * 100);

async function main() {
  await prisma.$transaction([
    prisma.dispenseLine.deleteMany(), prisma.dispense.deleteMany(), prisma.stockMovement.deleteMany(),
    prisma.payment.deleteMany(), prisma.invoiceLine.deleteMany(), prisma.invoice.deleteMany(),
    prisma.prescription.deleteMany(), prisma.vital.deleteMany(), prisma.visitNote.deleteMany(),
    prisma.appointment.deleteMany(), prisma.medicine.deleteMany(), prisma.service.deleteMany(),
    prisma.doctorTimeOff.deleteMany(), prisma.workingHours.deleteMany(), prisma.clinicHours.deleteMany(),
    prisma.patient.deleteMany(), prisma.patientUser.deleteMany(),
    prisma.doctor.deleteMany(), prisma.user.deleteMany(),
    prisma.cashHandover.deleteMany(), prisma.cashDay.deleteMany(), prisma.cashPoint.deleteMany(),
    prisma.doctorPayout.deleteMany(), prisma.doctorShareRule.deleteMany(),
    prisma.payerPayment.deleteMany(), prisma.payer.deleteMany(),
    prisma.review.deleteMany(),
    prisma.chatMessage.deleteMany(), prisma.chatThread.deleteMany(),
    prisma.invoiceCounter.deleteMany(), prisma.receiptCounter.deleteMany(), prisma.clinic.deleteMany(),
  ]);

  const clinic = await prisma.clinic.create({
    data: {
      name: 'مركز النيل الطبي',
      specialty: 'باطنة وأطفال',
      phone: '050 234 7788',
      address: '27 شارع الجمهورية، المنصورة، الدقهلية',
      // printed on every invoice and credit note; optional in the product, present on the
      // demo so the documents show what a clinic that has one looks like
      taxRegistrationNumber: '123456789',
      timezone: CAIRO,
    },
  });

  const open = [6, 0, 1, 2, 3, 4];
  await prisma.clinicHours.createMany({
    data: open.map((weekday) => ({ clinicId: clinic.id, weekday, startMinute: 540, endMinute: 1260 })),
  });

  const passwordHash = await bcrypt.hash('clinic-demo-2026', 10);
  const owner = await prisma.user.create({
    data: { email: 'hoda@nileclinic.eg', name: STAFF[0], role: 'OWNER', clinicId: clinic.id, passwordHash },
  });
  const desk = await prisma.user.create({
    data: { email: 'desk@nileclinic.eg', name: STAFF[1], role: 'ASSISTANT', clinicId: clinic.id, passwordHash },
  });

  const doctorA = await prisma.doctor.create({
    data: { clinicId: clinic.id, name: DOCTORS[0], specialty: 'باطنة', phone: '01001234567', feeMinor: EGP(150), slotMinutes: 20, shareBp: 3000, visitFeeMinor: EGP(20) },
  });
  const doctorB = await prisma.doctor.create({
    data: { clinicId: clinic.id, name: DOCTORS[1], specialty: 'أطفال', phone: '01122334455', feeMinor: EGP(120), slotMinutes: 20, shareBp: 3000, visitFeeMinor: EGP(20) },
  });
  await prisma.doctor.create({
    data: { clinicId: clinic.id, name: DOCTORS[2], specialty: 'جلدية', phone: '01233445566', feeMinor: EGP(180), slotMinutes: 30 },
  });
  // A roster, not a demo row: a directory of three people cannot fill a table,
  // and a clinic owner reading it wants to see that the clinic has doctors on
  // different contracts, not that the software can hold three records.
  const roster = [
    [DOCTORS[3], 'عيون', '01005551234', 200, 15],
    [DOCTORS[4], 'نساء وتوليد', '01115552345', 250, 30],
    [DOCTORS[5], 'عظام', '01225553456', 220, 20],
    [DOCTORS[6], 'أنف وأذن', '01035554567', 175, 15],
    [DOCTORS[7], 'قلب', '01145555678', 300, 25],
    [DOCTORS[8], 'أسنان', '01255556789', 160, 30],
    [DOCTORS[9], 'جهاز هضمي', '01065557890', 240, 20],
    [DOCTORS[10], 'تغذية علاجية', '01175558901', 140, 30],
  ];
  // each doctor is on a contract, because a roster where every row reads
  // «افتراضي» tells a manager nothing about the clinic's actual deals
  const rosterDoctors = [];
  for (const [i, [name, specialty, phone, fee, slot]] of roster.entries()) {
    const shareBp = [3000, 2500, 3500][i % 3];
    const visitFeeMinor = i % 2 === 0 ? EGP(20) : 0;
    rosterDoctors.push(await prisma.doctor.create({
      data: { clinicId: clinic.id, name, specialty, phone, feeMinor: EGP(fee), slotMinutes: slot, shareBp, visitFeeMinor },
    }));
  }

  for (const [weekday, start, end] of [[6, 540, 1260], [0, 540, 1260], [1, 540, 1260], [2, 540, 1260], [3, 540, 1260], [4, 540, 900]]) {
    await prisma.workingHours.create({ data: { clinicId: clinic.id, doctorId: doctorA.id, weekday, startMinute: start, endMinute: end } });
    await prisma.workingHours.create({ data: { clinicId: clinic.id, doctorId: doctorB.id, weekday, startMinute: start, endMinute: end } });
  }

  const services = await Promise.all([
    prisma.service.create({ data: { clinicId: clinic.id, doctorId: doctorA.id, name: 'كشف عام', minutes: 20, priceMinor: EGP(150) } }),
    prisma.service.create({ data: { clinicId: clinic.id, doctorId: doctorA.id, name: 'متابعة', minutes: 15, priceMinor: EGP(100) } }),
    prisma.service.create({ data: { clinicId: clinic.id, doctorId: doctorB.id, name: 'تطعيم', minutes: 10, priceMinor: EGP(80) } }),
    prisma.service.create({ data: { clinicId: clinic.id, doctorId: doctorA.id, name: 'رسم قلب', minutes: 30, priceMinor: EGP(250) } }),
  ]);

  // names come from demo-names.mjs so the fixture generator can prove that a database holds
  // nobody the demo did not invent; the rest of each row stays here, where it is used
  const patientSpecs = [
    [PATIENTS[0], '01001234567', 'M', '1984-03-12', '29803120101234'],
    [PATIENTS[1], '01112345678', 'F', '1991-07-04', '29107040102345'],
    [PATIENTS[2], '01223456789', 'M', '1976-11-22', '27611220103456'],
    [PATIENTS[3], '01534567890', 'F', '1998-01-30', '29801300104567'],
    [PATIENTS[4], '01045678901', 'M', '2016-05-18', '31605180105678'],
    [PATIENTS[5], '01156789012', 'F', '1989-09-09', '28909090106789'],
    [PATIENTS[6], '01267890123', 'M', '1969-02-14', '26902140107890'],
    [PATIENTS[7], '01578901234', 'F', '2001-12-02', '30112020108901'],
    [PATIENTS[8], '01089012345', 'M', '1958-08-25', '25808250109012'],
  ];
  // The clinical note each demo patient carries, in the same order as patientSpecs.
  // A featured frame should show a complete record: two of the six rows in the file's
  // basic-data card were dashes on every patient because the seed never set them.
  const CONTACT = [
    ['ahmed.samir@example.eg', 'شارع الجمهورية، المنصورة، الدقهلية'],
    ['mona.abdelrahman@example.eg', 'شارع الجيش، المنصورة، الدقهلية'],
    ['mahmoud.hassan@example.eg', 'شارع بورسعيد، طلخا، الدقهلية'],
    ['fatma.mohamed@example.eg', 'شارع الترعة، المنصورة، الدقهلية'],
    ['youssef.ibrahim@example.eg', 'شارع السكة الحديد، ميت غمر، الدقهلية'],
    ['sara.kamel@example.eg', 'شارع المديرية، المنصورة، الدقهلية'],
    ['omar.abdelaal@example.eg', 'شارع قناة السويس، المنصورة، الدقهلية'],
    ['nour.saad@example.eg', 'شارع الأزهر، المنصورة، الدقهلية'],
    ['hussain.adel@example.eg', 'شارع عبد السلام الشاذلي، المنصورة، الدقهلية'],
  ];

  const NOTES = [
    'حساسية من البنسلين. ضغط الدم مرتفع من 2023، ملتزم بالعلاج. ممنوع الكافيين بعد العصر.',
    'حساسية موسمية في الربيع. تطعيمات الطفل مكتملة حتى سن 4 سنوات.',
    'سكر نوع 2 من 2021 · آخر تحليل تراكمي 7.1 · متابعة كل ثلاثة أشهر.',
    'أنيميا نقص حديد، بتاخد مكملات من 6 شهور. حساسية من الأسبرين.',
    'طفل: ربو شعبي متكرر مع البرد، بيستخدم بخاخ موسع عند اللزوم.',
    'مفيش أمراض مزمنة. حساسية من المكسرات. آخر تحليل دم سليم.',
    'قصور في وظائف الكلى (مرحلة أولى) · متابعة كل ستة أشهر · ممنوع المسكنات القوية.',
    'حساسية من اللاكتوز. التطعيمات مكتملة. مفيش أدوية مزمنة.',
    'قلب: قسطرة تشخيصية 2022 · بياخد مضاد تجلط يومي · متابعة الضغط كل شهر.',
  ];
  const patients = [];
  for (const [name, phone, gender, birth, nid] of patientSpecs) {
    // Every patient carries a note. A «ملاحظات» column that is a dash on every row is
    // worse than no column at all: it takes a quarter of the table and tells the reader
    // the record is empty, when what it means is that nobody filled it in.
    const notes = NOTES[patients.length] ?? null;
    patients.push(await prisma.patient.create({
      data: {
        clinicId: clinic.id, name, phone, gender, nationalId: nid,
        birthDate: new Date(`${birth}T00:00:00+02:00`),
        nameNorm: name.replace(/\s+/g, ' ').trim(),
        phoneNorm: phone.replace(/\D/g, ''),
        ...(notes ? { notes } : {}),
        ...(CONTACT[patients.length] ? { email: CONTACT[patients.length][0], address: CONTACT[patients.length][1] } : {}),
      },
    }));
  }

  // A patient who can actually sign in. The portal is half the product, and a
  // demo nobody can open it from is a demo with a hole in it — so this account
  // is attached to the first seeded patient and shares their history, invoice
  // balance and prescription, which is what a patient sees on their own screen.
  const patientHash = await bcrypt.hash('patient-demo-2026', 10);
  const patientUser = await prisma.patientUser.create({
    data: {
      email: 'ahmed.samir@example.eg', passwordHash: patientHash, name: patients[0].name,
      phone: patients[0].phone, gender: patients[0].gender, birthDate: patients[0].birthDate,
      emailVerifiedAt: new Date(),
    },
  });
  await prisma.patient.update({ where: { id: patients[0].id }, data: { patientUserId: patientUser.id } });

  const appts = [];
  const add = async (data) => {
    const created = await prisma.appointment.create({ data: { clinicId: clinic.id, ...data } });
    appts.push(created);
    return created;
  };

  // finished visits (morning)
  await add({ patientId: patients[0].id, doctorId: doctorA.id, serviceId: services[0].id, date: at(0, 9), endsAt: at(0, 9, 20), status: 'COMPLETED', reason: 'متابعة ضغط الدم', checkedInAt: at(0, 8, 52) });
  await add({ patientId: patients[1].id, doctorId: doctorB.id, serviceId: services[2].id, date: at(0, 9, 30), endsAt: at(0, 9, 40), status: 'COMPLETED', reason: 'تطعيم دوري للطفل', checkedInAt: at(0, 9, 24) });
  await add({ patientId: patients[2].id, doctorId: doctorA.id, serviceId: services[1].id, date: at(0, 10), endsAt: at(0, 10, 15), status: 'COMPLETED', reason: 'متابعة نتائج تحاليل', checkedInAt: at(0, 9, 55) });
  // in progress
  await add({ patientId: patients[3].id, doctorId: doctorA.id, serviceId: services[0].id, date: at(0, 10, 40), endsAt: at(0, 11), status: 'SCHEDULED', reason: 'صداع متكرر ودوخة', checkedInAt: at(0, 10, 33) });
  // waiting (queue)
  await add({ patientId: patients[4].id, doctorId: doctorB.id, serviceId: services[0].id, date: at(0, 11, 10), endsAt: at(0, 11, 30), status: 'SCHEDULED', reason: 'سخونة وكحة منذ يومين', checkedInAt: at(0, 10, 58) });
  await add({ patientId: patients[5].id, doctorId: doctorA.id, serviceId: services[1].id, date: at(0, 11, 30), endsAt: at(0, 11, 45), status: 'SCHEDULED', reason: 'متابعة حساسية جلدية', checkedInAt: at(0, 11, 6) });
  // later today
  await add({ patientId: patients[6].id, doctorId: doctorA.id, serviceId: services[3].id, date: at(0, 17), endsAt: at(0, 17, 30), status: 'SCHEDULED', reason: 'رسم قلب مجهود' });
  await add({ patientId: patients[7].id, doctorId: doctorB.id, serviceId: services[0].id, date: at(0, 18), endsAt: at(0, 18, 20), status: 'SCHEDULED', reason: 'كشف أول' });
  await add({ patientId: patients[8].id, doctorId: doctorA.id, serviceId: services[0].id, date: at(0, 12, 30), endsAt: at(0, 12, 50), status: 'NO_SHOW', reason: 'كشف عام' });
  await add({ patientId: patients[2].id, doctorId: doctorB.id, serviceId: services[0].id, date: at(0, 13), endsAt: at(0, 13, 20), status: 'CANCELLED', reason: 'كشف أطفال' });
  // tomorrow: a few taken slots so the booking grid shows gaps
  for (const [i, hh, mm] of [[0, 9, 0], [1, 9, 20], [3, 10, 0], [4, 11, 20], [5, 16, 40]]) {
    await add({ patientId: patients[i].id, doctorId: doctorA.id, serviceId: services[0].id, date: at(1, hh, mm), endsAt: plus(at(1, hh, mm), 20), status: 'SCHEDULED', reason: 'موعد محجوز' });
  }
  // a completed visit with an unused review token
  const reviewAppt = await prisma.appointment.create({
    data: {
      clinicId: clinic.id, patientId: patients[0].id, doctorId: doctorA.id, serviceId: services[0].id,
      date: at(-1, 11), endsAt: at(-1, 11, 20), status: 'COMPLETED', reason: 'كشف عام',
      checkedInAt: at(-1, 10, 50), reviewToken: randomBytes(24).toString('hex'),
    },
  });

  // The rest of the roster works too. Before this, only two of eleven doctors had a
  // single appointment in December, so «زيارات الشهر» read 23, 1 and nine dashes — a
  // column that told a reader the product was half-filled rather than that the clinic was
  // quiet. A handful of finished visits each, spread across the last two weeks.
  const otherDoctors = rosterDoctors;
  let rosterInvoiceNo = 10;
  for (const [i, d] of otherDoctors.entries()) {
    const visits = 3 + (i % 5); // 3 to 7, so the column reads as a distribution
    for (let k = 0; k < visits; k++) {
      // the day moves with k and 3 is invertible mod 13, so no two visits for one doctor
      // land on the same slot: the database refuses an overlapping appointment
      // (Appointment_no_overlap) and a seed that trips its own constraint is a seed
      // that half-runs
      const day = -(2 + ((i * 7 + k * 3) % 13));
      const appt = await add({
        patientId: patients[(i + k) % patients.length].id,
        doctorId: d.id,
        serviceId: services[k % services.length].id,
        date: at(day, 9 + (k % 6)),
        endsAt: at(day, 9 + (k % 6), 20),
        status: 'COMPLETED',
        reason: ['متابعة دورية', 'كشف جديد', 'متابعة نتائج تحاليل', 'إعادة تقييم'][k % 4],
        checkedInAt: at(day, 9 + (k % 6), -6),
      });
      // A finished visit with no invoice is money the clinic earned and never asked for.
      // These visits used to be left unbilled, and the overview's alert strip counted
      // forty-one of them — an alert that is always forty-one is wallpaper, not a signal.
      // Every visit the roster creates is billed here, at the doctor's own fee; what stays
      // unbilled is only the handful that finished today, which is the real state of a
      // desk that bills at the end of the day.
      const fee = d.feeMinor;
      const suffix = String(rosterInvoiceNo++).padStart(2, '0');
      const paid = (i + k) % 5 !== 0;
      const inv = await prisma.invoice.create({
        data: {
          clinicId: clinic.id, patientId: appt.patientId, doctorId: d.id,
          // the link is what makes the visit billed: the overview counts finished visits
          // whose invoice is null, so an invoice that does not name its appointment leaves
          // the visit looking unbilled however much money was taken for it
          appointmentId: appt.id,
          number: `INV-2026-03${suffix}`,
          subtotalMinor: fee, totalMinor: fee, paidMinor: paid ? fee : 0,
          status: paid ? 'PAID' : 'UNPAID',
          // thirty days, not seven: an unpaid roster invoice should read as a balance the
          // patient still has time to settle, so the one genuinely late invoice on the
          // billing screen stays the story it was written to be
          issuedAt: appt.date, dueAt: new Date(appt.date.getTime() + 30 * 86400000),
        },
      });
      await prisma.invoiceLine.create({
        data: { invoiceId: inv.id, description: 'كشف واستشارة', qty: 1, unitMinor: fee, lineTotalMinor: fee, position: 0 },
      });
      if (paid) {
        await prisma.payment.create({
          data: {
            clinicId: clinic.id, invoiceId: inv.id, patientId: appt.patientId, doctorId: d.id,
            receiptNumber: `RCP-2026-03${suffix}`, method: 'CASH',
            amountMinor: fee, tenderedMinor: fee, changeMinor: 0, provider: 'manual-cash',
            receivedById: owner.id, receivedAt: appt.date,
          },
        });
      }
    }
  }

  // visit notes and vitals for patient 0 (three visits)
  const completedToday = appts.slice(0, 3);
  // noteDate is the day the patient was seen. Without it all three notes carry the
  // second the seed ran, which put three visits stamped 04:19 beside a history spanning
  // two weeks — a record that lies about the day it describes.
  await prisma.visitNote.create({ data: { clinicId: clinic.id, patientId: patients[0].id, doctorId: doctorA.id, appointmentId: completedToday[0].id, noteDate: completedToday[0].date, complaint: 'صداع وارتفاع في الضغط', examination: 'الضغط 150/95، النبض 88', diagnoses: [{ code: 'I10', text: 'ارتفاع ضغط الدم الأساسي' }, { code: 'R51', text: 'صداع' }], plan: 'تعديل جرعة الدواء ومتابعة بعد أسبوعين' } });
  await prisma.visitNote.create({ data: { clinicId: clinic.id, patientId: patients[0].id, doctorId: doctorA.id, appointmentId: reviewAppt.id, noteDate: reviewAppt.date, complaint: 'متابعة الضغط', examination: 'الضغط 138/86', diagnoses: [{ code: 'I10', text: 'ارتفاع ضغط الدم الأساسي — تحت السيطرة' }], plan: 'الاستمرار على نفس الجرعة' } });
  await prisma.visitNote.create({ data: { clinicId: clinic.id, patientId: patients[0].id, doctorId: doctorA.id, appointmentId: null, noteDate: at(-9, 11), complaint: 'فحص دوري', examination: 'سكر صائم 112', plan: 'تحليل تراكمي بعد ثلاثة أشهر' } });

  const vitalRows = [
    ['BLOOD_PRESSURE', 150, 95, 'mmHg', false, ['انقباضي مرتفع', 'انبساطي مرتفع']],
    ['PULSE', 88, null, 'نبضة/د', true, []],
    ['TEMPERATURE', 37.1, null, '°م', true, []],
    ['WEIGHT', 82.5, null, 'كجم', true, []],
    ['GLUCOSE', 112, null, 'mg/dL', true, []],
  ];
  for (const [type, value, value2, unit, inRange, flags] of vitalRows) {
    await prisma.vital.create({ data: { clinicId: clinic.id, patientId: patients[0].id, type, value, value2, unit, measuredAt: at(0, 9, 5), inRange, flags } });
  }

  // medicines
  const medSpecs = [
    ['باراسيتامول 500 مجم', 'مسكن وخافض حرارة', EGP(25), 120, 30, 400],
    ['أموكسيسيلين 500 مجم', 'مضاد حيوي', EGP(60), 40, 20, 220],
    ['أوميبرازول 20 مجم', 'قرحة ومعدة', EGP(45), 60, 20, 12],
    ['ميتفورمين 500 مجم', 'سكر', EGP(35), 40, 20, 9],
    ['فنتولين بخاخ', 'ربو', EGP(95), 6, 10, 300],
    ['فيتامين د 50000', 'مكملات', EGP(30), 0, 5, -5],
    ['إيبوبروفين 400 مجم', 'مسكن', EGP(28), 90, 20, 320],
    ['سيتريزين 10 مجم', 'حساسية', EGP(22), 25, 15, 150],
    ['أموكسيكلاف 1 جم', 'مضاد حيوي', EGP(110), 12, 20, 60],
    ['سالبوتامول محلول', 'ربو', EGP(40), 30, 10, 200],
  ];
  const meds = [];
  for (const [name, category, priceMinor, stock, minStock, expDays] of medSpecs) {
    meds.push(await prisma.medicine.create({ data: { clinicId: clinic.id, name, category, priceMinor, stock, minStock, expiryDate: at(expDays, 12) } }));
  }

  // prescriptions
  const rx = await prisma.prescription.create({
    data: {
      clinicId: clinic.id, patientId: patients[0].id, doctorId: doctorA.id,
      diagnosis: 'ارتفاع ضغط الدم — غير منتظم',
      medications: [
        { name: 'أوميبرازول 20 مجم', dose: 'قرص قبل الفطار', days: 14 },
        { name: 'باراسيتامول 500 مجم', dose: 'قرص عند اللزوم', days: 5 },
      ],
      notes: 'تقليل الملح ومتابعة الضغط أسبوعياً',
    },
  });
  await prisma.prescription.create({
    data: {
      clinicId: clinic.id, patientId: patients[1].id, doctorId: doctorB.id,
      diagnosis: 'التهاب حلق بكتيري',
      medications: [{ name: 'أموكسيسيلين 500 مجم', dose: 'كبسولة كل ٨ ساعات', days: 7 }],
    },
  });
  await prisma.prescription.create({
    data: {
      clinicId: clinic.id, patientId: patients[3].id, doctorId: doctorA.id,
      diagnosis: 'صداع توتري',
      medications: [{ name: 'إيبوبروفين 400 مجم', dose: 'قرص بعد الأكل', days: 3 }],
    },
  });

  // dispenses with stock movements
  const d1 = await prisma.dispense.create({ data: { clinicId: clinic.id, patientId: patients[0].id, doctorId: doctorA.id, prescriptionId: rx.id, totalMinor: EGP(70), dispensedById: owner.id, createdAt: at(0, 9, 40) } });
  await prisma.dispenseLine.create({ data: { dispenseId: d1.id, medicineId: meds[2].id, name: meds[2].name, qty: 1, unitPriceMinor: EGP(45), totalMinor: EGP(45) } });
  await prisma.dispenseLine.create({ data: { dispenseId: d1.id, medicineId: meds[0].id, name: meds[0].name, qty: 1, unitPriceMinor: EGP(25), totalMinor: EGP(25) } });
  await prisma.stockMovement.create({ data: { clinicId: clinic.id, medicineId: meds[2].id, delta: -1, balanceAfter: 59, reason: 'DISPENSE', dispenseId: d1.id, userId: owner.id } });
  await prisma.stockMovement.create({ data: { clinicId: clinic.id, medicineId: meds[0].id, delta: -1, balanceAfter: 119, reason: 'DISPENSE', dispenseId: d1.id, userId: owner.id } });

  // invoices + payments
  const invSpecs = [
    [patients[0].id, doctorA.id, 'INV-2026-0001', 150, 0, 150, 'PAID'],
    // the demo patient who can sign in carries a real balance as well as a
    // settled visit, so the portal shows what a patient owes and what they paid
    [patients[0].id, doctorA.id, 'INV-2026-0014', 120, 40, 80, 'PARTIAL'],
    [patients[1].id, doctorB.id, 'INV-2026-0002', 80, 0, 80, 'PAID'],
    [patients[2].id, doctorA.id, 'INV-2026-0003', 100, 40, 60, 'PARTIAL'],
    [patients[3].id, doctorA.id, 'INV-2026-0004', 150, 0, 0, 'UNPAID'],
    [patients[6].id, doctorA.id, 'INV-2026-0005', 250, 0, 250, 'PAID'],
  ];
  const receipts = [];
  for (const [patientId, doctorId, number, total, paid, , status] of invSpecs) {
    const inv = await prisma.invoice.create({
      data: {
        clinicId: clinic.id, patientId, doctorId, number,
        subtotalMinor: EGP(total), totalMinor: EGP(total), paidMinor: EGP(paid),
        // the status is derived from the money, never typed beside it: a row that
        // says PAID with a balance left is a row nobody can trust
        status: paid >= total ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID',
        issuedAt: at(0, 9, 15), dueAt: at(7, 12),
      },
    });
    await prisma.invoiceLine.create({ data: { invoiceId: inv.id, description: 'كشف واستشارة', qty: 1, unitMinor: EGP(total), lineTotalMinor: EGP(total), position: 0 } });
    if (paid > 0) {
      receipts.push({ invoiceId: inv.id, patientId, doctorId, amount: paid });
    }
  }
  // One invoice past its due date. Billing's whole point is money that is late, and a
  // billing screen with nothing late on it has nothing to show: it is the only clinic
  // screen that could not earn a frame. Issued 46 days ago, due 32 days ago, unpaid.
  {
    const overdue = await prisma.invoice.create({
      data: {
        clinicId: clinic.id, patientId: patients[4].id, doctorId: doctorA.id, number: 'INV-2026-0020',
        subtotalMinor: EGP(420), totalMinor: EGP(420), paidMinor: 0, status: 'UNPAID',
        issuedAt: at(-46, 10, 20), dueAt: at(-32, 12),
      },
    });
    await prisma.invoiceLine.create({
      data: { invoiceId: overdue.id, description: 'كشف واستشارة', qty: 1, unitMinor: EGP(420), lineTotalMinor: EGP(420), position: 0 },
    });
  }

  let n = 0;
  for (const r of receipts) {
    n += 1;
    await prisma.payment.create({
      data: {
        clinicId: clinic.id, invoiceId: r.invoiceId, patientId: r.patientId, doctorId: r.doctorId,
        receiptNumber: `RCP-2026-000${n}`, method: n === 2 ? 'CARD' : 'CASH',
        amountMinor: EGP(r.amount), tenderedMinor: n === 2 ? null : EGP(r.amount),
        changeMinor: n === 2 ? null : 0, provider: 'manual-cash', receivedById: owner.id, receivedAt: at(0, 9, 45),
      },
    });
  }
  // One real conversation, so the messages screen shows what it does on a fresh
  // deploy instead of an empty inbox. Nothing here is sent: with no WhatsApp
  // provider connected the clinic's reply is logged in the outbox, which is the
  // state the settings screen explains in amber.
  await prisma.chatThread.create({
    data: {
      clinicId: clinic.id, doctorId: doctorA.id, patientUserId: patientUser.id,
      lastMessageAt: at(0, 13, 51),
      messages: {
        create: [
          {
            senderType: 'PATIENT',
            body: 'مساء الخير يا دكتور، الضغط النهاردة ١٤٥ على ٩٠. أكمل على نفس الجرعة؟',
            readAt: at(0, 13, 55), createdAt: at(0, 13, 51),
          },
          {
            senderType: 'DOCTOR',
            body: 'كمّل على نفس الجرعة يا أستاذ أحمد، وقيس الضغط مرتين في اليوم وسجّله. لو فضل فوق ١٤٠ تعال العيادة بكرة.',
            readAt: at(0, 14, 40), createdAt: at(0, 14, 34),
          },
        ],
      },
    },
  });

  await prisma.invoiceCounter.create({ data: { clinicId: clinic.id, lastNumber: 5 } });
  await prisma.receiptCounter.create({ data: { clinicId: clinic.id, lastNumber: receipts.length } });

  // ── Six cash collections today, so the drawer has something to count ──────
  for (let i = 0; i < 6; i += 1) {
    const patientId = patients[i % patients.length].id;
    const fee = EGP(150);
    const inv = await prisma.invoice.create({
      data: {
        clinicId: clinic.id, patientId, doctorId: doctorA.id, number: `INV-2026-02${String(i + 10).slice(-2)}`,
        subtotalMinor: fee, totalMinor: fee, paidMinor: fee, status: 'PAID',
        issuedAt: at(0, 10 + i), dueAt: at(7, 12),
      },
    });
    await prisma.invoiceLine.create({ data: { invoiceId: inv.id, description: 'كشف واستشارة', qty: 1, unitMinor: fee, lineTotalMinor: fee, position: 0 } });
    await prisma.payment.create({
      data: {
        clinicId: clinic.id, invoiceId: inv.id, patientId, doctorId: doctorA.id,
        receiptNumber: `RCP-2026-02${String(i + 10).slice(-2)}`, method: 'CASH',
        amountMinor: fee, tenderedMinor: fee, changeMinor: 0, provider: 'manual-cash',
        receivedById: owner.id, receivedAt: at(0, 10 + i, 5),
      },
    });
  }

  // ── Pharmacy: three days of dispensing, and batches that need attention ───
  // One batch is already expired and two are about to, which is what makes the
  // pharmacy screen show a decision rather than a stock list.
  for (let d = 0; d < 3; d += 1) {
    for (let k = 0; k < 3; k += 1) {
      if (d === 2 && k === 2) continue; // eight, not nine
      const med = meds[(d * 3 + k) % meds.length];
      const qty = 1 + ((d + k) % 2);
      const disp = await prisma.dispense.create({
        data: {
          clinicId: clinic.id, patientId: patients[(d + k) % patients.length].id, doctorId: doctorA.id,
          totalMinor: med.priceMinor * qty, dispensedById: owner.id, createdAt: at(-d, 12 + k, 10),
        },
      });
      await prisma.dispenseLine.create({
        data: { dispenseId: disp.id, medicineId: med.id, name: med.name, qty, unitPriceMinor: med.priceMinor, totalMinor: med.priceMinor * qty },
      });
      await prisma.stockMovement.create({
        data: { clinicId: clinic.id, medicineId: med.id, delta: -qty, balanceAfter: Math.max(med.stock - qty, 0), reason: 'DISPENSE', dispenseId: disp.id, userId: owner.id },
      });
    }
  }

  // ── Messages: two conversations, one of them unread ──────────────────────
  const secondPatientUser = await prisma.patientUser.create({
    data: {
      email: 'mona.hassan@example.eg', passwordHash: patientHash, name: patients[3].name,
      phone: patients[3].phone, gender: patients[3].gender, birthDate: patients[3].birthDate,
      emailVerifiedAt: new Date(),
    },
  });
  await prisma.patient.update({ where: { id: patients[3].id }, data: { patientUserId: secondPatientUser.id } });
  await prisma.chatThread.create({
    data: {
      clinicId: clinic.id, doctorId: doctorA.id, patientUserId: secondPatientUser.id,
      lastMessageAt: at(0, 12, 20),
      messages: {
        create: [
          { senderType: 'PATIENT', body: 'دكتور، التحاليل طلعت والكرياتينين ١.٤ — أعمل إيه؟', createdAt: at(0, 12, 4) },
          { senderType: 'DOCTOR', body: 'ابعتلي صورة التحليل هنا، وقلل الملح لحد ما نتقابل بكرة.', createdAt: at(0, 12, 20) },
          { senderType: 'PATIENT', body: 'تمام يا دكتور، شكراً 🙏', createdAt: at(0, 12, 21) },
        ],
      },
    },
  });
  // two unread on the first thread
  const firstThread = await prisma.chatThread.findFirst({ where: { clinicId: clinic.id, patientUserId: patientUser.id } });
  if (firstThread) {
    await prisma.chatMessage.createMany({
      data: [
        { threadId: firstThread.id, senderType: 'PATIENT', body: 'الضغط النهاردة ١٣٥ على ٨٥ — أحسن؟', createdAt: at(0, 14, 50) },
        { threadId: firstThread.id, senderType: 'PATIENT', body: 'وممكن أجدد الروشتة بكرة؟', createdAt: at(0, 14, 52) },
      ],
    });
    await prisma.chatThread.update({ where: { id: firstThread.id }, data: { lastMessageAt: at(0, 14, 52) } });
  }

  // ── Two reviews, one of them not perfect ─────────────────────────────────
  await prisma.review.create({
    data: {
      clinicId: clinic.id, doctorId: doctorA.id, patientUserId: patientUser.id, stars: 5,
      comment: 'دكتورة بتسمع وتشرح بالراحة، والعيادة منظمة والانتظار قصير.', createdAt: at(-3, 18),
    },
  });
  await prisma.review.create({
    data: {
      clinicId: clinic.id, doctorId: doctorB.id, patientUserId: secondPatientUser.id, stars: 4,
      comment: 'دكتور شاطر، بس الانتظار كان أطول من الموعد بشوية.', createdAt: at(-6, 19),
    },
  });

  // ── Insurance: a company owes part of the bill ───────────────────────────
  // The product can split an invoice between the patient and a payer, track what
  // the company has settled and report what it still owes. None of that shows on
  // a screen unless the seed has a payer in it.
  const payer = await prisma.payer.create({
    data: {
      clinicId: clinic.id, name: 'شركة الدلتا للتأمين الطبي', kind: 'COMPANY',
      contactPhone: '0100 555 7788', contractRef: 'DLT-2026-114', coverageBp: 8000,
    },
  });
  const payerInvoices = [];
  const payerSpecs = [
    [patients[4].id, doctorB.id, 'INV-2026-0006', 400, true],
    [patients[5].id, doctorA.id, 'INV-2026-0007', 300, true],
    [patients[6].id, doctorB.id, 'INV-2026-0008', 500, false],
    [patients[8].id, doctorA.id, 'INV-2026-0009', 200, false],
  ];
  for (const [patientId, doctorId, number, total, patientPaid] of payerSpecs) {
    const totalMinor = EGP(total);
    const payerShare = Math.round(totalMinor * 0.8);
    const patientShare = totalMinor - payerShare;
    const inv = await prisma.invoice.create({
      data: {
        clinicId: clinic.id, patientId, doctorId, number, payerId: payer.id,
        subtotalMinor: totalMinor, totalMinor,
        payerShareMinor: payerShare, patientShareMinor: patientShare,
        paidMinor: patientPaid ? patientShare : 0,
        payerPaidMinor: 0,
        status: patientPaid ? 'PARTIAL' : 'UNPAID',
        issuedAt: at(-2, 10), dueAt: at(5, 12),
      },
    });
    await prisma.invoiceLine.create({
      data: { invoiceId: inv.id, description: 'كشف واستشارة — تحمل شركة', qty: 1, unitMinor: totalMinor, lineTotalMinor: totalMinor, position: 0 },
    });
    payerInvoices.push(inv);
  }
  // the company settles its share of the first two in one transfer
  const settled = payerInvoices.slice(0, 2);
  const settledMinor = settled.reduce((sum, inv) => sum + inv.payerShareMinor, 0);
  await prisma.payerPayment.create({
    data: {
      clinicId: clinic.id, payerId: payer.id, amountMinor: settledMinor, method: 'TRANSFER',
      reference: 'TRF-88214', note: 'تسوية فواتير نوفمبر', receivedAt: at(-1, 13), createdById: owner.id,
    },
  });
  for (const inv of settled) {
    const covered = inv.paidMinor + inv.payerShareMinor;
    await prisma.invoice.update({
      where: { id: inv.id },
      data: { payerPaidMinor: inv.payerShareMinor, status: covered >= inv.totalMinor ? 'PAID' : 'PARTIAL' },
    });
  }

  // One invoice on a patient who has a portal login, with the split the product's balance is
  // about: a round total, a round insurer share, and the patient owing the rest. It exists so the
  // demo can show the number the fixed formula produces — 500 total, 300 paid by the company, and
  // 200 owed by the patient — instead of a screen where the old and new answers happen to agree.
  // Its own payer, so the allocation is one invoice against one transfer and nothing else moves.
  {
    const insurer = await prisma.payer.create({
      data: {
        clinicId: clinic.id, name: 'شركة النيل للتأمين الطبي', kind: 'COMPANY',
        contactPhone: '0100 999 1122', contractRef: 'NIL-2026-07', coverageBp: 6000,
      },
    });
    const totalMinor = EGP(500);
    const payerShareMinor = EGP(300);
    const covered = await prisma.invoice.create({
      data: {
        clinicId: clinic.id, patientId: patients[0].id, doctorId: doctorA.id, number: 'INV-2026-0011',
        payerId: insurer.id, subtotalMinor: totalMinor, totalMinor,
        payerShareMinor, patientShareMinor: totalMinor - payerShareMinor,
        paidMinor: 0, payerPaidMinor: 0, status: 'UNPAID',
        issuedAt: at(-1, 9), dueAt: at(9, 12),
      },
    });
    await prisma.invoiceLine.create({
      data: { invoiceId: covered.id, description: 'كشف واستشارة — تحمل شركة', qty: 1, unitMinor: totalMinor, lineTotalMinor: totalMinor, position: 0 },
    });
    await prisma.payerPayment.create({
      data: {
        clinicId: clinic.id, payerId: insurer.id, amountMinor: payerShareMinor, method: 'TRANSFER',
        reference: 'TRF-90031', note: 'تسوية فاتورة ديسمبر', receivedAt: at(-1, 11), createdById: owner.id,
      },
    });
    // the allocation the product itself would make: one invoice, one transfer, capped by the share
    await prisma.invoice.update({
      where: { id: covered.id },
      data: { payerPaidMinor: payerShareMinor, status: 'PARTIAL' },
    });
  }

  // A visit that was billed and then called off: the state the desk has to resolve.
  // It sits on the payer so the statement's «محتاج قرار» block has something in it, and it
  // is seeded rather than made by hand because a state nobody can open on the demo cannot
  // be reviewed. Nothing here is money that moved: the invoice keeps its balance and the
  // decision (void or credit note) is the desk's.
  {
    const cancelledVisit = await add({
      patientId: patients[7].id, doctorId: doctorA.id, serviceId: services[0].id,
      date: at(-5, 12), endsAt: at(-5, 12, 20), status: 'CANCELLED', reason: 'كشف عام',
    });
    const totalMinor = EGP(300);
    const payerShare = Math.round(totalMinor * 0.8);
    const cancelledInvoice = await prisma.invoice.create({
      data: {
        clinicId: clinic.id, patientId: patients[7].id, doctorId: doctorA.id, payerId: payer.id,
        appointmentId: cancelledVisit.id, number: 'INV-2026-0010',
        subtotalMinor: totalMinor, totalMinor,
        payerShareMinor: payerShare, patientShareMinor: totalMinor - payerShare,
        // the patient paid their share at the desk before the visit was called off, which is
        // what makes the credit note reachable: a note reverses money that actually arrived,
        // and an invoice with nothing received has nothing to reverse
        payerPaidMinor: 0, paidMinor: totalMinor - payerShare, status: 'PARTIAL',
        issuedAt: at(-5, 12, 10), dueAt: at(2, 12),
        visitCancelledAt: at(-4, 9),
      },
    });
    await prisma.invoiceLine.create({
      data: { invoiceId: cancelledInvoice.id, description: 'كشف واستشارة — تحمل شركة', qty: 1, unitMinor: totalMinor, lineTotalMinor: totalMinor, position: 0 },
    });
    await prisma.payment.create({
      data: {
        clinicId: clinic.id, invoiceId: cancelledInvoice.id, patientId: patients[7].id, doctorId: doctorA.id,
        receiptNumber: 'RCP-2026-0399', method: 'CASH',
        amountMinor: totalMinor - payerShare, tenderedMinor: totalMinor - payerShare, changeMinor: 0,
        provider: 'manual-cash', receivedById: owner.id, receivedAt: at(-5, 12, 25),
      },
    });
  }

  // ── The cash drawer: one point, a closed day with a difference, today open ──
  // A person's own drawer, because that is what the screen shows: the board reads
  // the signed-in user's point, not the desk's shared till.
  const till = await prisma.cashPoint.create({
    data: { clinicId: clinic.id, key: `user:${owner.id}`, kind: 'USER', userId: owner.id, name: 'درج د. هدى' },
  });
  await prisma.cashPoint.create({
    data: { clinicId: clinic.id, key: 'till', kind: 'TILL', name: 'درج الكاشير' },
  });
  const yesterday = await prisma.cashDay.create({
    data: {
      clinicId: clinic.id, pointId: till.id, businessDay: dayOnly(-1),
      openingFloatMinor: EGP(1000), countedMinor: EGP(2380), differenceMinor: EGP(-20),
      status: 'closed', openedById: owner.id, closedById: owner.id,
      openedAt: at(-1, 9), closedAt: at(-1, 22),
      note: 'عجز ٢٠ جنيه — راجعنا فكة التوصيل',
    },
  });
  await prisma.cashHandover.create({
    data: {
      clinicId: clinic.id, dayId: yesterday.id, giverId: owner.id, receiverId: desk.id,
      receivedMinor: EGP(2380), givenMinor: EGP(2400), differenceMinor: EGP(-20),
      note: 'الاستلام من د. هدى في نهاية اليوم',
    },
  });
  await prisma.cashDay.create({
    data: {
      clinicId: clinic.id, pointId: till.id, businessDay: dayOnly(0),
      openingFloatMinor: EGP(1000), status: 'open', openedById: owner.id, openedAt: at(0, 9),
    },
  });

  // ── Doctor share: a rule, twenty completed visits, and two payouts ─────────
  await prisma.doctorShareRule.createMany({
    data: [
      { clinicId: clinic.id, doctorId: doctorA.id, category: 'CONSULTATION', shareBp: 3000, visitFeeMinor: EGP(20) },
      { clinicId: clinic.id, doctorId: doctorB.id, category: 'CONSULTATION', shareBp: 3000, visitFeeMinor: EGP(20) },
    ],
  });
  let visitCount = 0;
  let collectedMinor = 0;
  for (let d = 1; d <= 10; d += 1) {
    for (const [slot, hh] of [[0, 9], [1, 15]]) {
      const patientId = patients[visitCount % patients.length].id;
      const appt = await prisma.appointment.create({
        data: {
          clinicId: clinic.id, patientId, doctorId: doctorA.id, serviceId: services[0].id,
          date: at(-d, hh), endsAt: at(-d, hh, 20), status: 'COMPLETED',
          reason: 'كشف عام', checkedInAt: at(-d, hh - 1),
        },
      });
      const number = `INV-2026-01${String(visitCount + 10).slice(-2)}`;
      const fee = EGP(150);
      const inv = await prisma.invoice.create({
        data: {
          clinicId: clinic.id, patientId, doctorId: doctorA.id, appointmentId: appt.id, number,
          subtotalMinor: fee, totalMinor: fee, paidMinor: fee, status: 'PAID',
          issuedAt: at(-d, hh + 1), dueAt: at(-d + 7, 12),
        },
      });
      await prisma.invoiceLine.create({ data: { invoiceId: inv.id, description: 'كشف واستشارة', qty: 1, unitMinor: fee, lineTotalMinor: fee, position: 0 } });
      await prisma.payment.create({
        data: {
          clinicId: clinic.id, invoiceId: inv.id, patientId, doctorId: doctorA.id,
          receiptNumber: `RCP-2026-1${String(visitCount + 10).slice(-2)}`, method: slot === 0 ? 'CASH' : 'CARD',
          amountMinor: fee, tenderedMinor: slot === 0 ? fee : null, changeMinor: slot === 0 ? 0 : null,
          provider: slot === 0 ? 'manual-cash' : 'manual-card', receivedById: owner.id, receivedAt: at(-d, hh + 2),
        },
      });
      collectedMinor += fee;
      visitCount += 1;
    }
  }
  const shareMinor = Math.round(collectedMinor * 0.3);
  const visitFeeTotal = visitCount * EGP(20);
  const payoutTotal = shareMinor + visitFeeTotal;
  // one period already paid, one still owed — the statement screen is where a
  // clinic checks what it owes, so both states have to be visible
  await prisma.doctorPayout.create({
    data: {
      clinicId: clinic.id, doctorId: doctorA.id, periodStart: at(-14, 0), periodEnd: at(-8, 23, 59),
      baseMinor: Math.round(collectedMinor / 2), shareBp: 3000, visitFeeMinor: EGP(20), visits: Math.floor(visitCount / 2),
      shareMinor: Math.round(shareMinor / 2), adjustmentsMinor: 0,
      totalMinor: Math.round(shareMinor / 2) + Math.floor(visitCount / 2) * EGP(20),
      status: 'paid', paidAt: at(-7, 18), createdById: owner.id, note: 'مستخلص الأسبوع الماضي',
    },
  });
  await prisma.doctorPayout.create({
    data: {
      clinicId: clinic.id, doctorId: doctorA.id, periodStart: at(-7, 0), periodEnd: at(0, 23, 59),
      baseMinor: collectedMinor, shareBp: 3000, visitFeeMinor: EGP(20), visits: visitCount,
      shareMinor, adjustmentsMinor: 0, totalMinor: payoutTotal,
      status: 'unpaid', createdById: owner.id, note: 'مستخلص الأسبوع الحالي',
    },
  });

  // The seed used to write `paidMinor` on an invoice and never write the payment behind it, which
  // left the demo claiming money that had no row: the money audit found two invoices at 80.00 and
  // 60.00 against zero payments, and the balance understated the debt. A seed may invent a clinic;
  // it may not invent a receipt. So every invoice the seed marks as paid gets its payment row
  // here, once, with a receipt number and the method it claims.
  {
    const paidInvoices = await prisma.invoice.findMany({
      where: { clinicId: clinic.id, paidMinor: { gt: 0 } },
      select: { id: true, number: true, patientId: true, paidMinor: true, issuedAt: true,
        payments: { where: { voidedAt: null }, select: { amountMinor: true } } },
      orderBy: { number: 'asc' },
    });
    let seq = 500;
    for (const inv of paidInvoices) {
      const rows = inv.payments.reduce((s, p) => s + p.amountMinor, 0);
      if (rows >= inv.paidMinor) continue;
      await prisma.payment.create({
        data: {
          clinicId: clinic.id, invoiceId: inv.id, patientId: inv.patientId,
          amountMinor: inv.paidMinor - rows,
          method: 'CASH',
          receiptNumber: `RCP-2026-${String(seq).padStart(4, '0')}`,
          receivedAt: inv.issuedAt,
          receivedById: owner.id,
          note: 'دفعة مسجلة مع الفاتورة عند إنشاء بيانات العرض',
        },
      });
      seq += 1;
    }
    // And the payer side, allocated the way the product allocates it (src/lib/payers.ts): oldest
    // invoice first, capped by each invoice's share and by the money the company actually
    // transferred. Written out here rather than imported because this file runs as plain node and
    // cannot import TypeScript; if the rule in payers.ts changes, this must change with it, and
    // scripts/audit-money.mjs is what catches the day the two disagree.
    const payerIds = [...new Set((await prisma.invoice.findMany({
      where: { clinicId: clinic.id, payerId: { not: null } }, select: { payerId: true },
    })).map(i => i.payerId))];
    for (const payerId of payerIds) {
      const invoices = await prisma.invoice.findMany({
        where: { clinicId: clinic.id, payerId, deletedAt: null },
        orderBy: [{ issuedAt: 'asc' }, { number: 'asc' }],
        select: { id: true, totalMinor: true, paidMinor: true, payerShareMinor: true },
      });
      const transfers = await prisma.payerPayment.findMany({ where: { clinicId: clinic.id, payerId }, select: { amountMinor: true } });
      let left = transfers.reduce((sum, t) => sum + t.amountMinor, 0);
      for (const inv of invoices) {
        const settled = Math.max(0, Math.min(inv.payerShareMinor, left));
        left -= settled;
        const covered = inv.paidMinor + settled;
        const status = covered <= 0 ? 'UNPAID' : covered >= inv.totalMinor ? 'PAID' : 'PARTIAL';
        await prisma.invoice.update({ where: { id: inv.id }, data: { payerPaidMinor: settled, status } });
      }
    }
  }

  const counts = {
    clinic: clinic.name,
    patients: await prisma.patient.count(),
    appointmentsToday: await prisma.appointment.count({ where: { clinicId: clinic.id, date: { gte: day(0), lt: day(1) } } }),
    queue: await prisma.appointment.count({ where: { clinicId: clinic.id, checkedInAt: { not: null }, status: 'SCHEDULED' } }),
    medicines: await prisma.medicine.count(),
    invoices: await prisma.invoice.count(),
    reviewToken: reviewAppt.reviewToken ? 'set' : 'missing',
    dispenses: await prisma.dispense.count({ where: { clinicId: clinic.id } }),
    messages: await prisma.chatMessage.count(),
    reviews: await prisma.review.count({ where: { clinicId: clinic.id } }),
    payerInvoices: await prisma.invoice.count({ where: { clinicId: clinic.id, payerId: { not: null } } }),
    payouts: await prisma.doctorPayout.count({ where: { clinicId: clinic.id } }),
    cashDays: await prisma.cashDay.count({ where: { clinicId: clinic.id } }),
    owner: owner.email,
  };
  console.log(JSON.stringify(counts, null, 1));
}

main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
