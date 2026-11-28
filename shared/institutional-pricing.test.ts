import { describe, expect, it } from "vitest";
import {
  FOUNDING_PARTNER_TERM_YEARS,
  calculateInstitutionalPrice,
  foundingPartnerIersKes,
  participationRequirement,
  privateModeKes,
  standardIersKes,
  CustomQuoteRequiredError,
  cpdKesPerStaff,
  pricedFacilityLevelFor,
} from "./institutional-pricing";

describe("institutional pricing policy", () => {
  it("uses the approved five-year Founding Partner term", () => {
    expect(FOUNDING_PARTNER_TERM_YEARS).toBe(5);
    expect(foundingPartnerIersKes("level_4")).toBe(100_000);
    expect(foundingPartnerIersKes("level_5")).toBe(175_000);
    expect(foundingPartnerIersKes("level_6")).toBe(300_000);
  });

  it("keeps standard tiers explicit", () => {
    expect(standardIersKes("level_4")).toBe(200_000);
    expect(standardIersKes("level_5")).toBe(350_000);
    expect(standardIersKes("level_6")).toBe(600_000);
  });

  it("applies the private-mode premium without changing the standard source price", () => {
    expect(privateModeKes(200_000)).toBe(260_000);
    expect(calculateInstitutionalPrice({ product: "iers", facilityLevel: "level_4", pricingTier: "standard", dataSharingStatus: "private_mode" }).amountKes).toBe(260_000);
  });

  it("scales participation quality thresholds by facility level", () => {
    expect(participationRequirement("level_4")).toBe(1);
    expect(participationRequirement("level_5")).toBe(2);
    expect(participationRequirement("level_6")).toBe(3);
  });
});

describe("custom-quote safety (never KES 0, never guessed)", () => {
  const base = { pricingTier: "standard" as const, dataSharingStatus: "consented" as const };

  it("prices the top published CPD tier but refuses beyond it", () => {
    expect(cpdKesPerStaff(2000)).toBe(600);
    expect(() => cpdKesPerStaff(2001)).toThrow(CustomQuoteRequiredError);
    expect(() => calculateInstitutionalPrice({ product: "cpd_portal", staffCount: 5000, ...base })).toThrow(CustomQuoteRequiredError);
  });

  it("never returns a zero amount for any staff count that prices", () => {
    for (const n of [1, 100, 101, 300, 301, 500, 501, 1000, 1001, 2000]) {
      expect(calculateInstitutionalPrice({ product: "cpd_portal", staffCount: n, ...base }).amountKes).toBeGreaterThan(0);
    }
  });

  it("maps care levels to priced IERS levels and never guesses the rest", () => {
    expect(pricedFacilityLevelFor("primary_level_4")).toBe("level_4");
    expect(pricedFacilityLevelFor("secondary_level_5")).toBe("level_5");
    expect(pricedFacilityLevelFor("tertiary_level_6")).toBe("level_6");
    for (const l of ["primary_level_1", "primary_level_2", "primary_level_3", "quaternary", "other_or_not_sure", null, undefined, ""]) {
      expect(pricedFacilityLevelFor(l as string | null | undefined)).toBeNull();
    }
  });
});
