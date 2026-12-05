import { describe, expect, it } from "vitest";
import { suggestUtlPlan, type UtlCandidate } from "./duty-rota-utl";

const person = (userId: number, name: string, extra: Partial<UtlCandidate> = {}): UtlCandidate => ({ userId, name, bls: true, acls: false, startTime: "07:00", endTime: "14:00", endDayOffset: 0, ...extra });

describe("suggestUtlPlan", () => {
  it("rotates fairly across a week instead of repeating one person", () => {
    const team = [person(1, "Ann"), person(2, "Ben"), person(3, "Cy")];
    const days = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"].map(date => ({ date, scheduled: team }));
    const picks = suggestUtlPlan(days).map(s => s.pick!.userId);
    const counts = picks.reduce<Record<number, number>>((m, id) => ({ ...m, [id]: (m[id] ?? 0) + 1 }), {});
    expect(Object.values(counts)).toEqual([2, 2, 2]);
  });
  it("avoids the same person two days running when someone else is equally loaded", () => {
    const team = [person(1, "Ann"), person(2, "Ben")];
    const picks = suggestUtlPlan([{ date: "2026-12-01", scheduled: team }, { date: "2026-12-02", scheduled: team }]).map(s => s.pick!.userId);
    expect(picks[0]).not.toBe(picks[1]);
  });
  it("accounts for recent UTL duties", () => {
    const team = [person(1, "Ann"), person(2, "Ben")];
    const [s] = suggestUtlPlan([{ date: "2026-12-01", scheduled: team }], new Map([[1, 5]]));
    expect(s.pick?.userId).toBe(2);
  });
  it("gives every scheduled nurse a turn whatever life support proof they hold", () => {
    const team = [person(1, "Ann", { bls: false }), person(2, "Ben", { bls: false }), person(3, "Cy", { bls: false })];
    const days = ["2026-12-01", "2026-12-02", "2026-12-03"].map(date => ({ date, scheduled: team }));
    const plan = suggestUtlPlan(days);
    expect(plan.map(s => s.pick!.userId).sort()).toEqual([1, 2, 3]);
    expect(plan.every(s => s.ineligible.length === 0)).toBe(true);
  });
  it("never uses the in-charge nurse while another eligible nurse is on the shift", () => {
    const team = [person(1, "Zed", { inCharge: true }), person(2, "Bea"), person(3, "Amy")];
    const days = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"].map(date => ({ date, scheduled: team }));
    expect(suggestUtlPlan(days).map(s => s.pick!.userId)).toEqual([3, 2, 3, 2]);
  });
  it("uses the in-charge only when nobody else eligible is on the shift, and says so", () => {
    const [s] = suggestUtlPlan([{ date: "2026-12-01", scheduled: [person(1, "Zed", { inCharge: true }), person(2, "Bea", { licenceVerified: false })] }]);
    expect(s.pick?.userId).toBe(1);
    expect(s.why).toMatch(/In-charge covering/);
  });
  it("keeps the in-charge as an alternative but ranked after everyone else", () => {
    const [s] = suggestUtlPlan([{ date: "2026-12-01", scheduled: [person(1, "Zed", { inCharge: true }), person(2, "Bea"), person(3, "Amy")] }]);
    expect(s.pick?.userId).toBe(3);
    expect(s.alternatives.map(a => a.userId)).toEqual([2, 1]);
  });
  it("reports empty days and keeps existing assignments", () => {
    const out = suggestUtlPlan([
      { date: "2026-12-01", scheduled: [] },
      { date: "2026-12-02", scheduled: [person(1, "Ann")], alreadyAssignedUserId: 9 },
    ]);
    expect(out.map(s => s.reason)).toEqual(["nobody_scheduled", "already_assigned"]);
  });
  it("returns alternatives best first without duplicates", () => {
    const [s] = suggestUtlPlan([{ date: "2026-12-01", scheduled: [person(1, "Ann"), person(1, "Ann"), person(2, "Ben")] }]);
    expect(s.alternatives.map(a => a.userId)).toEqual([2]);
  });
});
