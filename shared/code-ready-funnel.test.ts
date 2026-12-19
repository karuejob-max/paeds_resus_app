import { describe, expect, it } from "vitest";
import { buildFunnel, type FunnelLearner } from "./code-ready-funnel";

const NOW = Date.UTC(2026, 11, 18, 12);
const DAY = 86_400_000;
const L = (userId: number, over: Partial<FunnelLearner> = {}): FunnelLearner => ({
  userId, name: `Learner ${userId}`, createdAtMs: NOW - DAY, cohort: "new", source: "direct", referred: false, paidKes: 0, cashKes: over.paidKes ?? 0, startedPayment: false,
  lastPaymentAtMs: null, firstPaidAtMs: null, teamId: null, everInTeam: false, ...over,
});
const mpesa = { total: 0, completed: 0, failed: 0, pending: 0, topFailures: [] };

describe("buildFunnel", () => {
  it("counts the money lane in nested steps and reports what was lost between them", () => {
    const learners = [L(1), L(2, { startedPayment: true }), L(3, { paidKes: 1000, startedPayment: true }), L(4, { paidKes: 3000 }), L(5, { paidKes: 7000 })];
    const f = buildFunnel({ nowMs: NOW, sinceMs: NOW - 7 * DAY, learners, teams: [], signedOffUserIds: new Set(), mpesa });
    expect(f.money.map((s) => s.count)).toEqual([5, 4, 3, 2, 1, 1]);
    expect(f.money[1].lost).toBe(1);
    expect(f.money[2].pctOfFirst).toBe(60);
  });

  it("builds the team lane from people who paid the first step", () => {
    const learners = [
      L(1, { paidKes: 1000, teamId: 10, everInTeam: true }),
      L(2, { paidKes: 3000, teamId: 10, everInTeam: true }),
      L(3, { paidKes: 1000, teamId: 11, everInTeam: true }),
      L(4, { paidKes: 1000 }),
    ];
    const teams = [{ id: 10, name: "A", members: 2, dayRequested: true }, { id: 11, name: "B", members: 1, dayRequested: false }];
    const f = buildFunnel({ nowMs: NOW, sinceMs: 0, learners, teams, signedOffUserIds: new Set([1]), mpesa });
    expect(f.team.map((s) => s.count)).toEqual([4, 3, 2, 2, 1]);
  });

  it("lists people stuck at each step, and teams that cannot book the hands-on day", () => {
    const learners = [
      L(1, { startedPayment: true }),
      L(2, { paidKes: 1000, lastPaymentAtMs: NOW - DAY }),
      L(3, { paidKes: 3000, lastPaymentAtMs: NOW - 10 * DAY, teamId: 10, everInTeam: true }),
      L(4, { paidKes: 7000, lastPaymentAtMs: NOW - DAY, teamId: 10, everInTeam: true }),
    ];
    const f = buildFunnel({ nowMs: NOW, sinceMs: 0, learners, teams: [{ id: 10, name: "Ward 5", members: 2, dayRequested: false }], signedOffUserIds: new Set(), mpesa });
    const by = (k: string) => f.stuck.find((s) => s.key === k)!;
    expect(by("payment_not_completed").count).toBe(1);
    expect(by("no_team").people.map((p) => p.userId)).toEqual([2]);
    expect(by("idle_midway").people.map((p) => p.userId)).toEqual([3]);
    expect(by("stranded_full").people[0].note).toBe("Ward 5: 1 of 4 paid in full");
  });

  it("separates sources and learners who came through a link", () => {
    const learners = [L(1, { paidKes: 7000, referred: true }), L(2, { source: "nerp", cohort: "moved", paidKes: 5000 }), L(3, { source: "ierp", cohort: "moved", paidKes: 7000 })];
    const f = buildFunnel({ nowMs: NOW, sinceMs: 0, learners, teams: [], signedOffUserIds: new Set(), mpesa });
    expect(f.bySource.direct.people).toBe(1);
    expect(f.bySource.nerp.collectedKes).toBe(5000);
    expect(f.bySource.ierp.full).toBe(1);
    expect(f.bySource.throughALink.people).toBe(1);
    expect(f.movedLearners).toBe(2);
  });

  it("reports collected money without colleague credit", () => {
    const learners = [L(1, { paidKes: 7000, cashKes: 6500 }), L(2, { paidKes: 3000 })];
    const f = buildFunnel({ nowMs: NOW, sinceMs: 0, learners, teams: [], signedOffUserIds: new Set(), mpesa });
    expect(f.collectedKes).toBe(9500);
    expect(f.creditedKes).toBe(500);
  });

  it("counts first payments per day for the last 14 days", () => {
    const learners = [L(1, { paidKes: 1000, firstPaidAtMs: NOW - 1000 }), L(2, { paidKes: 1000, firstPaidAtMs: NOW - 2 * DAY })];
    const f = buildFunnel({ nowMs: NOW, sinceMs: 0, learners, teams: [], signedOffUserIds: new Set(), mpesa });
    expect(f.trend).toHaveLength(14);
    expect(f.trend[13].firstPayments).toBe(1);
    expect(f.trend[11].firstPayments).toBe(1);
  });
});
