import { describe, expect, it } from "vitest";
import { sessionsOverlap } from "./cpd-session-overlap";

const cne = { eventDateAt: "2026-12-08", scheduledStartTime: "07:30", scheduledEndTime: "09:30" };

describe("concurrent CPD sessions", () => {
  it("blocks a person from two sessions whose times overlap on the same day", () => {
    expect(sessionsOverlap(cne, { eventDateAt: "2026-12-08", scheduledStartTime: "07:30", scheduledEndTime: "08:30" })).toBe(true);
    expect(sessionsOverlap(cne, { eventDateAt: new Date("2026-12-08T00:00:00Z"), scheduledStartTime: "09:00", scheduledEndTime: "10:00" })).toBe(true);
  });

  it("allows back-to-back sessions and sessions on other days", () => {
    expect(sessionsOverlap(cne, { eventDateAt: "2026-12-08", scheduledStartTime: "09:30", scheduledEndTime: "10:30" })).toBe(false);
    expect(sessionsOverlap(cne, { eventDateAt: "2026-12-09", scheduledStartTime: "07:30", scheduledEndTime: "08:30" })).toBe(false);
  });

  it("never blocks when a session has no date or times to compare", () => {
    expect(sessionsOverlap(cne, { eventDateAt: "2026-12-08", scheduledStartTime: null, scheduledEndTime: null })).toBe(false);
    expect(sessionsOverlap(cne, { eventDateAt: null, scheduledStartTime: "07:30", scheduledEndTime: "09:30" })).toBe(false);
  });
});
