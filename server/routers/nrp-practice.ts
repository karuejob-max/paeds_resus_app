import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq } from "drizzle-orm";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { assertTrainingWorkspaceOrAdmin } from "../lib/training-workspace-guard";
import { ahaPracticeLabAttempts, enrollments } from "../../drizzle/schema";
import { calculatePhase2AutomationStatus } from "../../shared/phase2-automation";
import { reconcilePhase2Completion } from "../lib/phase2-completion";
import { createPlatformFeedbackTicket } from "../lib/platform-feedback-tickets";
import { NRP_ACTION_LABELS, NRP_SITUATIONS, NRP_SITUATIONS_VERSION, replayNrpSituation, scoreNrpSituation, type NrpAction, type NrpSituationId } from "../../shared/nrp-situations";

const TRACK_ID = "nrp_situations";
const SCENARIO_IDS = NRP_SITUATIONS.map((s) => s.id) as [NrpSituationId, ...NrpSituationId[]];
const ACTIONS = [...(Object.keys(NRP_ACTION_LABELS) as NrpAction[]), "wait"] as unknown as [NrpAction | "wait", ...(NrpAction | "wait")[]];

/**
 * NRP Phase 2 situations (live gate, owner instruction 2026-12-05). Passing situations counts towards Phase 2 mastery;
 * it never issues a credential by itself. The client plays the deterministic engine for instant feedback; the server
 * replays the recorded actions through the same engine, so a score can only be earned, never claimed.
 */
export const nrpPracticeRouter = router({
  /** Phase 2 requirements and how far the learner has got, for display on the practice page. */
  myProgress: protectedProcedure.query(async ({ ctx }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await getDb();
    const empty = { enrollmentId: null as number | null, best: {} as Record<string, { attempts: number; bestScore: number }>, phase2: null as null | ReturnType<typeof calculatePhase2AutomationStatus> };
    if (!db) return empty;
    const [enrollment] = await db.select({ id: enrollments.id }).from(enrollments)
      .where(and(eq(enrollments.userId, ctx.user.id), eq(enrollments.programType, "nrp"))).orderBy(desc(enrollments.id)).limit(1);
    if (!enrollment) return empty;
    const rows = await db.select({
      trackId: ahaPracticeLabAttempts.trackId, scenarioId: ahaPracticeLabAttempts.scenarioId, score: ahaPracticeLabAttempts.score, passed: ahaPracticeLabAttempts.passed,
      evidenceStatus: ahaPracticeLabAttempts.evidenceStatus, criticalFailure: ahaPracticeLabAttempts.criticalFailure, scenarioVersion: ahaPracticeLabAttempts.scenarioVersion,
    }).from(ahaPracticeLabAttempts).where(and(eq(ahaPracticeLabAttempts.userId, ctx.user.id), eq(ahaPracticeLabAttempts.enrollmentId, enrollment.id)));
    const best: Record<string, { attempts: number; bestScore: number }> = {};
    for (const r of rows) {
      if (r.trackId !== TRACK_ID) continue;
      const cur = best[r.scenarioId] ?? { attempts: 0, bestScore: 0 };
      best[r.scenarioId] = { attempts: cur.attempts + 1, bestScore: Math.max(cur.bestScore, r.score) };
    }
    const phase2 = calculatePhase2AutomationStatus("nrp", rows.map((r) => ({ ...r, score: Number(r.score ?? 0), passed: Boolean(r.passed), criticalFailure: Boolean(r.criticalFailure) })));
    return { enrollmentId: enrollment.id, best, phase2 };
  }),

  /** Any signed-in learner can flag a situation. It never blocks practice; it goes to the clinical team as a safety ticket. */
  flagScenario: protectedProcedure
    .input(z.object({ scenarioId: z.enum(SCENARIO_IDS), message: z.string().trim().min(10).max(2000), pageUrl: z.string().max(300).optional() }))
    .mutation(async ({ ctx, input }) => {
      const def = NRP_SITUATIONS.find((s) => s.id === input.scenarioId)!;
      const ticket = await createPlatformFeedbackTicket({ userId: ctx.user.id, category: "safety_concern", priority: "safety", message: `[NRP simulations] ${def.title} (${def.id})\n\n${input.message}`, contextJson: { pageUrl: input.pageUrl, surface: "nrp_practice", simulationSlug: def.id } });
      return { success: true as const, ticketId: ticket.success ? ticket.ticketId : null };
    }),

  submitRun: protectedProcedure
    .input(z.object({ enrollmentId: z.number(), scenarioId: z.enum(SCENARIO_IDS), actions: z.array(z.enum(ACTIONS)).min(1).max(300) }))
    .mutation(async ({ ctx, input }) => {
      assertTrainingWorkspaceOrAdmin(ctx.user);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [enrollment] = await db.select({ id: enrollments.id, programType: enrollments.programType }).from(enrollments)
        .where(and(eq(enrollments.id, input.enrollmentId), eq(enrollments.userId, ctx.user.id))).limit(1);
      if (!enrollment || enrollment.programType !== "nrp") throw new TRPCError({ code: "FORBIDDEN", message: "A NRP enrollment is required for NRP practice." });
      const state = replayNrpSituation(input.scenarioId, input.actions);
      const result = scoreNrpSituation(state);
      if (!state.finished) throw new TRPCError({ code: "BAD_REQUEST", message: "Finish the situation before saving it." });
      await db.insert(ahaPracticeLabAttempts).values({
        userId: ctx.user.id, enrollmentId: input.enrollmentId, programType: "nrp", trackId: TRACK_ID, scenarioId: input.scenarioId,
        score: result.score, passed: result.passed, eventLog: state.events, evidenceStatus: "review_required",
        scenarioVersion: NRP_SITUATIONS_VERSION, criticalFailure: state.harm.length > 0, durationSeconds: null,
      });
      const { status } = await reconcilePhase2Completion(db, { userId: ctx.user.id, enrollmentId: input.enrollmentId, programType: "nrp", source: "nrpPractice" });
      return { ...result, harm: state.harm, phase2: { ready: status.phase2Ready, done: status.completedRequirements, total: status.totalRequirements } };
    }),
});
