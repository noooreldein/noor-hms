/**
 * What the settings screen shows about the link: connecting, connected, or why
 * it dropped. The status lives in the database so a restart, a second worker or
 * a page reload all read the same answer, and the clinic row is kept in step
 * (waConnectedAt is set only while the socket is actually open).
 */
import { prisma } from '../db';

export type LinkStatus = 'IDLE' | 'PAIRING' | 'CONNECTED' | 'RECONNECTING' | 'LOGGED_OUT' | 'FAILED';

export interface LinkRecord {
  status: LinkStatus;
  phone: string | null;
  pairingCode: string | null;
  qr: string | null;
  error: string | null;
}

export interface LinkStore {
  read(clinicId: string): Promise<LinkRecord | null>;
  write(clinicId: string, patch: Partial<LinkRecord>): Promise<void>;
}

export class PrismaLinkStore implements LinkStore {
  async read(clinicId: string): Promise<LinkRecord | null> {
    const row = await prisma.whatsAppLink.findUnique({ where: { clinicId } });
    if (!row) return null;
    return {
      status: row.status as LinkStatus,
      phone: row.phone,
      pairingCode: row.pairingCode,
      qr: row.qr,
      error: row.error,
    };
  }

  async write(clinicId: string, patch: Partial<LinkRecord>): Promise<void> {
    const data = {
      ...(patch.status !== undefined && { status: patch.status }),
      ...(patch.phone !== undefined && { phone: patch.phone }),
      ...(patch.pairingCode !== undefined && { pairingCode: patch.pairingCode }),
      ...(patch.qr !== undefined && { qr: patch.qr }),
      ...(patch.error !== undefined && { error: patch.error }),
    };
    await prisma.whatsAppLink.upsert({
      where: { clinicId },
      create: { clinicId, ...data },
      update: data,
    });

    // The clinic row is the badge every other screen reads: connected only while
    // the socket is open, with the last failure kept for the desk to see.
    const clinic = {
      ...(patch.status === 'CONNECTED' && { waConnectedAt: new Date() }),
      ...(patch.status && patch.status !== 'CONNECTED' && { waConnectedAt: null }),
      ...(patch.status === 'CONNECTED' && { waLastError: null }),
      ...(patch.error !== undefined && { waLastError: patch.error }),
      ...(patch.phone && patch.status === 'CONNECTED' && { waPhone: patch.phone }),
    };
    if (Object.keys(clinic).length === 0) return;
    await prisma.clinic.update({ where: { id: clinicId }, data: clinic }).catch(() => {
      // a clinic deleted mid-link is not an error worth failing the socket over
    });
  }
}
