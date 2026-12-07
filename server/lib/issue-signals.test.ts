import { describe, expect, it } from "vitest";
import { generaliseMessage, issueFingerprint, issueKindForCode } from "./issue-signals";

describe("issue signals", () => {
  it("records server errors and refused/not-found answers, not routine user mistakes", () => {
    expect(issueKindForCode("INTERNAL_SERVER_ERROR")).toBe("server_error");
    expect(issueKindForCode("FORBIDDEN")).toBe("refused");
    expect(issueKindForCode("NOT_FOUND")).toBe("not_found");
    expect(issueKindForCode("UNAUTHORIZED")).toBeNull();
    expect(issueKindForCode("BAD_REQUEST")).toBeNull();
  });
  it("groups the same problem regardless of ids, numbers and emails", () => {
    const a = issueFingerprint("refused", "institution.getStaffMembers", "FORBIDDEN", "No access for jane@x.org to institution 12");
    const b = issueFingerprint("refused", "institution.getStaffMembers", "FORBIDDEN", "No access for bob@y.com to institution 987");
    const c = issueFingerprint("refused", "institution.getEquipmentAuditLogs", "FORBIDDEN", "No access for bob@y.com to institution 987");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
  it("keeps no email addresses in stored messages", () => {
    expect(generaliseMessage("Cannot reach a.b+c@host.co.ke now")).not.toMatch(/@/);
  });
});
