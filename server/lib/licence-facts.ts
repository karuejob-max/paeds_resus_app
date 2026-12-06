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
 * Who may be chosen as a unit team leader or ERT member: licence first. A verified licence counts, one waiting for review
 * counts (provisional), and an expired one still counts because it shows the person is a nurse (expired); they are reminded
 * to renew. Only a missing, rejected or revoked licence excludes the nurse.
 */
export async function utlEligibleLicences(db: Db, userIds: number[]): Promise<{ eligible: Set<number>; provisional: Set<number>; expired: Set<number> }> {
  if (userIds.length === 0) return { eligible: new Set(), provisional: new Set(), expired: new Set() };
  const rows = await db.select({ userId: professionalCredentials.userId, status: professionalCredentials.status, expiresAt: professionalCredentials.expiresAt }).from(professionalCredentials)
    .where(and(inArray(professionalCredentials.userId, userIds), eq(professionalCredentials.credentialType, "regulatory_license"), inArray(professionalCredentials.status, ["verified", "pending"])));
  return classifyUtlLicences(rows, Date.now());
}

/** Pure classification so the rule is tested without a database. */
export function classifyUtlLicences(rows: Array<{ userId: number; status: string; expiresAt: Date | null }>, now: number) {
  const current = (r: { expiresAt: Date | null }) => !r.expiresAt || r.expiresAt.getTime() >= now;
  const verified = new Set(rows.filter(r => r.status === "verified" && current(r)).map(r => r.userId));
  const provisional = new Set(rows.filter(r => r.status === "pending" && current(r) && !verified.has(r.userId)).map(r => r.userId));
  const expired = new Set(rows.filter(r => !current(r) && !verified.has(r.userId) && !provisional.has(r.userId)).map(r => r.userId));
  return { eligible: new Set([...verified, ...provisional, ...expired]), provisional, expired };
}

export const LIFE_SUPPORT_PROOF_TYPES = ["external_aha_bls", "external_aha_acls", "paeds_resus_bls_provider", "paeds_resus_acls_provider"] as const;

/**
 * Reviewers may verify an expired nursing licence: it still proves the person is a nurse, and renewals can take longer than
 * usual (the usual renewal reminders keep running). Certificates (BLS/ACLS/PALS/NRP) must still be current.
 */
export function expiredCredentialBlocksVerification(credentialType: string, expiresAt: Date | null, now: Date = new Date()): boolean {
  if (!expiresAt || expiresAt > now) return false;
  return credentialType !== "regulatory_license";
}
