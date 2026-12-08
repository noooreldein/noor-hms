/**
 * The real Baileys socket, and the one manager this server shares.
 *
 * Kept apart from baileys.ts so the manager stays testable with a fake socket:
 * this file is the only place that imports the library.
 */
import makeWASocket, {
  Browsers,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  type AuthenticationState,
} from '@whiskeysockets/baileys';
import { WhatsAppManager, type BaileysSocketLike, type SocketFactory } from './baileys';
import { PrismaSessionStore } from './session-store';
import { PrismaLinkStore } from './link-store';
import { recordInbound } from './inbound-store';
import { prisma } from '../db';

/** Baileys is chatty at info level; a clinic's log should not be a protocol trace. */
const quiet: any = {
  level: 'warn',
  child: () => quiet,
  trace: () => {},
  debug: () => {},
  info: () => {},
  warn: (...args: any[]) => console.warn('[baileys]', ...args),
  error: (...args: any[]) => console.error('[baileys]', ...args),
  fatal: (...args: any[]) => console.error('[baileys]', ...args),
};

let versionCache: number[] | null = null;

/** WhatsApp's current protocol version, fetched once. A stale version still
 *  works; failing to fetch one must not stop a clinic from connecting. */
async function protocolVersion(): Promise<number[] | undefined> {
  if (versionCache) return versionCache;
  try {
    const { version } = await fetchLatestBaileysVersion();
    versionCache = version;
    return version;
  } catch {
    return undefined;
  }
}

export const makeSocket: SocketFactory = async (_clinicId: string, auth: AuthenticationState) => {
  const version = await protocolVersion();
  const sock = makeWASocket({
    ...(version ? { version: version as any } : {}),
    auth: {
      creds: auth.creds,
      keys: makeCacheableSignalKeyStore(auth.keys, quiet),
    },
    logger: quiet,
    // a clinic desk is not a phone: do not claim the owner is online, and do not
    // pull the whole history of the account
    markOnlineOnConnect: false,
    syncFullHistory: false,
    browser: Browsers.ubuntu('Chrome'),
    // retries and decryption failures must not wedge a long-lived socket
    defaultQueryTimeoutMs: undefined,
    getMessage: async () => undefined,
  });
  return sock as unknown as BaileysSocketLike;
};

const MANAGER_KEY = Symbol.for('noor.whatsapp.manager');

/** One manager per server process, shared by every route handler. */
export function whatsappManager(): WhatsAppManager {
  const store = globalThis as unknown as Record<symbol, WhatsAppManager | undefined>;
  if (!store[MANAGER_KEY]) {
    store[MANAGER_KEY] = new WhatsAppManager({
      sessions: new PrismaSessionStore(),
      links: new PrismaLinkStore(),
      makeSocket,
      recordInbound,
      log: line => console.warn(`[whatsapp] ${line}`),
    });
  }
  return store[MANAGER_KEY]!;
}

/**
 * Bring back the numbers that were linked before this process started.
 *
 * This cannot live in the instrumentation hook: Next compiles that file for the
 * edge runtime too, where Node's crypto and sockets do not exist, so importing
 * a socket library there breaks the build. Instead the routes that already run
 * on a schedule call this: the reminder job (a clinic must schedule it anyway)
 * and the health probe. Both are cheap to call repeatedly — a clinic that is
 * already connected is skipped, not dialled twice.
 */
export async function resumeWhatsApp(): Promise<void> {
  const clinics = await prisma.clinic.findMany({
    where: { waProvider: 'BAILEYS' },
    select: { id: true },
  });
  if (!clinics.length) return;

  const manager = whatsappManager();
  for (const clinic of clinics) {
    if (manager.isLive(clinic.id)) continue;
    if (!(await manager.hasSession(clinic.id))) {
      // nothing to reconnect: the badge must not claim a link we cannot make
      await prisma.clinic.update({ where: { id: clinic.id }, data: { waConnectedAt: null } }).catch(() => {});
      continue;
    }
    await manager
      .ensure(clinic.id)
      .catch(e => console.warn(`[whatsapp] resume failed for ${clinic.id}: ${e?.message ?? e}`));
  }
}
