import { NextRequest, NextResponse } from 'next/server';
import { verifySessionToken } from '@/lib/auth-edge';
import { blockedFeature, decodeLicense, FEATURE_NAMES, planLabel } from '@/lib/license-edge';

/** Route protection for both sides: clinic users + patient users. */
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // ---- license: the gate in front of the app signs what this copy may use ----
  const license = decodeLicense(req.headers.get('x-madar-license'));
  const gateRequired = process.env.MADAR_GATE_REQUIRED === 'true';
  if (gateRequired && !license && !pathname.startsWith('/api/health')) {
    return new NextResponse(
      '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><body style="font-family:sans-serif;padding:40px">' +
        '<h1>النسخة محتاجة تفعيل</h1><p>افتح النظام من البوابة (gate) عشان يتأكد الترخيص.</p></body></html>',
      { status: 402, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
    );
  }
  const blocked = blockedFeature(license, pathname);
  if (blocked) {
    const name = FEATURE_NAMES[blocked] || blocked;
    const message = `«${name}» مش ضمن الباقة (${planLabel(license)}). ارفع الباقة عشان تفتحها.`;
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: message, upgrade: true, feature: blocked }, { status: 402 });
    }
    return NextResponse.redirect(new URL(`/dashboard?upgrade=${blocked}`, req.url));
  }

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
    '/api/:path*',
    '/dashboard/:path*', '/login', '/register',
    '/patient', '/patient/appointments/:path*', '/patient/prescriptions',
    '/patient/messages', '/patient/invoices', '/patient/login', '/patient/register',
  ],
};
