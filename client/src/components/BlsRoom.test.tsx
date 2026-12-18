// @vitest-environment jsdom
import { describe, expect, it, afterEach } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { BlsRoom } from "./BlsRoom";
import { BLS_ACTION_LABELS, BLS_SCENARIOS } from "@shared/bls-simulation-world";
import { playBlsActions } from "@/test/bls-play";

afterEach(() => cleanup());
const id = "adult-witnessed-collapse" as const;

describe("BlsRoom decisions", () => {
  it("asks one question with a few options, not a menu of every action", () => {
    render(<BlsRoom scenarioId={id} />);
    const box = screen.getByTestId("bls-decision");
    expect(within(box).getByText("What do you do next?")).toBeTruthy();
    const options = within(box).getAllByRole("button");
    expect(options.length).toBeGreaterThanOrEqual(2);
    expect(options.length).toBeLessThanOrEqual(5);
    expect(options.length).toBeLessThan(Object.keys(BLS_ACTION_LABELS).length / 4);
    // The old grouped menu is gone.
    expect(screen.queryByText(/Airway and breathing/)).toBeNull();
  });

  it("includes at least one tempting wrong option, and the step's correct ones, without telling which", () => {
    render(<BlsRoom scenarioId={id} />);
    const def = BLS_SCENARIOS.find((s) => s.id === id)!;
    const correct = new Set(def.stages[0].needs.flatMap((n) => n.accepts.map((a) => BLS_ACTION_LABELS[a])));
    const shown = within(screen.getByTestId("bls-decision")).getAllByRole("button").map((b) => b.textContent ?? "");
    expect(shown.some((t) => correct.has(t))).toBe(true);
    expect(shown.some((t) => !correct.has(t))).toBe(true);
    expect(screen.getByTestId("bls-decision").querySelector("[data-correct]")).toBeNull();
  });

  it("can be played to the end, and tells the page the run when it is done", () => {
    let finished: { score: { passed: boolean } } | null = null;
    render(<BlsRoom scenarioId={id} onFinished={(r) => { finished = r as never; }} />);
    playBlsActions(["scene_safety", "check_responsive", "call_emergency", "send_for_aed", "check_breathing_pulse", "comp_adult", "ratio_30_2", "attach_aed", "aed_analyse", "deliver_shock", "resume_cpr", "hand_over_ems"], id);
    expect(finished?.score.passed).toBe(true);
    expect(screen.getByText(/^Passed: \d+%/)).toBeTruthy();
  });
});
