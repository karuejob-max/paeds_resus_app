import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq } from "drizzle-orm";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { assertTrainingWorkspaceOrAdmin } from "../lib/training-workspace-guard";
import { ahaPracticeLabAttempts, enrollments } from "../../drizzle/schema";
import { BLS_ACTION_LABELS, BLS_SCENARIOS, BLS_WORLD_VERSION, replayBlsRun, scoreBlsSimulation, type BlsAction, type BlsScenarioId } from "../../shared/bls-simulation-world";

const TRACK_ID = "bls_world";
const SCENARIO_IDS = BLS_SCENARIOS.map((s) => s.id) as [BlsScenarioId, ...BlsScenarioId[]];
const ACTIONS = [...(Object.keys(BLS_ACTION_LABELS) as BlsAction[]), "wait"] as unknown as [BlsAction | "wait", ...(BlsAction | "wait")[]];

/**
 * BLS practice situations. Practice only: nothing here gates Phase 2 or Phase 3 or issues a credential until the
 * owner signs the BLS Phase 2 design off. The client plays the deterministic engine for instant feedback; the server
 * replays the recorded actions through the same engine, so a score can only be earned, never claimed.
 */
export const blsPracticeRouter = router({
  myProgress: protectedProcedure.query(async ({ ctx }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await getDb();
    if (!db) return { enrollmentId: null as number | null, best: {} as Record<string, { attempts: number; bestScore: number }> };
    const [enrollment] = await db.select({ id: enrollments.id }).from(enrollments)
      .where(and(eq(enrollments.userId, ctx.user.id), eq(enrollments.programType, "bls"))).orderBy(desc(enrollments.id)).limit(1);
    if (!enrollment) return { enrollmentId: null as number | null, best: {} as Record<string, { attempts: number; bestScore: number }> };
    const rows = await db.select({ scenarioId: ahaPracticeLabAttempts.scenarioId, score: ahaPracticeLabAttempts.score })
      .from(ahaPracticeLabAttempts).where(and(eq(ahaPracticeLabAttempts.userId, ctx.user.id), eq(ahaPracticeLabAttempts.trackId, TRACK_ID)));
    const best: Record<string, { attempts: number; bestScore: number }> = {};
    for (const r of rows) {
      const cur = best[r.scenarioId] ?? { attempts: 0, bestScore: 0 };
      best[r.scenarioId] = { attempts: cur.attempts + 1, bestScore: Math.max(cur.bestScore, r.score) };
    }
    return { enrollmentId: enrollment.id, best };
  }),

  submitRun: protectedProcedure
    .input(z.object({ enrollmentId: z.number(), scenarioId: z.enum(SCENARIO_IDS), actions: z.array(z.enum(ACTIONS)).min(1).max(300) }))
    .mutation(async ({ ctx, input }) => {
      assertTrainingWorkspaceOrAdmin(ctx.user);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [enrollment] = await db.select({ id: enrollments.id, programType: enrollments.programType }).from(enrollments)
        .where(and(eq(enrollments.id, input.enrollmentId), eq(enrollments.userId, ctx.user.id))).limit(1);
      if (!enrollment || enrollment.programType !== "bls") throw new TRPCError({ code: "FORBIDDEN", message: "A BLS enrollment is required for BLS practice." });
      const state = replayBlsRun(input.scenarioId, input.actions);
      const result = scoreBlsSimulation(state);
      if (!state.finished) throw new TRPCError({ code: "BAD_REQUEST", message: "Finish the situation before saving it." });
      await db.insert(ahaPracticeLabAttempts).values({
        userId: ctx.user.id, enrollmentId: input.enrollmentId, programType: "bls", trackId: TRACK_ID, scenarioId: input.scenarioId,
        score: result.score, passed: result.passed, eventLog: state.events, evidenceStatus: "review_required",
        scenarioVersion: BLS_WORLD_VERSION, criticalFailure: state.harm.length > 0, durationSeconds: null,
      });
      return { ...result, harm: state.harm, practiceOnly: true as const };
    }),
});
