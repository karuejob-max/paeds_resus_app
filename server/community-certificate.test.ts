import { describe, expect, it } from "vitest";
import {
  hashCommunityCertificateToken,
  isActiveCommunityCertificate,
  isEligibleCommunityCertificate,
} from "./community-certificate";

describe("Code Ready Community certificate policy", () => {
  it("requires a completed session and attended state", () => {
    expect(isEligibleCommunityCertificate({ sessionStatus: "scheduled", attendanceState: "attended" })).toBe(false);
    expect(isEligibleCommunityCertificate({ sessionStatus: "completed", attendanceState: "registered" })).toBe(false);
    expect(isEligibleCommunityCertificate({ sessionStatus: "completed", attendanceState: "checked_in" })).toBe(false);
    expect(isEligibleCommunityCertificate({ sessionStatus: "completed", attendanceState: "no_show" })).toBe(false);
    expect(isEligibleCommunityCertificate({ sessionStatus: "completed", attendanceState: "attended" })).toBe(true);
  });

  it("treats revoked certificates as inactive", () => {
    expect(isActiveCommunityCertificate({ revokedAt: null })).toBe(true);
    expect(isActiveCommunityCertificate({ revokedAt: undefined })).toBe(true);
    expect(isActiveCommunityCertificate({ revokedAt: new Date("2026-12-26T19:00:00Z") })).toBe(false);
  });

  it("hashes download tokens deterministically without storing the token", () => {
    const token = "test-certificate-token-12345678901234567890";
    const first = hashCommunityCertificateToken(token);
    expect(first).toHaveLength(64);
    expect(first).toBe(hashCommunityCertificateToken(token));
    expect(first).not.toContain(token);
    expect(first).not.toBe(hashCommunityCertificateToken(`${token}-different`));
  });
});
