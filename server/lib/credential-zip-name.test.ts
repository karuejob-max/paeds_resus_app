import { describe, expect, it } from "vitest";
import { credentialZipName } from "./credential-zip-name";

describe("credentialZipName", () => {
  it("names a licence and keeps the extension", () => {
    const used = new Set<string>();
    expect(credentialZipName({ credentialType: "regulatory_license", expiresAt: "2027-03-01", evidenceFileName: "scan.PDF" }, used)).toBe("Nursing licence - valid until 2027-03-01.PDF");
  });
  it("never lets two files share a name", () => {
    const used = new Set<string>();
    const row = { credentialType: "external_aha_bls", courseCode: "BLS", expiresAt: "2028-01-05", evidenceContentType: "image/png" };
    expect(credentialZipName(row, used)).toBe("BLS certificate - valid until 2028-01-05.png");
    expect(credentialZipName(row, used)).toBe("BLS certificate - valid until 2028-01-05 (2).png");
  });
  it("uses the course name for ETAT and other courses", () => {
    expect(credentialZipName({ credentialType: "external_aha_other", courseCode: "ETAT", expiresAt: "2029-02-02", evidenceContentType: "application/pdf" }, new Set())).toBe("ETAT certificate - valid until 2029-02-02.pdf");
    expect(credentialZipName({ credentialType: "external_aha_other", courseCode: "OTHER", courseName: "Heartsaver", evidenceContentType: "application/pdf" }, new Set())).toBe("HEARTSAVER certificate.pdf");
  });
  it("strips unsafe characters", () => {
    expect(credentialZipName({ credentialType: "regulatory_license", credentialNumber: "../../etc", evidenceContentType: "application/pdf" }, new Set())).not.toContain("/");
  });
});
