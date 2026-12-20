// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("wouter", () => ({ useRoute: () => [true, { code: "ABC123" }] }));
const query = vi.fn();
vi.mock("@/lib/trpc", () => ({ trpc: { codeReady: { publicReadiness: { useQuery: (...a: unknown[]) => query(...a) } } } }));

import CodeReadyTeamCheck from "./CodeReadyTeamCheck";

describe("CodeReadyTeamCheck", () => {
  it("says a current team is Code Ready, with first names only", () => {
    query.mockReturnValue({ isLoading: false, data: { teamName: "Ward 5B", place: "Test Hospital", ready: true, lapsed: false, validUntilMs: Date.UTC(2027, 2, 1), checks: [{ label: "At least 4 on the team", done: true }], firstNames: ["Wanjiru", "Otieno"] } });
    render(<CodeReadyTeamCheck />);
    expect(screen.getByText(/Ward 5B: Code Ready/)).toBeTruthy();
    expect(screen.getByText("Team: Wanjiru, Otieno")).toBeTruthy();
    expect(screen.getByText(/not checked by Paeds Resus/)).toBeTruthy();
  });
  it("says a lapsed team has lapsed", () => {
    query.mockReturnValue({ isLoading: false, data: { teamName: "Ward 5B", place: null, ready: false, lapsed: true, validUntilMs: 1, checks: [], firstNames: [] } });
    render(<CodeReadyTeamCheck />);
    expect(screen.getByText(/Code Ready has lapsed/)).toBeTruthy();
  });
  it("handles an unknown team", () => {
    query.mockReturnValue({ isLoading: false, data: null });
    render(<CodeReadyTeamCheck />);
    expect(screen.getByText("We could not find that team.")).toBeTruthy();
  });
});
