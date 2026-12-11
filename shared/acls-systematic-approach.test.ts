import { describe, expect, it } from "vitest";
import { APPROACH_STEPS, airwayFeedback, airwayFinding, blsDecision, helpFeedback, nextStep, stimulateFinding, visibleActions, STEP_ASSESSMENTS } from "./acls-systematic-approach";

describe("systematic approach", () => {
  it("runs scene -> stimulate -> help -> breathing/pulse -> ABCD -> cause, in that order", () => {
    expect(APPROACH_STEPS).toEqual(["scene", "responsive", "help", "bls", "airway", "breathing", "circulation", "disability", "cause"]);
    expect(nextStep("cause")).toBeNull();
    expect(nextStep("scene")).toBe("responsive");
  });
  it("never offers the rhythm before circulation, and never offers rhythm treatments before it is assessed", () => {
    for (const [step, items] of Object.entries(STEP_ASSESSMENTS)) {
      if (step !== "circulation") expect(items!.some((i) => i.target === "rhythm")).toBe(false);
    }
    expect(visibleActions("circulation", false)).not.toContain("Atropine");
    expect(visibleActions("circulation", false)).not.toContain("Synchronized cardioversion");
    expect(visibleActions("circulation", true)).toContain("Atropine");
    // Bradycardia that fails atropine with no pacer needs a chronotropic infusion; both agents must be offered once the rhythm is known.
    expect(visibleActions("circulation", true)).toEqual(expect.arrayContaining(["Epinephrine infusion", "Dopamine infusion"]));
    expect(visibleActions("circulation", false)).not.toContain("Epinephrine infusion");
    expect(visibleActions("circulation", false)).toContain("Support perfusion");
  });
  it("only offers each step its own actions", () => {
    expect(visibleActions("breathing", true, true)).toEqual(["Give oxygen", "Assist ventilation", "Naloxone", "Treat tension pneumothorax"]);
    expect(visibleActions("airway", true)).toEqual([]);
    expect(visibleActions("disability", true)).toEqual([]);
  });
  it("requires both breathing and pulse checks, then decides arrest vs pulse present", () => {
    expect(blsDecision("absent", true, false)).toBe("wait");
    expect(blsDecision("absent", true, true)).toBe("arrest");
    expect(blsDecision("reduced", true, true)).toBe("pulse_present");
    expect(blsDecision("adequate", false, true)).toBe("wait");
  });
  it("insists on calling for help when consciousness is reduced", () => {
    expect(helpFeedback("unresponsive", false).ok).toBe(false);
    expect(helpFeedback("altered", false).ok).toBe(false);
    expect(helpFeedback("alert", false).ok).toBe(true);
    expect(helpFeedback("unresponsive", true).ok).toBe(true);
  });
  it("teaches airway choices that fit the level of consciousness", () => {
    expect(airwayFeedback("alert", "none").ok).toBe(true);
    expect(airwayFeedback("alert", "opa").ok).toBe(false);
    expect(airwayFeedback("unresponsive", "opa").ok).toBe(true);
    expect(airwayFeedback("unresponsive", "none").ok).toBe(false);
    expect(airwayFeedback("altered", "opa").ok).toBe(false);
    expect(airwayFeedback("altered", "npa").ok).toBe(true);
    expect(airwayFeedback("unresponsive", "suction").ok).toBe(false);
  });
  it("describes findings without naming a rhythm", () => {
    for (const m of ["alert", "confused", "altered", "unresponsive"] as const) {
      expect(`${stimulateFinding(m)} ${airwayFinding(m)}`).not.toMatch(/brady|tachy|fibrillation|asystole|rhythm/i);
    }
  });
});

import { ARREST_ASSESSMENTS, ARREST_STEPS, nextArrestStep, visibleArrestActions } from "./acls-systematic-approach";
describe("arrest steps", () => {
  it("goes CPR -> rhythm -> shock/drugs -> causes and hides shock/drugs until the rhythm is known", () => {
    expect(ARREST_STEPS).toEqual(["cpr", "rhythm", "treat", "capno", "causes"]);
    expect(nextArrestStep("causes")).toBeNull();
    expect(visibleArrestActions("cpr", false)).toContain("Start CPR");
    expect(visibleArrestActions("treat", false)).toEqual([]);
    expect(visibleArrestActions("treat", true)).toContain("Defibrillate");
    expect(ARREST_ASSESSMENTS.cpr).toEqual([]);
  });

  it("keeps cause treatments and ACS items out of view until earned", () => {
    expect(visibleActions("breathing", false)).not.toContain("Treat tension pneumothorax");
    expect(visibleActions("breathing", false, true)).toContain("Treat tension pneumothorax");
    expect(visibleActions("circulation", false)).not.toContain("Give aspirin");
    expect(visibleActions("circulation", true)).toContain("Give aspirin");
  });
});
