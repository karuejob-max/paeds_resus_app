import { describe, expect, it } from "vitest";
import { displayName, referralRank, shareMessage, whatsappUrl, withRef } from "../../shared/referral-share";
import { DAILY_POSTS, dayNumber, postForDay, trackedLink } from "../../shared/social-calendar";
import { buildRallyEmail, buildReferrerThanksEmail, weekKey } from "./referral-engine";

describe("referral ranks and messages", () => {
  it("ranks follow the ladder", () => {
    expect(referralRank(0).title).toBe("Starter");
    expect(referralRank(1).title).toBe("Rescuer");
    expect(referralRank(2).title).toBe("Responder");
    expect(referralRank(5).title).toBe("Lifeline");
    expect(referralRank(1).next).toContain("1 more to unlock PALS");
  });
  it("shortens names and never claims IERP is one-time", () => {
    expect(displayName("Alyne Wanjiru Kavosa")).toBe("Alyne K.");
    expect(displayName("")).toBe("A colleague");
    const url = withRef("https://www.paedsresus.com/", "/programs/ierp", "abc12", "x");
    expect(url).toBe("https://www.paedsresus.com/programs/ierp?ref=abc12&utm_source=whatsapp&utm_medium=share&utm_campaign=x");
    for (const k of ["nurse", "intern", "group"] as const) expect(shareMessage(k, url)).not.toMatch(/one-time/i);
    expect(shareMessage("intern", url)).toContain("Start with KES 2,500 by M-Pesa and pay the rest of the KES 15,000");
    expect(whatsappUrl("a b")).toBe("https://wa.me/?text=a%20b");
  });
});

describe("referrer emails", () => {
  it("thanks the referrer with progress and a WhatsApp share", () => {
    const m = buildReferrerThanksEmail({ baseUrl: "https://www.paedsresus.com", referrerName: "Moses Wanjii", friendFirstName: "Alyne", count: 2, code: "zz9" });
    expect(m.subject).toContain("PALS is unlocked");
    expect(m.text).toContain("2 of 5");
    expect(m.text).toContain("https://wa.me/?text=");
    expect(m.html).toContain("Responder".toUpperCase());
  });
  it("rally email lists top referrers and handles an empty board", () => {
    const base = { baseUrl: "https://www.paedsresus.com", name: "Jane Doe", count: 0, code: "zz9", month: "December 2026" };
    expect(buildRallyEmail({ ...base, leaders: [] }).text).toContain("top spot is open");
    const withLeaders = buildRallyEmail({ ...base, leaders: [{ userId: 1, label: "Moses W.", count: 3, rank: "Responder" }] });
    expect(withLeaders.text).toContain("1. Moses W.: 3 colleagues");
    expect(withLeaders.subject).toContain("Jane");
  });
  it("week key is the Nairobi Monday", () => {
    expect(weekKey(new Date("2026-12-07T05:15:00Z"))).toBe("2026-12-07");
    expect(weekKey(new Date("2026-12-13T20:59:00Z"))).toBe("2026-12-07");
    expect(weekKey(new Date("2026-12-13T21:00:00Z"))).toBe("2026-12-14");
  });
});

describe("daily social calendar", () => {
  it("rotates daily and loops", () => {
    const d = new Date("2026-12-07T08:00:00Z");
    expect(postForDay(d).id).not.toBe(postForDay(d, 1).id);
    expect(postForDay(d, DAILY_POSTS.length).id).toBe(postForDay(d).id);
    expect(dayNumber(new Date("2026-01-01T00:00:00Z"))).toBe(0);
  });
  it("has no stale pricing, no links in captions, and tracked links per post", () => {
    for (const p of DAILY_POSTS) {
      expect(p.caption).not.toMatch(/one-time|https?:\/\//i);
      expect(trackedLink("https://www.paedsresus.com", p, "linkedin")).toContain(`utm_campaign=daily-${p.id}`);
    }
    expect(new Set(DAILY_POSTS.map(p => p.id)).size).toBe(DAILY_POSTS.length);
  });
});
