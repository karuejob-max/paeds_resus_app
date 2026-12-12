import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import {
  ahaPracticeLabAttempts,
  enrollments,
  externalTrainingCompletions,
  globalEntitlementRedemptions,
  globalEntitlements,
  nerpOfferEnrollments,
  phase2MasteryCompletions,
} from "../../drizzle/schema";
import type { getDb } from "../db";
import {
  buildAdminCourseJourney,
  type AdminCourseJourneyInput,
  type AdminCourseJourneyView,
  type AdminJourneyProgramme,
  type AdminJourneyWaiver,
} from "../../shared/admin-life-support-journey";
import type { JourneyCourse } from "../../shared/training-journey";
import { getIerpEnrollment, getIerpInternProfile, getIerpPaymentAccessForUser, isIerpInternProfileReady } from "./ierp-program-state";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

const COURSES: JourneyCourse[] = ["bls", "acls", "pals", "nrp"];

export type AdminLifeSupportJourney = {
  courses: AdminCourseJourneyView[];
  programme: AdminJourneyProgramme;
  /** Which evidence sources could not be read; their parts of the view must not be trusted. */
  unavailable: string[];
};

function rowsOf(result: unknown): any[] {
  return Array.isArray(result) && Array.isArray(result[0]) ? (result[0] as any[]) : Array.isArray(result) ? (result as any[]) : [];
}

async function settled<T>(label: string, unavailable: string[], fallback: T, read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    console.error(`[User360 journey] ${label} read failed`, error);
    unavailable.push(label);
    return fallback;
  }
}

/**
 * Read-only life support journey for Platform Admin User 360. Unlike the learner's own
 * journey loader it never writes: it does not create or revoke Phase 2 completion rows,
 * it only evaluates the stored evidence under the current requirement set.
 */
export async function loadAdminLifeSupportJourney(db: Db, userId: number): Promise<AdminLifeSupportJourney> {
  const unavailable: string[] = [];

  const courseEnrollments = await db
    .select({
      id: enrollments.id,
      programType: enrollments.programType,
      cognitiveModulesComplete: enrollments.cognitiveModulesComplete,
      proofSubmittedAt: enrollments.elearningProofSubmittedAt,
      proofVerifiedAt: enrollments.elearningProofVerifiedAt,
      proofRejectedAt: enrollments.elearningProofRejectedAt,
      proofRejectionReason: enrollments.elearningProofRejectionReason,
      signedOff: enrollments.practicalSkillsSignedOff,
      paymentStatus: enrollments.paymentStatus,
      amountPaid: enrollments.amountPaid,
    })
    .from(enrollments)
    .where(and(eq(enrollments.userId, userId), inArray(enrollments.programType, COURSES)))
    .orderBy(desc(enrollments.updatedAt));

  if (courseEnrollments.length === 0) return { courses: [], programme: { kind: "none" }, unavailable };

  const [attempts, rolesPassed, masteryRows, externalRows, finalExams, waivers, programme] = await Promise.all([
    settled("simulation attempts", unavailable, [] as any[], () => db
      .select({
        enrollmentId: ahaPracticeLabAttempts.enrollmentId,
        trackId: ahaPracticeLabAttempts.trackId,
        scenarioId: ahaPracticeLabAttempts.scenarioId,
        score: ahaPracticeLabAttempts.score,
        passed: ahaPracticeLabAttempts.passed,
        evidenceStatus: ahaPracticeLabAttempts.evidenceStatus,
        criticalFailure: ahaPracticeLabAttempts.criticalFailure,
        scenarioVersion: ahaPracticeLabAttempts.scenarioVersion,
        createdAt: ahaPracticeLabAttempts.createdAt,
      })
      .from(ahaPracticeLabAttempts)
      .where(eq(ahaPracticeLabAttempts.userId, userId))),
    settled("ACLS role drills", unavailable, [] as string[], async () =>
      rowsOf(await db.execute(sql`SELECT DISTINCT role FROM acls_role_drills WHERE user_id = ${userId} AND status = 'done' AND passed = 1`)).map((row) => String(row.role))),
    settled("Phase 2 completion records", unavailable, [] as any[], () => db
      .select({ enrollmentId: phase2MasteryCompletions.enrollmentId, programType: phase2MasteryCompletions.programType, completedAt: phase2MasteryCompletions.completedAt, revokedAt: phase2MasteryCompletions.revokedAt, requirementSetVersion: phase2MasteryCompletions.requirementSetVersion })
      .from(phase2MasteryCompletions)
      .where(eq(phase2MasteryCompletions.userId, userId))),
    settled("instructor-recorded phases", unavailable, [] as any[], () => db
      .select({ courseProgramType: externalTrainingCompletions.courseProgramType, phase2Completed: externalTrainingCompletions.phase2Completed, phase3Completed: externalTrainingCompletions.phase3Completed })
      .from(externalTrainingCompletions)
      .where(and(eq(externalTrainingCompletions.userId, userId), isNull(externalTrainingCompletions.revokedAt)))),
    settled("final exam records", unavailable, [] as any[], async () =>
      rowsOf(await db.execute(sql`SELECT program_type AS programType, score, status FROM final_exam_records WHERE user_id = ${userId}`))),
    settled("fee waivers", unavailable, [] as any[], () => db
      .select({
        programType: globalEntitlements.programType,
        selfPayCourseId: globalEntitlements.selfPayCourseId,
        benefitType: globalEntitlements.benefitType,
        discountPercent: globalEntitlements.discountPercent,
        reason: globalEntitlements.reason,
        redeemedAt: globalEntitlementRedemptions.redeemedAt,
      })
      .from(globalEntitlementRedemptions)
      .innerJoin(globalEntitlements, eq(globalEntitlementRedemptions.entitlementId, globalEntitlements.id))
      .where(or(eq(globalEntitlementRedemptions.targetUserId, userId), eq(globalEntitlementRedemptions.redeemedByUserId, userId)))
      .orderBy(desc(globalEntitlementRedemptions.redeemedAt))),
    settled("programme payments", unavailable, { kind: "none" } as AdminJourneyProgramme, () => loadProgramme(db, userId)),
  ]);

  // One enrollment per course: the one with the most Phase 2 progress, newest first on ties (the booking gate accepts any).
  const byCourse = new Map<JourneyCourse, AdminCourseJourneyView>();
  const blsCognitiveComplete = courseEnrollments.some((row) => row.programType === "bls" && row.cognitiveModulesComplete);
  const ordered = [...COURSES].sort((a, b) => (a === "bls" ? -1 : b === "bls" ? 1 : 0));
  for (const course of ordered) {
    const rows = courseEnrollments.filter((row) => row.programType === course);
    if (rows.length === 0) continue;
    const external = externalRows.filter((row: any) => row.courseProgramType === course);
    const exam = finalExams.find((row: any) => String(row.programType) === course);
    const courseWaivers: AdminJourneyWaiver[] = waivers
      .filter((row: any) => row.programType === course || row.selfPayCourseId === course)
      .map((row: any) => ({ benefitType: String(row.benefitType), discountPercent: row.discountPercent ?? null, reason: String(row.reason ?? ""), redeemedAt: row.redeemedAt ?? null }));
    let best: AdminCourseJourneyView | null = null;
    for (const row of rows) {
      const mastery = masteryRows.find((m: any) => m.enrollmentId === row.id && m.programType === course);
      const input: AdminCourseJourneyInput = {
        course,
        enrollmentId: row.id,
        cognitiveComplete: Boolean(row.cognitiveModulesComplete),
        proofSubmittedAt: row.proofSubmittedAt ?? null,
        proofVerifiedAt: row.proofVerifiedAt ?? null,
        proofRejectedAt: row.proofRejectedAt ?? null,
        proofRejectionReason: row.proofRejectionReason ?? null,
        blsCognitiveComplete,
        blsPhase2Complete: course === "bls" ? false : Boolean(byCourse.get("bls")?.phase2.complete),
        attempts: attempts
          .filter((a: any) => a.enrollmentId === row.id)
          .map((a: any) => ({ trackId: a.trackId, scenarioId: a.scenarioId, score: Number(a.score ?? 0), passed: Boolean(a.passed), evidenceStatus: a.evidenceStatus ?? undefined, criticalFailure: Boolean(a.criticalFailure), scenarioVersion: a.scenarioVersion ?? undefined, createdAt: a.createdAt ?? null })),
        rolesPassed: course === "acls" ? rolesPassed : [],
        externalPhase2: external.some((r: any) => r.phase2Completed),
        externalPhase3: external.some((r: any) => r.phase3Completed),
        signedOff: Boolean(row.signedOff),
        masteryRecord: mastery ? { completedAt: mastery.completedAt ?? null, active: mastery.revokedAt == null, requirementSetVersion: mastery.requirementSetVersion ?? null } : null,
        paymentStatus: row.paymentStatus ?? null,
        amountPaidKes: Number(row.amountPaid ?? 0) / 100,
        waivers: courseWaivers,
        programme,
        finalExam: exam ? { status: String(exam.status), score: exam.score == null ? null : Number(exam.score) } : null,
      };
      const view = buildAdminCourseJourney(input);
      const progress = (v: AdminCourseJourneyView) => (v.phase2.complete ? 1000 : 0) + v.phase2.requirements.filter((r) => r.complete).length * 10 + v.simulations.runs / 1000;
      if (!best || progress(view) > progress(best)) best = view;
    }
    if (best) byCourse.set(course, best);
  }

  return { courses: COURSES.map((course) => byCourse.get(course)).filter((v): v is AdminCourseJourneyView => Boolean(v)), programme, unavailable };
}

async function loadProgramme(db: Db, userId: number): Promise<AdminJourneyProgramme> {
  const ierp = await getIerpEnrollment(db, userId);
  if (ierp) {
    const [payment, profile] = await Promise.all([getIerpPaymentAccessForUser(db, userId), getIerpInternProfile(db, userId)]);
    return {
      kind: "ierp",
      paidKes: payment?.paid ?? 0,
      totalKes: payment?.requiredFeeKes ?? 0,
      paidInFull: Boolean(payment?.isPaidInFull),
      phase1Verified: ierp.phase1Status === "verified",
      profileReady: isIerpInternProfileReady(profile),
    };
  }
  const [nerp] = await db
    .select({ status: nerpOfferEnrollments.status, totalAmountKes: nerpOfferEnrollments.totalAmountKes, amountPaidKes: nerpOfferEnrollments.amountPaidKes })
    .from(nerpOfferEnrollments)
    .where(and(eq(nerpOfferEnrollments.userId, userId), sql`${nerpOfferEnrollments.status} <> 'cancelled'`))
    .orderBy(desc(nerpOfferEnrollments.updatedAt))
    .limit(1);
  if (nerp) {
    const paid = Number(nerp.amountPaidKes ?? 0);
    const total = Number(nerp.totalAmountKes ?? 0);
    return { kind: "nerp", paidKes: paid, totalKes: total, paidInFull: nerp.status === "completed" || paid >= total };
  }
  return { kind: "none" };
}
