/**
 * What the clinic edition has, and the queries only it can make.
 *
 * The shared screens (dashboard, reports, sidebar, licence map) ask this module
 * instead of touching a pharmacy table themselves. That is what lets the lab
 * edition build without the pharmacy models at all: its own version of this file
 * answers "no shelf" and returns nothing, and the Prisma client it compiles
 * against has no Medicine model to call.
 *
 * Materialised by `node scripts/edition.mjs prepare clinic`.
 */
import { prisma } from './db';

export interface ShelfLine {
  id: string;
  name: string;
  stock: number;
  minStock: number;
  priceMinor: number;
}

/** The shelf, for the low-stock card and the inventory value in reports. */
export async function shelfSnapshot(clinicId: string): Promise<ShelfLine[]> {
  return prisma.medicine.findMany({
    where: { clinicId },
    select: { id: true, name: true, stock: true, minStock: true, priceMinor: true },
  });
}

export interface ShelfItemLine {
  id: string;
  name: string;
  stock: number;
  minStock: number;
  expiryDate: Date | null;
}

/** The shelf as prescriptions see it: which box a line refers to, and its expiry. */
export async function shelfItems(clinicId: string): Promise<ShelfItemLine[]> {
  return prisma.medicine.findMany({
    where: { clinicId },
    select: { id: true, name: true, stock: true, minStock: true, expiryDate: true },
  });
}

/**
 * The clinical relations a patient record carries in this edition.
 *
 * Spread into a Prisma `include`: a visit note, a vital sign and a prescription
 * belong to a consultation, so a laboratory's patient record has none of them
 * and its client has no model to ask for.
 */
export const CLINICAL_RELATIONS = {
  prescriptions: {
    where: { deletedAt: null },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    include: { doctor: { select: { name: true } } },
  },
  visitNotes: {
    where: { deletedAt: null },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    include: { doctor: { select: { name: true, specialty: true } } },
    take: 100,
  },
  vitals: { where: { deletedAt: null }, orderBy: [{ measuredAt: 'desc' }, { id: 'desc' }], take: 200 },
};
