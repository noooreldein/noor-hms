/**
 * WhatsApp through the clinic's own number.
 *
 * This is the piece that makes "connect the clinic's number" real: Baileys signs
 * in the way WhatsApp Web does, so the clinic scans a QR or types an 8-character
 * pairing code in its own WhatsApp, and from then on the number is a linked
 * device. Nothing here talks to Meta, and no template has to be approved.
 *
 * The trade is honesty about what that means: this is an unofficial client, and
 * WhatsApp can ban a number that sends in bulk or gets reported. The settings
 * screen and docs/WHATSAPP.md say so plainly.
 *
 * Shape of the thing:
 * - one connection per clinic, keyed by clinic id, held in this process;
 * - the session is stored server-side (see session-store.ts), so a restart
 *   reconnects instead of asking for the phone again;
 * - a drop reconnects with exponential backoff, except a logout, which is final
 *   until someone links the number again;
 * - every state change is written down (link-store.ts) so the screen never has
 *   to guess, and a failed send says why.
 *
 * Baileys itself is imported only in baileys-socket.ts, so this module can be
 * unit-tested with a fake socket and no network.
 */
import type { AuthenticationState } from '@whiskeysockets/baileys';
import { authStateFor, type SessionStore } from './session-store';
import type { LinkRecord, LinkStatus, LinkStore } from './link-store';

/** WhatsApp's close codes we act on. */
const LOGGED_OUT = 401;
const RESTART_REQUIRED = 515;
const CONNECTION_REPLACED = 440;

export interface BaileysSocketLike {
  ev: { on(event: string, listener: (...args: any[]) => void): void };
  sendMessage(jid: string, content: { text: string }): Promise<{ key?: { id?: string | null } } | undefined>;
  requestPairingCode(phone: string): Promise<string>;
  logout(message?: string): Promise<void>;
  end?(error?: Error): void;
  user?: { id?: string | null } | null;
}

export type SocketFactory = (clinicId: string, auth: AuthenticationState) => Promise<BaileysSocketLike>;

export interface InboundMessage {
  clinicId: string;
  providerMessageId: string;
  fromPhone: string;
  body: string;
}

export interface ManagerDeps {
  sessions: SessionStore;
  links: LinkStore;
  makeSocket: SocketFactory;
  recordInbound?: (message: InboundMessage) => Promise<unknown>;
  sleep?: (ms: number) => Promise<void>;
  /** How long to wait for a socket to open before a send gives up. */
  sendWaitMs?: number;
  log?: (line: string) => void;
}

interface Connection {
  clinicId: string;
  sock: BaileysSocketLike | null;
  status: LinkStatus;
  phone: string | null;
  code: string | null;
  qr: string | null;
  error: string | null;
  attempts: number;
  connecting: boolean;
  codeRequested: boolean;
  stopped: boolean;
  waiters: Array<() => void>;
}

/** 1s, 2s, 4s … capped at a minute: a clinic's number coming back after a night
 *  offline should reconnect without hammering WhatsApp. */
export const backoffMs = (attempt: number): number =>
  Math.min(60_000, 1_000 * 2 ** Math.max(0, attempt));

/** 01012345678 / +201012345678 / 201012345678 → 201012345678@s.whatsapp.net */
export function jidFor(phone: string): string {
  const digits = String(phone ?? '').replace(/\D/g, '');
  return `${digits}@s.whatsapp.net`;
}

/** The text of an inbound message, whatever shape WhatsApp wrapped it in. */
export function messageText(message: any): string {
  const m = message?.message;
  if (!m) return '';
  const text =
    m.conversation ??
    m.extendedTextMessage?.text ??
    m.imageMessage?.caption ??
    m.videoMessage?.caption ??
    m.documentMessage?.caption ??
    m.buttonsResponseMessage?.selectedDisplayText ??
    m.listResponseMessage?.title ??
    m.templateButtonReplyMessage?.selectedDisplayText;
  if (typeof text === 'string' && text.trim()) return text;
  const type = Object.keys(m)[0] ?? 'رسالة';
  return `[${type}]`;
}

export class WhatsAppManager {
  private conns = new Map<string, Connection>();

  constructor(private readonly deps: ManagerDeps) {}

  private sleep = (ms: number) => (this.deps.sleep ? this.deps.sleep(ms) : new Promise<void>(r => setTimeout(r, ms)));

  private log(line: string) {
    this.deps.log?.(line);
  }

  /** The live view when we have one, the stored view otherwise. */
  async status(clinicId: string): Promise<LinkRecord> {
    const conn = this.conns.get(clinicId);
    if (conn) {
      return {
        status: conn.status,
        phone: conn.phone,
        pairingCode: conn.code,
        qr: conn.qr,
        error: conn.error,
      };
    }
    const stored = await this.deps.links.read(clinicId);
    return stored ?? { status: 'IDLE', phone: null, pairingCode: null, qr: null, error: null };
  }

  /** True when this process already holds a socket for the clinic: a second
   *  dial would only fight the first. */
  isLive(clinicId: string): boolean {
    const conn = this.conns.get(clinicId);
    if (!conn || conn.stopped) return false;
    return conn.status !== 'LOGGED_OUT' && conn.status !== 'FAILED';
  }

  /** True when this clinic has a session worth reconnecting. */
  async hasSession(clinicId: string): Promise<boolean> {
    return (await this.deps.sessions.load(clinicId)) !== null;
  }

  /**
   * Start (or keep) the connection for a clinic that already has a session.
   * Called at boot and before a send; safe to call as often as you like.
   */
  async ensure(clinicId: string): Promise<Connection | null> {
    const existing = this.conns.get(clinicId);
    if (existing && !existing.stopped && existing.status !== 'LOGGED_OUT' && existing.status !== 'FAILED') {
      return existing;
    }
    if (!(await this.hasSession(clinicId))) return null;
    return this.connect(clinicId, null);
  }

  /**
   * Begin linking a number. The pairing code arrives asynchronously (WhatsApp
   * hands it over once the socket is up), so this returns immediately and the
   * screen polls status() for the code or the connection.
   */
  async link(clinicId: string, phone: string): Promise<void> {
    const conn = this.conns.get(clinicId);
    if (conn?.status === 'CONNECTED') {
      throw new Error('الرقم مربوط بالفعل — افصله أولاً إن أردت ربط رقم آخر');
    }
    if (conn) this.stop(conn);
    const fresh = await this.connect(clinicId, phone);
    if (!fresh) throw new Error('تعذر بدء الاتصال بواتساب');
  }

  /** Unlink: the device is removed from the clinic's WhatsApp and the session
   *  is deleted, so the number is free to be linked again. */
  async unlink(clinicId: string): Promise<void> {
    const conn = this.conns.get(clinicId);
    if (conn?.sock) {
      try {
        await conn.sock.logout('فصل الربط من مدار HMS');
      } catch (e) {
        // the socket may already be gone; the session is what matters
        this.log(`logout failed for ${clinicId}: ${(e as Error)?.message ?? e}`);
      }
    }
    if (conn) this.stop(conn);
    await this.deps.sessions.clear(clinicId);
    this.conns.delete(clinicId);
    await this.deps.links.write(clinicId, {
      status: 'IDLE', phone: null, pairingCode: null, qr: null, error: null,
    });
  }

  /** Send a text through the clinic's number, or say why it could not. */
  async send(clinicId: string, to: string, text: string): Promise<{ ok: boolean; id?: string; error?: string }> {
    const conn = await this.ensure(clinicId);
    if (!conn) return { ok: false, error: 'رقم واتساب العيادة غير مربوط' };

    if (conn.status !== 'CONNECTED') {
      await this.waitFor(clinicId, c => c.status === 'CONNECTED' || c.status === 'LOGGED_OUT' || c.status === 'FAILED', this.deps.sendWaitMs ?? 15_000);
    }
    if (conn.status !== 'CONNECTED' || !conn.sock) {
      const why = conn.error ?? (conn.status === 'LOGGED_OUT' ? 'تم فصل الربط من واتساب' : 'واتساب غير متصل');
      return { ok: false, error: why };
    }
    try {
      const sent = await conn.sock.sendMessage(jidFor(to), { text });
      return { ok: true, id: sent?.key?.id ?? undefined };
    } catch (e) {
      const error = (e as Error)?.message ?? 'فشل الإرسال';
      this.log(`send failed for ${clinicId}: ${error}`);
      return { ok: false, error };
    }
  }

  /** Resolve when the connection satisfies the predicate, or on timeout. */
  async waitFor(clinicId: string, predicate: (c: Connection) => boolean, timeoutMs: number): Promise<Connection | null> {
    const conn = this.conns.get(clinicId);
    if (!conn) return null;
    if (predicate(conn)) return conn;
    return new Promise(resolve => {
      const done = () => {
        clearTimeout(timer);
        conn.waiters = conn.waiters.filter(w => w !== check);
        resolve(conn);
      };
      const check = () => {
        if (predicate(conn)) done();
      };
      const timer = setTimeout(() => {
        conn.waiters = conn.waiters.filter(w => w !== check);
        resolve(conn);
      }, timeoutMs);
      conn.waiters.push(check);
    });
  }

  /** Release every socket (tests and shutdown). */
  close(): void {
    for (const conn of this.conns.values()) {
      this.stop(conn);
      try { conn.sock?.end?.(undefined); } catch { /* already gone */ }
    }
    this.conns.clear();
  }

  private stop(conn: Connection) {
    conn.stopped = true;
    conn.waiters.forEach(w => w());
    conn.waiters = [];
  }

  private async connect(clinicId: string, phone: string | null): Promise<Connection | null> {
    const conn: Connection = this.conns.get(clinicId) ?? {
      clinicId, sock: null, status: 'PAIRING', phone: null, code: null, qr: null, error: null,
      attempts: 0, connecting: false, codeRequested: false, stopped: false, waiters: [],
    };
    this.conns.set(clinicId, conn);
    conn.stopped = false;
    if (phone) {
      conn.phone = phone;
      conn.status = 'PAIRING';
      conn.codeRequested = false;
      conn.error = null;
    }

    if (conn.connecting) return conn;
    conn.connecting = true;

    try {
      const { state, saveCreds } = await authStateFor(this.deps.sessions, clinicId);
      const sock = await this.deps.makeSocket(clinicId, state);
      conn.sock = sock;

      sock.ev.on('creds.update', () => {
        void saveCreds().catch(e => this.log(`creds save failed for ${clinicId}: ${e?.message ?? e}`));
      });
      sock.ev.on('connection.update', (update: any) => {
        void this.onUpdate(conn, update).catch(e => this.log(`update failed for ${clinicId}: ${e?.message ?? e}`));
      });
      sock.ev.on('messages.upsert', (event: any) => {
        void this.onMessages(conn, event).catch(e => this.log(`inbound failed for ${clinicId}: ${e?.message ?? e}`));
      });
    } catch (e) {
      const error = (e as Error)?.message ?? 'تعذر بدء الاتصال بواتساب';
      conn.connecting = false;
      conn.error = error;
      conn.status = 'FAILED';
      await this.persist(conn, { status: 'FAILED', error });
      this.wake(conn);
      return conn;
    }

    conn.connecting = false;
    return conn;
  }

  private wake(conn: Connection) {
    const waiters = conn.waiters;
    conn.waiters = [];
    waiters.forEach(w => w());
  }

  private async persist(conn: Connection, patch: Partial<LinkRecord>) {
    try {
      await this.deps.links.write(conn.clinicId, patch);
    } catch (e) {
      this.log(`link write failed for ${conn.clinicId}: ${(e as Error)?.message ?? e}`);
    }
  }

  private async onUpdate(conn: Connection, update: any) {
    if (conn.stopped) return;

    if (update?.qr) {
      conn.qr = String(update.qr);
      if (conn.status !== 'CONNECTED') conn.status = 'PAIRING';
      await this.persist(conn, { status: conn.status, qr: conn.qr });
      // the socket is up and waiting: this is the moment WhatsApp accepts a
      // pairing-code request, and the QR is the fallback for anyone who would
      // rather scan
      if (conn.phone && !conn.codeRequested) await this.requestCode(conn);
      this.wake(conn);
    }

    if (update?.connection === 'open') {
      conn.attempts = 0;
      conn.status = 'CONNECTED';
      conn.qr = null;
      conn.code = null;
      conn.error = null;
      conn.codeRequested = false;
      const me = conn.sock?.user?.id ?? '';
      if (me) conn.phone = `+${String(me).split('@')[0].split(':')[0]}`;
      await this.persist(conn, { status: 'CONNECTED', phone: conn.phone, qr: null, pairingCode: null, error: null });
      this.wake(conn);
    }

    if (update?.connection === 'close') {
      const code = Number(
        update?.lastDisconnect?.error?.output?.statusCode ??
        update?.lastDisconnect?.error?.statusCode ??
        0,
      );
      const reason = String(update?.lastDisconnect?.error?.message ?? 'انقطع الاتصال');

      if (code === LOGGED_OUT) {
        // WhatsApp removed this device: no amount of retrying brings it back
        conn.status = 'LOGGED_OUT';
        conn.error = 'تم فصل الربط من واتساب — اربط الرقم من جديد';
        conn.code = null;
        conn.qr = null;
        await this.deps.sessions.clear(conn.clinicId).catch(() => {});
        await this.persist(conn, { status: 'LOGGED_OUT', error: conn.error, pairingCode: null, qr: null });
        this.wake(conn);
        return;
      }

      if (code === CONNECTION_REPLACED) {
        // another copy of this session took over; fighting it would flap
        conn.status = 'FAILED';
        conn.error = 'فُتح اتصال ثانٍ بالجلسة نفسها — تأكد من تشغيل نسخة واحدة فقط';
        await this.persist(conn, { status: 'FAILED', error: conn.error });
        this.wake(conn);
        return;
      }

      conn.status = 'RECONNECTING';
      conn.error = reason;
      await this.persist(conn, { status: 'RECONNECTING', error: reason });
      this.wake(conn);

      if (conn.stopped) return;
      const attempt = code === RESTART_REQUIRED ? 0 : conn.attempts++;
      const wait = code === RESTART_REQUIRED ? 200 : backoffMs(attempt);
      this.log(`reconnecting ${conn.clinicId} in ${wait}ms (code ${code})`);
      await this.sleep(wait);
      if (conn.stopped) return;
      await this.connect(conn.clinicId, null);
    }
  }

  private async requestCode(conn: Connection) {
    if (!conn.sock || !conn.phone) return;
    conn.codeRequested = true;
    const digits = conn.phone.replace(/\D/g, '');
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const code = await conn.sock.requestPairingCode(digits);
        conn.code = code;
        conn.status = 'PAIRING';
        conn.error = null;
        await this.persist(conn, { status: 'PAIRING', pairingCode: code, phone: conn.phone, error: null });
        this.wake(conn);
        return;
      } catch (e) {
        conn.error = (e as Error)?.message ?? 'تعذر طلب كود الاقتران';
        if (attempt === 2) {
          conn.codeRequested = false;
          await this.persist(conn, { status: 'PAIRING', error: conn.error });
          this.wake(conn);
          return;
        }
        await this.sleep(2_000);
        if (conn.stopped) return;
      }
    }
  }

  private async onMessages(conn: Connection, event: any) {
    if (!this.deps.recordInbound) return;
    for (const message of event?.messages ?? []) {
      const jid = String(message?.key?.remoteJid ?? '');
      if (!jid.endsWith('@s.whatsapp.net')) continue; // groups, status, newsletters
      if (message?.key?.fromMe) continue;
      const id = String(message?.key?.id ?? '');
      if (!id) continue;
      const fromPhone = `+${jid.split('@')[0].split(':')[0]}`;
      await this.deps.recordInbound({
        clinicId: conn.clinicId,
        providerMessageId: id,
        fromPhone,
        body: messageText(message),
      });
    }
  }
}
