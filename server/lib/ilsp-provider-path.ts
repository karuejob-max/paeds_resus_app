import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { enrollments } from "../../drizzle/schema";

/**
 * ILSP providers take exactly the same BLS -> ACLS pathway as NERP, IERP and
 * independent learners (BLS cognitive, ACLS eLearning prework and
 * self-assessment, ACLS Phase 2 online simulations, then combined BLS + ACLS
 * Phase 3 hands-on simulations and final assessments). ILSP changes who pays
 * and what the institution gets afterwards, never the knowledge standard.
 *
 * The ILS enrolment is the institution's record of the provider; its two
 * completion flags are derived from the real BLS and ACLS enrolments here and
 * are never set from a separate, weaker ILS assessment.
 */

/** A provider whose institution has paid for them on a cohort order. */
export async function hasPaidIlsProgramEnrollment(db: any, userId: number): Promise<boolean> {
  const rows = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.userId, userId),
        eq(enrollments.programType, "paeds_resus_ils"),
        eq(enrollments.paymentStatus, "completed"),
        eq(enrollments.enrollmentStatus, "active")
      )
    )
    .limit(1);
  return rows.length > 0;
}

export function deriveIlsCompletionFromProviderPath(input: {
  bls: { cognitiveModulesComplete: boolean; practicalSkillsSignedOff: boolean } | null | undefined;
  acls: { cognitiveModulesComplete: boolean; practicalSkillsSignedOff: boolean } | null | undefined;
}) {
  const cognitive = Boolean(input.bls?.cognitiveModulesComplete && input.acls?.cognitiveModulesComplete);
  const practical = Boolean(input.bls?.practicalSkillsSignedOff && input.acls?.practicalSkillsSignedOff);
  return { cognitiveModulesComplete: cognitive, practicalSkillsSignedOff: cognitive && practical };
}

/**
 * Mirror BLS + ACLS progress onto the provider's paid ILS enrolment and issue the
 * ILSP certificate only when both Phase 3 sign-offs exist. Never throws.
 */
export async function syncIlsEnrollmentFromProviderPath(db: any, userId: number): Promise<{ updated: boolean; complete: boolean }> {
  try {
    const [ils] = await db
      .select({ id: enrollments.id, cognitive: enrollments.cognitiveModulesComplete, practical: enrollments.practicalSkillsSignedOff })
      .from(enrollments)
      .where(
        and(
          eq(enrollments.userId, userId),
          eq(enrollments.programType, "paeds_resus_ils"),
          eq(enrollments.paymentStatus, "completed"),
          eq(enrollments.enrollmentStatus, "active")
        )
      )
      .orderBy(desc(enrollments.createdAt))
      .limit(1);
    if (!ils) return { updated: false, complete: false };

    const rows = await db
      .select({
        programType: enrollments.programType,
        cognitiveModulesComplete: enrollments.cognitiveModulesComplete,
        practicalSkillsSignedOff: enrollments.practicalSkillsSignedOff,
        practicalSignedOffAt: enrollments.practicalSignedOffAt,
      })
      .from(enrollments)
      .where(and(eq(enrollments.userId, userId), inArray(enrollments.programType, ["bls", "acls"]), ne(enrollments.enrollmentStatus, "cancelled")))
      .orderBy(desc(enrollments.createdAt));
    const latest = (p: string) => rows.find((r: { programType: string }) => r.programType === p);
    const derived = deriveIlsCompletionFromProviderPath({ bls: latest("bls"), acls: latest("acls") });
    // Monotonic: never downgrade a provider who already completed under the earlier ILS flow.
    const next = {
      cognitiveModulesComplete: Boolean(ils.cognitive) || derived.cognitiveModulesComplete,
      practicalSkillsSignedOff: Boolean(ils.practical) || derived.practicalSkillsSignedOff,
    };

    let updated = false;
    if (Boolean(ils.cognitive) !== next.cognitiveModulesComplete || Boolean(ils.practical) !== next.practicalSkillsSignedOff) {
      const signedAt = [latest("bls")?.practicalSignedOffAt, latest("acls")?.practicalSignedOffAt]
        .filter((d): d is Date => d instanceof Date)
        .sort((a, b) => b.getTime() - a.getTime())[0];
      await db
        .update(enrollments)
        .set({
          cognitiveModulesComplete: next.cognitiveModulesComplete,
          practicalSkillsSignedOff: next.practicalSkillsSignedOff,
          ...(next.practicalSkillsSignedOff ? { practicalSignedOffAt: signedAt ?? new Date() } : {}),
          lastActivityAt: new Date(),
        })
        .where(eq(enrollments.id, ils.id));
      updated = true;
    }
    if (next.practicalSkillsSignedOff) {
      const { ensureIlsCertificateForEnrollment } = await import("./paeds-resus-certificate-issuance");
      await ensureIlsCertificateForEnrollment(db, ils.id);
    }
    return { updated, complete: next.practicalSkillsSignedOff };
  } catch (error) {
    console.error("[ILSP path] sync failed:", error);
    return { updated: false, complete: false };
  }
}
