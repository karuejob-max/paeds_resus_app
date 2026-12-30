import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  certificates,
  codeReadyEnrollments,
  codeReadyPaymentEntries,
  enrollments,
  externalTrainingCompletions,
  ierpProgramEnrollments,
  nerpOfferEnrollments,
} from "../../drizzle/schema";

type Db = any;

export type CodeReadyReconciliationStatus =
  | "clear"
  | "completion_access_overlap"
  | "legacy_review"
  | "payment_mismatch"
  | "manual_reconciliation_required";

export type CodeReadyReconciliation = {
  status: CodeReadyReconciliationStatus;
  paymentAllowed: boolean;
  financiallyAmbiguous: boolean;
  reasons: string[];
  sources: {
    hasCodeReadyEnrollment: boolean;
    codeReadyPaidKes: number;
    paymentLedgerKes: number;
    activeNerp: boolean;
    activeIerp: boolean;
    movedFrom: string | null;
    directCourseEvidence: { bls: number; acls: number };
    externalEvidence: { bls: number; acls: number };
    certificates: { bls: number; acls: number };
  };
};

/**
 * Read-only projection of the learner's commercial and training history.
 * It deliberately does not decide that standalone training is Code Ready payment.
 * Only financially ambiguous conditions pause new Code Ready payment.
 */
export async function readCodeReadyReconciliation(db: Db, userId: number): Promise<CodeReadyReconciliation> {
  const [enrolment] = await db.select().from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, userId)).limit(1);
  const ledger = await db.select({ amountKes: codeReadyPaymentEntries.amountKes })
    .from(codeReadyPaymentEntries)
    .where(eq(codeReadyPaymentEntries.userId, userId));
  const paymentLedgerKes = ledger.reduce((sum: number, entry: { amountKes: number }) => sum + Number(entry.amountKes || 0), 0);

  const [nerp] = await db.select({ id: nerpOfferEnrollments.id }).from(nerpOfferEnrollments)
    .where(and(eq(nerpOfferEnrollments.userId, userId), inArray(nerpOfferEnrollments.status, ["active", "completed"]))).limit(1);
  const [ierp] = await db.select({ id: ierpProgramEnrollments.id }).from(ierpProgramEnrollments)
    .where(and(eq(ierpProgramEnrollments.userId, userId), inArray(ierpProgramEnrollments.lifecycleStatus, ["active", "completed"]))).limit(1);

  const direct = await db.select({ programType: enrollments.programType }).from(enrollments)
    .where(and(eq(enrollments.userId, userId), eq(enrollments.enrollmentStatus, "active"), inArray(enrollments.programType, ["bls", "acls"])));
  const external = await db.select({ courseProgramType: externalTrainingCompletions.courseProgramType }).from(externalTrainingCompletions)
    .where(and(eq(externalTrainingCompletions.userId, userId), inArray(externalTrainingCompletions.courseProgramType, ["bls", "acls"]), isNull(externalTrainingCompletions.revokedAt)));
  const certificateRows = await db.select({ programType: certificates.programType }).from(certificates)
    .where(and(eq(certificates.userId, userId), inArray(certificates.programType, ["bls", "acls", "paeds_resus_bls_provider", "paeds_resus_acls_provider"])));

  const count = (rows: Array<{ programType?: string; courseProgramType?: string }>, names: string[]) => rows.filter(row => names.includes(String(row.programType ?? row.courseProgramType))).length;
  const directCourseEvidence = { bls: count(direct, ["bls"]), acls: count(direct, ["acls"]) };
  const externalEvidence = { bls: count(external, ["bls"]), acls: count(external, ["acls"]) };
  const certificateEvidence = {
    bls: count(certificateRows, ["bls", "paeds_resus_bls_provider"]),
    acls: count(certificateRows, ["acls", "paeds_resus_acls_provider"]),
  };

  const reasons: string[] = [];
  const paymentMismatch = !!enrolment && paymentLedgerKes !== Number(enrolment.paidKes || 0);
  const legacyAmbiguous = !!enrolment?.movedAt && !enrolment.movedFrom;
  const overlappingLegacy = !!nerp && !!ierp;
  const hasSeparateEvidence = directCourseEvidence.bls + directCourseEvidence.acls + externalEvidence.bls + externalEvidence.acls + certificateEvidence.bls + certificateEvidence.acls > 0;

  if (paymentMismatch) reasons.push("Code Ready enrolment total does not match its append-only payment ledger.");
  if (legacyAmbiguous) reasons.push("A moved learner is missing the source legacy pathway.");
  if (overlappingLegacy) reasons.push("Active IERP and NERP records overlap and require an administrative decision.");
  if (hasSeparateEvidence) reasons.push("Separate BLS/ACLS training evidence exists; it is preserved but not automatically converted into Code Ready payment.");

  let status: CodeReadyReconciliationStatus = "clear";
  if (paymentMismatch) status = "payment_mismatch";
  else if (legacyAmbiguous || overlappingLegacy) status = "legacy_review";
  else if (hasSeparateEvidence) status = "completion_access_overlap";

  const financiallyAmbiguous = paymentMismatch || legacyAmbiguous || overlappingLegacy;
  return {
    status,
    paymentAllowed: !financiallyAmbiguous,
    financiallyAmbiguous,
    reasons,
    sources: {
      hasCodeReadyEnrollment: !!enrolment,
      codeReadyPaidKes: Number(enrolment?.paidKes || 0),
      paymentLedgerKes,
      activeNerp: !!nerp,
      activeIerp: !!ierp,
      movedFrom: enrolment?.movedFrom ?? null,
      directCourseEvidence,
      externalEvidence,
      certificates: certificateEvidence,
    },
  };
}

export function paymentBlockedMessage(reconciliation: CodeReadyReconciliation) {
  if (reconciliation.status === "payment_mismatch") return "Your payment records need review before another payment can be accepted. No new payment has been started.";
  if (reconciliation.status === "legacy_review") return "Your previous programme records need review before another payment can be accepted. No new payment has been started.";
  return "Your account needs review before another payment can be accepted. No new payment has been started.";
}
