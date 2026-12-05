import { describe, expect, it, vi } from "vitest";
import { LEGACY_REDIRECTS, legacyRedirects } from "./legacy-redirects";

function run(method: string, path: string) {
  const res = { redirect: vi.fn() };
  const next = vi.fn();
  legacyRedirects()({ method, path } as never, res as never, next);
  return { res, next };
}

describe("legacyRedirects", () => {
  it("permanently redirects every old URL, with or without a trailing slash", () => {
    for (const [from, to] of Object.entries(LEGACY_REDIRECTS)) {
      expect(run("GET", from).res.redirect).toHaveBeenCalledWith(301, to);
      expect(run("GET", `${from}/`).res.redirect).toHaveBeenCalledWith(301, to);
    }
  });
  it("leaves live pages and non-GET requests alone", () => {
    expect(run("GET", "/resources").next).toHaveBeenCalled();
    expect(run("POST", "/join-us").next).toHaveBeenCalled();
  });
});
