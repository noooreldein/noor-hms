/**
 * The words on the transfer screens and on its paper.
 *
 * One constant per state, because the same state spelled two ways in two places is a reader
 * wondering whether «اتستلمت» and «اتسلمت» are two different things. This module is pure so both
 * the screen and the printable page can import it.
 */

/** Received at the central lab. */
export const RECEIVED_AR = 'تم الاستلام';
/** Still in the box: nobody has answered for this barcode yet. */
export const PACKED_AR = 'في الصندوق';
/** Not in the box when it arrived. */
export const MISSING_AR = 'مفقودة';
/** Arrived and refused, with the reason. */
export const REJECTED_AR = 'مرفوضة';

export const ITEM_LABEL: Record<string, string> = {
  PACKED: PACKED_AR,
  RECEIVED: RECEIVED_AR,
  MISSING: MISSING_AR,
  REJECTED: REJECTED_AR,
};
