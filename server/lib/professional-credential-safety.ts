import { TRPCError } from "@trpc/server";
import { and, desc, eq } from "drizzle-orm";
import { professionalCredentials, providerProfiles } from "../../drizzle/schema";
import type { getDb } from "../db";

type DbClient = NonNullable<Awaited<ReturnType<typeof getDb>>>;

type ClinicalLicenceRow = {
  status: string;
  jurisdiction: string | null;
  credentialNumber: string | null;
  issuedAt: Date | null;
  expiresAt: Date | null;
  evidenceKey: string | null;
};

export type ClinicalLicenceDecision =
  | { allowed: true; reason: null; expired?: boolean }
  | {
      allowed: false;
      reason:
        | "missing"
        | "unverified"
        | "missing_evidence"
        | "missing_jurisdiction"
        | "missing_number"
        | "missing_dates"
        | "future_issue_date"
        | "legacy_profile";
    };

/**
 * ERT is a patient-safety responsibility, not merely an institutional role.
 * A provider may accept/use a clinical duty only with one verified regulatory
 * licence carrying a number, issue date and Valid until. An expired licence
 * still proves the person is a nurse, and renewals can take longer than
 * usual, so it is accepted (flagged expired) and the usual renewal reminders
 * keep running. A missing, unverified or rejected licence is still refused.
 */
export function evaluateClinicalLicenceRows(
  rows: ClinicalLicenceRow[],
  now: Date = new Date(),
): ClinicalLicenceDecision {
  if (rows.length === 0) return { allowed: false, reason: "missing" };

  const verified = rows.find(row => row.status === "verified");
  if (!verified) return { allowed: false, reason: "unverified" };
  if (!verified.evidenceKey) return { allowed: false, reason: "missing_evidence" };
  if (!verified.jurisdiction?.trim()) return { allowed: false, reason: "missing_jurisdiction" };
  if (!verified.credentialNumber?.trim()) {
    return { allowed: false, reason: "missing_number" };
  }
  if (!verified.issuedAt || !verified.expiresAt) {
    return { allowed: false, reason: "missing_dates" };
  }
  if (verified.issuedAt.getTime() > now.getTime()) {
    return { allowed: false, reason: "future_issue_date" };
  }
  if (verified.expiresAt.getTime() <= now.getTime()) {
    return { allowed: true, reason: null, expired: true };
  }
  return { allowed: true, reason: null };
}

export function clinicalLicenceBlockMessage(reason: Exclude<ClinicalLicenceDecision, { allowed: true }>["reason"]): string {
  switch (reason) {
    case "missing":
      return "Add your regulatory Licence number and evidence under Professional Credentials before accepting an ERT clinical responsibility.";
    case "legacy_profile":
      return "Your licence number is stored in your older profile record, but ERCo acceptance requires a verified regulatory licence with evidence under Professional Credentials. Open Professional Credentials and submit the licence there.";
    case "unverified":
      return "Your regulatory licence must be verified under Professional Credentials before accepting an ERT clinical responsibility.";
    case "missing_evidence":
      return "Attach regulatory licence evidence under Professional Credentials before accepting an ERT clinical responsibility.";
    case "missing_jurisdiction":
      return "Add the licence jurisdiction under Professional Credentials before accepting an ERT clinical responsibility.";
    case "missing_number":
      return "Your verified regulatory licence must include a Licence number before accepting an ERT clinical responsibility.";
    case "missing_dates":
      return "Add both Issue date and Valid until to your regulatory licence before accepting an ERT clinical responsibility.";
    case "future_issue_date":
      return "Your licence Issue date cannot be in the future. Correct it under Professional Credentials before accepting an ERT clinical responsibility.";
  }
}

export async function getClinicalLicenceDecision(
  db: DbClient,
  userId: number,
  now: Date = new Date(),
): Promise<ClinicalLicenceDecision> {
  const rows = await db
    .select({
      status: professionalCredentials.status,
      jurisdiction: professionalCredentials.jurisdiction,
      credentialNumber: professionalCredentials.credentialNumber,
      issuedAt: professionalCredentials.issuedAt,
      expiresAt: professionalCredentials.expiresAt,
      evidenceKey: professionalCredentials.evidenceKey,
    })
    .from(professionalCredentials)
    .where(
      and(
        eq(professionalCredentials.userId, userId),
        eq(professionalCredentials.credentialType, "regulatory_license"),
      ),
    )
    .orderBy(desc(professionalCredentials.updatedAt));
  const decision = evaluateClinicalLicenceRows(rows, now);
  if (decision.reason === "missing") {
    const [profile] = await db
      .select({ licenseNumber: providerProfiles.licenseNumber })
      .from(providerProfiles)
      .where(eq(providerProfiles.userId, userId))
      .limit(1);
    if (profile?.licenseNumber?.trim()) return { allowed: false, reason: "legacy_profile" };
  }
  return decision;
}

export async function assertCurrentClinicalLicence(
  db: DbClient,
  userId: number,
  now: Date = new Date(),
): Promise<void> {
  const decision = await getClinicalLicenceDecision(db, userId, now);
  if (!decision.allowed) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: clinicalLicenceBlockMessage(decision.reason),
    });
  }
}
