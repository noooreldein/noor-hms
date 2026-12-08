/**
 * Where a linked WhatsApp session lives.
 *
 * Baileys signs in the way a phone does, and keeps a device identity in files.
 * Those files are what stop a restart from asking the clinic to pair again, so
 * they belong in the database next to the clinic they belong to, not on the disk
 * of whichever container happened to be running when the number was linked.
 *
 * The keys are read into memory once and written back as one row, so sending a
 * message does not turn into a database round trip per key.
 */
import {
  BufferJSON,
  initAuthCreds,
  type AuthenticationCreds,
  type AuthenticationState,
  type SignalDataTypeMap,
} from '@whiskeysockets/baileys';
import { prisma } from '../db';

export type StoredAuth = {
  creds: AuthenticationCreds;
  keys: Record<string, Record<string, unknown>>;
};

export interface SessionStore {
  load(clinicId: string): Promise<StoredAuth | null>;
  save(clinicId: string, auth: StoredAuth): Promise<void>;
  clear(clinicId: string): Promise<void>;
}

export class PrismaSessionStore implements SessionStore {
  async load(clinicId: string): Promise<StoredAuth | null> {
    const row = await prisma.whatsAppSession.findUnique({ where: { clinicId } });
    if (!row) return null;
    try {
      return {
        creds: JSON.parse(row.creds, BufferJSON.reviver) as AuthenticationCreds,
        keys: JSON.parse(row.keys, BufferJSON.reviver) as Record<string, Record<string, unknown>>,
      };
    } catch {
      // a session we cannot read is worse than none: start a fresh link
      return null;
    }
  }

  async save(clinicId: string, auth: StoredAuth): Promise<void> {
    const data = {
      creds: JSON.stringify(auth.creds, BufferJSON.replacer),
      keys: JSON.stringify(auth.keys, BufferJSON.replacer),
    };
    await prisma.whatsAppSession.upsert({
      where: { clinicId },
      create: { clinicId, ...data },
      update: data,
    });
  }

  async clear(clinicId: string): Promise<void> {
    await prisma.whatsAppSession.deleteMany({ where: { clinicId } });
  }
}

/**
 * Baileys' auth state, backed by a store. `saveCreds` must run on every
 * `creds.update`, and the keys are written as they change.
 */
export async function authStateFor(
  store: SessionStore,
  clinicId: string,
): Promise<{ state: AuthenticationState; saveCreds: () => Promise<void> }> {
  const stored = await store.load(clinicId);
  const creds = stored?.creds ?? initAuthCreds();
  const keys = stored?.keys ?? {};
  const persist = () => store.save(clinicId, { creds, keys });

  const state: AuthenticationState = {
    creds,
    keys: {
      get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
        const out: { [id: string]: SignalDataTypeMap[T] } = {};
        const bucket = keys[type] ?? {};
        for (const id of ids) {
          const value = bucket[id];
          if (value !== undefined) out[id] = value as SignalDataTypeMap[T];
        }
        return out;
      },
      set: async data => {
        for (const [type, entries] of Object.entries(data)) {
          const bucket = (keys[type] ??= {});
          for (const [id, value] of Object.entries(entries ?? {})) {
            if (value === null || value === undefined) delete bucket[id];
            else bucket[id] = value;
          }
        }
        await persist();
      },
    },
  };

  return { state, saveCreds: persist };
}
