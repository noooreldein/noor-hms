/**
 * Which edition this build is.
 *
 * One codebase, two products: the clinic edition (Madar HMS as it ships today)
 * and the laboratory edition, which has no pharmacy, no prescriptions and no
 * clinical file. The edition is chosen when the build is made, not when a
 * request arrives: `NEXT_PUBLIC_EDITION=lab npm run build`. That is deliberate —
 * a runtime flag would still ship the pharmacy code and the pharmacy tables to a
 * lab, and "the lab build has no pharmacy route" would be a claim rather than a
 * fact.
 *
 * `scripts/edition.mjs prepare` materialises the edition's own files and its
 * schema; this module is what the shared screens read to know what they have.
 */
export type Edition = 'clinic' | 'lab';

const requested = (process.env.NEXT_PUBLIC_EDITION ?? '').toLowerCase();

export const EDITION: Edition = requested === 'lab' ? 'lab' : 'clinic';
export const IS_LAB = EDITION === 'lab';
export const IS_CLINIC = EDITION === 'clinic';

/**
 * The product's name, in one place. The clinic edition keeps the name it has;
 * the lab edition is sold as a lab product and its name is not invented here —
 * set NEXT_PUBLIC_PRODUCT_NAME when it is chosen. Until then it says what it is
 * rather than pretending to be a brand.
 */
export const PRODUCT_NAME =
  process.env.NEXT_PUBLIC_PRODUCT_NAME || (IS_LAB ? 'نظام إدارة المعمل' : 'Madar HMS');
