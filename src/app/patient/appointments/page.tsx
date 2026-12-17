import { notFound } from 'next/navigation';
import { IS_LAB } from '@/lib/edition';
import View from './View';

/**
 * A clinic-only screen. The lab edition ships without a doctor directory, an
 * appointment list, a prescription list and a clinical file, so in that build
 * this page answers 404 — as a page, with a 404 status, not a link that is
 * merely hidden. The guard is a server component so the refusal happens before
 * any of the screen renders.
 */
// Prerendering this route would turn the refusal into a page that is served
// with 200 and a 404 body; asked for per request, notFound() carries the status.
export const dynamic = 'force-dynamic';

export default function Page() {
  if (IS_LAB) notFound();
  return <View />;
}
