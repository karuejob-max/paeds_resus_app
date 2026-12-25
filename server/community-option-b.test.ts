import { describe, expect, it } from "vitest";
import {
  canRetryCalendarDelivery,
  createEmailVerificationChallenge,
  decryptVerificationToken,
  encryptVerificationToken,
  isValidVerificationToken,
  mappingMatchesEvent,
  nextDeliveryAfterProviderResult,
  normalizeCommunityEmail,
} from "./community-option-b";

describe("Code Ready Community Option B primitives", () => {
  it("normalizes email and creates a single-use expiring challenge", () => {
    const now = new Date("2026-12-25T12:00:00.000Z");
    const challenge = createEmailVerificationChallenge("  Person@Example.COM ", "test-secret", now, 1_800_000);
    expect(normalizeCommunityEmail(" Person@Example.COM ")).toBe("person@example.com");
    expect(challenge.emailHmac).toHaveLength(64);
    expect(challenge.expiresAt.toISOString()).toBe("2026-12-25T12:30:00.000Z");
    expect(isValidVerificationToken(challenge.token, challenge.tokenHash)).toBe(true);
    expect(isValidVerificationToken("wrong", challenge.tokenHash)).toBe(false);
  });

  it("never retries an unresolved submitted or unknown provider operation", () => {
    expect(canRetryCalendarDelivery("processing", "submitted")).toBe(false);
    expect(canRetryCalendarDelivery("failed_retryable", "unknown")).toBe(false);
    expect(canRetryCalendarDelivery("blocked_manual_review", null)).toBe(false);
    expect(canRetryCalendarDelivery("failed_retryable", "failed")).toBe(true);
  });

  it("encrypts verification tokens for durable outbox retries", () => {
    const encrypted = encryptVerificationToken("single-use-token", "test-secret");
    expect(encrypted).not.toContain("single-use-token");
    expect(decryptVerificationToken(encrypted, "test-secret")).toBe("single-use-token");
    expect(() => decryptVerificationToken(encrypted, "wrong-secret")).toThrow();
  });

  it("moves ambiguous provider results to blocked_manual_review", () => {
    expect(nextDeliveryAfterProviderResult({ eligible: true, leaseOwnerMatches: true, generationMatches: true, outcome: "unknown" })).toEqual({ status: "blocked_manual_review", disposition: "ambiguous_readback" });
  });

  it("records late external success without restoring cancelled work", () => {
    expect(nextDeliveryAfterProviderResult({ eligible: false, leaseOwnerMatches: false, generationMatches: false, outcome: "succeeded" })).toEqual({ status: "cancelled", disposition: "late_external_success" });
  });

  it("requires exact server-controlled event identity, code and time", () => {
    const mapping = { calendarId: "primary", calendarEventId: "event-1", expectedMeetCode: "abc-defg-hij", expectedStartsAt: new Date("2026-12-28T17:00:00.000Z") };
    expect(mappingMatchesEvent(mapping, { calendarId: "primary", eventId: "event-1", meetCode: "abc-defg-hij", startsAt: new Date("2026-12-28T17:00:00.000Z") })).toBe(true);
    expect(mappingMatchesEvent(mapping, { ...mapping, eventId: "event-2" })).toBe(false);
  });
});
