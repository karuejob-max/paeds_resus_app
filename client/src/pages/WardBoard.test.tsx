// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { buildWardBoard } from "@shared/ward-board";
import { boardTracks } from "@shared/ward-board-tracks";

let data: any = null;
vi.mock("@/lib/trpc", () => ({ trpc: { wardBoard: { mine: { useQuery: () => ({ data, isLoading: false }) } } } }));
vi.mock("wouter", () => ({ Link: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import WardBoard, { inviteMessage } from "./WardBoard";

afterEach(() => cleanup());
const members = [{ userId: 1, firstName: "Amina", isYou: true }, { userId: 2, firstName: "Brian", isYou: false }];
const bls = boardTracks[0];
const first = bls.scenarios[0].id;
const attempt = (userId: number, scenarioId: string, score: number) => ({ userId, trackId: "bls_world", scenarioId, score, passed: score >= 70, criticalFailure: false, scenarioVersion: bls.currentVersion ?? null, createdAtMs: Date.now() - 1000 });
const make = (seatsLeft: number) => ({
  team: { name: "Amina's team", code: "ABCD2345", memberCount: 2, seatsLeft, fillLine: "Your team has 2." },
  headline: "Amina's team has cleared 1 of 3 situations.",
  board: buildWardBoard({ tracks: boardTracks, members, nowMs: Date.now(), attempts: [attempt(1, first, 90), attempt(2, first, 40)] }),
  inviteCode: "xyz123",
});

describe("WardBoard", () => {
  it("shows the headline, the next situation, first names only, and who cleared what", () => {
    data = make(6);
    render(<WardBoard />);
    expect(screen.getByTestId("ward-headline").textContent).toContain("cleared 1 of 3");
    expect(screen.getByTestId("ward-next").textContent).toContain("Next for the team");
    const row = screen.getByTestId(`ward-situation-${first}`).textContent ?? "";
    expect(row).toContain("Amina: 90% cleared");
    expect(row).toContain("Brian: 40%");
    expect(row).toContain("Cleared by 1");
    expect(screen.getByTestId("ward-members").textContent).toContain("Amina (you)");
  });
  it("offers an invite link that carries the learner's code while seats are left, and hides it when full", () => {
    data = make(6);
    const { unmount } = render(<WardBoard />);
    expect(screen.getByTestId("ward-invite").textContent).toContain("unless they already have one");
    unmount();
    data = make(0);
    render(<WardBoard />);
    expect(screen.queryByTestId("ward-invite")).toBeNull();
  });
  it("tells someone with no team how to get one", () => {
    data = null;
    render(<WardBoard />);
    expect(screen.getByTestId("ward-board-empty").textContent).toContain("not in a team yet");
  });
  it("words the invite plainly", () => {
    expect(inviteMessage("Amina's team", "https://x/code-ready?ref=abc")).toContain("https://x/code-ready?ref=abc");
  });
});
