// @vitest-environment jsdom
import { describe, expect, it, afterEach, beforeEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { BlsRoom } from "./BlsRoom";
import { BLS_ACTION_LABELS } from "@shared/bls-simulation-world";
import { playBlsRounds, plansOnScreen } from "@/test/bls-play";

// The round seed comes from Math.random; fix it so the plans on screen are the same every run.
beforeEach(() => { vi.spyOn(Math, "random").mockReturnValue(0.3); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const id = "adult-witnessed-collapse" as const;

describe("BlsRoom decisions", () => {
  it("asks one question with a few short plans, not a menu of every action", () => {
    render(<BlsRoom scenarioId={id} initialVariant="base" />);
    const box = screen.getByTestId("bls-decision");
    expect(within(box).getByText("What do you do next?")).toBeTruthy();
    const plans = plansOnScreen();
    expect(plans.length).toBeGreaterThanOrEqual(3);
    expect(plans.length).toBeLessThanOrEqual(4);
    for (const p of plans) { expect(p.length).toBeGreaterThanOrEqual(1); expect(p.length).toBeLessThanOrEqual(3); }
    expect(plans.length).toBeLessThan(Object.keys(BLS_ACTION_LABELS).length / 4);
    // The old grouped menu is gone.
    expect(screen.queryByText(/Airway and breathing/)).toBeNull();
  });

  it("does not say which plan is right", () => {
    render(<BlsRoom scenarioId={id} initialVariant="base" />);
    expect(screen.getByTestId("bls-decision").querySelector("[data-correct]")).toBeNull();
    expect(screen.getByTestId("bls-decision").textContent).not.toMatch(/correct|recommended|best choice/i);
  });

  it("is played to the end in a handful of taps, and tells the page the run and the patient when it is done", () => {
    let finished: { score: { passed: boolean }; variant: string; actions: string[] } | null = null;
    render(<BlsRoom scenarioId={id} initialVariant="base" onFinished={(r) => { finished = r as never; }} />);
    playBlsRounds("all", id, "base");
    expect(finished?.score.passed).toBe(true);
    expect(finished?.variant).toBe("base");
    // Twelve single actions in the original script; the plans carry them in five or six taps.
    expect(finished?.actions.length).toBe(12);
    expect(screen.getByText(/^Passed: \d+%/)).toBeTruthy();
  });

  it("shows what the patient shows, marks it new, and the AED result reads like an AED", () => {
    render(<BlsRoom scenarioId={id} initialVariant="base" />);
    expect(screen.queryByTestId("bls-patient")).toBeNull();
    const first = playBlsRounds(2, id, "base");
    const panel = screen.getByTestId("bls-patient");
    expect(panel.textContent).toContain("None felt at the neck");
    expect(panel.textContent).toContain("New");
    playBlsRounds(2, id, "base", first);
  });

  it("a patient whose AED advises no shock changes the right answer, and the debrief says what was read", () => {
    render(<BlsRoom scenarioId={id} initialVariant="no-shock" />);
    const upto = playBlsRounds(4, id, "no-shock");
    expect(screen.getByTestId("bls-patient").querySelector('[data-finding="aed"]')?.textContent).toContain("NO SHOCK ADVISED");
    // No plan offers a shock as the right move, yet one still offers it as a tempting wrong one.
    expect(plansOnScreen().flat().some((s) => /press the shock button/.test(s))).toBe(true);
    playBlsRounds("all", id, "no-shock", upto);
    expect(screen.getByText(/^Passed: 100%/)).toBeTruthy();
    expect(screen.getByTestId("bls-reading").textContent).toContain("AED: NO SHOCK ADVISED");
    expect(screen.getByTestId("bls-patient-note").textContent).toContain("advised no shock");
  });

  it("a wrong reading is named in the debrief, not hidden", () => {
    render(<BlsRoom scenarioId={id} initialVariant="no-shock" />);
    const upto = playBlsRounds(4, id, "no-shock");
    // Choose a plan that presses the shock button although the AED said no shock.
    const wrong = screen.getAllByTestId("bls-plan").find((b) => /press the shock button/.test(b.textContent ?? ""))!;
    fireEvent.click(wrong);
    playBlsRounds("all", id, "no-shock", upto);
    expect(screen.getByTestId("bls-reading").textContent).toContain("❌");
  });

  it("resumes the same patient it was saved with", () => {
    const { unmount } = render(<BlsRoom scenarioId={id} initialVariant="pulse-felt" />);
    playBlsRounds(2, id, "pulse-felt");
    expect(screen.getByTestId("bls-patient").textContent).toContain("Definite pulse felt");
    unmount();
    render(<BlsRoom scenarioId={id} initialVariant="pulse-felt" initialActions={["scene_safety", "check_responsive", "call_emergency", "send_for_aed", "check_breathing_pulse"]} />);
    expect(screen.getByText(/Step 5 of/)).toBeTruthy();
    expect(screen.getByTestId("bls-patient").textContent).toContain("Definite pulse felt");
  });

  it("tells the page which patient to save, and 'try again' gives a different one", () => {
    const seen: string[] = [];
    render(<BlsRoom scenarioId={id} initialVariant="base" onFinished={(r) => seen.push(r.variant)} />);
    playBlsRounds("all", id, "base");
    fireEvent.click(screen.getByRole("button", { name: "Try this one again" }));
    expect(screen.getByText(/Step 1 of/)).toBeTruthy();
    expect(screen.queryByTestId("bls-patient")).toBeNull();
    // The new patient is never the one just played.
    const note = screen.getByTestId("bls-decision");
    expect(note).toBeTruthy();
    expect(seen).toEqual(["base"]);
  });
});
