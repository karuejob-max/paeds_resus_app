import { describe, expect, it } from "vitest";
import { resolveBriefAccess } from "./brief-access";

const none = { admin: false, institutionErco: false, institutionCpd: false, headDepartments: [], ercoDepartments: [], cpdDepartments: [] };

describe("who sees which brief", () => {
  it("administrators see everything", () => {
    expect(resolveBriefAccess({ ...none, admin: true })).toMatchObject({ departmentIds: null, focus: "all" });
  });
  it("institution ERCo sees emergency readiness across the institution", () => {
    expect(resolveBriefAccess({ ...none, institutionErco: true })).toMatchObject({ departmentIds: null, focus: "emergency" });
  });
  it("institution CPD coordinator sees learning across the institution", () => {
    expect(resolveBriefAccess({ ...none, institutionCpd: true })).toMatchObject({ departmentIds: null, focus: "learning" });
  });
  it("department roles are limited to their own departments", () => {
    expect(resolveBriefAccess({ ...none, headDepartments: [3] })).toMatchObject({ departmentIds: [3], focus: "all" });
    expect(resolveBriefAccess({ ...none, ercoDepartments: [4] })).toMatchObject({ departmentIds: [4], focus: "emergency" });
    expect(resolveBriefAccess({ ...none, cpdDepartments: [5] })).toMatchObject({ departmentIds: [5], focus: "learning" });
  });
  it("a department role never widens to the whole institution, even with an institution role", () => {
    expect(resolveBriefAccess({ ...none, institutionCpd: true, ercoDepartments: [4] })?.departmentIds).toEqual([4]);
  });
  it("people with no relevant role see nothing", () => {
    expect(resolveBriefAccess(none)).toBeNull();
  });
});
