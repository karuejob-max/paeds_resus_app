import { describe, expect, it } from "vitest";
import { redactCalendarProviderError } from "./community-calendar-worker";

describe("Code Ready Community Calendar provider diagnostics", () => {
  it("redacts a Google API status and reason without exposing raw error text", () => {
    const error = Object.assign(new Error("private credential and request details"), {
      response: {
        status: 404,
        data: {
          error: {
            status: "NOT_FOUND",
            errors: [{ reason: "notFound" }],
          },
        },
      },
    });

    expect(redactCalendarProviderError(error)).toBe(
      "Google Calendar provider read failed (HTTP 404; reason=notFound)."
    );
    expect(redactCalendarProviderError(error)).not.toContain("private credential");
  });

  it("does not trust arbitrary provider text as a diagnostic reason", () => {
    expect(redactCalendarProviderError(new Error("secret=do-not-log"))).toBe(
      "Google Calendar provider read failed (reason=unknown)."
    );
  });

  it("handles Google error payloads when status is top-level or the error body is a string", () => {
    expect(redactCalendarProviderError({ status: 404, response: { data: { error: "notFound" } } })).toBe(
      "Google Calendar provider read failed (HTTP 404; reason=notFound)."
    );
    expect(redactCalendarProviderError({ code: "403", errors: [{ reason: "forbidden" }] })).toBe(
      "Google Calendar provider read failed (HTTP 403; reason=forbidden)."
    );
  });

  it("preserves an explicit authoritative mapping mismatch", () => {
    expect(redactCalendarProviderError(new Error("Calendar mapping mismatch; attendee mutation blocked for manual review."))).toBe(
      "Calendar mapping mismatch; attendee mutation blocked for manual review."
    );
  });
});
