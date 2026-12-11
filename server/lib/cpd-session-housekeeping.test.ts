import { describe, expect, it } from "vitest";
import { closeCutoffDate, housekeepingAction } from "./cpd-session-housekeeping";

const today = "2026-12-11";
describe("CPD session housekeeping", () => {
  it("keeps registration open on the day and for two days after", () => {
    expect(closeCutoffDate(today)).toBe("2026-12-09");
    expect(housekeepingAction({ eventDate: "2026-12-09", lifecycleStatus: "open", isOpen: true, unresolvedAttendees: 0, today })).toBeNull();
    expect(housekeepingAction({ eventDate: today, lifecycleStatus: "open", isOpen: true, unresolvedAttendees: 3, today })).toBeNull();
  });
  it("closes registration after the grace period, to review if anyone is unverified", () => {
    expect(housekeepingAction({ eventDate: "2026-12-03", lifecycleStatus: "open", isOpen: true, unresolvedAttendees: 2, today })?.nextStatus).toBe("attendance_review");
    expect(housekeepingAction({ eventDate: "2026-12-03", lifecycleStatus: "open", isOpen: true, unresolvedAttendees: 0, today })?.nextStatus).toBe("closed");
  });
  it("settles review sessions once nobody is left to verify", () => {
    expect(housekeepingAction({ eventDate: "2026-09-15", lifecycleStatus: "attendance_review", isOpen: false, unresolvedAttendees: 0, today })?.nextStatus).toBe("closed");
    expect(housekeepingAction({ eventDate: "2026-09-15", lifecycleStatus: "attendance_review", isOpen: false, unresolvedAttendees: 1, today })).toBeNull();
  });
  it("never touches closed, voided or undated sessions", () => {
    for (const status of ["closed", "voided", "archived", "certificates_issued"]) {
      expect(housekeepingAction({ eventDate: "2026-01-01", lifecycleStatus: status, isOpen: false, unresolvedAttendees: 0, today })).toBeNull();
    }
    expect(housekeepingAction({ eventDate: null, lifecycleStatus: "open", isOpen: true, unresolvedAttendees: 0, today })).toBeNull();
  });
});
