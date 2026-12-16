/**
 * The critical list.
 *
 * A panic value is the one thing in a lab that cannot wait for anyone's
 * convenience. The alert is written in the same transaction as the result that
 * caused it, it blocks the release, and it holds the patient's notice back until
 * a named person says a human knows.
 *
 * It is aimed at three places on purpose:
 * - the ordering doctor, who is clinically responsible,
 * - the lab manager, who is accountable for the lab,
 * - the front desk, whose actual job at 11pm is to pick up the phone. In a real
 *   lab the ordering doctor often never opens the platform, and an alert nobody
 *   opens is not an alert. The desk can acknowledge with "doctor called at
 *   11:52", and that is a real acknowledgement, not a dismissal.
 */
import { prisma } from '../db';

export interface CriticalInput {
  clinicId: string;
  resultId: string;
  orderId: string;
  patientId: string;
  testId: string;
  flag: string;
  valueText: string | null;
  doctorId: string | null;
}

/** A Prisma transaction client, so the alert and the result commit together. */
type Tx = Pick<typeof prisma, 'labAlert'>;

/**
 * Record the alert. Called inside the transaction that writes the result: if the
 * alert cannot be written, the result does not exist either.
 */
export async function raiseAlert(tx: Tx, input: CriticalInput): Promise<{ id: string }> {
  const alert = await tx.labAlert.create({
    data: {
      clinicId: input.clinicId,
      resultId: input.resultId,
      orderId: input.orderId,
      patientId: input.patientId,
      testId: input.testId,
      flag: input.flag,
      valueText: input.valueText,
      doctorId: input.doctorId,
    },
    select: { id: true },
  });
  return alert;
}

export interface OpenAlert {
  id: string;
  resultId: string;
  patientId: string;
  patientName: string;
  testName: string;
  flag: string;
  valueText: string | null;
  doctorName: string | null;
  /** The number the desk dials first, and the one they read out to the patient. */
  doctorPhone: string | null;
  patientPhone: string | null;
  createdAt: Date;
  /** Whole minutes since the alert was raised: the number the desk reads out. */
  waitingMinutes: number;
  /** True once it has waited longer than the lab's threshold. */
  overdue: boolean;
}

/** How long a critical result may sit before the list says it is late. */
export const ALERT_OVERDUE_MINUTES = 30;

/**
 * Everything still waiting for a human, oldest first.
 *
 * Overdue is computed here, when the list is read, so it needs no scheduler and
 * cannot be stale: a result that has waited an hour is late because an hour has
 * passed, not because a job remembered to mark it.
 */
export async function openAlerts(clinicId: string, now: Date = new Date()): Promise<OpenAlert[]> {
  const rows = await prisma.labAlert.findMany({
    where: { clinicId, acknowledgedAt: null },
    orderBy: { createdAt: 'asc' },
    take: 200,
  });
  if (!rows.length) return [];

  const [patients, tests, doctors] = await Promise.all([
    prisma.patient.findMany({
      where: { id: { in: [...new Set(rows.map(r => r.patientId))] } },
      select: { id: true, name: true, phone: true },
    }),
    prisma.labTest.findMany({
      where: { id: { in: [...new Set(rows.map(r => r.testId))] } },
      select: { id: true, nameAr: true },
    }),
    prisma.doctor.findMany({
      where: { id: { in: [...new Set(rows.map(r => r.doctorId).filter(Boolean))] as string[] } },
      select: { id: true, name: true, phone: true },
    }),
  ]);
  const patientName = new Map(patients.map(p => [p.id, p.name]));
  const patientPhone = new Map(patients.map(p => [p.id, p.phone]));
  const doctorPhone = new Map(doctors.map(d => [d.id, d.phone]));
  const testName = new Map(tests.map(t => [t.id, t.nameAr]));
  const doctorName = new Map(doctors.map(d => [d.id, d.name]));

  return rows.map(row => {
    const waitingMinutes = Math.max(0, Math.round((now.getTime() - row.createdAt.getTime()) / 60_000));
    return {
      id: row.id,
      resultId: row.resultId,
      patientId: row.patientId,
      patientName: patientName.get(row.patientId) ?? '—',
      testName: testName.get(row.testId) ?? '—',
      flag: row.flag,
      valueText: row.valueText,
      doctorName: row.doctorId ? doctorName.get(row.doctorId) ?? null : null,
      doctorPhone: row.doctorId ? doctorPhone.get(row.doctorId) ?? null : null,
      patientPhone: patientPhone.get(row.patientId) ?? null,
      createdAt: row.createdAt,
      waitingMinutes,
      overdue: waitingMinutes >= ALERT_OVERDUE_MINUTES,
    };
  });
}

export type AcknowledgeResult =
  | { ok: true; acknowledgedAt: Date }
  | { ok: false; reason: 'NOT_FOUND' | 'ALREADY' | 'NO_NOTE_FOR_PHONE' };

/**
 * A person takes responsibility for a critical value.
 *
 * Acknowledging by phone needs a note — who was called — because "acknowledged"
 * with nothing behind it is how a critical result gets closed without anyone
 * being told anything.
 */
export async function acknowledgeAlert(
  clinicId: string,
  alertId: string,
  actorId: string,
  channel: 'PLATFORM' | 'PHONE',
  note: string | null,
  now: Date = new Date(),
): Promise<AcknowledgeResult> {
  const alert = await prisma.labAlert.findFirst({ where: { id: alertId, clinicId } });
  if (!alert) return { ok: false, reason: 'NOT_FOUND' };
  if (alert.acknowledgedAt) return { ok: false, reason: 'ALREADY' };
  if (channel === 'PHONE' && !note?.trim()) return { ok: false, reason: 'NO_NOTE_FOR_PHONE' };

  await prisma.labAlert.update({
    where: { id: alert.id },
    data: {
      acknowledgedById: actorId,
      acknowledgedAt: now,
      acknowledgedChannel: channel,
      acknowledgedNote: note?.trim() || null,
    },
  });
  return { ok: true, acknowledgedAt: now };
}

/** Is this result held back by an unacknowledged critical value? */
export async function blockedByAlert(resultId: string): Promise<boolean> {
  const open = await prisma.labAlert.count({ where: { resultId, acknowledgedAt: null } });
  return open > 0;
}
