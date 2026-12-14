import { PUBLIC_DEMO, demoResponse } from './demo';

/** Browser-side API client with uniform error handling. */
export async function api<T = any>(
  path: string,
  options?: { method?: string; body?: unknown },
): Promise<T> {
  // the demo has no server: every screen is answered from the bundle the build carries
  if (PUBLIC_DEMO) return demoResponse<T>(path, options);

  const res = await fetch(path, {
    method: options?.method ?? 'GET',
    headers: options?.body ? { 'Content-Type': 'application/json' } : undefined,
    body: options?.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // the body often carries the reason in a form the screen can act on (which
    // appointments clash with a leave, which slots are free), so it travels
    // with the error instead of being thrown away with the message
    const failure = new Error(data?.error ?? 'حدث خطأ في الاتصال') as Error & { data?: any; status?: number };
    failure.data = data;
    failure.status = res.status;
    throw failure;
  }
  return data as T;
}

/**
 * Rows out of a list endpoint.
 *
 * Every list answers with the same page envelope, but a screen usually wants
 * just the rows on the current page. This keeps the call sites honest about
 * which page they are showing instead of silently rendering whatever came back.
 */
export function listOf<T = any>(res: any): T[] {
  if (Array.isArray(res)) return res as T[];
  return (res?.items ?? []) as T[];
}
