import { describe, expect, it } from "vitest";
import { buildInstitutionLearningActions } from "./institution-learning-actions";

describe("buildInstitutionLearningActions", () => {
  it("prioritizes a baseline session when the department has no recorded sessions", () => {
    const actions = buildInstitutionLearningActions({ sessions: 0, missingTeachingDetails: 0, notYetPresented: 0, supportNeeded: 0 });
    expect(actions[0]).toMatchObject({ key: "schedule-baseline-session", priority: "high" });
    expect(actions.at(-1)?.kind).toBe("review_goals");
  });

  it("turns presenter and support signals into explicit actions", () => {
    const actions = buildInstitutionLearningActions({ sessions: 3, missingTeachingDetails: 0, notYetPresented: 2, supportNeeded: 1 });
    expect(actions.map(action => action.kind)).toEqual(["presenter_rotation", "support_follow_up", "review_goals"]);
    expect(actions[0].detail).toContain("2 staff members");
    expect(actions[1].detail).toContain("1 participation signal");
  });

  it("asks coordinators to complete missing teaching records without inventing content", () => {
    const actions = buildInstitutionLearningActions({ sessions: 2, missingTeachingDetails: 2, notYetPresented: 0, supportNeeded: 0 });
    expect(actions[0]).toMatchObject({ kind: "complete_teaching_record", count: 2 });
    expect(actions[0].detail).toContain("missing an outcome or learning objectives");
  });
});
