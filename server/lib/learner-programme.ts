import { and, eq, gt, ne } from "drizzle-orm";
import { enrollments, ierpProgramEnrollments, nerpOfferEnrollments } from "../../drizzle/schema";
import type { LearnerProgramme } from "../../shared/life-support-milestones";
import type { JourneyCourse } from "../../shared/training-journey";
import type { getDb } from "../db";
import { getAhaAccessDecision, isCompleteFourMember } from "./aha-access";
import { countQualifiedReferrals, referralsNeeded } from "./complete-four-referrals";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/**
 * Which programme a learner is really on, and which of their enrolled courses that programme (or a purchase, or an
 * administrator's waiver) covers today. Progress emails and the daily counts follow this, so a learner who bought
 * BLS alone is never sent on to ACLS, and someone who only got in while the courses were free is not treated as a
 * paying learner.
 *
 *   ierp, nerp   The Backbone Offer: BLS then ACLS; PALS and NRP only once unlocked by bringing colleagues.
 *   ilsp         Institutional Life Support Programme: BLS then ACLS, Life Support final exam.
 *   aha_direct   A course bought on its own (or the BLS + ACLS combo), or an administrator's waiver.
 *   programme_unpaid  On NERP or IERP but the first instalment is not paid, so nothing is open yet.
 *   free_access  Enrolled during the free-access period, with no programme, purchase or waiver.
 */
export type LearnerClass = {
  programme: LearnerProgramme | "programme_unpaid" | "free_access";
  /** Courses the learner is entitled to and enrolled in. Empty for programme_unpaid and free_access. */
  entitled: JourneyCourse[];
};

const RANK: LearnerProgramme[] = ["ierp", "nerp", "ilsp", "aha_direct"];

function programmeOf(pathway: string | null): LearnerProgramme | null {
  if (pathway === "ierp" || pathway === "nerp" || pathway === "ilsp") return pathway;
  if (pathway === "independent" || pathway === "admin_grant") return "aha_direct";
  return null;
}

async function blsCognitiveDone(db: Db, userId: number): Promise<boolean> {
  const rows = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(and(eq(enrollments.userId, userId), eq(enrollments.programType, "bls" as any), eq(enrollments.cognitiveModulesComplete, true as any), ne(enrollments.enrollmentStatus, "cancelled" as any)))
    .limit(1);
  return rows.length > 0;
}

async function hasPaidIerp(db: Db, userId: number): Promise<boolean> {
  const rows = await db
    .select({ id: ierpProgramEnrollments.id })
    .from(ierpProgramEnrollments)
    .where(and(eq(ierpProgramEnrollments.userId, userId), eq(ierpProgramEnrollments.lifecycleStatus, "active" as any), gt(ierpProgramEnrollments.totalPaidAmount, "0")))
    .limit(1);
  return rows.length > 0;
}

async function isProgrammeMember(db: Db, userId: number): Promise<boolean> {
  const [nerp, ierp] = await Promise.all([
    db.select({ id: nerpOfferEnrollments.id }).from(nerpOfferEnrollments).where(and(eq(nerpOfferEnrollments.userId, userId), ne(nerpOfferEnrollments.status, "cancelled" as any))).limit(1),
    db.select({ id: ierpProgramEnrollments.id }).from(ierpProgramEnrollments).where(and(eq(ierpProgramEnrollments.userId, userId), eq(ierpProgramEnrollments.lifecycleStatus, "active" as any))).limit(1),
  ]);
  return nerp.length > 0 || ierp.length > 0;
}

/**
 * Uses the same access gate as the courses themselves (write mode, so finished free-access work does not count as
 * access), with two adjustments that keep it read-only and fair:
 * - ACLS before BLS Phase 1 is finished: the gate always blocks this, so ACLS counts when the learner's programme
 *   covers it (IERP, NERP, ILSP).
 * - PALS and NRP for NERP and IERP members count only once unlocked by colleagues, without calling the gate, which
 *   would create the enrolment as a side effect.
 */
export async function classifyLearner(db: Db, userId: number, courses: JourneyCourse[], now = new Date()): Promise<LearnerClass> {
  const pathways = new Map<JourneyCourse, LearnerProgramme>();
  const has = new Set(courses);
  // A paid NERP or IERP member is on that programme even when a waiver or access code also opens BLS
  // (the gate checks those first).
  const member = await isCompleteFourMember(db as any, userId, now);
  const memberProgramme: LearnerProgramme | null = member ? ((await hasPaidIerp(db, userId)) ? "ierp" : "nerp") : null;
  const bls = await getAhaAccessDecision(db as any, userId, "bls", now, "write");
  const blsProgramme: LearnerProgramme | null = memberProgramme ?? (bls.allowed ? programmeOf(bls.pathway) : null);
  if (has.has("bls") && blsProgramme) pathways.set("bls", blsProgramme);

  if (has.has("acls")) {
    if (await blsCognitiveDone(db, userId)) {
      const acls = await getAhaAccessDecision(db as any, userId, "acls", now, "write");
      const p = acls.allowed ? programmeOf(acls.pathway) : null;
      if (p) pathways.set("acls", memberProgramme ?? p);
    } else if (blsProgramme && blsProgramme !== "aha_direct") {
      pathways.set("acls", blsProgramme);
    }
  }

  const extra = courses.filter((c): c is "pals" | "nrp" => c === "pals" || c === "nrp");
  if (extra.length) {
    const referrals = member ? await countQualifiedReferrals(db, userId) : 0;
    for (const c of extra) {
      if (member) {
        if (referrals >= referralsNeeded(c) && blsProgramme) pathways.set(c, blsProgramme);
      } else {
        const d = await getAhaAccessDecision(db as any, userId, c, now, "write");
        const p = d.allowed ? programmeOf(d.pathway) : null;
        if (p) pathways.set(c, p);
      }
    }
  }

  const entitled = courses.filter(c => pathways.has(c));
  if (!entitled.length) {
    return { programme: (await isProgrammeMember(db, userId)) ? "programme_unpaid" : "free_access", entitled: [] };
  }
  const found = new Set([...pathways.values(), ...(blsProgramme ? [blsProgramme] : [])]);
  return { programme: RANK.find(p => found.has(p))!, entitled };
}
