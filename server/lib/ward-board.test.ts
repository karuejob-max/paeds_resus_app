import { describe, expect, it, vi } from "vitest";

const members = [{ userId: 1, firstName: "Amina", isOrganiser: true, isYou: true, paidKes: 1000 }, { userId: 2, firstName: "Brian", isOrganiser: false, isYou: false, paidKes: 1000 }];
let view: any = { team: { id: 9, code: "ABCD2345", name: "Amina's team" }, members };
vi.mock("./code-ready-teams", () => ({ myTeamView: async () => view }));
import { wardBoardFor } from "./ward-board";
import { decodeReferralCode } from "./referral-code";
import { boardTracks } from "../../shared/ward-board-tracks";

const first = boardTracks[0].scenarios[0].id;
const rows = [{ userId: 1, trackId: "bls_world", scenarioId: first, score: 90, passed: true, criticalFailure: false, scenarioVersion: boardTracks[0].currentVersion, createdAt: new Date() }];
const dbWith = (r: unknown[]) => ({ select: () => ({ from: () => ({ where: async () => r }) }) });

describe("wardBoardFor", () => {
  it("builds the team's board from the members' runs and carries the learner's own invite code", async () => {
    const out = await wardBoardFor(dbWith(rows), 1);
    expect(out?.team).toMatchObject({ name: "Amina's team", memberCount: 2, seatsLeft: 6 });
    expect(out?.board.team.cleared).toBe(1);
    expect(decodeReferralCode(out?.inviteCode)).toBe(1);
    expect(out?.headline).toContain("Amina's team has cleared 1 of");
  });
  it("is null for someone in no team", async () => {
    view = null;
    expect(await wardBoardFor(dbWith(rows), 5)).toBeNull();
    view = { team: { id: 9, code: "ABCD2345", name: "Amina's team" }, members };
  });
  it("still builds a board when nobody has played", async () => {
    const out = await wardBoardFor(dbWith([]), 1);
    expect(out?.board.team.cleared).toBe(0);
    expect(out?.board.next).not.toBeNull();
  });
});
