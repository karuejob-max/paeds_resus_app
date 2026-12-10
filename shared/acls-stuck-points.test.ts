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
  it("reads the step-room shape too, naming the action tried", () => {
    const r = summariseStuckPoints([{ scenarioId: "PALS · x", passed: false, eventLog: [{ type: "not_done", action: "compressions_15_2", text: "That belongs to a later step." }, { type: "poor", action: "bag_mask", text: "She is breathing herself." }] }]);
    expect(r[0].points.map((p) => p.kind).sort()).toEqual(["blocked", "poor_choice"]);
    expect(r[0].points.find((p) => p.kind === "blocked")?.text).toMatch(/^compressions 15 2:/);
  });
});
