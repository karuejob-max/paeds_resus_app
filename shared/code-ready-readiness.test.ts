import { describe, expect, it } from "vitest";
import { teamReadiness } from "./code-ready-readiness";

const DAY = 86_400_000;
const base = { memberIds: [1, 2, 3, 4], boardTotal: 10, boardNeedingAHand: 0, examPassedIds: [1, 2, 3, 4], signedOffAtMs: { 1: 100 * DAY, 2: 101 * DAY, 3: 100 * DAY, 4: 102 * DAY }, nowMs: 110 * DAY };

describe("teamReadiness", () => {
  it("is ready when all four checks are met, valid 90 days from the latest sign-off", () => {
    const r = teamReadiness(base);
    expect(r.ready).toBe(true);
    expect(r.validUntilMs).toBe(192 * DAY);
  });
  it("needs four members", () => expect(teamReadiness({ ...base, memberIds: [1, 2, 3], examPassedIds: [1, 2, 3] }).ready).toBe(false));
  it("needs the board cleared", () => expect(teamReadiness({ ...base, boardNeedingAHand: 1 }).checks.find((c) => c.key === "board")?.done).toBe(false));
  it("needs everyone to pass the exams", () => {
    const r = teamReadiness({ ...base, examPassedIds: [1, 2, 3] });
    expect(r.ready).toBe(false);
    expect(r.checks.find((c) => c.key === "exams")?.detail).toBe("3 of 4");
  });
  it("needs everyone signed off", () => expect(teamReadiness({ ...base, signedOffAtMs: { 1: 1, 2: 1, 3: 1 } }).ready).toBe(false));
  it("lapses after 90 days", () => {
    const r = teamReadiness({ ...base, nowMs: 193 * DAY });
    expect(r.ready).toBe(false);
    expect(r.lapsed).toBe(true);
  });
  it("an empty board is not cleared", () => expect(teamReadiness({ ...base, boardTotal: 0 }).ready).toBe(false));
});
