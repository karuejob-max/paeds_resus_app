import { and, eq, sql } from "drizzle-orm";
import { codeReadyEnrollments, codeReadyPaymentEntries, completeFourReferrals, users } from "../../drizzle/schema";
import { colleagueQualifies, creditToGrant, REFERRAL_CREDIT_CAP_KES, REFERRAL_QUALIFYING_KES, referralCreditPerColleagueKes } from "@shared/code-ready-reward";
import { creditPayment } from "./code-ready-teams";

type Db = any;

export const referralCreditKes = () => referralCreditPerColleagueKes(process.env.CODE_READY_REFERRAL_CREDIT_KES);

/**
 * Gives the person whose link brought this colleague their credit, once the colleague has paid KES 3,000 of their own
 * money. Safe to call after every payment: the reference makes it idempotent, the cap and the balance limit it. A
 * failure here never touches the colleague's own payment.
 */
export async function awardColleagueCredit(db: Db, colleagueId: number): Promise<{ granted: number }> {
  try {
    const per = referralCreditKes();
    if (per <= 0) return { granted: 0 };
    const [ref] = await db.select({ referrerUserId: completeFourReferrals.referrerUserId }).from(completeFourReferrals).where(eq(completeFourReferrals.referredUserId, colleagueId)).limit(1);
    if (!ref || ref.referrerUserId === colleagueId) return { granted: 0 };
    const entries = await db.select({ kind: codeReadyPaymentEntries.kind, amountKes: codeReadyPaymentEntries.amountKes }).from(codeReadyPaymentEntries).where(eq(codeReadyPaymentEntries.userId, colleagueId));
    if (!colleagueQualifies(entries.map((e: any) => ({ kind: e.kind, amountKes: Number(e.amountKes) })))) return { granted: 0 };
    const [credited] = await db
      .select({ total: sql<number>`COALESCE(SUM(${codeReadyPaymentEntries.amountKes}), 0)` })
      .from(codeReadyPaymentEntries)
      .where(and(eq(codeReadyPaymentEntries.userId, ref.referrerUserId), eq(codeReadyPaymentEntries.kind, "referral_credit")));
    const [founder] = await db.select({ paidKes: codeReadyEnrollments.paidKes }).from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, ref.referrerUserId)).limit(1);
    const amountKes = creditToGrant({ perColleagueKes: per, alreadyCreditedKes: Number(credited?.total ?? 0), founderPaidKes: Number(founder?.paidKes ?? 0) });
    if (amountKes <= 0) return { granted: 0 };
    const result = await creditPayment(db, {
      userId: ref.referrerUserId,
      amountKes,
      kind: "referral_credit",
      reference: `refcredit:${ref.referrerUserId}:${colleagueId}`,
      note: `A colleague paid KES ${REFERRAL_QUALIFYING_KES.toLocaleString("en-KE")}`,
    });
    return { granted: result.credited ? amountKes : 0 };
  } catch (error) {
    console.warn("[CodeReady] colleague credit skipped:", error instanceof Error ? error.message : error);
    return { granted: 0 };
  }
}

/** Applies the credit for every colleague who already qualifies, so nobody loses what they earned before this existed. */
export async function backfillColleagueCredits(db: Db): Promise<{ checked: number; granted: number; totalKes: number }> {
  const rows = await db.select({ id: completeFourReferrals.referredUserId }).from(completeFourReferrals).limit(50_000);
  let granted = 0;
  let totalKes = 0;
  for (const r of rows as { id: number }[]) {
    const g = await awardColleagueCredit(db, r.id);
    if (g.granted > 0) { granted += 1; totalKes += g.granted; }
  }
  return { checked: rows.length, granted, totalKes };
}

/** What the founder sees: how many colleagues joined, how many earned credit, and how much. */
export async function rewardSummary(db: Db, userId: number) {
  const [joined] = await db.select({ n: sql<number>`COUNT(*)` }).from(completeFourReferrals).where(eq(completeFourReferrals.referrerUserId, userId));
  const [credit] = await db
    .select({ n: sql<number>`COUNT(*)`, total: sql<number>`COALESCE(SUM(${codeReadyPaymentEntries.amountKes}), 0)` })
    .from(codeReadyPaymentEntries)
    .where(and(eq(codeReadyPaymentEntries.userId, userId), eq(codeReadyPaymentEntries.kind, "referral_credit")));
  return { perColleagueKes: referralCreditKes(), capKes: REFERRAL_CREDIT_CAP_KES, qualifyingKes: REFERRAL_QUALIFYING_KES, colleaguesJoined: Number(joined?.n ?? 0), colleaguesCredited: Number(credit?.n ?? 0), earnedKes: Number(credit?.total ?? 0) };
}

/** A colleague's first name for the founder's page, never more. */
export async function firstNameOf(db: Db, userId: number): Promise<string> {
  const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  return String(u?.name ?? "").trim().split(/\s+/)[0] || "A colleague";
}
