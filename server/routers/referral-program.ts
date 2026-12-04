import { and, eq, sql } from "drizzle-orm";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { referrals, users } from "../../drizzle/schema";
import { decodeReferralCode, encodeReferralCode, referralLink } from "../lib/referral-code";

/** Records that a new account came from an invite. Best effort: a failure here must never block registration. */
export async function recordReferral(referredUserId: number, rawCode: string | null | undefined): Promise<void> {
  try {
    const referrerId = decodeReferralCode(rawCode);
    if (!referrerId || referrerId === referredUserId) return;
    const db = await getDb();
    if (!db) return;
    const [referrer] = await db.select({ id: users.id }).from(users).where(eq(users.id, referrerId)).limit(1);
    if (!referrer) return;
    const [dup] = await db.select({ id: referrals.id }).from(referrals).where(eq(referrals.referredUserId, referredUserId)).limit(1);
    if (dup) return;
    await db.insert(referrals).values({ referrerId, referredUserId, status: "pending" });
  } catch (error) {
    console.warn("[referral] not recorded:", error instanceof Error ? error.message : error);
  }
}

/** Invite link and a plain count of colleagues who joined. No names, no rewards: only what is true. */
export const referralProgramRouter = router({
  mine: protectedProcedure.query(async ({ ctx }) => {
    let joined = 0;
    try {
      const db = await getDb();
      if (db) {
        const [row] = await db.select({ n: sql<number>`count(*)` }).from(referrals).where(and(eq(referrals.referrerId, ctx.user.id)));
        joined = Number(row?.n ?? 0);
      }
    } catch (error) {
      console.warn("[referral] count unavailable:", error instanceof Error ? error.message : error);
    }
    return { code: encodeReferralCode(ctx.user.id), link: referralLink(ctx.user.id), joined };
  }),
});
