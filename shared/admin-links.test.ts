import { describe, expect, it } from "vitest";
import { adminLink } from "./admin-links";
describe("adminLink", () => {
  it("points at the exact item", () => {
    expect(adminLink("/admin/credential-verification", "credential-12")).toBe("/admin/credential-verification?focus=credential-12");
  });
  it("leaves plain pages alone", () => expect(adminLink("/admin")).toBe("/admin"));
});
