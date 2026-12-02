/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const mock = vi.hoisted(() => ({ state: null as any, catalog: null as any }));
mock.catalog = { minPlayers: 2, roles: [{ role: "compressor_1", title: "Compressor 1", job: "x" }], scenarios: [{ id: "vf-pulseless-vt", title: "VF / pulseless VT" }] };
const mut = vi.hoisted(() => () => ({ useMutation: () => ({ mutate: () => undefined, mutateAsync: async () => undefined, isPending: false }) }));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ aclsDrills: { myProgress: { invalidate: vi.fn() } }, practiceLab: { getPhase2AutomationStatus: { invalidate: vi.fn() } } }),
    aclsTeam: { catalog: { useQuery: () => ({ data: mock.catalog }) }, state: { useQuery: () => ({ data: mock.state, error: null, isLoading: false }) }, create: mut(), join: mut(), start: mut(), answer: mut(), skip: mut() },
    aclsReview: { flagItem: mut() },
  },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { AclsTeamRoom } from "./AclsTeamRoom";

const base = { code: "ABC234", scenarioId: "vf-pulseless-vt", scenarioTitle: "VF / pulseless VT", isHost: true, myRole: "compressor_1", minPlayers: 2, step: 0, totalSteps: 7, leaderLine: null, appliedCommands: [], members: [{ role: "compressor_1", roleTitle: "Compressor 1", name: "Amina", you: true, needed: false, answered: false }], standIn: ["Scribe and timekeeper"], myQuestion: null, myAnswered: false, previous: [], results: null };

beforeAll(() => {
  (globalThis as any).requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(() => cb(0), 16) as unknown as number;
  (globalThis as any).cancelAnimationFrame = (id: number) => clearTimeout(id);
  try { sessionStorage.setItem("acls-team-code", "ABC234"); } catch { /* ignore */ }
});
afterEach(cleanup);

describe("AclsTeamRoom", () => {
  it("shows the code and waits for enough people in the lobby", () => {
    mock.state = { ...base, status: "lobby" };
    render(<AclsTeamRoom onClose={() => {}} />);
    expect(screen.getByLabelText("Room code").textContent).toBe("ABC234");
    expect(screen.getByText(/Waiting for 1 more/)).toBeTruthy();
  });
  it("shows the leader line, the monitor and my question while running", () => {
    mock.state = { ...base, status: "running", leaderLine: "Leader: 'Start compressions.'", members: [{ ...base.members[0], needed: true }, { role: "scribe", roleTitle: "Scribe", name: "Omar", you: false, needed: true, answered: false }], myQuestion: { itemId: "role-call:compressor_1:start_cpr", prompt: "What do you do?", options: ["A", "B", "C"] } };
    render(<AclsTeamRoom onClose={() => {}} />);
    expect(screen.getByText("Leader: 'Start compressions.'")).toBeTruthy();
    expect(screen.getByTestId("acls-live-monitor")).toBeTruthy();
    expect(screen.getByText("What do you do?")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^[ABC]$/ })).toHaveLength(3);
  });
  it("shows who it is waiting on once I have answered, with no answer key", () => {
    mock.state = { ...base, status: "running", leaderLine: "Leader: 'Start compressions.'", members: [{ ...base.members[0], needed: true, answered: true }, { role: "scribe", roleTitle: "Scribe", name: "Omar", you: false, needed: true, answered: false }] };
    render(<AclsTeamRoom onClose={() => {}} />);
    expect(screen.getByText(/Waiting for Omar/)).toBeTruthy();
  });
  it("shows results when the code is complete", () => {
    mock.state = { ...base, status: "done", results: [{ userId: 1, name: "Amina", roleTitle: "Compressor 1", role: "compressor_1", correct: 4, total: 4, passed: true }] };
    render(<AclsTeamRoom onClose={() => {}} />);
    expect(screen.getByText(/role cleared/)).toBeTruthy();
  });
});
