import { describe, expect, it } from "vitest";
import {
  addCadence,
  buildResponseTrends,
  classifyDrillSchedule,
  matchDepartmentId,
  median,
  nextDrillDueAt,
  percentile,
  summariseResponses,
  trendMonths,
  trendWindowStart,
  type ResponseSample,
} from "./iers-drill-programme";

const d = (iso: string) => new Date(iso);

describe("addCadence", () => {
  it("steps weekly and fortnightly by days", () => {
    expect(addCadence(d("2026-12-01T08:00:00Z"), "weekly").toISOString()).toBe("2026-12-08T08:00:00.000Z");
    expect(addCadence(d("2026-12-01T08:00:00Z"), "fortnightly").toISOString()).toBe("2026-12-15T08:00:00.000Z");
  });

  it("keeps the day of month and clamps to the month end", () => {
    expect(addCadence(d("2026-01-15T08:00:00Z"), "monthly").toISOString()).toBe("2026-02-15T08:00:00.000Z");
    expect(addCadence(d("2026-01-31T08:00:00Z"), "monthly").toISOString()).toBe("2026-02-28T08:00:00.000Z");
    expect(addCadence(d("2026-11-30T08:00:00Z"), "quarterly").toISOString()).toBe("2027-02-28T08:00:00.000Z");
  });
});

describe("nextDrillDueAt", () => {
  it("stays anchored to the original rhythm when a drill runs late", () => {
    // Due 1 Dec, done 20 Dec: next is still 1 Jan, not 20 Jan.
    expect(nextDrillDueAt(d("2026-12-01T08:00:00Z"), "monthly", d("2026-12-20T10:00:00Z")).toISOString()).toBe("2027-01-01T08:00:00.000Z");
  });

  it("skips steps already in the past instead of stacking overdue drills", () => {
    expect(nextDrillDueAt(d("2026-09-01T08:00:00Z"), "monthly", d("2026-12-10T10:00:00Z")).toISOString()).toBe("2027-01-01T08:00:00.000Z");
  });
});

describe("classifyDrillSchedule", () => {
  const now = d("2026-12-10T10:00:00Z");
  it("marks a paused rhythm paused whatever its drill", () => {
    expect(classifyDrillSchedule({ isActive: false, openDrill: null, now })).toBe("paused");
  });
  it("flags a planned drill past its time as overdue", () => {
    expect(classifyDrillSchedule({ isActive: true, openDrill: { status: "planned", scheduledAt: d("2026-12-09T10:00:00Z") }, now })).toBe("overdue");
  });
  it("flags a drill within 7 days as due soon, later as on track", () => {
    expect(classifyDrillSchedule({ isActive: true, openDrill: { status: "planned", scheduledAt: d("2026-12-15T10:00:00Z") }, now })).toBe("due_soon");
    expect(classifyDrillSchedule({ isActive: true, openDrill: { status: "planned", scheduledAt: d("2026-12-30T10:00:00Z") }, now })).toBe("on_track");
  });
  it("treats an in-progress drill as on track and no drill as a gap", () => {
    expect(classifyDrillSchedule({ isActive: true, openDrill: { status: "in_progress", scheduledAt: d("2026-12-01T10:00:00Z") }, now })).toBe("on_track");
    expect(classifyDrillSchedule({ isActive: true, openDrill: null, now })).toBe("no_open_drill");
  });
});

describe("statistics", () => {
  it("computes median and nearest-rank p90", () => {
    expect(median([])).toBeNull();
    expect(median([300, 100, 200])).toBe(200);
    expect(median([100, 200])).toBe(150);
    expect(percentile([10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 90)).toBe(90);
    expect(percentile([42], 90)).toBe(42);
  });

  it("counts unmeasured events but leaves them out of times and the target rate", () => {
    const sample = (responseSeconds: number | null): ResponseSample => ({ source: "drill", occurredAt: d("2026-12-01T00:00:00Z"), responseSeconds, targetSeconds: 180, departmentId: 1, scenario: "code_blue" });
    const stats = summariseResponses([sample(120), sample(240), sample(null)]);
    expect(stats).toEqual({ events: 3, measured: 2, medianSeconds: 180, p90Seconds: 240, withinTargetPct: 50 });
  });
});

describe("buildResponseTrends", () => {
  const now = d("2026-12-10T10:00:00Z");
  it("lists the window's months oldest first", () => {
    expect(trendMonths(now, 3)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(trendWindowStart(now, 3).toISOString()).toBe("2026-10-01T00:00:00.000Z");
  });

  it("separates drills from real activations by month and by unit", () => {
    const samples: ResponseSample[] = [
      { source: "drill", occurredAt: d("2026-11-03T09:00:00Z"), responseSeconds: 90, targetSeconds: 180, departmentId: 1, scenario: "code_blue" },
      { source: "drill", occurredAt: d("2026-12-02T09:00:00Z"), responseSeconds: 150, targetSeconds: 180, departmentId: 1, scenario: "code_blue" },
      { source: "activation", occurredAt: d("2026-12-05T03:00:00Z"), responseSeconds: 300, targetSeconds: 180, departmentId: 1, scenario: "code_blue" },
      { source: "activation", occurredAt: d("2026-12-06T03:00:00Z"), responseSeconds: 60, targetSeconds: 180, departmentId: 2, scenario: "neonatal" },
      // Outside the window: ignored.
      { source: "activation", occurredAt: d("2026-08-01T03:00:00Z"), responseSeconds: 999, targetSeconds: 180, departmentId: 1, scenario: "code_blue" },
    ];
    const trends = buildResponseTrends(samples, now, 3);
    expect(trends.months.map(month => month.month)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(trends.months[0].drill.events).toBe(0);
    expect(trends.months[1].drill.medianSeconds).toBe(90);
    expect(trends.months[2].drill.medianSeconds).toBe(150);
    expect(trends.months[2].activation.events).toBe(2);
    expect(trends.overall.activation.withinTargetPct).toBe(50);
    // Slowest unit first.
    expect(trends.byUnit[0]).toMatchObject({ departmentId: 1, scenario: "code_blue" });
    expect(trends.byUnit[0].activation.medianSeconds).toBe(300);
    expect(trends.byUnit[1]).toMatchObject({ departmentId: 2, scenario: "neonatal" });
  });
});

describe("matchDepartmentId", () => {
  const departments = [
    { id: 1, departmentName: "PICU" },
    { id: 2, departmentName: "Newborn Unit" },
  ];
  const exact = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  it("matches a free-text label to one department", () => {
    expect(matchDepartmentId(" picu ", departments, exact)).toBe(1);
  });
  it("returns null for blank, unknown or ambiguous labels", () => {
    expect(matchDepartmentId(null, departments, exact)).toBeNull();
    expect(matchDepartmentId("Theatre", departments, exact)).toBeNull();
    expect(matchDepartmentId("x", departments, () => true)).toBeNull();
  });
});
