/**
 * What the lab edition has — and what it deliberately does not.
 *
 * A laboratory has no pharmacy shelf, so this edition answers "no" and returns
 * nothing. The shared screens compile against this file, which means the lab
 * build contains no call to a Medicine table: the table does not exist in its
 * schema and the model does not exist in its Prisma client.
 *
 * Materialised by `node scripts/edition.mjs prepare lab`.
 */
export interface ShelfLine {
  id: string;
  name: string;
  stock: number;
  minStock: number;
  priceMinor: number;
}

/** A lab has no shelf; the cards that ask are hidden by CAPABILITIES. */
export async function shelfSnapshot(_clinicId: string): Promise<ShelfLine[]> {
  return [];
}

export interface ShelfItemLine {
  id: string;
  name: string;
  stock: number;
  minStock: number;
  expiryDate: Date | null;
}

/** A lab has no shelf, so nothing a prescription line could point at. */
export async function shelfItems(_clinicId: string): Promise<ShelfItemLine[]> {
  return [];
}

/** A laboratory's patient record carries no clinical relations. */
export const CLINICAL_RELATIONS = {};
