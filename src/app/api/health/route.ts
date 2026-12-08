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
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const started = Date.now();
  let database = 'down';
  try {
    await prisma.$queryRaw`SELECT 1`;
    database = 'up';
  } catch {
    database = 'down';
  }

  // A probe is the cheapest moment to bring a linked WhatsApp number back after
  // a restart. It is fire-and-forget: a probe must answer about the database,
  // not wait on WhatsApp.
  if (database === 'up') {
    void (async () => {
      try {
        const { resumeWhatsApp } = await import('@/lib/whatsapp/baileys-socket');
        await resumeWhatsApp();
      } catch {
        // the settings screen shows the link state and can retry
      }
    })();
  }

  const body = {
    status: database === 'up' ? 'ok' : 'degraded',
    database,
    checks: {
      // both senders are always available in code; the clinic picks one
      whatsappSenders: ['baileys', ...(process.env.WA_META_TOKEN ? ['meta'] : [])],
      remindersJob: Boolean(process.env.CRON_SECRET),
      errorMonitoring: monitoringConfigured(),
    },
    latencyMs: Date.now() - started,
    ts: new Date().toISOString(),
  };

  // next.config.mjs already marks every /api response no-store
  return NextResponse.json(body, { status: database === 'up' ? 200 : 503 });
}
