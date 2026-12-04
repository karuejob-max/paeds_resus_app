import { describe, expect, it } from "vitest";
import { ADULT_ACLS_SCENARIOS, derivePatient } from "./adult-acls-simulation-world";

/** The vitals on the first screen must be the vitals the patient model produces, or the first update looks like a sudden change. */
describe("ACLS starting vitals match the patient model", () => {
  it.each(ADULT_ACLS_SCENARIOS.map((s) => s.id))("%s", (id) => {
    const s = ADULT_ACLS_SCENARIOS.find((x) => x.id === id)!;
    const d = derivePatient(structuredClone(s.initial));
    expect(s.initial.spo2).toBe(d.spo2);
    expect(s.initial.systolicBp).toBe(d.systolicBp);
    expect(s.initial.diastolicBp).toBe(d.diastolicBp);
    expect(s.initial.heartRate).toBe(d.heartRate);
  });
});
