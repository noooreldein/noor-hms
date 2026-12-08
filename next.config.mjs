/** @type {import('next').NextConfig} */
const isDev = process.env.NODE_ENV !== 'production';

/**
 * Baseline security headers for every response.
 *
 * The CSP keeps `'unsafe-inline'` for scripts and styles because Next injects
 * inline bootstrap markup; everything else is locked to this origin. When the
 * app is served over HTTPS (which production must be), HSTS is added.
 */
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), interest-cohort=()' },
  // nothing here is meant to be embedded or fetched cross-origin
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  },
];

if (!isDev) {
  securityHeaders.push({ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' });
}

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // runs src/instrumentation.ts at server start, where the required
  // environment (AUTH_SECRET) is validated before the first request
  experimental: {
    instrumentationHook: true,
    // Baileys opens a WebSocket and carries its own protocol stack; bundling it
    // through webpack breaks it, so it is required at runtime instead
    serverComponentsExternalPackages: ['@whiskeysockets/baileys'],
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // patient data, invoices and PDFs must never sit in a proxy or browser
      // cache: the API answers fresh every time and says so
      { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'no-store, max-age=0' }] },
    ];
  },
};

export default nextConfig;
