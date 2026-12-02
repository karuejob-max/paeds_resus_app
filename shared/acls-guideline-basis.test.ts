import { describe, expect, it } from "vitest";
import { ACLS_GUIDELINE_BASIS } from "./acls-guideline-basis";
import { ACLS_DRILL_BANK } from "./acls-role-drills";

describe("ACLS guideline basis", () => {
  it("names the 2025 guideline and stays honest about review", () => {
    expect(ACLS_GUIDELINE_BASIS.source).toContain("2025");
    expect(ACLS_GUIDELINE_BASIS.contentReviewStatus).toBe("clinical_review");
    expect(ACLS_GUIDELINE_BASIS.knownSimplifications.length).toBeGreaterThan(0);
  });
  it("uses the 2025 post-ROSC oxygen target, not the 2020 one", () => {
    const text = JSON.stringify(ACLS_DRILL_BANK);
    expect(text).toContain("94 to 98%");
    expect(text).not.toContain("92 to 98%");
  });
});
