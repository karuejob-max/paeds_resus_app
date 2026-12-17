import { and, eq, gt, gte, inArray } from "drizzle-orm";
import { CODE_READY_COLLEAGUE_MIN_PAID_KES } from "@shared/code-ready-pricing";
import { codeReadyEnrollments, completeFourReferrals, ierpProgramEnrollments, nerpOfferEnrollments } from "../../drizzle/schema";

/** Referrals needed: 2 unlock PALS, 5 unlock PALS and NRP. */
export const REFERRALS_FOR_PALS = 2;
export const REFERRALS_FOR_NRP = 5;

function checkChar(id: number) {
  return ((id * 7919 + 13) % 1296).toString(36).padStart(2, "0");
}

export function referralCodeForUser(userId: number): string {
  return `${userId.toString(36)}${checkChar(userId)}`;
}

/** Returns the user id a code points to, or null when the code is malformed. */
export function userIdFromReferralCode(code: string): number | null {
  const clean = String(code ?? "").trim().toLowerCase();
  if (!/^[0-9a-z]{3,12}$/.test(clean)) return null;
  const idPart = clean.slice(0, -2);
  const id = parseInt(idPart, 36);
  if (!Number.isFinite(id) || id <= 0) return null;
  return referralCodeForUser(id) === clean ? id : null;
}

export function referralsNeeded(programType: "pals" | "nrp") {
  return programType === "pals" ? REFERRALS_FOR_PALS : REFERRALS_FOR_NRP;
}

/**
 * Which of these people have really paid: on NERP or IERP (a confirmed instalment, not a free or sponsored seat),
 * or at least `codeReadyMinKes` into Code Ready.
 */
export async function paidColleagues(db: any, ids: number[], codeReadyMinKes: number = CODE_READY_COLLEAGUE_MIN_PAID_KES): Promise<Set<number>> {
  if (!ids.length) return new Set();
  const [nerp, ierp] = await Promise.all([
    db.select({ userId: nerpOfferEnrollments.userId }).from(nerpOfferEnrollments).where(and(inArray(nerpOfferEnrollments.userId, ids), gt(nerpOfferEnrollments.amountPaidKes, "0"))),
    db.select({ userId: ierpProgramEnrollments.userId }).from(ierpProgramEnrollments).where(and(inArray(ierpProgramEnrollments.userId, ids), gt(ierpProgramEnrollments.totalPaidAmount, "0"))),
  ]);
  let codeReady: any[] = [];
  try {
    codeReady = await db.select({ userId: codeReadyEnrollments.userId }).from(codeReadyEnrollments).where(and(inArray(codeReadyEnrollments.userId, ids), gte(codeReadyEnrollments.paidKes, codeReadyMinKes)));
  } catch (error) {
    console.warn("[Referrals] Code Ready lookup skipped:", error instanceof Error ? error.message : error);
  }
  return new Set([...nerp, ...ierp, ...codeReady].map((r: any) => Number(r.userId)));
}

/** True once the learner has paid anything, so a colleague's link can no longer claim them. */
export async function hasPaidFirstInstalment(db: any, userId: number): Promise<boolean> {
  return (await paidColleagues(db, [userId], 1)).has(userId);
}

export async function countQualifiedReferrals(db: any, referrerUserId: number): Promise<number> {
  const rows = await db
    .select({ referredUserId: completeFourReferrals.referredUserId })
    .from(completeFourReferrals)
    .where(eq(completeFourReferrals.referrerUserId, referrerUserId));
  const ids = rows.map((r: any) => Number(r.referredUserId)).filter((id: number) => id !== referrerUserId);
  return (await paidColleagues(db, ids)).size;
}

export type ClaimResult = "claimed" | "invalid" | "self" | "already_referred" | "already_paid";

/** Records who brought this learner. Only works before the learner's own first payment, and only once. */
export async function claimReferral(db: any, referredUserId: number, code: string, opts: { allowAlreadyPaid?: boolean } = {}): Promise<ClaimResult> {
  const referrerUserId = userIdFromReferralCode(code);
  if (!referrerUserId) return "invalid";
  if (referrerUserId === referredUserId) return "self";
  const existing = await db.select({ id: completeFourReferrals.id }).from(completeFourReferrals).where(eq(completeFourReferrals.referredUserId, referredUserId)).limit(1);
  if (existing.length) return "already_referred";
  if (!opts.allowAlreadyPaid && (await hasPaidFirstInstalment(db, referredUserId))) return "already_paid";
  await db.insert(completeFourReferrals).values({ referrerUserId, referredUserId });
  return "claimed";
}
