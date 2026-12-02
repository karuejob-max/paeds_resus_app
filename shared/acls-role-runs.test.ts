import { describe, expect, it } from "vitest";
import { ADULT_ACLS_SCENARIOS } from "./adult-acls-simulation-world";
import { ACLS_DRILL_ROLES } from "./acls-role-drills";
import { ROLE_CALLS, buildLeaderPath, buildRoleRun, roleRunQuestions, roleRunScenarios, scoreRoleRun } from "./acls-role-runs";

describe("ACLS live role runs", () => {
  it("builds a short, non-repeating leader script for every scenario", () => {
    for (const sc of ADULT_ACLS_SCENARIOS) {
      const path = buildLeaderPath(sc.id as any);
      expect(path.length, sc.id).toBeGreaterThanOrEqual(1); expect(path.length).toBeLessThanOrEqual(12);
      for (let i = 1; i < path.length; i++) expect(path[i].command.type === path[i - 1].command.type && JSON.stringify(path[i].command) === JSON.stringify(path[i - 1].command)).toBe(false);
    }
  });
  it("every role has at least one scenario it can run, and calls are well formed", () => {
    for (const role of ACLS_DRILL_ROLES) {
      expect(roleRunScenarios(role).length, role).toBeGreaterThan(0);
      for (const call of Object.values(ROLE_CALLS[role])) { expect(call.options.length).toBeGreaterThanOrEqual(3); expect(call.correct).toBeLessThan(call.options.length); expect(call.why.length).toBeGreaterThan(10); }
    }
  });
  it("compressors only run arrest cases", () => {
    for (const id of roleRunScenarios("compressor_1")) expect(["vf-pulseless-vt", "pea", "asystole", "reversible-cause-arrest", "tamponade-arrest", "hyperkalaemia-arrest", "hypothermia-arrest", "pulmonary-embolism-arrest", "high-grade-av-block", "unstable-bradycardia", "unstable-tachycardia"]).toContain(id);
    expect(roleRunScenarios("compressor_1")).toContain("vf-pulseless-vt");
  });
  it("shuffles options per seed but keeps the right answer text, and scores", () => {
    const base = buildRoleRun("monitor_defib_coach", "vf-pulseless-vt").filter((s) => s.call);
    for (const seed of [1, 2, 3]) {
      const qs = roleRunQuestions("monitor_defib_coach", "vf-pulseless-vt", seed);
      expect(qs.length).toBe(base.length);
      qs.forEach((q, i) => expect(q.options[q.correct]).toBe(base[i].call!.options[base[i].call!.correct]));
      const all = Object.fromEntries(qs.map((q) => [String(q.step), q.correct]));
      expect(scoreRoleRun(qs, all).passed).toBe(true);
      expect(scoreRoleRun(qs, {}).passed).toBe(false);
    }
  });
  it("passes at 80 percent", () => {
    const qs = roleRunQuestions("scribe", "vf-pulseless-vt", 5);
    const answers = Object.fromEntries(qs.map((q) => [String(q.step), q.correct]));
    const wrong = { ...answers, [String(qs[0].step)]: (qs[0].correct + 1) % qs[0].options.length };
    expect(scoreRoleRun(qs, wrong).passed).toBe(qs.length >= 5);
  });

  it("gives the IV/IO role a cause-specific call, including IV calcium for hyperkalaemia", () => {
    const run = buildRoleRun("iv_io_meds", "hyperkalaemia-arrest");
    const step = run.find((x) => x.key === "treat_reversible_cause:hyperkalaemia");
    expect(step?.call?.options[step.call.correct]).toMatch(/IV calcium/);
    expect(roleRunQuestions("iv_io_meds", "hyperkalaemia-arrest", 3).some((q) => q.itemId.includes("hyperkalaemia"))).toBe(true);
    for (const id of ["tamponade-arrest", "hypothermia-arrest", "pulmonary-embolism-arrest"] as const)
      expect(buildRoleRun("iv_io_meds", id).some((x) => x.key.startsWith("treat_reversible_cause:") && x.call)).toBe(true);
    // The general hypovolaemia call is untouched.
    expect(buildRoleRun("iv_io_meds", "pea").some((x) => x.key === "treat_reversible_cause" && x.call)).toBe(true);
  });
});
