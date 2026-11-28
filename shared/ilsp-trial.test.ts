import { describe, expect, it } from "vitest";
import {
  addMonthsUtc,
  canGrantIlspTrial,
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
