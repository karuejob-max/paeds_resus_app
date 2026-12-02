import { describe, expect, it } from "vitest";
import {
  calculateAuthoritativePhase2Completion,
  getIerpPaymentAccess,
  isIerpInternProfileReady,
  IERP_NAMED_TEAM_MEMBER_ROLES,
  IERP_TOTAL_FEE_KES,
  validateIerpPaymentAmount,
} from "./ierp-program-state";

describe("IERP authoritative programme state", () => {
  it("requires three team-leader sessions and all six named team-member roles", () => {
    const roles = [
      "team_leader", "team_leader", "team_leader",
      ...IERP_NAMED_TEAM_MEMBER_ROLES,
    ];
    const result = calculateAuthoritativePhase2Completion(roles);
    expect(result.teamLeaderCount).toBe(3);
    expect(result.teamMemberSessionsTotal).toBe(6);
    expect(result.teamMemberRolesCovered).toBe(6);
    expect(result.phase2Complete).toBe(true);
  });

  it("does not count legacy generic team_member labels as named-role completion", () => {
    const result = calculateAuthoritativePhase2Completion([
      "team_leader", "team_leader", "team_leader",
      "team_member", "team_member", "team_member", "team_member", "team_member", "team_member",
    ]);
    expect(result.teamLeaderMet).toBe(true);
    expect(result.teamMemberSessionsTotal).toBe(0);
    expect(result.teamMemberRolesCovered).toBe(0);
    expect(result.phase2Complete).toBe(false);
  });

  it("allows unpaid August-to-November starters to use Phase 1 and Phase 2 before December", () => {
    const access = getIerpPaymentAccess(
      { enrolledAt: new Date("2026-08-15T10:00:00+03:00"), totalPaidAmount: "0.00" },
      new Date("2026-11-30T23:59:59+03:00")
    );
    expect(access.deferredStartWindow).toBe(true);
    expect(access.paymentDeadline).toEqual(new Date("2026-12-01T00:00:00+03:00"));
    expect(access.cognitiveAccessLocked).toBe(false);
    expect(access.phase2BookingLocked).toBe(false);
  });

  it("treats an early-paid August-to-November starter as fully unlocked", () => {
    const access = getIerpPaymentAccess(
      { enrolledAt: new Date("2026-09-01T10:00:00+03:00"), totalPaidAmount: String(IERP_TOTAL_FEE_KES) },
      new Date("2026-09-15T12:00:00+03:00")
    );
    expect(access.deferredStartWindow).toBe(true);
    expect(access.isPaidInFull).toBe(true);
    expect(access.balance).toBe(0);
    expect(access.cognitiveAccessLocked).toBe(false);
    expect(access.phase2BookingLocked).toBe(false);
  });

  it("locks an unpaid August-to-November starter at the December EAT boundary", () => {
    const access = getIerpPaymentAccess(
      { enrolledAt: new Date("2026-08-15T10:00:00+03:00"), totalPaidAmount: "0.00" },
      new Date("2026-12-01T00:00:00+03:00")
    );
    expect(access.cognitiveAccessLocked).toBe(true);
    expect(access.phase2BookingLocked).toBe(true);
    expect(access.isPaidInFull).toBe(false);
  });

  it("lets December-to-July starters in after their first instalment", () => {
    const access = getIerpPaymentAccess(
      { enrolledAt: new Date("2026-12-01T09:00:00+03:00"), totalPaidAmount: "2500.00" },
      new Date("2026-12-01T09:01:00+03:00")
    );
    expect(access.deferredStartWindow).toBe(false);
    expect(access.paymentDeadline).toBeNull();
    expect(access.cognitiveAccessLocked).toBe(false);
    expect(access.phase2BookingLocked).toBe(false);
    expect(access.balance).toBe(IERP_TOTAL_FEE_KES - 2500);
  });

  it("treats 31 July as immediate-payment and 1 August as deferred-payment", () => {
    const july = getIerpPaymentAccess(
      { enrolledAt: new Date("2026-07-31T23:59:59+03:00"), totalPaidAmount: 0 },
      new Date("2026-08-01T00:00:00+03:00")
    );
    const august = getIerpPaymentAccess(
      { enrolledAt: new Date("2026-08-01T00:00:00+03:00"), totalPaidAmount: 0 },
      new Date("2026-08-01T00:00:01+03:00")
    );
    expect(july.deferredStartWindow).toBe(false);
    expect(july.cognitiveAccessLocked).toBe(true);
    expect(august.deferredStartWindow).toBe(true);
    expect(august.cognitiveAccessLocked).toBe(false);
  });

  it("unlocks every start month only after the full KES 15,000 is paid", () => {
    const access = getIerpPaymentAccess(
      { enrolledAt: new Date("2026-12-01T09:00:00+03:00"), totalPaidAmount: String(IERP_TOTAL_FEE_KES) },
      new Date("2026-12-01T09:01:00+03:00")
    );
    expect(access.isPaidInFull).toBe(true);
    expect(access.cognitiveAccessLocked).toBe(false);
    expect(access.phase2BookingLocked).toBe(false);
    expect(access.balance).toBe(0);
  });

  it("opens access after the first instalment but keeps the balance outstanding", () => {
    const access = getIerpPaymentAccess(
      { enrolledAt: new Date("2026-09-10T09:00:00+03:00"), totalPaidAmount: "2500" },
      new Date("2026-12-02T09:00:00+03:00")
    );
    expect(access.isPaidInFull).toBe(false);
    expect(access.balance).toBe(IERP_TOTAL_FEE_KES - 2500);
    expect(access.cognitiveAccessLocked).toBe(false);
    expect(access.phase2BookingLocked).toBe(false);
  });

  it("still locks an unpaid intern after 1 December", () => {
    const access = getIerpPaymentAccess(
      { enrolledAt: new Date("2026-09-10T09:00:00+03:00"), totalPaidAmount: "0" },
      new Date("2026-12-02T09:00:00+03:00")
    );
    expect(access.cognitiveAccessLocked).toBe(true);
  });

  it("validates instalment amounts", () => {
    expect(validateIerpPaymentAmount({ amountKes: 2500, balanceKes: 15000 }).valid).toBe(true);
    expect(validateIerpPaymentAmount({ amountKes: 15000, balanceKes: 15000 }).valid).toBe(true);
    expect(validateIerpPaymentAmount({ amountKes: 1000, balanceKes: 15000 }).valid).toBe(false);
    expect(validateIerpPaymentAmount({ amountKes: 15001, balanceKes: 15000 }).valid).toBe(false);
    expect(validateIerpPaymentAmount({ amountKes: 1500, balanceKes: 1500 }).valid).toBe(true);
    expect(validateIerpPaymentAmount({ amountKes: 0, balanceKes: 1500 }).valid).toBe(false);
  });

  it("uses the enrolment timestamp as the December deadline for a November EAT starter", () => {
    const access = getIerpPaymentAccess(
      { enrolledAt: new Date("2026-11-30T23:30:00+03:00"), totalPaidAmount: "0" },
      new Date("2026-12-01T00:00:00+03:00")
    );
    expect(access.paymentDeadline).toEqual(new Date("2026-12-01T00:00:00+03:00"));
    expect(access.paymentLockoutActive).toBe(true);
  });

  it("uses the IERP enrolment timestamp even when the profile commencement date is stale", () => {
    const access = getIerpPaymentAccess(
      {
        enrolledAt: new Date("2026-09-01T10:00:00+03:00"),
        effectiveCommencementDate: new Date("2025-08-01T00:00:00+03:00"),
        totalPaidAmount: 0,
      },
      new Date("2026-09-01T12:00:00+03:00")
    );
    expect(access.deferredStartWindow).toBe(true);
    expect(access.paymentDeadline).toEqual(new Date("2026-12-01T00:00:00+03:00"));
    expect(access.cognitiveAccessLocked).toBe(false);
  });

  it("accepts submitted or verified intern profiles but fails closed for missing or rejected profiles", () => {
    expect(isIerpInternProfileReady(null)).toBe(false);
    expect(isIerpInternProfileReady({ status: "rejected" })).toBe(false);
    expect(isIerpInternProfileReady({ status: "pending" })).toBe(true);
    expect(isIerpInternProfileReady({ status: "verified" })).toBe(true);
  });
});
