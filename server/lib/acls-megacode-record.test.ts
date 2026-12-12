import { describe, expect, it } from "vitest";
import { assembleMegacode, issueMegacodeTicket, MEGACODE_TICKET_TTL_MS, verifyMegacodeTicket, type MegacodeSessionRow } from "./acls-megacode-record";

const NOW = Date.UTC(2026, 11, 12, 10, 0, 0);

describe("megacode ticket", () => {
  const ticket = issueMegacodeTicket(7, 70, NOW, 12345);
  it("deals three patients and verifies for the same learner and enrollment", () => {
    expect(ticket.ids).toHaveLength(3);
    expect(verifyMegacodeTicket(7, 70, ticket, NOW + 1000)).toBe(true);
  });
  it("rejects another learner, another enrollment, a changed seed or an old ticket", () => {
    expect(verifyMegacodeTicket(8, 70, ticket, NOW)).toBe(false);
    expect(verifyMegacodeTicket(7, 71, ticket, NOW)).toBe(false);
    expect(verifyMegacodeTicket(7, 70, { ...ticket, seed: 12346 }, NOW)).toBe(false);
    expect(verifyMegacodeTicket(7, 70, ticket, NOW + MEGACODE_TICKET_TTL_MS + 1)).toBe(false);
    expect(verifyMegacodeTicket(7, 70, { ...ticket, token: "x" }, NOW)).toBe(false);
  });
});

describe("assembleMegacode", () => {
  const { ids } = issueMegacodeTicket(7, 70, NOW, 999);
  const sessions = (): MegacodeSessionRow[] => ids.map((scenarioId, i) => ({ id: 100 + i, scenarioId, status: "completed", startedAt: new Date(NOW + (i + 1) * 60_000), completedAt: new Date(NOW + (i + 1) * 60_000 + 30_000), mode: "standard" }));
  const attempts = (scores: number[], critical = [false, false, false]) => scores.map((score, i) => ({ scenarioId: ids[i], score, criticalFailure: critical[i], createdAt: new Date(NOW + (i + 1) * 60_000 + 30_000) }));

  it("passes on a 70% average with no critical error, even with one patient under 70", () => {
    const r = assembleMegacode({ ids, issuedAt: NOW, sessions: sessions(), attempts: attempts([100, 100, 60]) });
    expect(r.ok && r.verdict.passed).toBe(true);
    expect(r.ok && r.verdict.average).toBe(87);
  });
  it("fails under a 70% average or with a critical error", () => {
    const low = assembleMegacode({ ids, issuedAt: NOW, sessions: sessions(), attempts: attempts([80, 70, 55]) });
    expect(low.ok && low.verdict.passed).toBe(false);
    const critical = assembleMegacode({ ids, issuedAt: NOW, sessions: sessions(), attempts: attempts([100, 100, 100], [false, true, false]) });
    expect(critical.ok && critical.verdict.passed).toBe(false);
  });
  it("refuses runs that are not this megacode", () => {
    const s = sessions();
    expect(assembleMegacode({ ids, issuedAt: NOW, sessions: [s[0], s[0], s[2]], attempts: attempts([90, 90, 90]) }).ok).toBe(false);
    expect(assembleMegacode({ ids, issuedAt: NOW, sessions: [{ ...s[0], mode: "coached" }, s[1], s[2]], attempts: attempts([90, 90, 90]) }).ok).toBe(false);
    expect(assembleMegacode({ ids, issuedAt: NOW, sessions: [{ ...s[0], status: "active" }, s[1], s[2]], attempts: attempts([90, 90, 90]) }).ok).toBe(false);
    expect(assembleMegacode({ ids, issuedAt: NOW + 10 * 60_000, sessions: s, attempts: attempts([90, 90, 90]) }).ok).toBe(false);
    expect(assembleMegacode({ ids, issuedAt: NOW, sessions: [s[1], s[0], s[2]], attempts: attempts([90, 90, 90]) }).ok).toBe(false);
    expect(assembleMegacode({ ids, issuedAt: NOW, sessions: s, attempts: [...attempts([90, 90]), null] }).ok).toBe(false);
  });
});
