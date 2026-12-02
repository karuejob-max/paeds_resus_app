import { describe, expect, it } from "vitest";
import { patientProfile } from "./acls-patient-profile";
import { ADULT_ACLS_SCENARIOS } from "./adult-acls-simulation-world";

describe("ACLS patient profile", () => {
  it("is deterministic for a seed and varies across seeds", () => {
    expect(patientProfile("a", "pea")).toEqual(patientProfile("a", "pea"));
    const set = new Set(Array.from({ length: 40 }, (_, i) => patientProfile(`s${i}`, "pea").line));
    expect(set.size).toBeGreaterThan(10);
  });
  it("keeps every age adult and inside the scenario band", () => {
    for (const s of ADULT_ACLS_SCENARIOS) for (let i = 0; i < 50; i++) {
      const p = patientProfile(`x${i}`, s.id);
      expect(p.age).toBeGreaterThanOrEqual(18);
      expect(p.age).toBeLessThanOrEqual(80);
    }
    for (let i = 0; i < 50; i++) expect(patientProfile(`y${i}`, "tamponade-arrest").age).toBeLessThanOrEqual(45);
  });
});
