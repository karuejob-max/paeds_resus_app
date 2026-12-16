import { describe, expect, it } from "vitest";
import { reviewSample, signOffBlocks } from "./code-ready-handson";
import { ACLS_SKILL_ITEM_IDS, evaluateAclsSkills } from "./acls-skills-checklist";

const ready = { paidInFull: true, blsCourseDone: true, aclsCourseDone: true, blsSimulationsDone: true, aclsSimulationsDone: true, blsChecklistPassed: true, aclsChecklistPassed: true, videoUploaded: true };

describe("Code Ready hands-on rules", () => {
  it("signs off only when nothing is missing", () => {
    expect(signOffBlocks(ready)).toEqual([]);
    expect(signOffBlocks({ ...ready, videoUploaded: false, paidInFull: false })).toHaveLength(2);
  });
  it("samples a fifth of the month's days, at least one, the same way every time", () => {
    expect(reviewSample([], "2027-01")).toEqual([]);
    expect(reviewSample([7], "2027-01")).toEqual([7]);
    const ids = Array.from({ length: 20 }, (_, i) => i + 1);
    const first = reviewSample(ids, "2027-01");
    expect(first).toHaveLength(4);
    expect(reviewSample(ids, "2027-01")).toEqual(first);
  });
  it("needs every ACLS skill and rejects unknown ids", () => {
    const all = Object.fromEntries(ACLS_SKILL_ITEM_IDS.map((i) => [i, true]));
    expect(new Set(ACLS_SKILL_ITEM_IDS).size).toBe(ACLS_SKILL_ITEM_IDS.length);
    expect(evaluateAclsSkills(all).passed).toBe(true);
    expect(evaluateAclsSkills({ ...all, "arrest-shock": false }).missing).toEqual(["arrest-shock"]);
    expect(evaluateAclsSkills({ ...all, other: true }).passed).toBe(false);
  });
});
