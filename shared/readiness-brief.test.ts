import { describe, expect, it } from "vitest";
import { describeChanges, buildInstitutionBrief, buildMyBrief, departmentStatus, type DepartmentFacts } from "./readiness-brief";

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

describe("trust and trends", () => {
  it("never says on track when the core areas are unknown", () => {
    const b = buildInstitutionBrief({ scopeLabel: "X", departments: [dept({ nurses: 0 })], openCriticalGaps: 0, readinessChecks30d: 0, notReadyChecks30d: 0, roleDeclines: [] });
    expect(b.overall).toBe("unknown");
    expect(b.headline).toContain("not enough information");
  });
  it("flags names and staff we could not use, as numbers that may be too low", () => {
    const b = buildInstitutionBrief({ scopeLabel: "X", departments: [dept()], openCriticalGaps: 0, readinessChecks30d: 0, notReadyChecks30d: 0, roleDeclines: [], unmatchedRotaNames: 4, staffWithoutDepartment: 2 });
    expect(b.actions.map(a => a.id)).toEqual(expect.arrayContaining(["unmatched", "no-department"]));
    expect(b.areas.find(a => a.key === "data")!.detail).toContain("lower than the truth");
  });
  it("describes change in words and is honest when there is none or no baseline", () => {
    const m = { nurses: 100, licensed: 7, bls: 22, acls: 3, departmentsWithRota: 1, departments: 16, cpdSessions90d: 14, cpdNursesAttended: 88, openCriticalGaps: 0 };
    expect(describeChanges(null, m)[0]).toContain("First snapshot");
    expect(describeChanges({ date: "2026-11-23", metrics: m }, m)[0]).toContain("No change");
    const out = describeChanges({ date: "2026-11-23", metrics: m }, { ...m, licensed: 19, openCriticalGaps: 2 });
    expect(out[0]).toContain("+12");
    expect(out.join(" ")).toContain("worth a look");
  });
});

describe("role focus", () => {
  const base = { scopeLabel: "X", departments: [dept({ nurses: 10, nursesLicenceVerified: 10, rotaDaysCovered: 0 })], openCriticalGaps: 2, readinessChecks30d: 3, notReadyChecks30d: 1, roleDeclines: [], cpd: { sessions90d: 0, nursesAttended: 0 } };
  it("gives a CPD coordinator the learning view, without rotas or crash carts", () => {
    const b = buildInstitutionBrief({ ...base, focus: "learning" });
    expect(b.areas.map(a => a.key)).not.toEqual(expect.arrayContaining(["rotas"]));
    expect(b.areas.map(a => a.key)).not.toEqual(expect.arrayContaining(["cart"]));
    expect(b.actions.map(a => a.id)).toContain("cpd");
    expect(b.actions.map(a => a.id)).not.toContain("cart-gaps");
  });
  it("gives an ERCo the emergency view, without CPD", () => {
    const b = buildInstitutionBrief({ ...base, focus: "emergency" });
    expect(b.areas.map(a => a.key)).toEqual(expect.arrayContaining(["rotas", "cart"]));
    expect(b.actions.map(a => a.id)).not.toContain("cpd");
  });
  it("keeps everything for heads and administrators", () => {
    const b = buildInstitutionBrief(base);
    expect(b.areas.map(a => a.key)).toEqual(expect.arrayContaining(["rotas", "cart", "cpd"]));
  });
});
