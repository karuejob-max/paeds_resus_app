import { describe, expect, it, vi } from "vitest";

vi.mock("../services/analytics.service", () => ({
  trackEvent: vi.fn(async () => undefined),
  trackPageView: vi.fn(async () => undefined),
  trackButtonClick: vi.fn(async () => undefined),
  trackFormSubmission: vi.fn(async () => undefined),
  trackCourseEnrollment: vi.fn(async () => undefined),
  trackPaymentCompletion: vi.fn(async () => undefined),
  calculateAnalyticsMetrics: vi.fn(async () => ({})),
}));

import { eventsRouter } from "../routers/events";

function anonymousCaller(ip: string) {
  return eventsRouter.createCaller({ user: null, req: { headers: { "cf-connecting-ip": ip }, socket: {} }, res: {} } as never);
}

describe("telemetry endpoints", () => {
  it("rate limits one address but not another", async () => {
    const caller = anonymousCaller("203.0.113.9");
    const input = { eventType: "x", eventName: "y", sessionId: "s" };
    for (let i = 0; i < 120; i++) await caller.trackEvent(input);
    await expect(caller.trackEvent(input)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    await expect(anonymousCaller("203.0.113.10").trackEvent(input)).resolves.toEqual({ success: true });
  });

  it("rejects oversized event data", async () => {
    const caller = anonymousCaller("203.0.113.11");
    await expect(caller.trackEvent({ eventType: "x", eventName: "y", sessionId: "s", eventData: { blob: "a".repeat(5000) } })).rejects.toThrow();
  });
});
