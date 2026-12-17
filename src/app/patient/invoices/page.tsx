import { notFound } from 'next/navigation';
import { IS_LAB } from '@/lib/edition';
import View from './View';

/**
 * The patient invoice screen reads the clinic's Invoice table. The lab edition
 * bills through LabInvoice, and no patient-side read of those exists yet, so in
 * the lab edition this page answers 404 instead of showing a lab patient
 * «لا توجد بيانات بعد» while their bill sits at the desk. Recorded in
 * docs/LAB.md as a gap with its fix named: a lab-invoice read for the patient.
 */
export const dynamic = 'force-dynamic';

export default function Page() {
  if (IS_LAB) notFound();
  return <View />;
}
