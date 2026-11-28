import { describe, expect, it, vi } from "vitest";
import { grantIlspTrialForOrder, sweepIlspTrials } from "./ilsp-trial";

function makeDb(selects: unknown[][]) {
  const queue = [...selects];
  const inserts: unknown[] = [];
  const updates: unknown[] = [];
  const next = () => queue.shift() ?? [];
  const whereResult = () => {
    const rows = next();
    return Object.assign(Promise.resolve(rows), { limit: () => Promise.resolve(rows) });
  };
  const db = {
    select: () => ({ from: () => ({ where: whereResult }) }),
    insert: () => ({
      values: (v: unknown) => {
        inserts.push(v);
        return Object.assign(Promise.resolve(), { onDuplicateKeyUpdate: () => Promise.resolve() });
      },
    }),
    update: () => ({
      set: (v: unknown) => {
        updates.push(v);
        return { where: () => Promise.resolve() };
      },
    }),
  };
  return { db, inserts, updates };
}

const order = { id: 9, institutionalAccountId: 5, paymentConfirmedAt: new Date("2026-11-28T10:00:00Z") };
const now = new Date("2026-11-28T10:05:00Z");

describe("grantIlspTrialForOrder", () => {
  it("creates a 6-month trial for IERS and ICPD when nothing exists", async () => {
    // per product: product, existing(none), sub row, capabilities
    const per = [[{ id: 1 }], [], [{ id: 11 }], [{ capabilityKey: "a" }, { capabilityKey: "b" }]];
    const { db, inserts } = makeDb([...per, ...per]);
    const r = await grantIlspTrialForOrder(db, order, now);
    expect(r.granted).toEqual(["iers", "cpd_portal"]);
    const subs = inserts.filter((v: any) => v.subscriptionStatus === "trial") as any[];
    expect(subs).toHaveLength(2);
    expect(subs[0].expiresAt.toISOString()).toBe("2027-05-28T10:00:00.000Z");
    expect(subs[0].externalReference).toBe("ilsp-trial:9");
  });

  it("never overwrites a real subscription", async () => {
    const per = [[{ id: 1 }], [{ id: 3, status: "active", ref: "MPESA1" }]];
    const { db, inserts, updates } = makeDb([...per, ...per]);
    const r = await grantIlspTrialForOrder(db, order, now);
    expect(r.granted).toEqual([]);
    expect(r.skipped).toEqual(["iers", "cpd_portal"]);
    expect(inserts).toHaveLength(0);
    expect(updates).toHaveLength(0);
  });

  it("is idempotent for the same order", async () => {
    const per = [[{ id: 1 }], [{ id: 3, status: "trial", ref: "ilsp-trial:9" }]];
    const { db, inserts } = makeDb([...per, ...per]);
    const r = await grantIlspTrialForOrder(db, order, now);
    expect(r.skipped).toHaveLength(2);
    expect(inserts).toHaveLength(0);
  });

  it("does not throw when a product is missing and opens a repair case", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { db, inserts } = makeDb([[], []]);
    const r = await grantIlspTrialForOrder(db, order, now);
    expect(r.failed).toEqual(["iers", "cpd_portal"]);
    expect((inserts[0] as any).summary).toMatch(/trial could not be granted/);
    spy.mockRestore();
  });
});

describe("sweepIlspTrials", () => {
  const row = (status: string, end: string, grace: string) => ({
    id: 1, institutionalAccountId: 5, productId: 1, status,
    expiresAt: new Date(end), graceEndsAt: new Date(grace), ref: "ilsp-trial:9",
  });

  it("moves an ended trial to grace, then grace to expired, and leaves live trials alone", async () => {
    const { db, updates } = makeDb([[row("trial", "2027-05-28T10:00:00Z", "2027-06-11T10:00:00Z")]]);
    expect(await sweepIlspTrials(db, new Date("2027-05-29T00:00:00Z"))).toEqual({ toGrace: 1, toExpired: 0 });
    expect((updates[0] as any).subscriptionStatus).toBe("grace");

    const b = makeDb([[row("grace", "2027-05-28T10:00:00Z", "2027-06-11T10:00:00Z")]]);
    expect(await sweepIlspTrials(b.db, new Date("2027-06-12T00:00:00Z"))).toEqual({ toGrace: 0, toExpired: 1 });

    const c = makeDb([[row("trial", "2027-05-28T10:00:00Z", "2027-06-11T10:00:00Z")]]);
    expect(await sweepIlspTrials(c.db, new Date("2027-01-01T00:00:00Z"))).toEqual({ toGrace: 0, toExpired: 0 });
    expect(c.updates).toHaveLength(0);
  });
});
