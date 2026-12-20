import { and, desc, eq, gte, sql } from "drizzle-orm";
import { codeReadyCardOrders, codeReadyEnrollments, users } from "../../drizzle/schema";
import { CODE_READY_CARD_LABEL, type CodeReadyCard } from "@shared/code-ready-pricing";
import { adminLink } from "../../shared/admin-links";
import { initiateStkPush, queryStk, validatePhoneNumber } from "../mpesa";
import { cardPrices } from "./code-ready-rate";
import { CodeReadyError } from "./code-ready-teams";
import { emitOwnerAlert, kes } from "./owner-alerts";

/**
 * Paying for an optional AHA eCard by M-Pesa. It is separate money: it never counts towards the KES 7,000 and opens
 * no course. An administrator issues the eCard once its AHA requirements are met and marks the order.
 */
type Db = any;

export async function startCardOrder(db: Db, userId: number, input: { card: CodeReadyCard; phoneNumber: string }) {
  if (!validatePhoneNumber(input.phoneNumber)) throw new CodeReadyError("bad_request", "Enter a Safaricom number, for example 0712 345 678.");
  // The AHA BLS and ACLS cards are now part of the Code Ready bundle and are paid in the same ledger as the fee.
  if (input.card === "bls" || input.card === "acls") throw new CodeReadyError("bad_request", "AHA BLS and ACLS cards are now part of your Code Ready bundle. Choose a bundle with the card on your Code Ready page.");
  const [e] = await db.select().from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, userId)).limit(1);
  if (!e || !(e.paidKes > 0)) throw new CodeReadyError("bad_request", "Pay your first Code Ready step before adding an eCard.");
  const price = (await cardPrices(db)).cards.find((c) => c.card === input.card);
  if (!price) throw new CodeReadyError("bad_request", "That eCard is not on sale at the moment.");

  const mine = await db.select().from(codeReadyCardOrders).where(and(eq(codeReadyCardOrders.userId, userId), eq(codeReadyCardOrders.card, input.card)));
  if (mine.some((o: any) => o.status === "completed" && !o.issuedAt)) throw new CodeReadyError("bad_request", "You have already paid for this eCard.");
  const [open] = await db.select({ id: codeReadyCardOrders.id }).from(codeReadyCardOrders)
    .where(and(eq(codeReadyCardOrders.userId, userId), eq(codeReadyCardOrders.status, "pending"), gte(codeReadyCardOrders.createdAt, sql`(NOW() - INTERVAL 90 SECOND)`)))
    .limit(1);
  if (open) throw new CodeReadyError("bad_request", "A payment request is already on your phone. Finish it, or try again in a minute.");

  const inserted = await db.insert(codeReadyCardOrders).values({ userId, card: input.card, usd: price.usd, amountKes: price.kes, phoneNumber: input.phoneNumber, status: "pending" });
  const id = Number((inserted as any)[0]?.insertId);
  const response = await initiateStkPush({
    phoneNumber: input.phoneNumber,
    amount: price.kes,
    accountReference: `ECARD-${id}`,
    transactionDesc: "Paeds Resus AHA eCard",
    orderId: `ecard-${id}`,
  });
  if (!response.success || !response.checkoutRequestID) {
    await db.update(codeReadyCardOrders).set({ status: "failed", failureReason: String(response.error ?? "Not started").slice(0, 500) }).where(eq(codeReadyCardOrders.id, id));
    throw new CodeReadyError("bad_request", response.error || "M-Pesa could not be started. Try again.");
  }
  await db.update(codeReadyCardOrders).set({ checkoutRequestId: response.checkoutRequestID }).where(eq(codeReadyCardOrders.id, id));
  return { orderId: id, amountKes: price.kes };
}

/** Returns null when the checkout id is not an eCard order, so other payment handlers carry on. */
export async function reconcileCardOrder(
  db: Db,
  input: { checkoutRequestId: string; resultCode: number; resultDesc: string; amount: number | null; mpesaReceiptNumber: string | null },
) {
  if (!input.checkoutRequestId) return null;
  let order: any;
  try {
    [order] = await db.select().from(codeReadyCardOrders).where(eq(codeReadyCardOrders.checkoutRequestId, input.checkoutRequestId)).limit(1);
  } catch (error) {
    // Migration 0233 not applied yet: other payments must keep reconciling.
    console.warn("[CodeReady] eCard lookup skipped:", error instanceof Error ? error.message : error);
    return null;
  }
  if (!order || order.checkoutRequestId !== input.checkoutRequestId) return null;
  if (order.status === "completed") return { status: "completed" as const, duplicate: true, paymentId: order.id as number };
  if (input.resultCode !== 0) {
    if (order.status === "pending") {
      await db.update(codeReadyCardOrders).set({ status: "failed", failureReason: input.resultDesc.slice(0, 500) }).where(eq(codeReadyCardOrders.id, order.id));
    }
    return { status: "failed" as const, duplicate: order.status === "failed", paymentId: order.id as number };
  }
  if (input.amount !== null && Math.round(input.amount) !== order.amountKes) return { status: "amount_mismatch" as const, duplicate: false, paymentId: order.id as number };
  await db.update(codeReadyCardOrders).set({ status: "completed", mpesaReceiptNumber: input.mpesaReceiptNumber, failureReason: null }).where(eq(codeReadyCardOrders.id, order.id));
  try {
    const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, order.userId)).limit(1);
    await emitOwnerAlert(db, {
      event: "payment",
      dedupeKey: `ecard:${order.id}`,
      title: `${u?.name || "A learner"} paid for an eCard`,
      body: `${u?.name || "A learner"} paid ${kes(order.amountKes)} for the ${CODE_READY_CARD_LABEL[order.card as CodeReadyCard]}. Issue it once its AHA requirements are met.`,
      actionUrl: adminLink("/admin/code-ready"),
    });
  } catch (error) {
    console.warn("[CodeReady] eCard alert failed:", error instanceof Error ? error.message : error);
  }
  return { status: "completed" as const, duplicate: false, paymentId: order.id as number };
}

/** The learner's page asks this while waiting. If the callback has not arrived, Safaricom is asked directly. */
export async function cardOrderStatus(db: Db, userId: number, orderId: number) {
  const read = async () => (await db.select().from(codeReadyCardOrders).where(and(eq(codeReadyCardOrders.id, orderId), eq(codeReadyCardOrders.userId, userId))).limit(1))[0];
  let order = await read();
  if (!order) throw new CodeReadyError("not_found", "That order was not found.");
  if (order.status === "pending" && order.checkoutRequestId && Date.now() - new Date(order.createdAt).getTime() > 20_000) {
    const stk = await queryStk(order.checkoutRequestId);
    if (stk.resultCode === "0" || stk.resultCode === "1032" || stk.resultCode === "1") {
      await reconcileCardOrder(db, { checkoutRequestId: order.checkoutRequestId, resultCode: Number(stk.resultCode), resultDesc: stk.resultDesc, amount: null, mpesaReceiptNumber: null });
      order = await read();
    }
  }
  return { status: order.status as "pending" | "completed" | "failed" };
}

/** The eCards this learner has paid for, and whether each has been issued. */
export async function myCardOrders(db: Db, userId: number): Promise<{ card: CodeReadyCard; issued: boolean }[] | null> {
  try {
    const rows = await db.select().from(codeReadyCardOrders).where(and(eq(codeReadyCardOrders.userId, userId), eq(codeReadyCardOrders.status, "completed")));
    return rows.map((o: any) => ({ card: o.card as CodeReadyCard, issued: !!o.issuedAt }));
  } catch {
    // No table yet (migration 0233): the page then offers no eCard buttons.
    return null;
  }
}

export async function adminCardOrders(db: Db) {
  try {
    return await db
      .select({ id: codeReadyCardOrders.id, name: users.name, email: users.email, card: codeReadyCardOrders.card, amountKes: codeReadyCardOrders.amountKes, receipt: codeReadyCardOrders.mpesaReceiptNumber, issuedAt: codeReadyCardOrders.issuedAt })
      .from(codeReadyCardOrders)
      .innerJoin(users, eq(users.id, codeReadyCardOrders.userId))
      .where(eq(codeReadyCardOrders.status, "completed"))
      .orderBy(desc(codeReadyCardOrders.id))
      .limit(200);
  } catch {
    return [];
  }
}

export async function markCardIssued(db: Db, orderId: number) {
  await db.update(codeReadyCardOrders).set({ issuedAt: new Date() }).where(and(eq(codeReadyCardOrders.id, orderId), eq(codeReadyCardOrders.status, "completed")));
  return { ok: true };
}
