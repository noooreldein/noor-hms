/**
 * What this edition has, as data a client component can read.
 *
 * A laboratory has no pharmacy shelf, so every screen that offers one asks here
 * first and gets "no". No imports, so the browser and the server can both read
 * it — the query that would need the database lives in edition-extras.ts.
 *
 * Materialised by `node scripts/edition.mjs prepare lab`.
 */
export const CAPABILITIES = {
  /** The pharmacy shelf: medicines, stock movements, dispensing. */
  pharmacy: false,
};
