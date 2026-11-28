import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ACCOUNT_ITEMS,
  activeItemId,
  flattenNav,
  getExploreItems,
  getNavModel,
  isNavActive,
} from "./navigation";

const appSource = readFileSync(resolve(__dirname, "../App.tsx"), "utf8");
const routePaths = new Set(
  Array.from(appSource.matchAll(/<Route\s+path="([^"]+)"/g)).map((m) => m[1]),
);

const models = {
  provider: getNavModel({ isAuthenticated: true, workspace: "provider", instructorUnlocked: true }),
  providerNoInstructor: getNavModel({ isAuthenticated: true, workspace: "provider" }),
  institution: getNavModel({ isAuthenticated: true, workspace: "institution" }),
  public: getNavModel({ isAuthenticated: false, workspace: null }),
};

describe("navigation model", () => {
  it("only links to routes that exist", () => {
    const hrefs = [
      ...Object.values(models).flatMap(flattenNav),
      ...ACCOUNT_ITEMS,
      ...getExploreItems(),
    ].map((i) => i.href.split(/[?#]/)[0]);
    const missing = Array.from(new Set(hrefs)).filter((h) => !routePaths.has(h));
    expect(missing).toEqual([]);
  });

  it("has unique ids within each model", () => {
    for (const [name, model] of Object.entries(models)) {
      const own = [...model.primary, ...model.groups.flatMap((g) => g.items)].map((i) => i.id);
      expect({ name, dupes: own.filter((id, i) => own.indexOf(id) !== i) }).toEqual({ name, dupes: [] });
    }
  });

  it("shows Instructor only once the portal is unlocked", () => {
    expect(models.provider.primary.some((i) => i.id === "instructor")).toBe(true);
    expect(models.providerNoInstructor.primary.some((i) => i.id === "instructor")).toBe(false);
  });

  it("keeps ResusGPS as the centre tab and the only emergency item", () => {
    const tabs = models.provider.tabs;
    expect(tabs).toHaveLength(4);
    expect(tabs[2].href).toBe("/resus");
    expect(tabs[2].emergency).toBe(true);
    const emergencies = flattenNav(models.provider).filter((i) => i.emergency);
    expect(new Set(emergencies.map((i) => i.href))).toEqual(new Set(["/resus"]));
  });

  it("puts Care Signal and Code Signal side by side and never mixes in Safe-Truth", () => {
    const report = models.provider.groups.find((g) => g.id === "report");
    expect(report?.items.map((i) => i.href)).toEqual(["/care-signal", "/code-signal"]);
    expect(flattenNav(models.provider).some((i) => i.href === "/safe-truth")).toBe(false);
    expect(getExploreItems().find((i) => i.href === "/safe-truth")?.label).toMatch(/Safe-Truth/);
  });

  it("offers ResusGPS to signed-out visitors and gives only providers a bottom bar", () => {
    expect(models.public.primary[0].href).toBe("/resus");
    expect(models.provider.hasBottomBar).toBe(true);
    expect(models.institution.hasBottomBar).toBe(false);
    expect(models.public.hasBottomBar).toBe(false);
  });

  it("treats a signed-in user with no workspace as public rather than crashing", () => {
    expect(getNavModel({ isAuthenticated: true, workspace: null }).audience).toBe("public");
  });
});

describe("isNavActive", () => {
  it("matches '/' only exactly", () => {
    expect(isNavActive({ href: "/" }, "/")).toBe(true);
    expect(isNavActive({ href: "/" }, "/home")).toBe(false);
  });

  it("matches nested paths but not look-alike siblings", () => {
    expect(isNavActive({ href: "/fellowship" }, "/fellowship/course/3")).toBe(true);
    expect(isNavActive({ href: "/learn" }, "/learning/guide")).toBe(false);
    expect(isNavActive({ href: "/learn" }, "/learn")).toBe(true);
  });

  it("ignores query strings and hashes on both sides", () => {
    expect(isNavActive({ href: "/my-progress?section=records" }, "/my-progress")).toBe(true);
    expect(isNavActive({ href: "/my-progress" }, "/my-progress?x=1#top")).toBe(true);
  });

  it("lets a tab claim related routes", () => {
    const report = models.provider.tabs[3];
    expect(report.menu?.map((m) => m.href)).toEqual(["/care-signal", "/code-signal"]);
    expect(isNavActive(report, "/care-signal")).toBe(true);
    expect(isNavActive(report, "/code-signal")).toBe(true);
    expect(isNavActive(report, "/safe-truth")).toBe(false);
  });
});

describe("activeItemId", () => {
  it("marks only the most specific match in a group", () => {
    const learn = models.provider.groups.find((g) => g.id === "learn")!;
    expect(activeItemId(learn.items, "/fellowship/about")).toBe("fellowship-guide");
    expect(activeItemId(learn.items, "/fellowship")).toBe("fellowship");
    expect(activeItemId(learn.items, "/fellowship/course/2")).toBe("fellowship");
    expect(activeItemId(learn.items, "/nowhere")).toBeNull();
  });
});
