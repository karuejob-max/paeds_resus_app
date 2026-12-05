import { TRPCError } from "@trpc/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { ahaPracticeLabAttempts, enrollments } from "../../drizzle/schema";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { isPhase2CompleteForCourse, hasExternalPhase3ForCourse } from "../lib/external-training-completion";
import { reconcilePhase2Completion } from "../lib/phase2-completion";
import { calculatePhase2AutomationStatus } from "../../shared/phase2-automation";
import { buildCourseJourney, type JourneyCourse } from "../../shared/training-journey";

const COURSES: JourneyCourse[] = ["bls", "acls", "pals", "nrp"];

export const trainingJourneyRouter = router({
  /** One journey per life support course the learner is enrolled in: percent complete, what is next, what is left. */
  getMine: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
    const rows = await db
      .select({
        id: enrollments.id,
        programType: enrollments.programType,
        cognitiveModulesComplete: enrollments.cognitiveModulesComplete,
        submittedAt: enrollments.elearningProofSubmittedAt,
        verifiedAt: enrollments.elearningProofVerifiedAt,
        signedOff: enrollments.practicalSkillsSignedOff,
      })
      .from(enrollments)
      .where(and(eq(enrollments.userId, ctx.user.id), inArray(enrollments.programType, COURSES)));
    const byProgram = new Map(rows.map(r => [r.programType as JourneyCourse, r]));
    const bls = byProgram.get("bls");
    const [examRows] = (await db.execute(sql`SELECT program_type AS p FROM final_exam_records WHERE user_id = ${ctx.user.id} AND status = 'verified'`)) as any;
    const verifiedExams = new Set<string>((examRows as any[]).map(r => String(r.p)));

    const journeys = [];
    for (const course of COURSES) {
      const row = byProgram.get(course);
      if (!row) continue;
      const hasExternalPhase3 = await hasExternalPhase3ForCourse(db, ctx.user.id, course);
      let phase2Done = 0;
      let phase2Total = 0;
      let phase2Complete = false;
      {
        phase2Complete = await isPhase2CompleteForCourse(db, ctx.user.id, course);
        try {
          const status = course === "acls" || course === "bls" || course === "pals" || course === "nrp"
            ? (await reconcilePhase2Completion(db, { userId: ctx.user.id, enrollmentId: row.id, programType: course, source: "journey" })).status
            : calculatePhase2AutomationStatus(course, (await db.select({
                trackId: ahaPracticeLabAttempts.trackId, scenarioId: ahaPracticeLabAttempts.scenarioId, score: ahaPracticeLabAttempts.score,
                passed: ahaPracticeLabAttempts.passed, evidenceStatus: ahaPracticeLabAttempts.evidenceStatus, criticalFailure: ahaPracticeLabAttempts.criticalFailure, scenarioVersion: ahaPracticeLabAttempts.scenarioVersion,
              }).from(ahaPracticeLabAttempts).where(and(eq(ahaPracticeLabAttempts.userId, ctx.user.id), eq(ahaPracticeLabAttempts.enrollmentId, row.id)))).map((a: any) => ({ ...a, score: Number(a.score ?? 0), passed: Boolean(a.passed), criticalFailure: Boolean(a.criticalFailure) })));
          phase2Done = status.completedRequirements;
          phase2Total = status.totalRequirements;
        } catch (error) {
          console.warn("[training-journey] phase 2 status failed:", error instanceof Error ? error.message : error);
        }
        // Instructor-recorded Phase 2 counts even where the platform has no automated requirements (PALS/NRP).
        if (phase2Complete && phase2Total === 0) { phase2Total = 1; phase2Done = 1; }
        // BLS and PALS learners who were already signed off before their Phase 2 went live are not sent back to it.
        if ((course === "bls" || course === "pals" || course === "nrp") && (row.signedOff || hasExternalPhase3)) { phase2Complete = true; phase2Done = phase2Total; }
      }
      journeys.push(buildCourseJourney({
        course,
        cognitiveComplete: Boolean(row.cognitiveModulesComplete),
        proofVerified: Boolean(row.verifiedAt),
        proofSubmitted: Boolean(row.submittedAt),
        blsCognitiveComplete: Boolean(bls?.cognitiveModulesComplete),
        phase2Done, phase2Total, phase2Complete,
        phase3Complete: Boolean(row.signedOff) || hasExternalPhase3,
        finalExamVerified: verifiedExams.has(course),
      }));
    }
    return journeys;
  }),
});
