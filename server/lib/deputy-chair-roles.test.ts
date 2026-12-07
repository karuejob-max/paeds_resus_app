import { describe, expect, it } from "vitest";
import { isKnownProductRole, selectMatchingProductRole } from "./institution-product-roles";

const row = (roleKey: string, userId = 7) => ({ roleKey, roleStatus: "active", userId, invitedEmail: "g@x.org" });

describe("deputy chairs", () => {
  it("are valid product roles", () => {
    expect(isKnownProductRole("cpd_portal", "cpd_deputy_coordinator")).toBe(true);
    expect(isKnownProductRole("iers", "iers_deputy_chair")).toBe(true);
  });
  it("hold the chair's authority and resolve to the chair role", () => {
    expect(selectMatchingProductRole([row("cpd_deputy_coordinator")], { userId: 7 }, ["cpd_coordinator"])).toBe("cpd_coordinator");
    expect(selectMatchingProductRole([row("iers_deputy_chair")], { userId: 7 }, ["iers_chair", "iers_governance"])).toBe("iers_chair");
  });
  it("do not grant authority the chair role would not", () => {
    expect(selectMatchingProductRole([row("cpd_deputy_coordinator")], { userId: 7 }, ["iers_chair"])).toBeUndefined();
    expect(selectMatchingProductRole([row("cpd_deputy_coordinator")], { userId: 7 }, ["cpd_reviewer"])).toBeUndefined();
  });
  it("allow several deputies at once", () => {
    const rows = [row("cpd_deputy_coordinator", 1), row("cpd_deputy_coordinator", 2)];
    expect(selectMatchingProductRole(rows, { userId: 2 }, ["cpd_coordinator"])).toBe("cpd_coordinator");
  });
});
