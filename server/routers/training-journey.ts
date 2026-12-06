import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { loadCourseJourneysForUser } from "../lib/training-journey-loader";


export const trainingJourneyRouter = router({
  /** One journey per life support course the learner is enrolled in: percent complete, what is next, what is left. */
  getMine: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
    return loadCourseJourneysForUser(db, ctx.user.id);
  }),
});
