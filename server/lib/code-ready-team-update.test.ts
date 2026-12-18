import { describe, expect, it } from "vitest";
import { buildTeamUpdateNote } from "./code-ready-team-update";

const base = { firstName: "Moses", programme: "ierp" as const, linkMine: "https://x.test/code-ready?ref=ab", teamPage: "https://x.test/code-ready/team", creditPerColleagueKes: 500 };

describe("team update email", () => {
  it("states what was paid only when something was paid", () => {
    expect(buildTeamUpdateNote({ ...base, paidKes: 2500 }).text).toContain("KES 2,500 is on your account");
    expect(buildTeamUpdateNote({ ...base, paidKes: 0 }).text).not.toContain("KES 0");
  });
  it("leaves out credit when it is switched off and never mentions refunds", () => {
    const off = buildTeamUpdateNote({ ...base, paidKes: 0, creditPerColleagueKes: 0 }).text;
    expect(off).not.toContain("off your own balance");
    expect(buildTeamUpdateNote({ ...base, paidKes: 0 }).text.toLowerCase()).not.toContain("refund");
  });
});
