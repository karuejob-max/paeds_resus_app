import { describe, expect, it } from "vitest";
import { summarizeRoleAnswers } from "./iers-role-answers";

describe("summarizeRoleAnswers", () => {
  it("counts each person once and flags those who had accepted no role", () => {
    const result = summarizeRoleAnswers([
      { activationEventId: 1, providerUserId: 10, assignmentStatus: "accepted" },
      { activationEventId: 1, providerUserId: 11, assignmentStatus: "pending_acceptance" },
      { activationEventId: 1, providerUserId: 12, assignmentStatus: "pending_acceptance" },
      { activationEventId: 1, providerUserId: 12, assignmentStatus: "accepted" },
      { activationEventId: 2, providerUserId: 10, assignmentStatus: "pending_acceptance" },
    ]);
    expect(result.get(1)).toEqual({ paged: 3, notYetAccepted: 1 });
    expect(result.get(2)).toEqual({ paged: 1, notYetAccepted: 1 });
    expect(result.get(3)).toBeUndefined();
  });
});
