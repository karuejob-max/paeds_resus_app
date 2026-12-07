import { and, desc, eq, ne } from "drizzle-orm";
import { enrollments } from "../../drizzle/schema";
import { reconcilePhase2Completion } from "./phase2-completion";

/**
 * The Complete Four: NERP and IERP learners get BLS, ACLS, PALS and NRP in one enrolment.
 * BLS and ACLS come through the programme itself. PALS and NRP open in sequence:
 *   PALS opens once ACLS is complete (cognitive modules, verified AHA eLearning evidence, ACLS simulations).
 *   NRP opens once PALS is complete (cognitive modules, then the PALS simulations).
 * PALS and NRP certificates are Paeds Resus certificates (Phase 1 and Phase 2, self-paced online).
 * They are never AHA eCards.
 */
export type CompleteFourCourse = "pals" | "nrp";

export type CompleteFourStep = {
  programType: "bls" | "acls" | "pals" | "nrp";
  state: "done" | "open" | "locked";
  reason: string | null;
};

async function latestEnrollment(db: any, userId: number, programType: string) {
  const rows = await db
    .select()
    .from(enrollments)
    .where(and(eq(enrollments.userId, userId), eq(enrollments.programType, programType as any), ne(enrollments.enrollmentStatus, "cancelled" as any)))
    .orderBy(desc(enrollments.id))
    .limit(1);
  return rows[0] ?? null;
}

async function simulationsComplete(db: any, userId: number, programType: "acls" | "pals" | "nrp", enrollmentId: number | null) {
  if (!enrollmentId) return false;
  const { status } = await reconcilePhase2Completion(db, { userId, enrollmentId, programType, source: "completeFour" });
  return Boolean(status.phase2Ready);
}

export type AclsCompleteness = { cognitive: boolean; evidence: boolean; simulations: boolean };

export async function getAclsCompleteness(db: any, userId: number): Promise<AclsCompleteness> {
  const acls = await latestEnrollment(db, userId, "acls");
  return {
    cognitive: Boolean(acls?.cognitiveModulesComplete),
    evidence: Boolean(acls?.elearningProofVerifiedAt || acls?.certificateVerified),
    simulations: await simulationsComplete(db, userId, "acls", acls ? Number(acls.id) : null),
  };
}

export function aclsBlockReason(c: AclsCompleteness): string | null {
  const missing: string[] = [];
  if (!c.cognitive) missing.push("the ACLS learning modules");
  if (!c.evidence) missing.push("your AHA eLearning evidence (verified)");
  if (!c.simulations) missing.push("the ACLS simulations");
  if (!missing.length) return null;
  return `PALS opens once ACLS is complete. Still to finish: ${missing.join(", ")}.`;
}

export type PalsCompleteness = { cognitive: boolean; simulations: boolean };

export async function getPalsCompleteness(db: any, userId: number): Promise<PalsCompleteness> {
  const pals = await latestEnrollment(db, userId, "pals");
  return {
    cognitive: Boolean(pals?.cognitiveModulesComplete),
    simulations: await simulationsComplete(db, userId, "pals", pals ? Number(pals.id) : null),
  };
}

export function palsBlockReason(c: PalsCompleteness): string | null {
  const missing: string[] = [];
  if (!c.cognitive) missing.push("PALS Phase 1 (learning)");
  if (!c.simulations) missing.push("PALS Phase 2 (simulations)");
  if (!missing.length) return null;
  return `NRP opens once PALS is complete. Still to finish: ${missing.join(", ")}.`;
}

/** Decide whether a Complete Four member may open PALS or NRP now. Returns the blocking reason, or null when open. */
export async function completeFourBlockReason(db: any, userId: number, programType: CompleteFourCourse): Promise<string | null> {
  if (programType === "pals") return aclsBlockReason(await getAclsCompleteness(db, userId));
  return palsBlockReason(await getPalsCompleteness(db, userId));
}

/** Create the PALS/NRP learning record once the learner may open it. Idempotent. */
export async function ensureCompleteFourEnrollment(db: any, userId: number, programType: CompleteFourCourse) {
  const existing = await latestEnrollment(db, userId, programType);
  if (existing) return existing;
  await db.insert(enrollments).values({
    userId,
    programType,
    trainingDate: new Date(),
    paymentStatus: "completed",
    amountPaid: 0,
  } as any);
  return latestEnrollment(db, userId, programType);
}

export async function getCompleteFourSteps(db: any, userId: number): Promise<CompleteFourStep[]> {
  const [bls, acls, pals, nrp] = await Promise.all([
    latestEnrollment(db, userId, "bls"),
    getAclsCompleteness(db, userId),
    getPalsCompleteness(db, userId),
    latestEnrollment(db, userId, "nrp"),
  ]);
  const aclsDone = acls.cognitive && acls.evidence && acls.simulations;
  const palsDone = pals.cognitive && pals.simulations;
  const nrpRow = nrp;
  const nrpDone = Boolean(nrpRow?.cognitiveModulesComplete) && (await simulationsComplete(db, userId, "nrp", nrpRow ? Number(nrpRow.id) : null));
  return [
    { programType: "bls", state: bls?.cognitiveModulesComplete ? "done" : "open", reason: null },
    { programType: "acls", state: aclsDone ? "done" : "open", reason: null },
    { programType: "pals", state: palsDone ? "done" : aclsDone ? "open" : "locked", reason: aclsDone ? null : aclsBlockReason(acls) },
    { programType: "nrp", state: nrpDone ? "done" : palsDone ? "open" : "locked", reason: palsDone ? null : palsBlockReason(pals) },
  ];
}
