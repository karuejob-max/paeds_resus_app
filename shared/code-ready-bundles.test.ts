import { describe, expect, it } from "vitest";
import {
  BUNDLE_KEYS, blsOnlyFeatures, blsOnlyNextStep, bundleCardKes, bundleKeyOf, canBookHandsOnDay, cardReadiness, choiceOfBundle,
  fullyPaidAt, legacyDealOf, legacyEnrolled, quoteBundle, standardBundleKes, type BundleKey, type PaidEntry,
} from "./code-ready-bundles";

const at = (iso: string) => new Date(iso);
const pay = (amountKes: number, iso: string): PaidEntry => ({ amountKes, at: at(iso) });
const quote = (key: BundleKey, now: string, entries: PaidEntry[] = [], extra: Partial<Parameters<typeof quoteBundle>[0]> = {}) =>
  quoteBundle({ choice: choiceOfBundle(key), now: at(now), entries, ...extra });

describe("standard prices (reference rate 130)", () => {
  it("matches the owner's list", () => {
    const standard = Object.fromEntries(BUNDLE_KEYS.map((k) => [k, standardBundleKes(choiceOfBundle(k))]));
    expect(standard).toEqual({ bls: 4_000, bls_card: 7_500, code_ready: 7_000, cr_bls_card: 10_500, cr_acls_card: 17_500, cr_both_cards: 21_000 });
  });
  it("after the year-end offer, nobody gets it any more", () => {
    expect(quote("bls_card", "2027-01-02T09:00:00+03:00").owedKes).toBe(7_500);
    expect(quote("cr_acls_card", "2027-01-02T09:00:00+03:00").owedKes).toBe(17_500);
    expect(quote("cr_both_cards", "2027-01-02T09:00:00+03:00").owedKes).toBe(21_000);
  });
  it("card prices follow the dollar rate and training prices do not", () => {
    expect(bundleCardKes("bls", 130)).toBe(3_500);
    expect(bundleCardKes("acls", 130)).toBe(10_500);
    expect(bundleCardKes("acls", 140)).toBe(11_310);
    expect(standardBundleKes(choiceOfBundle("code_ready"), 160)).toBe(7_000);
    expect(standardBundleKes(choiceOfBundle("cr_acls_card"), 140)).toBe(7_000 + 11_310);
    expect(() => bundleCardKes("bls", 0)).toThrow();
  });
  it("BLS only cannot carry an ACLS card", () => {
    expect(standardBundleKes({ track: "bls_only", blsCard: false, aclsCard: true })).toBe(4_000);
    expect(bundleKeyOf({ track: "bls_only", blsCard: true, aclsCard: true })).toBe("bls_card");
  });
});

describe("December offer", () => {
  it("is shown to anyone before it ends, with its end", () => {
    const q = quote("cr_acls_card", "2026-12-21T10:00:00+03:00");
    expect(q.owedKes).toBe(15_000);
    expect(q.basis).toBe("december_offer");
    expect(q.openOffer?.endsAt.toISOString()).toBe("2026-12-31T21:00:00.000Z");
    expect(q.standardKes).toBe(17_500);
  });
  it("prices 5,500 / 15,000 / 19,500 and leaves the others without an offer", () => {
    expect(quote("bls_card", "2026-12-21T10:00:00+03:00").owedKes).toBe(5_500);
    expect(quote("cr_both_cards", "2026-12-21T10:00:00+03:00").owedKes).toBe(19_500);
    expect(quote("code_ready", "2026-12-21T10:00:00+03:00").owedKes).toBe(7_000);
    expect(quote("cr_bls_card", "2026-12-21T10:00:00+03:00").owedKes).toBe(10_500);
    expect(quote("bls", "2026-12-21T10:00:00+03:00").owedKes).toBe(4_000);
  });
  it("stays when paid in full by the end of 31 December", () => {
    const q = quote("cr_acls_card", "2027-03-01T10:00:00+03:00", [pay(15_000, "2026-12-31T23:30:00+03:00")]);
    expect(q.owedKes).toBe(15_000);
    expect(q.basis).toBe("december_offer");
    expect(q.balanceKes).toBe(0);
    expect(q.offerEnded).toBe(false);
  });
  it("moves to the standard price when only part was paid in time", () => {
    const q = quote("cr_acls_card", "2027-01-05T10:00:00+03:00", [pay(9_000, "2026-12-30T10:00:00+03:00")]);
    expect(q.owedKes).toBe(17_500);
    expect(q.basis).toBe("standard");
    expect(q.balanceKes).toBe(8_500);
    expect(q.offerEnded).toBe(true);
  });
  it("a payment made after the cutoff does not earn it", () => {
    const q = quote("bls_card", "2027-01-02T10:00:00+03:00", [pay(5_500, "2027-01-01T00:00:00+03:00")]);
    expect(q.owedKes).toBe(7_500);
  });
  it("changing bundle in December counts everything already paid", () => {
    const entries = [pay(5_500, "2026-12-22T10:00:00+03:00")];
    const upgrade = quote("cr_both_cards", "2026-12-25T10:00:00+03:00", entries);
    expect(upgrade.owedKes).toBe(19_500);
    expect(upgrade.balanceKes).toBe(14_000);
  });
});

describe("BLS only, then Code Ready", () => {
  it("pays only the difference when they continue", () => {
    const entries = [pay(4_000, "2027-02-01T10:00:00+03:00")];
    expect(quote("bls", "2027-02-02T10:00:00+03:00", entries).balanceKes).toBe(0);
    const next = quote("code_ready", "2027-02-02T10:00:00+03:00", entries);
    expect(next.owedKes).toBe(7_000);
    expect(next.balanceKes).toBe(3_000);
  });
  it("a BLS card already paid carries into Code Ready with the BLS card", () => {
    const entries = [pay(7_500, "2027-02-01T10:00:00+03:00")];
    expect(quote("cr_bls_card", "2027-02-02T10:00:00+03:00", entries).balanceKes).toBe(3_000);
    expect(quote("cr_both_cards", "2027-02-02T10:00:00+03:00", entries).balanceKes).toBe(13_500);
  });
  it("opens only BLS features and never ACLS", () => {
    expect(blsOnlyFeatures(0)).toEqual([]);
    expect(blsOnlyFeatures(1_000)).toEqual(["join_cohort", "bls_coursework", "bls_simulations"]);
    expect(blsOnlyFeatures(3_999)).not.toContain("hands_on_booking");
    const full = blsOnlyFeatures(4_000);
    expect(full).toContain("hands_on_booking");
    expect(full).not.toContain("acls_coursework");
    expect(blsOnlyNextStep(1_000)?.amountKes).toBe(3_000);
    expect(blsOnlyNextStep(4_000)).toBeNull();
  });
});

describe("NERP and IERP learners", () => {
  const first = at("2026-12-15T10:00:00+03:00");
  const legacy = legacyDealOf(first);
  it("counts as enrolled only with a payment before go-live", () => {
    const live = at("2026-12-21T00:00:00+03:00");
    expect(legacyEnrolled(first, live)).toBe(true);
    expect(legacyEnrolled(null, live)).toBe(false);
    expect(legacyEnrolled(at("2026-12-22T10:00:00+03:00"), live)).toBe(false);
  });
  it("own deadline is six months after their own first payment", () => {
    expect(legacy.deadlineAt.toISOString().slice(0, 10)).toBe("2027-06-15");
  });
  it("keeps 15,000 until the deadline, and for good once paid by it", () => {
    expect(quote("cr_acls_card", "2027-03-01T10:00:00+03:00", [pay(2_500, "2026-12-15T10:00:00+03:00")], { legacy }).owedKes).toBe(15_000);
    const done = quote("cr_acls_card", "2028-01-01T10:00:00+03:00", [pay(15_000, "2027-06-01T10:00:00+03:00")], { legacy });
    expect(done.owedKes).toBe(15_000);
    expect(done.basis).toBe("legacy_deal");
  });
  it("moves to 17,500 after the deadline, minus what was paid", () => {
    const q = quote("cr_acls_card", "2027-06-16T10:00:00+03:00", [pay(10_000, "2027-01-10T10:00:00+03:00")], { legacy });
    expect(q.owedKes).toBe(17_500);
    expect(q.balanceKes).toBe(7_500);
    expect(q.offerEnded).toBe(true);
  });
  it("can drop the card and owe 7,000 in total", () => {
    expect(quote("code_ready", "2027-03-01T10:00:00+03:00", [pay(2_500, "2026-12-15T10:00:00+03:00")], { legacy }).owedKes).toBe(7_000);
  });
  it("the BLS card was never part of the deal: 3,500 on top, 18,500 with both cards", () => {
    expect(quote("cr_both_cards", "2027-03-01T10:00:00+03:00", [], { legacy }).owedKes).toBe(18_500);
    expect(quote("cr_bls_card", "2027-03-01T10:00:00+03:00", [], { legacy }).owedKes).toBe(10_500);
    expect(quote("cr_both_cards", "2027-06-16T10:00:00+03:00", [], { legacy }).owedKes).toBe(21_000);
  });
  it("takes the cheaper of the legacy deal and the December offer", () => {
    expect(quote("cr_both_cards", "2026-12-25T10:00:00+03:00", [], { legacy }).owedKes).toBe(18_500);
  });
});

describe("AHA card readiness", () => {
  const entries = [pay(15_000, "2026-12-20T10:00:00+03:00")];
  it("needs the full fee, three weeks before the day", () => {
    expect(cardReadiness({ hasCard: false, owedKes: 7_000, entries })).toBe("no_card");
    expect(cardReadiness({ hasCard: true, owedKes: 17_500, entries })).toBe("balance_due");
    expect(cardReadiness({ hasCard: true, owedKes: 15_000, entries })).toBe("paid_in_time");
    expect(cardReadiness({ hasCard: true, owedKes: 15_000, entries, dayAt: at("2027-01-20T09:00:00+03:00") })).toBe("paid_in_time");
    expect(cardReadiness({ hasCard: true, owedKes: 15_000, entries, dayAt: at("2027-01-05T09:00:00+03:00") })).toBe("paid_late");
  });
  it("finds the day the fee was complete", () => {
    expect(fullyPaidAt([pay(5_000, "2026-12-01T00:00:00Z"), pay(5_000, "2026-12-10T00:00:00Z")], 10_000)?.toISOString()).toBe("2026-12-10T00:00:00.000Z");
    expect(fullyPaidAt([pay(5_000, "2026-12-01T00:00:00Z")], 10_000)).toBeNull();
  });
});

describe("hands-on booking depends on the learner's own payment, not on a team", () => {
  it("opens at the training fee for the track", () => {
    expect(canBookHandsOnDay("code_ready", 7_000)).toBe(true);
    expect(canBookHandsOnDay("code_ready", 6_999)).toBe(false);
    expect(canBookHandsOnDay("bls_only", 4_000)).toBe(true);
    expect(canBookHandsOnDay("bls_only", 3_000)).toBe(false);
    expect(canBookHandsOnDay("code_ready", 3_000, 4)).toBe(true);
  });
});
