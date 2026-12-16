import { describe, expect, it } from "vitest";
import { getTableName } from "drizzle-orm";
import { repairLegacyUtlRosterTeams } from "../services/iers-utl-sync.service";

/** Minimal chainable fake: each select resolves to the next queued result for its table (empty once used up). */
function fakeDb(queues: Record<string, unknown[][]>) {
  const reads: string[] = [];
  const db = {
    select: () => {
      let table = "";
      const builder: any = {
        from: (t: any) => { table = getTableName(t); reads.push(table); return builder; },
        where: () => builder, orderBy: () => builder, limit: () => builder, innerJoin: () => builder, leftJoin: () => builder,
        then: (resolve: (rows: unknown[]) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(queues[table]?.shift() ?? []).then(resolve, reject),
      };
      return builder;
    },
    insert: () => { throw new Error("no writes expected"); },
    update: () => { throw new Error("no writes expected"); },
  };
  return { db: db as any, reads };
}

const shift = { institutionId: 1, poleId: 2, shiftDate: new Date("2026-12-16T00:00:00Z"), shiftType: "morning", shiftStartTime: "07:30:00", shiftEndTime: "17:30:00", shiftEndDayOffset: 0 };
const roster = (id: number, extra: Partial<typeof shift> = {}) => ({ id, ...shift, ...extra, departmentId: 5, utlUserId: 100 + id, status: "active", assignmentStatus: "pending_acceptance" });

describe("repairLegacyUtlRosterTeams", () => {
  it("does nothing when there are no current rosters", async () => {
    const { db } = fakeDb({});
    expect(await repairLegacyUtlRosterTeams(db, { now: new Date("2026-12-16T08:00:00Z") })).toEqual({ checked: 0, repaired: 0 });
  });

  it("tries each shift once, and skips shifts whose team already has an ERTL", async () => {
    const healthyTeam = { id: 50, ...shift, status: "published" };
    const rosters = [roster(1), roster(2), roster(3, { shiftType: "night", shiftStartTime: "21:30:00", shiftEndTime: "07:30:00", shiftEndDayOffset: 1 }), roster(4, { shiftType: "night", shiftStartTime: "21:30:00", shiftEndTime: "07:30:00", shiftEndDayOffset: 1 })];
    const { db, reads } = fakeDb({
      shift_utl_rosters: [rosters],
      iers_shift_teams: [[healthyTeam]],
      iers_shift_role_assignments: [[{ teamId: 50 }]],
    });
    const result = await repairLegacyUtlRosterTeams(db, { now: new Date("2026-12-16T08:00:00Z") });
    // Morning shift is healthy; the two night rosters are one shift, so one repair attempt (which finds no roster group here).
    expect(result).toEqual({ checked: 1, repaired: 0 });
    expect(reads.filter((t) => t === "shift_utl_rosters")).toHaveLength(2);
  });
});
