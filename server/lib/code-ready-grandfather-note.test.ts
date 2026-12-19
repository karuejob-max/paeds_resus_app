import { describe, expect, it } from "vitest";
import { buildGrandfatherNote } from "./code-ready-grandfather-note";

const base = { firstName: "Mary", linkMine: "https://x.test/code-ready?ref=ab", teamPage: "https://x.test/code-ready/team", creditPerColleagueKes: 500 };

describe("grandfather welcome note", () => {
  it("tells a BLS-only learner the next step and an ACLS learner there is nothing more to pay", () => {
    const bls = buildGrandfatherNote({ ...base, finished: "bls" }).text;
    expect(bls).toContain("ACLS coursework");
    expect(bls).toContain("KES 2,000");
    const acls = buildGrandfatherNote({ ...base, finished: "acls" }).text;
    expect(acls).toContain("nothing more to pay");
    expect(acls).not.toContain("KES 2,000");
  });
  it("describes PALS and NRP as coursework and simulations, leaves out credit when off, and never mentions refunds", () => {
    const t = buildGrandfatherNote({ ...base, finished: "bls", creditPerColleagueKes: 0 }).text;
    expect(t).toContain("PALS coursework and simulations");
    expect(t).not.toContain("off your own balance");
    expect(t.toLowerCase()).not.toContain("refund");
    expect(t).not.toContain("certificate");
  });
});
