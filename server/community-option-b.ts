import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const COMMUNITY_DELIVERY_STATUSES = [
  "pending", "processing", "invited", "confirmed_by_readback", "failed_retryable",
  "failed_permanent", "blocked_manual_review", "cancelled", "superseded",
] as const;
export type CommunityDeliveryStatus = typeof COMMUNITY_DELIVERY_STATUSES[number];
export const COMMUNITY_PROVIDER_OUTCOMES = [
  "submitted", "succeeded", "failed", "unknown", "succeeded_after_cancel",
  "succeeded_after_identity_supersession", "succeeded_after_mapping_change",
] as const;
export type CommunityProviderOutcome = typeof COMMUNITY_PROVIDER_OUTCOMES[number];

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const encryptionKey = (secret: string) => createHash("sha256").update(`community-token:${secret}`).digest();

export function normalizeCommunityEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function protectCommunityValue(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function createEmailVerificationChallenge(email: string, secret: string, now = new Date(), ttlMs = 30 * 60 * 1000) {
  const token = randomBytes(32).toString("base64url");
  const normalizedEmail = normalizeCommunityEmail(email);
  return {
    token,
    tokenHash: sha256(token),
    emailHmac: protectCommunityValue(normalizedEmail, secret),
    normalizedEmail,
    expiresAt: new Date(now.getTime() + ttlMs),
  };
}

export function isValidVerificationToken(token: string, expectedHash: string): boolean {
  const actual = Buffer.from(sha256(token), "utf8");
  const expected = Buffer.from(expectedHash, "utf8");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function encryptVerificationToken(token: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(secret), iv);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString("base64url")).join(".");
}

export function decryptVerificationToken(payload: string, secret: string): string {
  const [ivText, tagText, ciphertextText] = payload.split(".");
  if (!ivText || !tagText || !ciphertextText) throw new Error("Invalid encrypted verification token.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(secret), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertextText, "base64url")), decipher.final()]).toString("utf8");
}

export function canRetryCalendarDelivery(status: CommunityDeliveryStatus, providerOutcome: CommunityProviderOutcome | null): boolean {
  if (status === "cancelled" || status === "superseded" || status === "blocked_manual_review") return false;
  return providerOutcome !== "submitted" && providerOutcome !== "unknown";
}

export function nextDeliveryAfterProviderResult(args: {
  eligible: boolean;
  leaseOwnerMatches: boolean;
  generationMatches: boolean;
  outcome: CommunityProviderOutcome;
}): { status: CommunityDeliveryStatus; disposition: "normal" | "late_external_success" | "late_external_failure" | "ambiguous_readback" } {
  const { eligible, leaseOwnerMatches, generationMatches, outcome } = args;
  if (outcome === "unknown") return { status: "blocked_manual_review", disposition: "ambiguous_readback" };
  if (!eligible || !leaseOwnerMatches || !generationMatches) {
    return {
      status: outcome === "succeeded" ? "cancelled" : "cancelled",
      disposition: outcome === "succeeded" ? "late_external_success" : "late_external_failure",
    };
  }
  return outcome === "succeeded"
    ? { status: "invited", disposition: "normal" }
    : { status: "failed_retryable", disposition: "normal" };
}

export function mappingMatchesEvent(mapping: { calendarId: string; calendarEventId: string; expectedMeetCode: string; expectedStartsAt: Date }, event: { calendarId: string; eventId: string; meetCode: string | null; startsAt: Date }): boolean {
  return mapping.calendarId === event.calendarId && mapping.calendarEventId === event.eventId && mapping.expectedMeetCode === event.meetCode && mapping.expectedStartsAt.getTime() === event.startsAt.getTime();
}
