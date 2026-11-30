import { describe, expect, it } from "vitest";
import { buildInstitutionBrief, buildMyBrief, departmentStatus, type DepartmentFacts } from "./readiness-brief";

const me = { isNurse: true, licence: "verified" as const, lifeSupportProof: true, upcomingShifts: 5, rolesToAccept: 0, courses: ["BLS"], cpdSessions12m: 3, skillFollowups: [], rolesPerformed: 2, rolesTotal: 8 };
const dept = (o: Partial<DepartmentFacts> = {}): DepartmentFacts => ({ id: 1, name: "Paeds", staff: 10, nurses: 10, nursesLicenceVerified: 10, nursesWithLifeSupportProof: 5, rotaDaysCovered: 14, utlPending: 0, utlConfirmed: 7, utlDeclined: 0, openSkillFollowups: 0, overdueSkillFollowups: 0, ...o });

describe("my brief", () => {
  it("says ready when everything is in order", () => { expect(buildMyBrief(me).overall).toBe("good"); });
  it("puts the licence first and never blocks on BLS/ACLS", () => {
    const b = buildMyBrief({ ...me, licence: "none", lifeSupportProof: false });
    expect(b.actions[0].id).toBe("licence");
    expect(b.overall).toBe("urgent");
    expect(buildMyBrief({ ...me, lifeSupportProof: false }).overall).toBe("good");
  });
  it("asks for a role answer and practice, overdue first", () => {
    const b = buildMyBrief({ ...me, rolesToAccept: 2, skillFollowups: [{ roleLabel: "Airway", dueOn: "2026-12-10", overdue: true }] });
    expect(b.actions.map(a => a.id)).toEqual(["accept-roles", "skill-Airway", "portfolio"]);
  });
});

describe("institution brief", () => {
  it("is honest when there is no data", () => {
    expect(buildInstitutionBrief({ scopeLabel: "X", departments: [], openCriticalGaps: 0, readinessChecks30d: 0, notReadyChecks30d: 0, roleDeclines: [] }).overall).toBe("unknown");
  });
  it("ranks licences and missing rotas first and names the departments", () => {
    const b = buildInstitutionBrief({ scopeLabel: "Consolata", departments: [dept({ nursesLicenceVerified: 2 }), dept({ id: 2, name: "ICU", rotaDaysCovered: 0 })], openCriticalGaps: 0, readinessChecks30d: 0, notReadyChecks30d: 0, roleDeclines: [] });
    expect(b.overall).toBe("urgent");
    expect(b.actions.filter(a => a.priority === 1).map(a => a.id).sort()).toEqual(["licences", "rotas"]);
    expect(b.actions.find(a => a.id === "rotas")!.title).toContain("ICU");
  });
  it("classifies departments", () => {
    expect(departmentStatus(dept())).toBe("good");
    expect(departmentStatus(dept({ rotaDaysCovered: 5 }))).toBe("attention");
    expect(departmentStatus(dept({ utlDeclined: 1 }))).toBe("urgent");
    expect(departmentStatus(dept({ nurses: 0 }))).toBe("unknown");
  });
  it("separates nurses who must upload a licence from licences waiting for review", () => {
    const b = buildInstitutionBrief({ scopeLabel: "X", departments: [dept({ nursesLicenceVerified: 2, nursesLicencePending: 3 })], openCriticalGaps: 0, readinessChecks30d: 0, notReadyChecks30d: 0, roleDeclines: [] });
    expect(b.actions.find(a => a.id === "licences")!.count).toBe(5);
    expect(b.actions.find(a => a.id === "licences-review")!.count).toBe(3);
  });
});
