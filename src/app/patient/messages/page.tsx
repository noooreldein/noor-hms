import { notFound } from 'next/navigation';
import { IS_LAB } from '@/lib/edition';
import View from './View';

/**
 * «رسائلي» is the clinic's patient-to-doctor chat: threads are titled by doctor,
 * the composer writes to a doctor's thread, and the empty state asks the patient
 * to book a doctor. A laboratory has no doctors, so in the lab edition this page
 * answers 404 rather than opening a room with nothing in it. A lab patient has
 * no way to write to the lab yet; that is a gap recorded in docs/LAB.md, not a
 * screen that pretends otherwise.
 */
export const dynamic = 'force-dynamic';

export default function Page() {
  if (IS_LAB) notFound();
  return <View />;
}
