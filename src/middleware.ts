import { NextRequest, NextResponse } from 'next/server';
import { verifySessionToken } from '@/lib/auth-edge';

/** Route protection: unauthenticated users are pushed to /login. */
export async function middleware(req: NextRequest) {
  const token = req.cookies.get('noor_session')?.value;
  const valid = token && (await verifySessionToken(token));

  const { pathname } = req.nextUrl;
  const isAuthPage = pathname === '/login' || pathname === '/register';

  if (!valid && pathname.startsWith('/dashboard')) {
    return NextResponse.redirect(new URL('/login', req.url));
  }
  if (valid && isAuthPage) {
    return NextResponse.redirect(new URL('/dashboard', req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/login', '/register'],
};
