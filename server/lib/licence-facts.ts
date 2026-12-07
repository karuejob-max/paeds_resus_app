import { and, eq, inArray } from "drizzle-orm";
import { professionalCredentials } from "../../drizzle/schema";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Users with a verified, unexpired nursing licence on file: the first gate, ahead of any life support proof. */
export async function verifiedLicenceUserIds(db: Db, userIds: number[]): Promise<Set<number>> {
  if (userIds.length === 0) return new Set();
  const rows = await db.select({ userId: professionalCredentials.userId, expiresAt: professionalCredentials.expiresAt }).from(professionalCredentials)
    .where(and(inArray(professionalCredentials.userId, userIds), eq(professionalCredentials.credentialType, "regulatory_license"), eq(professionalCredentials.status, "verified")));
  const now = Date.now();
  return new Set(rows.filter(r => !r.expiresAt || r.expiresAt.getTime() >= now).map(r => r.userId));
}

/**
 * Who may be chosen as a unit team leader: a verified licence, or one uploaded and waiting for review (provisional).
 * Without this the ERT cannot form while the review backlog is long, because the ERT is made of the UTLs.
 * An expired, rejected or missing licence still excludes the nurse.
 */
export async function utlEligibleLicences(db: Db, userIds: number[]): Promise<{ eligible: Set<number>; provisional: Set<number> }> {
  const verified = await verifiedLicenceUserIds(db, userIds);
  if (userIds.length === 0) return { eligible: verified, provisional: new Set() };
  const pendingRows = await db.select({ userId: professionalCredentials.userId, expiresAt: professionalCredentials.expiresAt }).from(professionalCredentials)
    .where(and(inArray(professionalCredentials.userId, userIds), eq(professionalCredentials.credentialType, "regulatory_license"), eq(professionalCredentials.status, "pending")));
  const now = Date.now();
  const provisional = new Set(pendingRows.filter(r => (!r.expiresAt || r.expiresAt.getTime() >= now) && !verified.has(r.userId)).map(r => r.userId));
  return { eligible: new Set([...verified, ...provisional]), provisional };
}

export const LIFE_SUPPORT_PROOF_TYPES = ["external_aha_bls", "external_aha_acls", "paeds_resus_bls_provider", "paeds_resus_acls_provider"] as const;
