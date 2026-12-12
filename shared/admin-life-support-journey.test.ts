import { describe, expect, it } from "vitest";
import { buildAdminCourseJourney, type AdminCourseJourneyInput } from "./admin-life-support-journey";
import { getPhase2Requirements } from "./phase2-automation";
import { ADULT_ACLS_SCENARIO_VERSION } from "./adult-acls-simulation-world";
import { BLS_WORLD_VERSION } from "./bls-simulation-world";
import { ACLS_DRILL_ROLES } from "./acls-role-drills";
import { MEGACODE_VERSION } from "./acls-megacode";

function base(course: AdminCourseJourneyInput["course"], overrides: Partial<AdminCourseJourneyInput> = {}): AdminCourseJourneyInput {
  return {
    course,
    enrollmentId: 1,
    cognitiveComplete: true,
    proofSubmittedAt: "2026-12-01T00:00:00Z",
    proofVerifiedAt: "2026-12-04T00:00:00Z",
    proofRejectedAt: null,
    proofRejectionReason: null,
    blsCognitiveComplete: true,
    blsPhase2Complete: true,
    attempts: [],
    rolesPassed: [],
    externalPhase2: false,
    externalPhase3: false,
    signedOff: false,
    masteryRecord: null,
    paymentStatus: "completed",
    amountPaidKes: 0,
    waivers: [{ benefitType: "free", discountPercent: null, reason: "Paid outside the platform", redeemedAt: "2026-11-29T00:00:00Z" }],
    programme: { kind: "none" },
    finalExam: null,
    ...overrides,
  };
}

function passAll(course: "acls" | "bls", trackId: string, version: string, withMegacode = true) {
  const runs = getPhase2Requirements(course).filter((req) => req.trackIds?.includes(trackId)).flatMap((req) => (req.scenarioIds ?? []).map((scenarioId) => ({ trackId, scenarioId, score: 85, passed: true, evidenceStatus: "review_required" as const, criticalFailure: false, scenarioVersion: version, createdAt: "2026-12-11T00:00:00Z" })));
  return course === "acls" && withMegacode ? [...runs, { trackId: "acls_megacode", scenarioId: "megacode", score: 78, passed: true, evidenceStatus: "review_required" as const, criticalFailure: false, scenarioVersion: MEGACODE_VERSION, createdAt: "2026-12-12T00:00:00Z" }] : runs;
}

describe("buildAdminCourseJourney", () => {
  it("shows an ACLS learner with every situation and role cleared as ready for Phase 3", () => {
    const view = buildAdminCourseJourney(base("acls", { attempts: passAll("acls", "adult_acls_world", ADULT_ACLS_SCENARIO_VERSION), rolesPassed: [...ACLS_DRILL_ROLES] }));
    expect(view.phase2.complete).toBe(true);
    expect(view.phase2.source).toBe("simulations");
    expect(view.phase2.requirements.every((req) => req.complete && req.missing.length === 0)).toBe(true);
    expect(view.simulations.rolesPassed).toBe(6);
    expect(view.phase3Ready).toBe(true);
    expect(view.access.label).toBe("AHA Direct, fee waived");
    expect(view.phase3Checks.find((check) => check.key === "fee")?.detail).toBe("Fee waived by an admin access code");
  });

  it("names the situations and roles still to clear, and ignores critical or failed runs", () => {
    const attempts = passAll("acls", "adult_acls_world", ADULT_ACLS_SCENARIO_VERSION).map((attempt) =>
      attempt.scenarioId === "pea" ? { ...attempt, criticalFailure: true } : attempt.scenarioId === "asystole" ? { ...attempt, score: 60, passed: false } : attempt);
    const view = buildAdminCourseJourney(base("acls", { attempts, rolesPassed: ACLS_DRILL_ROLES.slice(0, 4) }));
    const arrest = view.phase2.requirements.find((req) => req.id === "arrest-sequence")!;
    expect(arrest.done).toBe(2);
    expect(arrest.missing).toHaveLength(2);
    const roles = view.phase2.requirements.find((req) => req.id === "team-roles")!;
    expect(roles.done).toBe(4);
    expect(roles.missing).toHaveLength(2);
    expect(view.phase2.complete).toBe(false);
    expect(view.phase3Ready).toBe(false);
  });

  it("holds ACLS Phase 3 until BLS Phase 2 is done, as booking does", () => {
    const view = buildAdminCourseJourney(base("acls", { blsPhase2Complete: false, attempts: passAll("acls", "adult_acls_world", ADULT_ACLS_SCENARIO_VERSION), rolesPassed: [...ACLS_DRILL_ROLES] }));
    const check = view.phase3Checks.find((item) => item.key === "bls_phase2")!;
    expect(check.met).toBe(false);
    expect(check.enforcedAtBooking).toBe(true);
    expect(view.phase3Ready).toBe(false);
  });

  it("asks a new ACLS learner for the megacode, but keeps a learner whose Phase 2 was complete before it counted", () => {
    const withoutMegacode = passAll("acls", "adult_acls_world", ADULT_ACLS_SCENARIO_VERSION, false);
    const fresh = buildAdminCourseJourney(base("acls", { attempts: withoutMegacode, rolesPassed: [...ACLS_DRILL_ROLES] }));
    expect(fresh.phase2.complete).toBe(false);
    expect(fresh.phase2.requirements.find((r) => r.id === "megacode")!.missing).toEqual(["one passed megacode"]);
    const earlier = buildAdminCourseJourney(base("acls", { attempts: withoutMegacode, rolesPassed: [...ACLS_DRILL_ROLES], masteryRecord: { completedAt: "2026-12-12T09:00:00Z", active: true, requirementSetVersion: "phase2-v13-pals-nrp-2026-12-05" } }));
    expect(earlier.phase2.complete).toBe(true);
    expect(earlier.phase2.requirements.find((r) => r.id === "megacode")).toMatchObject({ complete: true, exempt: true });
    expect(earlier.phase3Ready).toBe(true);
  });

  it("completes BLS Phase 2 from the eight situations and leaves out eLearning and the final exam", () => {
    const view = buildAdminCourseJourney(base("bls", { proofVerifiedAt: null, proofSubmittedAt: null, attempts: passAll("bls", "bls_world", BLS_WORLD_VERSION) }));
    expect(view.phase2.complete).toBe(true);
    expect(view.phase3Checks.some((check) => check.key === "elearning")).toBe(false);
    expect(view.finalExam.label).toBe("Not part of BLS");
  });

  it("holds an IERP learner at the fee until it is paid in full", () => {
    const view = buildAdminCourseJourney(base("acls", {
      waivers: [],
      attempts: passAll("acls", "adult_acls_world", ADULT_ACLS_SCENARIO_VERSION),
      rolesPassed: [...ACLS_DRILL_ROLES],
      programme: { kind: "ierp", paidKes: 5000, totalKes: 15000, paidInFull: false, phase1Verified: true, profileReady: true },
    }));
    const fee = view.phase3Checks.find((check) => check.key === "fee")!;
    expect(fee.met).toBe(false);
    expect(fee.enforcedAtBooking).toBe(true);
    expect(view.phase3Ready).toBe(false);
    expect(view.access.label).toBe("IERP");
  });
});
