import { requiredKesForPayments } from "../../shared/service-pricing";
import { loadPriceRows } from "./service-pricing";
import { and, desc, eq, gt, inArray, isNull, ne, or } from "drizzle-orm";
import {
  ahaAccessGrants,
  globalEntitlementRedemptions,
  enrollments,
  modules,
  ilsCredentialRequests,
  nerpOfferEnrollments,
  payments,
  professionalCredentials,
  userProgress,
} from "../../drizzle/schema";
import { getDb } from "../db";
import {
  getIerpInternProfile,
  getIerpInternProfileAccessMessage,
  getIerpInternProfileState,
  getIerpPaymentAccessForUser,
  isIerpInternProfileReady,
} from "./ierp-program-state";
import { isMissingTableError } from "./is-missing-db-table";
import {
  AHA_PROGRAM_TYPES,
  AHA_PROGRAM_LABELS,
  INDEPENDENT_AHA_PATHWAY_LABEL,
  getIndependentAhaPriceKes,
  type AhaProgramType,
} from "../../shared/aha-pathways";
import { hasConfirmedNerpPayment } from "./nerp-offer";
import { hasPaidIlsProgramEnrollment } from "./ilsp-provider-path";
import { hasCompletedBundlePayment } from "./aha-bundle";
import { codeReadyOpened } from "./code-ready-access";
import { completeFourBlockReason, ensureCompleteFourEnrollment } from "./complete-four";

export type AhaAccessPathway =
  | "nerp"
  | "ierp"
  | "ilsp"
  | "independent"
  | "complete_four"
  | "code_ready"
  | "admin_grant";

export type AhaAccessDecision =
  | {
      allowed: true;
      pathway: AhaAccessPathway;
      message: string;
    }
  | {
      allowed: false;
      pathway: null;
      message: string;
    };

export type AhaAccessDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export type AhaAccessMode = "read" | "write";

function allowed(pathway: AhaAccessPathway, message: string): AhaAccessDecision {
  return { allowed: true, pathway, message };
}

function blocked(message: string): AhaAccessDecision {
  return { allowed: false, pathway: null, message };
}

export function isAhaProgramType(value: string | null | undefined): value is AhaProgramType {
  return value != null && (AHA_PROGRAM_TYPES as readonly string[]).includes(value);
}

export function isCurrentNckLicence(credential: {
  issuer?: string | null;
  jurisdiction?: string | null;
  credentialNumber?: string | null;
  issuedAt?: Date | null;
  expiresAt?: Date | null;
  status?: string | null;
}, now: Date = new Date()): boolean {
  if (credential.status !== "verified" || !credential.credentialNumber?.trim()) return false;
  const issuer = `${credential.issuer ?? ""} ${credential.jurisdiction ?? ""}`.toLowerCase();
  if (!issuer.includes("nck") && !issuer.includes("nursing council of kenya")) return false;
  return !credential.expiresAt || credential.expiresAt.getTime() > now.getTime();
}

export type NerpCredentialState =
  | "missing"
  | "needs_update"
  | "pending_review"
  | "verified"
  | "expired"
  | "rejected"
  | "revoked";

export function getNerpCredentialState(
  credential: {
    issuer?: string | null;
    jurisdiction?: string | null;
    credentialNumber?: string | null;
    expiresAt?: Date | null;
    evidenceKey?: string | null;
    status?: string | null;
  } | null | undefined,
  now: Date = new Date(),
): NerpCredentialState {
  if (!credential) return "missing";
  if (credential.status === "rejected") return "rejected";
  if (credential.status === "revoked") return "revoked";
  const identity = `${credential.issuer ?? ""} ${credential.jurisdiction ?? ""}`.toLowerCase();
  const isNck = identity.includes("nck") || identity.includes("nursing council of kenya");
  if (!isNck || !credential.credentialNumber?.trim() || !credential.evidenceKey) {
    return "needs_update";
  }
  if (credential.expiresAt && credential.expiresAt.getTime() <= now.getTime()) {
    return "expired";
  }
  if (credential.status === "pending") return "pending_review";
  if (credential.status === "verified") return "verified";
  return "needs_update";
}

export function canStartNerpWithCredential(state: NerpCredentialState): boolean {
  // Licence first: a submitted licence proves the learner is a nurse. An expired one still does (the learner is reminded
  // to renew). Nothing submitted, rejected, revoked or incomplete evidence does not.
  return state === "pending_review" || state === "verified" || state === "expired";
}

export function isActiveGrant(grant: {
  programType?: string | null;
  revokedAt?: Date | null;
  expiresAt?: Date | null;
}, programType: AhaProgramType, now: Date = new Date()): boolean {
  return (
    !grant.revokedAt &&
    (!grant.expiresAt || grant.expiresAt.getTime() > now.getTime()) &&
    (!grant.programType || grant.programType === programType)
  );
}

async function hasRedeemedGlobalAccessCode(
  db: AhaAccessDb,
  userId: number,
  programType: AhaProgramType,
): Promise<boolean> {
  try {
    const rows = await db
      .select({ id: globalEntitlementRedemptions.id })
      .from(globalEntitlementRedemptions)
      .where(
        and(
          eq(globalEntitlementRedemptions.redeemedByUserId, userId),
          eq(globalEntitlementRedemptions.programType, programType),
        ),
      )
      .limit(1);
    return rows.length > 0;
  } catch (error) {
    if (isMissingTableError(error, "globalEntitlementRedemptions")) return false;
    throw error;
  }
}

async function hasActiveAdminGrant(
  db: AhaAccessDb,
  userId: number,
  programType: AhaProgramType,
  now: Date,
): Promise<boolean> {
  try {
    const rows = await db
      .select({
        programType: ahaAccessGrants.programType,
        revokedAt: ahaAccessGrants.revokedAt,
        expiresAt: ahaAccessGrants.expiresAt,
      })
      .from(ahaAccessGrants)
      .where(
        and(
          eq(ahaAccessGrants.userId, userId),
          isNull(ahaAccessGrants.revokedAt),
          or(isNull(ahaAccessGrants.expiresAt), gt(ahaAccessGrants.expiresAt, now)),
          or(isNull(ahaAccessGrants.programType), eq(ahaAccessGrants.programType, programType)),
        ),
      )
      .limit(1);
    return rows.some((row) => isActiveGrant(row, programType, now));
  } catch (error) {
    if (isMissingTableError(error, "ahaAccessGrants")) return false;
    throw error;
  }
}

export async function hasVerifiedNckLicence(db: AhaAccessDb, userId: number, now: Date = new Date()): Promise<boolean> {
  const rows = await db
    .select({
      issuer: professionalCredentials.issuer,
      jurisdiction: professionalCredentials.jurisdiction,
      credentialNumber: professionalCredentials.credentialNumber,
      expiresAt: professionalCredentials.expiresAt,
      status: professionalCredentials.status,
    })
    .from(professionalCredentials)
    .where(
      and(
        eq(professionalCredentials.userId, userId),
        eq(professionalCredentials.credentialType, "regulatory_license"),
        eq(professionalCredentials.status, "verified"),
      ),
    );
  return rows.some((row) => isCurrentNckLicence(row, now));
}

/** NERP (confirmed payment, licence acceptable) or IERP (first instalment paid, intern profile ready). */
export async function isCompleteFourMember(db: AhaAccessDb, userId: number, now: Date = new Date()): Promise<boolean> {
  if (await hasNerpPathway(db, userId)) {
    const state = await getNerpCredentialStateForAccess(db, userId, now);
    if (canStartNerpWithCredential(state)) return true;
  }
  if (await hasActiveIerpMember(db, userId)) return true;
  // Code Ready learners earn the same colleague bonus once they have paid their first step.
  return (await codeReadyOpened(db, userId)).paidKes > 0;
}

async function hasActiveIerpMember(db: AhaAccessDb, userId: number): Promise<boolean> {
  const ierpPayment = await getIerpPaymentAccessForUser(db, userId);
  if (!ierpPayment || ierpPayment.cognitiveAccessLocked) return false;
  const profile = await getIerpInternProfile(db, userId);
  const state = getIerpInternProfileState(profile);
  return state !== "rejected" && state !== "revoked" && isIerpInternProfileReady(profile);
}

async function hasNerpPathway(db: AhaAccessDb, userId: number): Promise<boolean> {
  const rows = await db
    .select({
      status: nerpOfferEnrollments.status,
      amountPaidKes: nerpOfferEnrollments.amountPaidKes,
      entitlementId: nerpOfferEnrollments.entitlementId,
    })
    .from(nerpOfferEnrollments)
    .where(
      and(
        eq(nerpOfferEnrollments.userId, userId),
        inArray(nerpOfferEnrollments.status, ["active", "completed"]),
      ),
    )
    .limit(1);
  return rows.some((row) => hasConfirmedNerpPayment(row));
}

async function getNerpCredentialStateForAccess(
  db: AhaAccessDb,
  userId: number,
  now: Date,
): Promise<NerpCredentialState> {
  const rows = await db
    .select({
      issuer: professionalCredentials.issuer,
      jurisdiction: professionalCredentials.jurisdiction,
      credentialNumber: professionalCredentials.credentialNumber,
      expiresAt: professionalCredentials.expiresAt,
      evidenceKey: professionalCredentials.evidenceKey,
      status: professionalCredentials.status,
    })
    .from(professionalCredentials)
    .where(
      and(
        eq(professionalCredentials.userId, userId),
        eq(professionalCredentials.credentialType, "regulatory_license"),
      ),
    )
    .orderBy(desc(professionalCredentials.updatedAt))
    .limit(1);
  return getNerpCredentialState(rows[0], now);
}

function nerpAccessBlockMessage(state: NerpCredentialState): string {
  if (state === "rejected") {
    return "Your submitted NCK licence was rejected. Review Professional Credentials for the specific reason and correction required.";
  }
  if (state === "revoked") {
    return "Your NCK licence is revoked. Review Professional Credentials before continuing.";
  }
  if (state === "expired") {
    return "Your NCK licence is expired. Update Professional Credentials before continuing.";
  }
  return "Submit complete Nursing Council of Kenya licence evidence and a licence number before continuing NERP.";
}

export function getIlspCredentialTypesForProgramType(
  programType: AhaProgramType
): Array<"bls" | "acls" | "bls_acls"> {
  if (programType === "bls") return ["bls", "bls_acls"];
  if (programType === "acls") return ["acls", "bls_acls"];
  return [];
}

async function hasIlspPathway(
  db: AhaAccessDb,
  userId: number,
  programType: AhaProgramType,
): Promise<boolean> {
  const credentialTypes = getIlspCredentialTypesForProgramType(programType);
  if (credentialTypes.length === 0) return false;
  const rows = await db
    .select({ id: ilsCredentialRequests.id })
    .from(ilsCredentialRequests)
    .where(
      and(
        eq(ilsCredentialRequests.userId, userId),
        inArray(ilsCredentialRequests.credentialType, credentialTypes),
        eq(ilsCredentialRequests.status, "approved"),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function hasCompletedBlsCognitive(db: AhaAccessDb, userId: number): Promise<boolean> {
  const rows = await db
    .select({ cognitiveModulesComplete: enrollments.cognitiveModulesComplete })
    .from(enrollments)
    .where(and(
      eq(enrollments.userId, userId),
      eq(enrollments.programType, "bls"),
      eq(enrollments.cognitiveModulesComplete, true),
    ))
    .limit(1);
  // This flag is durable clinical evidence that the cognitive refresh was
  // completed. Enrollment cancellation controls entitlement/lifecycle; it does
  // not erase verified completion evidence. ACLS payment and access are still
  // checked separately below by the caller.
  if (rows.some((row) => row.cognitiveModulesComplete === true)) return true;

  // Some older Code Ready learners have every BLS module marked complete in
  // userProgress, but their enrollment completion flag was never backfilled.
  // Verify the evidence rather than treating payment or a dashboard label as
  // a prerequisite bypass.
  const learnerEnrollments = await db
    .select({ id: enrollments.id, courseId: enrollments.courseId, enrollmentStatus: enrollments.enrollmentStatus })
    .from(enrollments)
    .where(and(
      eq(enrollments.userId, userId),
      eq(enrollments.programType, "bls"),
    ));

  for (const enrollment of learnerEnrollments) {
    if (enrollment.enrollmentStatus === "cancelled") continue;
    if (!enrollment.courseId) continue;
    const moduleRows = await db
      .select({ id: modules.id })
      .from(modules)
      .where(eq(modules.courseId, enrollment.courseId));
    if (moduleRows.length === 0) continue;
    const completedRows = await db
      .select({ moduleId: userProgress.moduleId })
      .from(userProgress)
      .where(and(
        eq(userProgress.enrollmentId, enrollment.id),
        eq(userProgress.status, "completed"),
      ));
    const completed = new Set(completedRows.map((row) => row.moduleId));
    if (moduleRows.every((module) => completed.has(module.id))) return true;
  }

  return false;
}

/** Existing cognitive completion is a review entitlement, even if the original
 * cohort/payment route is no longer available. It must not unlock a new course
 * for an uncompleted learner, but it must keep completed coursework readable. */
async function hasCompletedAhaEnrollment(
  db: AhaAccessDb,
  userId: number,
  programType: AhaProgramType,
): Promise<boolean> {
  const rows = await db
    .select({ cognitiveModulesComplete: enrollments.cognitiveModulesComplete })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.userId, userId),
        eq(enrollments.programType, programType),
        eq(enrollments.cognitiveModulesComplete, true),
        ne(enrollments.enrollmentStatus, "cancelled"),
      ),
    )
    .limit(1);
  return Boolean(rows[0]?.cognitiveModulesComplete);
}

async function hasIndependentPayment(
  db: AhaAccessDb,
  userId: number,
  programType: AhaProgramType,
): Promise<boolean> {
  if (getIndependentAhaPriceKes(programType) == null) return false;
  const enrollmentRows = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.userId, userId),
        eq(enrollments.programType, programType),
        eq(enrollments.enrollmentStatus, "active"),
      ),
    );
  if (!enrollmentRows.length) return false;
  const enrollmentIds = enrollmentRows.map((row) => row.id);
  const paymentRows = await db
    .select({ amount: payments.amount, createdAt: payments.createdAt, bundleCode: payments.bundleCode })
    .from(payments)
    .where(
      and(
        eq(payments.userId, userId),
        inArray(payments.enrollmentId, enrollmentIds),
        eq(payments.status, "completed"),
      ),
    );
  const paidKes = paymentRows.reduce((total, row) => total + Number(row.amount ?? 0), 0);
  // The price that applied when the learner first paid, so an offer price keeps working after the offer ends.
  const requiredKes = requiredKesForPayments(programType, await loadPriceRows(db as never), paymentRows);
  return requiredKes != null && paidKes >= requiredKes;
}

/**
 * The one server-side entitlement decision for every AHA cognitive path.
 * Existing progress is preserved, but it cannot be read or continued without
 * a cohort, an approved ILSP add-on, full independent payment, or an audited
 * administrator grant.
 */
export async function getAhaAccessDecision(
  db: AhaAccessDb,
  userId: number,
  programType: string,
  now: Date = new Date(),
  mode: AhaAccessMode = "write",
): Promise<AhaAccessDecision> {
  if (!isAhaProgramType(programType)) {
    return blocked("This course is not an AHA programme supported by the access gate.");
  }

  // Preserve access to completed coursework for review and certificate recovery.
  // This is deliberately read/review access only: incomplete learners still
  // require an approved pathway, grant, or completed independent payment below.
  if (mode === "read" && await hasCompletedAhaEnrollment(db, userId, programType)) {
    return allowed("independent", "Access granted to review your completed coursework.");
  }

  // Previous BLS certification never bypasses the platform BLS refresh.
  // ACLS learners must complete the current BLS cognitive modules first.
  if (programType === "acls" && !(await hasCompletedBlsCognitive(db, userId))) {
    return blocked("Complete the BLS cognitive refresh on this platform before starting ACLS.");
  }

  if (await hasActiveAdminGrant(db, userId, programType, now)) {
    return allowed("admin_grant", "Access granted by an authorised Paeds Resus administrator.");
  }

  if (await hasRedeemedGlobalAccessCode(db, userId, programType)) {
    return allowed("admin_grant", "Access granted through a Paeds Resus access code.");
  }

  let ierpBlockMessage: string | null = null;
  if (programType === "bls" || programType === "acls") {
    const ierpPayment = await getIerpPaymentAccessForUser(db, userId);
    if (ierpPayment) {
      const internProfile = await getIerpInternProfile(db, userId);
      const internProfileState = getIerpInternProfileState(internProfile);
      if (internProfileState === "rejected" || internProfileState === "revoked") {
        ierpBlockMessage = getIerpInternProfileAccessMessage(internProfile);
      } else if (!isIerpInternProfileReady(internProfile)) {
        ierpBlockMessage = getIerpInternProfileAccessMessage(internProfile);
      } else if (!ierpPayment.cognitiveAccessLocked) {
        return allowed(
          "ierp",
          internProfileState === "pending_review"
            ? "Access granted through IERP while intern evidence is under review."
            : "Access granted through the IERP pathway.",
        );
      } else {
        ierpBlockMessage = "IERP cognitive access opens once your first instalment (from KES 2,500) is paid.";
      }
    }
  }

  if (await hasNerpPathway(db, userId)) {
    const nerpCredentialState = await getNerpCredentialStateForAccess(db, userId, now);
    if ((programType === "bls" || programType === "acls") && canStartNerpWithCredential(nerpCredentialState)) {
      return allowed(
        "nerp",
        nerpCredentialState === "pending_review"
          ? "Access granted through NERP while NCK evidence is under review."
          : nerpCredentialState === "expired"
            ? "Access granted through NERP. Your NCK licence has expired: please renew it in Professional Credentials."
            : "Access granted through the NERP pathway.",
      );
    }
    if (nerpCredentialState === "rejected" || nerpCredentialState === "revoked") {
      return blocked(nerpAccessBlockMessage(nerpCredentialState));
    }
  }

  // ILSP providers use the same BLS -> ACLS pathway as everyone else; the institution has paid.
  if ((programType === "bls" || programType === "acls") && (await hasPaidIlsProgramEnrollment(db, userId))) {
    return allowed("ilsp", "Access granted through your institution's ILSP enrolment.");
  }

  if (await hasIlspPathway(db, userId, programType)) {
    return allowed("ilsp", "Access granted through the approved ILSP AHA pathway.");
  }

  if (await hasIndependentPayment(db, userId, programType)) {
    return allowed("independent", `Access granted through the ${INDEPENDENT_AHA_PATHWAY_LABEL}.`);
  }

  // BLS + ACLS combo: paid once up front. ACLS still needs the BLS cognitive modules (checked above).
  if ((programType === "bls" || programType === "acls") && (await hasCompletedBundlePayment(db, userId))) {
    return allowed("independent", `Access granted through the ${INDEPENDENT_AHA_PATHWAY_LABEL} BLS + ACLS combo.`);
  }

  // Code Ready: the first step opens BLS, the second opens ACLS. Checked after every other route, so the
  // "code_ready" pathway means it is the learner's only one.
  if (programType === "bls" || programType === "acls") {
    const { features } = await codeReadyOpened(db, userId);
    if (features.includes(programType === "bls" ? "bls_coursework" : "acls_coursework")) {
      return allowed("code_ready", "Access granted through Code Ready.");
    }
  }

  // The Complete Four: NERP and IERP members also get PALS then NRP, opened in sequence.
  if (programType === "pals" || programType === "nrp") {
    if (await isCompleteFourMember(db, userId, now)) {
      const reason = await completeFourBlockReason(db, userId, programType);
      if (reason) return blocked(reason);
      await ensureCompleteFourEnrollment(db, userId, programType);
      return allowed("complete_four", `Access granted through your Complete Four enrolment (${programType.toUpperCase()}).`);
    }
  }

  const label = AHA_PROGRAM_LABELS[programType];
  const price = getIndependentAhaPriceKes(programType);
  const priceMessage = price ? ` Complete the KES ${price.toLocaleString()} ${label} payment.` : "";
  if (ierpBlockMessage && (programType === "bls" || programType === "acls")) {
    return blocked(`${ierpBlockMessage} You may instead choose NERP, ILSP, an administrator grant, or the ${INDEPENDENT_AHA_PATHWAY_LABEL}.${priceMessage}`);
  }
  if (programType === "bls" || programType === "acls") {
    return blocked(`Choose NERP, IERP, ILSP, or the ${INDEPENDENT_AHA_PATHWAY_LABEL}.${priceMessage}`);
  }
  return blocked(`Choose an approved cohort, ILSP route, admin grant, or the ${INDEPENDENT_AHA_PATHWAY_LABEL}.${priceMessage}`);
}

export async function assertAhaAccess(
  db: AhaAccessDb,
  userId: number,
  programType: string,
  mode: AhaAccessMode = "write",
): Promise<AhaAccessDecision & { allowed: true }> {
  const decision = await getAhaAccessDecision(db, userId, programType, new Date(), mode);
  if (!decision.allowed) {
    const { TRPCError } = await import("@trpc/server");
    throw new TRPCError({ code: "FORBIDDEN", message: decision.message });
  }
  return decision;
}
