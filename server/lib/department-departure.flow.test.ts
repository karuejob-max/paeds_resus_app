import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordDepartureInput, recordStaffDeparture, wasRecentlyMovedInByLeader } from "./department-departure";
import {
  inAppNotifications,
  institutionDepartmentHeadEvents,
  institutionDepartmentHeads,
  institutionMembershipEvents,
  institutionMemberships,
  institutionalActionLogs,
  institutionalStaffMembers,
} from "../../drizzle/schema";

/** Queue-driven fake database: each select() takes the next prepared answer; every query chain is awaitable. */
function fakeDb(answers: Array<Array<Record<string, unknown>>>) {
  const queue = [...answers];
  const chain = (rows: unknown[]) => {
    const c: any = { from: () => c, where: () => c, limit: () => c, orderBy: () => c, leftJoin: () => c, then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(rows).then(res, rej) };
    return c;
  };
  const updates: Array<{ table: unknown; set: Record<string, unknown> }> = [];
  const inserts: Array<{ table: unknown; values: any }> = [];
  const db: any = {
    select: vi.fn(() => chain(queue.shift() ?? [])),
    update: vi.fn((table: unknown) => ({ set: (set: Record<string, unknown>) => { updates.push({ table, set }); return { where: () => Promise.resolve(undefined) }; } })),
    insert: vi.fn((table: unknown) => ({ values: (values: unknown) => { inserts.push({ table, values }); return Promise.resolve([{ insertId: 1 }]); } })),
    transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db)),
  };
  return { db, updates, inserts, remaining: () => queue.length };
}

const headScope = { kind: "department" as const, head: true, departmentIds: [5], iersChair: false, cpdChair: false, erco: false, cpdDepartment: false };
const caller = { id: 100, name: "Sister Head" };
const staff = { id: 42, userId: 200, staffName: "Resigned Nurse", staffEmail: "n@example.test", department: "Paeds", facilityDepartmentId: 5, removedAt: null };
const account = { ownerUserId: 1, companyName: "Test Hospital" };

// select order in recordStaffDeparture: staff, account, admins, head-seat check, recent-move history (non-admin callers), memberships;
// then in the transaction, 6 seat lookups (head, deputy-head, cpd, cpd-deputy, erco-deputy, ertl).

describe("recordStaffDeparture", () => {
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));

  it("ends access and appointments, retires the roster row, logs it and tells admins and the person", async () => {
    const f = fakeDb([[staff], [account], [{ userId: 2 }], [], [], [{ id: 7, userId: 200, staffMemberId: 42, membershipStatus: "active" }], [], [{ id: 9, departmentId: 5 }], [], [], [], []]);
    const result = await recordStaffDeparture(f.db, headScope as any, caller, { institutionId: 1, staffMemberId: 42, reason: "Resigned, last day 30 November", confirmedLeftHospital: true });
    expect(result).toMatchObject({ success: true, alreadyRemoved: false });
    expect(result.endedAppointments).toEqual(["Deputy Departmental Head appointment (1)"]);
    expect(f.db.transaction).toHaveBeenCalledTimes(1);
    const retired = f.updates.find(u => u.table === institutionalStaffMembers);
    expect(retired?.set).toMatchObject({ removedByUserId: 100, facilityLinkStatus: "rejected" });
    expect(retired?.set.removedAt).toBeInstanceOf(Date);
    expect(f.updates.some(u => u.table === institutionMemberships && u.set.membershipStatus === "ended")).toBe(true);
    // the deputy seat is ended and recorded in the head history with the actor
    expect(f.updates.some(u => u.table === institutionDepartmentHeads && u.set.deputyAssignmentStatus === "ended")).toBe(true);
    expect(f.inserts.find(i => i.table === institutionDepartmentHeadEvents)?.values).toMatchObject({ eventType: "ended", actorUserId: 100, previousUserId: 200 });
    expect(f.inserts.find(i => i.table === institutionMembershipEvents)?.values).toMatchObject({ eventType: "removed", actorUserId: 100, currentMembershipStatus: "ended" });
    expect(f.inserts.find(i => i.table === institutionalActionLogs)?.values).toMatchObject({ systemChange: "STAFF_DEPARTURE_RECORDED", createdByUserId: 100 });
    const notified = f.inserts.filter(i => i.table === inAppNotifications);
    expect(notified.length).toBe(2); // administrators, then the person who left
  });

  it("also works for a person with no membership row and no account", async () => {
    const f = fakeDb([[{ ...staff, userId: null }], [account], [], [], []]);
    const result = await recordStaffDeparture(f.db, headScope as any, caller, { institutionId: 1, staffMemberId: 42, reason: "Left the hospital in October", confirmedLeftHospital: true });
    expect(result).toMatchObject({ success: true, alreadyRemoved: false, endedAppointments: [] });
    expect(f.updates.some(u => u.table === institutionalStaffMembers && u.set.removedAt instanceof Date)).toBe(true);
    expect(f.inserts.some(i => i.table === institutionMembershipEvents)).toBe(false);
  });

  it("refuses a Head for a person in another department and changes nothing", async () => {
    const f = fakeDb([[{ ...staff, facilityDepartmentId: 6 }], [account], [], []]);
    await expect(recordStaffDeparture(f.db, headScope as any, caller, { institutionId: 1, staffMemberId: 42, reason: "Resigned in November", confirmedLeftHospital: true })).rejects.toThrow(/Head or Deputy of this person's department/);
    expect(f.db.transaction).not.toHaveBeenCalled();
    expect(f.updates).toHaveLength(0);
  });

  it("stops a Deputy removing the Departmental Head", async () => {
    const f = fakeDb([[staff], [account], [], [{ id: 3 }]]);
    await expect(recordStaffDeparture(f.db, headScope as any, caller, { institutionId: 1, staffMemberId: 42, reason: "Resigned in November", confirmedLeftHospital: true })).rejects.toThrow(/Only an administrator can record that a Head/);
    expect(f.db.transaction).not.toHaveBeenCalled();
  });

  it("is a no-op when the person was already retired", async () => {
    const f = fakeDb([[{ ...staff, removedAt: new Date() }], [account], [], []]);
    const result = await recordStaffDeparture(f.db, headScope as any, caller, { institutionId: 1, staffMemberId: 42, reason: "Resigned in November", confirmedLeftHospital: true });
    expect(result).toMatchObject({ success: true, alreadyRemoved: true });
    expect(f.db.transaction).not.toHaveBeenCalled();
  });

  it("rejects a person who is not in this institution", async () => {
    const f = fakeDb([[]]);
    await expect(recordStaffDeparture(f.db, headScope as any, caller, { institutionId: 1, staffMemberId: 999, reason: "Resigned in November", confirmedLeftHospital: true })).rejects.toThrow(/not found/);
  });
});

describe("move-in then Left loophole", () => {
  const moveLog = (over: Record<string, unknown> = {}) => ({
    gapIdentified: "Resigned Nurse department membership was reallocated by a department leader.",
    notes: JSON.stringify({ staffMemberId: 42, toFacilityDepartmentId: 5, fromFacilityDepartmentId: 6 }),
    createdAt: new Date(),
    ...over,
  });

  it("refuses a Head recording Left for someone a leader moved into the ward recently, changing nothing", async () => {
    const f = fakeDb([[staff], [account], [], [], [moveLog()]]);
    await expect(recordStaffDeparture(f.db, headScope as any, caller, { institutionId: 1, staffMemberId: 42, reason: "Resigned in November", confirmedLeftHospital: true })).rejects.toThrow(/moved into this department in the last 30 days.*administrator/);
    expect(f.db.transaction).not.toHaveBeenCalled();
    expect(f.updates).toHaveLength(0);
  });

  it("lets an administrator do it regardless, without even looking at the history", async () => {
    const f = fakeDb([[staff], [account], [], [], [], [], [], [], [], []]);
    const result = await recordStaffDeparture(f.db, { ...headScope, kind: "admin", head: false, departmentIds: null } as any, caller, { institutionId: 1, staffMemberId: 42, reason: "Resigned in November", confirmedLeftHospital: true });
    expect(result).toMatchObject({ success: true, alreadyRemoved: false });
  });

  it("matches only a leader's move into this department for this person within 30 days", () => {
    const now = new Date();
    const old = new Date(now.getTime() - 31 * 86400000);
    expect(wasRecentlyMovedInByLeader([moveLog()], 42, 5, now)).toBe(true);
    expect(wasRecentlyMovedInByLeader([moveLog({ createdAt: old })], 42, 5, now)).toBe(false);
    expect(wasRecentlyMovedInByLeader([moveLog({ gapIdentified: "X department membership was reallocated by an administrator." })], 42, 5, now)).toBe(false);
    expect(wasRecentlyMovedInByLeader([moveLog()], 43, 5, now)).toBe(false);
    expect(wasRecentlyMovedInByLeader([moveLog()], 42, 6, now)).toBe(false);
    expect(wasRecentlyMovedInByLeader([moveLog({ notes: "not json" })], 42, 5, now)).toBe(false);
  });
});

describe("recordDepartureInput", () => {
  const ok = { institutionId: 1, staffMemberId: 42, reason: "Resigned, last day 30 November", confirmedLeftHospital: true };
  it("accepts a confirmed departure", () => {
    expect(recordDepartureInput.safeParse(ok).success).toBe(true);
  });
  it("refuses a missing or false confirmation, with a message that points to Moved", () => {
    for (const bad of [{ ...ok, confirmedLeftHospital: false }, { ...ok, confirmedLeftHospital: undefined }, { institutionId: 1, staffMemberId: 42, reason: ok.reason }]) {
      const result = recordDepartureInput.safeParse(bad);
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues[0].message).toMatch(/resigned or left the hospital.*Moved/);
    }
  });
  it("still needs a real reason", () => {
    expect(recordDepartureInput.safeParse({ ...ok, reason: "left" }).success).toBe(false);
  });
});
