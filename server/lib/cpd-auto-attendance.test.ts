import { describe, expect, it } from "vitest";
import { shouldAutoVerify } from "./cpd-auto-attendance";

const base = {
  lifecycleStatus: "open",
  isOpen: true,
  eventDateAt: "2026-12-08",
  today: "2026-12-08",
  requiresQuiz: false,
  quizPassed: false,
  currentStatus: "registered",
};

describe("automatic attendance verification", () => {
  it("verifies someone who registers while the session is open on its day", () => {
    expect(shouldAutoVerify(base)).toBe(true);
    expect(shouldAutoVerify({ ...base, currentStatus: "checked_in" })).toBe(true);
  });

  it("does not verify registrations on another day or after the session closes", () => {
    expect(shouldAutoVerify({ ...base, today: "2026-12-09" })).toBe(false);
    expect(shouldAutoVerify({ ...base, lifecycleStatus: "closed", isOpen: false })).toBe(false);
    expect(shouldAutoVerify({ ...base, eventDateAt: null })).toBe(false);
  });

  it("waits for a required quiz to be passed", () => {
    expect(shouldAutoVerify({ ...base, requiresQuiz: true })).toBe(false);
    expect(shouldAutoVerify({ ...base, requiresQuiz: true, quizPassed: true })).toBe(true);
  });

  it("never overrides a coordinator's excuse or cancellation", () => {
    expect(shouldAutoVerify({ ...base, currentStatus: "excused" })).toBe(false);
    expect(shouldAutoVerify({ ...base, currentStatus: "cancelled" })).toBe(false);
  });
});
