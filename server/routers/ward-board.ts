import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { codeReadyTeamsEnabled, getActiveMembership } from "../lib/code-ready-teams";
import { wardBoardFor } from "../lib/ward-board";

export const wardBoardRouter = router({
  /** The learner's own team board across the Life Support simulations. Null when they are not in a team. */
  mine: protectedProcedure.query(async ({ ctx }) => {
    if (!codeReadyTeamsEnabled(ctx.user)) return null;
    const db = await getDb();
    return db ? wardBoardFor(db, ctx.user.id) : null;
  }),
  /** Light check used to word share links ("build your team") for learners who are in a team. */
  hasTeam: protectedProcedure.query(async ({ ctx }) => {
    if (!codeReadyTeamsEnabled(ctx.user)) return { hasTeam: false };
    const db = await getDb();
    if (!db) return { hasTeam: false };
    try { return { hasTeam: !!(await getActiveMembership(db, ctx.user.id)) }; } catch { return { hasTeam: false }; }
  }),
});
