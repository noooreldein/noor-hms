/**
 * Error monitoring hooks.
 *
 * A self-hosted clinic has no vendor account to log into, so the contract here
 * is deliberately small: every server-side failure becomes one structured line
 * on stderr (which the process manager already keeps) and, when
 * `MONITORING_WEBHOOK_URL` is set, the same record is POSTed there as JSON so a
 * collector or a Sentry-compatible relay can pick it up.
 *
 * What leaves the building is ids and an error message: clinic, user, route and
 * status. Never a patient name, a phone number, a note or a file body. The
 * report is best effort — a monitoring endpoint that is down must never turn a
 * 500 into a hang, so the POST is fired and forgotten.
 */

export interface ErrorContext {
  /** Where it happened: a route path, a job name, a page. */
  source: string;
  method?: string;
  status?: number;
  clinicId?: string | null;
  userId?: string | null;
  requestId?: string | null;
  /** Extra scalars that help identify the failure, never patient content. */
  detail?: Record<string, string | number | boolean | null>;
}

export interface ErrorReport extends ErrorContext {
  ts: string;
  severity: 'error';
  message: string;
  name?: string;
  stack?: string;
}

const MAX_STACK = 2000;

export function buildReport(error: unknown, ctx: ErrorContext): ErrorReport {
  const err = error instanceof Error ? error : new Error(typeof error === 'string' ? error : JSON.stringify(error));
  return {
    ts: new Date().toISOString(),
    severity: 'error',
    ...ctx,
    message: err.message.slice(0, 500),
    name: err.name,
    stack: err.stack?.slice(0, MAX_STACK),
  };
}

/** Record a failure and hand it to the configured collector, if any. */
export function reportError(error: unknown, ctx: ErrorContext): ErrorReport {
  const report = buildReport(error, ctx);
  // one line, so journald / docker logs / pm2 keep it greppable
  console.error(JSON.stringify(report));

  const url = process.env.MONITORING_WEBHOOK_URL;
  if (url) {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    const token = process.env.MONITORING_WEBHOOK_TOKEN;
    if (token) headers.authorization = `Bearer ${token}`;
    void fetch(url, { method: 'POST', headers, body: JSON.stringify(report) }).catch(() => {
      // the collector being unreachable is not a second incident to report
    });
  }
  return report;
}

/** True when a collector is configured, for the health endpoint to report. */
export function monitoringConfigured(): boolean {
  return Boolean(process.env.MONITORING_WEBHOOK_URL);
}
