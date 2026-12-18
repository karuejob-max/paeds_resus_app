import { describe, expect, it } from "vitest";
import {
  TEAM_CODE_ALPHABET,
  TEAM_MAX_MEMBERS,
  canLeaveTeam,
  canStartTeam,
  canTakeSeat,
  handsOnBookable,
  isTeamCode,
  makeTeamCode,
  nextOrganiser,
  normaliseTeamCode,
  pickOpenTeam,
  seatsLeft,
  teamFill,
  teamFillLine,
  teamShareLink,
  autoTeamName,
  cleanTeamName,
  teamShareMessage,
  whatsappShareUrl,
  type TeamSnapshot,
} from "./code-ready-teams";

const open: TeamSnapshot = { status: "forming", visibility: "private", memberCount: 3, handsOnLocked: false };

describe("starting a team", () => {
  it("needs the first KES 1,000", () => {
    expect(canStartTeam({ paidKes: 999, inActiveTeam: false })).toEqual({ ok: false, block: "needs_first_payment" });
    expect(canStartTeam({ paidKes: 1000, inActiveTeam: false })).toEqual({ ok: true });
  });
  it("is blocked while already in a team", () => {
    expect(canStartTeam({ paidKes: 7000, inActiveTeam: true })).toEqual({ ok: false, block: "already_in_a_team" });
  });
});

describe("taking a seat", () => {
  const base = { paidKes: 1000, currentTeamId: null, targetTeamId: 9, target: open, moving: false };
  it("lets a paid learner with no team join", () => {
    expect(canTakeSeat(base)).toEqual({ ok: true });
  });
  it("needs the first payment", () => {
    expect(canTakeSeat({ ...base, paidKes: 0 })).toEqual({ ok: false, block: "needs_first_payment" });
  });
  it("does not allow a second team, but allows a move", () => {
    expect(canTakeSeat({ ...base, currentTeamId: 4 })).toEqual({ ok: false, block: "already_in_a_team" });
    expect(canTakeSeat({ ...base, currentTeamId: 4, moving: true })).toEqual({ ok: true });
  });
  it("says so when you are already in the team", () => {
    expect(canTakeSeat({ ...base, currentTeamId: 9, moving: true })).toEqual({ ok: false, block: "same_team" });
  });
  it("stops at 8 members", () => {
    expect(canTakeSeat({ ...base, target: { ...open, memberCount: TEAM_MAX_MEMBERS } })).toEqual({ ok: false, block: "team_full" });
    expect(canTakeSeat({ ...base, target: { ...open, memberCount: TEAM_MAX_MEMBERS - 1 } })).toEqual({ ok: true });
  });
  it("freezes seats once the hands-on day is locked, and when closed", () => {
    expect(canTakeSeat({ ...base, target: { ...open, handsOnLocked: true } })).toEqual({ ok: false, block: "hands_on_locked" });
    expect(canTakeSeat({ ...base, target: { ...open, status: "closed" } })).toEqual({ ok: false, block: "team_closed" });
  });
  it("freezes leaving once locked", () => {
    expect(canLeaveTeam({ handsOnLocked: true })).toEqual({ ok: false, block: "hands_on_locked" });
    expect(canLeaveTeam({ handsOnLocked: false })).toEqual({ ok: true });
  });
});

describe("how full a team is", () => {
  it("moves through forming, can simulate, recommended and full", () => {
    expect([1, 2, 5, 6, 8].map(teamFill)).toEqual(["forming", "can_simulate", "can_simulate", "recommended", "full"]);
  });
  it("counts seats left and never goes negative", () => {
    expect(seatsLeft(3)).toBe(5);
    expect(seatsLeft(12)).toBe(0);
  });
  it("uses the share prompt while forming and does not quote the total", () => {
    expect(teamFillLine(1)).toContain("Bring a colleague into your cohort");
    expect(teamFillLine(6)).not.toContain("7,000");
  });
});

describe("the hands-on day", () => {
  it("is bookable once 4 members have paid in full", () => {
    expect(handsOnBookable([7000, 7000, 7000, 3000, 1000])).toEqual({ ready: false, paidInFull: 3, stillNeeded: 1 });
    expect(handsOnBookable([7000, 7000, 7000, 7000, 1000]).ready).toBe(true);
  });
});

describe("organiser handover", () => {
  it("passes to the longest-standing member, ties by id", () => {
    expect(nextOrganiser([{ userId: 5, joinedAtMs: 200, id: 2 }, { userId: 6, joinedAtMs: 100, id: 3 }])).toBe(6);
    expect(nextOrganiser([{ userId: 5, joinedAtMs: 100, id: 4 }, { userId: 6, joinedAtMs: 100, id: 3 }])).toBe(6);
  });
  it("returns null when nobody is left", () => {
    expect(nextOrganiser([])).toBeNull();
  });
});

describe("open teams for solo learners", () => {
  const t = (id: number, mode: "open_local" | "open_online", county: string | null, memberCount: number, createdAtMs = id) => ({ id, mode, county, memberCount, createdAtMs });
  it("prefers the learner's county, fullest first", () => {
    const teams = [t(1, "open_online", null, 5), t(2, "open_local", "Nairobi", 2), t(3, "open_local", "Nairobi", 4), t(4, "open_local", "Kiambu", 7)];
    expect(pickOpenTeam(teams, "nairobi")?.id).toBe(3);
  });
  it("falls back to an online team, then to nothing", () => {
    const teams = [t(1, "open_online", null, 3), t(2, "open_online", null, 5)];
    expect(pickOpenTeam(teams, "Mombasa")?.id).toBe(2);
    expect(pickOpenTeam([t(9, "open_local", "Kiambu", 3)], "Mombasa")).toBeNull();
  });
  it("skips full teams", () => {
    expect(pickOpenTeam([t(1, "open_online", null, TEAM_MAX_MEMBERS)], null)).toBeNull();
  });
});

describe("team codes and share link", () => {
  it("makes 8 characters from the unambiguous alphabet", () => {
    let i = 0;
    const code = makeTeamCode((max) => (i++ * 7) % max);
    expect(code).toHaveLength(8);
    expect([...code].every((c) => TEAM_CODE_ALPHABET.includes(c))).toBe(true);
    expect(isTeamCode(code)).toBe(true);
    expect(isTeamCode("ABCDEFG0")).toBe(false);
  });
  it("names every team after its founder and cleans a typed name", () => {
    expect(autoTeamName("Rachel Wanjiru")).toBe("Rachel's team");
    expect(autoTeamName("  ")).toBe("My team");
    expect(autoTeamName(null)).toBe("My team");
    expect(cleanTeamName("  ICU   Nairobi West ")).toBe("ICU Nairobi West");
    expect(cleanTeamName("x")).toBeNull();
    expect(cleanTeamName("x".repeat(41))).toBeNull();
  });
  it("cleans up a pasted code", () => {
    expect(normaliseTeamCode(" abcd-efgh \n")).toBe("ABCDEFGH");
  });
  it("builds the link and a WhatsApp message that leads with the next step, not the total", () => {
    const withRef = teamShareLink("https://www.paedsresus.com/", "ABCDEFGH", "1ab");
    expect(withRef).toBe("https://www.paedsresus.com/code-ready/join/ABCDEFGH?ref=1ab");
    const link = teamShareLink("https://www.paedsresus.com/", "ABCDEFGH");
    expect(link).toBe("https://www.paedsresus.com/code-ready/join/ABCDEFGH");
    const msg = teamShareMessage({ teamName: "Ward 5B", organiserFirstName: "Wanjiru", link });
    expect(msg).toContain("starting with KES 1,000");
    expect(msg).not.toContain("7,000");
    expect(whatsappShareUrl(msg).startsWith("https://wa.me/?text=")).toBe(true);
  });
});
