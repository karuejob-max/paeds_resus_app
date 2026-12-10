import { describe, expect, it } from "vitest";
import { postShockStory, treatmentStory, reassessStory, assessStory, afterFirstChecks, failureStory, firstActionLabel, openingStory, pulseStory, stimulateStory, whoFrom, FIRST_ACTIONS, ASSESS_PHRASES } from "./acls-narrative";

const f = whoFrom({ name: "Akinyi", sex: "female" });
const m = whoFrom({ name: "Omar", sex: "male" });

describe("story voice", () => {
  it("is told with the patient's name and pronouns", () => {
    expect(stimulateStory(f, "unresponsive")).toContain("Akinyi");
    expect(pulseStory(m, "absent")).toContain("his neck");
    expect(firstActionLabel("stimulate", f)).toContain("her shoulders");
  });
  it("never names a diagnosis, a rhythm or says it is an arrest or the right answer", () => {
    const text = [openingStory(f, 34), ...FIRST_ACTIONS.map((a) => firstActionLabel(a, f)), afterFirstChecks(f, "absent"), afterFirstChecks(f, "adequate"), pulseStory(f, "absent"), failureStory(f, "Assess at least one cue relevant to the selected cause before treating it")].join(" ");
    expect(text).not.toMatch(/cardiac arrest|brady|tachy|fibrillation|asystole|correct|wrong|well done|incorrect/i);
  });
  it("reports a rejected cause treatment as the team asking what was checked, without revealing the cause", () => {
    const s = failureStory(f, "The selected reversible cause does not match the scenario findings");
    expect(s).not.toMatch(/hypo|tension|tamponade|embol|kal/i);
    expect(failureStory(f, "Assess at least one cue relevant to the selected cause before treating it")).toMatch(/looked|check/i);
  });
  it("has a plain-language phrase for every assessment", () => {
    for (const k of ["breathing", "pulse", "spo2", "rhythm", "neck_veins", "bleeding", "trachea", "breath_sounds"]) expect(ASSESS_PHRASES[k]).toBeTruthy();
  });
});

describe("treatment and finding wording", () => {
  it("tells treatments as actions, without saying whether they worked", () => {
    for (const l of ["Start CPR", "Give oxygen", "Defibrillate", "Epinephrine", "Treat hyperkalaemia", "Atropine"]) {
      expect(treatmentStory(f, l)).not.toMatch(/works|worked|improv|recover|correct|wrong|ROSC|cardiac arrest/i);
    }
  });
  it("turns terse cues into things seen, felt or heard", () => {
    const st = (target: string, v: string) => assessStory(f, target, { observations: { [target]: v }, patient: {} } as never);
    expect(st("trachea", "Deviated away from the right chest")).toBe("You feel where the windpipe sits. Deviated away from the right chest.");
    expect(st("airway_history", "Missed dialysis this week.")).toBe("The nurse tells you: “Missed dialysis this week.”");
    expect(st("neck_veins", "distended")).toContain("You look at her neck. Distended.");
  });

  it("reads the ECG back to the learner by case", () => {
    expect(treatmentStory(f, "Obtain 12-lead ECG", "acs-to-vf")).toContain("ST elevation");
    expect(treatmentStory(f, "Obtain 12-lead ECG", "stable-wide-complex-tachycardia")).toContain("wide-complex");
    expect(treatmentStory(f, "Obtain 12-lead ECG")).toContain("handed to you");
  });

  it("tells the leader what a pause to reassess shows, without naming a rhythm or cause", () => {
    const a = reassessStory(f, true);
    expect(a).toContain("Akinyi");
    expect(a).toContain("no pulse");
    expect(a).not.toMatch(/asystole|fibrillation|arrest|tamponade|pneumothorax/i);
    expect(reassessStory(f, true, null, false)).toContain("epinephrine yet");
    expect(reassessStory(f, true, null, true)).not.toContain("epinephrine");
    expect(reassessStory(f, false)).toContain("only judge by how she looks");
    expect(reassessStory(f, false, { spo2: 93 })).toContain("saturation 93 percent");
    expect(reassessStory(f, false, { spo2: 93 })).not.toContain("Without the monitor");
    expect(reassessStory(f, false, { heartRate: 112, systolicBp: 96, diastolicBp: 58, spo2: 93 })).toContain("heart rate 112, blood pressure 96/58, saturation 93 percent");
  });

  it("narrates the rhythm check after a shock without naming the rhythm", () => {
    const x = postShockStory(f);
    expect(x).toContain("Akinyi");
    expect(x).not.toMatch(/fibrillation|asystole|tachycardia|arrest/i);
  });
});

import { rhythmTrace } from "./acls-narrative";
import { createAdultAclsSimulation, reduceAdultAclsSimulation } from "./adult-acls-simulation-world";

describe("sinus rhythm outside 60 to 100 is named by its rate", () => {
  it("describes a fast or slow sinus trace as fast or slow", () => {
    expect(rhythmTrace("sinus_rhythm", 108)).toContain("fast");
    expect(rhythmTrace("sinus_rhythm", 42)).toContain("slow");
    expect(rhythmTrace("sinus_rhythm", 80)).not.toMatch(/fast|slow/);
  });
  it("accepts sinus tachycardia for a post-ROSC rate of 108 and rejects normal sinus rhythm", () => {
    let s = createAdultAclsSimulation("rosc-post-arrest", "learner", "standard");
    s = reduceAdultAclsSimulation(s, { type: "assess", target: "rhythm" } as never);
    const wrong = reduceAdultAclsSimulation(s, { type: "identify_rhythm", rhythm: "sinus_rhythm" } as never);
    expect(wrong.events.at(-1)?.correct).not.toBe(true);
    const right = reduceAdultAclsSimulation(s, { type: "identify_rhythm", rhythm: "sinus_tachycardia" } as never);
    expect(right.events.at(-1)?.correct).toBe(true);
  });
});
