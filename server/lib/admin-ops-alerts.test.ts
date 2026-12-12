import { describe, expect, it } from "vitest";
import { buildStuckEnrollmentsRule, shouldSendAlert, type AlertRule } from "./admin-ops-alerts";

const H = 60 * 60 * 1000;
const now = new Date("2026-12-12T13:15:00Z");
const ago = (hours: number) => new Date(now.getTime() - hours * H);

const rule = (over: Partial<AlertRule> = {}): AlertRule => ({
  ruleKey: "stuck_enrollments",
  subject: "s",
  body: "b",
  metricValue: 58,
  ...over,
});

describe("shouldSendAlert", () => {
  it("sends the first time a problem is seen", () => {
    expect(shouldSendAlert(rule(), null, now)).toBe(true);
  });

  it("does not resend an unchanged problem every few hours (the 58 enrolments repeat)", () => {
    const last = { createdAt: ago(7), metricValue: 58 };
    expect(shouldSendAlert(rule({ newestEnteredAt: ago(200) }), last, now)).toBe(false);
    expect(shouldSendAlert(rule(), last, now)).toBe(false);
  });

  it("sends again when a new item joins the problem after the last email", () => {
    const last = { createdAt: ago(10), metricValue: 58 };
    expect(shouldSendAlert(rule({ newestEnteredAt: ago(2) }), last, now)).toBe(true);
  });

  it("keeps a 6-hour floor even when something new arrives", () => {
    const last = { createdAt: ago(3), metricValue: 20 };
    expect(shouldSendAlert(rule({ newestEnteredAt: ago(1), metricValue: 30 }), last, now)).toBe(false);
  });

  it("uses a rising count when a rule cannot tell when items arrived", () => {
    expect(shouldSendAlert(rule({ metricValue: 16 }), { createdAt: ago(8), metricValue: 15 }, now)).toBe(true);
    expect(shouldSendAlert(rule({ metricValue: 15 }), { createdAt: ago(8), metricValue: 15 }, now)).toBe(false);
  });

  it("sends a weekly reminder while the problem lasts", () => {
    const last = { createdAt: ago(7 * 24), metricValue: 58 };
    expect(shouldSendAlert(rule({ newestEnteredAt: ago(300) }), last, now)).toBe(true);
  });
});

describe("buildStuckEnrollmentsRule", () => {
  const row = (id: number, name: string | null, createdAt: Date) => ({
    id,
    programType: "bls",
    createdAt,
    userName: name,
    userEmail: `${id}@example.test`,
  });

  it("lists who is waiting and counts only what it was given", () => {
    const r = buildStuckEnrollmentsRule([row(264, "Rosalia Juma", new Date("2026-11-30T03:51:00Z"))]);
    expect(r.metricValue).toBe(1);
    expect(r.subject).toBe("1 active enrolments unpaid for over 48 hours");
    expect(r.body).toContain("Rosalia Juma: BLS, enrolled 30 Nov 2026 (enrolment #264)");
    expect(r.newestEnteredAt?.toISOString()).toBe("2026-12-02T03:51:00.000Z");
  });

  it("caps the list and points to admin for the rest", () => {
    const rows = Array.from({ length: 18 }, (_, i) => row(i + 1, null, new Date("2026-08-22T03:24:00Z")));
    const r = buildStuckEnrollmentsRule(rows, 15);
    expect(r.body.split("\n").filter((l) => l.startsWith("- "))).toHaveLength(15);
    expect(r.body).toContain("…and 3 more on Admin > Ops.");
    expect(r.body).toContain("1@example.test");
  });
});
