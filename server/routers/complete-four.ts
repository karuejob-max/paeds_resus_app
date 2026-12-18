import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { isCompleteFourMember } from "../lib/aha-access";
import { getCompleteFourSteps } from "../lib/complete-four";
import { getLeaderboard } from "../lib/referral-engine";
import { nairobiMonthStart } from "../lib/instalment-reminders";
import { placeWithReferrer } from "../lib/code-ready-teams";
import { claimReferral, referralCodeForUser, REFERRALS_FOR_NRP, REFERRALS_FOR_PALS } from "../lib/complete-four-referrals";

export const completeFourRouter = router({
  /** The four courses, referral progress and the learner's own share code. Null when the learner is not on NERP or IERP. */
  myStatus: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return null;
    if (!(await isCompleteFourMember(db, ctx.user.id))) return null;
    const { steps, referrals } = await getCompleteFourSteps(db, ctx.user.id);
    return {
      steps,
      referrals,
      forPals: REFERRALS_FOR_PALS,
      forNrp: REFERRALS_FOR_NRP,
      code: referralCodeForUser(ctx.user.id),
    };
  }),

  /** Top referrers this month (names shortened to "First L."). Members only. */
  leaderboard: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    if (!(await isCompleteFourMember(db, ctx.user.id))) return [];
    return getLeaderboard(db, nairobiMonthStart(new Date()), 5);
  }),

  /** Called once after sign-in when the learner arrived through a colleague's link. Never throws for a bad code. */
  claimReferral: protectedProcedure.input(z.object({ code: z.string().max(20) })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return { result: "invalid" as const };
    const result = await claimReferral(db, ctx.user.id, input.code);
    // Whoever shared the link and whoever followed it train together: take a seat in the sharer's team if there is one.
    if (result === "claimed") {
      try { await placeWithReferrer(db, ctx.user.id); } catch (error) { console.warn("[CodeReady] colleague placement skipped:", error instanceof Error ? error.message : error); }
    }
    return { result };
  }),
});
