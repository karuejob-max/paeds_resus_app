import { describe, expect, it } from "vitest";
import {
  addMonthsUtc,
  canGrantIlspTrial,
  describeTrialStatus,
  computeIlspTrialWindow,
  ilspPostTrialEstimate,
  ilspTrialReference,
  isIlspTrialReference,
  resolveIlspTrialPhase,
} from "./ilsp-trial";

const d = (s: string) => new Date(s);

describe("ILSP trial rules", () => {
  it("adds six calendar months, clamping month-ends", () => {
    expect(addMonthsUtc(d("2026-11-28T10:00:00Z"), 6).toISOString()).toBe("2027-05-28T10:00:00.000Z");
    expect(addMonthsUtc(d("2026-08-31T10:00:00Z"), 6).toISOString()).toBe("2027-02-28T10:00:00.000Z");
    expect(addMonthsUtc(d("2027-08-31T10:00:00Z"), 6).toISOString()).toBe("2028-02-29T10:00:00.000Z");
    expect(addMonthsUtc(d("2026-12-15T00:00:00Z"), 6).toISOString()).toBe("2027-06-15T00:00:00.000Z");
  });

  it("anchors the window to payment confirmation with a 14-day grace", () => {
    const w = computeIlspTrialWindow(d("2026-11-28T10:00:00Z"));
    expect(w.startsAt.toISOString()).toBe("2026-11-28T10:00:00.000Z");
    expect(w.endsAt.toISOString()).toBe("2027-05-28T10:00:00.000Z");
    expect(w.graceEndsAt.toISOString()).toBe("2027-06-11T10:00:00.000Z");
  });

  it("resolves trial -> grace -> expired", () => {
    const w = computeIlspTrialWindow(d("2026-11-28T10:00:00Z"));
    expect(resolveIlspTrialPhase(d("2027-05-28T09:59:59Z"), w)).toBe("trial");
    expect(resolveIlspTrialPhase(d("2027-05-28T10:00:00Z"), w)).toBe("grace");
    expect(resolveIlspTrialPhase(d("2027-06-11T10:00:00Z"), w)).toBe("expired");
  });

  it("only grants where nothing real exists", () => {
    expect(canGrantIlspTrial(null)).toBe(true);
    expect(canGrantIlspTrial("not_subscribed")).toBe(true);
    for (const s of ["trial", "active", "grace", "past_due", "expired", "suspended", "cancelled", "legacy_unclassified"]) {
      expect(canGrantIlspTrial(s)).toBe(false);
    }
  });

  it("tags trial rows by order reference", () => {
    expect(isIlspTrialReference(ilspTrialReference(42))).toBe(true);
    expect(isIlspTrialReference("MPESA123")).toBe(false);
    expect(isIlspTrialReference(null)).toBe(false);
  });

  it("estimates post-trial price and never fabricates one", () => {
    expect(ilspPostTrialEstimate({ careLevel: "secondary_level_5", totalStaffCount: 150 })).toEqual({
      iersAnnualKes: 350_000,
      icpdAnnualKes: 135_000,
      iersNeedsQuote: false,
      icpdNeedsQuote: false,
    });
    const q = ilspPostTrialEstimate({ careLevel: "primary_level_2", totalStaffCount: 5000 });
    expect(q.iersNeedsQuote).toBe(true);
    expect(q.icpdNeedsQuote).toBe(true);
    expect(ilspPostTrialEstimate({ careLevel: "tertiary_level_6", totalStaffCount: null }).icpdNeedsQuote).toBe(true);
  });
});

describe("describeTrialStatus", () => {
  const now = new Date("2027-05-01T00:00:00Z");
  it("counts days left and escalates inside 14 days", () => {
    expect(describeTrialStatus({ status: "trial", expiresAt: "2027-07-01T00:00:00Z", graceEndsAt: null }, now)?.tone).toBe("info");
    expect(describeTrialStatus({ status: "trial", expiresAt: "2027-05-11T00:00:00Z", graceEndsAt: null }, now)).toEqual({ tone: "warning", headline: "Free trial: 10 days left." });
    expect(describeTrialStatus({ status: "trial", expiresAt: "2027-05-01T00:00:00Z", graceEndsAt: null }, now)?.headline).toBe("Your free trial ends today.");
  });
  it("is critical in grace and silent otherwise", () => {
    expect(describeTrialStatus({ status: "grace", expiresAt: "2027-04-20T00:00:00Z", graceEndsAt: "2027-05-04T00:00:00Z" }, now)?.tone).toBe("critical");
    expect(describeTrialStatus({ status: "active", expiresAt: null, graceEndsAt: null }, now)).toBeNull();
    expect(describeTrialStatus({ status: "expired", expiresAt: null, graceEndsAt: null }, now)).toBeNull();
  });
});
