import { describe, expect, it } from "vitest";
import { canonicalizeDepartmentLabel } from "./clinical-departments";
import { divisionAwareLabel, isNursingDivisionName } from "./nursing-division";

describe("Nursing Division", () => {
  it("recognises the older names", () => {
    for (const n of ["Nursing Administration", "Administration Nursing", "nursing admin", "Nursing Division"]) expect(isNursingDivisionName(n)).toBe(true);
    for (const n of ["ICU", "Nursing Education", "Administration", null]) expect(isNursingDivisionName(n)).toBe(false);
  });
  it("renames them to Nursing Division", () => expect(canonicalizeDepartmentLabel("Nursing Administration")).toBe("Nursing Division"));
  it("uses division titles for head and deputy only there", () => {
    expect(divisionAwareLabel("dept_head", "Head", "Nursing Division")).toContain("Director of Nursing");
    expect(divisionAwareLabel("dept_head_deputy", "Deputy Head", "Nursing Division")).toContain("Deputy DNS");
    expect(divisionAwareLabel("dept_head", "Head", "ICU")).toBe("Head");
  });
});
