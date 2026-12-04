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

import { TEAM_LEADER_ROLE, leaderQuestions } from "./acls-team-leader";
import { ADULT_ACLS_SCENARIOS } from "./adult-acls-simulation-world";

describe("human team leader", () => {
  it("asks leader questions with one correct option and no duplicate options, for every offered scenario", () => {
    for (const id of teamRoomScenarios()) {
      const qs = leaderQuestions(id, 11);
      expect(qs.length).toBeGreaterThan(0);
      for (const q of qs) {
        expect(q.options.length).toBeGreaterThanOrEqual(3);
        expect(new Set(q.options).size).toBe(q.options.length);
        expect(q.correct).toBeGreaterThanOrEqual(0);
      }
    }
  });
  it("adds the leader to plan steps that have a question, and scores them", () => {
    const id = teamRoomScenarios()[0];
    const plan = teamRoomPlan(id);
    expect(plan.some((s) => s.roles.includes(TEAM_LEADER_ROLE))).toBe(true);
    const qs = leaderQuestions(id, 5);
    const answers = qs.map((q) => ({ userId: 3, step: q.step, correct: true }));
    expect(teamMemberScores(id, 5, [{ userId: 3, role: TEAM_LEADER_ROLE }], answers)[0]).toMatchObject({ passed: true, total: qs.length });
  });
  it("is deterministic per seed", () => {
    const id = ADULT_ACLS_SCENARIOS[0].id;
    expect(leaderQuestions(id, 9)).toEqual(leaderQuestions(id, 9));
  });
});
