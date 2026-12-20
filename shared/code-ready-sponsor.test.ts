import { describe, expect, it } from "vitest";
import { sponsorReference, sponsorInstitutionId, sponsoredByLabel } from "./code-ready-sponsor";

describe("sponsored seats", () => {
  it("round-trips the institution id", () => {
    expect(sponsorInstitutionId(sponsorReference(42, "order9-1"))).toBe(42);
  });
  it("ignores ordinary references", () => {
    expect(sponsorInstitutionId("grandfather:12")).toBeNull();
    expect(sponsorInstitutionId("ilsp-seat:abc:1")).toBeNull();
  });
  it("labels only when a name exists", () => {
    expect(sponsoredByLabel(" Kijabe Hospital ")).toBe("Sponsored by Kijabe Hospital");
    expect(sponsoredByLabel("")).toBeNull();
    expect(sponsoredByLabel(null)).toBeNull();
  });
});

import { seatCreditKes } from "./code-ready-sponsor";
describe("seatCreditKes", () => {
  it("credits what the institution paid", () => expect(seatCreditKes({ institutionPaidKes: 7000, learnerPaidKes: 0, totalKes: 7000 })).toBe(7000));
  it("caps at list price", () => expect(seatCreditKes({ institutionPaidKes: 10000, learnerPaidKes: 0, totalKes: 7000 })).toBe(7000));
  it("does not over-credit a learner who already paid", () => expect(seatCreditKes({ institutionPaidKes: 7000, learnerPaidKes: 3000, totalKes: 7000 })).toBe(4000));
  it("adds nothing when already complete", () => expect(seatCreditKes({ institutionPaidKes: 7000, learnerPaidKes: 7000, totalKes: 7000 })).toBe(0));
});
