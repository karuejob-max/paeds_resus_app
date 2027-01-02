import { sql } from "drizzle-orm";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const rowsOf = (r: unknown): any[] => (Array.isArray(r) && Array.isArray(r[0]) ? r[0] : (r as any[]) ?? []);

export type PhaseCounts = {
  course: "bls" | "acls" | "pals" | "nrp";
  enrolled: number;
  /** Coursework finished (and, for ACLS/PALS/NRP, the AHA eLearning certificates verified). */
  phase1: number;
  /** ACLS/PALS/NRP: coursework finished but certificates not yet verified. */
  phase1AwaitingProof: number;
  phase2: number;
  phase3: number;
  finalExam: number;
  /** Phase 1 and 2 done, Phase 3 not yet. */
  readyForPhase3: number;
  /** Of those, how many have no upcoming hands-on session booked for this course. */
  readyNoSession: number;
};

export type ReadyForPhase3Learner = {
  course: "bls" | "acls" | "pals" | "nrp";
  userId: number;
  name: string;
};

/**
 * How many learners have completed each phase of each life support course. Counts people, not enrolments, and
 * leaves out cancelled enrolments and staff (admin) accounts. Phase 2 counts the automated completion, an
 * instructor-recorded Phase 2, or (BLS, PALS, NRP) a Phase 3 already signed off, matching the learner journey.
 */
export async function loadPhaseCounts(db: Db): Promise<PhaseCounts[]> {
  const rows = rowsOf(await db.execute(sql`
    SELECT e.programType AS course, e.userId AS userId,
      MAX(e.cognitiveModulesComplete = 1) AS cog,
      MAX(e.elearningProofVerifiedAt IS NOT NULL) AS proof,
      MAX(e.practicalSkillsSignedOff = 1) AS signed
    FROM enrollments e JOIN users u ON u.id = e.userId
    WHERE e.programType IN ('bls','acls','pals','nrp') AND e.enrollmentStatus <> 'cancelled' AND u.role = 'user'
    GROUP BY e.programType, e.userId`));
  const mastery = new Set(rowsOf(await db.execute(sql`SELECT DISTINCT programType AS c, userId AS u FROM phase2MasteryCompletions WHERE revokedAt IS NULL`)).map(r => `${r.c}:${r.u}`));
  const ext = rowsOf(await db.execute(sql`SELECT courseProgramType AS c, userId AS u, MAX(phase2Completed) AS p2, MAX(phase3Completed) AS p3 FROM externalTrainingCompletions WHERE revokedAt IS NULL GROUP BY courseProgramType, userId`));
  const ext2 = new Set(ext.filter(r => Number(r.p2)).map(r => `${r.c}:${r.u}`));
  const ext3 = new Set(ext.filter(r => Number(r.p3)).map(r => `${r.c}:${r.u}`));
  const booked = new Set(rowsOf(await db.execute(sql`
    SELECT DISTINCT c.programType AS c, a.staffMemberId AS u FROM trainingAttendance a
    JOIN trainingSchedules s ON s.id = a.trainingScheduleId JOIN courses c ON c.id = s.courseId
    WHERE a.attendanceStatus <> 'cancelled' AND s.status IN ('scheduled','in_progress') AND s.scheduledDate >= DATE_SUB(NOW(), INTERVAL 1 DAY)
      AND s.trainingType IN ('hands_on','hybrid')`)).map(r => `${r.c}:${r.u}`));
  const exams = new Set(rowsOf(await db.execute(sql`SELECT program_type AS c, user_id AS u FROM final_exam_records WHERE status = 'verified'`)).map(r => `${r.c}:${r.u}`));

  const out = new Map<string, PhaseCounts>();
  for (const c of ["bls", "acls", "pals", "nrp"] as const) out.set(c, { course: c, enrolled: 0, phase1: 0, phase1AwaitingProof: 0, phase2: 0, phase3: 0, finalExam: 0, readyForPhase3: 0, readyNoSession: 0 });
  for (const r of rows) {
    const c = String(r.course);
    const k = `${c}:${r.userId}`;
    const t = out.get(c)!;
    const p3 = Boolean(Number(r.signed)) || ext3.has(k);
    const p1 = Boolean(Number(r.cog)) && (c === "bls" || Boolean(Number(r.proof)));
    const p2 = mastery.has(k) || ext2.has(k) || (c !== "acls" && p3);
    t.enrolled++;
    if (p1) t.phase1++;
    else if (Number(r.cog) && c !== "bls") t.phase1AwaitingProof++;
    if (p2) t.phase2++;
    if (p3) t.phase3++;
    if (exams.has(k)) t.finalExam++;
    if (p1 && p2 && !p3) {
      t.readyForPhase3++;
      if (!booked.has(k)) t.readyNoSession++;
    }
  }
  return Array.from(out.values());
}

/** Named operational queue for the daily brief. Uses the same phase rules as loadPhaseCounts. */
export async function loadReadyForPhase3Learners(db: Db, limit = 25): Promise<ReadyForPhase3Learner[]> {
  const rows = rowsOf(await db.execute(sql`
    SELECT e.programType AS course, e.userId AS userId, COALESCE(u.name, u.email, CONCAT('User ', e.userId)) AS name,
      MAX(e.cognitiveModulesComplete = 1) AS cog,
      MAX(e.elearningProofVerifiedAt IS NOT NULL) AS proof,
      MAX(e.practicalSkillsSignedOff = 1) AS signed
    FROM enrollments e JOIN users u ON u.id = e.userId
    WHERE e.programType IN ('bls','acls','pals','nrp') AND e.enrollmentStatus <> 'cancelled' AND u.role = 'user'
    GROUP BY e.programType, e.userId, u.name, u.email
  `));
  const mastery = new Set(rowsOf(await db.execute(sql`SELECT DISTINCT programType AS c, userId AS u FROM phase2MasteryCompletions WHERE revokedAt IS NULL`)).map(r => `${r.c}:${r.u}`));
  const ext = rowsOf(await db.execute(sql`SELECT courseProgramType AS c, userId AS u, MAX(phase2Completed) AS p2, MAX(phase3Completed) AS p3 FROM externalTrainingCompletions WHERE revokedAt IS NULL GROUP BY courseProgramType, userId`));
  const ext2 = new Set(ext.filter(r => Number(r.p2)).map(r => `${r.c}:${r.u}`));
  const ext3 = new Set(ext.filter(r => Number(r.p3)).map(r => `${r.c}:${r.u}`));
  const booked = new Set(rowsOf(await db.execute(sql`
    SELECT DISTINCT c.programType AS c, a.staffMemberId AS u FROM trainingAttendance a
    JOIN trainingSchedules s ON s.id = a.trainingScheduleId JOIN courses c ON c.id = s.courseId
    WHERE a.attendanceStatus <> 'cancelled' AND s.status IN ('scheduled','in_progress') AND s.scheduledDate >= DATE_SUB(NOW(), INTERVAL 1 DAY)
      AND s.trainingType IN ('hands_on','hybrid')`)).map(r => `${r.c}:${r.u}`));
  return rows
    .filter(r => {
      const c = String(r.course) as ReadyForPhase3Learner["course"];
      const k = `${c}:${r.userId}`;
      const p1 = Boolean(Number(r.cog)) && (c === "bls" || Boolean(Number(r.proof)));
      const p2 = mastery.has(k) || ext2.has(k) || (c !== "acls" && (Boolean(Number(r.signed)) || ext3.has(k)));
      const p3 = Boolean(Number(r.signed)) || ext3.has(k);
      return p1 && p2 && !p3 && !booked.has(k);
    })
    .slice(0, limit)
    .map(r => ({ course: String(r.course) as ReadyForPhase3Learner["course"], userId: Number(r.userId), name: String(r.name) }));
}
