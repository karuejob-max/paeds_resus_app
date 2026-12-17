import { and, eq, gte, inArray, sql } from "drizzle-orm";
import {
  codeReadyEnrollments,
  codeReadyMpesaPayments,
  ierpProgramEnrollments,
  nerpOfferEnrollments,
} from "../../drizzle/schema";
import { CODE_READY_TOTAL_KES, nextStep } from "@shared/code-ready-pricing";
import { initiateStkPush, queryStk, validatePhoneNumber } from "../mpesa";
import { CodeReadyError, creditPayment } from "./code-ready-teams";

/**
 * Paying a Code Ready step by M-Pesa. The next step by default, or any larger amount the learner chooses,
 * up to the balance of KES 7,000. Money is only credited for a request this server created, for the amount it asked for, and only once
 * (the ledger reference is the checkout id, so a repeated callback or status check adds nothing).
 *
 * NERP and IERP learners are not charged here: their fee and card are still tracked on their own pages.
 */
type Db = any;

const LEGACY_MESSAGE = "You joined from NERP or IERP. Keep paying on your NERP or IERP page; it counts towards Code Ready.";

async function isLegacyLearner(db: Db, userId: number): Promise<boolean> {
  const [e] = await db.select({ movedAt: codeReadyEnrollments.movedAt }).from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, userId)).limit(1);
  if (e?.movedAt) return true;
  const [nerp] = await db.select({ id: nerpOfferEnrollments.id }).from(nerpOfferEnrollments)
    .where(and(eq(nerpOfferEnrollments.userId, userId), inArray(nerpOfferEnrollments.status, ["active", "completed"]))).limit(1);
  if (nerp) return true;
  const [ierp] = await db.select({ id: ierpProgramEnrollments.id }).from(ierpProgramEnrollments)
    .where(and(eq(ierpProgramEnrollments.userId, userId), inArray(ierpProgramEnrollments.lifecycleStatus, ["active", "completed"]))).limit(1);
  return !!ierp;
}

export async function startCodeReadyPayment(db: Db, userId: number, input: { phoneNumber: string; amountKes?: number }) {
  if (!validatePhoneNumber(input.phoneNumber)) throw new CodeReadyError("bad_request", "Enter a Safaricom number, for example 0712 345 678.");
  if (await isLegacyLearner(db, userId)) throw new CodeReadyError("bad_request", LEGACY_MESSAGE);
  const [e] = await db.select({ paidKes: codeReadyEnrollments.paidKes }).from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, userId)).limit(1);
  const paid = e?.paidKes ?? 0;
  const step = nextStep(paid);
  if (!step) throw new CodeReadyError("bad_request", "You have paid in full.");
  const balance = CODE_READY_TOTAL_KES - paid;
  const amountKes = input.amountKes ?? step.amountKes;
  if (amountKes < step.amountKes || amountKes > balance) {
    throw new CodeReadyError("bad_request", `Enter between KES ${step.amountKes.toLocaleString("en-US")} and KES ${balance.toLocaleString("en-US")}.`);
  }

  // One request at a time: a second tap while the phone prompt is open must not ask for the money twice.
  const [open] = await db.select({ id: codeReadyMpesaPayments.id }).from(codeReadyMpesaPayments)
    .where(and(eq(codeReadyMpesaPayments.userId, userId), eq(codeReadyMpesaPayments.status, "pending"), gte(codeReadyMpesaPayments.createdAt, sql`(NOW() - INTERVAL 90 SECOND)`)))
    .limit(1);
  if (open) throw new CodeReadyError("bad_request", "A payment request is already on your phone. Finish it, or try again in a minute.");

  const inserted = await db.insert(codeReadyMpesaPayments).values({ userId, amountKes, phoneNumber: input.phoneNumber, status: "pending" });
  const id = Number((inserted as any)[0]?.insertId);
  const response = await initiateStkPush({
    phoneNumber: input.phoneNumber,
    amount: amountKes,
    accountReference: `CODEREADY-${id}`,
    transactionDesc: "Paeds Resus Code Ready",
    orderId: `code-ready-${id}`,
  });
  if (!response.success || !response.checkoutRequestID) {
    await db.update(codeReadyMpesaPayments).set({ status: "failed", failureReason: String(response.error ?? "Not started").slice(0, 500) }).where(eq(codeReadyMpesaPayments.id, id));
    throw new CodeReadyError("bad_request", response.error || "M-Pesa could not be started. Try again.");
  }
  await db.update(codeReadyMpesaPayments).set({ checkoutRequestId: response.checkoutRequestID }).where(eq(codeReadyMpesaPayments.id, id));
  return { paymentId: id, amountKes };
}

/**
 * Applies an M-Pesa result. Returns null when the checkout id is not a Code Ready request, so the other payment
 * handlers carry on. The credit happens before the request is marked completed: if the process stops in between,
 * the retry credits nothing twice and finishes the job.
 */
export async function reconcileCodeReadyMpesaPayment(
  db: Db,
  input: { checkoutRequestId: string; resultCode: number; resultDesc: string; amount: number | null; mpesaReceiptNumber: string | null },
) {
  if (!input.checkoutRequestId) return null;
  let payment: any;
  try {
    [payment] = await db.select().from(codeReadyMpesaPayments).where(eq(codeReadyMpesaPayments.checkoutRequestId, input.checkoutRequestId)).limit(1);
  } catch (error) {
    // Migration 0228 not applied yet: other payments must keep reconciling.
    console.warn("[CodeReady] payment lookup skipped:", error instanceof Error ? error.message : error);
    return null;
  }
  if (!payment || payment.checkoutRequestId !== input.checkoutRequestId) return null;
  if (payment.status === "completed") return { status: "completed" as const, duplicate: true, paymentId: payment.id as number };

  if (input.resultCode !== 0) {
    if (payment.status === "pending") {
      await db.update(codeReadyMpesaPayments).set({ status: "failed", failureReason: input.resultDesc.slice(0, 500) })
        .where(and(eq(codeReadyMpesaPayments.id, payment.id), eq(codeReadyMpesaPayments.status, "pending")));
    }
    return { status: "failed" as const, duplicate: payment.status === "failed", paymentId: payment.id as number };
  }
  if (input.amount !== null && Math.round(input.amount) !== payment.amountKes) {
    return { status: "amount_mismatch" as const, duplicate: false, paymentId: payment.id as number };
  }
  // A success can arrive after an earlier timeout marked the request failed: the money was taken, so credit it.
  await creditPayment(db, { userId: payment.userId, amountKes: payment.amountKes, kind: "mpesa", reference: `mpesa:${input.checkoutRequestId}`, note: input.mpesaReceiptNumber ?? undefined });
  await db.update(codeReadyMpesaPayments).set({ status: "completed", mpesaReceiptNumber: input.mpesaReceiptNumber, failureReason: null }).where(eq(codeReadyMpesaPayments.id, payment.id));
  return { status: "completed" as const, duplicate: false, paymentId: payment.id as number };
}

/** The learner's page asks this while waiting. If the callback has not arrived, Safaricom is asked directly. */
export async function codeReadyPaymentStatus(db: Db, userId: number, paymentId: number) {
  const read = async () => (await db.select().from(codeReadyMpesaPayments).where(and(eq(codeReadyMpesaPayments.id, paymentId), eq(codeReadyMpesaPayments.userId, userId))).limit(1))[0];
  let payment = await read();
  if (!payment) throw new CodeReadyError("not_found", "That payment was not found.");
  if (payment.status === "pending" && payment.checkoutRequestId && Date.now() - new Date(payment.createdAt).getTime() > 20_000) {
    const stk = await queryStk(payment.checkoutRequestId);
    // Only a clear success or a clear refusal by the payer changes anything; anything else stays pending.
    if (stk.resultCode === "0" || stk.resultCode === "1032" || stk.resultCode === "1") {
      await reconcileCodeReadyMpesaPayment(db, { checkoutRequestId: payment.checkoutRequestId, resultCode: Number(stk.resultCode), resultDesc: stk.resultDesc, amount: null, mpesaReceiptNumber: null });
      payment = await read();
    }
  }
  return { status: payment.status as "pending" | "completed" | "failed", amountKes: payment.amountKes as number, failureReason: (payment.failureReason ?? null) as string | null };
}
