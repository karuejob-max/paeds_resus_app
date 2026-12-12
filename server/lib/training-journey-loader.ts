import { and, eq, inArray, sql } from "drizzle-orm";
import { ahaPracticeLabAttempts, enrollments } from "../../drizzle/schema";
import type { getDb } from "../db";
import { hasPaidIlsProgramEnrollment } from "./ilsp-provider-path";
import { isExamLive } from "./life-support-exam-live";
import { isPhase2CompleteForCourse, hasExternalPhase3ForCourse } from "./external-training-completion";
import { reconcilePhase2Completion } from "./phase2-completion";
import { calculatePhase2AutomationStatus } from "../../shared/phase2-automation";
import { buildCourseJourney, type CourseJourney, type JourneyCourse } from "../../shared/training-journey";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const JOURNEY_COURSES: JourneyCourse[] = ["bls", "acls", "pals", "nrp"];

/** One journey per life support course the learner is enrolled in (shared by the learner screen and the next-step reminders). */
export async function loadCourseJourneysForUser(db: Db, userId: number): Promise<CourseJourney[]> {
  const COURSES = JOURNEY_COURSES;
    const rows = await db
      .select({
        id: enrollments.id,
        programType: enrollments.programType,
        cognitiveModulesComplete: enrollments.cognitiveModulesComplete,
        submittedAt: enrollments.elearningProofSubmittedAt,
        verifiedAt: enrollments.elearningProofVerifiedAt,
        signedOff: enrollments.practicalSkillsSignedOff,
        status: enrollments.enrollmentStatus,
      })
      .from(enrollments)
      .where(and(eq(enrollments.userId, userId), inArray(enrollments.programType, COURSES)));
    const byProgram = pickJourneyEnrollments(rows);
    const bls = byProgram.get("bls");
    const [examRows] = (await db.execute(sql`SELECT program_type AS p FROM final_exam_records WHERE user_id = ${userId} AND status = 'verified'`)) as any;
    const verifiedExams = new Set<string>((examRows as any[]).map(r => String(r.p)));

    // ILSP providers take the Paeds Resus Life Support final exam instead of the AHA one, once it is open.
    let examTrack: "aha" | "paeds_resus" = "aha";
    try { if ((await hasPaidIlsProgramEnrollment(db, userId)) && (await isExamLive(db))) examTrack = "paeds_resus"; } catch { /* keep the AHA track */ }

    const journeys: CourseJourney[] = [];
    // BLS Phase 2 comes before ACLS or PALS Phase 3. COURSES lists BLS first, so its journey sets this when enrolled.
    let blsPhase2Complete: boolean | undefined;
    for (const course of COURSES) {
      const row = byProgram.get(course);
      if (!row) continue;
      const hasExternalPhase3 = await hasExternalPhase3ForCourse(db, userId, course);
      let phase2Done = 0;
      let phase2Total = 0;
      let phase2Complete = false;
      {
        phase2Complete = await isPhase2CompleteForCourse(db, userId, course);
        try {
          const status = course === "acls" || course === "bls" || course === "pals" || course === "nrp"
            ? (await reconcilePhase2Completion(db, { userId: userId, enrollmentId: row.id, programType: course, source: "journey" })).status
            : calculatePhase2AutomationStatus(course, (await db.select({
                trackId: ahaPracticeLabAttempts.trackId, scenarioId: ahaPracticeLabAttempts.scenarioId, score: ahaPracticeLabAttempts.score,
                passed: ahaPracticeLabAttempts.passed, evidenceStatus: ahaPracticeLabAttempts.evidenceStatus, criticalFailure: ahaPracticeLabAttempts.criticalFailure, scenarioVersion: ahaPracticeLabAttempts.scenarioVersion,
              }).from(ahaPracticeLabAttempts).where(and(eq(ahaPracticeLabAttempts.userId, userId), eq(ahaPracticeLabAttempts.enrollmentId, row.id)))).map((a: any) => ({ ...a, score: Number(a.score ?? 0), passed: Boolean(a.passed), criticalFailure: Boolean(a.criticalFailure) })));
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
      if (course === "bls") blsPhase2Complete = phase2Complete;
      if ((course === "acls" || course === "pals") && blsPhase2Complete === undefined) {
        blsPhase2Complete = (await isPhase2CompleteForCourse(db, userId, "bls")) || (await hasExternalPhase3ForCourse(db, userId, "bls"));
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
        blsPhase2Complete: course === "acls" || course === "pals" ? blsPhase2Complete : undefined,
        examTrack,
      }));
    }
  return journeys;
}

type JourneyEnrollmentRow = { id: number; programType: string; cognitiveModulesComplete: boolean | null; verifiedAt: Date | null; signedOff: boolean | null; status: string | null };

/**
 * One enrolment per course. A learner can have several rows for one course (an old completed one and a new
 * cancelled or unpaid one); the journey must follow the furthest active row, never a later cancelled duplicate.
 */
export function pickJourneyEnrollments<T extends JourneyEnrollmentRow>(rows: T[]): Map<JourneyCourse, T> {
  const rank = (r: T) => (r.status === "cancelled" ? 0 : 1000) + (r.signedOff ? 100 : 0) + (r.verifiedAt ? 10 : 0) + (r.cognitiveModulesComplete ? 5 : 0);
  const out = new Map<JourneyCourse, T>();
  for (const r of rows) {
    const key = r.programType as JourneyCourse;
    const current = out.get(key);
    if (!current || rank(r) > rank(current) || (rank(r) === rank(current) && r.id > current.id)) out.set(key, r);
  }
  // A course whose only rows are cancelled is not part of the journey.
  for (const [k, r] of Array.from(out)) if (r.status === "cancelled") out.delete(k);
  return out;
}
