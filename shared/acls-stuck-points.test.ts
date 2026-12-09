import { describe, expect, it } from "vitest";
import { summariseStuckPoints } from "./acls-stuck-points";
const ev = (type: string, description: string, judgement = "ok") => ({ type, description, judgement });
describe("summariseStuckPoints", () => {
  it("ranks what failed runs hit most and counts a run once per point", () => {
    const blocked = ev("not_done", "Treat the reversible cause only after confirming cardiac arrest");
    const r = summariseStuckPoints([
      { scenarioId: "a", passed: false, eventLog: [blocked, blocked, ev("x", "Shock at 200 J", "poor_choice")] },
      { scenarioId: "a", passed: false, eventLog: [blocked] },
      { scenarioId: "a", passed: true, eventLog: [blocked] },
      { scenarioId: "b", passed: false, eventLog: null },
    ]);
    expect(r[0].scenarioId).toBe("a");
    expect(r[0].failedRuns).toBe(2);
    expect(r[0].points[0]).toMatchObject({ kind: "blocked", runs: 2, share: 100 });
    expect(r[0].points[1]).toMatchObject({ kind: "poor_choice", runs: 1, share: 50 });
  });
});
