import { describe, expect, it } from "vitest";
import { buildContinuationReminderEmail, continuationReminderKind, listCodeReadyContinuationLearners } from "./code-ready-continuation-reminders";

const dbFor = (rows: any[]) => ({
  select: () => ({
    from: () => ({
      innerJoin: async () => rows,
    }),
  }),
});

describe("Code Ready continuation reminders", () => {
  it("uses the 24th, 1st, and 8th Nairobi cadence", () => {
    expect(continuationReminderKind(new Date("2026-12-24T07:00:00Z"))).toBe("payday");
    expect(continuationReminderKind(new Date("2027-01-01T07:00:00Z"))).toBe("missed");
    expect(continuationReminderKind(new Date("2027-01-08T07:00:00Z"))).toBe("final");
    expect(continuationReminderKind(new Date("2026-12-23T07:00:00Z"))).toBeNull();
  });

  it("includes direct and moved learners, but excludes paid-in-full learners", async () => {
    const learners = await listCodeReadyContinuationLearners(dbFor([
      { userId: 1, paidKes: 1000, source: "direct", movedAt: null, keepsAclsCard: null, openedStage: 0, name: "Direct Learner", email: "direct@example.com" },
      { userId: 2, paidKes: 10000, source: "nerp", movedAt: new Date(), keepsAclsCard: true, openedStage: 3, name: "Moved Learner", email: "moved@example.com" },
      { userId: 3, paidKes: 7000, source: "direct", movedAt: null, keepsAclsCard: null, openedStage: 0, name: "Complete Learner", email: "complete@example.com" },
    ]));
    expect(learners.map((l) => l.userId)).toEqual([1, 2]);
    expect(learners[0]).toMatchObject({ nextKes: 2000, balanceKes: 6000, moved: false });
    expect(learners[1]).toMatchObject({ nextKes: 2500, balanceKes: 5000, moved: true });
  });

  it("links every reminder to the unified Code Ready home", () => {
    const message = buildContinuationReminderEmail({ userId: 1, name: "Amina Nurse", email: "a@example.com", paidKes: 1000, balanceKes: 6000, nextKes: 2000, nextTitle: "ACLS coursework", source: "direct", moved: false }, "missed", "https://www.paedsresus.com/");
    expect(message.link).toBe("https://www.paedsresus.com/code-ready/home");
    expect(message.text).toContain("Amina");
    expect(message.text).toContain("KES 2,000");
    expect(message.html).toContain("Open Code Ready");
  });
});
