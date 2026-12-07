import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { isCompleteFourMember } from "../lib/aha-access";
import { getCompleteFourSteps } from "../lib/complete-four";

export const completeFourRouter = router({
  /** The four courses and where the learner is. Null when the learner is not on NERP or IERP. */
  myStatus: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return null;
    if (!(await isCompleteFourMember(db, ctx.user.id))) return null;
    return { steps: await getCompleteFourSteps(db, ctx.user.id) };
  }),
});
