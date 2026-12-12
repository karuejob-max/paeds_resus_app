import { describe, expect, it } from "vitest";
import { calculatePhase2AutomationStatus, getPhase2Requirements } from "./phase2-automation";
import { getLifeSupportRequiredPhases } from "./life-support-pathways";
import { getSimulationScenarioCatalog } from "./simulation-scenario-catalog";
import { BLS_SCENARIOS } from "./bls-simulation-world";
import { PALS_SCENARIOS } from "./pals-simulation-world";
import { NRP_SITUATIONS } from "./nrp-situations";
import { buildMegacode } from "./acls-megacode";
import type { PracticeLabProgramType } from "./practice-lab-types";

const QUALIFYING_PROGRAMS: readonly PracticeLabProgramType[] = ["bls", "acls", "pals", "nrp", "heartsaver"];
const ALL_SIMULATION_PROGRAMS: readonly PracticeLabProgramType[] = QUALIFYING_PROGRAMS;

describe("Simulation Hub public-release policy", () => {
  it("keeps the Phase 2 course matrix explicit and complete", () => {
    expect(QUALIFYING_PROGRAMS.every((course) => getLifeSupportRequiredPhases(course).includes("phase2"))).toBe(true);

    for (const course of QUALIFYING_PROGRAMS) {
      const requirements = getPhase2Requirements(course);
      if (requirements.length === 0) {
        expect(calculatePhase2AutomationStatus(course, []).nextAction, `${course} must fail closed when no authoritative requirement exists`).toContain("not available");
      }
      for (const requirement of requirements) {
        expect(requirement.minimumScore, `${course}/${requirement.id} threshold`).toBeGreaterThanOrEqual(70);
        expect(requirement.requiredAttempts, `${course}/${requirement.id} attempts`).toBeGreaterThan(0);
        expect(requirement.trackIds?.length ?? 0, `${course}/${requirement.id} track scope`).toBeGreaterThan(0);
      }
    }
  });

  it("ensures every qualifying requirement is reachable from the learner scenario catalog", () => {
    for (const course of QUALIFYING_PROGRAMS) {
      const scenarios = getSimulationScenarioCatalog(course);
      const requirements = getPhase2Requirements(course);
      for (const requirement of requirements) {
        // Role drills are delivered by the ACLS role-drill panel, not the scenario catalog.
        if (requirement.trackIds?.includes("acls_role_drill")) continue;
        // BLS situations are delivered by the dedicated /bls-practice page; each must exist in its engine.
        if (requirement.trackIds?.includes("bls_world")) {
          const ids = BLS_SCENARIOS.map((s) => s.id as string);
          expect(requirement.scenarioIds?.every((id) => ids.includes(id)), `${course}/${requirement.id} scenarios must exist in the BLS engine`).toBe(true);
          continue;
        }
        // PALS situations are delivered by the dedicated /pals-practice page; each must exist in its engine.
        if (requirement.trackIds?.includes("pals_world")) {
          const ids = PALS_SCENARIOS.map((s) => s.id as string);
          expect(requirement.scenarioIds?.every((id) => ids.includes(id)), `${course}/${requirement.id} scenarios must exist in the PALS engine`).toBe(true);
          continue;
        }
        // The ACLS megacode is delivered by the hub's Megacode card: every patient it can deal must be a catalog scenario.
        if (requirement.trackIds?.includes("acls_megacode")) {
          const ids = scenarios.filter((s) => s.trackId === "adult_acls_world").map((s) => s.id as string);
          for (let seed = 1; seed <= 50; seed++) {
            expect(buildMegacode(seed).every((id) => ids.includes(id)), `${course}/${requirement.id} patients must be ACLS catalog scenarios`).toBe(true);
          }
          continue;
        }
        if (requirement.trackIds?.includes("nrp_situations")) {
          const ids = NRP_SITUATIONS.map((s) => s.id as string);
          expect(requirement.scenarioIds?.every((id) => ids.includes(id)), `${course}/${requirement.id} scenarios must exist in the NRP engine`).toBe(true);
          continue;
        }
        const matching = scenarios.filter((scenario) =>
          (!requirement.trackIds || requirement.trackIds.includes(scenario.trackId)) &&
          (!requirement.scenarioIds || requirement.scenarioIds.includes(scenario.id)),
        );
        expect(matching.length, `${course}/${requirement.id} must have a catalog scenario`).toBeGreaterThan(0);
      }
    }
  });

  it("keeps all five course lanes discoverable", () => {
    for (const course of ALL_SIMULATION_PROGRAMS) {
      expect(getSimulationScenarioCatalog(course).length, `${course} scenario catalog`).toBeGreaterThan(0);
    }
    expect(getSimulationScenarioCatalog("bls").every((scenario) => scenario.supportedPrograms.includes("bls"))).toBe(true);
  });
});
