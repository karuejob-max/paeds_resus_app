import { describe, expect, it } from "vitest";
import { ADULT_ACLS_CAUSE_CUE_TARGETS, ADULT_ACLS_SCENARIOS, advanceAdultAclsSimulation, createAdultAclsSimulation, reduceAdultAclsSimulation, type AdultAclsCommand, type AdultAclsState } from "./adult-acls-simulation-world";

const step = (s: AdultAclsState, c: AdultAclsCommand) => reduceAdultAclsSimulation(s, c);
const arrestNow = (s: AdultAclsState) => s.patient.phase === "cardiac_arrest";

/** Every case must be completable even when the learner is slow and the patient arrests mid-case. */
describe("no dead ends: any arrest can be resuscitated by the algorithm", () => {
  for (const scenario of ADULT_ACLS_SCENARIOS) {
    it(`${scenario.id}: untreated patient arrests, honest arrest care brings circulation back`, () => {
      let s = createAdultAclsSimulation(scenario.id, "team_leader", "standard");
      for (let i = 0; i < 200 && !arrestNow(s) && s.patient.phase !== "failed"; i++) s = advanceAdultAclsSimulation(s, 5);
      if (!arrestNow(s)) { return; }
      const cause = scenario.cause as string;
      const needsCause = cause === "hypoxia" || cause in ADULT_ACLS_CAUSE_CUE_TARGETS;
      const cmds: AdultAclsCommand[] = [{ type: "assess", target: "rhythm" }, { type: "start_cpr" }];
      const shockable = ["ventricular_fibrillation", "ventricular_tachycardia"].includes(s.patient.rhythm);
      if (shockable) cmds.push({ type: "defibrillate" } as AdultAclsCommand, { type: "give_epinephrine" } as AdultAclsCommand, { type: "defibrillate" } as AdultAclsCommand, { type: "defibrillate" } as AdultAclsCommand);
      else cmds.push({ type: "give_epinephrine" } as AdultAclsCommand);
      if (needsCause) {
        const treatable = (cause === "hypoxia" ? "prolonged_hypoxia" : cause) as keyof typeof ADULT_ACLS_CAUSE_CUE_TARGETS;
        cmds.push({ type: "assess", target: ADULT_ACLS_CAUSE_CUE_TARGETS[treatable][0] } as AdultAclsCommand, { type: "treat_reversible_cause", cause: treatable } as AdultAclsCommand);
      }
      if (!shockable) cmds.push({ type: "resume_cpr" } as AdultAclsCommand, { type: "resume_cpr" } as AdultAclsCommand);
      cmds.push({ type: "reassess" });
      for (const c of cmds) s = step(s, c);
      for (let i = 0; i < 3 && arrestNow(s); i++) s = step(s, { type: "reassess" });
      expect(["rosc", "post_rosc"], `${scenario.id} stuck in ${s.patient.phase}; last events: ${s.events.slice(-3).map((e) => e.description).join(" | ")}`).toContain(s.patient.phase);
    });
  }
});

describe("post-ROSC re-arrest is recoverable", () => {
  it("rosc-post-arrest: a re-arrest into VF can be shocked back", () => {
    let s = createAdultAclsSimulation("rosc-post-arrest", "team_leader", "standard");
    s.patient.hidden.cardiacOutput = 0.24;
    s = advanceAdultAclsSimulation(s, 1);
    expect(s.patient.phase, "re-arrest did not happen").toBe("cardiac_arrest");
    for (const c of [{ type: "assess", target: "rhythm" }, { type: "start_cpr" }, { type: "defibrillate" }, { type: "defibrillate" }] as AdultAclsCommand[]) s = step(s, c);
    expect(["rosc", "post_rosc"], `stuck in ${s.patient.phase}: ${s.events.slice(-3).map((e) => e.description).join(" | ")}`).toContain(s.patient.phase);
  });
});
