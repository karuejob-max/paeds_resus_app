/** @vitest-environment jsdom */
/** The Code Ready home and public page: hidden until opened, and one next action first. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { trpc } from "@/lib/trpc";
import CodeReadyHome from "./CodeReadyHome";
import CodeReadyLanding from "./CodeReadyLanding";

vi.mock("@/components/CodeReadyAddOns", () => ({ CodeReadyAddOns: () => null }));
vi.mock("@/components/CodeReadyHandsOn", () => ({ CodeReadyStepsCard: () => null, CodeReadyHandsOnCard: () => null }));
vi.mock("@/components/CodeReadySwitchCard", () => ({ CodeReadySwitchCard: () => <p>switch card</p> }));
vi.mock("@/components/CodeReadyPayCard", () => ({ CodeReadyPayCard: ({ nextStepText }: { nextStepText: string }) => <p>{nextStepText}</p> }));
vi.mock("@/pages/NotFound", () => ({ default: () => <p>not found</p> }));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ codeReady: { me: { invalidate: vi.fn() }, mySteps: { invalidate: vi.fn() } } }),
    codeReady: {
      pagesOpen: { useQuery: vi.fn() },
      inviter: { useQuery: vi.fn(() => ({ data: undefined })) },
      me: { useQuery: vi.fn() },
      mySteps: { useQuery: vi.fn(() => ({ data: [], isLoading: false })) },
      switchOffer: { useQuery: vi.fn() },
      choosePathway: { useMutation: vi.fn(() => ({ mutate: vi.fn(), isPending: false, error: null })) },
    },
  },
}));

const set = (fn: unknown, data: unknown) => vi.mocked(fn as () => unknown).mockReturnValue({ data, isLoading: false } as never);
const me = { enrolled: true, pathway: "code_ready", totalKes: 7000, paidKes: 0, features: [], nextStep: "KES 1,000 starts your BLS.", team: null, teamLine: null, legacy: null };

describe("Code Ready pages", () => {
  beforeEach(() => {
    set(trpc.codeReady.pagesOpen.useQuery, { open: true });
    set(trpc.codeReady.me.useQuery, me);
    set(trpc.codeReady.switchOffer.useQuery, null);
  });
  afterEach(cleanup);

  it("shows nothing to the public until the pages are opened", () => {
    set(trpc.codeReady.pagesOpen.useQuery, { open: false });
    render(<><CodeReadyLanding /><CodeReadyHome /></>);
    expect(screen.getAllByText("not found")).toHaveLength(2);
  });

  it("puts the first payment first for a new learner", () => {
    render(<CodeReadyHome />);
    expect(screen.getByText("KES 1,000 starts your BLS.")).toBeTruthy();
    expect(document.body.textContent).not.toContain("7,000");
  });

  it("keeps the next required payment visible after the first payment", () => {
    set(trpc.codeReady.me.useQuery, { ...me, paidKes: 1_000, nextStep: "Next: KES 2,000 opens ACLS with your team." });
    render(<CodeReadyHome />);
    expect(screen.getByText("Next: KES 2,000 opens ACLS with your team.")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Your next required payment" })).toBeTruthy();
  });

  it("puts the next action before the secondary dashboard sections", () => {
    render(<CodeReadyHome />);
    const next = screen.getByTestId("next-step-section");
    const allSteps = screen.getByText("All steps, evidence, ResusPass and AHA eCards");
    expect(next.compareDocumentPosition(allSteps) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(allSteps.closest("details")?.hasAttribute("open")).toBe(false);
  });

  it("does not render the duplicate dashboard AHA attempt form", () => {
    set(trpc.codeReady.me.useQuery, {
      ...me,
      aclsBridge: { externalEmail: "learner@example.com", attempts: [{ score: 78 }] },
    });
    render(<CodeReadyHome />);
    expect(screen.queryByRole("button", { name: "Save this attempt" })).toBeNull();
  });

  it("keeps a standalone free community entry visible for an account without paid Code Ready", () => {
    set(trpc.codeReady.me.useQuery, { enrolled: false });
    render(<CodeReadyHome />);
    expect(screen.getByText(/free public simulations/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open Code Ready Community" }).getAttribute("href")).toBe("/code-ready-community");
  });

  it("offers the switch, not a payment, to a NERP or IERP learner who has not switched", () => {
    set(trpc.codeReady.switchOffer.useQuery, { status: "available" });
    render(<CodeReadyHome />);
    expect(screen.getByText("switch card")).toBeTruthy();
    expect(screen.queryByText("KES 1,000 starts your BLS.")).toBeNull();
  });

  it("lists the four steps on the public page", () => {
    render(<CodeReadyLanding />);
    expect(screen.getByText(/Join your team and start BLS/)).toBeTruthy();
    expect(screen.getAllByText(/Start with KES 1,000/).length).toBeGreaterThan(0);
  });
});
