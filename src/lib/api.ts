/** Shared API helpers: typed errors, tenant scoping, pagination, money input. */
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from './db';
import { parseAmount } from './money-units';
import { reportError, type ErrorContext } from './monitoring';

export function bad(message: string, status = 400, error?: unknown): Response {
  // a 4xx is the caller's mistake and stays quiet; a 5xx is ours and is
  // reported through the monitoring hook before the client hears about it
  if (status >= 500) reportError(error ?? new Error(message), { source: 'api', status });
  return NextResponse.json({ error: message }, { status });
}

/** An unexpected failure inside a route: report it, then answer 500. */
export function failed(error: unknown, source: string, ctx: Partial<ErrorContext> = {}): Response {
  reportError(error, { source, status: 500, ...ctx });
  return NextResponse.json({ error: 'حدث خطأ غير متوقع' }, { status: 500 });
}

export const ok = (data: unknown) => NextResponse.json(data);

/** Every list query goes through here — tenant isolation is non-negotiable. */
export function tenantScope(clinicId: string) {
  return { where: { clinicId } };
}

export async function clinicOf(clinicId: string) {
  return prisma.clinic.findUnique({ where: { id: clinicId } });
}

// ===== pagination ==========================================================
// Every list endpoint pages. The default is deliberately large enough that the
// small screens never notice, and the cap stops one request from pulling a
// clinic's whole history into memory.

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;

export interface Page {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}

export function readPage(req: NextRequest | Request, defaultSize = DEFAULT_PAGE_SIZE): Page {
  const url = new URL(req.url);
  const rawPage = Number(url.searchParams.get('page') ?? 1);
  const rawSize = Number(url.searchParams.get('pageSize') ?? defaultSize);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const pageSize = Number.isFinite(rawSize) && rawSize >= 1
    ? Math.min(MAX_PAGE_SIZE, Math.floor(rawSize))
    : defaultSize;
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export function pageEnvelope<T>(items: T[], total: number, p: Page): Paged<T> {
  return {
    items,
    total,
    page: p.page,
    pageSize: p.pageSize,
    hasMore: p.skip + items.length < total,
  };
}

// ===== money in a request body ============================================

export type MinorResult = { ok: true; minor: number } | { ok: false; error: string };

/**
 * Read an amount from a request body.
 *
 * The API speaks piastres (`unitMinor`, `priceMinor`), and the screens speak
 * pounds (`price`, `unitPrice`), so both are accepted: an integer minor field
 * wins, otherwise the pound field is parsed the same way the desk types it
 * (Arabic-Indic digits, commas and a dot all fine, never more than two
 * decimals). Nothing here rounds silently.
 */
export function minorFromBody(body: unknown, minorKey: string, unitKey: string): MinorResult {
  const record = (body ?? {}) as Record<string, unknown>;
  const raw = record[minorKey];
  if (raw != null && raw !== '') {
    const n = Number(raw);
    if (!Number.isSafeInteger(n) || n < 0) return { ok: false, error: 'المبلغ غير صالح' };
    return { ok: true, minor: n };
  }
  const unit = record[unitKey];
  if (unit == null || unit === '') return { ok: true, minor: 0 };
  const parsed = parseAmount(unit);
  return parsed.ok ? parsed : { ok: false, error: parsed.error };
}
