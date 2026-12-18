import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BLS_ACTION_LABELS } from "@shared/bls-simulation-world";

let claim: unknown;
const mutate = vi.fn();
const tell = vi.fn();
vi.mock("wouter", async () => {
  const { createElement } = await import("react");
  return { Link: ({ href, children }: { href: string; children?: unknown }) => createElement("a", { href }, children as never) };
});
vi.mock("@/lib/trpc", () => ({ trpc: { challenge: { verifyBls: { useQuery: () => ({ data: claim, isLoading: false }) }, recordBlsAttempt: { useMutation: () => ({ mutate: tell }) } }, blsPractice: { submitRun: { useMutation: () => ({ mutate }) } } } }));

import BlsChallenge from "./BlsChallenge";

afterEach(() => { cleanup(); mutate.mockReset(); tell.mockReset(); });

const GROUP: Record<string, string> = {
  scene_safety: "Scene, response and help", check_responsive: "Scene, response and help", call_emergency: "Scene, response and help", send_for_aed: "Scene, response and help", check_breathing_pulse: "Scene, response and help",
  comp_adult: "Compressions", ratio_30_2: "Compressions", resume_cpr: "Compressions", attach_aed: "AED", aed_analyse: "AED", deliver_shock: "AED", hand_over_ems: "Medicine and handover",
};
const play = (actions: readonly string[]) => {
  for (const a of actions as readonly (keyof typeof BLS_ACTION_LABELS)[]) {
    if (!screen.queryByRole("button", { name: BLS_ACTION_LABELS[a] })) fireEvent.click(screen.getByText((_, el) => el?.getAttribute("data-slot") === "card-title" && el.textContent?.trim().slice(2) === GROUP[a]));
    fireEvent.click(screen.getByRole("button", { name: BLS_ACTION_LABELS[a] }));
  }
};
const FULL = ["scene_safety", "check_responsive", "call_emergency", "send_for_aed", "check_breathing_pulse", "comp_adult", "ratio_30_2", "attach_aed", "aed_analyse", "deliver_shock", "resume_cpr", "hand_over_ems"];

describe("BLS beat-my-score page (no account)", () => {
  it("says the link is not valid when the token does not verify", () => {
    claim = null;
    render(<BlsChallenge token="bad" />);
    expect(screen.getByText("This challenge link is not valid")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Create a free account" })).toBeTruthy();
  });

  it("shows the colleague's score without naming the situation, then plays it with nothing saved", async () => {
    claim = { scenarioId: "adult-witnessed-collapse", title: "Adult collapses at a market (AED nearby)", score: 60 };
    render(<BlsChallenge token="t" />);
    expect(screen.getByTestId("bls-challenge-start").textContent).toContain("60%");
    expect(screen.getByTestId("bls-challenge-start").textContent).not.toMatch(/market/i);
    fireEvent.click(screen.getByRole("button", { name: "Start the challenge" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Adult collapses at a market");
    play(FULL);
    expect(screen.getByTestId("bls-challenge-result").textContent).toContain("You beat the challenge: 100% to 60%.");
    expect(screen.getByRole("link", { name: "Create a free account to save your results" }).getAttribute("href")).toBe("/register");
    expect(mutate).not.toHaveBeenCalled();
  });

  it("is honest when the colleague's score is higher, and Try again restarts the situation", () => {
    claim = { scenarioId: "adult-witnessed-collapse", title: "x", score: 100 };
    render(<BlsChallenge token="t" />);
    fireEvent.click(screen.getByRole("button", { name: "Start the challenge" }));
    play(FULL);
    expect(screen.getByTestId("bls-challenge-result").textContent).toContain("You matched the challenge: 100% each.");
    fireEvent.click(screen.getByRole("button", { name: "Try this one again" }));
    expect(screen.queryByTestId("bls-challenge-result")).toBeNull();
    expect(screen.getByText(/Step 1 of/)).toBeTruthy();
  });

  it("talks about the team, and keeps the invite code through sign-up, when the sharer is on Code Ready", () => {
    window.history.pushState({}, "", "/bls-challenge/t?ref=abc123");
    claim = { scenarioId: "adult-witnessed-collapse", title: "x", score: 60, sharerOnCodeReady: true };
    render(<BlsChallenge token="t" />);
    expect(screen.getByTestId("bls-challenge-team").textContent).toContain("getting their team Code Ready");
    fireEvent.click(screen.getByRole("button", { name: "Start the challenge" }));
    play(FULL);
    expect(screen.getByRole("link", { name: "Create a free account and join your colleague" }).getAttribute("href")).toBe("/register?ref=abc123");
    expect(screen.getByRole("link", { name: "See how Code Ready works" }).getAttribute("href")).toBe("/code-ready");
    window.history.pushState({}, "", "/");
  });

  it("keeps the plain wording when the sharer is not on Code Ready", () => {
    claim = { scenarioId: "adult-witnessed-collapse", title: "x", score: 60, sharerOnCodeReady: false };
    render(<BlsChallenge token="t" />);
    expect(screen.queryByTestId("bls-challenge-team")).toBeNull();
  });

  it("tells the sharer, once the visitor finishes, only when the link carries an invite code", () => {
    window.history.pushState({}, "", "/bls-challenge/t?ref=abc123");
    claim = { scenarioId: "adult-witnessed-collapse", title: "x", score: 60 };
    render(<BlsChallenge token="t" />);
    expect(screen.getByTestId("bls-challenge-told").textContent).toContain("Your name is not shared");
    fireEvent.click(screen.getByRole("button", { name: "Start the challenge" }));
    expect(tell).not.toHaveBeenCalled();
    play(FULL);
    expect(tell).toHaveBeenCalledTimes(1);
    expect(tell.mock.calls[0][0]).toMatchObject({ token: "t", ref: "abc123", actions: FULL });
    window.history.pushState({}, "", "/");
  });

  it("says nothing about telling anyone, and tells no one, without an invite code", () => {
    claim = { scenarioId: "adult-witnessed-collapse", title: "x", score: 60 };
    render(<BlsChallenge token="t" />);
    expect(screen.queryByTestId("bls-challenge-told")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Start the challenge" }));
    play(FULL);
    expect(tell).not.toHaveBeenCalled();
  });
});
