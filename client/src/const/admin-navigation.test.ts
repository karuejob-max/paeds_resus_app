import { describe, expect, it } from "vitest";
import { adminNavigationGroups, adminPrimaryRoutes } from "./admin-navigation";

describe("admin navigation", () => {
  it("keeps Life Support pages together", () => {
    const group = adminNavigationGroups.find(g => g.label === "Life Support")!;
    const hrefs = group.items.map(i => i.href);
    expect(hrefs).toEqual(expect.arrayContaining([
      "/admin/aha-proof-review", "/admin/nerp-verification", "/admin/ierp-campaigns", "/admin/completion-records", "/admin/acls-review",
    ]));
  });
  it("keeps professional verifications separate and counted", () => {
    const item = adminPrimaryRoutes.find(i => i.href === "/admin/credential-verification");
    expect(item?.countKey).toBe("credentials");
  });
  it("has no duplicate routes", () => {
    const hrefs = adminPrimaryRoutes.map(i => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});
