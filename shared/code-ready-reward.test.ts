import { describe, expect, it } from "vitest";
import { colleagueQualifies, creditToGrant, referralCreditPerColleagueKes } from "./code-ready-reward";

describe("colleague credit", () => {
  it("uses 500 unless the owner sets another amount, and 0 switches it off", () => {
    expect(referralCreditPerColleagueKes(undefined)).toBe(500);
    expect(referralCreditPerColleagueKes("")).toBe(500);
    expect(referralCreditPerColleagueKes("300")).toBe(300);
    expect(referralCreditPerColleagueKes("0")).toBe(0);
    expect(referralCreditPerColleagueKes("abc")).toBe(500);
  });
  it("counts a colleague only for their own money, from KES 3,000", () => {
    expect(colleagueQualifies([{ kind: "mpesa", amountKes: 1000 }, { kind: "bank", amountKes: 2000 }])).toBe(true);
    expect(colleagueQualifies([{ kind: "mpesa", amountKes: 2999 }])).toBe(false);
    expect(colleagueQualifies([{ kind: "referral_credit", amountKes: 3500 }])).toBe(false);
    expect(colleagueQualifies([{ kind: "admin_credit", amountKes: 3000 }])).toBe(false);
    expect(colleagueQualifies([{ kind: "carried_over", amountKes: 5000 }, { kind: "mpesa", amountKes: 3000 }])).toBe(false);
  });
  it("stops at the cap and never credits more than the founder still owes", () => {
    expect(creditToGrant({ perColleagueKes: 500, alreadyCreditedKes: 0, founderPaidKes: 1000 })).toBe(500);
    expect(creditToGrant({ perColleagueKes: 500, alreadyCreditedKes: 3000, founderPaidKes: 4000 })).toBe(500);
    expect(creditToGrant({ perColleagueKes: 500, alreadyCreditedKes: 3500, founderPaidKes: 4000 })).toBe(0);
    expect(creditToGrant({ perColleagueKes: 500, alreadyCreditedKes: 0, founderPaidKes: 6800 })).toBe(200);
    expect(creditToGrant({ perColleagueKes: 500, alreadyCreditedKes: 0, founderPaidKes: 7000 })).toBe(0);
    expect(creditToGrant({ perColleagueKes: 0, alreadyCreditedKes: 0, founderPaidKes: 0 })).toBe(0);
  });
});
