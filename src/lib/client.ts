/** Browser-side API client with uniform error handling. */
export async function api<T = any>(
  path: string,
  options?: { method?: string; body?: unknown },
): Promise<T> {
  const res = await fetch(path, {
    method: options?.method ?? 'GET',
    headers: options?.body ? { 'Content-Type': 'application/json' } : undefined,
    body: options?.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error ?? 'حدث خطأ في الاتصال');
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
