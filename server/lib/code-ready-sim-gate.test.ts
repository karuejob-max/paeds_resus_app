import { beforeEach, describe, expect, it, vi } from "vitest";
import { unlockedFeatures } from "../../shared/code-ready-pricing";

const opened = vi.hoisted(() => ({ value: { features: [] as string[], paidKes: 0 } }));
const decision = vi.hoisted(() => ({ value: { allowed: true, pathway: "code_ready" as string | null } }));
vi.mock("./code-ready-access", async (orig) => ({ ...(await orig<typeof import("./code-ready-access")>()), codeReadyOpened: async () => opened.value }));
vi.mock("./aha-access", () => ({ getAhaAccessDecision: async () => decision.value }));

import { aclsSimulationAccess, assertAclsSimulationsOpen, isAclsEvidenceSubmitted, isAclsSimulationLocked } from "./code-ready-sim-gate";

const paid = (kes: number) => { opened.value = { features: unlockedFeatures(kes, { cohortHandsOnReady: true }), paidKes: kes }; };
const learner = { id: 5, role: "user" };

describe("Code Ready holds the solo ACLS simulations until the third step is paid", () => {
  beforeEach(() => { decision.value = { allowed: true, pathway: "code_ready" }; });

  it("pure rule: only a Code Ready-only learner without the simulations feature is held", () => {
    expect(isAclsSimulationLocked({ pathway: "code_ready", features: unlockedFeatures(3_000) })).toBe(true);
    expect(isAclsSimulationLocked({ pathway: "code_ready", features: unlockedFeatures(5_000) })).toBe(false);
    expect(isAclsSimulationLocked({ pathway: "independent", features: [] })).toBe(false);
    expect(isAclsSimulationLocked({ pathway: null, features: [] })).toBe(false);
  });

  it("holds a learner who has paid through step 2 (KES 3,000), naming the next step and its price", async () => {
    paid(3_000);
    const access = await aclsSimulationAccess({}, learner);
    expect(access).toMatchObject({ locked: true, paidKes: 3_000 });
    expect((access as { message: string }).message).toContain("KES 2,000 opens ACLS simulation practice");
    await expect(assertAclsSimulationsOpen({}, learner)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("opens at step 3 (KES 5,000) and stays open after step 4", async () => {
    paid(5_000);
    expect(await aclsSimulationAccess({}, learner)).toEqual({ locked: false });
    paid(7_000);
    await expect(assertAclsSimulationsOpen({}, learner)).resolves.toBeUndefined();
  });

  it("never holds an admin or a non-Code-Ready learner, but holds a Code Ready learner before payment", async () => {
    paid(3_000);
    expect(await aclsSimulationAccess({}, { id: 1, role: "admin" })).toEqual({ locked: false });
    decision.value = { allowed: true, pathway: "independent" };
    opened.value = { features: [], paidKes: 0 };
    expect(await aclsSimulationAccess({}, learner)).toEqual({ locked: false });
    decision.value = { allowed: true, pathway: "code_ready" };
    opened.value = { features: [], paidKes: 0 };
    expect(await aclsSimulationAccess({}, learner)).toMatchObject({ locked: true, paidKes: 0 });
  });

  it("requires AHA evidence for a Code Ready learner at the actual access query", async () => {
    paid(5_000);
    const select = vi.fn().mockReturnValue({
      from: () => ({ where: () => ({ limit: async () => [{ elearningProofSubmittedAt: null, elearningProofRejectedAt: null }] }) }),
    });
    expect(await aclsSimulationAccess({ select }, learner)).toMatchObject({ locked: true, paidKes: 5_000 });
  });

  it("opens the evidence gate for submitted or verified proof, but not missing or rejected proof", () => {
    expect(isAclsEvidenceSubmitted({})).toBe(false);
    expect(isAclsEvidenceSubmitted({ submittedAt: new Date() })).toBe(true);
    expect(isAclsEvidenceSubmitted({ submittedAt: new Date(), rejectedAt: new Date() })).toBe(false);
    expect(isAclsEvidenceSubmitted({ submittedAt: new Date(), rejectedAt: null })).toBe(true);
  });
});
