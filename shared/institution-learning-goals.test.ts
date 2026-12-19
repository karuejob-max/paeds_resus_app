import { describe, expect, it } from "vitest";
import { buildIndividualLearningGoal } from "./institution-learning-goals";

describe("buildIndividualLearningGoal", () => {
  it("gives a safe first goal when there is no history", () => {
    const goal = buildIndividualLearningGoal(
      { attendedSessions: 0, sessionsPresented: 0, cpdPoints: 0 },
      { attendedSessions: 0, sessionsPresented: 0, cpdPoints: 0 },
      "monthly",
    );
    expect(goal.trend).toBe("no_history");
    expect(goal.attendanceTarget).toBe(1);
    expect(goal.presentationTarget).toBe(1);
    expect(goal.pointsTarget).toBe(1);
    expect(goal.rationale).toContain("not enough prior activity");
  });

  it("sets the next target one step above the person's own previous period", () => {
    const goal = buildIndividualLearningGoal(
      { attendedSessions: 2, sessionsPresented: 1, cpdPoints: 3 },
      { attendedSessions: 1, sessionsPresented: 0, cpdPoints: 2 },
      "quarterly",
    );
    expect(goal.trend).toBe("up");
    expect(goal.attendanceTarget).toBe(2);
    expect(goal.presentationTarget).toBe(1);
    expect(goal.pointsTarget).toBe(3);
    expect(goal.rationale).toContain("own previous period");
  });

  it("does not call a lower period a rank or a competence judgement", () => {
    const goal = buildIndividualLearningGoal(
      { attendedSessions: 0, sessionsPresented: 0, cpdPoints: 0 },
      { attendedSessions: 2, sessionsPresented: 1, cpdPoints: 4 },
      "annual",
    );
    expect(goal.trend).toBe("down");
    expect(goal.attendanceLabel).toContain("3 verified sessions");
    expect(goal.presentationLabel).toContain("2 sessions");
    expect(goal.pointsLabel).toContain("5 CPD points");
  });
});
