import { NextRequest, NextResponse } from 'next/server';
import { verifySessionToken } from '@/lib/auth-edge';
import { blockedFeature, FEATURE_NAMES, planLabel, verifyLicense } from '@/lib/license-edge';
import { IS_LAB } from '@/lib/edition';
import { labHides } from '@/lib/lab-hidden';

/** Route protection for both sides: clinic users + patient users. */
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // ---- license: the gate in front of the app signs what this copy may use ----
  const rawLicense = req.headers.get('x-madar-license');
  const rawSig = req.headers.get('x-madar-license-sig');
  const license = await verifyLicense(rawLicense, rawSig);
  const gateRequired = process.env.MADAR_GATE_REQUIRED === 'true';
  if (rawLicense && !license && !pathname.startsWith('/api/health')) {
    return new NextResponse(
      '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><body style="font-family:sans-serif;padding:40px">' +
        '<h1>الاشتراك غير ساري</h1><p>الترخيص الذي وصل إلى النظام غير صالح أو انتهت مدته. جدّد الاشتراك من لوحة مدار، أو افتح النظام من البوابة مرة أخرى.</p></body></html>',
      { status: 402, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
    );
  }
  if (gateRequired && !license && !pathname.startsWith('/api/health')) {
    return new NextResponse(
      '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><body style="font-family:sans-serif;padding:40px">' +
        '<h1>النسخة محتاجة تفعيل</h1><p>افتح النظام من البوابة (gate) حتى يُتحقق من الترخيص.</p></body></html>',
      { status: 402, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
    );
  }
  const blocked = blockedFeature(license, pathname);
  if (blocked) {
    const name = FEATURE_NAMES[blocked] || blocked;
    const message = `«${name}» ليست ضمن الباقة (${planLabel(license)}). ارفع الباقة لفتحها.`;
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: message, upgrade: true, feature: blocked }, { status: 402 });
    }
    return NextResponse.redirect(new URL(`/dashboard?upgrade=${blocked}`, req.url));
  }

  const clinicToken = req.cookies.get('noor_session')?.value;
  const clinicSession = clinicToken ? await verifySessionToken(clinicToken) : null;

  const doctorToken = req.cookies.get('noor_doctor_session')?.value;
  const doctorSession = doctorToken ? await verifySessionToken(doctorToken) : null;

  const patientToken = req.cookies.get('noor_patient_session')?.value;
  const patientSession = patientToken ? await verifySessionToken(patientToken) : null;

  // ---- clinic side ----
  if (!clinicSession && pathname.startsWith('/dashboard')) {
    return NextResponse.redirect(new URL('/login', req.url));
  }
  if (clinicSession && (pathname === '/login' || pathname === '/register')) {
    return NextResponse.redirect(new URL('/dashboard', req.url));
  }

  // ---- referring doctor side ----
  const isDoctorAuthPage = pathname === '/doctor/login';
  if (!doctorSession && pathname.startsWith('/doctor') && !isDoctorAuthPage) {
    return NextResponse.redirect(new URL('/doctor/login', req.url));
  }
  if (doctorSession && isDoctorAuthPage) {
    return NextResponse.redirect(new URL('/doctor', req.url));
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

  // ---- the lab edition does not have the clinic's patient screens ----
  // After the session checks, so a signed-out visitor is still sent to sign in
  // rather than told a page does not exist; and here rather than inside each page,
  // so the refusal carries a 404 status. A page-level notFound() was giving the
  // body without the status on some routes, and a client that reads the status
  // saw success.
  if (labHides(pathname)) {
    return NextResponse.rewrite(new URL('/__not-in-this-edition', req.url));
  }
  // the lab's patient home is their orders, not the clinic dashboard
  if (IS_LAB && pathname === '/patient') {
    return NextResponse.redirect(new URL('/patient/lab', req.url));
  }

  // hand downstream only the payload we verified; never a client-supplied one
  const fwd = new Headers(req.headers);
  fwd.delete('x-madar-license');
  fwd.delete('x-madar-license-sig');
  if (license && rawLicense) fwd.set('x-madar-license', rawLicense);
  // Only override request headers when there is something to hand down. Passing
  // an override set on every request made the app's own 404 arrive as 200: a
  // page that refused with notFound() answered with the 404 body under a success
  // status, so a client or a crawler read a refusal as a page.
  if (license && rawLicense) return NextResponse.next({ request: { headers: fwd } });
  return NextResponse.next();
}

export const config = {
  matcher: [
    // Every area, not a hand-picked few pages. '/patient/file' was missing from
    // the old list, so a clinical file was reachable with no session; '/doctor'
    // and '/review' were missing entirely. auth-coverage.test.ts walks the app's
    // routes and fails the build if a page falls outside these patterns.
    '/api/:path*',
    '/', '/dashboard/:path*', '/login', '/register',
    '/patient/:path*',
    '/doctor/:path*',
    '/review/:path*',
  ],
};
