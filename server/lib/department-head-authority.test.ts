import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  institutionAdmin: false,
  nursingDivisionAdmin: false,
  nursingDivisionId: 99 as number | null,
  activeHeadOfDepartment: false,
}));

vi.mock("./institution-access", () => ({
  isInstitutionAdmin: vi.fn(async () => state.institutionAdmin),
}));
vi.mock("./nursing-division", () => ({
  isNursingDivisionAdministrator: vi.fn(async () => state.nursingDivisionAdmin),
  findNursingDivisionDepartment: vi.fn(async () => (state.nursingDivisionId == null ? null : { id: state.nursingDivisionId, departmentName: "Nursing Division" })),
}));
vi.mock("./institution-product-roles", () => ({ assertInstitutionProductRole: vi.fn() }));

import { assertCanManageDepartmentHead } from "./institution-role-authority";

/** The only query this check makes is "is the caller the active Head of this department?". */
const db = {
  select: () => ({ from: () => ({ where: () => ({ limit: async () => (state.activeHeadOfDepartment ? [{ id: 1 }] : []) }) }) }),
} as any;
const user = { id: 7, role: "user" as const, email: "nurse@example.test" };

describe("who may appoint or end a Departmental Head or Deputy", () => {
  beforeEach(() => {
    state.institutionAdmin = false;
    state.nursingDivisionAdmin = false;
    state.nursingDivisionId = 99;
    state.activeHeadOfDepartment = false;
  });

  it("lets an institution administrator change either slot anywhere", async () => {
    state.institutionAdmin = true;
    await expect(assertCanManageDepartmentHead(db, user, 1, 5, "primary")).resolves.toEqual({ authority: "institution_admin" });
    await expect(assertCanManageDepartmentHead(db, user, 1, 99, "primary")).resolves.toEqual({ authority: "institution_admin" });
  });

  it("stops a Deputy (or anyone who is not the active Head) from appointing the Head", async () => {
    await expect(assertCanManageDepartmentHead(db, user, 1, 5, "primary")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(assertCanManageDepartmentHead(db, user, 1, 5, "deputy")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("stops a Head from replacing themselves but lets them appoint their own Deputy", async () => {
    state.activeHeadOfDepartment = true;
    await expect(assertCanManageDepartmentHead(db, user, 1, 5, "primary")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(assertCanManageDepartmentHead(db, user, 1, 5, "deputy")).resolves.toEqual({ authority: "department_head" });
  });

  it("lets the Nursing Division appoint ward Heads, but not change its own Head", async () => {
    state.nursingDivisionAdmin = true;
    await expect(assertCanManageDepartmentHead(db, user, 1, 5, "primary")).resolves.toEqual({ authority: "department_head" });
    await expect(assertCanManageDepartmentHead(db, user, 1, 99, "primary")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(assertCanManageDepartmentHead(db, user, 1, 99, "deputy")).resolves.toEqual({ authority: "department_head" });
  });

  it("keeps department-less actions (ending appointments, Hospital Covers) for administrators and the Nursing Division", async () => {
    state.activeHeadOfDepartment = true;
    await expect(assertCanManageDepartmentHead(db, user, 1)).rejects.toMatchObject({ code: "FORBIDDEN" });
    state.nursingDivisionAdmin = true;
    await expect(assertCanManageDepartmentHead(db, user, 1)).resolves.toEqual({ authority: "department_head" });
  });
});
