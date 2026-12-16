/**
 * The policy the lab is running under, resolved.
 *
 * Stored as AUTO | SELF | SECOND_PERSON on the clinic: AUTO means "decide from
 * how many people actually work here", which is the right default for a lab that
 * grows from one person to four without anyone visiting a settings screen.
 */
import { prisma } from '../db';
import { defaultPolicy, type AuthorisationPolicy } from './policy';

export async function resolvePolicy(clinicId: string): Promise<AuthorisationPolicy> {
  const clinic = await prisma.clinic.findUnique({
    where: { id: clinicId },
    select: { labAuthorisationPolicy: true },
  });
  const stored = clinic?.labAuthorisationPolicy ?? 'AUTO';
  if (stored === 'SELF' || stored === 'SECOND_PERSON') return stored;

  const activeUsers = await prisma.user.count({ where: { clinicId, deletedAt: null } });
  return defaultPolicy(activeUsers);
}
