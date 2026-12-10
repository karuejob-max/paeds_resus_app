import { describe, expect, it } from "vitest";
import { airwayOfferedFromCycle, arrestCycle, causeFocus, isShockable } from "./acls-code-cycle";
import { createAdultAclsSimulation, reduceAdultAclsSimulation } from "./adult-acls-simulation-world";

describe("arrest cycles", () => {
  it("counts a new cycle for each resume", () => {
    expect(arrestCycle([])).toBe(1);
    expect(arrestCycle([{ type: "cpr_resumed", code: "cpr.resumed" }, { type: "cpr", code: "cpr" }, { type: "cpr_resumed", code: "cpr.resumed" }])).toBe(3);
  });
  it("offers the airway after the first shock (shockable) or the second check (non-shockable)", () => {
    expect(airwayOfferedFromCycle(true)).toBe(2);
    expect(airwayOfferedFromCycle(false)).toBe(3);
    expect(isShockable("ventricular_fibrillation")).toBe(true);
    expect(isShockable("asystole")).toBe(false);
  });
  it("spreads the H's and T's across cycles, then offers everything", () => {
    expect(causeFocus(1)).toBeNull();
    expect(causeFocus(2)?.targets).toEqual(["airway_history", "bleeding"]);
    expect(causeFocus(3)?.targets).toContain("neck_veins");
    expect(causeFocus(5)?.targets.length).toBe(5);
  });
  it("resume_cpr is an optional, harmless command", () => {
    let s = createAdultAclsSimulation("vf-pulseless-vt", "team_leader", "standard");
    s = reduceAdultAclsSimulation(s, { type: "start_cpr" });
    s = reduceAdultAclsSimulation(s, { type: "resume_cpr" });
    expect(s.events.at(-1)?.type).toBe("cpr_resumed");
    expect(s.criticalFailures.length).toBe(0);
    const calm = createAdultAclsSimulation("unstable-bradycardia", "team_leader", "standard");
    expect(reduceAdultAclsSimulation(calm, { type: "resume_cpr" }).events.at(-1)?.type).toBe("not_done");
  });
});
