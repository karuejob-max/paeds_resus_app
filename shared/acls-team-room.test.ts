import { describe, expect, it } from "vitest";
import { nextWorkStep, requiredAt, teamMemberScores, teamRoomPlan, teamRoomScenarios } from "./acls-team-room";
import { roleRunQuestions } from "./acls-role-runs";

describe("ACLS team room", () => {
  it("builds a plan for every offered scenario with at least one role called", () => {
    const ids = teamRoomScenarios();
    expect(ids.length).toBeGreaterThan(5);
    for (const id of ids) expect(teamRoomPlan(id).length).toBeGreaterThan(2);
  });
  it("skips steps nobody holds and ends past the last step", () => {
    const plan = teamRoomPlan("vf-pulseless-vt");
    expect(nextWorkStep(plan, 0, ["scribe"])).toBeLessThan(plan.length);
    expect(nextWorkStep(plan, 0, [])).toBe(plan.length);
    const s = nextWorkStep(plan, 0, ["compressor_1"]);
    expect(requiredAt(plan, s, ["compressor_1"])).toEqual(["compressor_1"]);
  });
  it("scores each member against their own role's questions", () => {
    const seed = 42;
    const qs = roleRunQuestions("compressor_1", "vf-pulseless-vt", seed);
    const answers = qs.map((q) => ({ userId: 7, step: q.step, correct: true }));
    const [s] = teamMemberScores("vf-pulseless-vt", seed, [{ userId: 7, role: "compressor_1" }], answers);
    expect(s).toMatchObject({ correct: qs.length, total: qs.length, passed: true });
    expect(teamMemberScores("vf-pulseless-vt", seed, [{ userId: 7, role: "compressor_1" }], [])[0].passed).toBe(false);
  });
});
