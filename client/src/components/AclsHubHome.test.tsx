/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const data = vi.hoisted(() => ({ runs: [] as any[] }));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    aclsReview: { publicStatus: { useQuery: () => ({ data: { total: 105, approved: 0, reviewers: [] } }) } },
    practiceLab: { getAclsHubRuns: { useQuery: () => ({ data: data.runs, isLoading: false }) } },
  },
}));
vi.mock("@/components/AclsRoleDrills", () => ({ AclsRoleDrills: () => <div data-testid="role-drills" /> }));
vi.mock("@/components/AclsTeamBoard", () => ({ AclsTeamBoard: () => <div data-testid="team-board" /> }));
vi.mock("@/components/AclsTeamRoom", () => ({ AclsTeamRoom: () => <div data-testid="team-room" /> }));
vi.mock("@/components/AclsFlagButton", () => ({ AclsFlagButton: () => <span /> }));

import { AclsHubHome } from "./AclsHubHome";
import { ADULT_ACLS_SCENARIOS } from "@shared/adult-acls-simulation-world";

afterEach(cleanup);

describe("AclsHubHome", () => {
  it("opens on one clear next step, with everything else behind tabs", () => {
    render(<AclsHubHome phase2Status={undefined as never} onPlay={() => {}} />);
    expect(screen.getByRole("tabpanel", { name: "Today" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Start now/ })).toHaveLength(1);
    expect(screen.queryByText("Slow heart that will not capture")).toBeNull();
    expect(screen.getAllByRole("tab")).toHaveLength(4);
  });
  it("offers a megacode when the hub can start one", () => {
    const start = vi.fn();
    render(<AclsHubHome phase2Status={undefined as never} onPlay={() => {}} onMegacode={start} />);
    screen.getByRole("button", { name: /Start a megacode/ }).click();
    expect(start).toHaveBeenCalledTimes(1);
  });
  it("shows every scenario in its room, including the special circumstances", async () => {
    render(<AclsHubHome phase2Status={undefined as never} onPlay={() => {}} />);
    screen.getByRole("tab", { name: /All cases/ }).click();
    expect(await screen.findByRole("region", { name: "Special Circumstances" })).toBeTruthy();
    expect(screen.getByText("Cardiac tamponade arrest")).toBeTruthy();
    expect(screen.getAllByText(/Not tried yet/).length).toBe(ADULT_ACLS_SCENARIOS.length);
    expect(screen.getByRole("tab", { name: `All cases (${ADULT_ACLS_SCENARIOS.length})` })).toBeTruthy();
  });
  it("opens the team room from the entry card", async () => {
    render(<AclsHubHome phase2Status={undefined as never} onPlay={() => {}} />);
    screen.getByRole("tab", { name: "Team" }).click();
    (await screen.findByTestId("acls-team-room-entry")).click();
    expect(await screen.findByTestId("team-room")).toBeTruthy();
  });
});
