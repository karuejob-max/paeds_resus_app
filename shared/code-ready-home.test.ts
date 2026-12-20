import { describe, it, expect } from "vitest";
import { unlockedFeatures } from "./code-ready-pricing";
import { homeAction, homeProgress } from "./code-ready-home";

const KEYS = ["bls-course", "bls-sims", "acls-course", "prework", "acls-sims", "hands-on", "bls-exam", "acls-exam"];
const steps = (doneCount: number) => KEYS.map((key, i) => ({ key, label: key, done: i < doneCount, href: `/${key}` }));
const at = (paidKes: number, hasTeam: boolean, doneCount: number) =>
  homeAction({ paidKes, features: unlockedFeatures(paidKes), hasTeam, steps: steps(doneCount) });

describe("Code Ready home", () => {
  it("asks for the first payment before anything else", () => {
    expect(at(0, false, 0)).toEqual({ kind: "pay" });
  });

  it("does not hold a solo learner back for a team", () => {
    expect(at(1000, false, 0)).toMatchObject({ kind: "step" });
  });

  it("points at the first unfinished step that payment has opened", () => {
    expect(at(1000, true, 1)).toMatchObject({ kind: "step", step: { key: "bls-sims" } });
  });

  it("asks for payment when the next step is still closed", () => {
    expect(at(1000, true, 2)).toEqual({ kind: "pay" });
    expect(at(5000, true, 5)).toEqual({ kind: "pay" });
  });

  it("moves to the hands-on day once the full fee is in", () => {
    expect(at(7000, true, 5)).toMatchObject({ kind: "step", step: { key: "hands-on" } });
    expect(at(7000, true, 8)).toEqual({ kind: "done" });
  });

  it("marks one current stage on the progress line", () => {
    const line = homeProgress({ hasTeam: true, steps: steps(2) });
    expect(line.map((s) => s.label)).toEqual(["Team", "BLS", "ACLS", "Simulations", "Hands-on day", "ResusPass"]);
    expect(line.filter((s) => s.done).map((s) => s.label)).toEqual(["Team", "BLS"]);
    expect(line.find((s) => s.current)?.label).toBe("ACLS");
  });
});
