import { describe, expect, it } from "vitest";
import { departmentAlertsPath, leadersFromHeadRows, utlDeclineAlertText } from "./department-alerts";

describe("department leads who get alerts", () => {
  it("includes the accepted Head and the accepted Deputy while the Head's appointment is live", () => {
    expect(leadersFromHeadRows([{ userId: 1, status: "active", deputyUserId: 2, deputyStatus: "active" }])).toEqual([1, 2]);
    expect(leadersFromHeadRows([{ userId: 1, status: "pending_acceptance", deputyUserId: 2, deputyStatus: "active" }])).toEqual([2]);
  });

  it("leaves out a Deputy whose Head has gone, and anyone who has not accepted", () => {
    expect(leadersFromHeadRows([{ userId: 1, status: "ended", deputyUserId: 2, deputyStatus: "active" }])).toEqual([]);
    expect(leadersFromHeadRows([{ userId: 1, status: "declined", deputyUserId: 2, deputyStatus: "active" }])).toEqual([]);
    expect(leadersFromHeadRows([{ userId: 1, status: "active", deputyUserId: 2, deputyStatus: "pending_acceptance" }])).toEqual([1]);
  });
});

describe("UTL decline alert", () => {
  const shiftDate = new Date("2026-12-18T00:00:00Z");

  it("says who arranges the replacement when the department has no ERCo", () => {
    const text = utlDeclineAlertText({ departmentName: "Male Surgical", shiftType: "night", shiftDate, reason: "Off sick", hasDepartmentErco: false });
    expect(text.title).toBe("UTL duty declined — replacement required");
    expect(text.body).toContain("Male Surgical: the UTL declined the night duty on Fri 18 Dec.");
    expect(text.body).toContain("no ERCo, so the replacement is for the Departmental Head or Deputy to arrange");
    expect(text.body).toContain("Reason given: Off sick");
  });

  it("names the ERCo as the owner when there is one", () => {
    const text = utlDeclineAlertText({ departmentName: "Casualty", shiftType: "morning", shiftDate, hasDepartmentErco: true });
    expect(text.body).toContain("The department ERCo arranges the replacement");
    expect(text.body).not.toContain("Reason given");
  });

  it("links leads to Home in their Departmental Head workspace at that hospital", () => {
    expect(departmentAlertsPath(7)).toBe("/institution?institutionId=7&workspace=head");
  });
});
