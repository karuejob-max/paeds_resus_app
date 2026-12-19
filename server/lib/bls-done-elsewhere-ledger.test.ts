import { describe, expect, it } from "vitest";
import { enrollments, payments, users } from "../../drizzle/schema";
import { getUnifiedPaymentLedger } from "./unified-payment-ledger";
import { getAdminPaymentLedger } from "./unified-payment-admin-ledger";

/** Every chained call returns the same query; awaiting it gives the rows for the table passed to from(). */
function fakeDb(rowsByTable: Map<unknown, any[]>) {
  const query = (rows: any[]) => {
    const q: any = { then: (resolve: any, reject: any) => Promise.resolve(rows).then(resolve, reject) };
    for (const method of ["where", "orderBy", "limit", "offset", "leftJoin", "innerJoin"]) q[method] = () => q;
    return q;
  };
  return { select: () => ({ from: (table: unknown) => query(rowsByTable.get(table) ?? []) }) };
}

const partPaidBls = (over: Record<string, unknown> = {}) => ({
  enrollment: { id: 10, userId: 5, programType: "bls", paymentStatus: "partial", amountPaid: 0, ...over },
  courseTitle: "BLS Provider",
});
const payment = { id: 1, enrollmentId: 10, userId: 5, status: "completed", amount: 1000, createdAt: new Date("2026-12-01T08:00:00Z"), paymentMethod: "mpesa", bundleCode: null, nerpOfferEnrollmentId: null, ilsCredentialRequestId: null };

describe("learner payment ledger", () => {
  it("shows an open part-paid BLS enrolment as still owing", async () => {
    const db = fakeDb(new Map<unknown, any[]>([[enrollments, [partPaidBls()]], [payments, [payment]]]));
    const ledger = await getUnifiedPaymentLedger(db, 5);
    expect(ledger.programs).toHaveLength(1);
    expect(ledger.programs[0].balanceKes).toBeGreaterThan(0);
    expect(ledger.totalOutstandingKes).toBeGreaterThan(0);
  });

  it("owes nothing once the enrolment is closed as BLS done elsewhere, and keeps what was paid", async () => {
    const closed = partPaidBls({ enrollmentStatus: "cancelled", closedReason: "bls_done_elsewhere" });
    const db = fakeDb(new Map<unknown, any[]>([[enrollments, [closed]], [payments, [payment]]]));
    const ledger = await getUnifiedPaymentLedger(db, 5);
    expect(ledger.programs).toHaveLength(1);
    expect(ledger.programs[0]).toMatchObject({ balanceKes: 0, totalPaidKes: 1000, totalDueKes: 1000, status: "closed_bls_done_elsewhere" });
    expect(ledger.totalOutstandingKes).toBe(0);
    expect(ledger.totalPaidKes).toBe(1000);
  });
});

describe("admin payment ledger (feeds the daily admin email and dashboards)", () => {
  const user = { id: 5, name: "Amina", email: "amina@example.com" };

  it("counts an open part-paid BLS enrolment as outstanding", async () => {
    const db = fakeDb(new Map<unknown, any[]>([[users, [user]], [enrollments, [partPaidBls()]], [payments, [payment]]]));
    const { rows } = await getAdminPaymentLedger(db, { limit: 50, offset: 0 });
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].balanceKes)).toBeGreaterThan(0);
  });

  it("drops a closed one from outstanding but keeps the money collected", async () => {
    const closed = partPaidBls({ enrollmentStatus: "cancelled", closedReason: "bls_done_elsewhere" });
    const db = fakeDb(new Map<unknown, any[]>([[users, [user]], [enrollments, [closed]], [payments, [payment]]]));
    const { rows } = await getAdminPaymentLedger(db, { limit: 50, offset: 0 });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ balanceKes: 0, totalPaidKes: 1000, status: "closed_bls_done_elsewhere" });
  });
});
