/**
 * What this edition has, as data a client component can read.
 *
 * Kept apart from edition-extras.ts on purpose: that file imports the database
 * client, and the sidebar and dashboard are browser code. This file has no
 * imports at all, so both sides can ask the same question.
 *
 * Materialised by `node scripts/edition.mjs prepare clinic`.
 */
export const CAPABILITIES = {
  /** The pharmacy shelf: medicines, stock movements, dispensing. */
  pharmacy: true,
};
