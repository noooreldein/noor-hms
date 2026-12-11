/**
 * The printed prescription.
 *
 * Layout is right-to-left: the doctor's identity at the top right, the patient
 * beside it, the diagnosis, then one row per medicine with its dose and
 * duration, then instructions and a signature line.
 */
import { PDFDocument } from 'pdf-lib';
import {
  INK, MUTED, ageFrom, drawLine, drawParagraph, drawRow, formatDate, measureLine, rule,
  type Column,
} from './text';
import { embedDocumentFont } from './text';
import { ensureSpace, finishSheet, labelValue, startSheet, type SheetClinic } from './sheet';

export interface PrescriptionMedication {
  name: string;
  dose?: string | null;
  duration?: string | null;
}

export interface PrescriptionInput {
  clinic: SheetClinic & { timezone?: string | null };
  doctor: { name: string; specialty?: string | null };
  patient: {
    name: string;
    phone?: string | null;
    nationalId?: string | null;
    birthDate?: Date | string | null;
    gender?: string | null;
  };
  prescription: {
    diagnosis: string;
    medications: PrescriptionMedication[];
    notes?: string | null;
    createdAt: Date | string;
  };
}

export async function buildPrescriptionPdf(input: PrescriptionInput): Promise<Uint8Array> {
  const { clinic, doctor, patient, prescription } = input;
  const timezone = clinic.timezone || 'Africa/Cairo';
  const doc = await PDFDocument.create();
  const font = await embedDocumentFont(doc);
  doc.setTitle(`روشتة - ${patient.name}`);
  doc.setCreator('مدار HMS');

  const ctx = await startSheet(doc, font, clinic, 'روشتة طبية');
  const bodyWidth = ctx.rightX - ctx.leftX;

  // who the prescription is for, and when
  labelValue(ctx, 'المريض: ', patient.name, { valueSize: 13 });
  drawLine(ctx.page, font, `التاريخ: ${formatDate(prescription.createdAt, timezone)}`, {
    x: ctx.leftX, y: ctx.y, size: 11, align: 'left',
  });
  ctx.y -= 22;

  const age = ageFrom(patient.birthDate);
  if (age != null) labelValue(ctx, 'العمر: ', `${age} سنة`, { valueSize: 11 });
  if (patient.phone) {
    drawLine(ctx.page, font, `الهاتف: ${patient.phone}`, { x: ctx.leftX, y: ctx.y, size: 11, align: 'left' });
  }
  if (age != null || patient.phone) ctx.y -= 22;
  if (patient.nationalId) {
    labelValue(ctx, 'الرقم القومي: ', patient.nationalId, { labelSize: 10, valueSize: 11 });
    ctx.y -= 20;
  }

  ctx.y -= 4;
  drawLine(ctx.page, font, 'التشخيص', { x: ctx.rightX, y: ctx.y, size: 12, color: MUTED });
  ctx.y -= 18;
  ctx.y = drawParagraph(ctx.page, font, prescription.diagnosis || '—', {
    x: ctx.rightX, y: ctx.y, size: 12, maxWidth: bodyWidth,
  });
  ctx.y -= 6;

  // medicines
  ensureSpace(ctx, 120);
  drawLine(ctx.page, font, 'الأدوية', { x: ctx.rightX, y: ctx.y, size: 12, color: MUTED });
  ctx.y -= 20;

  const columns: Column[] = [
    { label: 'الدواء', width: bodyWidth - 250 },
    { label: 'الجرعة', width: 150 },
    { label: 'المدة', width: 100 },
  ];
  rule(ctx.page, ctx.y + 12, ctx.leftX, ctx.rightX, 0.6);
  drawRow(ctx.page, font, columns, columns.map(c => c.label), {
    rightX: ctx.rightX, y: ctx.y, size: 10, color: MUTED,
  });
  ctx.y -= 8;
  rule(ctx.page, ctx.y + 10, ctx.leftX, ctx.rightX, 0.6);
  ctx.y -= 10;

  const medicines = prescription.medications?.length ? prescription.medications : [];
  if (!medicines.length) {
    drawLine(ctx.page, font, 'لا يوجد دواء مسجل', { x: ctx.rightX, y: ctx.y, size: 11, color: MUTED });
    ctx.y -= 20;
  }
  medicines.forEach((med, index) => {
    ensureSpace(ctx, 40);
    drawRow(ctx.page, font, columns, [med.name || '—', med.dose || '—', med.duration || '—'], {
      rightX: ctx.rightX, y: ctx.y, size: 11,
    });
    ctx.y -= 12;
    rule(ctx.page, ctx.y + 8, ctx.leftX, ctx.rightX, 0.4);
    ctx.y -= 12;
    if (index === medicines.length - 1) ctx.y -= 2;
  });

  if (prescription.notes) {
    ensureSpace(ctx, 70);
    ctx.y -= 4;
    drawLine(ctx.page, font, 'تعليمات', { x: ctx.rightX, y: ctx.y, size: 12, color: MUTED });
    ctx.y -= 18;
    ctx.y = drawParagraph(ctx.page, font, prescription.notes, {
      x: ctx.rightX, y: ctx.y, size: 11, maxWidth: bodyWidth,
    });
  }

  // signature
  ensureSpace(ctx, 80);
  ctx.y = Math.min(ctx.y - 24, ctx.bottomY + 70);
  const signatureWidth = 170;
  rule(ctx.page, ctx.y + 14, ctx.rightX - signatureWidth, ctx.rightX, 0.8);
  drawLine(ctx.page, font, 'توقيع الطبيب', { x: ctx.rightX, y: ctx.y, size: 10, color: MUTED });
  const doctorLine = [doctor.name, doctor.specialty].filter(Boolean).join(' · ');
  drawLine(ctx.page, font, doctorLine, { x: ctx.rightX, y: ctx.y - 16, size: 11 });
  const doctorWidth = measureLine(font, doctorLine, 11);
  if (doctorWidth > signatureWidth) {
    // keep a long name inside the signature block instead of running past it
    drawLine(ctx.page, font, doctorLine, { x: ctx.rightX, y: ctx.y - 16, size: 10, color: INK });
  }

  finishSheet(ctx, `مدار HMS · ${clinic.name}`);
  return doc.save();
}
