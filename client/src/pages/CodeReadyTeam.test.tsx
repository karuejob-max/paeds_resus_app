/** @vitest-environment jsdom */
/** Code Ready team page (stage 2): says only the next step, never the total, and holds a seat for a learner who has not paid. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, cleanup, screen } from "@testing-library/react";
import { trpc } from "@/lib/trpc";
import CodeReadyTeam from "./CodeReadyTeam";

vi.mock("@/components/CodeReadyAddOns", () => ({ CodeReadyAddOns: () => null }));

let routeCode: string | undefined;
vi.mock("@/components/CodeReadyHandsOn", () => ({ CodeReadyStepsCard: () => null, CodeReadyHandsOnCard: () => null }));
vi.mock("wouter", () => ({ useParams: () => ({ code: routeCode }) }));
vi.mock("@/lib/trpc", () => {
  const mutation = () => ({ useMutation: vi.fn(() => ({ mutate: vi.fn(), isPending: false, error: null, data: undefined })) });
  return {
    trpc: {
      useUtils: () => ({ codeReady: { me: { invalidate: vi.fn() }, mySessions: { invalidate: vi.fn() } } }),
      provider: { getProfile: { useQuery: vi.fn(() => ({ data: null })) } },
      facilities: { search: { useQuery: vi.fn(() => ({ data: undefined })) }, setMyFacility: mutation(), createCommunityFacility: mutation() },
      codeReady: {
        me: { useQuery: vi.fn() },
        preview: { useQuery: vi.fn() },
        readiness: { useQuery: vi.fn(() => ({ data: { ready: false, lapsed: false, validUntilMs: null, place: null, teamName: "T", checks: [{ key: "members", label: "At least 4 on the team", done: false, detail: "2 of 4" }] } })) },
        mySessions: { useQuery: vi.fn(() => ({ data: [] })) },
        switchOffer: { useQuery: vi.fn(() => ({ data: null })) }, switch: mutation(), setCardChoice: mutation(), pay: mutation(), paymentStatus: { useQuery: vi.fn(() => ({ data: undefined })) }, confirmParticipantProfile: mutation(), createTeam: mutation(), wards: { useQuery: vi.fn(() => ({ data: [] })) }, join: mutation(), move: mutation(), leave: mutation(), joinOpenTeam: mutation(), startMyTeam: mutation(), renameTeam: mutation(), scheduleSession: mutation(), openSessionRoom: mutation(),
      },
    },
  };
});

const meWith = (over: Record<string, unknown>) =>
  vi.mocked(trpc.codeReady.me.useQuery).mockReturnValue({ isLoading: false, error: null, data: { paidKes: 0, stage: 0, features: [], nextStep: "Next: KES 1,000 starts your team.", team: null, teamLine: null, handsOn: null, refCode: "1ab", firstName: "Wanjiru", rewards: { perColleagueKes: 500, capKes: 3500, qualifyingKes: 3000, colleaguesJoined: 0, colleaguesCredited: 0, earnedKes: 0 }, colleagues: { invitedBy: null, waiting: [] }, ...over } } as never);

describe("CodeReadyTeam", () => {
  beforeEach(() => { routeCode = undefined; });
  afterEach(cleanup);

  it("tells a learner who has not paid what the first step is and does not quote the total", () => {
    meWith({});
    render(<CodeReadyTeam />);
    expect(screen.getByText(/Next: KES 1,000/)).toBeTruthy();
    expect(screen.getByText("Pay this step")).toBeTruthy();
    expect(screen.getByText("Set up your team")).toBeTruthy();
    expect(screen.getByLabelText("County")).toBeTruthy();
    expect(screen.getByLabelText("Team name")).toBeTruthy();
    expect(document.body.textContent).not.toContain("7,000");
  });

  it("shows the team, the share prompt and a WhatsApp link once in a team", () => {
    meWith({
      paidKes: 1000,
      nextStep: "Next: KES 2,000 opens ACLS with your team.",
      teamLine: "Your team has 2. You can run simulations now.",
      team: {
        team: { id: 1, code: "ABCDEFGH", name: "Ward 5B", facilityName: "Test Hospital", wardName: "5B", county: "Nairobi", mode: "ward", visibility: "private", handsOnLocked: false, organiserUserId: 1 },
        members: [
          { userId: 1, firstName: "Wanjiru", isOrganiser: true, isYou: true, paidKes: 1000 },
          { userId: 2, firstName: "Otieno", isOrganiser: false, isYou: false, paidKes: 3000 },
        ],
      },
    });
    render(<CodeReadyTeam />);
    expect(screen.getByText("Ward 5B")).toBeTruthy();
    expect(screen.getByText("Becoming a Code Ready team")).toBeTruthy();
    expect(screen.getByText("Bring a colleague into your team")).toBeTruthy();
    const whatsapp = screen.getByText("WhatsApp").closest("a")!;
    expect(whatsapp.getAttribute("href")).toContain("https://wa.me/?text=");
    expect((screen.getByLabelText("Bring a colleague into your team") as HTMLInputElement).value).toContain("/code-ready?ref=1ab");
    expect(screen.getByText("Next: KES 2,000 opens ACLS with your team.")).toBeTruthy();
  });

  it("shows the invitation for someone following a link, with the first-payment wording", () => {
    routeCode = "ABCDEFGH";
    meWith({});
    vi.mocked(trpc.codeReady.preview.useQuery).mockReturnValue({ data: { name: "Ward 5B", wardName: "5B", facilityName: "Test Hospital", memberCount: 3, organiserFirstName: "Wanjiru", status: "forming" } } as never);
    render(<CodeReadyTeam />);
    expect(screen.getByText(/Wanjiru invited you to Ward 5B/)).toBeTruthy();
    expect(screen.getByText(/Start with KES 1,000/)).toBeTruthy();
    fireEvent.click(screen.getByText("Join Ward 5B"));
  });

  it("shows a plain message when teams are not open yet", () => {
    vi.mocked(trpc.codeReady.me.useQuery).mockReturnValue({ isLoading: false, error: { message: "nope" }, data: undefined } as never);
    render(<CodeReadyTeam />);
    expect(screen.getByText("Code Ready teams are not open yet.")).toBeTruthy();
  });
});
