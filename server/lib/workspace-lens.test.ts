import { describe, expect, it } from "vitest";
import { narrowScopeToLens } from "./workspace-lens";
import type { InstitutionScope } from "./institution-scope";

const adminErco: InstitutionScope = { kind: "admin", departmentIds: null, iersChair: false, cpdChair: false, head: false, erco: false, cpdDepartment: false };
const held = { head: [3], erco: [7], cpd_dept: [] };
const dept: InstitutionScope = { kind: "department", departmentIds: [3, 7], iersChair: false, cpdChair: false, head: true, erco: true, cpdDepartment: false };

describe("narrowScopeToLens", () => {
  it("an administrator who is also an ERCo gets only their ERCo department in the ERCo workspace", () => {
    const s = narrowScopeToLens(adminErco, { k: "erco", i: 1 }, 1, held, false);
    expect(s).toMatchObject({ kind: "department", departmentIds: [7], erco: true, head: false });
  });
  it("an administrator who also holds the Chair role gets a Chair workspace narrowed from the full admin view", () => {
    const adminChair: InstitutionScope = { ...adminErco, iersChair: true };
    expect(narrowScopeToLens(adminChair, { k: "iers_chair", i: 1 }, 1, held, false)).toMatchObject({ kind: "chair", iersChair: true, departmentIds: null });
  });
  it("head workspace is limited to the department they head, not their ERCo department", () => {
    expect(narrowScopeToLens(dept, { k: "head", i: 1 }, 1, held, false)).toMatchObject({ departmentIds: [3], head: true, erco: false });
  });
  it("a role not held leaves full scope unchanged, so a forged header grants nothing", () => {
    expect(narrowScopeToLens(dept, { k: "iers_chair", i: 1 }, 1, held, false)).toBe(dept);
    expect(narrowScopeToLens(dept, { k: "admin", i: 1 }, 1, held, false)).toBe(dept);
    expect(narrowScopeToLens(dept, { k: "cpd_dept", i: 1 }, 1, held, false)).toBe(dept);
  });
  it("preview flag is ignored for anyone who is not a platform admin", () => {
    expect(narrowScopeToLens(dept, { k: "admin", i: 1, p: true }, 1, held, false)).toBe(dept);
  });
  it("a platform admin can preview a role with a chosen department", () => {
    const s = narrowScopeToLens(adminErco, { k: "cpd_dept", i: 1, p: true, d: [9] }, 1, held, true);
    expect(s).toMatchObject({ kind: "department", departmentIds: [9], cpdDepartment: true });
  });
  it("member workspace has no management scope", () => {
    expect(narrowScopeToLens(adminErco, { k: "member", i: 1 }, 1, held, false)).toMatchObject({ kind: "none", departmentIds: [] });
  });
  it("Nursing Division workspace covers both institution-wide products", () => {
    const division: InstitutionScope = { kind: "chair", departmentIds: null, iersChair: true, cpdChair: true, head: false, erco: false, cpdDepartment: false };
    expect(narrowScopeToLens(division, { k: "nursing_division", i: 1 }, 1, held, false)).toMatchObject({ kind: "chair", departmentIds: null, iersChair: true, cpdChair: true });
  });
  it("a lens for another institution is ignored", () => {
    expect(narrowScopeToLens(adminErco, { k: "member", i: 2 }, 1, held, false)).toBe(adminErco);
  });
});
