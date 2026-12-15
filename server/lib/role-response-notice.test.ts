import { describe, expect, it } from "vitest";
import { formatDepartmentAtHospital, roleResponseNoticeText } from "./role-response-notice";

describe("role notice wording", () => {
  it("names the department and hospital, never a raw id", () => {
    expect(formatDepartmentAtHospital("Male Surgical", "Mathari Hospital")).toBe("Male Surgical at Mathari Hospital");
    expect(formatDepartmentAtHospital("Male Surgical", null)).toBe("Male Surgical");
    expect(formatDepartmentAtHospital(null, "Mathari Hospital")).toBe("your department at Mathari Hospital");
    expect(formatDepartmentAtHospital("  ", "")).toBe("your department");
  });

  it("tells the appointer about an acceptance", () => {
    const text = roleResponseNoticeText({ responderName: "Jane Wanjiru", roleLabel: "ERCo", place: "Casualty at Mathari Hospital", response: "accept" });
    expect(text.title).toBe("ERCo role accepted");
    expect(text.body).toBe("Jane Wanjiru accepted the ERCo role for Casualty at Mathari Hospital.");
  });

  it("tells the appointer about a decline with the reason and the next step", () => {
    const text = roleResponseNoticeText({ responderName: "Jane Wanjiru", roleLabel: "Deputy ERCo", place: "Casualty", response: "decline", declineReason: "On leave in January" });
    expect(text.title).toBe("Deputy ERCo role declined");
    expect(text.body).toContain("Their reason: On leave in January");
    expect(text.body).toContain("You can appoint someone else.");
  });
});
