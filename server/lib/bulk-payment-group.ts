import { and, eq, like } from "drizzle-orm";
import { enrollments, payments } from "../../drizzle/schema";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/**
 * Bulk institutional enrolment: one STK push pays for many enrolments. Each enrolment keeps its own pending
 * payment row whose transactionId is `BULK-GROUP-<CheckoutRequestID>-<enrolmentId>`, so when the single
 * consolidated payment settles (or fails) every enrolment in the batch follows it.
 */
export const BULK_GROUP_PREFIX = "BULK-GROUP-";

/** Safaricom limit for a single M-Pesa transaction. A bigger batch must be split before the STK push. */
export const MPESA_MAX_TRANSACTION_KES = 250_000;

export function bulkGroupTransactionId(checkoutRequestId: string, enrollmentId: number): string {
  return `${BULK_GROUP_PREFIX}${checkoutRequestId}-${enrollmentId}`;
}

export function parseBulkGroupTransactionId(transactionId: string | null | undefined): { checkoutRequestId: string; enrollmentId: number } | null {
  const match = /^BULK-GROUP-(.+)-(\d+)$/.exec(transactionId ?? "");
  return match ? { checkoutRequestId: match[1], enrollmentId: Number(match[2]) } : null;
}

export interface BulkGroupMember {
  paymentId: number;
  enrollmentId: number;
  amount: number;
}

export async function loadBulkGroupMembers(db: Db, checkoutRequestId: string): Promise<BulkGroupMember[]> {
  const rows = await db
    .select({ id: payments.id, enrollmentId: payments.enrollmentId, amount: payments.amount, transactionId: payments.transactionId })
    .from(payments)
    .where(and(like(payments.transactionId, `${BULK_GROUP_PREFIX}${checkoutRequestId}-%`), eq(payments.status, "pending")));
  return rows
    .filter(row => parseBulkGroupTransactionId(row.transactionId)?.checkoutRequestId === checkoutRequestId)
    .map(row => ({ paymentId: row.id, enrollmentId: row.enrollmentId, amount: row.amount }));
}

/**
 * Verified consolidated payment: settle every enrolment in the batch, each for its own share (the first one
 * is also touched by the main webhook path, which records the whole amount; this sets it back to its share).
 * Idempotent: only pending payment rows move, and a second call finds none.
 */
export async function settleBulkGroup(db: Db, checkoutRequestId: string): Promise<number[]> {
  const settled: number[] = [];
  for (const member of await loadBulkGroupMembers(db, checkoutRequestId)) {
    await db.update(payments).set({ status: "completed", updatedAt: new Date() }).where(and(eq(payments.id, member.paymentId), eq(payments.status, "pending")));
    await db.update(enrollments).set({ paymentStatus: "completed", amountPaid: member.amount, updatedAt: new Date() }).where(eq(enrollments.id, member.enrollmentId));
    settled.push(member.enrollmentId);
  }
  return settled;
}

/** Failed or abandoned batch: close the placeholder payments and cancel (reversibly) the enrolments that were never paid for. */
export async function failBulkGroup(db: Db, checkoutRequestId: string, reason: string): Promise<number[]> {
  const cancelled: number[] = [];
  for (const member of await loadBulkGroupMembers(db, checkoutRequestId)) {
    await db.update(payments).set({ status: "failed", updatedAt: new Date() }).where(and(eq(payments.id, member.paymentId), eq(payments.status, "pending")));
    await cancelUnpaidEnrollment(db, member.enrollmentId, reason);
    cancelled.push(member.enrollmentId);
  }
  return cancelled;
}

export async function cancelUnpaidEnrollment(db: Db, enrollmentId: number, reason: string): Promise<void> {
  await db
    .update(enrollments)
    .set({ enrollmentStatus: "cancelled", cancelledAt: new Date(), cancellationReason: reason.slice(0, 255), updatedAt: new Date() })
    .where(and(eq(enrollments.id, enrollmentId), eq(enrollments.paymentStatus, "pending")));
}
