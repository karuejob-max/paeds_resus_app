import { describe, expect, it } from "vitest";
import { buildInstitutionBrief, describeResusOutcomes } from "./readiness-brief";

describe("resuscitation outcomes in the brief", () => {
  it("says plainly what was counted and never rates the team", () => {
    const o = describeResusOutcomes({ attempts: 5, circulationReturned: 3, notSuccessful: 2, other: 0 });
    expect(o.headline).toBe("5 resuscitation attempts: 3 with return of circulation, 2 not successful");
    expect(o.detail).toMatch(/CPR Clock/);
    expect(o.detail).toMatch(/not for judging/);
  });
  it("handles no attempts and unrecorded outcomes", () => {
    expect(describeResusOutcomes({ attempts: 0, circulationReturned: 0, notSuccessful: 0, other: 0 }).headline).toMatch(/No resuscitation attempt/);
    expect(describeResusOutcomes({ attempts: 2, circulationReturned: 1, notSuccessful: 0, other: 1 }).headline).toMatch(/1 transferred or outcome not recorded/);
  });
  it("shows the area to emergency roles, keeps it neutral, and suggests a kind debrief after unsuccessful attempts", () => {
    const base = { scopeLabel: "X", departments: [], openCriticalGaps: 0, readinessChecks30d: 0, notReadyChecks30d: 0, roleDeclines: [] };
    const b = buildInstitutionBrief({ ...base, focus: "emergency", resus: { attempts: 1, circulationReturned: 0, notSuccessful: 1, other: 0 } });
    expect(b.areas.find(a => a.key === "outcomes")?.status).toBe("unknown");
    expect(b.actions.some(a => a.id === "debrief")).toBe(true);
    const l = buildInstitutionBrief({ ...base, focus: "learning", resus: { attempts: 1, circulationReturned: 0, notSuccessful: 1, other: 0 } });
    expect(l.areas.some(a => a.key === "outcomes")).toBe(false);
  });
});
