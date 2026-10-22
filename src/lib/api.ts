/** Shared API helpers: typed errors + tenant-scoped helpers. */
import { NextResponse } from 'next/server';
import { prisma } from './db';

export function bad(message: string, status = 400): Response {
  return NextResponse.json({ error: message }, { status });
}

export const ok = (data: unknown) => NextResponse.json(data);

/** Every list query goes through here — tenant isolation is non-negotiable. */
export function tenantScope(clinicId: string) {
  return { where: { clinicId } };
}

export async function clinicOf(clinicId: string) {
  return prisma.clinic.findUnique({ where: { id: clinicId } });
}
