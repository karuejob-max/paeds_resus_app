import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { enrollments } from "../../drizzle/schema";
import { getAhaAccessDecision } from "./aha-access";
import { codeReadyLockedMessage, codeReadyOpened } from "./code-ready-access";
import type { CodeReadyFeature } from "@shared/code-ready-pricing";

/**
 * Code Ready's third step (KES 2,000) opens the ACLS simulations. The team room was already held back; this holds back
 * the solo ACLS cases and the megacode the same way (owner instruction 2026-12-18). Only a learner whose ONLY route to
 * ACLS is Code Ready is held: AHA-direct, ILSP, NERP/IERP and every other pathway are unaffected, and admins pass.
 */
export function isAclsSimulationLocked(input: { pathway: string | null | undefined; features: readonly CodeReadyFeature[] }): boolean {
  return input.pathway === "code_ready" && !input.features.includes("acls_team_simulations");
}

export type AclsSimAccess = { locked: false } | { locked: true; message: string; paidKes: number };

export function isAclsEvidenceSubmitted(input: { submittedAt?: unknown; rejectedAt?: unknown }): boolean {
  return Boolean(input.submittedAt) && !input.rejectedAt;
}

export async function aclsSimulationAccess(db: any, user: { id: number; role?: string | null }): Promise<AclsSimAccess> {
  if (user.role === "admin") return { locked: false };
  try {
    const { features, paidKes } = await codeReadyOpened(db, user.id);
    const decision = await getAhaAccessDecision(db, user.id, "acls", new Date(), "read");
    // Do not fail open for a Code Ready learner merely because the payment
    // feature lookup is incomplete or the learner is between payment stages.
    const isCodeReadyLearner = decision.pathway === "code_ready" || features.length > 0;
    if (isCodeReadyLearner && !features.includes("acls_team_simulations")) {
      return { locked: true, message: codeReadyLockedMessage(paidKes), paidKes };
    }
    if (isCodeReadyLearner && typeof db?.select === "function") {
      const [enrollment] = await db.select({
        elearningProofSubmittedAt: enrollments.elearningProofSubmittedAt,
        elearningProofRejectedAt: enrollments.elearningProofRejectedAt,
      }).from(enrollments).where(and(
        eq(enrollments.userId, user.id),
        eq(enrollments.programType, "acls"),
      )).limit(1);
      if (!isAclsEvidenceSubmitted({ submittedAt: enrollment?.elearningProofSubmittedAt, rejectedAt: enrollment?.elearningProofRejectedAt })) {
        return {
          locked: true,
          message: enrollment?.elearningProofRejectedAt
            ? "Your AHA ACLS pre-work evidence was rejected. Correct and resubmit the score screenshot/PDF and completion certificate before starting ACLS simulations."
            : "Submit your AHA ACLS pre-work evidence (passing score, score screenshot/PDF, and completion certificate) before starting ACLS simulations.",
          paidKes,
        };
      }
    }
    if (!isCodeReadyLearner) return { locked: false };
    if (!isAclsSimulationLocked({ pathway: decision.pathway, features })) return { locked: false };
    return { locked: true, message: codeReadyLockedMessage(paidKes), paidKes };
  } catch (error) {
    // A lookup failure must never lock out a learner on another pathway.
    console.warn("[CodeReady] ACLS simulation gate skipped:", error instanceof Error ? error.message : error);
    return { locked: false };
  }
}

export async function assertAclsSimulationsOpen(db: any, user: { id: number; role?: string | null }): Promise<void> {
  const access = await aclsSimulationAccess(db, user);
  if (access.locked) throw new TRPCError({ code: "FORBIDDEN", message: access.message });
}
