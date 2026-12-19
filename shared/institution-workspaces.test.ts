import { describe, expect, it } from "vitest";
import { applyWorkspaceToAccess, deriveWorkspaces, encodeWorkspaceLens, landingSection, parseWorkspaceLens, type WorkspaceRoleLine } from "./institution-workspaces";

const roles: WorkspaceRoleLine[] = [
  { key: "erco-1", label: "Departmental ERCo", scope: "NBU", departmentId: 7, workspace: "erco" },
  { key: "head-1", label: "Departmental Head", scope: "Paeds", departmentId: 3, workspace: "head" },
  { key: "head-2", label: "Departmental Head", scope: "NBU", departmentId: 7, workspace: "head" },
  { key: "cpd-1", label: "Departmental CPD Coordinator", scope: "Paeds", departmentId: 3, workspace: "cpd_dept", pending: true },
];

describe("deriveWorkspaces", () => {
  it("gives one workspace per capacity, merging departments, and always a member workspace", () => {
    const { options, waiting } = deriveWorkspaces({ roles, isInstitutionAdmin: true, isPlatformAdmin: false });
    expect(options.map(o => o.kind)).toEqual(["admin", "iers_chair", "cpd_chair", "nursing_division", "head", "erco", "cpd_dept", "member"]);
    expect(options.find(o => o.kind === "head")).toMatchObject({ departmentIds: [3, 7], scopeText: "Paeds, NBU", preview: false });
    expect(options.find(o => o.kind === "erco")?.departmentIds).toEqual([7]);
    expect(waiting).toEqual([{ label: "Departmental CPD Coordinator", scope: "Paeds" }]);
  });
  it("a pending appointment is not a workspace until accepted", () => {
    expect(deriveWorkspaces({ roles, isInstitutionAdmin: false, isPlatformAdmin: false }).options.some(o => o.kind === "cpd_dept")).toBe(false);
  });
  it("a person with no roles only has the member workspace", () => {
    expect(deriveWorkspaces({ roles: [], isInstitutionAdmin: false, isPlatformAdmin: false }).options.map(o => o.kind)).toEqual(["member"]);
  });
  it("platform admins can preview every other workspace, marked as previews", () => {
    const { options } = deriveWorkspaces({ roles: [], isInstitutionAdmin: false, isPlatformAdmin: true });
    expect(options.map(o => o.kind)).toEqual(["admin", "iers_chair", "cpd_chair", "nursing_division", "head", "erco", "cpd_dept", "member"]);
    expect(options.filter(o => o.preview).map(o => o.kind)).toContain("admin");
    expect(options.find(o => o.kind === "erco")).toMatchObject({ preview: true, needsDepartment: true });
    expect(options.find(o => o.kind === "member")?.preview).toBe(false);
  });
  it("deputies resolve to the same workspace as the chair", () => {
    const { options } = deriveWorkspaces({ roles: [{ key: "iers_deputy_chair-4", label: "Deputy Emergency Readiness Chair", scope: "Whole institution", workspace: "iers_chair" }], isInstitutionAdmin: false, isPlatformAdmin: false });
    expect(options.map(o => o.kind)).toEqual(["iers_chair", "member"]);
  });
});

describe("applyWorkspaceToAccess", () => {
  const admin = { isInstitutionAdmin: true, roleKeys: ["department_erco"], canViewAccountability: true, canManageDepartmentRoles: false };
  it("an institution administrator keeps write access while viewing another workspace", () => {
    expect(applyWorkspaceToAccess(admin, "erco", true)).toEqual({ isInstitutionAdmin: true, roleKeys: ["department_erco"], canViewAccountability: true, canManageDepartmentRoles: true });
  });
  it("the administrator workspace keeps administration", () => { expect(applyWorkspaceToAccess(admin, "admin", false).isInstitutionAdmin).toBe(true); });
  it("never widens: a non-admin cannot become admin by choosing the admin workspace", () => {
    expect(applyWorkspaceToAccess({ ...admin, isInstitutionAdmin: false, canViewAccountability: false }, "admin", false)).toMatchObject({ isInstitutionAdmin: false, canViewAccountability: false });
  });
  it("member workspace has no management", () => {
    expect(applyWorkspaceToAccess(admin, "member", false)).toEqual({ isInstitutionAdmin: true, roleKeys: [], canViewAccountability: true, canManageDepartmentRoles: true });
  });
});

describe("lens", () => {
  it("round-trips and rejects junk", () => {
    const lens = { k: "erco" as const, i: 9, d: [3, 7], p: true };
    expect(parseWorkspaceLens(encodeWorkspaceLens(lens))).toEqual(lens);
    expect(parseWorkspaceLens("not json")).toBeNull();
    expect(parseWorkspaceLens('{"k":"root","i":1}')).toBeNull();
    expect(parseWorkspaceLens('{"k":"erco","i":-1}')).toBeNull();
    expect(parseWorkspaceLens('{"k":"erco","i":1,"d":["x"]}')).toBeNull();
    expect(parseWorkspaceLens(undefined)).toBeNull();
  });
  it("opens each workspace where its work is", () => {
    expect(landingSection("erco")).toBe("overview"); expect(landingSection("cpd_dept")).toBe("overview"); expect(landingSection("admin")).toBe("overview");
  });
});
