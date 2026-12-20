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
