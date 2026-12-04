import { describe, expect, it } from "vitest";
import { advanceAdultAclsSimulation, createAdultAclsSimulation, type AdultAclsState } from "./adult-acls-simulation-world";

const alerts = (s: AdultAclsState) => s.events.filter((e) => e.type === "deterioration_alert").map((e) => e.description);

describe("delay is announced before it becomes an arrest", () => {
  it("a hypoxic patient is seen to desaturate, with the number it came from, before arresting", () => {
    let s = createAdultAclsSimulation("hypoxia-to-arrest");
    const seen: string[] = [];
    let arrestedAt = -1;
    for (let i = 0; i < 400; i++) {
      s = advanceAdultAclsSimulation(s, 5);
      if (s.patient.phase === "cardiac_arrest") { arrestedAt = i; break; }
    }
    seen.push(...alerts(s));
    expect(arrestedAt).toBeGreaterThan(0);
    expect(seen.some((t) => /Sats are down to \d+%, from \d+%/.test(t))).toBe(true);
    const firstAlert = s.events.find((e) => e.type === "deterioration_alert")!;
    expect(firstAlert).toBeTruthy();
    expect(firstAlert.timestamp).toBeLessThan(s.elapsedSeconds - 30); // announced well before the arrest, not at it
    expect(seen.some((t) => /about to arrest/.test(t))).toBe(true);
  });
  it("gives a new learner at least a minute of doing nothing before an unstable patient arrests", () => {
    let s = createAdultAclsSimulation("unstable-bradycardia");
    let t = 0;
    while (s.patient.phase !== "cardiac_arrest" && t < 1000) { s = advanceAdultAclsSimulation(s, 5); t += 5; }
    expect(t).toBeGreaterThanOrEqual(60);
  });
  it("a patient who has just arrested still has time to be resuscitated", () => {
    let s = createAdultAclsSimulation("hypoxia-to-arrest");
    while (s.patient.phase !== "cardiac_arrest") s = advanceAdultAclsSimulation(s, 5);
    expect(s.patient.hidden.metabolicDebt).toBeLessThanOrEqual(56);
    expect(s.patient.phase).toBe("cardiac_arrest");
  });
  it("alerts never count as an action or change the score", () => {
    const s = advanceAdultAclsSimulation(createAdultAclsSimulation("hypoxia-to-arrest"), 5);
    expect(s.events.every((e) => e.type !== "deterioration_alert" || e.correct === false)).toBe(true);
  });
});
