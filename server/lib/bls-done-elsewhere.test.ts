import { describe, expect, it } from "vitest";
import { enrollments, ierpProgramEnrollments, ilsCredentialRequests, marketingConsents, nerpOfferCourses } from "../../drizzle/schema";
import {
  BLS_DONE_ELSEWHERE_REASON,
  CODE_READY_NEWS_LIST,
  blsRefreshDates,
  checkDoneElsewhereEligibility,
  closeBlsDoneElsewhere,
  parseDoneElsewhereMonth,
  recordMarketingConsent,
} from "./bls-done-elsewhere";

const NOW = new Date("2026-12-19T09:00:00Z");
const enrolment = (over: Record<string, unknown> = {}) => ({
  id: 10,
  userId: 5,
  programType: "bls",
  enrollmentStatus: "active",
  closedReason: null,
  practicalSkillsSignedOff: false,
  paymentStatus: "pending",
  ...over,
});

/** Minimal stand-in for the drizzle chain the module uses. Rows are looked up by table. */
function fakeDb(opts: { enrolment?: any; consent?: any; programme?: "nerp" | "ils" | "ierp"; affectedRows?: number } = {}) {
  const updates: Array<{ table: unknown; values: any }> = [];
  const inserts: Array<{ table: unknown; values: any }> = [];
  const rowsFor = (table: unknown) => {
    if (table === enrollments) return opts.enrolment ? [opts.enrolment] : [];
    if (table === marketingConsents) return opts.consent ? [opts.consent] : [];
    if (table === nerpOfferCourses) return opts.programme === "nerp" ? [{ id: 1 }] : [];
    if (table === ilsCredentialRequests) return opts.programme === "ils" ? [{ id: 1 }] : [];
    if (table === ierpProgramEnrollments) return opts.programme === "ierp" ? [{ id: 1 }] : [];
    return [];
  };
  const db: any = {
    select: () => ({ from: (table: unknown) => ({ where: () => ({ limit: async () => rowsFor(table) }) }) }),
    update: (table: unknown) => ({ set: (values: any) => ({ where: async () => { updates.push({ table, values }); return [{ affectedRows: opts.affectedRows ?? 1 }]; } }) }),
    insert: (table: unknown) => ({ values: async (values: any) => { inserts.push({ table, values }); } }),
  };
  return { db, updates, inserts };
}

describe("parseDoneElsewhereMonth", () => {
  it("accepts a past or current month and nothing else", () => {
    expect(parseDoneElsewhereMonth("2025-03", NOW)).toBe("2025-03");
    expect(parseDoneElsewhereMonth("2026-12", NOW)).toBe("2026-12");
    expect(parseDoneElsewhereMonth(" 2024-11 ", NOW)).toBe("2024-11");
  });
  it("treats blank as not given, and rejects future, ancient or malformed input", () => {
    expect(parseDoneElsewhereMonth("", NOW)).toBeNull();
    expect(parseDoneElsewhereMonth(undefined, NOW)).toBeNull();
    expect(parseDoneElsewhereMonth("2027-01", NOW)).toBeNull();
    expect(parseDoneElsewhereMonth("1999-12", NOW)).toBeNull();
    expect(parseDoneElsewhereMonth("2025-13", NOW)).toBeNull();
    expect(parseDoneElsewhereMonth("03/2025", NOW)).toBeNull();
    expect(parseDoneElsewhereMonth("2025-03-14", NOW)).toBeNull();
  });
  it("uses the Nairobi month, so 1 January 01:00 EAT is already the new month", () => {
    const newYearEat = new Date("2026-12-31T22:30:00Z");
    expect(parseDoneElsewhereMonth("2027-01", newYearEat)).toBe("2027-01");
  });
});

describe("blsRefreshDates", () => {
  it("expires after 2 years and says to get in touch 3 months before", () => {
    expect(blsRefreshDates("2025-03")).toEqual({ expiresMonth: "2027-03", contactFromMonth: "2026-12" });
  });
  it("handles the year boundary", () => {
    expect(blsRefreshDates("2025-11")).toEqual({ expiresMonth: "2027-11", contactFromMonth: "2027-08" });
    expect(blsRefreshDates("2024-01")).toEqual({ expiresMonth: "2026-01", contactFromMonth: "2025-10" });
    expect(blsRefreshDates("2025-12")).toEqual({ expiresMonth: "2027-12", contactFromMonth: "2027-09" });
  });
  it("gives nothing when no month was given", () => {
    expect(blsRefreshDates(null)).toBeNull();
    expect(blsRefreshDates("")).toBeNull();
  });
});

describe("checkDoneElsewhereEligibility", () => {
  const learner = { kind: "learner" as const, userId: 5 };
  const admin = { kind: "admin" as const, userId: 1 };
  it("lets a learner close their own unpaid or part-paid BLS enrolment", () => {
    expect(checkDoneElsewhereEligibility(enrolment(), learner).ok).toBe(true);
    expect(checkDoneElsewhereEligibility(enrolment({ paymentStatus: "partial" }), learner).ok).toBe(true);
  });
  it("never lets a learner touch someone else's enrolment", () => {
    expect(checkDoneElsewhereEligibility(enrolment({ userId: 9 }), learner)).toEqual({ ok: false, code: "not_owner" });
  });
  it("is BLS only", () => {
    expect(checkDoneElsewhereEligibility(enrolment({ programType: "acls" }), learner)).toEqual({ ok: false, code: "not_bls" });
  });
  it("blocks closed, cancelled, signed-off and programme-run enrolments for everyone", () => {
    for (const actor of [learner, admin]) {
      expect(checkDoneElsewhereEligibility(enrolment({ closedReason: BLS_DONE_ELSEWHERE_REASON, enrollmentStatus: "cancelled" }), actor)).toEqual({ ok: false, code: "already_closed" });
      expect(checkDoneElsewhereEligibility(enrolment({ enrollmentStatus: "cancelled" }), actor)).toEqual({ ok: false, code: "cancelled" });
      expect(checkDoneElsewhereEligibility(enrolment({ practicalSkillsSignedOff: true }), actor)).toEqual({ ok: false, code: "already_certified" });
      expect(checkDoneElsewhereEligibility(enrolment(), actor, true)).toEqual({ ok: false, code: "programme_managed" });
    }
  });
  it("sends a fully paid enrolment to an admin, who can close it", () => {
    expect(checkDoneElsewhereEligibility(enrolment({ paymentStatus: "completed" }), learner)).toEqual({ ok: false, code: "paid_in_full" });
    expect(checkDoneElsewhereEligibility(enrolment({ paymentStatus: "completed" }), admin).ok).toBe(true);
  });
  it("reports a missing enrolment", () => {
    expect(checkDoneElsewhereEligibility(null, learner)).toEqual({ ok: false, code: "not_found" });
  });
});

describe("closeBlsDoneElsewhere", () => {
  it("closes the enrolment as BLS done elsewhere, not pending, and keeps the month", async () => {
    const { db, updates, inserts } = fakeDb({ enrolment: enrolment() });
    const result = await closeBlsDoneElsewhere(db, { enrollmentId: 10, actor: { kind: "learner", userId: 5 }, month: "2025-03" }, NOW);
    expect(result).toMatchObject({ ok: true, userId: 5, month: "2025-03", marketingRecorded: false });
    expect(updates).toHaveLength(1);
    expect(updates[0].table).toBe(enrollments);
    expect(updates[0].values).toMatchObject({
      enrollmentStatus: "cancelled",
      closedReason: BLS_DONE_ELSEWHERE_REASON,
      doneElsewhereMonth: "2025-03",
      doneElsewhereRecordedBy: "learner",
      cancelledByUserId: 5,
      cancellationReason: "BLS done elsewhere",
    });
    // It must not touch what was paid, and it stores no card or code.
    expect(Object.keys(updates[0].values)).not.toContain("paymentStatus");
    expect(Object.keys(updates[0].values)).not.toContain("amountPaid");
    expect(inserts).toHaveLength(0);
  });

  it("stores no month when none is given", async () => {
    const { db, updates } = fakeDb({ enrolment: enrolment() });
    const result = await closeBlsDoneElsewhere(db, { enrollmentId: 10, actor: { kind: "learner", userId: 5 } }, NOW);
    expect(result).toMatchObject({ ok: true, month: null });
    expect(updates[0].values.doneElsewhereMonth).toBeNull();
  });

  it("records marketing consent only when the learner ticked the box, with its date", async () => {
    const { db, inserts } = fakeDb({ enrolment: enrolment() });
    const result = await closeBlsDoneElsewhere(db, { enrollmentId: 10, actor: { kind: "learner", userId: 5 }, marketingOptIn: true }, NOW);
    expect(result).toMatchObject({ ok: true, marketingRecorded: true });
    expect(inserts).toHaveLength(1);
    expect(inserts[0].table).toBe(marketingConsents);
    expect(inserts[0].values).toMatchObject({ userId: 5, listKey: CODE_READY_NEWS_LIST, source: "bls_done_elsewhere" });
    expect(inserts[0].values.consentedAt).toBeInstanceOf(Date);
  });

  it("never records consent for the learner when an admin closes it, even if asked", async () => {
    const { db, updates, inserts } = fakeDb({ enrolment: enrolment({ paymentStatus: "completed" }) });
    const result = await closeBlsDoneElsewhere(db, { enrollmentId: 10, actor: { kind: "admin", userId: 1 }, month: "2025-06", marketingOptIn: true }, NOW);
    expect(result).toMatchObject({ ok: true, marketingRecorded: false });
    expect(updates[0].values).toMatchObject({ doneElsewhereRecordedBy: "admin", cancelledByUserId: 1, doneElsewhereMonth: "2025-06" });
    expect(inserts).toHaveLength(0);
  });

  it("refuses a bad month without changing anything", async () => {
    const { db, updates } = fakeDb({ enrolment: enrolment() });
    const result = await closeBlsDoneElsewhere(db, { enrollmentId: 10, actor: { kind: "learner", userId: 5 }, month: "2031-01" }, NOW);
    expect(result).toMatchObject({ ok: false, code: "invalid_month" });
    expect(updates).toHaveLength(0);
  });

  it("refuses another learner's enrolment, a fully paid one, and a programme-run one", async () => {
    const other = fakeDb({ enrolment: enrolment({ userId: 9 }) });
    expect(await closeBlsDoneElsewhere(other.db, { enrollmentId: 10, actor: { kind: "learner", userId: 5 } }, NOW)).toMatchObject({ ok: false, code: "not_owner" });
    const paid = fakeDb({ enrolment: enrolment({ paymentStatus: "completed" }) });
    expect(await closeBlsDoneElsewhere(paid.db, { enrollmentId: 10, actor: { kind: "learner", userId: 5 } }, NOW)).toMatchObject({ ok: false, code: "paid_in_full" });
    for (const programme of ["nerp", "ils", "ierp"] as const) {
      const managed = fakeDb({ enrolment: enrolment(), programme });
      expect(await closeBlsDoneElsewhere(managed.db, { enrollmentId: 10, actor: { kind: "admin", userId: 1 } }, NOW)).toMatchObject({ ok: false, code: "programme_managed" });
      expect(managed.updates).toHaveLength(0);
    }
    expect([other.updates, paid.updates].flat()).toHaveLength(0);
  });

  it("does not report success if the row changed under it", async () => {
    const { db, inserts } = fakeDb({ enrolment: enrolment(), affectedRows: 0 });
    const result = await closeBlsDoneElsewhere(db, { enrollmentId: 10, actor: { kind: "learner", userId: 5 }, marketingOptIn: true }, NOW);
    expect(result.ok).toBe(false);
    expect(inserts).toHaveLength(0);
  });
});

describe("recordMarketingConsent", () => {
  it("keeps the original consent date when the person already opted in", async () => {
    const { db, updates, inserts } = fakeDb({ consent: { id: 3, withdrawnAt: null } });
    await recordMarketingConsent(db, 5, CODE_READY_NEWS_LIST, "bls_done_elsewhere");
    expect(updates).toHaveLength(0);
    expect(inserts).toHaveLength(0);
  });
  it("starts a fresh consent when someone who withdrew opts in again", async () => {
    const { db, updates } = fakeDb({ consent: { id: 3, withdrawnAt: new Date("2026-01-01") } });
    await recordMarketingConsent(db, 5, CODE_READY_NEWS_LIST, "bls_done_elsewhere");
    expect(updates).toHaveLength(1);
    expect(updates[0].values.withdrawnAt).toBeNull();
    expect(updates[0].values.consentedAt).toBeInstanceOf(Date);
  });
});
