import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq } from "drizzle-orm";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { assertTrainingWorkspaceOrAdmin } from "../lib/training-workspace-guard";
import { ahaPracticeLabAttempts, enrollments } from "../../drizzle/schema";
import { calculatePhase2AutomationStatus, isQualifyingPhase2Attempt } from "../../shared/phase2-automation";
import { blsChallengePath } from "../lib/challenge-token";
import { codeReadyOpened, codeReadyLockedMessage } from "../lib/code-ready-access";
import { getAhaAccessDecision } from "../lib/aha-access";
import { reconcilePhase2Completion } from "../lib/phase2-completion";
import { notifyTeammatesOfFirstClear } from "../lib/teammate-cleared";
import { BASE_VARIANT, BLS_ACTION_LABELS, BLS_SCENARIOS, BLS_WORLD_VERSION, isBlsVariant, replayBlsRun, scoreBlsSimulation, type BlsAction, type BlsScenarioId } from "../../shared/bls-simulation-world";

const TRACK_ID = "bls_world";
const SCENARIO_IDS = BLS_SCENARIOS.map((s) => s.id) as [BlsScenarioId, ...BlsScenarioId[]];
const ACTIONS = [...(Object.keys(BLS_ACTION_LABELS) as BlsAction[]), "wait"] as unknown as [BlsAction | "wait", ...(BlsAction | "wait")[]];

/**
 * BLS Phase 2 situations (live gate, owner decision 2026-12-04). Passing situations counts towards Phase 2 mastery;
 * it never issues a credential by itself. The client plays the deterministic engine for instant feedback; the server
 * replays the recorded actions through the same engine, so a score can only be earned, never claimed.
 */
export const blsPracticeRouter = router({
  /** Phase 2 requirements and how far the learner has got, for display on the practice page. */
  myProgress: protectedProcedure.query(async ({ ctx }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await getDb();
    const empty = { enrollmentId: null as number | null, best: {} as Record<string, { attempts: number; bestScore: number; cleared: boolean }>, phase2: null as null | ReturnType<typeof calculatePhase2AutomationStatus>, codeReady: null as null | { nextStep: string | null } };
    if (!db) return empty;
    const [enrollment] = await db.select({ id: enrollments.id }).from(enrollments)
      .where(and(eq(enrollments.userId, ctx.user.id), eq(enrollments.programType, "bls"))).orderBy(desc(enrollments.id)).limit(1);
    if (!enrollment) return empty;
    const rows = await db.select({
      trackId: ahaPracticeLabAttempts.trackId, scenarioId: ahaPracticeLabAttempts.scenarioId, score: ahaPracticeLabAttempts.score, passed: ahaPracticeLabAttempts.passed,
      evidenceStatus: ahaPracticeLabAttempts.evidenceStatus, criticalFailure: ahaPracticeLabAttempts.criticalFailure, scenarioVersion: ahaPracticeLabAttempts.scenarioVersion,
    }).from(ahaPracticeLabAttempts).where(and(eq(ahaPracticeLabAttempts.userId, ctx.user.id), eq(ahaPracticeLabAttempts.enrollmentId, enrollment.id)));
    const best: Record<string, { attempts: number; bestScore: number; cleared: boolean }> = {};
    // "Cleared" uses the same rule as the Phase 2 gate, so a 90% run with a harmful action does not show as cleared.
    const clearRule = { id: "cleared", label: "cleared", trackIds: [TRACK_ID], minimumScore: 70, requiredAttempts: 1 };
    for (const r of rows) {
      if (r.trackId !== TRACK_ID) continue;
      const attempt = { ...r, score: Number(r.score ?? 0), passed: Boolean(r.passed), criticalFailure: Boolean(r.criticalFailure) };
      const cur = best[r.scenarioId] ?? { attempts: 0, bestScore: 0, cleared: false };
      best[r.scenarioId] = { attempts: cur.attempts + 1, bestScore: Math.max(cur.bestScore, attempt.score), cleared: cur.cleared || isQualifyingPhase2Attempt(clearRule, attempt) };
    }
    const phase2 = calculatePhase2AutomationStatus("bls", rows.map((r) => ({ ...r, score: Number(r.score ?? 0), passed: Boolean(r.passed), criticalFailure: Boolean(r.criticalFailure) })));
    // A learner whose only route is Code Ready has no hands-on booking after BLS: ACLS comes next, then the hands-on day.
    let codeReady: null | { nextStep: string | null } = null;
    try {
      const opened = await codeReadyOpened(db, ctx.user.id);
      if (opened.features.length && (await getAhaAccessDecision(db, ctx.user.id, "bls", new Date(), "read")).pathway === "code_ready") {
        codeReady = { nextStep: opened.features.includes("hands_on_booking") ? null : codeReadyLockedMessage(opened.paidKes) };
      }
    } catch { codeReady = null; }
    return { enrollmentId: enrollment.id, best, phase2, codeReady };
  }),

  submitRun: protectedProcedure
    .input(z.object({ enrollmentId: z.number(), scenarioId: z.enum(SCENARIO_IDS), actions: z.array(z.enum(ACTIONS)).min(1).max(300), /** Which patient the learner was given. Absent means the original script (runs saved before twists existed). */ variant: z.string().max(40).optional() }))
    .mutation(async ({ ctx, input }) => {
      assertTrainingWorkspaceOrAdmin(ctx.user);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const [enrollment] = await db.select({ id: enrollments.id, programType: enrollments.programType }).from(enrollments)
        .where(and(eq(enrollments.id, input.enrollmentId), eq(enrollments.userId, ctx.user.id))).limit(1);
      if (!enrollment || enrollment.programType !== "bls") throw new TRPCError({ code: "FORBIDDEN", message: "A BLS enrollment is required for BLS practice." });
      const variant = input.variant ?? BASE_VARIANT;
      if (!isBlsVariant(input.scenarioId, variant)) throw new TRPCError({ code: "BAD_REQUEST", message: "That patient is not part of this situation. Start the situation again." });
      const state = replayBlsRun(input.scenarioId, input.actions, variant);
      const result = scoreBlsSimulation(state);
      if (!state.finished) throw new TRPCError({ code: "BAD_REQUEST", message: "Finish the situation before saving it." });
      await db.insert(ahaPracticeLabAttempts).values({
        userId: ctx.user.id, enrollmentId: input.enrollmentId, programType: "bls", trackId: TRACK_ID, scenarioId: input.scenarioId,
        score: result.score, passed: result.passed, eventLog: state.events, evidenceStatus: "review_required",
        scenarioVersion: BLS_WORLD_VERSION, criticalFailure: state.harm.length > 0, durationSeconds: null,
      });
      const { status } = await reconcilePhase2Completion(db, { userId: ctx.user.id, enrollmentId: input.enrollmentId, programType: "bls", source: "blsPractice" });
      // Tells teammates who have not cleared it yet. Best effort: never changes this learner's result.
      await notifyTeammatesOfFirstClear(db, { userId: ctx.user.id, trackId: TRACK_ID, scenarioId: input.scenarioId, score: result.score, criticalFailure: state.harm.length > 0 });
      // Only a saved, passed run can be shared: the link can show nothing the learner did not earn.
      const challengePath = result.passed ? blsChallengePath({ scenarioId: input.scenarioId, score: result.score }, ctx.user.id) : null;
      return { ...result, challengePath, harm: state.harm, phase2: { ready: status.phase2Ready, done: status.completedRequirements, total: status.totalRequirements } };
    }),
});
