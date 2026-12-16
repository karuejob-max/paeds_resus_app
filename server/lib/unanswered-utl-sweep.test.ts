import { describe, expect, it } from "vitest";
import { getTableName } from "drizzle-orm";
import { runUnansweredUtlSweep } from "./department-alerts";

/** Chainable fake: each select resolves to the next queued result for its table (empty once used up). */
function fakeDb(queues: Record<string, unknown[][]>) {
  const inserts: Array<Record<string, unknown>> = [];
  const db = {
    select: () => {
      let table = "";
      const b: any = {
        from: (t: any) => { table = getTableName(t); return b; },
        where: () => b, limit: () => b, orderBy: () => b, innerJoin: () => b, leftJoin: () => b,
        then: (resolve: (rows: unknown[]) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(queues[table]?.shift() ?? []).then(resolve, reject),
      };
      return b;
    },
    insert: () => ({ values: async (v: Record<string, unknown>) => { inserts.push(v); } }),
  };
  return { db: db as any, inserts };
}

const roster = { id: 9, institutionId: 1, departmentId: 5, shiftDate: new Date("2026-12-17T00:00:00Z"), shiftType: "night", departmentName: "Casualty" };
const erco = { coordinatorUserId: 21, backupUserId: null, deputyUserId: null, deputyStatus: null };
const head = { userId: 31, status: "active", deputyUserId: null, deputyStatus: null };
const now = new Date("2026-12-16T14:05:00Z");

describe("runUnansweredUtlSweep", () => {
  it("alerts the department ERCo and Head once each for an unanswered duty", async () => {
    const { db, inserts } = fakeDb({
      shift_utl_rosters: [[roster]],
      institution_department_response_coordinators: [[erco]],
      institutionDepartmentHeads: [[head]],
    });
    const result = await runUnansweredUtlSweep(db, now);
    expect(result.alerts).toBe(2);
    expect(inserts.map((row) => row.userId).sort()).toEqual([21, 31]);
    expect(inserts.every((row) => row.title === "UTL has not answered for tomorrow" && row.relatedId === 9)).toBe(true);
  });

  it("does not repeat an alert a person already has for that duty", async () => {
    const { db, inserts } = fakeDb({
      shift_utl_rosters: [[roster]],
      institution_department_response_coordinators: [[erco]],
      institutionDepartmentHeads: [[head]],
      inAppNotifications: [[{ id: 1 }], []],
    });
    const result = await runUnansweredUtlSweep(db, now);
    expect(result.alerts).toBe(1);
    expect(inserts).toHaveLength(1);
  });

  it("does nothing when every duty tomorrow has been answered", async () => {
    const { db, inserts } = fakeDb({});
    expect(await runUnansweredUtlSweep(db, now)).toEqual({ alerts: 0 });
    expect(inserts).toHaveLength(0);
  });
});
