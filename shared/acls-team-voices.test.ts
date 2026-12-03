import { describe, expect, it } from "vitest";
import { ADULT_ACLS_CAUSE_CUE_TARGETS } from "./adult-acls-simulation-world";
import { whoFrom } from "./acls-narrative";
import { causeOf, pendingVoice } from "./acls-team-voices";

const who = whoFrom({ name: "Omar", sex: "male" });
const base = { seed: "17", observed: new Set<string>(), handled: new Set<string>(), actionsInStage: 3, who };

describe("team voices", () => {
  it("stays quiet until the leader has worked for a moment", () => {
    expect(pendingVoice({ ...base, scenarioId: "reversible-cause-arrest", actionsInStage: 1 })).toBeNull();
  });
  it("only points at real cues of this case", () => {
    const cues = ADULT_ACLS_CAUSE_CUE_TARGETS.tension_pneumothorax;
    const v = pendingVoice({ ...base, scenarioId: "reversible-cause-arrest" })!;
    expect(cues).toContain(v.target);
    expect(causeOf("reversible-cause-arrest")).toBe("tension_pneumothorax");
  });
  it("asks the leader to look and never states the finding", () => {
    for (const id of ["reversible-cause-arrest", "tamponade-arrest", "hyperkalaemia-arrest", "pea"] as const) {
      const v = pendingVoice({ ...base, scenarioId: id })!;
      expect(v.text).not.toMatch(/pneumothorax|tamponade|hyperkal|deviat|hypovol|dialysis/i);
    }
  });
  it("does not repeat a cue the leader already checked or already heard", () => {
    const first = pendingVoice({ ...base, scenarioId: "reversible-cause-arrest" })!;
    const second = pendingVoice({ ...base, scenarioId: "reversible-cause-arrest", handled: new Set([first.id]) })!;
    expect(second.target).not.toBe(first.target);
    const all = new Set<string>(ADULT_ACLS_CAUSE_CUE_TARGETS.tension_pneumothorax);
    expect(pendingVoice({ ...base, scenarioId: "reversible-cause-arrest", observed: all })).toBeNull();
  });
  it("says nothing in cases that have no reversible-cause cues", () => {
    expect(pendingVoice({ ...base, scenarioId: "unstable-bradycardia" })).toBeNull();
    expect(pendingVoice({ ...base, scenarioId: "vf-pulseless-vt" })).toBeNull();
  });
  it("is the same person every time for the same run", () => {
    const a = pendingVoice({ ...base, scenarioId: "pea" })!; const b = pendingVoice({ ...base, scenarioId: "pea" })!;
    expect(a).toEqual(b);
  });
});
