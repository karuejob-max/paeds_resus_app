import { describe, expect, it } from "vitest";
import { validateParticipantProfileInput } from "./code-ready-participant-profile";
import { validatePaidSnapshotInput } from "./code-ready-enrolment-snapshots";

describe("Code Ready Gate 2 participant profile validation", () => {
  it("keeps not_provided distinct from not_affiliated and self_declared", () => {
    expect(validateParticipantProfileInput({ affiliationStatus: "not_provided" }).affiliationStatus).toBe("not_provided");
    expect(validateParticipantProfileInput({ affiliationStatus: "not_affiliated" }).affiliationStatus).toBe("not_affiliated");
    expect(validateParticipantProfileInput({ affiliationStatus: "self_declared", affiliationLabel: "County referral hospital" }).affiliationStatus).toBe("self_declared");
  });

  it("rejects affiliation details for not_provided and not_affiliated", () => {
    expect(() => validateParticipantProfileInput({ affiliationStatus: "not_provided", affiliationLabel: "Unknown" })).toThrow();
    expect(() => validateParticipantProfileInput({ affiliationStatus: "not_affiliated", kmhflFacilityId: 42 })).toThrow();
  });

  it("does not treat unresolved attribution as not_affiliated", () => {
    expect(validatePaidSnapshotInput({
      userId: 1, codeReadyEnrollmentId: 2, snapshotType: "initial_enrolment", sourceRoute: "direct_paid",
      affiliationStatus: "not_affiliated", confirmedByUserId: 1,
    }).affiliationStatus).toBe("not_affiliated");
    expect(() => validatePaidSnapshotInput({
      userId: 1, codeReadyEnrollmentId: 2, snapshotType: "initial_enrolment", sourceRoute: "community_claim",
      affiliationStatus: "self_declared", confirmedByUserId: 1,
    })).toThrow();
  });

  it("requires an explicit community registration source for community-paid snapshots", () => {
    expect(() => validatePaidSnapshotInput({
      userId: 1, codeReadyEnrollmentId: 2, snapshotType: "initial_enrolment", sourceRoute: "community_claim",
      affiliationStatus: "not_provided", confirmedByUserId: 1,
    })).toThrow(/sourceCommunityRegistrationId/);
  });
});
