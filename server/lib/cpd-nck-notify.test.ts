import { describe, expect, it, vi } from "vitest";
import { notifyNckCodeAvailable, todayEat } from "./cpd-nck-notify";

/** Minimal drizzle-shaped fake: each select() returns the next queued result. */
function fakeDb(results: unknown[][]) {
  const inserts: unknown[] = [];
  const chain = (rows: unknown[]) => {
    const node: any = {
      from: () => node,
      where: () => node,
      limit: () => Promise.resolve(rows),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(rows).then(resolve),
    };
    return node;
  };
  return {
    inserts,
    select: vi.fn(() => chain(results.shift() ?? [])),
    insert: vi.fn(() => ({ values: (rows: unknown) => { inserts.push(rows); return Promise.resolve(); } })),
    update: vi.fn(() => ({ set: () => ({ where: () => Promise.resolve() }) })),
  };
}

const event = {
  id: 7,
  name: "Delayed TB Diagnosis",
  institutionalAccountId: 3,
  cpdCode: "syEj",
  nckClaimByDate: "2026-11-19",
  lifecycleStatus: "attendance_review",
};

describe("NCK code notifications", () => {
  it("uses the Kenyan calendar day", () => {
    expect(todayEat(new Date("2026-11-18T22:30:00Z"))).toBe("2026-11-19");
    expect(todayEat(new Date("2026-11-18T20:30:00Z"))).toBe("2026-11-18");
  });

  it("notifies verified attendees once, with NCK's deadline", async () => {
    const db = fakeDb([[event], [{ id: 1, userId: 10 }, { id: 2, userId: 11 }], [{ dedupeKey: "nck_code:7:2" }]]);
    const result = await notifyNckCodeAvailable(db, { eventId: 7, now: new Date("2026-11-18T05:00:00Z") });
    expect(result.notified).toBe(1);
    const rows = db.inserts[0] as any[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: 10, type: "cpd_nck_code", dedupeKey: "nck_code:7:1", actionUrl: "/my-cpd" });
    expect(rows[0].body).toContain("19th November 2026");
  });

  it("sends nothing after the claim-by date has passed", async () => {
    const db = fakeDb([[event]]);
    const result = await notifyNckCodeAvailable(db, { eventId: 7, now: new Date("2026-11-20T05:00:00Z") });
    expect(result).toEqual({ notified: 0, skippedReason: "claim_window_closed" });
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("sends nothing until a code and claim-by date are recorded", async () => {
    const db = fakeDb([[{ ...event, cpdCode: null }]]);
    expect((await notifyNckCodeAvailable(db, { eventId: 7 })).skippedReason).toBe("no_code");
  });
});
