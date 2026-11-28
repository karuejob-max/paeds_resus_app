import { describe, expect, it } from "vitest";
import { bucketCpdSession, filterCpdSessions } from "./cpd-session-list";

const events = [
  { id: 1, name: "Paediatric sepsis", presenterName: "Wanjiru", lifecycleStatus: "open", isOpen: true },
  { id: 2, name: "Grand rounds", presenterName: "Otieno", lifecycleStatus: "closed", isOpen: false },
  { id: 3, name: "M&M review", presenterName: "Achieng", lifecycleStatus: "certificates_issued", isOpen: false },
  { id: 4, name: "Wrong entry", presenterName: null, lifecycleStatus: "voided", isOpen: false },
  { id: 5, name: "Skills lab", presenterName: "Kamau", lifecycleStatus: "scheduled", isOpen: false },
];

describe("CPD session list", () => {
  it("buckets by lifecycle", () => {
    expect(events.map(bucketCpdSession)).toEqual(["upcoming", "past", "past", "other", "upcoming"]);
  });
  it("filters by bucket and search across title and presenter", () => {
    expect(filterCpdSessions(events, "upcoming", "").map(e => e.id)).toEqual([1, 5]);
    expect(filterCpdSessions(events, "past", "").map(e => e.id)).toEqual([2, 3]);
    expect(filterCpdSessions(events, "all", "otieno").map(e => e.id)).toEqual([2]);
    expect(filterCpdSessions(events, "all", "  SEPSIS ").map(e => e.id)).toEqual([1]);
    expect(filterCpdSessions(events, "all", "").length).toBe(5);
  });
});
