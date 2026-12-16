import { describe, expect, it } from "vitest";
import { isPhaseRecord, resusPassCourses, resusPassStamps } from "./resuspass";

const now = new Date("2026-12-16T00:00:00Z");
const row = (programType: string, issue: string, expiry: string | null = null) => ({ programType, issueDate: issue, expiryDate: expiry });

describe("ResusPass", () => {
  it("lists only provider certificates, one line per course, keeping the longest-lasting one", () => {
    const courses = resusPassCourses([
      row("paeds_resus_acls_provider", "2026-01-10", "2028-01-10"),
      row("paeds_resus_bls_provider", "2023-05-01", "2025-05-01"),
      row("paeds_resus_bls_provider", "2026-03-01", "2028-03-01"),
      row("bls_cognitive", "2026-03-01"),
      row("fellowship", "2026-03-01"),
      row("acls", "2026-03-01"),
    ], now);
    expect(courses.map((c) => c.course)).toEqual(["bls", "acls"]);
    expect(courses[0]).toMatchObject({ current: true, expiresAt: new Date("2028-03-01") });
  });

  it("marks an expired course and works out a missing expiry as two years", () => {
    expect(resusPassCourses([row("paeds_resus_pals_provider", "2024-01-01")], now)[0]).toMatchObject({ current: false, expiresAt: new Date("2026-01-01") });
  });

  it("shows phases as stamps", () => {
    expect(resusPassStamps([row("bls_cognitive", "2026-01-01"), row("paeds_resus_phase2", "2026-02-01"), row("paeds_resus_acls_phase3", "2026-02-01")])).toEqual([
      { course: "bls", phases: [true, true, false] },
      { course: "acls", phases: [false, false, true] },
    ]);
    expect(isPhaseRecord("acls_cognitive")).toBe(true);
    expect(isPhaseRecord("paeds_resus_bls_provider")).toBe(false);
    expect(isPhaseRecord("acls")).toBe(false);
  });
});
