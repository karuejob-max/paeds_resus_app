import { describe, expect, it } from "vitest";
import { bucketCpdSession, cpdEventTypeLabel, filterCpdSessions, todayEatIso } from "./cpd-session-list";

const today = "2026-12-11";
const events = [
  { id: 1, name: "Paediatric sepsis", presenterName: "Wanjiru", lifecycleStatus: "open", isOpen: true, eventDate: "2026-12-15" },
  { id: 2, name: "Grand rounds", presenterName: "Otieno", lifecycleStatus: "closed", isOpen: false, eventDate: "2026-11-01" },
  { id: 3, name: "M&M review", presenterName: "Achieng", lifecycleStatus: "attendance_review", isOpen: false, eventDate: "2026-10-01", attendeeCount: 9, verifiedAttendanceCount: 9 },
  { id: 4, name: "Wrong entry", presenterName: null, lifecycleStatus: "voided", isOpen: false, eventDate: "2026-12-01" },
  { id: 5, name: "Skills lab", presenterName: "Kamau", lifecycleStatus: "scheduled", isOpen: false, eventDate: null },
  { id: 6, name: "Craniotomy", presenterName: "Arabel", lifecycleStatus: "open", isOpen: true, eventDate: "2026-12-03", attendeeCount: 2, verifiedAttendanceCount: 0 },
  { id: 7, name: "Today CNE", presenterName: "Leah", lifecycleStatus: "open", isOpen: true, eventDate: today },
];

describe("CPD session list", () => {
  it("buckets by date and what still needs doing, not lifecycle alone", () => {
    expect(events.map(e => bucketCpdSession(e, today))).toEqual(["upcoming", "past", "past", "other", "upcoming", "attention", "upcoming"]);
  });
  it("filters by bucket and search across title and presenter", () => {
    expect(filterCpdSessions(events, "upcoming", "", today).map(e => e.id)).toEqual([1, 5, 7]);
    expect(filterCpdSessions(events, "attention", "", today).map(e => e.id)).toEqual([6]);
    expect(filterCpdSessions(events, "all", "otieno", today).map(e => e.id)).toEqual([2]);
    expect(filterCpdSessions(events, "all", "  SEPSIS ", today).map(e => e.id)).toEqual([1]);
  });
  it("labels session types for people", () => {
    expect(cpdEventTypeLabel("cpd_general")).toBe("CPD");
    expect(cpdEventTypeLabel("CNE")).toBe("CNE");
    expect(cpdEventTypeLabel("something_new")).toBe("Something new");
  });
  it("uses East Africa Time for today", () => {
    expect(todayEatIso(new Date("2026-12-10T22:30:00Z"))).toBe("2026-12-11");
  });
});
