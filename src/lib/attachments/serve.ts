/**
 * How a stored medical attachment leaves the server.
 *
 * The upload path already refuses anything but png, jpeg, webp and pdf, but the
 * serving path must not rely on that: a row written before the whitelist, or by
 * a future upload path, would otherwise be served with whatever type it claims
 * on the app's own origin.
 *
 * Images render inline. A PDF renders inline as well — a lab report is meant to
 * be read in the browser — but inside a CSP sandbox, so a PDF that carries
 * script cannot reach this origin. Everything else is a download, not a page.
 * `nosniff` on all three, so the browser cannot be talked into treating the
 * bytes as something other than the declared type.
 */
export const INLINE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];

export function attachmentHeaders(mimeType: string, name: string): Record<string, string> {
  const type = String(mimeType ?? '').toLowerCase().split(';')[0].trim();
  const inline = INLINE_TYPES.includes(type);
  const headers: Record<string, string> = {
    'Content-Type': inline ? type : 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  };
  if (type === 'application/pdf') {
    headers['Content-Security-Policy'] = "sandbox; default-src 'none'; img-src 'self' data:";
  }
  return headers;
}
