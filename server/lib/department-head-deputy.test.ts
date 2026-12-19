import { describe, expect, it } from "vitest";
import { endDeputyWithHeadValues, isLiveHeadStatus } from "./department-head-deputy";

describe("Deputy Departmental Head lifecycle", () => {
  it("treats a Deputy as live only while the Head's appointment is active or awaiting acceptance", () => {
    expect(isLiveHeadStatus("active")).toBe(true);
    expect(isLiveHeadStatus("pending_acceptance")).toBe(true);
    expect(isLiveHeadStatus("ended")).toBe(false);
    expect(isLiveHeadStatus("declined")).toBe(false);
    expect(isLiveHeadStatus(null)).toBe(false);
  });

  it("clears the Deputy when the Head is replaced, ended or declines", () => {
    expect(endDeputyWithHeadValues()).toEqual({
      deputyAssignmentStatus: "ended",
      deputyUserId: null,
      deputyAcceptedAt: null,
      deputyDeclinedAt: null,
      deputyDeclineReason: null,
      headAwayFrom: null,
      headAwayUntil: null,
      headAwayNote: null,
    });
  });
});
