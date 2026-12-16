import { describe, expect, it } from "vitest";
import { buildWelcomeNote } from "./code-ready-welcome";

const base = { addOns: [{ label: "AHA ACLS card", usd: 62, kes: 8060 }], firstName: "Amina", programme: "nerp" as const, paidKes: 2500, keepsAclsCard: true, cardBought: false, link: "https://www.paedsresus.com/code-ready/team" };

describe("Code Ready welcome note", () => {
  it("says what was paid counts, what is left, and the card choice", () => {
    const { subject, text } = buildWelcomeNote(base);
    expect(subject).toBe("You're in Code Ready, and nothing you paid is lost");
    expect(text).toContain("KES 2,500 is on your account");
    expect(text).toContain("KES 12,500 to go");
    expect(text).toContain("drop it and pay KES 7,000 in total");
    expect(text).toContain("adults and children");
    expect(text).toContain(base.link);
    expect(text).toContain("AHA ACLS eCard: USD 62 (about KES 8,060 today)");
  });
  it("leaves out the card choice once the card is bought", () => {
    const { text } = buildWelcomeNote({ ...base, programme: "ierp", paidKes: 15_000, cardBought: true });
    expect(text).toContain("Your IERP place");
    expect(text).toContain("Nothing more to pay");
    expect(text).not.toContain("drop it");
  });
  it("does not offer to drop a card already dropped", () => {
    const { text } = buildWelcomeNote({ ...base, keepsAclsCard: false });
    expect(text).toContain("KES 4,500 to go");
    expect(text).not.toContain("you can drop it");
  });
  it("escapes the learner's name in the HTML", () => {
    expect(buildWelcomeNote({ ...base, firstName: "<b>x" }).html).toContain("&lt;b&gt;x");
  });
});
