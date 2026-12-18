import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculatePhase2AutomationStatus } from "@shared/phase2-automation";
import { BLS_ACTION_LABELS, BLS_WORLD_VERSION } from "@shared/bls-simulation-world";

const mutate = vi.fn();
let progressData: unknown;

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ blsPractice: { myProgress: { invalidate: vi.fn() } } }),
    blsPractice: {
      myProgress: { useQuery: () => ({ data: progressData }) },
      submitRun: { useMutation: () => ({ mutate, reset: vi.fn(), isPending: false, error: null }) },
    },
  },
}));

import BlsPractice from "./BlsPractice";

const attempt = (scenarioId: string) => ({ trackId: "bls_world", scenarioId, score: 100, passed: true, evidenceStatus: "review_required", criticalFailure: false, scenarioVersion: BLS_WORLD_VERSION });

describe("BLS simulations page", () => {
  beforeEach(() => { mutate.mockReset(); });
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
});
