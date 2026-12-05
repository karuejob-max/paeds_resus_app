import { BLS_WORLD_VERSION } from "./bls-simulation-world";
import { describe, expect, it } from "vitest";
import { ADULT_ACLS_SCENARIO_VERSION } from "./adult-acls-simulation-world";
import { PHASE2_SCENARIO_VERSIONS, calculatePhase2AutomationStatus, getPhase2Requirements, scoreCardiacArrestEventLog, scoreDedicatedSimulation, supportsAutomatedPhase3Gate } from "./phase2-automation";
import { getLifeSupportRequiredPhases } from "./life-support-pathways";

describe("automated Phase 2 mastery", () => {
  it("requires multiple distinct ACLS competencies before readiness", () => {
    const requirements = getPhase2Requirements("acls");
    const attempts = requirements.flatMap((requirement) => Array.from({ length: requirement.requiredAttempts }, (_, index) => ({
      trackId: requirement.trackIds?.[0] ?? "adult_acls_world",
      scenarioId: requirement.scenarioIds?.[index] ?? `${requirement.id}-${index}`,
      score: 80,
      passed: true,
      scenarioVersion: requirement.trackIds?.includes("adult_acls_world") ? ADULT_ACLS_SCENARIO_VERSION : undefined,
    })));
    const status = calculatePhase2AutomationStatus("acls", attempts);
    expect(status.phase2Ready).toBe(true);
    expect(status.phase3Eligible).toBe(true);
    expect(status.completedRequirements).toBe(5);
    expect(status.authority).toBe("automated_simulation_mastery");
    expect(status.requirementSetVersion).toBe("phase2-v12-pals-2026-12-05");
    expect(status.governanceBoundary).toBe("does_not_issue_credential");
  });

  it("does not clear Phase 2 without all six code-team roles", () => {
    const requirements = getPhase2Requirements("acls");
    const base = requirements.filter((r) => r.id !== "team-roles").flatMap((requirement) => Array.from({ length: requirement.requiredAttempts }, (_, index) => ({
      trackId: requirement.trackIds?.[0] ?? "adult_acls_world", scenarioId: requirement.scenarioIds?.[index] ?? `${requirement.id}-${index}`, score: 80, passed: true,
      scenarioVersion: requirement.trackIds?.includes("adult_acls_world") ? ADULT_ACLS_SCENARIO_VERSION : undefined,
    })));
    const roles = ["airway_ventilation", "compressor_1", "compressor_2", "monitor_defib_coach", "iv_io_meds", "scribe"].map((scenarioId) => ({ trackId: "acls_role_drill", scenarioId, score: 100, passed: true }));
    expect(calculatePhase2AutomationStatus("acls", base).phase2Ready).toBe(false);
    expect(calculatePhase2AutomationStatus("acls", [...base, ...roles.slice(0, 5)]).phase2Ready).toBe(false);
    expect(calculatePhase2AutomationStatus("acls", [...base, ...roles]).phase2Ready).toBe(true);
  });

  it("requires distinct scenarios rather than repeated passes of one scenario", () => {
    const repeated = calculatePhase2AutomationStatus("acls", [
      { trackId: "adult_acls_world", scenarioId: "vf-pulseless-vt", score: 100, passed: true, scenarioVersion: ADULT_ACLS_SCENARIO_VERSION },
      { trackId: "adult_acls_world", scenarioId: "vf-pulseless-vt", score: 100, passed: true, scenarioVersion: ADULT_ACLS_SCENARIO_VERSION },
    ]);
    expect(repeated.requirements.find((requirement) => requirement.id === "arrest-sequence")?.complete).toBe(false);
  });

  it("excludes legacy ACLS evidence after the scoring contract changes", () => {
    const status = calculatePhase2AutomationStatus("acls", [
      { trackId: "adult_acls_world", scenarioId: "stable-narrow-tachycardia", score: 100, passed: true, scenarioVersion: "1.0.0" },
      { trackId: "adult_acls_world", scenarioId: "vf-pulseless-vt", score: 100, passed: true, scenarioVersion: "1.0.0" },
    ]);
    expect(status.phase2Ready).toBe(false);
    expect(status.completedRequirements).toBe(0);
  });

  it("fails a requirement when any attempt is marked as a critical failure", () => {
    const status = calculatePhase2AutomationStatus("pals", [{
      trackId: "abcde",
      scenarioId: "post-rosc-care",
      scenarioVersion: PHASE2_SCENARIO_VERSIONS.pals_world,
      score: 100,
      passed: true,
      criticalFailure: true,
    }]);
    expect(status.completedRequirements).toBe(0);
  });

  it("does not count a failed or below-threshold rehearsal", () => {
    const status = calculatePhase2AutomationStatus("nrp", [
      { trackId: "nrp_world", scenarioId: "newborn-persistent-bradycardia", score: 69, passed: true },
      { trackId: "nrp_world", scenarioId: "newborn-not-breathing", score: 95, passed: false },
    ]);
    expect(status.phase2Ready).toBe(false);
    expect(status.completedRequirements).toBe(0);
    expect(status.nextAction).toContain("Initial newborn steps");
  });

  it("excludes rejected evidence but counts review-required evidence", () => {
    const requirement = getPhase2Requirements("pals").find((r) => r.id === "after-arrest")!;
    const rejected = calculatePhase2AutomationStatus("pals", [{
      trackId: requirement.trackIds?.[0] ?? "abcde",
      scenarioId: "post-rosc-care",
      scenarioVersion: PHASE2_SCENARIO_VERSIONS.pals_world,
      score: 100,
      passed: true,
      evidenceStatus: "rejected",
    }]);
    expect(rejected.completedRequirements).toBe(0);

    const reviewRequired = calculatePhase2AutomationStatus("pals", [{
      trackId: requirement.trackIds?.[0] ?? "abcde",
      scenarioId: "post-rosc-care",
      scenarioVersion: PHASE2_SCENARIO_VERSIONS.pals_world,
      score: 100,
      passed: true,
      evidenceStatus: "review_required",
    }]);
    expect(reviewRequired.completedRequirements).toBe(1);
  });

  it("excludes formative-only evidence from Phase 2 mastery", () => {
    const requirement = getPhase2Requirements("pals").find((r) => r.id === "after-arrest")!;
    const formative = calculatePhase2AutomationStatus("pals", [{
      trackId: requirement.trackIds?.[0] ?? "abcde",
      scenarioId: "post-rosc-care",
      scenarioVersion: PHASE2_SCENARIO_VERSIONS.pals_world,
      score: 100,
      passed: true,
      evidenceStatus: "formative_only",
    }]);
    expect(formative.completedRequirements).toBe(0);
    expect(formative.phase2Ready).toBe(false);
  });

  it("scores dedicated evidence conservatively and caps the result", () => {
    expect(scoreDedicatedSimulation({ recognition: 90, interventionSelection: 85, sequencing: 80, execution: 75, reassessment: 90, teamPerformance: 80 }, 0)).toBe(83);
    expect(scoreDedicatedSimulation({ recognition: 100 }, 4)).toBe(60);
    expect(scoreDedicatedSimulation({}, 0)).toBe(0);
  });

  it("keeps Heartsaver fail-closed until its counted scenario has server replay authority", () => {
    expect(getLifeSupportRequiredPhases("heartsaver")).toContain("phase2");
    expect(getPhase2Requirements("heartsaver")).toEqual([]);
    expect(calculatePhase2AutomationStatus("heartsaver", []).nextAction).toContain("not available");
  });

  it("does not let PALS or NRP mastery imply automated Phase 3 booking", () => {
    expect(supportsAutomatedPhase3Gate("acls")).toBe(true);
    expect(supportsAutomatedPhase3Gate("pals")).toBe(true);
    expect(supportsAutomatedPhase3Gate("nrp")).toBe(false);
    const pals = calculatePhase2AutomationStatus("pals", [{
      trackId: "abcde",
      scenarioId: "pals-assessment",
      score: 100,
      passed: true,
    }]);
    expect(pals.phase3Eligible).toBe(false);
  });

  it("scores a complete CPR-GPS arrest sequence without trusting client scores", () => {
    const result = scoreCardiacArrestEventLog([
      { type: "cpr_gps_action", description: "Cardiac arrest recognized — CPR started" },
      { type: "cpr_gps_action", description: "VF/pVT detected" },
      { type: "cpr_gps_action", description: "Shock delivered" },
      { type: "cpr_gps_action", description: "ROSC ACHIEVED" },
    ]);
    expect(result).toEqual({ score: 100, passed: true });
  });

  it("BLS Phase 2 is live: four groups, ready only when each is cleared with passing, harm-free runs", () => {
    expect(getLifeSupportRequiredPhases("bls")).toContain("phase2");
    expect(getPhase2Requirements("bls")).toHaveLength(4);
    const run = (scenarioId: string, over: Record<string, unknown> = {}) => ({ trackId: "bls_world", scenarioId, score: 100, passed: true, scenarioVersion: BLS_WORLD_VERSION, ...over });
    const other = calculatePhase2AutomationStatus("bls", [{ trackId: "cardiac_arrest", scenarioId: "first-minutes-instructor-loop", score: 100, passed: true }]);
    expect(other.phase2Ready).toBe(false);
    const all = ["adult-witnessed-collapse", "child-two-rescuer-arrest", "infant-lone-rescuer-arrest", "adult-choking", "infant-choking", "pregnant-woman-arrest", "opioid-overdose"].map((id) => run(id));
    const ready = calculatePhase2AutomationStatus("bls", all);
    expect(ready.phase2Ready).toBe(true);
    expect(ready.phase3Eligible).toBe(true);
    expect(ready.governanceBoundary).toBe("does_not_issue_credential");
    // one harmful run, a sub-pass score, or a stale version does not count
    expect(calculatePhase2AutomationStatus("bls", [run("adult-witnessed-collapse", { criticalFailure: true }), ...all.slice(1)]).phase2Ready).toBe(false);
    expect(calculatePhase2AutomationStatus("bls", [run("adult-witnessed-collapse", { score: 60, passed: false }), ...all.slice(1)]).phase2Ready).toBe(false);
    expect(calculatePhase2AutomationStatus("bls", [run("adult-witnessed-collapse", { scenarioVersion: "0.9.0" }), ...all.slice(1)]).phase2Ready).toBe(false);
    // two special situations are required, one is not enough
    expect(calculatePhase2AutomationStatus("bls", all.slice(0, 6)).phase2Ready).toBe(false);
  });

  it("derives the Phase 2 ACLS scenario version from the live engine so the two cannot drift", () => {
    expect(PHASE2_SCENARIO_VERSIONS.adult_acls_world).toBe(ADULT_ACLS_SCENARIO_VERSION);
  });

  it("counts ACLS attempts saved under the live engine version and rejects stale-version attempts", () => {
    const requirements = getPhase2Requirements("acls");
    const build = (version: string) => requirements.flatMap((requirement) => Array.from({ length: requirement.requiredAttempts }, (_, index) => ({
      trackId: requirement.trackIds[0],
      scenarioId: requirement.scenarioIds?.[index % (requirement.scenarioIds?.length ?? 1)] ?? `scenario-${requirement.id}-${index}`,
      score: 100,
      passed: true,
      scenarioVersion: requirement.trackIds.includes("adult_acls_world") ? version : undefined,
    })));
    expect(calculatePhase2AutomationStatus("acls", build(ADULT_ACLS_SCENARIO_VERSION)).phase2Ready).toBe(true);
    expect(calculatePhase2AutomationStatus("acls", build("1.2.0")).phase2Ready).toBe(false);
  });
});

describe("ACLS competency requirement", () => {
  it("requires every one of the adult scenarios", async () => {
    const { ADULT_ACLS_SCENARIOS } = await import("./adult-acls-simulation-world");
    const ids = getPhase2Requirements("acls").flatMap((r) => r.scenarioIds ?? []);
    expect([...ids].sort()).toEqual(ADULT_ACLS_SCENARIOS.map((s) => s.id).sort());
    for (const r of getPhase2Requirements("acls").filter((x) => x.scenarioIds)) expect(r.requiredAttempts).toBe(r.scenarioIds!.length);
  });

  it("keeps counting earlier-version clears for unchanged scenarios, but not for scenarios added later", () => {
    const old = (scenarioId: string) => ({ trackId: "adult_acls_world", scenarioId, score: 90, passed: true, scenarioVersion: "1.5.0" });
    const r = calculatePhase2AutomationStatus("acls", [old("vf-pulseless-vt"), old("pea"), old("asystole"), old("tamponade-arrest")]);
    // VF changed in 1.7.0 (runs to the second antiarrhythmic dose), so its old clear no longer counts; unchanged PEA and asystole still do.
    expect(r.requirements.find((x) => x.id === "arrest-sequence")!.attempts).toBe(2);
    expect(r.requirements.find((x) => x.id === "special-circumstances")!.attempts).toBe(0);
    expect(calculatePhase2AutomationStatus("acls", [{ ...old("pea"), scenarioVersion: "0.9.0" }]).requirements.find((x) => x.id === "arrest-sequence")!.attempts).toBe(0);
  });
});
