import { describe, expect, it } from "vitest";
import {
  clinicalLicenceBlockMessage,
  evaluateClinicalLicenceRows,
} from "./professional-credential-safety";

const now = new Date("2026-08-28T00:00:00.000Z");

function row(overrides: Partial<{
  status: string;
  jurisdiction: string | null;
  credentialNumber: string | null;
  issuedAt: Date | null;
  expiresAt: Date | null;
  evidenceKey: string | null;
}> = {}) {
  return {
    status: "verified",
    jurisdiction: "Kenya",
    credentialNumber: "NCK-12345",
    issuedAt: new Date("2024-01-01T00:00:00.000Z"),
    expiresAt: new Date("2027-01-01T00:00:00.000Z"),
    evidenceKey: "qa/licence.pdf",
    ...overrides,
  };
}

describe("professional credential ERT safety policy", () => {
  it("fails closed when no regulatory licence exists", () => {
    const decision = evaluateClinicalLicenceRows([], now);
    expect(decision).toEqual({ allowed: false, reason: "missing" });
    expect(clinicalLicenceBlockMessage("missing")).toContain("Licence number");
  });

  it("explains when a legacy profile licence must be resubmitted as structured evidence", () => {
    expect(clinicalLicenceBlockMessage("legacy_profile")).toContain("older profile record");
    expect(clinicalLicenceBlockMessage("legacy_profile")).toContain("Professional Credentials");
  });

  it("requires verification, evidence, jurisdiction, a licence number, and both dates", () => {
    expect(evaluateClinicalLicenceRows([row({ status: "pending" })], now)).toEqual({
      allowed: false,
      reason: "unverified",
    });
    expect(evaluateClinicalLicenceRows([row({ evidenceKey: null })], now)).toEqual({
      allowed: false,
      reason: "missing_evidence",
    });
    expect(evaluateClinicalLicenceRows([row({ jurisdiction: "" })], now)).toEqual({
      allowed: false,
      reason: "missing_jurisdiction",
    });
    expect(evaluateClinicalLicenceRows([row({ credentialNumber: "" })], now)).toEqual({
      allowed: false,
      reason: "missing_number",
    });
    expect(evaluateClinicalLicenceRows([row({ issuedAt: null })], now)).toEqual({
      allowed: false,
      reason: "missing_dates",
    });
    expect(evaluateClinicalLicenceRows([row({ expiresAt: null })], now)).toEqual({
      allowed: false,
      reason: "missing_dates",
    });
  });

  it("rejects future issue dates", () => {
    expect(
      evaluateClinicalLicenceRows(
        [row({ issuedAt: new Date("2026-09-01T00:00:00.000Z") })],
        now,
      ),
    ).toEqual({ allowed: false, reason: "future_issue_date" });
  });

  it("accepts an expired but verified licence, flagged expired, so renewal delays do not block UTL/ERT duty", () => {
    expect(
      evaluateClinicalLicenceRows(
        [row({ expiresAt: new Date("2026-08-28T00:00:00.000Z") })],
        now,
      ),
    ).toEqual({ allowed: true, reason: null, expired: true });
    expect(
      evaluateClinicalLicenceRows(
        [row({ status: "pending", expiresAt: new Date("2026-08-28T00:00:00.000Z") })],
        now,
      ),
    ).toEqual({ allowed: false, reason: "unverified" });
  });

  it("allows a verified licence with complete evidence and current dates", () => {
    expect(evaluateClinicalLicenceRows([row()], now)).toEqual({
      allowed: true,
      reason: null,
    });
  });
});
