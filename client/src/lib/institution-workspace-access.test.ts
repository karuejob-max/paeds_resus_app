import { describe, expect, it } from "vitest";
import { deriveInstitutionWorkspaceAccess } from "./institution-workspace-access";

describe("institution workspace access policy", () => {
  it("gives departmental leadership and ERCos readiness tools without making them institution-wide", () => {
    const head = deriveInstitutionWorkspaceAccess(false, ["department_head"]);
    expect(head.hasDepartmentLeadership).toBe(true);
    expect(head.hasInstitutionIers).toBe(false);
    expect(head.canOperateIers).toBe(true);
    expect(head.hasCpdRole).toBe(true);
    const erco = deriveInstitutionWorkspaceAccess(false, ["department_erco"]);
    expect(erco.hasInstitutionIers).toBe(false);
    expect(erco.canOperateIers).toBe(true);
    // ERCos may run CPD sessions for any department (owner decision 2026-12-11).
    expect(erco.hasCpdRole).toBe(true);
  });

  it("keeps institutional ERCo inside the IERS operational lane", () => {
    const access = deriveInstitutionWorkspaceAccess(false, ["institutional_erco"]);

    expect(access.hasInstitutionIers).toBe(true);
    expect(access.hasIersRole).toBe(true);
    expect(access.canOperateIers).toBe(true);
  });

  it("does not expose IERS or CPD operations to finance staff", () => {
    const access = deriveInstitutionWorkspaceAccess(false, ["finance_officer"]);

    expect(access.hasIersRole).toBe(false);
    expect(access.hasCpdRole).toBe(false);
    expect(access.canOperateIers).toBe(false);
  });
});
