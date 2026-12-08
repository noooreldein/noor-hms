/**
 * The Baileys provider, without WhatsApp.
 *
 * A fake socket stands in for the real one, so these tests pin down the parts a
 * clinic depends on: the pairing code reaches the screen, a drop reconnects, a
 * logout stops for good, a send says why it failed, and an inbound message lands
 * in the inbox against the right patient.
 */
import { describe, expect, it } from 'vitest';
import { WhatsAppManager, backoffMs, jidFor, messageText, type BaileysSocketLike } from '../whatsapp/baileys';
import { BaileysProvider, DryRunProvider, MisconfiguredProvider, MetaCloudProvider, providerFor } from '../whatsapp/provider';
import type { SessionStore, StoredAuth } from '../whatsapp/session-store';
import type { LinkRecord, LinkStore } from '../whatsapp/link-store';

class FakeSocket implements BaileysSocketLike {
  handlers: Record<string, Array<(payload: any) => void>> = {};
  sent: { jid: string; content: { text: string } }[] = [];
  pairingPhone: string | null = null;
  loggedOut = false;
  user: { id: string } | null = { id: '201012345678:1@s.whatsapp.net' };
  failSend: string | null = null;
  failCode: string | null = null;

  ev = {
    on: (event: string, listener: (payload: any) => void) => {
      (this.handlers[event] ??= []).push(listener);
    },
  };

  async sendMessage(jid: string, content: { text: string }) {
    if (this.failSend) throw new Error(this.failSend);
    this.sent.push({ jid, content });
    return { key: { id: `wamid-${this.sent.length}` } };
  }

  async requestPairingCode(phone: string) {
    if (this.failCode) throw new Error(this.failCode);
    this.pairingPhone = phone;
    return 'ABCD1234';
  }

  async logout() {
    this.loggedOut = true;
  }

  end() {}

  emit(event: string, payload: any) {
    for (const listener of this.handlers[event] ?? []) listener(payload);
  }
}

/** Let the manager's async handlers finish. */
const flush = async () => {
  for (let i = 0; i < 5; i += 1) await new Promise(r => setTimeout(r, 0));
};

function memoryStores() {
  const sessions = new Map<string, StoredAuth>();
  const links = new Map<string, LinkRecord>();
  const sessionStore: SessionStore = {
    load: async id => sessions.get(id) ?? null,
    save: async (id, auth) => {
      sessions.set(id, auth);
    },
    clear: async id => {
      sessions.delete(id);
    },
  };
  const linkStore: LinkStore = {
    read: async id => links.get(id) ?? null,
    write: async (id, patch) => {
      const current = links.get(id) ?? { status: 'IDLE', phone: null, pairingCode: null, qr: null, error: null };
      links.set(id, { ...current, ...patch } as LinkRecord);
    },
  };
  return { sessions, links, sessionStore, linkStore };
}

function harness(options: { sockets?: FakeSocket[] } = {}) {
  const stores = memoryStores();
  const sockets: FakeSocket[] = options.sockets ?? [];
  const inbound: any[] = [];
  const manager = new WhatsAppManager({
    sessions: stores.sessionStore,
    links: stores.linkStore,
    makeSocket: async () => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    },
    recordInbound: async message => {
      inbound.push(message);
    },
    sleep: async () => {},
  });
  return { ...stores, manager, sockets, inbound };
}

describe('baileys helpers', () => {
  it('turns a phone into a WhatsApp jid', () => {
    expect(jidFor('+201012345678')).toBe('201012345678@s.whatsapp.net');
    expect(jidFor('01012345678')).toBe('01012345678@s.whatsapp.net');
  });

  it('reads the text out of whatever shape WhatsApp sent', () => {
    expect(messageText({ message: { conversation: 'عايز أغير الموعد' } })).toBe('عايز أغير الموعد');
    expect(messageText({ message: { extendedTextMessage: { text: 'تمام' } } })).toBe('تمام');
    expect(messageText({ message: { imageMessage: { caption: 'التحليل' } } })).toBe('التحليل');
    expect(messageText({ message: { audioMessage: {} } })).toBe('[audioMessage]');
    expect(messageText({})).toBe('');
  });

  it('backs off exponentially and stops at a minute', () => {
    expect([0, 1, 2, 3, 10].map(backoffMs)).toEqual([1000, 2000, 4000, 8000, 60000]);
  });
});

describe('linking a clinic number', () => {
  it('asks WhatsApp for a pairing code once the socket is up, and reports it', async () => {
    const h = harness();
    await h.manager.link('clinic-1', '+201012345678');
    expect(h.sockets).toHaveLength(1);

    const socket = h.sockets[0];
    socket.emit('connection.update', { qr: 'QR-PAYLOAD', connection: 'connecting' });
    await flush();

    expect(socket.pairingPhone).toBe('201012345678');
    const status = await h.manager.status('clinic-1');
    expect(status.status).toBe('PAIRING');
    expect(status.pairingCode).toBe('ABCD1234');
    expect(h.links.get('clinic-1')?.pairingCode).toBe('ABCD1234');
  });

  it('marks the clinic connected on open, with the number WhatsApp reports', async () => {
    const h = harness();
    await h.manager.link('clinic-1', '+201012345678');
    h.sockets[0].emit('connection.update', { connection: 'open' });
    await flush();

    const status = await h.manager.status('clinic-1');
    expect(status.status).toBe('CONNECTED');
    expect(status.pairingCode).toBeNull();
    expect(status.phone).toBe('+201012345678');
    expect(h.links.get('clinic-1')?.status).toBe('CONNECTED');
  });

  it('refuses to link a second number while one is connected', async () => {
    const h = harness();
    await h.manager.link('clinic-1', '+201012345678');
    h.sockets[0].emit('connection.update', { connection: 'open' });
    await flush();
    await expect(h.manager.link('clinic-1', '+201099999999')).rejects.toThrow(/مربوط/);
  });

  it('reports a pairing-code failure instead of pretending it worked', async () => {
    const h = harness();
    await h.manager.link('clinic-1', '+201012345678');
    h.sockets[0].failCode = 'rate limited';
    h.sockets[0].emit('connection.update', { qr: 'QR' });
    await flush();

    const status = await h.manager.status('clinic-1');
    expect(status.status).toBe('PAIRING');
    expect(status.pairingCode).toBeNull();
    expect(status.error).toContain('rate limited');
  });
});

describe('sending', () => {
  it('sends through the clinic socket and returns the provider id', async () => {
    const h = harness();
    await h.manager.link('clinic-1', '+201012345678');
    h.sockets[0].emit('connection.update', { connection: 'open' });
    await flush();

    const result = await h.manager.send('clinic-1', '+201000000007', 'تذكير بموعدك');
    expect(result).toEqual({ ok: true, id: 'wamid-1' });
    expect(h.sockets[0].sent[0]).toEqual({
      jid: '201000000007@s.whatsapp.net',
      content: { text: 'تذكير بموعدك' },
    });
  });

  it('waits for the socket to open before sending', async () => {
    const h = harness();
    await h.manager.link('clinic-1', '+201012345678');
    const socket = h.sockets[0];

    const sending = h.manager.send('clinic-1', '+201000000007', 'أهلاً');
    socket.emit('connection.update', { connection: 'open' });
    const result = await sending;
    expect(result.ok).toBe(true);
    expect(socket.sent).toHaveLength(1);
  });

  it('says why a send failed instead of dropping the message', async () => {
    const h = harness();
    await h.manager.link('clinic-1', '+201012345678');
    h.sockets[0].emit('connection.update', { connection: 'open' });
    await flush();
    h.sockets[0].failSend = 'not on WhatsApp';

    const result = await h.manager.send('clinic-1', '+201000000007', 'أهلاً');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('not on WhatsApp');
  });

  it('refuses to send when no number is linked', async () => {
    const h = harness();
    const result = await h.manager.send('clinic-1', '+201000000007', 'أهلاً');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('غير مربوط');
  });
});

describe('drops and reconnects', () => {
  it('reconnects with backoff after a network drop', async () => {
    const h = harness();
    await h.manager.link('clinic-1', '+201012345678');
    h.sockets[0].emit('connection.update', { connection: 'open' });
    await flush();

    h.sockets[0].emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 428 }, message: 'Connection Closed' } },
    });
    await flush();

    expect(h.sockets).toHaveLength(2); // the manager dialled again
    h.sockets[1].emit('connection.update', { connection: 'open' });
    await flush();
    expect((await h.manager.status('clinic-1')).status).toBe('CONNECTED');
  });

  it('stops for good when WhatsApp logs the device out, and clears the session', async () => {
    const h = harness();
    await h.manager.link('clinic-1', '+201012345678');
    h.sockets[0].emit('connection.update', { connection: 'open' });
    h.sockets[0].emit('creds.update', {}); // what Baileys does once the link is real
    await flush();
    expect(h.sessions.has('clinic-1')).toBe(true);

    h.sockets[0].emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 401 }, message: 'logged out' } },
    });
    await flush();

    const status = await h.manager.status('clinic-1');
    expect(status.status).toBe('LOGGED_OUT');
    expect(status.error).toContain('اربط الرقم');
    expect(h.sessions.has('clinic-1')).toBe(false);
    expect(h.sockets).toHaveLength(1); // no pointless retry
  });

  it('does not fight a second copy of the same session', async () => {
    const h = harness();
    await h.manager.link('clinic-1', '+201012345678');
    h.sockets[0].emit('connection.update', { connection: 'open' });
    await flush();

    h.sockets[0].emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 440 }, message: 'replaced' } },
    });
    await flush();

    expect((await h.manager.status('clinic-1')).status).toBe('FAILED');
    expect(h.sockets).toHaveLength(1);
  });
});

describe('inbound messages', () => {
  it('records a patient message against the clinic', async () => {
    const h = harness();
    await h.manager.link('clinic-1', '+201012345678');
    h.sockets[0].emit('connection.update', { connection: 'open' });
    await flush();

    h.sockets[0].emit('messages.upsert', {
      type: 'notify',
      messages: [
        { key: { id: 'MSG1', remoteJid: '201000000007@s.whatsapp.net', fromMe: false }, message: { conversation: 'عايز أغير الموعد' } },
      ],
    });
    await flush();

    expect(h.inbound).toEqual([
      { clinicId: 'clinic-1', providerMessageId: 'MSG1', fromPhone: '+201000000007', body: 'عايز أغير الموعد' },
    ]);
  });

  it('ignores groups, broadcasts and its own messages', async () => {
    const h = harness();
    await h.manager.link('clinic-1', '+201012345678');
    h.sockets[0].emit('connection.update', { connection: 'open' });
    await flush();

    h.sockets[0].emit('messages.upsert', {
      type: 'notify',
      messages: [
        { key: { id: 'G1', remoteJid: '123-456@g.us' }, message: { conversation: 'جروب' } },
        { key: { id: 'S1', remoteJid: 'status@broadcast' }, message: { conversation: 'ستوري' } },
        { key: { id: 'M1', remoteJid: '201000000007@s.whatsapp.net', fromMe: true }, message: { conversation: 'أنا' } },
      ],
    });
    await flush();

    expect(h.inbound).toEqual([]);
  });
});

describe('unlink', () => {
  it('logs the device out and forgets the session', async () => {
    const h = harness();
    await h.manager.link('clinic-1', '+201012345678');
    h.sockets[0].emit('connection.update', { connection: 'open' });
    await flush();

    await h.manager.unlink('clinic-1');

    expect(h.sockets[0].loggedOut).toBe(true);
    expect(h.sessions.has('clinic-1')).toBe(false);
    expect((await h.manager.status('clinic-1')).status).toBe('IDLE');
  });
});

describe('which provider a clinic sends with', () => {
  const sender = { sent: [] as any[], async send(clinicId: string, to: string, text: string) {
    this.sent.push({ clinicId, to, text });
    return { ok: true, id: 'wamid-9' };
  } };

  it('uses the clinic own number when that is what it chose', async () => {
    const provider = providerFor({ id: 'clinic-1', waProvider: 'BAILEYS' }, {}, sender);
    expect(provider).toBeInstanceOf(BaileysProvider);
    const outcome = await provider.send({ to: '+201000000007', kind: 'REMINDER', body: 'تذكير' });
    expect(outcome).toEqual({ status: 'SENT', provider: 'baileys', providerMessageId: 'wamid-9' });
    expect(sender.sent[0]).toEqual({ clinicId: 'clinic-1', to: '+201000000007', text: 'تذكير' });
  });

  it('reports a failed Baileys send as failed, with the reason', async () => {
    const failing = { async send() { return { ok: false, error: 'واتساب غير متصل' }; } };
    const provider = providerFor({ id: 'clinic-1', waProvider: 'BAILEYS' }, {}, failing);
    const outcome = await provider.send({ to: '+201000000007', kind: 'TEST', body: 'x' });
    expect(outcome.status).toBe('FAILED');
    expect(outcome.error).toContain('غير متصل');
  });

  it('sends through Meta when the clinic chose Meta and the server has a token', () => {
    const provider = providerFor(
      { id: 'clinic-1', waProvider: 'META', waPhoneNumberId: 'PNID-1' },
      { WA_META_TOKEN: 'token' },
    );
    expect(provider).toBeInstanceOf(MetaCloudProvider);
    expect(provider.name).toBe('meta-cloud');
  });

  it('refuses loudly when Meta is chosen but the server has no token', () => {
    const provider = providerFor({ id: 'clinic-1', waProvider: 'META', waPhoneNumberId: 'PNID-1' }, {});
    expect(provider).toBeInstanceOf(MisconfiguredProvider);
  });

  it('refuses loudly when Meta is chosen but the clinic has no number id', () => {
    const provider = providerFor(
      { id: 'clinic-1', waProvider: 'META' },
      { WA_META_TOKEN: 'token' },
    );
    expect(provider).toBeInstanceOf(MisconfiguredProvider);
  });

  it('records instead of sending when no provider is chosen', () => {
    expect(providerFor({ id: 'clinic-1', waProvider: 'NONE' })).toBeInstanceOf(DryRunProvider);
  });
});
