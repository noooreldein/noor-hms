/**
 * Egyptian mobile numbers, in one place.
 *
 * This lives apart from `whatsapp.ts` on purpose: the settings screen has to
 * check a number before it lets the clinic press "link", and `whatsapp.ts`
 * pulls in the database client, which must never end up in a browser bundle.
 * The server keeps using the same rule through `isValidEgyptianPhone`.
 */
const EGYPTIAN_MOBILE = /^(\+?20)?01[0125]\d{8}$/;

/** 01012345678 / +201012345678 / 201012345678. Anything else is not one. */
export function isEgyptianMobile(phone: string | null | undefined): boolean {
  return EGYPTIAN_MOBILE.test(String(phone ?? '').replace(/[^\d+]/g, ''));
}
