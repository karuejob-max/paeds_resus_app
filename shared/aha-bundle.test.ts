import { describe, expect, it } from "vitest";
import { BLS_ACLS_BUNDLE_PRICE_KEY, bundleRequiredKes } from "./aha-bundle";
import { resolveBlsAclsBundle } from "./service-pricing";

const day = 86_400_000;
const row = (over: object) => ({ programType: BLS_ACLS_BUNDLE_PRICE_KEY, kind: "offer" as const, priceKes: 20_500, label: "BLS + ACLS", startsAt: new Date(Date.now() - day), endsAt: new Date(Date.now() + day), ...over });

describe("BLS + ACLS bundle", () => {
  it("exists only while an offer is running", () => {
    expect(resolveBlsAclsBundle([])).toBeNull();
    expect(resolveBlsAclsBundle([row({})])?.priceKes).toBe(20_500);
    expect(resolveBlsAclsBundle([row({ endsAt: new Date(Date.now() - 1000) })])).toBeNull();
    expect(resolveBlsAclsBundle([row({ startsAt: new Date(Date.now() + day), endsAt: new Date(Date.now() + 2 * day) })])).toBeNull();
  });
  it("reports the separate price so savings can be shown", () => {
    expect(resolveBlsAclsBundle([row({})])?.separatePriceKes).toBe(25_000);
  });
  it("uses the combo payment as the amount due, and only for combo payments", () => {
    expect(bundleRequiredKes([{ amount: 20_500, bundleCode: "bls_acls", status: "completed" }])).toBe(20_500);
    expect(bundleRequiredKes([{ amount: 10_000, bundleCode: null, status: "completed" }])).toBeNull();
    expect(bundleRequiredKes([{ amount: 20_500, bundleCode: "bls_acls", status: "pending" }])).toBeNull();
  });
});
