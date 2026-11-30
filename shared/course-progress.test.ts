import { describe, expect, it } from "vitest";
import { courseProgressText } from "./course-progress";

describe("courseProgressText", () => {
  it("describes unfinished courses in plain words", () => {
    expect(courseProgressText([{ programType: "bls", cognitiveModulesComplete: true, practicalSkillsSignedOff: false }, { programType: "acls", cognitiveModulesComplete: false, practicalSkillsSignedOff: false }]))
      .toBe("BLS: online done, practical not yet signed off; ACLS: online modules in progress");
  });
  it("skips finished courses, held certificates and unknown programmes", () => {
    expect(courseProgressText([{ programType: "bls", cognitiveModulesComplete: true, practicalSkillsSignedOff: true }, { programType: "acls", cognitiveModulesComplete: false, practicalSkillsSignedOff: false }, { programType: "fellowship", cognitiveModulesComplete: false, practicalSkillsSignedOff: false }], ["acls"])).toBe("");
  });
});
