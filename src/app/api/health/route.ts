import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { monitoringConfigured } from '@/lib/monitoring';

/**
 * Liveness and readiness in one place.
 *
 * The scheduler and the process manager both poll this: it answers 200 only
 * when the database answers, so a container that lost its database is not
 * reported healthy. It says which optional integrations are configured and
 * nothing else — no counts, no names, no keys.
 */
export async function GET() {
  const started = Date.now();
  let database = 'down';
  try {
    await prisma.$queryRaw`SELECT 1`;
    database = 'up';
  } catch {
    database = 'down';
  }

  const body = {
    status: database === 'up' ? 'ok' : 'degraded',
    database,
    checks: {
      whatsappProvider: process.env.WA_META_TOKEN ? 'meta' : 'dry-run',
      remindersJob: Boolean(process.env.CRON_SECRET),
      errorMonitoring: monitoringConfigured(),
    },
    latencyMs: Date.now() - started,
    ts: new Date().toISOString(),
  };

  // next.config.mjs already marks every /api response no-store
  return NextResponse.json(body, { status: database === 'up' ? 200 : 503 });
}
