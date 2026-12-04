import { describe, expect, it } from "vitest";
import { BLS_SKILL_ITEM_IDS, BLS_SKILLS_STATIONS, evaluateBlsSkills } from "./bls-skills-checklist";

const all = Object.fromEntries(BLS_SKILL_ITEM_IDS.map((i) => [i, true]));
describe("BLS skills checklist", () => {
  it("has unique item ids and covers the five curriculum skill areas", () => {
    expect(new Set(BLS_SKILL_ITEM_IDS).size).toBe(BLS_SKILL_ITEM_IDS.length);
    expect(BLS_SKILLS_STATIONS.length).toBe(5);
  });
  it("passes only when every item is done", () => {
    expect(evaluateBlsSkills(all).passed).toBe(true);
    expect(evaluateBlsSkills({ ...all, recoil: false })).toMatchObject({ passed: false, missing: ["recoil"] });
    expect(evaluateBlsSkills({}).passed).toBe(false);
  });
  it("rejects unknown item ids", () => {
    expect(evaluateBlsSkills({ ...all, made_up: true })).toMatchObject({ passed: false, unknown: ["made_up"] });
  });
});
