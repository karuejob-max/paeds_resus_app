import { describe, expect, it } from "vitest";
import { isExpectedClientError, scrubSentryEvent } from "./sentry-scrub";

describe("sentry scrub", () => {
  it("removes people and payloads but keeps the error context", () => {
    const e = scrubSentryEvent({ user: { id: 7, email: "a@b.c", ip_address: "1.1.1.1" }, request: { url: "https://x.com/p?token=1", data: { name: "x" }, cookies: "c", headers: { a: 1 }, query_string: "token=1" }, breadcrumbs: [{ message: "click", data: { email: "a@b.c" } }], extra: { patient: 1 } });
    expect(e.user).toEqual({ id: "7" });
    expect(e.request).toEqual({ url: "https://x.com/p" });
    expect(e.breadcrumbs?.[0].data).toBeUndefined();
    expect(e.extra).toBeUndefined();
  });
  it("does not report the user's own situation as a bug", () => {
    expect(isExpectedClientError("UNAUTHORIZED")).toBe(true);
    expect(isExpectedClientError("INTERNAL_SERVER_ERROR")).toBe(false);
  });
});
