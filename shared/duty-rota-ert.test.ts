import { describe, expect, it } from "vitest";
import { suggestMemberRoles, planRoles, weekStartOf, ERT_ROLES, type PoleInput, type RoleScheduleEntry } from "./duty-rota-ert";
import type { UtlCandidate } from "./duty-rota-utl";

const nurse = (userId: number, name: string, acls = true, bls = true): UtlCandidate => ({ userId, name, bls, acls, startTime: "07:30", endTime: "16:30", endDayOffset: 0 });
const dates = (from: string, n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(`${from}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + i); return d.toISOString().slice(0, 10); });
const MON = "2026-11-02"; // a Monday
const everyDay = (deptId: number, people: UtlCandidate[], from = MON, n = 28): RoleScheduleEntry[] =>
  dates(from, n).flatMap(date => people.map(candidate => ({ date, departmentId: deptId, candidate })));
/** Weekly rotation through the listed departments, anchored on MON (same rule as the IERS pole rotation). */
const rotating = (deptIds: number[]) => (weekStart: string) => {
  const weeks = Math.round((new Date(`${weekStart}T00:00:00Z`).getTime() - new Date(`${MON}T00:00:00Z`).getTime()) / (7 * 86400000));
  return deptIds[((weeks % deptIds.length) + deptIds.length) % deptIds.length] ?? null;
};
const pole = (depts: Array<[number, string]>, lead = rotating(depts.map(d => d[0]))): PoleInput => ({ id: 1, name: "North pole", departments: depts.map(([id, name]) => ({ id, name })), leadingDepartmentOfWeek: lead });

const wardA = [nurse(1, "Ann"), nurse(2, "Beth"), nurse(3, "Carol")];
const wardB = [nurse(4, "Dina"), nurse(5, "Eve"), nurse(6, "Faith")];
const wardC = [nurse(7, "Gail"), nurse(8, "Hope"), nurse(9, "Ivy")];
const entries = [...everyDay(1, wardA), ...everyDay(2, wardB), ...everyDay(3, wardC)];
const base = { poles: [pole([[1, "Paeds"], [2, "Maternity"], [3, "Surgical"]])], entries, from: MON, to: "2026-11-29" };

describe("weekStartOf", () => {
  it("returns the Monday of the week", () => {
    expect(weekStartOf("2026-11-02")).toBe("2026-11-02");
    expect(weekStartOf("2026-11-08")).toBe("2026-11-02");
    expect(weekStartOf("2026-11-09")).toBe("2026-11-09");
  });
});

describe("ERT of a pole", () => {
  it("forms the ERT from every department's UTL and makes the leading department's UTL the ERTL", () => {
    const [plan] = planRoles(base);
    for (const day of plan.days) {
      expect(day.utls.length).toBe(3);
      const lead = day.team.find(t => t.roleKey === "team_leader")!;
      const leadingUtl = day.utls.find(u => u.departmentId === day.leadingDepartmentId)!;
      expect(lead.person.userId).toBe(leadingUtl.person.userId);
      expect(day.team.length).toBe(3);
    }
  });
  it("rotates the leading department week by week", () => {
    const [plan] = planRoles(base);
    expect(plan.weeks.map(w => w.leadingDepartmentName)).toEqual(["Paeds", "Maternity", "Surgical", "Paeds"]);
  });
  it("gives every eligible nurse a UTL turn, and ERTL turns spread across the department", () => {
    const [plan] = planRoles({ ...base, to: "2026-12-27", entries: [...everyDay(1, wardA, MON, 56), ...everyDay(2, wardB, MON, 56), ...everyDay(3, wardC, MON, 56)] });
    expect(plan.noTurnYet).toEqual([]);
    const paeds = plan.tallies.filter(t => [1, 2, 3].includes(t.userId));
    expect(paeds.every(t => t.ertlDays > 0)).toBe(true);
    const ertl = paeds.map(t => t.ertlDays);
    expect(Math.max(...ertl) - Math.min(...ertl)).toBeLessThanOrEqual(4);
    const utl = paeds.map(t => t.utlDays);
    expect(Math.max(...utl) - Math.min(...utl)).toBeLessThanOrEqual(4);
  });
  it("gives nurses without BLS/ACLS the same turns; licence first, so a nurse with no licence on file waits", () => {
    const untrained = { ...nurse(10, "Jane", false, false) };
    const [plan] = planRoles({ ...base, entries: [...entries, ...everyDay(1, [untrained])] });
    expect(plan.notEligible).toEqual([]);
    expect(plan.tallies.find(t => t.userId === 10)!.utlDays).toBeGreaterThan(0);
    const unlicensed = { ...nurse(11, "Joy"), licenceVerified: false };
    const [p2] = planRoles({ ...base, entries: [...entries, ...everyDay(1, [unlicensed])] });
    expect(p2.notEligible.map(n => n.userId)).toContain(11);
    expect(p2.tallies.find(t => t.userId === 11)!.utlDays).toBe(0);
    const expiredLicence = { ...nurse(12, "Eve"), licenceVerified: true, licenceExpired: true };
    const [p3] = planRoles({ ...base, entries: [...entries, ...everyDay(1, [expiredLicence])] });
    expect(p3.notEligible.map(n => n.userId)).not.toContain(12);
    expect(p3.tallies.find(t => t.userId === 12)!.utlDays).toBeGreaterThan(0);
  });
  it("counts roles already performed before assigning new ones", () => {
    const wards = [1, 2, 3, 4, 5, 6, 7];
    const nurses = wards.map(w => ({ w, c: nurse(w * 10, `Nurse ${w}`) }));
    const rows = nurses.flatMap(({ w, c }) => dates(MON, 1).map(date => ({ date, departmentId: w, candidate: c })));
    const performed = nurses.map(({ c }) => ({ userId: c.userId, roleKey: "airway_lead", count: 3 }));
    const [plan] = planRoles({ poles: [pole(wards.map(w => [w, `Ward ${w}`] as [number, string]))], entries: rows, performedRoles: performed, from: MON, to: MON });
    const day = plan.days[0];
    expect(day.team.filter(t => t.roleKey === "airway_lead").length).toBe(1);
    const airway = day.team.find(t => t.roleKey === "airway_lead");
    expect(airway).toBeTruthy();
  });
  it("shows a department with nobody eligible as a gap and has a stand-in lead when it is the leading one", () => {
    const [plan] = planRoles({ poles: [pole([[1, "Paeds"], [2, "Maternity"]], () => 2)], entries: everyDay(1, wardA, MON, 7), from: MON, to: "2026-11-08" });
    const day = plan.days[0];
    expect(day.utlGaps.map(g => g.departmentId)).toEqual([2]);
    expect(day.leaderNote).toMatch(/stands in/);
    expect(day.team.find(t => t.roleKey === "team_leader")).toBeTruthy();
  });
  it("keeps an already assigned UTL", () => {
    const [plan] = planRoles({ ...base, assignedUtl: [{ date: MON, departmentId: 1, userId: 1 }] });
    const u = plan.days[0].utls.find(x => x.departmentId === 1)!;
    expect(u.person.userId).toBe(1);
    expect(u.assigned).toBe(true);
  });
  it("rotates ERT roles so nobody is stuck in one role", () => {
    const wards = [1, 2, 3, 4, 5, 6, 7];
    const all = wards.flatMap(w => [0, 1, 2].map(i => ({ w, c: nurse(w * 10 + i, `Nurse ${w}${i}`) })));
    const many = all.flatMap(({ w, c }) => dates(MON, 84).map(date => ({ date, departmentId: w, candidate: c })));
    const [plan] = planRoles({ poles: [pole(wards.map(w => [w, `Ward ${w}`] as [number, string]))], entries: many, from: MON, to: "2027-01-24" });
    const named = ERT_ROLES.filter(r => r.key !== "team_leader").map(r => r.key);
    const rotated = plan.tallies.filter(t => named.filter(k => (t.roleCounts[k] ?? 0) > 0).length >= 3);
    expect(rotated.length).toBeGreaterThan(10);
    for (const t of plan.tallies) {
      const counts = named.map(k => t.roleCounts[k] ?? 0);
      const total = counts.reduce((x, y) => x + y, 0);
      if (total >= 12) expect(Math.max(...counts)).toBeLessThanOrEqual(Math.ceil(total / 2));
    }
  });
  it("uses the named Phase 2 roles", () => {
    expect(ERT_ROLES.map(r => r.key)).toEqual(["team_leader", "airway_lead", "breathing_lead", "circulation_lead", "medications_lead", "documentation_lead", "resus_recorder", "safety_observer", "runner"]);
  });
});

describe("suggestMemberRoles", () => {
  it("gives a role to the member who has performed it least, then assigned least", () => {
    const members = [{ userId: 1, name: "Ann" }, { userId: 2, name: "Ben" }];
    const performed = new Map([["1|airway_lead", 2]]);
    const assigned = new Map([["2|airway_lead", 1], ["2|runner", 5]]);
    const out = suggestMemberRoles(members, ["airway_lead", "runner"], performed, assigned);
    expect(out).toEqual([{ userId: 2, roleKey: "airway_lead" }, { userId: 1, roleKey: "runner" }]);
  });
  it("leaves extra members without a role", () => {
    expect(suggestMemberRoles([{ userId: 1, name: "A" }, { userId: 2, name: "B" }], ["runner"], new Map(), new Map())).toHaveLength(1);
  });
});
