/**
 * The 24-hour reminder job.
 *
 * Meant for a scheduler (Vercel cron, a systemd timer, any `curl` in a crontab).
 * It is authorised by CRON_SECRET and refuses to run without one, so the endpoint
 * cannot be used by the public to fan out messages. Running it twice is harmless:
 * the job stamps each appointment it reminded.
 */
import { NextRequest, NextResponse } from 'next/server';
import { runReminders } from '@/lib/whatsapp/reminders';
import { resumeWhatsApp } from '@/lib/whatsapp/baileys-socket';

export const dynamic = 'force-dynamic';

function authorised(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get('authorization') ?? '';
  return header === `Bearer ${secret}`;
}

async function run(req: NextRequest) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'CRON_SECRET غير مضبوط — الوظيفة متوقفة' }, { status: 503 });
  }
  if (!authorised(req)) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });

  // The job runs on a timer anyway, so this is where a WhatsApp link that died
  // with the last restart is brought back: a clinic that schedules reminders
  // keeps its number connected without anyone opening the settings screen.
  await resumeWhatsApp().catch(e =>
    console.warn(`[whatsapp] resume failed: ${e?.message ?? e}`),
  );

  const clinicId = new URL(req.url).searchParams.get('clinicId') ?? undefined;
  const run = await runReminders({ clinicId });
  return NextResponse.json(run);
}

export const GET = run;
export const POST = run;
