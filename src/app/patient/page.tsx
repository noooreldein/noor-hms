import { redirect } from 'next/navigation';
import { IS_LAB } from '@/lib/edition';
import Home from './Home';

/**
 * A laboratory's patient home is their orders. The clinic home asks for
 * appointments, prescriptions and a live queue, none of which a lab has, so in
 * the lab edition the front door of the patient portal is /patient/lab.
 */
export default function Page() {
  if (IS_LAB) redirect('/patient/lab');
  return <Home />;
}
