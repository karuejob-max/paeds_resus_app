import { describe, expect, it } from "vitest";
import { eventReportPath } from "./event-report-route";

describe("eventReportPath", () => {
  it("routes under 18 to Care Signal and 18 or over to Code Signal", () => {
    expect(eventReportPath(0)).toBe("/care-signal");
    expect(eventReportPath(17)).toBe("/care-signal");
    expect(eventReportPath(18)).toBe("/code-signal");
    expect(eventReportPath(72)).toBe("/code-signal");
  });
  it("does not guess when the age is missing or impossible", () => {
    expect(eventReportPath(null)).toBeNull();
    expect(eventReportPath(-1)).toBeNull();
    expect(eventReportPath(Number.NaN)).toBeNull();
    expect(eventReportPath(150)).toBeNull();
  });
});
