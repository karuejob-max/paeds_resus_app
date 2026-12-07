import { and, eq, gt, inArray } from "drizzle-orm";
import { completeFourReferrals, ierpProgramEnrollments, nerpOfferEnrollments } from "../../drizzle/schema";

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

/** A referred learner counts once they have really paid on NERP or IERP (a confirmed instalment, not a free or sponsored seat). */
export async function hasPaidFirstInstalment(db: any, userId: number): Promise<boolean> {
  const nerp = await db
    .select({ id: nerpOfferEnrollments.id })
    .from(nerpOfferEnrollments)
    .where(and(eq(nerpOfferEnrollments.userId, userId), gt(nerpOfferEnrollments.amountPaidKes, "0")))
    .limit(1);
  if (nerp.length) return true;
  const ierp = await db
    .select({ id: ierpProgramEnrollments.id })
    .from(ierpProgramEnrollments)
    .where(and(eq(ierpProgramEnrollments.userId, userId), gt(ierpProgramEnrollments.totalPaidAmount, "0")))
    .limit(1);
  return ierp.length > 0;
}

export async function countQualifiedReferrals(db: any, referrerUserId: number): Promise<number> {
  const rows = await db
    .select({ referredUserId: completeFourReferrals.referredUserId })
    .from(completeFourReferrals)
    .where(eq(completeFourReferrals.referrerUserId, referrerUserId));
  const ids = rows.map((r: any) => Number(r.referredUserId)).filter((id: number) => id !== referrerUserId);
  if (!ids.length) return 0;
  const [nerp, ierp] = await Promise.all([
    db.select({ userId: nerpOfferEnrollments.userId }).from(nerpOfferEnrollments).where(and(inArray(nerpOfferEnrollments.userId, ids), gt(nerpOfferEnrollments.amountPaidKes, "0"))),
    db.select({ userId: ierpProgramEnrollments.userId }).from(ierpProgramEnrollments).where(and(inArray(ierpProgramEnrollments.userId, ids), gt(ierpProgramEnrollments.totalPaidAmount, "0"))),
  ]);
  return new Set([...nerp, ...ierp].map((r: any) => Number(r.userId))).size;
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
