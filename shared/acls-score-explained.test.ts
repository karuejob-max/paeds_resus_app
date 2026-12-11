import { describe, expect, it } from "vitest";
import { createAdultAclsSimulation, getAdultAclsScoreBreakdown, reduceAdultAclsSimulation, type AdultAclsCommand, type AdultAclsScenarioId } from "./adult-acls-simulation-world";
import { buildDebrief } from "./acls-debrief";

const A = (target: string): AdultAclsCommand => ({ type: "assess", target } as AdultAclsCommand);
const REASSESS: AdultAclsCommand = { type: "reassess" };
const END: AdultAclsCommand = { type: "end_rehearsal" };
const UP: AdultAclsCommand = { type: "adjust_pacer", deltaMa: 10 };
/** Pace at 20 mA, step up to `ma`, confirm both captures, add 10 mA, confirm again. */
const paceUntil = (steps: number): AdultAclsCommand[] => [{ type: "give_sedation", drug: "analgesia" }, { type: "pace" }, ...Array(steps).fill(UP), { type: "check_pacer", kind: "electrical" }, { type: "check_pacer", kind: "mechanical" }, UP, { type: "check_pacer", kind: "mechanical" }];
const play = (id: AdultAclsScenarioId, commands: AdultAclsCommand[]) => commands.reduce((s, c) => reduceAdultAclsSimulation(s, c), createAdultAclsSimulation(id));

describe("a refused button is explained, never punished", () => {
  it("repeating atropine, or pacing after the rate has recovered, does not cost points", () => {
    for (const extra of [{ type: "give_atropine" }, { type: "pace" }] as AdultAclsCommand[]) {
      const state = play("unstable-bradycardia", [A("rhythm"), { type: "give_atropine" }, extra, REASSESS, END]);
      expect(state.criticalFailures).toHaveLength(0);
      expect(getAdultAclsScoreBreakdown(state).score).toBe(100);
    }
  });
  it("spamming a refused button never passes a case by itself", () => {
    const state = play("unstable-bradycardia", [A("rhythm"), ...Array(6).fill({ type: "give_chronotrope", agent: "epinephrine" }), REASSESS, END]);
    expect(getAdultAclsScoreBreakdown(state).score).toBeLessThan(70);
  });
});

describe("the debrief says exactly what held the score back", () => {
  it("pacing before atropine: names the missing atropine and the order", () => {
    const state = play("unstable-bradycardia", [A("rhythm"), ...paceUntil(3), { type: "give_atropine" }, REASSESS, END]);
    const b = getAdultAclsScoreBreakdown(state);
    expect(b.score).toBe(60);
    expect(b.capped).toBe(true);
    const text = b.reasons.join(" | ");
    expect(text).toContain("held at 60");
    expect(text).toContain("Not done: Give atropine");
    expect(text).toContain("Pacing came before atropine");
    const d = buildDebrief({ state, breakdown: b, score: b.score });
    expect(d.checks.find((c) => c.id === "action")!.detail).toContain("Missing: Give atropine");
    expect(d.lostPoints.length).toBeGreaterThan(1);
  });
  it("a genuinely harmful action is named, not hidden behind a generic line", () => {
    const state = play("unstable-bradycardia", [A("rhythm"), { type: "give_atropine" }, { type: "defibrillate" }, REASSESS, END]);
    expect(getAdultAclsScoreBreakdown(state).reasons.join(" ")).toContain("Critical error: Defibrillation is not therapeutically indicated");
  });
  it("VF that stops before the second antiarrhythmic dose names the missing doses", () => {
    const state = play("vf-pulseless-vt", [A("rhythm"), { type: "start_cpr" }, { type: "defibrillate" }, { type: "give_epinephrine" }, { type: "defibrillate" }, { type: "give_antiarrhythmic" }, { type: "defibrillate" }]);
    expect(getAdultAclsScoreBreakdown(state).missing).toContain("Give the second antiarrhythmic dose (amiodarone 150 mg)");
  });
});

describe("VF that reaches a pulse early", () => {
  it("is not held back for a second antiarrhythmic dose the patient no longer needs", () => {
    const state = play("vf-pulseless-vt", [A("rhythm"), { type: "start_cpr" }, { type: "defibrillate" }, { type: "give_epinephrine" }, { type: "defibrillate" }, { type: "give_antiarrhythmic" }, { type: "defibrillate" }, REASSESS]);
    expect(state.events.some((e) => e.type === "rosc")).toBe(true);
    expect(getAdultAclsScoreBreakdown(state).missing).not.toContain("Give the second antiarrhythmic dose (amiodarone 150 mg)");
  });
});

describe("symptomatic bradycardia: three different right answers", () => {
  const win = (id: AdultAclsScenarioId, path: AdultAclsCommand[]) => { const s = play(id, path); expect(s.criticalFailures).toHaveLength(0); expect(getAdultAclsScoreBreakdown(s).score).toBe(100); };
  it("atropine works", () => win("unstable-bradycardia", [A("rhythm"), { type: "give_atropine" }, REASSESS, END]));
  it("pacing works (atropine would be a poor choice)", () => win("high-grade-av-block", [A("rhythm"), ...paceUntil(4), REASSESS, END]));
  it("an infusion is an accepted bridge in high-grade block", () => win("high-grade-av-block", [A("rhythm"), { type: "give_chronotrope", agent: "dopamine" }, REASSESS, END]));
  it("atropine fails and there is no pacer: epinephrine infusion", () => win("bradycardia-no-pacer", [A("rhythm"), { type: "give_atropine" }, { type: "give_chronotrope", agent: "epinephrine" }, REASSESS, END]));
  it("atropine fails and there is no pacer: dopamine infusion, after a refused pace attempt", () => win("bradycardia-no-pacer", [A("rhythm"), { type: "give_atropine" }, { type: "pace" }, { type: "give_chronotrope", agent: "dopamine" }, REASSESS, END]));
  it("stopping at atropine in the no-pacer case does not clear it", () => {
    const s = play("bradycardia-no-pacer", [A("rhythm"), { type: "give_atropine" }, REASSESS, END]);
    expect(getAdultAclsScoreBreakdown(s).score).toBeLessThan(70);
    expect(getAdultAclsScoreBreakdown(s).missing).toContain("Start an epinephrine or dopamine infusion to raise the rate");
  });
});
