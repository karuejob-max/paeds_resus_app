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

/**
 * How many learners have completed each phase of each life support course. Counts people, not enrolments, and
 * leaves out cancelled enrolments and staff (admin) accounts. Phase 2 counts the automated completion, an
 * instructor-recorded Phase 2, or (BLS, PALS, NRP) a Phase 3 already signed off, matching the learner journey.
 */
export async function loadPhaseCounts(db: Db): Promise<PhaseCounts[]> {
  return (await loadPhaseCountRows(db)).counts(() => true);
}

/** Learners' programmes, in the order the daily email lists them. */
export const PROGRAMME_GROUPS = [
  { key: "ierp", label: "IERP" },
  { key: "nerp", label: "NERP" },
  { key: "ilsp", label: "ILSP" },
  { key: "aha_direct", label: "AHA Direct (bought on its own, or fee waived)" },
  { key: "programme_unpaid", label: "On NERP or IERP, no instalment paid yet" },
  { key: "free_access", label: "Joined during free access (no programme, purchase or waiver)" },
] as const;

export type ProgrammePhaseCounts = { programme: (typeof PROGRAMME_GROUPS)[number]["key"]; label: string; learners: number; counts: PhaseCounts[] };

/**
 * The same counts split by each learner's programme, so the owner can see who is paying and on which path. Slower
 * than the totals (it checks each learner's access), so it is for the daily email, not every page view.
 */
export async function loadPhaseCountsByProgramme(db: Db): Promise<ProgrammePhaseCounts[]> {
  const { classifyLearner } = await import("./learner-programme");
  const data = await loadPhaseCountRows(db);
  const coursesByUser = new Map<number, Array<"bls" | "acls" | "pals" | "nrp">>();
  for (const r of data.rows) coursesByUser.set(Number(r.userId), [...(coursesByUser.get(Number(r.userId)) ?? []), r.course]);
  const group = new Map<number, string>();
  for (const [userId, courses] of coursesByUser) {
    try { group.set(userId, (await classifyLearner(db, userId, courses)).programme); } catch { group.set(userId, "free_access"); }
  }
  return PROGRAMME_GROUPS.map(g => {
    const ids = [...group].filter(([, p]) => p === g.key).map(([u]) => u);
    const set = new Set(ids);
    return { programme: g.key, label: g.label, learners: ids.length, counts: data.counts(u => set.has(u)) };
  }).filter(g => g.learners > 0);
}

async function loadPhaseCountRows(db: Db) {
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

  const counts = (include: (userId: number) => boolean): PhaseCounts[] => {
  const out = new Map<string, PhaseCounts>();
  for (const c of ["bls", "acls", "pals", "nrp"] as const) out.set(c, { course: c, enrolled: 0, phase1: 0, phase1AwaitingProof: 0, phase2: 0, phase3: 0, finalExam: 0, readyForPhase3: 0, readyNoSession: 0 });
  for (const r of rows) {
    if (!include(Number(r.userId))) continue;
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
  };
  return { rows: rows.map(r => ({ userId: Number(r.userId), course: String(r.course) as "bls" | "acls" | "pals" | "nrp" })), counts };
}
