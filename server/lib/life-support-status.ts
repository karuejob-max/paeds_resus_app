import { and, eq, inArray } from "drizzle-orm";
import { certificates, professionalCredentials } from "../../drizzle/schema";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export interface LifeSupportStatus {
  /** Current BLS: a Paeds Resus Provider certificate or a verified AHA eCard that has not expired. */
  bls: boolean;
  acls: boolean;
  /** Any current life support evidence (BLS, ACLS, PALS, NRP, cognitive or simulation stages included). */
  anyCurrent: boolean;
  /** Has life support evidence but all of it has expired. */
  expiredOnly: boolean;
  /** Phase 2 (simulation) completed. */
  phase2: boolean;
}

const BLS_CERT = ["bls", "paeds_resus_bls_provider"];
const ACLS_CERT = ["acls", "paeds_resus_acls_provider"];
const OTHER_FINAL_CERT = ["pals", "nrp", "paeds_resus_pals_provider", "paeds_resus_nrp_provider"];
const PHASE2_CERT = ["paeds_resus_phase2", "paeds_resus_acls_phase2", "paeds_resus_pals_phase2", "paeds_resus_nrp_phase2"];
const BLS_CRED = ["paeds_resus_bls_provider", "external_aha_bls"];
const ACLS_CRED = ["paeds_resus_acls_provider", "external_aha_acls"];
const ANY_CRED = ["paeds_resus_bls_cognitive", "paeds_resus_bls_simulation", "paeds_resus_bls_provider", "paeds_resus_acls_provider", "paeds_resus_pals_provider", "paeds_resus_nrp_provider", "external_aha_bls", "external_aha_acls", "external_aha_pals", "external_aha_nrp", "external_aha_other"];

/**
 * One definition of "has life support" for every report, so the dashboard, the cohort PDF, the executive report and
 * the readiness brief can never show different numbers for the same people. A final Paeds Resus Provider
 * certificate carries the same weight as a verified AHA eCard. Expiry is respected; nothing is inferred.
 */
export async function loadLifeSupportStatus(db: Db, userIds: number[], now = Date.now()): Promise<Map<number, LifeSupportStatus>> {
  const out = new Map<number, LifeSupportStatus>();
  if (userIds.length === 0) return out;
  const get = (id: number) => out.get(id) ?? out.set(id, { bls: false, acls: false, anyCurrent: false, expiredOnly: false, phase2: false }).get(id)!;
  const expired = new Set<number>();
  const current = (d: Date | null) => !d || d.getTime() > now;

  const certs = await db.select({ userId: certificates.userId, type: certificates.programType, expiry: certificates.expiryDate }).from(certificates)
    .where(and(inArray(certificates.userId, userIds), inArray(certificates.programType, [...BLS_CERT, ...ACLS_CERT, ...OTHER_FINAL_CERT, ...PHASE2_CERT] as never[])));
  for (const c of certs) {
    const s = get(c.userId);
    if (PHASE2_CERT.includes(c.type)) { s.phase2 = true; continue; }
    if (!current(c.expiry)) { expired.add(c.userId); continue; }
    s.anyCurrent = true;
    if (BLS_CERT.includes(c.type)) s.bls = true;
    if (ACLS_CERT.includes(c.type)) s.acls = true;
  }
  const creds = await db.select({ userId: professionalCredentials.userId, type: professionalCredentials.credentialType, expiry: professionalCredentials.expiresAt }).from(professionalCredentials)
    .where(and(inArray(professionalCredentials.userId, userIds), eq(professionalCredentials.status, "verified")));
  for (const c of creds) {
    const s = get(c.userId);
    if (c.type === "paeds_resus_phase2") { s.phase2 = true; continue; }
    if (!ANY_CRED.includes(c.type)) continue;
    if (!current(c.expiry)) { expired.add(c.userId); continue; }
    s.anyCurrent = true;
    if (BLS_CRED.includes(c.type)) s.bls = true;
    if (ACLS_CRED.includes(c.type)) s.acls = true;
  }
  for (const id of expired) { const s = get(id); if (!s.anyCurrent) s.expiredOnly = true; }
  return out;
}
