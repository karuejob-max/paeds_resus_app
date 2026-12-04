import { describe, expect, it } from "vitest";
import { mergeEducationCoordinatorRoleKeys } from "./institution-accountability";

describe("institution workspace CPD role projection", () => {
  it("projects an active departmental education-coordinator assignment as CPD access", () => {
    expect(mergeEducationCoordinatorRoleKeys([], true)).toEqual([
      "cpd_education_coordinator",
    ]);
  });

  it("does not grant CPD access to ordinary staff", () => {
    expect(mergeEducationCoordinatorRoleKeys([], false)).toEqual([]);
  });

  it("preserves existing roles without duplicating the synthetic role", () => {
    expect(
      mergeEducationCoordinatorRoleKeys(
        ["department_head", "cpd_education_coordinator"],
        true,
      ),
    ).toEqual(["department_head", "cpd_education_coordinator"]);
  });
});
