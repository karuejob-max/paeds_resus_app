/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const data = vi.hoisted(() => ({ runs: [] as any[], access: { locked: false } as any }));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    aclsReview: { publicStatus: { useQuery: () => ({ data: { total: 105, approved: 0, reviewers: [] } }) } },
    practiceLab: { getAclsHubRuns: { useQuery: () => ({ data: data.runs, isLoading: false }) }, aclsSimulationAccess: { useQuery: () => ({ data: data.access }) } },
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
  it("shows the Code Ready lock and starts nothing until the third step is paid", () => {
    data.access = { locked: true, message: "Next: KES 2,000 opens ACLS simulation practice, including self-paced scenarios and team sessions.", paidKes: 3000 };
    const onPlay = vi.fn(); const onMegacode = vi.fn();
    render(<AclsHubHome phase2Status={undefined as never} onPlay={onPlay} onMegacode={onMegacode} />);
    expect(screen.getByTestId("acls-sim-locked").textContent).toContain("KES 2,000 opens ACLS simulation practice");
    expect(screen.getByRole("link", { name: "Go to my Code Ready steps" }).getAttribute("href")).toBe("/code-ready/home");
    expect(screen.queryByRole("button", { name: /Start now/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Play today.s code/ })).toBeNull();
    expect(screen.queryByTestId("megacode-card")).toBeNull();
    expect(screen.queryByRole("tab", { name: /All cases/ })).toBeNull();
    data.access = { locked: false };
  });
});
