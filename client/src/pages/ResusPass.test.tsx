import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { trpc } from "@/lib/trpc";
import ResusPass, { ResusPassCheck } from "./ResusPass";

const code = "a".repeat(32);
vi.mock("@/lib/trpc", () => ({ trpc: { resusPass: { mine: { useQuery: vi.fn() }, check: { useQuery: vi.fn() } } } }));
vi.mock("@/hooks/usePageMeta", () => ({ usePageMeta: () => {} }));
vi.mock("wouter", () => ({ useRoute: () => [true, { code: "a".repeat(32) }] }));

const course = { course: "bls", label: "Basic Life Support (BLS)", issuedAt: new Date("2026-01-01"), expiresAt: new Date("2028-01-01T09:00:00Z"), current: true };

describe("ResusPass pages", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the holder their courses, QR link wording and gate passes", () => {
    vi.mocked(trpc.resusPass.mine.useQuery).mockReturnValue({ isLoading: false, error: null, data: { courses: [course], stamps: [{ course: "acls", phases: [true, false, false] }], code } } as never);
    render(<ResusPass />);
    expect(screen.getByText("Basic Life Support (BLS)")).toBeTruthy();
    expect(screen.getByText("Copy link")).toBeTruthy();
    expect(screen.getByText("Phase 1 passed")).toBeTruthy();
    expect(screen.getByText(/It is not an AHA card/)).toBeTruthy();
  });

  it("tells a checker the name and dates, or that nothing was found", () => {
    vi.mocked(trpc.resusPass.check.useQuery).mockReturnValue({ isLoading: false, error: null, data: { found: true, name: "Test Nurse", courses: [course], checkedAt: new Date() } } as never);
    const first = render(<ResusPassCheck />);
    expect(screen.getByText("Test Nurse")).toBeTruthy();
    expect(screen.getAllByText(/1 January 2028/).length).toBeGreaterThan(0);
    first.unmount();
    vi.mocked(trpc.resusPass.check.useQuery).mockReturnValue({ isLoading: false, error: null, data: { found: false } } as never);
    render(<ResusPassCheck />);
    expect(screen.getByText("ResusPass not found")).toBeTruthy();
  });
});
