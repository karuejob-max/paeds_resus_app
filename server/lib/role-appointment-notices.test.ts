import { describe, expect, it } from "vitest";
import { buildRoleAppointmentEmail, productRoleLabel } from "./role-appointment-notices";

describe("role appointment emails", () => {
  it("links to the accept page and says acceptance is needed", () => {
    const m = buildRoleAppointmentEmail({ baseUrl: "https://www.paedsresus.com", name: "Grace Wanjiru", title: "Departmental Head role assigned — acceptance required", body: "You were assigned Departmental Head for Paediatrics.", actionUrl: "/my-shift?tab=team", institutionName: "Demo Hospital", needsAcceptance: true });
    expect(m.subject).toBe("Action needed: Departmental Head role assigned");
    expect(m.html).toContain("https://www.paedsresus.com/my-shift?tab=team");
    expect(m.html).toContain("Accept or decline this role");
    expect(m.html).toContain("Hello Grace");
    expect(m.text).toContain("Demo Hospital");
  });
  it("uses the full platform names for chairs and deputy chairs", () => {
    expect(productRoleLabel("cpd_deputy_coordinator")).toBe("Deputy CPD Chairperson");
    expect(productRoleLabel("iers_deputy_chair")).toBe("Deputy Emergency Readiness Chair");
  });
  it("escapes markup in names and bodies", () => {
    const m = buildRoleAppointmentEmail({ baseUrl: "https://x", name: "<b>A</b>", title: "T", body: "<script>", actionUrl: "/institution", needsAcceptance: false });
    expect(m.html).not.toContain("<script>");
  });
});
