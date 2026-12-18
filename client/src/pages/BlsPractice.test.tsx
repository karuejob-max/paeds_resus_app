import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculatePhase2AutomationStatus } from "@shared/phase2-automation";
import { BLS_ACTION_LABELS, BLS_WORLD_VERSION } from "@shared/bls-simulation-world";

const mutate = vi.fn();
let progressData: unknown;
let mutationOptions: { onSuccess?: (data?: unknown) => void | Promise<void> } = {};

vi.mock("wouter", async () => {
  const { createElement } = await import("react");
  return { Link: ({ href, children, className, ...rest }: { href: string; children?: unknown; className?: string; "data-testid"?: string }) => createElement("a", { href, className, "data-testid": rest["data-testid"] }, children as never) };
});

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ blsPractice: { myProgress: { invalidate: vi.fn() } } }),
    blsPractice: {
      myProgress: { useQuery: () => ({ data: progressData }) },
      submitRun: { useMutation: (opts: typeof mutationOptions) => { mutationOptions = opts ?? {}; return { mutate, reset: vi.fn(), isPending: false, error: null }; } },
    },
  },
}));

import BlsPractice from "./BlsPractice";

const attempt = (scenarioId: string) => ({ trackId: "bls_world", scenarioId, score: 100, passed: true, evidenceStatus: "review_required", criticalFailure: false, scenarioVersion: BLS_WORLD_VERSION });

describe("BLS simulations page", () => {
  beforeEach(() => { mutate.mockReset(); window.localStorage.clear(); });
  afterEach(() => cleanup());

  it("shows only the four required groups, each with its own situations, and no referral block", () => {
    progressData = { enrollmentId: 7, best: { "adult-witnessed-collapse": { attempts: 1, bestScore: 100 } }, phase2: calculatePhase2AutomationStatus("bls", [attempt("adult-witnessed-collapse")]) };
    render(<BlsPractice />);
    expect(screen.getByRole("heading", { name: "BLS simulations" })).toBeTruthy();
    expect(screen.getByText("1 of 4 groups cleared")).toBeTruthy();
    expect(screen.getByText("Adult cardiac arrest with an AED")).toBeTruthy();
    expect(screen.getByText("Choking in an adult and an infant")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^(Start|Again)$/ })).toHaveLength(8);
    expect(screen.queryByText(/Bring a colleague/i)).toBeNull();
    expect(screen.queryByText("Book hands-on session")).toBeNull();
  });

  it("offers hands-on booking once every group is cleared", () => {
    const all = ["adult-witnessed-collapse", "child-two-rescuer-arrest", "infant-lone-rescuer-arrest", "adult-choking", "infant-choking", "pregnant-woman-arrest", "opioid-overdose"].map(attempt);
    progressData = { enrollmentId: 7, best: {}, phase2: calculatePhase2AutomationStatus("bls", all) };
    render(<BlsPractice />);
    expect(screen.getByRole("link", { name: "Book hands-on session" }).getAttribute("href")).toBe("/aha-book-session");
  });

  it("saves a finished situation automatically, without a separate Save button", () => {
    progressData = { enrollmentId: 7, best: {}, phase2: calculatePhase2AutomationStatus("bls", []) };
    render(<BlsPractice />);
    fireEvent.click(screen.getAllByRole("button", { name: "Start" })[0]);
    const groupOf: Record<string, string> = {
      scene_safety: "Scene, response and help", check_responsive: "Scene, response and help", call_emergency: "Scene, response and help", send_for_aed: "Scene, response and help", check_breathing_pulse: "Scene, response and help",
      comp_adult: "Compressions", ratio_30_2: "Compressions", resume_cpr: "Compressions", attach_aed: "AED", aed_analyse: "AED", deliver_shock: "AED", hand_over_ems: "Medicine and handover",
    };
    for (const action of ["scene_safety", "check_responsive", "call_emergency", "send_for_aed", "check_breathing_pulse", "comp_adult", "ratio_30_2", "attach_aed", "aed_analyse", "deliver_shock", "resume_cpr", "hand_over_ems"] as const) {
      if (!screen.queryByRole("button", { name: BLS_ACTION_LABELS[action] })) fireEvent.click(screen.getByText((_, el) => el?.getAttribute("data-slot") === "card-title" && el.textContent?.trim().slice(2) === groupOf[action]));
      fireEvent.click(screen.getByRole("button", { name: BLS_ACTION_LABELS[action] }));
    }
    expect(screen.getByText(/^Passed: \d+%/)).toBeTruthy();
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0][0]).toMatchObject({ enrollmentId: 7, scenarioId: "adult-witnessed-collapse" });
    expect(screen.queryByRole("button", { name: "Save this attempt" })).toBeNull();
  });

  const playUntil = (actions: readonly string[]) => {
    const groupOf: Record<string, string> = {
      scene_safety: "Scene, response and help", check_responsive: "Scene, response and help", call_emergency: "Scene, response and help", send_for_aed: "Scene, response and help", check_breathing_pulse: "Scene, response and help",
      comp_adult: "Compressions", ratio_30_2: "Compressions", resume_cpr: "Compressions", attach_aed: "AED", aed_analyse: "AED", deliver_shock: "AED", hand_over_ems: "Medicine and handover",
    };
    for (const action of actions as readonly (keyof typeof BLS_ACTION_LABELS)[]) {
      if (!screen.queryByRole("button", { name: BLS_ACTION_LABELS[action] })) fireEvent.click(screen.getByText((_, el) => el?.getAttribute("data-slot") === "card-title" && el.textContent?.trim().slice(2) === groupOf[action]));
      fireEvent.click(screen.getByRole("button", { name: BLS_ACTION_LABELS[action] }));
    }
  };

  it("offers the next situation that still counts, in one tap, like the ACLS hub", () => {
    progressData = { enrollmentId: 7, best: { "adult-witnessed-collapse": { attempts: 1, bestScore: 100, cleared: true } }, phase2: calculatePhase2AutomationStatus("bls", [attempt("adult-witnessed-collapse")]) };
    render(<BlsPractice />);
    const card = screen.getByTestId("bls-next");
    expect(card.textContent).toContain("Next for Phase 2");
    expect(card.textContent).toContain("Child collapses");
    fireEvent.click(screen.getByRole("button", { name: "Start now" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/child/i);
  });

  it("says which situations are cleared and which are only attempted", () => {
    progressData = { enrollmentId: 7, best: { "adult-witnessed-collapse": { attempts: 1, bestScore: 100, cleared: true }, "child-two-rescuer-arrest": { attempts: 2, bestScore: 90, cleared: false } }, phase2: calculatePhase2AutomationStatus("bls", [attempt("adult-witnessed-collapse")]) };
    render(<BlsPractice />);
    expect(screen.getByText("Cleared, best 100%")).toBeTruthy();
    expect(screen.getByText("Best 90%, not cleared yet")).toBeTruthy();
  });

  it("keeps the learner's place when they leave an unfinished situation, and resumes it", () => {
    progressData = { enrollmentId: 7, best: {}, phase2: calculatePhase2AutomationStatus("bls", []) };
    const { unmount } = render(<BlsPractice />);
    fireEvent.click(screen.getAllByRole("button", { name: "Start" })[0]);
    playUntil(["scene_safety", "check_responsive"]);
    fireEvent.click(screen.getAllByRole("button", { name: "Back to BLS simulations" })[0]);
    expect(screen.getByTestId("bls-resume").textContent).toContain("2 actions taken so far");
    unmount();

    // A fresh visit (new page load) still offers the same place.
    render(<BlsPractice />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Adult collapses at a market");
    expect(screen.getByText(/Step 3 of/)).toBeTruthy();
    expect(screen.getByText(/Your place is saved/)).toBeTruthy();
  });

  it("lets the learner discard a saved place", () => {
    progressData = { enrollmentId: 7, best: {}, phase2: calculatePhase2AutomationStatus("bls", []) };
    render(<BlsPractice />);
    fireEvent.click(screen.getAllByRole("button", { name: "Start" })[0]);
    playUntil(["scene_safety"]);
    fireEvent.click(screen.getAllByRole("button", { name: "Back to BLS simulations" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByTestId("bls-resume")).toBeNull();
    expect(window.localStorage.getItem("bls-practice-resume:7")).toBeNull();
  });

  it("does not keep a finished situation as a place to resume, and moves on to the next one", async () => {
    progressData = { enrollmentId: 7, best: {}, phase2: calculatePhase2AutomationStatus("bls", []) };
    render(<BlsPractice />);
    fireEvent.click(screen.getAllByRole("button", { name: "Start" })[0]);
    playUntil(["scene_safety", "check_responsive", "call_emergency", "send_for_aed", "check_breathing_pulse", "comp_adult", "ratio_30_2", "attach_aed", "aed_analyse", "deliver_shock", "resume_cpr", "hand_over_ems"]);
    expect(window.localStorage.getItem("bls-practice-resume:7")).toBeNull();
    // Not offered until the save has gone through, so "next" already knows this run counted.
    expect(screen.queryByRole("button", { name: "Next situation" })).toBeNull();
    await act(async () => { await mutationOptions.onSuccess?.(); });
    fireEvent.click(screen.getByRole("button", { name: "Next situation" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/child/i);
  });

  const FULL_RUN = ["scene_safety", "check_responsive", "call_emergency", "send_for_aed", "check_breathing_pulse", "comp_adult", "ratio_30_2", "attach_aed", "aed_analyse", "deliver_shock", "resume_cpr", "hand_over_ems"];
  const allDone = ["adult-witnessed-collapse", "child-two-rescuer-arrest", "infant-lone-rescuer-arrest", "adult-choking", "infant-choking", "pregnant-woman-arrest", "opioid-overdose"].map(attempt);

  it("sends a Code Ready learner on to ACLS, not to hands-on booking, once every group is cleared", () => {
    progressData = { enrollmentId: 7, best: {}, phase2: calculatePhase2AutomationStatus("bls", allDone), codeReady: { nextStep: "Next: KES 2,000 opens ACLS with your team." } };
    render(<BlsPractice />);
    expect(screen.queryByText("Book hands-on session")).toBeNull();
    expect(screen.getByRole("link", { name: "Continue my Code Ready steps" }).getAttribute("href")).toBe("/code-ready/home");
    expect(screen.getByText("Next: KES 2,000 opens ACLS with your team.")).toBeTruthy();
    expect(screen.getByText(/hands-on day comes at the end of Code Ready/)).toBeTruthy();
  });

  it("keeps hands-on booking for AHA-direct learners", () => {
    progressData = { enrollmentId: 7, best: {}, phase2: calculatePhase2AutomationStatus("bls", allDone), codeReady: null };
    render(<BlsPractice />);
    expect(screen.getByRole("link", { name: "Book hands-on session" }).getAttribute("href")).toBe("/aha-book-session");
    expect(screen.queryByRole("link", { name: "Continue my Code Ready steps" })).toBeNull();
  });

  it("after a saved pass, offers to share a beat-my-score link, and only then", async () => {
    progressData = { enrollmentId: 7, best: {}, phase2: calculatePhase2AutomationStatus("bls", []), codeReady: null };
    render(<BlsPractice />);
    fireEvent.click(screen.getAllByRole("button", { name: "Start" })[0]);
    playUntil(FULL_RUN);
    expect(screen.queryByTestId("run-my-code")).toBeNull();
    await act(async () => { await mutationOptions.onSuccess?.({ challengePath: "/bls-challenge/b1.x?ref=abc" }); });
    expect(screen.getByTestId("run-my-code").textContent).toContain("Beat my score");
    expect(screen.getByRole("button", { name: "Challenge on WhatsApp" })).toBeTruthy();
  });

  it("opens a situation straight from a link (?situation=)", () => {
    window.history.pushState({}, "", "/bls-practice?situation=adult-choking");
    progressData = { enrollmentId: 7, best: {}, phase2: calculatePhase2AutomationStatus("bls", []), codeReady: null };
    render(<BlsPractice />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/chok/i);
    window.history.pushState({}, "", "/");
  });

  it("ignores an unknown ?situation= and shows the list", () => {
    window.history.pushState({}, "", "/bls-practice?situation=nope");
    progressData = { enrollmentId: 7, best: {}, phase2: calculatePhase2AutomationStatus("bls", []), codeReady: null };
    render(<BlsPractice />);
    expect(screen.getByRole("heading", { name: "BLS simulations" })).toBeTruthy();
    window.history.pushState({}, "", "/");
  });

  it("pitches the share link as team-building for a Code Ready learner, but not for AHA-direct", async () => {
    progressData = { enrollmentId: 7, best: {}, phase2: calculatePhase2AutomationStatus("bls", []), codeReady: { nextStep: null } };
    render(<BlsPractice />);
    fireEvent.click(screen.getAllByRole("button", { name: "Start" })[0]);
    playUntil(FULL_RUN);
    await act(async () => { await mutationOptions.onSuccess?.({ challengePath: "/bls-challenge/b1.x?ref=abc" }); });
    expect(screen.getByTestId("run-my-code").textContent).toContain("building your team");
    cleanup();
    progressData = { enrollmentId: 7, best: {}, phase2: calculatePhase2AutomationStatus("bls", []), codeReady: null };
    render(<BlsPractice />);
    fireEvent.click(screen.getAllByRole("button", { name: "Start" })[0]);
    playUntil(FULL_RUN);
    await act(async () => { await mutationOptions.onSuccess?.({ challengePath: "/bls-challenge/b1.x?ref=abc" }); });
    expect(screen.getByTestId("run-my-code").textContent).not.toContain("building your team");
  });

  it("links a Code Ready learner to the ward board, and nobody else", () => {
    progressData = { enrollmentId: 7, best: {}, phase2: calculatePhase2AutomationStatus("bls", []), codeReady: { nextStep: null } };
    render(<BlsPractice />);
    expect(screen.getByTestId("bls-ward-board-link").getAttribute("href")).toBe("/code-ready/board");
    cleanup();
    progressData = { enrollmentId: 7, best: {}, phase2: calculatePhase2AutomationStatus("bls", []), codeReady: null };
    render(<BlsPractice />);
    expect(screen.queryByTestId("bls-ward-board-link")).toBeNull();
  });
});
