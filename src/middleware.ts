import { NextRequest, NextResponse } from 'next/server';
import { verifySessionToken } from '@/lib/auth-edge';

/** Route protection for both sides: clinic users + patient users. */
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const clinicToken = req.cookies.get('noor_session')?.value;
  const clinicSession = clinicToken ? await verifySessionToken(clinicToken) : null;

  const patientToken = req.cookies.get('noor_patient_session')?.value;
  const patientSession = patientToken ? await verifySessionToken(patientToken) : null;

  // ---- clinic side ----
  if (!clinicSession && pathname.startsWith('/dashboard')) {
    return NextResponse.redirect(new URL('/login', req.url));
  }
  if (clinicSession && (pathname === '/login' || pathname === '/register')) {
    return NextResponse.redirect(new URL('/dashboard', req.url));
  }

  // ---- patient side ----
  const isPatientAuthPage = pathname === '/patient/login' || pathname === '/patient/register';
  const isPublicPatientPage = isPatientAuthPage || pathname === '/patient/doctors';
  if (!patientSession && pathname.startsWith('/patient') && !isPublicPatientPage) {
    return NextResponse.redirect(new URL('/patient/login', req.url));
  }
  if (patientSession && isPatientAuthPage) {
    return NextResponse.redirect(new URL('/patient', req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/dashboard/:path*', '/login', '/register',
    '/patient', '/patient/appointments/:path*', '/patient/prescriptions',
    '/patient/messages', '/patient/invoices', '/patient/login', '/patient/register',
  ],
};
