import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { scopeAllows, type InstitutionScope } from "./institution-scope";

const base: InstitutionScope = { kind: "none", departmentIds: [], iersChair: false, cpdChair: false, head: false, erco: false, cpdDepartment: false };

describe("scopeAllows", () => {
  it("lets administrators do everything and unlinked people nothing", () => {
    expect(scopeAllows({ ...base, kind: "admin", departmentIds: null }, "iers")).toBe(true);
    expect(scopeAllows(base, "any")).toBe(false);
  });
  it("gives the Emergency Readiness Chair readiness but not CPD, and the CPD Chairperson the reverse", () => {
    const readinessChair = { ...base, kind: "chair" as const, departmentIds: null, iersChair: true };
    const cpdChair = { ...base, kind: "chair" as const, departmentIds: null, cpdChair: true };
    expect(scopeAllows(readinessChair, "iers")).toBe(true);
    expect(scopeAllows(readinessChair, "cpd")).toBe(false);
    expect(scopeAllows(cpdChair, "cpd")).toBe(true);
    expect(scopeAllows(cpdChair, "iers")).toBe(false);
  });
  it("lets a departmental ERCo into readiness only, a departmental CPD coordinator into CPD only, and a head into both", () => {
    expect(scopeAllows({ ...base, kind: "department", departmentIds: [1], erco: true }, "iers")).toBe(true);
    expect(scopeAllows({ ...base, kind: "department", departmentIds: [1], erco: true }, "cpd")).toBe(false);
    expect(scopeAllows({ ...base, kind: "department", departmentIds: [1], cpdDepartment: true }, "cpd")).toBe(true);
    expect(scopeAllows({ ...base, kind: "department", departmentIds: [1], head: true }, "iers")).toBe(true);
    expect(scopeAllows({ ...base, kind: "department", departmentIds: [1], head: true }, "cpd")).toBe(true);
  });
});

describe("scoped endpoints are wired to the scope gate", () => {
  const read = (file: string) => readFileSync(join(__dirname, "..", "routers", file), "utf8");
  it("no longer uses the administrator-only gate for staff, activations, equipment and quality reads", () => {
    const institution = read("institution.ts");
    for (const name of ["getStaffMembers", "getEquipmentAuditLogs", "getEquipmentDeficitAlerts", "submitEquipmentAuditLog", "getCohortProgress"]) {
      const body = institution.slice(institution.indexOf(`  ${name}: protectedProcedure`)).split(/\n  [A-Za-z0-9_]+: protectedProcedure/)[0];
      expect(body, name).toContain("assertInstitutionScope(");
      expect(body, name).not.toContain("assertInstitutionAccess(");
    }
    expect(read("iers.ts").slice(read("iers.ts").indexOf("listInstitutionActivations")).split(/\n  [A-Za-z0-9_]+: protectedProcedure/)[0]).toContain("assertInstitutionScope(");
    expect(read("institutional-qi.ts")).not.toMatch(/await assertInstitutionAccess\(db, ctx\.user, input\.institutionalAccountId\)/);
  });
  it("keeps payment proof and phone numbers away from department roles", () => {
    expect(read("institution.ts")).toContain('totalPaidAmount: null, phase1ProofUrl: null, staffPhone: null');
  });
  it("lets department leaders correct a wrong department, and keeps interns out of department lists", () => {
    const institution = read("institution.ts");
    const body = institution.slice(institution.indexOf("  reallocateInstitutionStaffDepartment: protectedProcedure")).split(/\n  [A-Za-z0-9_]+: protectedProcedure/)[0];
    expect(body).toContain("assertInstitutionScope(");
    expect(body).not.toContain("assertInstitutionAccess(");
    const candidates = institution.slice(institution.indexOf("  getDepartmentNurseCandidates: protectedProcedure")).split(/\n  [A-Za-z0-9_]+: protectedProcedure/)[0];
    expect(candidates).toContain("INTERN_DESIGNATIONS");
    expect(read("institution-department-staff.ts")).toContain("notIntern");
    expect(read("institution-accountability.ts")).toContain("INTERN_DESIGNATIONS");
  });
});
