/**
 * Next.js instrumentation hook: runs once when the server starts.
 * Validates required environment before any request is served.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { assertServerEnv } = await import('./lib/env');
  try {
    assertServerEnv();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`\n[fatal] Madar HMS cannot start: ${message}\n`);
    // In development we only log, so `next dev` stays usable while the
    // developer sets the variable; a real deployment must not come up at all.
    if (process.env.NODE_ENV === 'production') process.exit(1);
    throw error;
  }
}
