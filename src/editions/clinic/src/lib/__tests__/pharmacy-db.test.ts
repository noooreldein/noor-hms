/**
 * The shelf rules that only a real database can prove: a dispense either takes
 * every line or none, stock cannot go below zero even under two tills at once,
 * and the movement list always adds up to the count on the shelf.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StockError, applyStock, dispense, voidDispense } from '../pharmacy';

function databaseUrl(): string | null {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const line = readFileSync(resolve(process.cwd(), '.env'), 'utf8')
      .split('\n')
      .find(l => l.trim().startsWith('DATABASE_URL='));
    return line ? line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '') : null;
  } catch {
    return null;
  }
}

const url = databaseUrl();
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : null;
let ready = false;

let clinicId = '';
let otherClinicId = '';
let patientId = '';
let otherPatientId = '';
let doctorId = '';
let prescriptionId = '';
let paracetamolId = '';
let syrupId = '';

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

async function stockOf(id: string): Promise<number> {
  const m = await prisma!.medicine.findUniqueOrThrow({ where: { id }, select: { stock: true } });
  return m.stock;
}

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    await prisma.stockMovement.count();
  } catch {
    return;
  }
  ready = true;

  const clinic = await prisma.clinic.create({ data: { name: 'عيادة الصيدلية', specialty: 'باطنة' } });
  clinicId = clinic.id;
  otherClinicId = (await prisma.clinic.create({ data: { name: 'عيادة أخرى' } })).id;

  patientId = (await prisma.patient.create({
    data: { clinicId, name: 'مريض الصيدلية', phone: '01000000001' },
  })).id;
  otherPatientId = (await prisma.patient.create({
    data: { clinicId: otherClinicId, name: 'مريض عيادة أخرى', phone: '01000000002' },
  })).id;
  doctorId = (await prisma.doctor.create({
    data: { clinicId, name: 'د. صيدلي', specialty: 'باطنة', feeMinor: 20000 },
  })).id;
  prescriptionId = (await prisma.prescription.create({
    data: {
      clinicId, patientId, doctorId, diagnosis: 'برد',
      medications: [{ name: 'باراسيتامول', dose: '1×3', duration: '5 أيام' }],
    },
  })).id;

  paracetamolId = (await prisma.medicine.create({
    data: { clinicId, name: 'باراسيتامول', category: 'مسكن', priceMinor: 1500, stock: 0, minStock: 5 },
  })).id;
  syrupId = (await prisma.medicine.create({
    data: { clinicId, name: 'شراب كحة', category: 'شراب', priceMinor: 3250, stock: 0, minStock: 2 },
  })).id;

  await prisma.$transaction(tx => applyStock(tx, {
    clinicId, medicineId: paracetamolId, delta: 10, reason: 'PURCHASE', note: 'فاتورة مورد 1',
  }));
  await prisma.$transaction(tx => applyStock(tx, {
    clinicId, medicineId: syrupId, delta: 4, reason: 'PURCHASE', note: 'فاتورة مورد 1',
  }));
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describe('dispensing', () => {
  itDb('takes the stock and prices the dispense from the shelf', async () => {
    const result = await dispense({
      clinicId, patientId, doctorId, prescriptionId,
      lines: [{ medicineId: paracetamolId, qty: 3 }, { medicineId: syrupId, qty: 1 }],
    });
    expect(result.totalMinor).toBe(3 * 1500 + 3250);
    expect(await stockOf(paracetamolId)).toBe(7);
    expect(await stockOf(syrupId)).toBe(3);

    const d = await prisma!.dispense.findUniqueOrThrow({ where: { id: result.id }, include: { lines: true, movements: true } });
    expect(d.prescriptionId).toBe(prescriptionId);
    expect(d.lines).toHaveLength(2);
    expect(d.movements).toHaveLength(2);
    expect(d.movements.every(m => m.reason === 'DISPENSE' && m.delta < 0)).toBe(true);
  });

  itDb('refuses a line that the shelf cannot cover and changes nothing', async () => {
    const before = await stockOf(syrupId);
    const dispensesBefore = await prisma!.dispense.count({ where: { clinicId } });
    await expect(dispense({
      clinicId, patientId,
      lines: [{ medicineId: paracetamolId, qty: 1 }, { medicineId: syrupId, qty: before + 1 }],
    })).rejects.toBeInstanceOf(StockError);

    expect(await stockOf(syrupId)).toBe(before);
    expect(await stockOf(paracetamolId)).toBe(7);
    expect(await prisma!.dispense.count({ where: { clinicId } })).toBe(dispensesBefore);
  });

  itDb('merges two lines for the same medicine into one movement', async () => {
    const result = await dispense({
      clinicId, patientId,
      lines: [{ medicineId: paracetamolId, qty: 1 }, { medicineId: paracetamolId, qty: 2 }],
    });
    const d = await prisma!.dispense.findUniqueOrThrow({ where: { id: result.id }, include: { lines: true, movements: true } });
    expect(d.lines).toHaveLength(1);
    expect(d.lines[0].qty).toBe(3);
    expect(d.movements).toHaveLength(1);
    expect(await stockOf(paracetamolId)).toBe(4);
  });

  itDb('refuses a patient from another clinic', async () => {
    await expect(dispense({
      clinicId, patientId: otherPatientId, lines: [{ medicineId: paracetamolId, qty: 1 }],
    })).rejects.toBeInstanceOf(StockError);
    expect(await stockOf(paracetamolId)).toBe(4);
  });

  itDb('lets only one of two racing tills take the last box', async () => {
    const fresh = await prisma!.medicine.create({
      data: { clinicId, name: 'دواء أخير', category: 'عام', priceMinor: 100, stock: 0 },
    });
    await prisma!.$transaction(tx => applyStock(tx, {
      clinicId, medicineId: fresh.id, delta: 1, reason: 'PURCHASE',
    }));

    const attempts = await Promise.allSettled([
      dispense({ clinicId, patientId, lines: [{ medicineId: fresh.id, qty: 1 }] }),
      dispense({ clinicId, patientId, lines: [{ medicineId: fresh.id, qty: 1 }] }),
    ]);
    expect(attempts.filter(a => a.status === 'fulfilled')).toHaveLength(1);
    expect(await stockOf(fresh.id)).toBe(0);
  });

  itDb('voiding puts the boxes back and refuses a second void', async () => {
    const created = await dispense({ clinicId, patientId, lines: [{ medicineId: paracetamolId, qty: 2 }] });
    expect(await stockOf(paracetamolId)).toBe(2);

    await voidDispense({ clinicId, dispenseId: created.id, reason: 'المريض رجع الدواء' });
    expect(await stockOf(paracetamolId)).toBe(4);

    const returns = await prisma!.stockMovement.findMany({
      where: { dispenseId: created.id, reason: 'RETURN' },
    });
    expect(returns).toHaveLength(1);
    expect(returns[0].delta).toBe(2);

    await expect(voidDispense({ clinicId, dispenseId: created.id })).rejects.toMatchObject({ code: 'ALREADY_VOID' });
  });

  itDb('keeps the movement history equal to the count on the shelf', async () => {
    for (const id of [paracetamolId, syrupId]) {
      const movements = await prisma!.stockMovement.findMany({
        where: { medicineId: id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      let running = 0;
      for (const m of movements) {
        running += m.delta;
        expect(m.balanceAfter).toBe(running);
      }
      expect(running).toBe(await stockOf(id));
    }
  });

  itDb('refuses to dispense a batch past its expiry date', async () => {
    const expired = await prisma!.medicine.create({
      data: {
        clinicId, name: 'دواء منتهي', category: 'عام', priceMinor: 500, stock: 0,
        expiryDate: new Date(Date.now() - 86_400_000),
      },
    });
    await prisma!.$transaction(tx => applyStock(tx, {
      clinicId, medicineId: expired.id, delta: 3, reason: 'PURCHASE',
    }));

    await expect(dispense({
      clinicId, patientId, lines: [{ medicineId: expired.id, qty: 1 }],
    })).rejects.toMatchObject({ code: 'EXPIRED' });
    expect(await stockOf(expired.id)).toBe(3);

    // the only way it leaves the shelf is a write-off
    await prisma!.$transaction(tx => applyStock(tx, {
      clinicId, medicineId: expired.id, delta: -3, reason: 'EXPIRED', note: 'شطب صلاحية',
    }));
    expect(await stockOf(expired.id)).toBe(0);
  });

  itDb('refuses a dispense for a medicine from another clinic', async () => {
    const foreign = await prisma!.medicine.create({
      data: { clinicId: otherClinicId, name: 'دواء تاني', category: 'عام', priceMinor: 100, stock: 5 },
    });
    await expect(dispense({
      clinicId, patientId, lines: [{ medicineId: foreign.id, qty: 1 }],
    })).rejects.toBeInstanceOf(StockError);
  });
});

describe('what the database itself refuses', () => {
  itDb('a negative shelf count', async () => {
    await expect(prisma!.medicine.update({ where: { id: paracetamolId }, data: { stock: -1 } })).rejects.toThrow();
  });

  itDb('a movement that changes nothing', async () => {
    await expect(prisma!.stockMovement.create({
      data: { clinicId, medicineId: paracetamolId, delta: 0, balanceAfter: 4, reason: 'ADJUSTMENT' },
    })).rejects.toThrow();
  });

  itDb('a dispense line whose total is not qty x price', async () => {
    const d = await prisma!.dispense.create({ data: { clinicId, patientId } });
    await expect(prisma!.dispenseLine.create({
      data: { dispenseId: d.id, medicineId: paracetamolId, name: 'x', qty: 2, unitPriceMinor: 100, totalMinor: 150 },
    })).rejects.toThrow();
  });
});
