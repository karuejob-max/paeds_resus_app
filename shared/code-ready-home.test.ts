import { describe, it, expect } from "vitest";
import { unlockedFeatures } from "./code-ready-pricing";
import { homeAction, homeProgress } from "./code-ready-home";

const KEYS = ["bls-course", "bls-sims", "acls-course", "prework", "acls-sims", "hands-on", "bls-exam", "acls-exam"];
const steps = (doneCount: number) => KEYS.map((key, i) => ({ key, label: key, done: i < doneCount, href: `/${key}` }));
const at = (paidKes: number, hasTeam: boolean, doneCount: number) =>
  homeAction({ paidKes, features: unlockedFeatures(paidKes), hasTeam, steps: steps(doneCount) });

describe("Code Ready home", () => {
  it("lets BLS-only learners progress without a team", () => {
    const blsSteps = [
      { key: "bls-course", label: "BLS coursework", done: true, href: "/bls" },
      { key: "bls-sims", label: "BLS simulations", done: false, href: "/sims" },
      { key: "hands-on", label: "BLS hands-on day", done: false, href: "/hands-on" },
      { key: "bls-exam", label: "BLS final exam", done: false, href: "/exam" },
    ];
    expect(homeAction({ pathway: "bls_only", paidKes: 5000, features: ["bls_coursework", "bls_simulations"], hasTeam: false, steps: blsSteps })).toMatchObject({ kind: "step", step: { key: "bls-sims" } });
    expect(homeProgress({ pathway: "bls_only", hasTeam: false, steps: blsSteps }).map((s) => s.label)).toEqual(["BLS coursework", "BLS simulations", "Hands-on and AHA BLS eCard"]);
  });

  it("asks for the first payment before anything else", () => {
    expect(at(0, false, 0)).toEqual({ kind: "pay" });
  });

  it("asks for a team once the first step is paid", () => {
    expect(at(1000, false, 0)).toEqual({ kind: "team" });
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
