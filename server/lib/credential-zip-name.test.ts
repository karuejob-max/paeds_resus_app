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
  it("strips unsafe characters", () => {
    expect(credentialZipName({ credentialType: "regulatory_license", credentialNumber: "../../etc", evidenceContentType: "application/pdf" }, new Set())).not.toContain("/");
  });
});
