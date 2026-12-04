import { describe, expect, it } from "vitest";
import { buildAlertReasons, niceDate } from "./alert-reasons";

describe("buildAlertReasons", () => {
  it("puts an ERT role first, then the next shift", () => {
    const r = buildAlertReasons({
      roles: [{ roleKey: "airway", roleScope: "ert_member", status: "accepted", shiftDate: "2026-12-07", shiftType: "night" }],
      nextShift: { date: "2026-12-07", label: "Night", startTime: "17:30", endTime: "07:30" },
    });
    expect(r[0]).toContain("AIRWAY on the night shift on Mon 7 Dec");
    expect(r[1]).toBe("Your next shift: Mon 7 Dec, Night (17:30–07:30). We will remind you the evening before.");
  });
  it("falls back to a plain reason when nothing is scheduled", () => {
    expect(buildAlertReasons({ roles: [], nextShift: null })).toHaveLength(1);
  });
  it("formats dates", () => expect(niceDate("2026-12-04")).toBe("Fri 4 Dec"));
});
