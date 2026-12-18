// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

let claim: any = null;
vi.mock("@/lib/trpc", () => ({ trpc: { challenge: { verify: { useQuery: () => ({ data: claim, isLoading: false }) }, recordAclsAttempt: { useMutation: () => ({ mutate: vi.fn() }) } } } }));
vi.mock("wouter", () => ({ Link: ({ href, children }: any) => <a href={href}>{children}</a> }));
vi.mock("@/components/AclsSystematicGuide", () => ({ AclsSystematicGuide: () => null }));
vi.mock("@/components/AclsLiveMonitor", () => ({ AclsLiveMonitor: () => null }));
vi.mock("@/components/AdultAclsSimulationRoom", () => ({ COMMANDS: [] }));
import Challenge from "./Challenge";

afterEach(() => { cleanup(); window.history.pushState({}, "", "/"); });
const base = { scenarioId: "x", title: "t", score: 80, seconds: 120 };

describe("ACLS challenge link", () => {
  it("says it is a team invite, what happens if the visitor already has a team, and that the sharer is told, when the sharer is on Code Ready and the link has an invite code", () => {
    window.history.pushState({}, "", "/challenge/t?ref=abc123");
    claim = { ...base, sharerOnCodeReady: true };
    render(<Challenge token="t" />);
    expect(screen.getByTestId("challenge-team").textContent).toContain("if you already are, nothing about your team changes");
    expect(screen.getByTestId("challenge-told").textContent).toContain("Your name and your score are not shared");
  });
  it("stays plain when the sharer is not on Code Ready and there is no invite code", () => {
    claim = { ...base, sharerOnCodeReady: false };
    render(<Challenge token="t" />);
    expect(screen.queryByTestId("challenge-team")).toBeNull();
    expect(screen.queryByTestId("challenge-told")).toBeNull();
    expect(screen.getByTestId("challenge-start")).toBeTruthy();
  });
});
