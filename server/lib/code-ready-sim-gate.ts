import { TRPCError } from "@trpc/server";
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

export async function aclsSimulationAccess(db: any, user: { id: number; role?: string | null }): Promise<AclsSimAccess> {
  if (user.role === "admin") return { locked: false };
  try {
    const { features, paidKes } = await codeReadyOpened(db, user.id);
    if (!features.length) return { locked: false };
    const decision = await getAhaAccessDecision(db, user.id, "acls", new Date(), "read");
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
