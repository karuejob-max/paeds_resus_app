import { and, desc, eq } from "drizzle-orm";
import { enrollments, payments } from "../../drizzle/schema";
import { BLS_ACLS_BUNDLE_CODE } from "../../shared/aha-bundle";

/** The learner's enrolment in a course, created (unpaid) if they have none yet. Never touches an existing one. */
export async function ensureAhaEnrollment(db: any, userId: number, programType: "bls" | "acls"): Promise<number> {
  const existing = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(and(eq(enrollments.userId, userId), eq(enrollments.programType, programType)))
    .orderBy(desc(enrollments.id))
    .limit(1);
  if (existing[0]) return Number(existing[0].id);
  await db.insert(enrollments).values({ userId, programType, trainingDate: new Date(), paymentStatus: "pending", amountPaid: 0 } as any);
  const created = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(and(eq(enrollments.userId, userId), eq(enrollments.programType, programType)))
    .orderBy(desc(enrollments.id))
    .limit(1);
  return Number(created[0]?.id ?? 0);
}

/**
 * After a combo payment is confirmed, mark the ACLS enrolment as paid by the combo. Safe to call more than
 * once (webhook and reconciliation can both run). Access to ACLS is decided separately in getAhaAccessDecision
 * and still waits for the BLS cognitive modules.
 */
export async function applyBundlePaymentCompletion(db: any, paymentId: number): Promise<void> {
  const [payment] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
  if (!payment || payment.bundleCode !== BLS_ACLS_BUNDLE_CODE || payment.status !== "completed") return;
  const aclsId = await ensureAhaEnrollment(db, Number(payment.userId), "acls");
  if (aclsId) await db.update(enrollments).set({ paymentStatus: "completed", updatedAt: new Date() }).where(eq(enrollments.id, aclsId));
}

/** True when this learner has a confirmed BLS + ACLS combo payment. */
export async function hasCompletedBundlePayment(db: any, userId: number): Promise<boolean> {
  const rows = await db
    .select({ id: payments.id })
    .from(payments)
    .where(and(eq(payments.userId, userId), eq(payments.bundleCode, BLS_ACLS_BUNDLE_CODE), eq(payments.status, "completed")))
    .limit(1);
  return rows.length > 0;
}
